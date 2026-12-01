import { execFile } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { extractText } from 'unpdf'
import type { IngestResult } from '../shared/api'
import type { ProcessDraft } from '../shared/ir'
import { ARTIFACT_PROMPT, buildUserPrompt, editPrompt, SEGMENT_PROMPT, SKELETON_PROMPT, SYSTEM_PROMPT, SYSTEM_PROMPT_COMPACT } from './prompt'
import { artifactJsonSchema, compactArtifactSchema, compactProcessSchema, editOpsJsonSchema, fromWire, processJsonSchema, segmentsJsonSchema } from './schema'
import { varName } from '../shared/bpmn'
import { parseDraft, validateDraft, validateMessageFlows } from './validate'

const BASE_URL = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '')
export const MODEL = process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini'
export const currentModel = () => MODEL
export const llmConfigured = () => Boolean(process.env.OPENAI_BASE_URL || process.env.OPENAI_API_KEY)
const TIMEOUT_MS = Number(process.env.OPENAI_TIMEOUT_MS) || 1_200_000
const MAX_ATTEMPTS = 3

export interface Content {
  role: 'user' | 'model'
  parts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[]
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

let probe: { at: number; ok: Promise<boolean> } | null = null
// Server LLM lewat VPN bisa mati; cek singkat sebelum panggilan pertama supaya fitur gagal dalam detik, bukan menunggu batas waktu jawaban.
function reachable(): Promise<boolean> {
  if (probe && Date.now() - probe.at < 15_000) return probe.ok
  const headers: Record<string, string> = process.env.OPENAI_API_KEY ? { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` } : {}
  probe = { at: Date.now(), ok: fetch(`${BASE_URL}/models`, { headers, signal: AbortSignal.timeout(10_000) }).then(() => true, () => false) }
  return probe.ok
}
const UNREACHABLE = 'Layanan AI tidak bisa dihubungi. Periksa koneksi ke server AI, lalu coba lagi.'

// Bukan fetch: undici memutus bila header belum datang dalam 300 detik, padahal llama-server baru menjawab setelah selesai.
function postJson(url: string, body: unknown, headers: Record<string, string>, signal: AbortSignal): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const u = new URL(url)
    // agent: false = tanpa TCP keepalive. Keepalive libuv (probe 1 dtk × 10) memutus koneksi saat VPN tersendat ±10 dtk selagi LLM berpikir (read ETIMEDOUT).
    const req = (u.protocol === 'https:' ? httpsRequest : httpRequest)(u, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, signal, agent: false }, (res) => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', (c) => (text += c))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text }))
      res.on('error', reject)
    })
    req.on('error', reject)
    req.end(JSON.stringify(body))
  })
}

function toMessage(c: Content) {
  const role = c.role === 'model' ? 'assistant' : 'user'
  if (c.parts.every((p) => 'text' in p)) return { role, content: c.parts.map((p) => ('text' in p ? p.text : '')).join('\n\n') }
  return {
    role,
    content: c.parts.map((p) => {
      if ('text' in p) return { type: 'text', text: p.text }
      if (!p.inlineData.mimeType.startsWith('image/'))
        throw new Error('PDF hasil pindai belum bisa dibaca. Unggah versi .docx atau tempel teksnya.')
      return { type: 'image_url', image_url: { url: `data:${p.inlineData.mimeType};base64,${p.inlineData.data}` } }
    }),
  }
}

export function parseJson(text: string): unknown {
  const body = text.replace(/<think>[\s\S]*?<\/think>/g, '')
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('bukan JSON')
  return JSON.parse(body.slice(start, end + 1))
}

const FORMATS = ['json_schema', 'json_object', 'none'] as const
export const llmStats = { calls: 0, promptTokens: 0, completionTokens: 0, ms: 0, outputs: [] as string[] }
// Gateway yang diam-diam mengabaikan json_schema: set OPENAI_JSON_FORMAT=json_object agar skema ditaruh di prompt.
let formatIdx = Math.max(0, FORMATS.indexOf(process.env.OPENAI_JSON_FORMAT?.trim() as (typeof FORMATS)[number]))

export async function generateJson(contents: Content[], system: string, schema: object, signal?: AbortSignal, maxTokens = 16384): Promise<{ text: string; json: unknown }> {
  const messages = contents.map(toMessage)
  if (!(await reachable())) throw new Error(UNREACHABLE)
  let unreadable = 0
  for (let i = 0; ; i++) {
    const format = FORMATS[formatIdx]
    const sys =
      format === 'json_schema'
        ? system
        : `${system}\n\nBalas HANYA dengan satu objek JSON valid, tanpa teks lain dan tanpa code fence, sesuai JSON Schema berikut:\n${JSON.stringify(schema)}`
    const body = {
      model: MODEL,
      stream: false,
      temperature: 0.2,
      max_tokens: maxTokens,
      messages: [{ role: 'system', content: sys }, ...messages],
      ...(format === 'json_schema'
        ? { response_format: { type: 'json_schema', json_schema: { name: 'flowforge_output', schema, strict: false } } }
        : format === 'json_object'
          ? { response_format: { type: 'json_object' } }
          : {}),
    }
    let res: { status: number; text: string }
    const timeout = AbortSignal.timeout(TIMEOUT_MS)
    try {
      const auth: Record<string, string> = process.env.OPENAI_API_KEY ? { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` } : {}
      const t0 = Date.now()
      res = await postJson(`${BASE_URL}/chat/completions`, body, auth, signal ? AbortSignal.any([signal, timeout]) : timeout)
      llmStats.ms += Date.now() - t0
    } catch (e) {
      if (signal?.aborted) throw new Error('Dibatalkan oleh klien.')
      console.error(`LLM ${BASE_URL} (${MODEL}):`, e)
      probe = null
      if (!timeout.aborted && i < 3) {
        await sleep(3000 * 2 ** i)
        continue
      }
      if (timeout.aborted)
        throw new Error(`AI belum selesai menjawab setelah ${Math.round(TIMEOUT_MS / 60_000)} menit. Coba lagi, atau pecah SOP menjadi beberapa bagian.`)
      throw new Error(UNREACHABLE)
    }
    if ((res.status === 400 || res.status === 422) && formatIdx < FORMATS.length - 1) {
      if (!/response_format|json_schema|schema|grammar/i.test(res.text)) throw friendly(res.status, res.text)
      console.warn(`LLM menolak response_format ${format} (${res.status}); pakai ${FORMATS[formatIdx + 1]}`)
      formatIdx++
      continue
    }
    if ((res.status === 429 || res.status >= 500) && i < 3) {
      await sleep(4000 * 2 ** i)
      continue
    }
    if (res.status < 200 || res.status >= 300) throw friendly(res.status, res.text)
    let data: { choices?: { message?: { content?: string }; finish_reason?: string }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } }
    try {
      data = JSON.parse(res.text)
    } catch {
      throw friendly(res.status, res.text)
    }
    llmStats.calls++
    llmStats.promptTokens += data.usage?.prompt_tokens ?? 0
    llmStats.completionTokens += data.usage?.completion_tokens ?? 0
    const text = data.choices?.[0]?.message?.content ?? ''
    llmStats.outputs.push(text)
    try {
      return { text, json: parseJson(text) }
    } catch {
      const cut = data.choices?.[0]?.finish_reason === 'length'
      console.error(`LLM ${MODEL} mengembalikan JSON ${cut ? `terpotong di ${data.usage?.completion_tokens ?? maxTokens} token` : 'tidak valid'}:`, text.slice(0, 300))
      if (!cut && unreadable++ < 1) continue
      throw new Error(cut ? 'Jawaban AI terpotong karena melewati batas panjang keluaran. Pecah dokumen per prosedur lalu coba lagi.' : 'Jawaban AI tidak bisa dibaca. Coba lagi.')
    }
  }
}

function friendly(status: number, body: string) {
  console.error(`LLM ${BASE_URL} (${MODEL}) → ${status}:`, body.slice(0, 500))
  if (status === 401 || status === 403) return new Error('Akses ke layanan AI ditolak (API key tidak valid). Hubungi admin FlowForge.')
  if (status === 404) return new Error('Model AI yang dikonfigurasi tidak ditemukan di server AI. Hubungi admin FlowForge.')
  if (status === 429) return new Error('Layanan AI sedang sibuk atau kuotanya habis. Coba lagi beberapa saat lagi.')
  if (/context/i.test(body)) return new Error('Dokumen terlalu panjang untuk diproses sekaligus. Pecah SOP menjadi beberapa bagian, lalu coba lagi.')
  return new Error(`Layanan AI mengembalikan error (${status}). Coba lagi.`)
}

export type Progress = (stage: string, status: 'running' | 'done' | 'error', detail?: string) => void

export interface PipelineOptions {
  repair: 'regen' | 'edit' | 'auto'
  schema: 'full' | 'compact'
  sopAp: 'llm' | 'hybrid'
  artifacts: 'inline' | 'deferred'
}
export const PIPELINE_V1: PipelineOptions = { repair: 'regen', schema: 'full', sopAp: 'llm', artifacts: 'inline' }
export const PIPELINE_V2: PipelineOptions = { repair: 'edit', schema: 'compact', sopAp: 'hybrid', artifacts: 'deferred' }
export const PIPELINE_V3: PipelineOptions = { repair: 'auto', schema: 'compact', sopAp: 'hybrid', artifacts: 'deferred' }
export const PIPELINE = PIPELINE_V1
const hasSkeleton = (ing: IngestResult) => ing.kind === 'sop-ap' && ing.segments.length > 0 && ing.segments.every((s) => s.actor)

export interface FlowResult {
  wire: unknown
  text: string
}

export interface ExtractOutcome {
  draft: ProcessDraft
  attempts: number
  errors: string[]
  artifactsPending?: boolean
  flow?: FlowResult
}

const fixMsg = (errors: string[], what: string) =>
  `Validator menemukan error berikut. Perbaiki dan kirim ulang ${what} LENGKAP.\n- ${errors.join('\n- ')}`

type Op = { op: string; id?: string; target?: string; value?: Record<string, unknown> }

function locate(root: unknown, id: string): { arr: unknown[]; i: number } | null {
  const stack: unknown[] = [root]
  while (stack.length) {
    const n = stack.pop()
    if (Array.isArray(n)) {
      const i = n.findIndex((x) => !!x && typeof x === 'object' && (x as { id?: unknown }).id === id)
      if (i >= 0) return { arr: n, i }
      stack.push(...n)
    } else if (n && typeof n === 'object') stack.push(...Object.values(n))
  }
  return null
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const merge = (a: unknown, b: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = isObj(a) ? { ...a } : {}
  for (const [k, v] of Object.entries(b)) out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : v
  return out
}

function applyOp(w: Record<string, unknown> & { start?: unknown }, o: Op) {
  if (o.op === 'add') {
    if ((o.target !== 'actors' && o.target !== 'questions') || !isObj(o.value)) throw new Error('op add tidak valid')
    ;((w[o.target] ??= []) as unknown[]).push(o.value)
    return
  }
  if (o.id && isObj(w.start) && o.id === w.start.id && (o.op === 'update' || o.op === 'replace') && isObj(o.value)) {
    w.start = o.op === 'update' ? merge(w.start, o.value) : o.value
    return
  }
  const at = o.id ? locate(w, o.id) : null
  if (!at) throw new Error(`id "${o.id}" tidak ditemukan`)
  const { arr, i } = at
  if (o.op === 'update' && isObj(o.value)) arr[i] = merge(arr[i], o.value)
  else if (o.op === 'replace' && isObj(o.value)) arr[i] = o.value
  else if (o.op === 'remove') arr.splice(i, 1)
  else if ((o.op === 'insertAfter' || o.op === 'insertBefore') && isObj(o.value)) arr.splice(o.op === 'insertAfter' ? i + 1 : i, 0, o.value)
  else throw new Error(`op "${o.op}" tidak valid`)
}

export function applyOps(wire: unknown, ops: Op[]): { wire: unknown; applied: number; failed: string[] } {
  const w = structuredClone(wire) as Record<string, unknown>
  const failed: string[] = []
  let applied = 0
  for (const o of ops) {
    try {
      applyOp(w, o)
      applied++
    } catch (e) {
      failed.push(`${o.op} ${o.id ?? o.target ?? ''}: ${(e as Error).message}`)
    }
  }
  return { wire: w, applied, failed }
}

function dropBadRefs(n: unknown, ok: Set<string>): void {
  if (Array.isArray(n)) return n.forEach((x) => dropBadRefs(x, ok))
  if (!n || typeof n !== 'object') return
  const o = n as Record<string, unknown>
  if (Array.isArray(o.sourceRefs)) o.sourceRefs = o.sourceRefs.filter((r) => typeof r === 'string' && ok.has(r))
  Object.values(o).forEach((v) => dropBadRefs(v, ok))
}

export function sopApSkeleton(ing: IngestResult) {
  const rows = ing.segments
  const actorId = (name: string) => `a_${varName(name)}`
  const last = rows[rows.length - 1]
  return {
    name: ing.title,
    actors: [...new Set(rows.map((s) => s.actor!))].map((name) => ({
      id: actorId(name),
      name,
      external: false,
      sourceRefs: rows.filter((s) => s.actor === name).map((s) => s.id),
    })),
    start: { id: 'start', name: 'Mulai', actorId: actorId(rows[0].actor!), sourceRefs: [rows[0].id] },
    flow: [
      ...rows.map((s) => ({
        kind: 'task',
        id: `t_${s.id.toLowerCase()}`,
        name: s.text,
        actorId: actorId(s.actor!),
        sourceRefs: [s.id],
        task: { taskType: 'user', ...(s.waktu ? { sla: s.waktu } : {}) },
      })),
      { kind: 'end', id: 'end', name: last.output || 'Selesai', actorId: actorId(last.actor!), sourceRefs: [last.id] },
    ],
    questions: [],
  }
}

export async function extractDraft(
  ing: IngestResult,
  orgRoles: string[],
  progress: Progress,
  signal?: AbortSignal,
  aliases: Record<string, string[]> = {},
  opts: PipelineOptions = PIPELINE,
): Promise<ExtractOutcome> {
  const system = opts.schema === 'compact' ? SYSTEM_PROMPT_COMPACT : SYSTEM_PROMPT
  const schema = opts.schema === 'compact' ? compactProcessSchema : processJsonSchema
  const contents: Content[] = [{ role: 'user', parts: [{ text: buildUserPrompt(ing, orgRoles, aliases) }] }]
  const segIds = ing.segments.map((s) => s.id)
  const segSet = new Set(segIds)
  const hybrid = opts.sopAp === 'hybrid' && hasSkeleton(ing)
  const editRepair = opts.repair === 'edit' || (opts.repair === 'auto' && hybrid)
  const edit = async (base: unknown, instruction: string) => {
    const r = await generateJson([contents[0], { role: 'model', parts: [{ text: JSON.stringify(base) }] }, { role: 'user', parts: [{ text: instruction }] }], system, editOpsJsonSchema, signal, 4096)
    const ops = (r.json as { ops?: Op[] }).ops ?? []
    const res = applyOps(base, ops)
    if (res.failed.length) console.warn(`LLM edit: ${res.applied}/${ops.length} operasi diterapkan`, res.failed.slice(0, 5))
    if (ops.length && !res.applied) throw new Error('Tidak ada operasi edit yang bisa diterapkan')
    return res.wire
  }

  let best: (FlowResult & { draft: ProcessDraft; errors: string[] }) | null = null
  let current: unknown = null
  let lastErrors: string[] = []
  let lastKey = ''
  let attempts = 0
  const maxAttempts = editRepair ? MAX_ATTEMPTS + 1 : MAX_ATTEMPTS
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    attempts = attempt
    let json: unknown = null
    let text = ''
    // Edit gagal konvergen: percobaan ke-3 menulis ulang penuh dengan umpan balik error (cara v1), lalu edit lagi.
    const regen = editRepair && attempt === 3
    if (attempt === 1 && hybrid) {
      progress('Ekstraksi proses', 'running', `Kerangka ${ing.segments.length} baris dari tabel SOP AP; AI melengkapi cabang dan nama`)
      const skeleton = sopApSkeleton(ing)
      const sk = parseDraft(fromWire(skeleton))
      if (sk.ok) best = { wire: skeleton, text: JSON.stringify(skeleton), draft: sk.draft, errors: validateDraft(sk.draft, segIds) }
      json = await edit(skeleton, SKELETON_PROMPT).catch(() => skeleton)
    } else if (regen && current) {
      progress('Ekstraksi proses', 'running', `Percobaan ${attempt}: menulis ulang bagian yang belum valid`)
      const g = await generateJson([contents[0], { role: 'model', parts: [{ text: JSON.stringify(current) }] }, { role: 'user', parts: [{ text: fixMsg(lastErrors, 'IR alur') }] }], system, schema, signal)
      json = g.json
      text = g.text
    } else if (attempt > 1 && editRepair && current) {
      progress('Ekstraksi proses', 'running', `Percobaan ${attempt}: memperbaiki bagian yang belum valid`)
      json = await edit(current, editPrompt(lastErrors)).catch(() => null)
    }
    if (json === null || (!text && regen)) {
      progress('Ekstraksi proses', 'running', attempt === 1 ? `AI membaca ${ing.segments.length} ${ing.kind === 'prosa' ? 'kalimat' : 'baris'} SOP` : `Percobaan ${attempt}: memperbaiki bagian yang belum valid`)
      const g = await generateJson(contents, system, schema, signal)
      json = g.json
      text = g.text
    } else if (!text) text = JSON.stringify(json)
    if (editRepair) dropBadRefs(json, segSet)
    const parsed = parseDraft(fromWire(json))
    const errors = parsed.ok ? validateDraft(parsed.draft, segIds) : parsed.errors
    if (parsed.ok && (!best || errors.length <= best.errors.length)) best = { wire: json, text, draft: parsed.draft, errors }
    current = parsed.ok || !best ? json : best.wire
    progress('Validasi struktur', 'running', errors.length ? `${errors.length} error pada percobaan ${attempt}` : `Alur lolos validator pada percobaan ${attempt}`)
    if (!errors.length) break
    const key = [...errors].sort().join('\n')
    if (key === lastKey && !(editRepair && attempt < 3)) break
    lastKey = key
    lastErrors = errors
    if (!editRepair) contents.push({ role: 'model', parts: [{ text }] }, { role: 'user', parts: [{ text: fixMsg(errors, 'IR alur') }] })
  }
  if (!best) throw new Error('AI belum berhasil menyusun alur yang valid setelah beberapa percobaan. Coba lagi atau sederhanakan dokumennya.')
  progress('Ekstraksi proses', 'done', `Alur selesai dalam ${attempts} percobaan`)
  const out: ExtractOutcome = { draft: best.draft, attempts, errors: best.errors, flow: { wire: best.wire, text: best.text } }
  if (opts.artifacts === 'deferred') {
    progress('Data & artifact', 'done', 'Dilengkapi di latar setelah diagram tampil')
    return { ...out, artifactsPending: true }
  }
  return { ...out, ...(await extractArtifacts(ing, orgRoles, out, progress, signal, aliases, opts)) }
}

export async function extractArtifacts(
  ing: IngestResult,
  orgRoles: string[],
  out: ExtractOutcome,
  progress: Progress,
  signal?: AbortSignal,
  aliases: Record<string, string[]> = {},
  opts: PipelineOptions = PIPELINE,
): Promise<{ draft: ProcessDraft; errors: string[] }> {
  if (!out.flow) throw new Error('Hasil alur tidak lengkap.')
  const base = out.flow
  const system = opts.schema === 'compact' ? SYSTEM_PROMPT_COMPACT : SYSTEM_PROMPT
  const schema = opts.schema === 'compact' ? compactArtifactSchema : artifactJsonSchema
  const segIds = ing.segments.map((s) => s.id)
  const ctx2: Content[] = [
    { role: 'user', parts: [{ text: buildUserPrompt(ing, orgRoles, aliases) }] },
    { role: 'model', parts: [{ text: base.text }] },
    { role: 'user', parts: [{ text: ARTIFACT_PROMPT }] },
  ]
  let draft = out.draft
  let errors = out.errors
  let lastKey = ''
  for (let attempt = 1; attempt <= MAX_ATTEMPTS - 1; attempt++) {
    progress('Data & artifact', 'running', attempt === 1 ? 'Data object, data store, message flow, anotasi' : `Percobaan ${attempt}: memperbaiki artifact`)
    const { text, json } = await generateJson(ctx2, system, schema, signal)
    const parsed = parseDraft(fromWire(base.wire, json))
    if (!parsed.ok) {
      ctx2.push({ role: 'model', parts: [{ text }] }, { role: 'user', parts: [{ text: fixMsg(parsed.errors, 'artifact') }] })
      continue
    }
    const errs = [...validateDraft(parsed.draft, segIds), ...validateMessageFlows(parsed.draft)]
    const added = errs.filter((e) => !out.errors.includes(e))
    if (!added.length) {
      draft = parsed.draft
      errors = errs
      break
    }
    const cleaned = sanitizeArtifacts(parsed.draft)
    const cleanedErrs = [...validateDraft(cleaned, segIds), ...validateMessageFlows(cleaned)]
    if (cleanedErrs.length <= errors.length) {
      draft = cleaned
      errors = cleanedErrs
    }
    const key = [...added].sort().join('\n')
    if (key === lastKey) break
    lastKey = key
    ctx2.push({ role: 'model', parts: [{ text }] }, { role: 'user', parts: [{ text: fixMsg(added, 'artifact') }] })
  }
  progress('Data & artifact', 'done', `${(draft.dataObjects?.length ?? 0) + (draft.dataStores?.length ?? 0)} data · ${draft.messages?.length ?? 0} message flow · ${draft.annotations?.length ?? 0} anotasi`)
  return { draft, errors }
}

function sanitizeArtifacts(d: ProcessDraft): ProcessDraft {
  const ids = new Set<string>([d.start.id, ...d.actors.map((a) => a.id)])
  const data = new Set([...(d.dataObjects ?? []).map((x) => x.id), ...(d.dataStores ?? []).map((x) => x.id)])
  const visit = (els: ProcessDraft['flow']) => {
    for (const e of els) {
      ids.add(e.id)
      e.reads = e.reads?.filter((x) => data.has(x))
      e.writes = e.writes?.filter((x) => data.has(x))
      visit(e.flow ?? [])
      e.branches?.forEach((b) => visit(b.path))
      e.boundaryEvents?.forEach((b) => (ids.add(b.id), visit(b.path)))
    }
  }
  visit(d.flow)
  d.eventSubProcesses?.forEach((x) => (ids.add(x.id), visit(x.flow)))
  const actors = new Map(d.actors.map((a) => [a.id, a]))
  const ext = (x: string) => actors.get(x)?.external === true
  return {
    ...d,
    messages: d.messages?.filter((m) => ids.has(m.from) && ids.has(m.to) && ext(m.from) !== ext(m.to)),
    annotations: d.annotations?.filter((a) => ids.has(a.attachTo)),
    groups: d.groups?.map((g) => ({ ...g, members: g.members.filter((m) => ids.has(m)) })).filter((g) => g.members.length),
  }
}

export interface PdfSegments {
  title: string
  kind: 'prosa' | 'sop-ap'
  identity: { label: string; value: string }[]
  context: string
  segments: { text: string; actor?: string; kelengkapan?: string; waktu?: string; output?: string }[]
  note?: string
}

export type PageRange = [number, number]

const str = (v: unknown): string => (typeof v === 'string' ? v : Array.isArray(v) ? v.map(str).filter(Boolean).join('\n') : v == null ? '' : String(v))

// Skema tidak dikunci ketat (strict:false), jadi model kadang menulis {} atau [] untuk nilai kosong.
function normalizeSegments(j: any): PdfSegments {
  const identity = Array.isArray(j?.identity) ? j.identity : Object.entries(j?.identity ?? {}).map(([label, value]) => ({ label, value }))
  return {
    title: str(j?.title),
    kind: j?.kind === 'sop-ap' ? 'sop-ap' : 'prosa',
    identity: identity.map((x: any) => ({ label: str(x?.label), value: str(x?.value) })).filter((x: { label: string; value: string }) => x.label && x.value),
    context: str(j?.context),
    segments: (Array.isArray(j?.segments) ? j.segments : [])
      .map((s: any) => ({ text: str(s?.text), actor: str(s?.actor) || undefined, kelengkapan: str(s?.kelengkapan) || undefined, waktu: str(s?.waktu) || undefined, output: str(s?.output) || undefined }))
      .filter((s: { text: string }) => s.text),
  }
}

const run = promisify(execFile)
const MAX_VISION_PAGES = 10

// Teks PDF kehilangan struktur tabel (sel tercerai, urutan acak). Model yang bisa melihat gambar membaca halaman seperti manusia.
async function pageImages(data: Buffer, first: number, last: number): Promise<Buffer[] | null> {
  const dir = await mkdtemp(path.join(tmpdir(), 'ff-pdf-'))
  try {
    await writeFile(path.join(dir, 'in.pdf'), data)
    await run('pdftoppm', ['-f', String(first), '-l', String(last), '-scale-to', '1600', '-jpeg', '-jpegopt', 'quality=80', path.join(dir, 'in.pdf'), path.join(dir, 'p')], { timeout: 60_000 })
    const files = (await readdir(dir)).filter((f) => f.startsWith('p') && f.endsWith('.jpg')).sort()
    return files.length ? await Promise.all(files.map((f) => readFile(path.join(dir, f)))) : null
  } catch (e) {
    console.warn('pdftoppm tidak tersedia atau gagal; PDF dibaca dari teksnya:', (e as Error).message)
    return null
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

// Cek salin-apa-adanya: persen kata hasil AI yang memang ada di dokumen sumber.
function matchPct(out: PdfSegments, source: string) {
  const src = new Set(words(source))
  const got = out.segments.flatMap((s) => words(s.text))
  return got.length ? Math.round((100 * got.filter((w) => src.has(w)).length) / got.length) : 0
}

/** Word, txt, dan teks tempel: AI memilah judul, identitas, konteks, dan langkah dari teksnya. */
export async function segmentText(text: string, signal?: AbortSignal): Promise<PdfSegments> {
  const { json } = await generateJson(
    [{ role: 'user', parts: [{ text: `Teks dokumen SOP (baris tabel ditulis dengan pemisah |):\n\n${text}\n\nSalin isi SOP ini sesuai skema.` }] }],
    SEGMENT_PROMPT,
    segmentsJsonSchema,
    signal,
  )
  const out = normalizeSegments(json)
  out.note = `Dibaca AI dari teks dokumen · ${matchPct(out, text)}% kata cocok dengan dokumen`
  return out
}

/** null bila vision tidak diaktifkan, halaman terlalu banyak, atau render gagal; pemanggil memakai segmentPdf. */
export async function segmentPdfVision(data: Buffer, range?: PageRange, signal?: AbortSignal): Promise<PdfSegments | null> {
  if (process.env.OPENAI_VISION !== '1') return null
  const { text } = await extractText(new Uint8Array(data), { mergePages: false })
  const all = (Array.isArray(text) ? text : [text]).map((t) => t.trim())
  const [first, last] = range ?? [1, all.length]
  if (last - first + 1 > MAX_VISION_PAGES) return null
  const images = await pageImages(data, first, last)
  if (!images) return null
  const { json } = await generateJson(
    [
      {
        role: 'user',
        parts: [
          { text: `Gambar halaman ${first}–${last} dari dokumen SOP (PDF). Salin isi SOP ini sesuai skema.` },
          ...images.map((b) => ({ inlineData: { mimeType: 'image/jpeg', data: b.toString('base64') } })),
        ],
      },
    ],
    SEGMENT_PROMPT,
    segmentsJsonSchema,
    signal,
  )
  const out = normalizeSegments(json)
  const layer = all.slice(first - 1, last).join(' ')
  out.note = words(layer).length < 20 ? `PDF hasil pindai dibaca AI dari gambar ${images.length} halaman; periksa ejaan` : `Dibaca AI dari gambar ${images.length} halaman · ${matchPct(out, layer)}% kata cocok dengan teks PDF`
  return out
}

export async function segmentPdf(data: Buffer, range?: PageRange, signal?: AbortSignal): Promise<PdfSegments> {
  const { text } = await extractText(new Uint8Array(data), { mergePages: false })
  const all = (Array.isArray(text) ? text : [text]).map((t) => t.trim())
  const first = range ? range[0] : 1
  const pages = range ? all.slice(range[0] - 1, range[1]) : all
  if (pages.join('').replace(/\s+/g, '').length < 40)
    throw new Error('PDF ini hasil pindai (gambar), jadi teksnya tidak bisa dibaca. Unggah versi .docx atau tempel teksnya.')
  const body = pages.map((t, i) => `--- Halaman ${first + i} ---\n${t}`).join('\n\n')
  const { json } = await generateJson(
    [{ role: 'user', parts: [{ text: `Teks hasil ekstraksi PDF (isi tabel bisa terpecah per sel dan urutannya acak):\n\n${body}\n\nSalin isi SOP ini sesuai skema.` }] }],
    SEGMENT_PROMPT,
    segmentsJsonSchema,
    signal,
  )
  const out = normalizeSegments(json)
  out.note = `Teks PDF dirapikan AI · ${matchPct(out, pages.join(' '))}% kata cocok dengan teks PDF`
  return out
}

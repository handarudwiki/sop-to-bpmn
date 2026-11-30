import { GoogleGenAI, type Content } from '@google/genai'
import type { IngestResult } from '../shared/api'
import type { ProcessDraft } from '../shared/ir'
import { ARTIFACT_PROMPT, buildUserPrompt, SEGMENT_PROMPT, SYSTEM_PROMPT } from './prompt'
import { artifactJsonSchema, fromWire, processJsonSchema, segmentsJsonSchema } from './schema'
import { parseDraft, validateDraft, validateMessageFlows } from './validate'

export const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash'
// Model cadangan dipakai berurutan bila kuota model utama habis (429).
const FALLBACKS = (process.env.GEMINI_FALLBACK_MODELS ?? 'gemini-3.5-flash-lite')
  .split(',')
  .map((s) => s.trim())
  .filter((m) => m && m !== MODEL)
const MODELS = [MODEL, ...FALLBACKS]
let modelIdx = 0
/** Model yang sedang dipakai (bisa berpindah ke cadangan setelah 429). */
export const currentModel = () => MODELS[modelIdx]
const MAX_ATTEMPTS = 3

let client: GoogleGenAI | null = null
function ai() {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY belum di-set di .env')
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  return client
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function generateJson(contents: Content[], system: string, schema: object, signal?: AbortSignal): Promise<{ text: string; json: unknown }> {
  let res
  for (let i = 0; ; i++) {
    try {
      res = await ai().models.generateContent({
        model: currentModel(),
        contents,
        config: { systemInstruction: system, responseMimeType: 'application/json', responseJsonSchema: schema, temperature: 0.2, abortSignal: signal },
      })
      break
    } catch (e) {
      if (signal?.aborted) throw new Error('Dibatalkan oleh klien.')
      // Rate limit / server sibuk: tunggu lalu coba lagi (maks. 4 kali).
      const status = (e as { status?: number }).status
      // Kuota harian habis: tidak ada gunanya menunggu, langsung pindah ke model cadangan.
      if (status === 429 && /per day|PerDay/i.test(String(e)) && modelIdx < MODELS.length - 1) {
        console.warn(`Kuota ${currentModel()} habis, pindah ke ${MODELS[modelIdx + 1]}`)
        modelIdx++
        continue
      }
      if (i >= 3 || !(status === 429 || status === 503 || status === 500)) throw friendly(e)
      await sleep(4000 * 2 ** i)
    }
  }
  const text = res.text ?? ''
  try {
    return { text, json: JSON.parse(text) }
  } catch {
    throw new Error(`Gemini mengembalikan JSON tidak valid (${text.slice(0, 120)}…)`)
  }
}

function friendly(e: unknown) {
  const status = (e as { status?: number }).status
  if (status === 429) return new Error('Kuota Gemini habis atau terlalu banyak permintaan. Coba lagi beberapa saat lagi.')
  if (status === 401 || status === 403) return new Error('GEMINI_API_KEY tidak valid atau tidak punya akses ke model ini.')
  return e instanceof Error ? e : new Error(String(e))
}

export type Progress = (stage: string, status: 'running' | 'done' | 'error', detail?: string) => void

export interface ExtractOutcome {
  draft: ProcessDraft
  attempts: number
  errors: string[]
}

const fixMsg = (errors: string[], what: string) =>
  `Validator menemukan error berikut. Perbaiki dan kirim ulang ${what} LENGKAP.\n- ${errors.join('\n- ')}`

/**
 * Tahap 1 (alur) dan tahap 2 (artifact/data), masing-masing Extract → Validate → perbaiki maks. 3 kali.
 * Berhenti lebih awal bila set error yang sama muncul 2 kali berturut-turut.
 */
export async function extractDraft(
  ing: IngestResult,
  orgRoles: string[],
  progress: Progress,
  signal?: AbortSignal,
  aliases: Record<string, string[]> = {},
): Promise<ExtractOutcome> {
  const contents: Content[] = [{ role: 'user', parts: [{ text: buildUserPrompt(ing, orgRoles, aliases) }] }]
  const segIds = ing.segments.map((s) => s.id)

  // Tahap 1: aktor, alur, pertanyaan.
  let best: { wire: unknown; text: string; draft: ProcessDraft; errors: string[] } | null = null
  let lastKey = ''
  let attempts = 0
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    attempts = attempt
    progress('Ekstraksi proses', 'running', attempt === 1 ? `Gemini (${currentModel()}) membaca ${ing.segments.length} segmen` : `Percobaan ${attempt}: memperbaiki error validasi`)
    const { text, json } = await generateJson(contents, SYSTEM_PROMPT, processJsonSchema, signal)
    const parsed = parseDraft(fromWire(json))
    const errors = parsed.ok ? validateDraft(parsed.draft, segIds) : parsed.errors
    if (parsed.ok && (!best || errors.length <= best.errors.length)) best = { wire: json, text, draft: parsed.draft, errors }
    progress('Validasi struktur', 'running', errors.length ? `${errors.length} error pada percobaan ${attempt}` : `Alur lolos validator pada percobaan ${attempt}`)
    if (!errors.length) break
    const key = [...errors].sort().join('\n')
    if (key === lastKey) break
    lastKey = key
    contents.push({ role: 'model', parts: [{ text }] }, { role: 'user', parts: [{ text: fixMsg(errors, 'IR alur') }] })
  }
  if (!best) throw new Error('Gemini tidak menghasilkan IR yang sesuai skema setelah beberapa percobaan.')
  progress('Ekstraksi proses', 'done', `Alur selesai dalam ${attempts} percobaan`)

  // Tahap 2: data object, data store, message flow, anotasi, group. Konteksnya alur terbaik dari tahap 1.
  const ctx2: Content[] = [contents[0], { role: 'model', parts: [{ text: best.text }] }, { role: 'user', parts: [{ text: ARTIFACT_PROMPT }] }]
  let draft = best.draft
  let errors = best.errors
  lastKey = ''
  for (let attempt = 1; attempt <= MAX_ATTEMPTS - 1; attempt++) {
    progress('Data & artifact', 'running', attempt === 1 ? 'Data object, data store, message flow, anotasi' : `Percobaan ${attempt}: memperbaiki artifact`)
    const { text, json } = await generateJson(ctx2, SYSTEM_PROMPT, artifactJsonSchema, signal)
    const parsed = parseDraft(fromWire(best.wire, json))
    if (!parsed.ok) {
      ctx2.push({ role: 'model', parts: [{ text }] }, { role: 'user', parts: [{ text: fixMsg(parsed.errors, 'artifact') }] })
      continue
    }
    const errs = [...validateDraft(parsed.draft, segIds), ...validateMessageFlows(parsed.draft)]
    const added = errs.filter((e) => !best!.errors.includes(e))
    if (!added.length) {
      draft = parsed.draft
      errors = errs
      break
    }
    // Simpan versi yang sudah dibersihkan sebagai cadangan bila perbaikan tidak berhasil.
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
  return { draft, attempts, errors }
}

/** Buang artifact yang merujuk elemen tidak ada, supaya kesalahan tahap 2 tidak merusak alur. */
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
}

/** PDF dibaca langsung oleh Gemini (tabel SOP AP sulit diurai dari teks mentah PDF). */
export async function segmentPdf(data: Buffer): Promise<PdfSegments> {
  const { json } = await generateJson(
    [{ role: 'user', parts: [{ inlineData: { mimeType: 'application/pdf', data: data.toString('base64') } }, { text: 'Salin isi SOP ini sesuai skema.' }] }],
    SEGMENT_PROMPT,
    segmentsJsonSchema,
  )
  return json as PdfSegments
}

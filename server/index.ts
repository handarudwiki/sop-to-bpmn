import './env'
import express, { type NextFunction, type Request, type Response } from 'express'
import multer from 'multer'
import { copyFileSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { z } from 'zod'
import type { CompileResult, ExtractEvent, Extraction, IngestResult } from '../shared/api'
import type { ComplianceEvent } from '../shared/compliance'
import type { InspectEvent } from '../shared/inspector'
import { ProcessDraftSchema } from '../shared/ir'
import type { Question } from '../shared/types'
import { toBpmnXml } from '../shared/bpmn'
import { compileDraft, sid, varName } from './compile'
import { lintXml } from './lint'
import { fromWire } from './schema'
import { classifyLabels, embeddingsEnabled } from './pdp'
import { parseDraft, validateDraft } from './validate'
import { currentModel, extractArtifacts, extractDraft, llmConfigured, MODEL } from './llm'
import { findPosition } from '../shared/org'
import { akPositions, authRouter, ensureDbIdentity, requireAuth } from './auth'
import { checkCompliance } from './compliance'
import { inspectProcess } from './inspector'
import { cacheKey, sharedRun } from './audit-cache'
import { answersKey } from '../shared/compliance'
import { ingestFile, ingestPlain, pdfSections } from './ingest'
import { playReplay, replayForFile, replayForIngest } from './replay'
import { deleteRegulation, ingestRegulation, listRegulations, summarize } from './regulations'
import { createSop, CreateSopSchema, deleteSop, getSop, listSops, updateSop, UpdateSopSchema } from './sops'

const app = express()
const AUDIT_DIR = path.resolve(import.meta.dirname, '../.cache/audit')
const AUDIT_V = '1'
// ponytail: hasil yang dibuat sebelum kunci tanpa model (1 Des) dipakai ulang; hapus setelah cache lama habis.
const adoptLegacy = (key: string, legacy: (model: string) => string) => {
  const target = path.join(AUDIT_DIR, `${key}.json`)
  if (existsSync(target)) return
  const old = ['bonsai-27b'].map((m) => path.join(AUDIT_DIR, `${legacy(m)}.json`)).find((f) => existsSync(f))
  if (old) copyFileSync(old, target)
}
// Di balik Cloudflare Tunnel / reverse proxy lokal: percayai X-Forwarded-* dari loopback (untuk req.ip dan cookie Secure).
app.set('trust proxy', 'loopback')
app.use(express.json({ limit: '5mb' }))
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } })

const SegmentSchema = z.object({
  id: z.string(),
  text: z.string(),
  actor: z.string().optional(),
  kelengkapan: z.string().optional(),
  waktu: z.string().optional(),
  output: z.string().optional(),
})
const IngestSchema = z.object({
  fileName: z.string(),
  kind: z.enum(['prosa', 'sop-ap']),
  kindLabel: z.string(),
  title: z.string(),
  identity: z.array(z.object({ label: z.string(), value: z.string() })),
  context: z.string(),
  segments: z.array(SegmentSchema).min(1).max(400),
  log: z.array(z.object({ stage: z.string(), detail: z.string() })),
})
const ExtractSchema = z.object({ ingest: IngestSchema, orgRoles: z.array(z.string().max(120)).max(200).default([]) })
const CompileSchema = z.object({
  extraction: z.object({
    id: z.string().max(120),
    processName: z.string().max(300),
    segments: z.array(SegmentSchema),
    draft: ProcessDraftSchema,
    orgRoles: z.array(z.string()).default([]),
  }),
  answers: z.record(z.string(), z.string()).default({}),
})

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, model: currentModel(), primaryModel: MODEL, llm: llmConfigured() })
})

// Login, sesi, perusahaan, dan anggota. Semua /api/* setelah baris ini wajib login.
app.use(authRouter)
app.use('/api', requireAuth)

// Tahap 1: dokumen → segmen bernomor.
app.post('/api/ingest/sections', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Berkas wajib diunggah.' })
    const isPdf = /\.pdf$/i.test(Buffer.from(req.file.originalname, 'latin1').toString('utf8'))
    res.json(isPdf ? await pdfSections(req.file.buffer) : { pages: 0, sections: [] })
  } catch (e) {
    next(e)
  }
})

app.post('/api/ingest', upload.single('file'), async (req, res, next) => {
  const abort = new AbortController()
  res.on('close', () => !res.writableFinished && abort.abort())
  try {
    let result: IngestResult
    if (req.file) {
      const m = String(req.body?.pages ?? '').match(/^(\d{1,4})-(\d{1,4})$/)
      const range = m ? ([Number(m[1]), Number(m[2])] as [number, number]) : undefined
      if (range && (range[0] < 1 || range[1] < range[0])) return res.status(400).json({ error: 'Rentang halaman tidak valid.' })
      const rep = replayForFile(req.file.buffer)
      if (rep) {
        await new Promise((ok) => setTimeout(ok, 2000))
        return res.json(structuredClone(rep.ingest))
      }
      result = await ingestFile(req.file.buffer, Buffer.from(req.file.originalname, 'latin1').toString('utf8'), range, abort.signal)
    } else {
      const text = z.object({ text: z.string().min(1).max(200_000) }).parse(req.body).text
      result = await ingestPlain(text, abort.signal)
    }
    if (!result.segments.length) return res.status(422).json({ error: 'Tidak ada langkah prosedur yang terbaca dari dokumen ini.' })
    const how = result.log.find((l) => l.stage === 'Membaca dokumen')?.detail
    result.log = [
      { stage: 'Membaca dokumen', detail: `${result.segments.length} ${result.kind === 'sop-ap' ? 'baris' : 'kalimat'} dinomori ${result.segments[0].id}–${result.segments.at(-1)!.id}${how ? ` · ${how}` : ''}` },
      ...result.log.filter((l) => l.stage !== 'Membaca dokumen'),
    ]
    res.json(result)
  } catch (e) {
    next(e)
  }
})

// Tahap 2–5: ekstraksi LLM + validasi + retry + kompilasi. Progres dikirim sebagai NDJSON.
app.post('/api/extract', async (req, res) => {
  const parsed = ExtractSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Permintaan tidak valid', issues: parsed.error.issues.slice(0, 5) })
  const { ingest } = parsed.data
  const positions = await akPositions().catch(() => [])
  const orgRoles = positions.length ? positions.map((p) => p.title) : parsed.data.orgRoles
  const aliases = Object.fromEntries(positions.filter((p) => p.aliases.length).map((p) => [p.title, p.aliases]))
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache')
  const send = (ev: ExtractEvent) => res.write(`${JSON.stringify(ev)}\n`)
  const log: Extraction['log'] = [...ingest.log]
  const abort = new AbortController()
  res.on('close', () => !res.writableFinished && abort.abort())
  const rep = replayForIngest(ingest)
  if (rep) {
    send({ type: 'stage', stage: 'Membaca dokumen', status: 'done', detail: ingest.log[0]?.detail })
    await playReplay(rep, send, abort.signal)
    return void res.end()
  }
  try {
    send({ type: 'stage', stage: 'Membaca dokumen', status: 'done', detail: ingest.log[0]?.detail })
    const out = await extractDraft(ingest, orgRoles, (stage, status, detail) => send({ type: 'stage', stage, status, detail }), abort.signal, aliases)
    const d = out.draft
    // Samakan orgRole dengan judul jabatan resmi (model kadang menulis singkatannya).
    if (positions.length) for (const a of d.actors) if (a.orgRole) a.orgRole = findPosition(positions, a.orgRole)?.title ?? a.orgRole
    const internal = d.actors.filter((a) => !a.external).length
    const external = d.actors.length - internal
    let gateways = 0
    let tasks = 0
    const count = (els: typeof d.flow) => {
      for (const e of els) {
        if (e.kind === 'gateway') gateways++
        if (e.kind === 'task' || e.kind === 'subProcess' || e.kind === 'callActivity') tasks++
        count(e.flow ?? [])
        e.branches?.forEach((b) => count(b.path))
        e.boundaryEvents?.forEach((b) => count(b.path))
      }
    }
    count(d.flow)
    log.push({ stage: 'Ekstraksi proses', detail: `${internal} aktor internal, ${external} pihak eksternal, ${tasks} aktivitas, ${gateways} gateway` })
    log.push({
      stage: 'Validasi struktur',
      detail: out.errors.length ? `${out.errors.length} error tersisa setelah ${out.attempts} percobaan` : `Lolos validator (${out.attempts} percobaan) · ${d.questions.length} pertanyaan`,
    })
    send({ type: 'stage', stage: 'Validasi struktur', status: out.errors.length ? 'error' : 'done', detail: log.at(-1)!.detail })
    const mapped = d.actors.filter((a) => !a.external && a.orgRole && a.orgRole !== a.name)
    log.push({
      stage: 'Pemetaan jabatan',
      detail: orgRoles.length ? (mapped.length ? mapped.map((a) => `${a.name} → ${a.orgRole}`).join(' · ') : 'Nama aktor sudah sama dengan jabatan') : 'Daftar jabatan tidak diberikan',
    })
    send({ type: 'stage', stage: 'Pemetaan jabatan', status: 'done', detail: log.at(-1)!.detail })
    const compiled = compileDraft(d, {}, orgRoles)
    log.push({ stage: 'Kompilasi BPMN', detail: `BPMN 2.0 + DI · ${compiled.graph.nodes.length} elemen${compiled.warnings.length ? ` · ${compiled.warnings.length} catatan` : ''}` })
    send({ type: 'stage', stage: 'Kompilasi BPMN', status: 'done', detail: log.at(-1)!.detail })
    const lint = await lintXml(toBpmnXml({ id: 'lint', processName: d.name, segments: ingest.segments, questions: d.questions }, compiled.graph))
    const lintErr = lint.filter((i) => i.severity === 'error').length
    log.push({
      stage: 'BPMN Linter',
      detail: lint.length ? `${lintErr} error · ${lint.length - lintErr} warning (aturan bpmn.id/rules)` : 'Lolos semua aturan bpmn.id/rules',
    })
    send({ type: 'stage', stage: 'BPMN Linter', status: 'done', detail: log.at(-1)!.detail })

    const questions: Question[] = d.questions.map((q) => ({
      id: q.id,
      about: q.aboutId ? sid(q.aboutId) : '',
      refs: q.sourceRefs,
      text: q.text,
      why: q.why,
      options: q.options.map((o) => ({ id: o.id, label: o.label, hint: o.hint })),
    }))
    const extraction: Extraction = {
      id: `${varName(d.name).slice(0, 40)}_${randomUUID().slice(0, 6)}`,
      title: ingest.title,
      processName: d.name,
      fileName: ingest.fileName,
      kind: ingest.kind,
      kindLabel: ingest.kindLabel,
      identity: ingest.identity,
      segments: ingest.segments,
      orgRoles,
      draft: d,
      questions,
      model: currentModel(),
      attempts: out.attempts,
      errors: out.errors,
      log,
      context: ingest.context,
      flow: out.flow,
      artifactsPending: out.artifactsPending,
    }
    send({ type: 'result', extraction })
  } catch (e) {
    if (abort.signal.aborted) return void res.end()
    console.error(e)
    send({ type: 'error', message: e instanceof Error ? e.message : String(e) })
  }
  res.end()
})

// Tahap 5 ulang setiap kali analis menjawab pertanyaan. Deterministik, tanpa LLM.
const ArtifactsSchema = z.object({
  extraction: IngestSchema.omit({ log: true }).extend({
    orgRoles: z.array(z.string().max(120)).max(200).default([]),
    flow: z.object({ wire: z.unknown(), text: z.string().max(400_000) }),
  }),
})

app.post('/api/artifacts', async (req, res, next) => {
  const parsed = ArtifactsSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Permintaan tidak valid', issues: parsed.error.issues.slice(0, 5) })
  try {
    const x = parsed.data.extraction
    const ingest: IngestResult = { ...x, log: [] }
    const base = parseDraft(fromWire(x.flow.wire))
    if (!base.ok) return res.status(400).json({ error: 'Alur tidak valid', issues: base.errors.slice(0, 5) })
    const out = { draft: base.draft, attempts: 0, errors: validateDraft(base.draft, x.segments.map((s) => s.id)), flow: x.flow }
    res.json(await extractArtifacts(ingest, x.orgRoles, out, () => {}))
  } catch (e) {
    next(e)
  }
})

app.post('/api/pdp', async (req, res, next) => {
  try {
    if (!embeddingsEnabled()) return res.status(503).json({ error: 'Layanan embedding belum dikonfigurasi.' })
    const { labels } = z.object({ labels: z.array(z.string().max(200)).max(200) }).parse(req.body)
    res.json({ tags: await classifyLabels(labels) })
  } catch (e) {
    next(e)
  }
})

app.post('/api/compile', async (req, res, next) => {
  const parsed = CompileSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Permintaan tidak valid', issues: parsed.error.issues.slice(0, 5) })
  try {
    const { extraction: x, answers } = parsed.data
    const { graph, warnings } = compileDraft(x.draft, answers, x.orgRoles)
    const xml = toBpmnXml({ id: x.id, processName: x.processName, segments: x.segments, questions: x.draft.questions }, graph)
    const body: CompileResult = { graph, xml, warnings, lint: await lintXml(xml) }
    res.json(body)
  } catch (e) {
    next(e)
  }
})

// ── Governance & Compliance Guardrail ──

// Pustaka regulasi: eksternal bawaan + internal unggahan perusahaan.
app.get('/api/regulations', async (req, res, next) => {
  try {
    res.json({ regulations: (await listRegulations(req.auth!.company.id)).map(summarize) })
  } catch (e) {
    next(e)
  }
})

app.get('/api/regulations/:id', async (req, res, next) => {
  try {
    const reg = (await listRegulations(req.auth!.company.id)).find((r) => r.id === req.params.id)
    if (!reg) return res.status(404).json({ error: 'Regulasi tidak ditemukan.' })
    res.json(reg)
  } catch (e) {
    next(e)
  }
})

// Unggah regulasi internal (.docx/.pdf/.txt atau teks). Regulasi eksternal sudah tersedia bawaan.
app.post('/api/regulations', upload.single('file'), async (req, res, next) => {
  try {
    await ensureDbIdentity(req.auth!)
    const reg = req.file
      ? await ingestRegulation(req.auth!, { buffer: req.file.buffer, fileName: Buffer.from(req.file.originalname, 'latin1').toString('utf8') })
      : await ingestRegulation(req.auth!, {
          ...z.object({ text: z.string().min(1).max(150_000), fileName: z.string().max(200).default('Teks regulasi internal') }).parse(req.body),
        })
    res.status(201).json(summarize(reg))
  } catch (e) {
    next(e)
  }
})

app.delete('/api/regulations/:id', async (req, res, next) => {
  try {
    const r = await deleteRegulation(req.auth!, String(req.params.id))
    if (r === 'not-found') return res.status(404).json({ error: 'Regulasi internal tidak ditemukan (regulasi eksternal bawaan tidak bisa dihapus).' })
    if (r === 'forbidden') return res.status(403).json({ error: 'Hanya admin atau pengunggahnya yang dapat menghapus regulasi ini.' })
    res.status(204).end()
  } catch (e) {
    next(e)
  }
})

app.get('/api/sops', async (req, res, next) => {
  try {
    res.json({ sops: await listSops(req.auth!.company.id) })
  } catch (e) {
    next(e)
  }
})

app.get('/api/sops/:id', async (req, res, next) => {
  try {
    const sop = await getSop(req.auth!.company.id, String(req.params.id))
    if (!sop) return res.status(404).json({ error: 'SOP tidak ditemukan.' })
    res.json(sop)
  } catch (e) {
    next(e)
  }
})

app.post('/api/sops', async (req, res, next) => {
  try {
    const input = CreateSopSchema.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'Data SOP tidak valid.', issues: input.error.issues.slice(0, 5) })
    await ensureDbIdentity(req.auth!)
    res.status(201).json(await createSop(req.auth!, input.data))
  } catch (e) {
    next(e)
  }
})

app.patch('/api/sops/:id', async (req, res, next) => {
  try {
    const patch = UpdateSopSchema.safeParse(req.body)
    if (!patch.success) return res.status(400).json({ error: 'Perubahan SOP tidak valid.', issues: patch.error.issues.slice(0, 5) })
    const sop = await updateSop(req.auth!.company.id, String(req.params.id), patch.data)
    if (!sop) return res.status(404).json({ error: 'SOP tidak ditemukan.' })
    res.json(sop)
  } catch (e) {
    next(e)
  }
})

app.delete('/api/sops/:id', async (req, res, next) => {
  try {
    if (!(await deleteSop(req.auth!.company.id, String(req.params.id)))) return res.status(404).json({ error: 'SOP tidak ditemukan.' })
    res.status(204).end()
  } catch (e) {
    next(e)
  }
})

const ComplianceSchema = CompileSchema.extend({ regulationIds: z.array(z.string().max(120)).min(1).max(100) })

// Graph RAG + Compliance Agent + Audit Agent. Progres dikirim sebagai NDJSON.
app.post('/api/compliance', async (req, res) => {
  const parsed = ComplianceSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Permintaan tidak valid', issues: parsed.error.issues.slice(0, 5) })
  const { extraction: x, answers, regulationIds } = parsed.data
  const wanted = new Set(regulationIds)
  const regulations = (await listRegulations(req.auth!.company.id)).filter((r) => wanted.has(r.id))
  if (!regulations.length) return res.status(400).json({ error: 'Pilih minimal satu regulasi.' })
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache')
  const send = (ev: ComplianceEvent) => void (res.writableEnded || res.destroyed || res.write(`${JSON.stringify(ev)}\n`))
  const gone = new AbortController()
  res.on('close', () => !res.writableFinished && gone.abort())
  try {
    // Kunci tanpa nama model: hasil lama tetap dipakai saat LLM diganti; report.model mencatat model pembuatnya.
    const key = cacheKey('compliance', AUDIT_V, JSON.stringify(x), answersKey(answers), regulations.map((r) => r.id).sort().join(','))
    adoptLegacy(key, (m) => cacheKey('compliance', AUDIT_V, m, JSON.stringify(x), answersKey(answers), regulations.map((r) => r.id).sort().join(',')))
    const report = await sharedRun(
      AUDIT_DIR,
      key,
      async (progress, signal) => {
        // Graph dikompilasi ulang di server dari IR + jawaban, jadi ID elemen sama dengan yang tampil di UI.
        const { graph } = compileDraft(x.draft, answers, x.orgRoles)
        return checkCompliance({ graph, processName: x.processName, segments: x.segments, answers, regulations }, progress, signal)
      },
      () => true,
      (stage, status, detail) => send({ type: 'stage', stage, status, detail }),
      gone.signal,
    )
    send({ type: 'result', report })
  } catch (e) {
    if (res.destroyed || gone.signal.aborted) return void res.end()
    console.error(e)
    send({ type: 'error', message: e instanceof Error ? e.message : String(e) })
  }
  res.end()
})

// SOP Gap & Redundancy Inspector: detektor pola + Inspector Agent. Progres dikirim sebagai NDJSON.
app.post('/api/inspect', async (req, res) => {
  const parsed = CompileSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Permintaan tidak valid', issues: parsed.error.issues.slice(0, 5) })
  const { extraction: x, answers } = parsed.data
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache')
  const send = (ev: InspectEvent) => void (res.writableEnded || res.destroyed || res.write(`${JSON.stringify(ev)}\n`))
  const gone = new AbortController()
  res.on('close', () => !res.writableFinished && gone.abort())
  try {
    const key = cacheKey('inspect', AUDIT_V, JSON.stringify(x), answersKey(answers))
    adoptLegacy(key, (m) => cacheKey('inspect', AUDIT_V, m, JSON.stringify(x), answersKey(answers)))
    const report = await sharedRun(
      AUDIT_DIR,
      key,
      async (progress, signal) => {
        // Graph dikompilasi ulang di server dari IR + jawaban, jadi ID elemen sama dengan yang tampil di UI.
        const { graph } = compileDraft(x.draft, answers, x.orgRoles)
        return inspectProcess({ graph, processName: x.processName, segments: x.segments, answers, questions: x.draft.questions }, progress, signal)
      },
      (r) => !r.log.some((l) => l.detail.startsWith('Gagal')),
      (stage, status, detail) => send({ type: 'stage', stage, status, detail }),
      gone.signal,
    )
    send({ type: 'result', report })
  } catch (e) {
    if (res.destroyed || gone.signal.aborted) return void res.end()
    console.error(e)
    send({ type: 'error', message: e instanceof Error ? e.message : String(e) })
  }
  res.end()
})

// Produksi: sajikan hasil build Vite dari server yang sama.
const dist = path.resolve(import.meta.dirname, '../dist')
if (existsSync(dist)) {
  app.use(express.static(dist))
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')))
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message = err instanceof z.ZodError ? 'Permintaan tidak valid' : err instanceof Error ? err.message : String(err)
  const status = err instanceof z.ZodError || (err instanceof multer.MulterError) ? 400 : ((err as { status?: number }).status ?? 500)
  if (status === 500) console.error(err)
  res.status(status).json({ error: message })
})

const port = Number(process.env.PORT || 8787)
app.listen(port, () => console.log(`FlowForge API di http://localhost:${port} · model ${MODEL}`))

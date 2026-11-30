import './env'
import express, { type NextFunction, type Request, type Response } from 'express'
import multer from 'multer'
import { existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { z } from 'zod'
import type { CompileResult, ExtractEvent, Extraction, IngestResult } from '../shared/api'
import type { ComplianceEvent } from '../shared/compliance'
import { ProcessDraftSchema } from '../shared/ir'
import type { Question } from '../shared/types'
import { toBpmnXml } from './bpmn'
import { compileDraft, sid, varName } from './compile'
import { currentModel, extractDraft, MODEL } from './gemini'
import { ingestFile, ingestText } from './ingest'
import { checkCompliance } from './compliance'
import { deleteRegulation, ingestRegulation, listRegulations, summarize } from './regulations'

const app = express()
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
  res.json({ ok: true, model: currentModel(), primaryModel: MODEL, gemini: Boolean(process.env.GEMINI_API_KEY) })
})

// Tahap 1: dokumen → segmen bernomor.
app.post('/api/ingest', upload.single('file'), async (req, res, next) => {
  try {
    let result: IngestResult
    if (req.file) {
      result = await ingestFile(req.file.buffer, Buffer.from(req.file.originalname, 'latin1').toString('utf8'))
    } else {
      const text = z.object({ text: z.string().min(1).max(200_000) }).parse(req.body).text
      result = ingestText(text)
    }
    if (!result.segments.length) return res.status(422).json({ error: 'Tidak ada langkah prosedur yang terbaca dari dokumen ini.' })
    result.log = [
      { stage: 'Membaca dokumen', detail: `${result.segments.length} ${result.kind === 'sop-ap' ? 'baris' : 'kalimat'} dinomori ${result.segments[0].id}–${result.segments.at(-1)!.id}` },
      ...result.log.filter((l) => l.stage !== 'Membaca dokumen'),
    ]
    res.json(result)
  } catch (e) {
    next(e)
  }
})

// Tahap 2–5: ekstraksi Gemini + validasi + retry + kompilasi. Progres dikirim sebagai NDJSON.
app.post('/api/extract', async (req, res) => {
  const parsed = ExtractSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Permintaan tidak valid', issues: parsed.error.issues.slice(0, 5) })
  const { ingest, orgRoles } = parsed.data
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache')
  const send = (ev: ExtractEvent) => res.write(`${JSON.stringify(ev)}\n`)
  const log: Extraction['log'] = [...ingest.log]
  const abort = new AbortController()
  res.on('close', () => !res.writableFinished && abort.abort())
  try {
    send({ type: 'stage', stage: 'Membaca dokumen', status: 'done', detail: ingest.log[0]?.detail })
    const out = await extractDraft(ingest, orgRoles, (stage, status, detail) => send({ type: 'stage', stage, status, detail }), abort.signal)
    const d = out.draft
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
app.post('/api/compile', (req, res) => {
  const parsed = CompileSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Permintaan tidak valid', issues: parsed.error.issues.slice(0, 5) })
  const { extraction: x, answers } = parsed.data
  const { graph, warnings } = compileDraft(x.draft, answers, x.orgRoles)
  const xml = toBpmnXml({ id: x.id, processName: x.processName, segments: x.segments, questions: x.draft.questions }, graph)
  const body: CompileResult = { graph, xml, warnings }
  res.json(body)
})

// ── Governance & Compliance Guardrail ──

// Pustaka regulasi: eksternal bawaan + internal unggahan perusahaan.
app.get('/api/regulations', async (_req, res, next) => {
  try {
    res.json({ regulations: (await listRegulations()).map(summarize) })
  } catch (e) {
    next(e)
  }
})

app.get('/api/regulations/:id', async (req, res, next) => {
  try {
    const reg = (await listRegulations()).find((r) => r.id === req.params.id)
    if (!reg) return res.status(404).json({ error: 'Regulasi tidak ditemukan.' })
    res.json(reg)
  } catch (e) {
    next(e)
  }
})

// Unggah regulasi internal (.docx/.pdf/.txt atau teks). Regulasi eksternal sudah tersedia bawaan.
app.post('/api/regulations', upload.single('file'), async (req, res, next) => {
  try {
    const reg = req.file
      ? await ingestRegulation({ buffer: req.file.buffer, fileName: Buffer.from(req.file.originalname, 'latin1').toString('utf8') })
      : await ingestRegulation({
          ...z.object({ text: z.string().min(1).max(150_000), fileName: z.string().max(200).default('Teks regulasi internal') }).parse(req.body),
        })
    res.status(201).json(summarize(reg))
  } catch (e) {
    next(e)
  }
})

app.delete('/api/regulations/:id', async (req, res) => {
  if (!(await deleteRegulation(req.params.id))) return res.status(404).json({ error: 'Regulasi internal tidak ditemukan (regulasi eksternal bawaan tidak bisa dihapus).' })
  res.status(204).end()
})

const ComplianceSchema = CompileSchema.extend({ regulationIds: z.array(z.string().max(120)).min(1).max(100) })

// Graph RAG + Compliance Agent + Audit Agent. Progres dikirim sebagai NDJSON.
app.post('/api/compliance', async (req, res) => {
  const parsed = ComplianceSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Permintaan tidak valid', issues: parsed.error.issues.slice(0, 5) })
  const { extraction: x, answers, regulationIds } = parsed.data
  const wanted = new Set(regulationIds)
  const regulations = (await listRegulations()).filter((r) => wanted.has(r.id))
  if (!regulations.length) return res.status(400).json({ error: 'Pilih minimal satu regulasi.' })
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache')
  const send = (ev: ComplianceEvent) => res.write(`${JSON.stringify(ev)}\n`)
  const abort = new AbortController()
  res.on('close', () => !res.writableFinished && abort.abort())
  try {
    // Graph dikompilasi ulang di server dari IR + jawaban, jadi ID elemen sama dengan yang tampil di UI.
    const { graph } = compileDraft(x.draft, answers, x.orgRoles)
    const report = await checkCompliance(
      { graph, processName: x.processName, segments: x.segments, answers, regulations },
      (stage, status, detail) => send({ type: 'stage', stage, status, detail }),
      abort.signal,
    )
    send({ type: 'result', report })
  } catch (e) {
    if (abort.signal.aborted) return void res.end()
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
  const status = err instanceof z.ZodError || (err instanceof multer.MulterError) ? 400 : 500
  if (status === 500) console.error(err)
  res.status(status).json({ error: message })
})

const port = Number(process.env.PORT || 8787)
app.listen(port, () => console.log(`FlowForge API di http://localhost:${port} · model ${MODEL}`))

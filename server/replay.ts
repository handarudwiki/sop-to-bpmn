import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { ExtractEvent, Extraction, IngestResult } from '../shared/api'

// Mode demo: berkas di demo/replay diputar ulang dari hasil ekstraksi aslinya; berkas lain tetap lewat LLM.
export interface Replay {
  name: string
  sha256: string[]
  ingest: IngestResult
  extraction: Extraction
}
type StageEvent = Extract<ExtractEvent, { type: 'stage' }>

const DIR = path.resolve(import.meta.dirname, '../demo/replay')

export const fingerprint = (x: { fileName: string; segments: { id: string; text: string }[] }) =>
  createHash('sha256')
    .update(JSON.stringify([x.fileName, x.segments.map((s) => [s.id, s.text])]))
    .digest('hex')

let cache: Replay[] | null = null
function all(): Replay[] {
  if (cache) return cache
  cache = existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(DIR, f), 'utf8')) as Replay) : []
  return cache
}

export function replayForFile(buf: Buffer): Replay | undefined {
  const sha = createHash('sha256').update(buf).digest('hex')
  return all().find((r) => r.sha256.includes(sha))
}

export function replayForIngest(ing: { fileName: string; segments: { id: string; text: string }[] }): Replay | undefined {
  const fp = fingerprint(ing)
  return all().find((r) => fingerprint(r.extraction) === fp)
}

export function replayPlan(x: Extraction): { waitMs: number; event: StageEvent }[] {
  const detail = (stage: string) => x.log.find((l) => l.stage === stage)?.detail
  const unit = x.kind === 'prosa' ? 'kalimat' : 'baris'
  const tries = Math.max(1, x.attempts)
  const d = x.draft as { dataObjects?: unknown[]; dataStores?: unknown[]; messages?: unknown[]; annotations?: unknown[] }
  const steps: { waitMs: number; event: StageEvent }[] = []
  const at = (waitMs: number, stage: string, status: StageEvent['status'], text?: string) => steps.push({ waitMs, event: { type: 'stage', stage, status, detail: text } })
  const draftMs = Math.floor(45_000 / tries)
  at(0, 'Ekstraksi proses', 'running', `AI membaca ${x.segments.length} ${unit} SOP`)
  for (let i = 2; i <= tries; i++) at(draftMs, 'Ekstraksi proses', 'running', `Percobaan ${i}: memperbaiki bagian yang belum valid`)
  at(45_000 - draftMs * (tries - 1), 'Ekstraksi proses', 'done', detail('Ekstraksi proses'))
  at(0, 'Validasi struktur', 'running', 'Memeriksa susunan alur')
  at(12_000, 'Validasi struktur', x.errors.length ? 'error' : 'done', detail('Validasi struktur'))
  at(0, 'Data & artifact', 'running', 'Data object, data store, message flow, anotasi')
  at(18_000, 'Data & artifact', 'done', `${(d.dataObjects?.length ?? 0) + (d.dataStores?.length ?? 0)} data · ${d.messages?.length ?? 0} message flow · ${d.annotations?.length ?? 0} anotasi`)
  for (const stage of ['Pemetaan jabatan', 'Kompilasi BPMN', 'BPMN Linter']) {
    at(0, stage, 'running')
    at(5_000, stage, 'done', detail(stage))
  }
  return steps
}

export async function playReplay(r: Replay, send: (ev: ExtractEvent) => void, signal: AbortSignal): Promise<void> {
  for (const s of replayPlan(r.extraction)) {
    if (s.waitMs) await new Promise((ok) => setTimeout(ok, s.waitMs))
    if (signal.aborted) return
    send(s.event)
  }
  send({ type: 'result', extraction: structuredClone(r.extraction) })
}

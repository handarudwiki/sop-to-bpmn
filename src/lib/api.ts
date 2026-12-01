import type { Answers, CompileResult, ExtractEvent, Extraction, IngestResult } from '@shared/api'
import type { ComplianceEvent, ComplianceReport, Regulation, RegulationSummary } from '@shared/compliance'
import type { InspectEvent, InspectReport } from '@shared/inspector'
import type { SopDeployed, SopDoc, SopListItem, SopSummary } from '@shared/sop'

async function json<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T
  const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }))
  if (!res.ok) throw Object.assign(new Error((body as { error?: string }).error ?? `HTTP ${res.status}`), { status: res.status })
  return body as T
}

const send = (method: string, body?: unknown, signal?: AbortSignal): RequestInit => ({
  method,
  headers: body === undefined ? undefined : { 'content-type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
  signal,
})


/** POST yang membalas NDJSON (progres bertahap), diakhiri event `result` atau `error`. */
async function ndjson<E extends { type: string }>(url: string, body: unknown, onEvent: (ev: E) => void, signal?: AbortSignal): Promise<void> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })
  if (!res.ok || !res.body) await json(res)
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (value) buf += value
    const lines = buf.split('\n')
    buf = done ? '' : lines.pop()!
    for (const line of lines.filter(Boolean)) {
      const ev = JSON.parse(line) as E
      onEvent(ev)
      if (ev.type === 'error') throw new Error((ev as unknown as { message: string }).message)
    }
    if (done) break
  }
}

export interface PdfSection {
  title: string
  from: number
  to: number
  count: number
}

export async function pdfSections(file: File, signal?: AbortSignal): Promise<{ pages: number; sections: PdfSection[] }> {
  const fd = new FormData()
  fd.append('file', file)
  return json(await fetch('/api/ingest/sections', { method: 'POST', body: fd, signal }))
}

export async function ingestFile(file: File, signal?: AbortSignal, pages?: string): Promise<IngestResult> {
  const fd = new FormData()
  fd.append('file', file)
  if (pages) fd.append('pages', pages)
  return json(await fetch('/api/ingest', { method: 'POST', body: fd, signal }))
}

export async function ingestText(text: string, signal?: AbortSignal): Promise<IngestResult> {
  return json(await fetch('/api/ingest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal }))
}

/** Ekstraksi dengan progres bertahap (NDJSON). */
export async function extract(ingest: IngestResult, orgRoles: string[], onEvent: (ev: ExtractEvent) => void, signal?: AbortSignal): Promise<Extraction> {
  let result = null as Extraction | null
  await ndjson<ExtractEvent>(
    '/api/extract',
    { ingest, orgRoles },
    (ev) => {
      onEvent(ev)
      if (ev.type === 'result') result = ev.extraction
    },
    signal,
  )
  if (!result) throw new Error('Server berhenti sebelum mengirim hasil ekstraksi.')
  return result
}

const compileBody = ({ id, processName, segments, draft, orgRoles }: Extraction) => ({ id, processName, segments, draft, orgRoles })

export async function classifyPdp(labels: string[], signal?: AbortSignal): Promise<({ cat: 'spesifik' | 'umum' | 'bebas'; jenis: string; pasal: string } | null)[]> {
  return (await json<{ tags: ({ cat: 'spesifik' | 'umum' | 'bebas'; jenis: string; pasal: string } | null)[] }>(await fetch('/api/pdp', send('POST', { labels }, signal)))).tags
}

export async function completeArtifacts(extraction: Extraction, signal?: AbortSignal): Promise<{ draft: Extraction['draft']; errors: string[] }> {
  const { segments, orgRoles, flow, title, kind, kindLabel, identity, fileName, context } = extraction
  return json(await fetch('/api/artifacts', send('POST', { extraction: { segments, orgRoles, flow, title, kind, kindLabel, identity, fileName, context: context ?? '' } }, signal)))
}

export async function compile(extraction: Extraction, answers: Answers, signal?: AbortSignal): Promise<CompileResult> {
  return json(
    await fetch('/api/compile', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ extraction: compileBody(extraction), answers }),
      signal,
    }),
  )
}

// ── Governance & Compliance Guardrail ──

export async function listRegulations(signal?: AbortSignal): Promise<RegulationSummary[]> {
  return (await json<{ regulations: RegulationSummary[] }>(await fetch('/api/regulations', { signal }))).regulations
}

export async function getRegulation(id: string, signal?: AbortSignal): Promise<Regulation> {
  return json(await fetch(`/api/regulations/${encodeURIComponent(id)}`, { signal }))
}

/** Unggah regulasi internal perusahaan; LLM memecahnya menjadi ketentuan. */
export async function uploadRegulation(file: File, signal?: AbortSignal): Promise<RegulationSummary> {
  const fd = new FormData()
  fd.append('file', file)
  return json(await fetch('/api/regulations', { method: 'POST', body: fd, signal }))
}

export async function deleteRegulation(id: string): Promise<void> {
  return json(await fetch(`/api/regulations/${encodeURIComponent(id)}`, send('DELETE')))
}

export async function checkCompliance(
  extraction: Extraction,
  answers: Answers,
  regulationIds: string[],
  onEvent: (ev: ComplianceEvent) => void,
  signal?: AbortSignal,
): Promise<ComplianceReport> {
  let report = null as ComplianceReport | null
  await ndjson<ComplianceEvent>(
    '/api/compliance',
    { extraction: compileBody(extraction), answers, regulationIds },
    (ev) => {
      onEvent(ev)
      if (ev.type === 'result') report = ev.report
    },
    signal,
  )
  if (!report) throw new Error('Server berhenti sebelum mengirim hasil pemeriksaan.')
  return report
}

export async function inspectSop(extraction: Extraction, answers: Answers, onEvent: (ev: InspectEvent) => void, signal?: AbortSignal): Promise<InspectReport> {
  let report = null as InspectReport | null
  await ndjson<InspectEvent>(
    '/api/inspect',
    { extraction: compileBody(extraction), answers },
    (ev) => {
      onEvent(ev)
      if (ev.type === 'result') report = ev.report
    },
    signal,
  )
  if (!report) throw new Error('Server berhenti sebelum mengirim hasil inspeksi.')
  return report
}

export async function listSops(signal?: AbortSignal): Promise<SopListItem[]> {
  return (await json<{ sops: SopListItem[] }>(await fetch('/api/sops', { signal }))).sops
}

export async function getSopDoc(id: string, signal?: AbortSignal): Promise<SopDoc> {
  return json(await fetch(`/api/sops/${encodeURIComponent(id)}`, { signal }))
}

export async function createSopDoc(extraction: Extraction, source: string, summary: SopSummary): Promise<SopListItem> {
  return json(await fetch('/api/sops', send('POST', { extraction, source, summary })))
}

export async function updateSopDoc(
  id: string,
  patch: { answers?: Record<string, string>; decisions?: SopDoc['decisions']; summary?: SopSummary; deployed?: SopDeployed | null; proposals?: SopDoc['proposals'] },
): Promise<SopListItem> {
  return json(await fetch(`/api/sops/${encodeURIComponent(id)}`, send('PATCH', patch)))
}

export async function deleteSopDoc(id: string): Promise<void> {
  await json(await fetch(`/api/sops/${encodeURIComponent(id)}`, send('DELETE')))
}

import type { Answers, CompileResult, ExtractEvent, Extraction, IngestResult } from '@shared/api'

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }))
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`)
  return body as T
}

export async function ingestFile(file: File, signal?: AbortSignal): Promise<IngestResult> {
  const fd = new FormData()
  fd.append('file', file)
  return json(await fetch('/api/ingest', { method: 'POST', body: fd, signal }))
}

export async function ingestText(text: string, signal?: AbortSignal): Promise<IngestResult> {
  return json(await fetch('/api/ingest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal }))
}

/** Ekstraksi dengan progres bertahap (NDJSON). */
export async function extract(ingest: IngestResult, orgRoles: string[], onEvent: (ev: ExtractEvent) => void, signal?: AbortSignal): Promise<Extraction> {
  const res = await fetch('/api/extract', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ingest, orgRoles }), signal })
  if (!res.ok || !res.body) await json(res)
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buf = ''
  let result: Extraction | null = null
  for (;;) {
    const { value, done } = await reader.read()
    if (value) buf += value
    const lines = buf.split('\n')
    buf = done ? '' : lines.pop()!
    for (const line of lines.filter(Boolean)) {
      const ev = JSON.parse(line) as ExtractEvent
      onEvent(ev)
      if (ev.type === 'error') throw new Error(ev.message)
      if (ev.type === 'result') result = ev.extraction
    }
    if (done) break
  }
  if (!result) throw new Error('Server berhenti sebelum mengirim hasil ekstraksi.')
  return result
}

export async function compile(extraction: Extraction, answers: Answers, signal?: AbortSignal): Promise<CompileResult> {
  const { id, processName, segments, draft, orgRoles } = extraction
  return json(
    await fetch('/api/compile', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ extraction: { id, processName, segments, draft, orgRoles }, answers }),
      signal,
    }),
  )
}

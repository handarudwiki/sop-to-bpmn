import type { Answers, CompileResult, ExtractEvent, Extraction, IngestResult } from '@shared/api'
import type { Company, Me, Member, Role } from '@shared/auth'
import type { ComplianceEvent, ComplianceReport, Regulation, RegulationSummary, Sector } from '@shared/compliance'
import type { OrgPosition, OrgStructure } from '@shared/org'
import type { InspectEvent, InspectReport } from '@shared/inspector'

/** Sesi habis/tidak ada: AuthProvider mendengarkan event ini dan menampilkan halaman masuk. */
export const UNAUTHORIZED = 'ff:unauthorized'

async function json<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T
  const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }))
  if (res.status === 401 && !res.url.includes('/api/auth/login')) window.dispatchEvent(new Event(UNAUTHORIZED))
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`)
  return body as T
}

const send = (method: string, body?: unknown, signal?: AbortSignal): RequestInit => ({
  method,
  headers: body === undefined ? undefined : { 'content-type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
  signal,
})

// ── Login & perusahaan ──

export const me = async (): Promise<Me | null> => {
  const res = await fetch('/api/auth/me')
  if (res.status === 401) return null
  return json(res)
}
export const login = async (email: string, password: string): Promise<Me> => json(await fetch('/api/auth/login', send('POST', { email, password })))
export const register = async (b: { companyName: string; sector: Sector; name: string; email: string; password: string }): Promise<Me> =>
  json(await fetch('/api/auth/register', send('POST', b)))
export const logout = async (): Promise<void> => json(await fetch('/api/auth/logout', send('POST')))
export const updateCompany = async (b: { name: string; sector: Sector }): Promise<Company> => json(await fetch('/api/company', send('PATCH', b)))
export const listMembers = async (): Promise<Member[]> => (await json<{ members: Member[] }>(await fetch('/api/company/members'))).members
export const addMember = async (b: { name: string; email: string; password: string; role: Role }): Promise<Member> => json(await fetch('/api/company/members', send('POST', b)))
export const removeMember = async (id: string): Promise<void> => json(await fetch(`/api/company/members/${encodeURIComponent(id)}`, send('DELETE')))

// ── Struktur organisasi ──

export const getOrg = async (signal?: AbortSignal): Promise<OrgStructure> => json(await fetch('/api/org', { signal }))
export const saveOrg = async (b: { positions: OrgPosition[]; source: OrgStructure['source']; fileName?: string }): Promise<OrgStructure> =>
  json(await fetch('/api/org', send('PUT', b)))
export async function extractOrg(file: File): Promise<{ positions: OrgPosition[]; warnings: string[] }> {
  const fd = new FormData()
  fd.append('file', file)
  return json(await fetch('/api/org/extract', { method: 'POST', body: fd }))
}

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

/** Unggah regulasi internal perusahaan; Gemini memecahnya menjadi ketentuan. */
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

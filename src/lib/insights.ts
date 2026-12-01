import { useEffect, useSyncExternalStore } from 'react'
import {
  anomaly,
  consistency,
  describe,
  drift,
  formalities,
  queueVsWork,
  type Formality,
  type StepTime,
  implicitRules,
  institutionalMemory,
  isApproval,
  type Anomaly,
  type Consistency,
  type Drift,
  type EventLog,
  type Memory,
  type Rule,
} from '../../shared/insight'
import { sampleLog } from '../data/sampleLog'
import { akPost } from './ak'
import { detectDomain, type CardId } from '../../shared/domain'
import { servicePromise } from './promise'

export interface Need {
  ok: boolean
  have: number
  need: number
  unit: string
  hint: string
}

export interface Analysis {
  cases: number
  from: number
  to: number
  activities: string[]
  decision: string | null
  rules: Rule[]
  memory: Memory[]
  consistency: Consistency | null
  anomaly: Anomaly | null
  drift: Drift | null
  reasonActivity: string | null
  reworkHoursPerMonth: number
  queue: StepTime[]
  formal: Formality[]
  domain: string
  domainHits: string[]
  needs: Record<CardId, Need>
}

const decisionCandidates = (log: EventLog) => {
  const counts = new Map<string, Set<string>>()
  for (const c of log.cases) for (const e of c.events) if (e.outcome) counts.set(e.activity, (counts.get(e.activity) ?? new Set()).add(e.outcome.toLowerCase()))
  return [...counts].filter(([, o]) => o.size >= 2).map(([a]) => a)
}

export function analyze(log: EventLog): Analysis {
  const activities = [...new Set(log.cases.flatMap((c) => c.events.map((e) => e.activity)))]
  activities.sort((a, b) => avgIndex(log, a) - avgIndex(log, b))
  let decision: string | null = null
  let rules: Rule[] = []
  for (const a of decisionCandidates(log)) {
    const r = implicitRules(log, a)
    if (r.length > rules.length || (r.length && r.length === rules.length && r[0].support > rules[0].support)) {
      decision = a
      rules = r
    }
  }
  if (!decision) decision = decisionCandidates(log)[0] ?? null
  let best: Drift | null = null
  for (const a of activities) {
    const d = drift(log, a)
    if (d && (!best || Math.abs(d.after - d.before) > Math.abs(best.after - best.before))) best = d
  }
  const noted = activities.filter((a) => log.cases.some((c) => c.events.some((e) => e.activity === a && e.note && e.outcome && !isApproval(e.outcome))))
  const from = Math.min(...log.cases.map((c) => c.start))
  const to = Math.max(...log.cases.map((c) => c.end))
  let wait = 0
  for (const c of log.cases)
    c.events.forEach((e, i) => {
      if (!e.outcome || isApproval(e.outcome)) return
      const again = c.events.slice(i + 1).find((x) => x.activity === e.activity)
      if (again) wait += again.start - e.end
    })
  const months = Math.max(1, (to - from) / (30 * 864e5))
  const queue = queueVsWork(log)
  const formal = formalities(log)
  const cons = decision ? consistency(log, decision) : null
  const decided = decision ? log.cases.reduce((n, c) => n + c.events.filter((e) => e.activity === decision && e.outcome).length, 0) : 0
  const notes = log.cases.reduce((n, c) => n + c.events.filter((e) => e.note && e.outcome && !isApproval(e.outcome)).length, 0)
  const weeks = Math.floor((to - from) / (7 * 864e5))
  const fromAk = log.source === 'alurkerja'
  const need = (have: number, n: number, unit: string, hint: string): Need => ({ ok: have >= n, have, need: n, unit, hint })
  const dom = detectDomain([log.name, log.sopText ?? '', ...activities].join(' '))
  return {
    cases: log.cases.length,
    from,
    to,
    activities,
    decision,
    rules,
    memory: decision ? institutionalMemory(log, decision) : [],
    consistency: cons,
    anomaly: anomaly(log),
    drift: best,
    reasonActivity: noted[0] ?? null,
    reworkHoursPerMonth: Math.round(wait / 3600_000 / months),
    queue,
    formal,
    domain: dom.pack.id,
    domainHits: dom.hits,
    needs: {
      promise: need(
        servicePromise(log).reduce((n, r) => n + r.n, 0),
        3,
        'kasus selesai',
        log.promise ? `Butuh minimal 3 kasus selesai yang jenisnya cocok dengan ${log.promise.source}.` : 'Butuh standar waktu per jenis layanan (master data dengan kolom waktu) di AlurKerja.',
      ),
      queue: need(queue.reduce((n, q) => n + q.claimed, 0), 5, 'tugas ber-claim', fromAk ? 'Butuh tugas yang diambil lewat claim.' : 'Butuh waktu claim tugas, tersedia di data AlurKerja.'),
      formality: need(Math.max(0, ...formal.map((f) => f.n)), 15, 'keputusan', 'Butuh langkah persetujuan dengan minimal 15 keputusan.'),
      anomaly: need(Object.keys(log.sla ?? {}).length, 1, 'langkah ber-SLA', fromAk ? 'Atur SLA pada user task di modeler AlurKerja.' : 'Tambahkan kolom sla_jam di event log.'),
      rules: need(decided, 15, 'keputusan', 'Aturan tersirat butuh minimal 15 keputusan pada satu titik keputusan.'),
      backtest: need(log.cases.length, 5, 'kasus', 'Butuh minimal 5 kasus untuk diputar ulang.'),
      drift: need(weeks, 4, 'minggu', 'Butuh riwayat 4 minggu dengan beberapa kasus tiap minggu.'),
      reasons: need(notes, 1, 'catatan alasan', 'Butuh catatan alasan pada keputusan penolakan.'),
      memory: need(cons?.people.length ?? 0, 2, 'pemutus', 'Butuh minimal 2 pemutus pada keputusan yang sama.'),
      advice: need(decided, 5, 'keputusan', 'Butuh minimal 5 keputusan untuk mencari kasus serupa.'),
    },
  }
}

function avgIndex(log: EventLog, activity: string) {
  let sum = 0
  let n = 0
  for (const c of log.cases)
    c.events.forEach((e, i) => {
      if (e.activity === activity) {
        sum += i / Math.max(1, c.events.length - 1)
        n++
      }
    })
  return n ? sum / n : 1
}

const text = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const esc = (s: string) => text(s).replace(/"/g, '&quot;')

export function toDmn(rules: Rule[], decision: string | null, name: string): string {
  const inputs = [...new Set(rules.flatMap((r) => r.conditions.map((c) => c.attr)))]
  const numeric = new Set(rules.flatMap((r) => r.conditions.filter((c) => c.op !== 'eq').map((c) => c.attr)))
  const id = (s: string) => s.replace(/[^A-Za-z0-9_]/g, '_')
  const op = { eq: '', lt: '< ', lte: '<= ', gt: '> ', gte: '>= ' }
  const entry = (r: Rule, attr: string) => {
    const c = r.conditions.find((x) => x.attr === attr)
    if (!c) return '-'
    return c.op === 'eq' ? `"${c.value}"` : `${op[c.op]}${c.value}`
  }
  const outputs = [...new Set(rules.map((r) => r.outcome))]
  return `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="FlowForge_${id(name)}" name="${esc(name)}" namespace="https://flowforge.local/dmn">
  <decision id="Decision_${id(decision ?? 'keputusan')}" name="${esc(name)}">
    <decisionTable id="Table_${id(decision ?? 'keputusan')}" hitPolicy="FIRST">
${inputs.map((a) => `      <input id="Input_${id(a)}" label="${esc(a)}"><inputExpression id="Expr_${id(a)}" typeRef="${numeric.has(a) ? 'number' : 'string'}"><text>${text(a)}</text></inputExpression></input>`).join('\n')}
      <output id="Output_keputusan" label="keputusan" name="keputusan" typeRef="string">${outputs.length ? `<outputValues><text>${text(outputs.map((o) => `"${o}"`).join(','))}</text></outputValues>` : ''}</output>
${rules
  .map(
    (r, i) => `      <rule id="Rule_${i + 1}">
        <description>${text(`${r.conditions.map(describe).join(' dan ')}: ${Math.round(r.confidence * 100)}% dari ${r.support} kasus`)}</description>
${inputs.map((a, j) => `        <inputEntry id="Rule_${i + 1}_In_${j + 1}"><text>${text(entry(r, a))}</text></inputEntry>`).join('\n')}
        <outputEntry id="Rule_${i + 1}_Out"><text>${text(`"${r.outcome}"`)}</text></outputEntry>
      </rule>`,
  )
  .join('\n')}
    </decisionTable>
  </decision>
</definitions>
`
}

let current: EventLog | null = null
let cached: { log: EventLog; analysis: Analysis } | null = null
const listeners = new Set<() => void>()

export function currentLog(): EventLog {
  current ??= sampleLog()
  return current
}

export function setLog(log: EventLog) {
  current = log
  cached = null
  listeners.forEach((l) => l())
}

export function analysisOf(log: EventLog): Analysis {
  if (cached?.log !== log) cached = { log, analysis: analyze(log) }
  return cached.analysis
}

const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l))

export function useInsightLog(): EventLog {
  return useSyncExternalStore(subscribe, currentLog)
}

export interface AkLogs {
  status: 'idle' | 'loading' | 'ok' | 'error'
  logs: EventLog[]
  error?: string
  at?: number
  nextAt?: number
}
let akLogs: AkLogs = { status: 'idle', logs: [] }
const setAkLogs = (next: AkLogs) => {
  akLogs = next
  listeners.forEach((l) => l())
}

export function loadAkLogs(force = false) {
  if (!force && akLogs.status !== 'idle' && akLogs.status !== 'error') return
  setAkLogs({ ...akLogs, status: 'loading' })
  akPost<{ at: number; nextAt: number; logs: EventLog[] }>('process-log', { force })
    .then(({ at, nextAt, logs }) => {
      setAkLogs({ status: 'ok', logs, at, nextAt })
      const now = currentLog()
      if (now.source !== 'csv' && logs.length) setLog(logs.find((l) => l.name === now.name) ?? logs[0])
    })
    .catch((e: unknown) => setAkLogs({ status: 'error', logs: [], error: e instanceof Error ? e.message : String(e) }))
}

export function useAkLogs(connected: boolean): AkLogs {
  const s = useSyncExternalStore(subscribe, () => akLogs)
  useEffect(() => {
    if (!connected) {
      if (akLogs.status !== 'idle') setAkLogs({ status: 'idle', logs: [] })
      if (currentLog().source === 'alurkerja') setLog(sampleLog())
      return
    }
    loadAkLogs()
    const t = setInterval(() => {
      if (akLogs.status === 'ok' && akLogs.nextAt && Date.now() >= akLogs.nextAt) {
        akLogs = { ...akLogs, status: 'idle' }
        loadAkLogs()
      }
    }, 30_000)
    return () => clearInterval(t)
  }, [connected])
  return s
}

export function downloadFile(name: string, text: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function toCsv(log: EventLog): string {
  const attrs = [...new Set(log.cases.flatMap((c) => Object.keys(c.attrs)))]
  const q = (v: unknown) => {
    const s = v === undefined ? '' : String(v)
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const t = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ')
  const lines = [['case_id', 'activity', 'resource', 'start', 'end', 'outcome', 'note', 'sla_jam', ...attrs].join(',')]
  for (const c of log.cases) for (const e of c.events) lines.push([e.caseId, e.activity, e.resource, t(e.start), t(e.end), e.outcome ?? '', e.note ?? '', log.sla?.[e.activity] ?? '', ...attrs.map((a) => c.attrs[a])].map(q).join(','))
  return lines.join('\n') + '\n'
}

export interface ProcessProfile {
  domain: string
  reason: string
  promise: string
  variables: { name: string; role: string; meaning: string }[]
  at: number
}
export interface ProfileState {
  status: 'idle' | 'loading' | 'ok' | 'error'
  data?: ProcessProfile
  error?: string
  confirmed?: boolean
}
const profiles = new Map<string, ProfileState>()
const profileKey = (log: EventLog) => (log.key ? `${log.env}|${log.key}` : '')

export function loadProfile(log: EventLog, force = false) {
  const k = profileKey(log)
  if (!k) return
  const cur = profiles.get(k)
  if (!force && cur && cur.status !== 'error') return
  profiles.set(k, { status: 'loading' })
  listeners.forEach((l) => l())
  akPost<ProcessProfile>('profile', { key: log.key, env: log.env, name: log.name.split(' · ')[0], activities: [...new Set(log.cases.flatMap((c) => c.events.map((e) => e.activity)))], force })
    .then((data) => profiles.set(k, { status: 'ok', data }))
    .catch((e: unknown) => profiles.set(k, { status: 'error', error: e instanceof Error ? e.message : String(e) }))
    .finally(() => listeners.forEach((l) => l()))
}

export function confirmProfile(log: EventLog) {
  const cur = profiles.get(profileKey(log))
  if (cur?.data) profiles.set(profileKey(log), { ...cur, confirmed: true })
  listeners.forEach((l) => l())
}

export function useProfile(log: EventLog): ProfileState {
  const k = profileKey(log)
  const s = useSyncExternalStore(subscribe, () => profiles.get(k) ?? IDLE)
  useEffect(() => {
    if (k) loadProfile(log)
  }, [k, log])
  return k ? s : IDLE
}
const IDLE: ProfileState = { status: 'idle' }

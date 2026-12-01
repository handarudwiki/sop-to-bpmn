export type AttrValue = string | number

export interface LogEvent {
  caseId: string
  activity: string
  resource: string
  start: number
  end: number
  claimed?: number
  outcome?: string
  note?: string
}

export interface LogCase {
  id: string
  attrs: Record<string, AttrValue>
  events: LogEvent[]
  start: number
  end: number
  done?: boolean
}

export interface WorkCalendar {
  days: number[]
  start: number
  end: number
  breakStart: number
  breakEnd: number
  holidays: string[]
}

export interface EventLog {
  name: string
  source?: string
  key?: string
  env?: string
  promise?: { attr: string; days: Record<string, number>; source: string }
  calendar?: WorkCalendar
  cases: LogCase[]
  sla?: Record<string, number>
  caseSlaHours?: number
  roster?: Record<string, { role?: string; leaving?: string; since?: string }>
  sopText?: string
}

const H = 3600_000
const DAY = 24 * H
const WD = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
const APPROVE = new Set(['setuju', 'lanjut', 'sesuai', 'lengkap', 'ya', 'approve', 'approved', 'diterima', 'disetujui'])
export const isApproval = (o?: string) => !!o && APPROVE.has(o.toLowerCase())

export const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

function splitCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',' || ch === ';') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim()))
}

export function parseTime(s: string): number | null {
  const t = s.trim()
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/)
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0))
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/)
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0))
  return null
}

const REQUIRED = ['case_id', 'activity', 'resource', 'start', 'end']
const RESERVED = new Set([...REQUIRED, 'outcome', 'note', 'sla_jam'])

export function parseCsvLog(text: string, name: string): { ok: true; log: EventLog } | { ok: false; errors: string[] } {
  const rows = splitCsv(text.replace(/^﻿/, ''))
  if (rows.length < 2) return { ok: false, errors: ['Berkas kosong atau hanya berisi judul kolom.'] }
  if (rows.length > 50_001) return { ok: false, errors: ['Maksimal 50.000 baris per berkas.'] }
  const head = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'))
  const missing = REQUIRED.filter((r) => !head.includes(r))
  if (missing.length) return { ok: false, errors: [`Kolom wajib belum ada: ${missing.join(', ')}.`] }
  const col = (k: string) => head.indexOf(k)
  const errors: string[] = []
  const cases = new Map<string, LogCase>()
  const sla = new Map<string, number[]>()
  rows.slice(1).forEach((r, i) => {
    const line = i + 2
    const get = (k: string) => (col(k) >= 0 ? (r[col(k)] ?? '').trim() : '')
    const id = get('case_id')
    const start = parseTime(get('start'))
    const end = parseTime(get('end'))
    if (!id || !get('activity')) return void (errors.length < 5 && errors.push(`baris ${line}: case_id dan activity wajib diisi.`))
    if (start === null || end === null) return void (errors.length < 5 && errors.push(`baris ${line}: tanggal tidak dikenali ("${get('start')}" / "${get('end')}"). Pakai YYYY-MM-DD HH:mm.`))
    if (end < start) return void (errors.length < 5 && errors.push(`baris ${line}: end lebih awal dari start.`))
    const c = cases.get(id) ?? { id, attrs: {}, events: [], start, end }
    c.events.push({ caseId: id, activity: get('activity'), resource: get('resource') || '(tanpa nama)', start, end, outcome: get('outcome') || undefined, note: get('note') || undefined })
    head.forEach((h, j) => {
      if (RESERVED.has(h) || c.attrs[h] !== undefined) return
      const v = (r[j] ?? '').trim()
      if (!v) return
      const n = Number(v.replace(',', '.'))
      c.attrs[h] = Number.isFinite(n) && /^-?[\d.,]+$/.test(v) ? n : v
    })
    const s = Number(get('sla_jam').replace(',', '.'))
    if (get('sla_jam') && Number.isFinite(s) && s > 0) sla.set(get('activity'), [...(sla.get(get('activity')) ?? []), s])
    cases.set(id, c)
  })
  if (errors.length) return { ok: false, errors }
  for (const c of cases.values()) {
    c.events.sort((a, b) => a.start - b.start)
    c.start = Math.min(...c.events.map((e) => e.start))
    c.end = Math.max(...c.events.map((e) => e.end))
  }
  return { ok: true, log: { name, source: 'csv', cases: [...cases.values()], sla: Object.fromEntries([...sla].map(([k, v]) => [k, median(v)])) } }
}

export interface AkHistoryRow {
  act_name?: string
  act_type?: string
  assignee?: string | null
  start_time?: string
  end_time?: string | null
  sla_target_minutes?: number | null
  act_inst_state?: number | null
  task_events?: { type?: string; time?: string }[] | null
  variable_changes?: { name: string; value: unknown }[] | null
}

export interface AkInstanceRow {
  proc_inst_id: string
  state?: string
  variables?: Record<string, { value?: unknown } | null> | null
  history: AkHistoryRow[]
}

const SYSTEM_VAR = /^(initiator|requestor|tenantid|business_key)$/i
const IDENTITY_VAR = /(^|_)(nama|name|email|nik|telp|phone|hp|alamat)(_|$)/i
const NOTE_VAR = /^(catatan|alasan|keterangan|note|komentar)/i
const CANCELED = 2 // Camunda ActivityInstanceState.CANCELED
const plain = (v: unknown): string | null => {
  if (typeof v === 'boolean') return v ? 'ya' : 'tidak'
  if (typeof v === 'number') return String(v)
  return typeof v === 'string' && v.trim() && !/^[[{]/.test(v.trim()) ? v.trim() : null
}

export function akEventLog(name: string, rows: AkInstanceRow[], people: Record<string, string> = {}): EventLog {
  const sla = new Map<string, number[]>()
  const cases: LogCase[] = []
  for (const r of rows) {
    const id = String(r.proc_inst_id)
    const changed = new Set<string>()
    const events: LogEvent[] = []
    for (const h of r.history) {
      for (const c of h.variable_changes ?? []) changed.add(c.name)
      const start = parseTime(h.start_time ?? '')
      const end = parseTime(h.end_time ?? '')
      if (h.act_type !== 'userTask' || h.act_inst_state === CANCELED || !h.act_name || start === null || end === null) continue
      let outcome: string | undefined
      let note: string | undefined
      let reason: string | undefined
      for (const c of h.variable_changes ?? []) {
        const v = plain(c.value)
        if (!v) continue
        if (/^alasan/i.test(c.name)) reason ??= v
        if (NOTE_VAR.test(c.name) || v.length > 40) note ??= v
        else outcome ??= v
      }
      const resource = h.assignee ? (people[h.assignee] ?? h.assignee.split('@')[0]) : '(belum diambil)'
      const rejected = [...events].reverse().find((e) => e.outcome && !isApproval(e.outcome))
      if (reason && (!outcome || isApproval(outcome)) && rejected && !rejected.note) rejected.note = reason
      const c = parseTime(h.task_events?.find((e) => e.type === 'claim')?.time ?? '')
      const claimed = c !== null && c >= start && c <= end ? c : undefined
      events.push({ caseId: id, activity: h.act_name, resource, start, end, claimed, outcome, note })
      if (h.sla_target_minutes && h.sla_target_minutes > 0) sla.set(h.act_name, [...(sla.get(h.act_name) ?? []), h.sla_target_minutes / 60])
    }
    if (!events.length) continue
    const attrs: Record<string, AttrValue> = {}
    for (const [k, raw] of Object.entries(r.variables ?? {})) {
      const v = plain(raw?.value)
      if (!v || v.length > 40 || changed.has(k) || SYSTEM_VAR.test(k) || IDENTITY_VAR.test(k)) continue
      const n = Number(v.replace(',', '.'))
      attrs[k] = Number.isFinite(n) && /^-?[\d.,]+$/.test(v) ? n : v
    }
    events.sort((a, b) => a.start - b.start)
    cases.push({ id, attrs, events, start: events[0].start, end: Math.max(...events.map((e) => e.end)), ...(r.state ? { done: r.state === 'COMPLETED' } : {}) })
  }
  return { name, source: 'alurkerja', cases, sla: Object.fromEntries([...sla].map(([k, v]) => [k, median(v)])) }
}

export interface StepTime {
  activity: string
  n: number
  claimed: number
  queueMin: number | null
  workMin: number | null
}

export function queueVsWork(log: EventLog): StepTime[] {
  const by = new Map<string, LogEvent[]>()
  for (const c of log.cases) for (const e of c.events) by.set(e.activity, [...(by.get(e.activity) ?? []), e])
  return [...by].map(([activity, es]) => {
    const cl = es.filter((e) => e.claimed !== undefined)
    return {
      activity,
      n: es.length,
      claimed: cl.length,
      queueMin: cl.length ? median(cl.map((e) => (e.claimed! - e.start) / 60_000)) : null,
      workMin: cl.length ? median(cl.map((e) => (e.end - e.claimed!) / 60_000)) : null,
    }
  })
}

export interface Formality {
  activity: string
  n: number
  outcome: string
  share: number
  workSec: number
  candidate: boolean
}

export function formalities(log: EventLog, minN = 15): Formality[] {
  const by = new Map<string, LogEvent[]>()
  for (const c of log.cases) for (const e of c.events) if (e.outcome) by.set(e.activity, [...(by.get(e.activity) ?? []), e])
  return [...by]
    .map(([activity, es]) => {
      const counts = new Map<string, number>()
      for (const e of es) counts.set(e.outcome!.toLowerCase(), (counts.get(e.outcome!.toLowerCase()) ?? 0) + 1)
      const [outcome, k] = [...counts].sort((a, b) => b[1] - a[1])[0]
      const share = k / es.length
      const workSec = Math.round(median(es.map((e) => (e.end - (e.claimed ?? e.start)) / 1000)))
      return { activity, n: es.length, outcome, share, workSec, candidate: es.length >= minN && share >= 0.95 && workSec < 60 }
    })
    .sort((a, b) => Number(b.candidate) - Number(a.candidate) || b.share - a.share)
}

const hours = (e: LogEvent) => (e.end - e.start) / H
const isLate = (log: EventLog, e: LogEvent) => {
  const s = log.sla?.[e.activity]
  return s !== undefined && hours(e) > s
}
const timeBucket = (t: number) => {
  const d = new Date(t)
  const h = d.getUTCHours()
  return `masuk ${WD[d.getUTCDay()]} ${h >= 15 ? 'setelah 15.00' : h < 12 ? 'pagi' : 'siang'}`
}

export interface AnomalyPoint {
  resource: string
  due: number
  late: number
  rate: number
  lateHours: number
}

export interface Anomaly extends AnomalyPoint {
  totalLate: number
  totalLateHours: number
  points: AnomalyPoint[]
  cause: { label: string; lateWith: number; onTimeWith: number; exclusive: number; outsideLate: number; outsideTotal: number } | null
  cases: string[]
}

export function anomaly(log: EventLog): Anomaly | null {
  const tasks = log.cases.flatMap((c) => c.events.filter((e) => log.sla?.[e.activity] !== undefined).map((e) => ({ e, c })))
  if (!tasks.length) return null
  const by = new Map<string, AnomalyPoint>()
  for (const { e } of tasks) {
    const p = by.get(e.resource) ?? { resource: e.resource, due: 0, late: 0, rate: 0, lateHours: 0 }
    p.due++
    if (isLate(log, e)) {
      p.late++
      p.lateHours += hours(e) - log.sla![e.activity]
    }
    by.set(e.resource, p)
  }
  const points = [...by.values()].map((p) => ({ ...p, rate: p.late / p.due })).sort((a, b) => b.due - a.due)
  const totalLate = points.reduce((a, p) => a + p.late, 0)
  const totalLateHours = points.reduce((a, p) => a + p.lateHours, 0)
  const top = [...points].sort((a, b) => b.late - a.late)[0]
  const dueOthers = tasks.length - top.due
  const othersRate = dueOthers ? (totalLate - top.late) / dueOthers : 0
  if (totalLate < 5 || top.late < 5 || top.late / totalLate < 0.5 || top.rate < 2 * othersRate + 0.05) return null
  const mine = tasks.filter((t) => t.e.resource === top.resource)
  const feats = (t: { e: LogEvent; c: LogCase }) => [timeBucket(t.e.start), `aktivitas ${t.e.activity}`, ...Object.entries(t.c.attrs).filter(([, v]) => typeof v === 'string').map(([k, v]) => `${k} = ${v}`)]
  const lateMine = mine.filter((t) => isLate(log, t.e))
  const counts = new Map<string, { late: number; ok: number }>()
  for (const t of mine)
    for (const f of new Set(feats(t))) {
      const x = counts.get(f) ?? { late: 0, ok: 0 }
      if (isLate(log, t.e)) x.late++
      else x.ok++
      counts.set(f, x)
    }
  let cause: Anomaly['cause'] = null
  let best = 0
  for (const [label, x] of counts) {
    const precision = x.late / (x.late + x.ok)
    const score = (x.late / lateMine.length) * precision
    if (x.late >= 0.6 * lateMine.length && precision >= 0.6 && score > best) {
      best = score
      const all = tasks.filter((t) => feats(t).includes(label))
      const outside = mine.filter((t) => !feats(t).includes(label))
      cause = { label, lateWith: x.late, onTimeWith: x.ok, exclusive: all.filter((t) => t.e.resource === top.resource).length / all.length, outsideLate: outside.filter((t) => isLate(log, t.e)).length, outsideTotal: outside.length }
    }
  }
  return { ...top, totalLate, totalLateHours, points, cause, cases: lateMine.map((t) => t.c.id) }
}

export interface Condition {
  attr: string
  op: 'eq' | 'lt' | 'lte' | 'gt' | 'gte'
  value: AttrValue
}

export const matches = (attrs: Record<string, AttrValue>, c: Condition) => {
  const v = attrs[c.attr]
  if (v === undefined) return false
  if (c.op === 'eq') return String(v).toLowerCase() === String(c.value).toLowerCase()
  const a = Number(v)
  const b = Number(c.value)
  return c.op === 'lt' ? a < b : c.op === 'lte' ? a <= b : c.op === 'gt' ? a > b : a >= b
}

export const describe = (c: Condition) => `${c.attr.replace(/_/g, ' ')} ${{ eq: '=', lt: '<', lte: '≤', gt: '>', gte: '≥' }[c.op]} ${c.value}`

export interface Backtest {
  matched: number
  total: number
  medianBefore: number
  medianAfter: number
  slaBefore: number
  slaAfter: number
  differ: string[]
}

export function backtest(log: EventLog, rule: { when: Condition[]; skip: string }): Backtest {
  const hit = log.cases.filter((c) => rule.when.every((w) => matches(c.attrs, w)) && c.events.some((e) => e.activity === rule.skip))
  const before: number[] = []
  const after: number[] = []
  const differ: string[] = []
  for (const c of hit) {
    let saved = 0
    c.events.forEach((e, i) => {
      if (e.activity !== rule.skip) return
      const prevEnd = i ? Math.max(...c.events.slice(0, i).map((x) => x.end)) : e.start
      saved += e.end - Math.min(prevEnd, e.start)
      if (e.outcome && !isApproval(e.outcome)) differ.push(c.id)
    })
    before.push((c.end - c.start) / DAY)
    after.push(Math.max(0, c.end - c.start - saved) / DAY)
  }
  const limit = (log.caseSlaHours ?? Infinity) / 24
  const share = (xs: number[]) => (xs.length ? xs.filter((x) => x > limit).length / xs.length : 0)
  return { matched: hit.length, total: log.cases.length, medianBefore: median(before), medianAfter: median(after), slaBefore: share(before), slaAfter: share(after), differ: [...new Set(differ)] }
}

const weekStart = (t: number) => {
  const d = new Date(t)
  const back = (d.getUTCDay() + 6) % 7
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back)
}

export interface Drift {
  activity: string
  before: number
  after: number
  changeAt: number
  weeks: { start: number; share: number; n: number }[]
  newcomers: string[]
  skipped: number
}

export function drift(log: EventLog, activity: string): Drift | null {
  const lastActs = new Map<string, number>()
  for (const c of log.cases) {
    const last = c.events.at(-1)?.activity
    if (last) lastActs.set(last, (lastActs.get(last) ?? 0) + 1)
  }
  const final = [...lastActs].sort((a, b) => b[1] - a[1])[0]?.[0]
  const done = log.cases.filter((c) => c.events.at(-1)?.activity === final)
  const buckets = new Map<number, { n: number; skip: number }>()
  for (const c of done) {
    const w = weekStart(c.start)
    const b = buckets.get(w) ?? { n: 0, skip: 0 }
    b.n++
    if (!c.events.some((e) => e.activity === activity)) b.skip++
    buckets.set(w, b)
  }
  const weeks = [...buckets].sort((a, b) => a[0] - b[0]).filter(([, b]) => b.n >= 3).map(([start, b]) => ({ start, share: b.skip / b.n, n: b.n }))
  if (weeks.length < 4) return null
  const mean = (xs: typeof weeks) => xs.reduce((a, w) => a + w.share * w.n, 0) / xs.reduce((a, w) => a + w.n, 0)
  let best = { k: -1, diff: 0 }
  for (let k = 2; k <= weeks.length - 2; k++) {
    const diff = mean(weeks.slice(k)) - mean(weeks.slice(0, k))
    if (Math.abs(diff) > Math.abs(best.diff)) best = { k, diff }
  }
  if (best.k < 0 || Math.abs(best.diff) < 0.15) return null
  const changeAt = weeks[best.k].start
  const first = new Map<string, number>()
  const logStart = Math.min(...log.cases.map((c) => c.start))
  for (const c of log.cases) for (const e of c.events) first.set(e.resource, Math.min(first.get(e.resource) ?? Infinity, e.start))
  const newcomers = [...first].filter(([, t]) => t > logStart + 7 * DAY && Math.abs(t - changeAt) <= 7 * DAY).map(([r]) => r)
  const skipped = done.filter((c) => c.start >= changeAt && !c.events.some((e) => e.activity === activity)).length
  return { activity, before: mean(weeks.slice(0, best.k)), after: mean(weeks.slice(best.k)), changeAt, weeks, newcomers, skipped }
}

interface Row {
  caseId: string
  attrs: Record<string, AttrValue>
  outcome: string
  resource: string
  at: number
}

const decisionRows = (log: EventLog, activity: string): Row[] =>
  log.cases.flatMap((c) => {
    const e = c.events.find((x) => x.activity === activity && x.outcome)
    return e ? [{ caseId: c.id, attrs: c.attrs, outcome: e.outcome!.toLowerCase(), resource: e.resource, at: e.start }] : []
  })

function candidateConditions(rows: Row[]): Condition[] {
  const attrs = [...new Set(rows.flatMap((r) => Object.keys(r.attrs)))]
  const out: Condition[] = []
  for (const a of attrs) {
    const vals = rows.map((r) => r.attrs[a]).filter((v) => v !== undefined)
    if (vals.every((v) => typeof v === 'number')) {
      const s = (vals as number[]).sort((x, y) => x - y)
      for (const q of [0.25, 0.5, 0.75, 0.9]) {
        const t = s[Math.floor(q * (s.length - 1))]
        out.push({ attr: a, op: 'gt', value: t }, { attr: a, op: 'lte', value: t })
      }
    } else {
      const distinct = [...new Set(vals.map(String))]
      if (distinct.length <= 12) for (const v of distinct) out.push({ attr: a, op: 'eq', value: v })
    }
  }
  return out
}

export interface Rule {
  conditions: Condition[]
  outcome: string
  support: number
  confidence: number
  deciders: Record<string, number>
  inSop: boolean
  caseIds: string[]
}

function mine(rows: Row[], minSupport: number, minConf: number, sopText = ''): Rule[] {
  const base = new Map<string, number>()
  for (const r of rows) base.set(r.outcome, (base.get(r.outcome) ?? 0) + 1)
  const conds = candidateConditions(rows)
  const evaluate = (cs: Condition[]): Rule | null => {
    const hit = rows.filter((r) => cs.every((c) => matches(r.attrs, c)))
    if (hit.length < minSupport) return null
    const counts = new Map<string, number>()
    for (const r of hit) counts.set(r.outcome, (counts.get(r.outcome) ?? 0) + 1)
    const [outcome, n] = [...counts].sort((a, b) => b[1] - a[1])[0]
    const confidence = n / hit.length
    if (confidence < minConf || (base.get(outcome) ?? 0) / rows.length >= 0.6) return null
    const deciders: Record<string, number> = {}
    for (const r of hit) if (r.outcome === outcome) deciders[r.resource] = (deciders[r.resource] ?? 0) + 1
    const text = sopText.toLowerCase()
    const inSop = cs.every((c) => text.includes(String(c.value).toLowerCase()))
    return { conditions: cs, outcome, support: hit.length, confidence, deciders, inSop, caseIds: hit.map((r) => r.caseId) }
  }
  const singles = conds.map((c) => evaluate([c])).filter((r): r is Rule => !!r)
  const frequent = conds.filter((c) => rows.filter((r) => matches(r.attrs, c)).length >= minSupport)
  const pairs: Rule[] = []
  for (let i = 0; i < frequent.length; i++)
    for (let j = i + 1; j < frequent.length; j++) {
      if (frequent[i].attr === frequent[j].attr) continue
      const r = evaluate([frequent[i], frequent[j]])
      if (r && !singles.some((s) => s.outcome === r.outcome && r.conditions.some((c) => describe(c) === describe(s.conditions[0])))) pairs.push(r)
    }
  const all = [...singles, ...pairs].sort((a, b) => b.support - a.support || b.confidence - a.confidence)
  const kept: Rule[] = []
  for (const r of all) {
    const ids = new Set(r.caseIds)
    if (kept.some((k) => k.outcome === r.outcome && k.caseIds.filter((x) => ids.has(x)).length >= 0.8 * r.caseIds.length)) continue
    kept.push(r)
  }
  return kept
}

export function implicitRules(log: EventLog, activity: string, minSupport = 15, minConf = 0.95): Rule[] {
  return mine(decisionRows(log, activity), minSupport, minConf, log.sopText).slice(0, 6)
}

export interface Memory extends Rule {
  resource: string
  othersRate: number
  othersSupport: number
  leaving?: string
  role?: string
}

export function institutionalMemory(log: EventLog, activity: string): Memory[] {
  const rows = decisionRows(log, activity)
  const people = [...new Set(rows.map((r) => r.resource))]
  const out: Memory[] = []
  for (const p of people) {
    const own = rows.filter((r) => r.resource === p)
    if (own.length < 20) continue
    for (const r of mine(own, 8, 0.95, log.sopText)) {
      const others = rows.filter((x) => x.resource !== p && r.conditions.every((c) => matches(x.attrs, c)))
      const othersRate = others.length ? others.filter((x) => x.outcome === r.outcome).length / others.length : 0
      if (others.length >= 3 && othersRate <= 0.5) out.push({ ...r, resource: p, othersRate, othersSupport: others.length, leaving: log.roster?.[p]?.leaving, role: log.roster?.[p]?.role })
    }
  }
  return out.sort((a, b) => b.support - a.support)
}

const STOP = new Set(['dan', 'yang', 'di', 'ke', 'dari', 'tidak', 'belum', 'untuk', 'pada', 'dengan', 'atau', 'ini', 'itu'])
const tokens = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)))
const jaccard = (a: Set<string>, b: Set<string>) => {
  let i = 0
  for (const x of a) if (b.has(x)) i++
  return i / (a.size + b.size - i || 1)
}

export interface ReasonGroup {
  label: string
  count: number
  share: number
  cases: string[]
}

export function clusterReasons(log: EventLog, activity?: string): { total: number; groups: ReasonGroup[] } {
  const notes = log.cases.flatMap((c) => c.events.filter((e) => e.note && e.outcome && !isApproval(e.outcome) && (!activity || e.activity === activity)).map((e) => ({ caseId: c.id, note: e.note!.trim(), t: tokens(e.note!) })))
  const groups: { rep: Set<string>; notes: typeof notes }[] = []
  for (const n of notes) {
    const g = groups.find((x) => jaccard(x.rep, n.t) >= 0.25)
    if (g) g.notes.push(n)
    else groups.push({ rep: n.t, notes: [n] })
  }
  const total = notes.length
  return {
    total,
    groups: groups
      .map((g) => {
        const freq = new Map<string, number>()
        for (const n of g.notes) freq.set(n.note, (freq.get(n.note) ?? 0) + 1)
        return { label: [...freq].sort((a, b) => b[1] - a[1])[0][0], count: g.notes.length, share: g.notes.length / (total || 1), cases: [...new Set(g.notes.map((n) => n.caseId))] }
      })
      .sort((a, b) => b.count - a.count),
  }
}

export interface Consistency {
  agreement: number
  people: { resource: string; n: number; rate: number; expected: number; deviation: number }[]
  approveLabel: string
}

function entropy(rows: Row[]) {
  const c = new Map<string, number>()
  for (const r of rows) c.set(r.outcome, (c.get(r.outcome) ?? 0) + 1)
  return [...c.values()].reduce((e, n) => e - (n / rows.length) * Math.log2(n / rows.length), 0)
}

function gainOf(rows: Row[], key: string, numeric: boolean) {
  const base = entropy(rows)
  const split = (groups: Row[][]) => base - groups.reduce((a, g) => a + (g.length / rows.length) * (g.length ? entropy(g) : 0), 0)
  if (!numeric) {
    const by = new Map<string, Row[]>()
    for (const r of rows) by.set(String(r.attrs[key]), [...(by.get(String(r.attrs[key])) ?? []), r])
    return split([...by.values()])
  }
  const v = rows.map((r) => Number(r.attrs[key])).filter(Number.isFinite).sort((a, b) => a - b)
  let best = 0
  for (const q of [0.25, 0.5, 0.75, 0.9]) {
    const t = v[Math.floor(q * (v.length - 1))]
    best = Math.max(best, split([rows.filter((r) => Number(r.attrs[key]) > t), rows.filter((r) => !(Number(r.attrs[key]) > t))]))
  }
  return best
}

function similarity(rows: Row[], keys: string[]) {
  const numeric = new Set(keys.filter((a) => rows.every((r) => r.attrs[a] === undefined || typeof r.attrs[a] === 'number')))
  const ranges = new Map(
    [...numeric].map((a) => {
      const v = rows.map((r) => Number(r.attrs[a])).filter(Number.isFinite)
      return [a, v.length ? Math.max(1, Math.max(...v) - Math.min(...v)) : 1]
    }),
  )
  const weight = new Map(keys.map((a) => [a, gainOf(rows, a, numeric.has(a)) + 0.01]))
  const total = [...weight.values()].reduce((a, w) => a + w, 0) || 1
  return (x: Record<string, AttrValue>, y: Record<string, AttrValue>) =>
    keys.reduce((s, a) => {
      if (x[a] === undefined || y[a] === undefined) return s
      const m = numeric.has(a) ? 1 - Math.min(1, Math.abs(Number(x[a]) - Number(y[a])) / (ranges.get(a)! / 4)) : String(x[a]) === String(y[a]) ? 1 : 0
      return s + weight.get(a)! * m
    }, 0) / total
}

export function consistency(log: EventLog, activity: string, k = 15): Consistency {
  const rows = decisionRows(log, activity).slice(-3000)
  const counts = new Map<string, number>()
  for (const r of rows) counts.set(r.outcome, (counts.get(r.outcome) ?? 0) + 1)
  const approveLabel = [...counts.keys()].find((o) => isApproval(o)) ?? [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
  const sim = similarity(rows, [...new Set(rows.flatMap((r) => Object.keys(r.attrs)))])
  const nearest = (r: Row, pool: Row[]) =>
    pool
      .filter((x) => x !== r)
      .map((x) => ({ x, s: sim(r.attrs, x.attrs) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, k)
      .map((n) => n.x)
  let agree = 0
  const byPerson = new Map<string, { n: number; approved: number; expected: number }>()
  for (const r of rows) {
    const near = nearest(r, rows)
    const c = new Map<string, number>()
    for (const x of near) c.set(x.outcome, (c.get(x.outcome) ?? 0) + 1)
    const majority = [...c].sort((a, b) => b[1] - a[1])[0]?.[0]
    if (majority === r.outcome) agree++
    const peers = nearest(r, rows.filter((x) => x.resource !== r.resource))
    if (!peers.length) continue
    const p = byPerson.get(r.resource) ?? { n: 0, approved: 0, expected: 0 }
    p.n++
    if (r.outcome === approveLabel) p.approved++
    p.expected += peers.filter((x) => x.outcome === approveLabel).length / peers.length
    byPerson.set(r.resource, p)
  }
  const people = [...byPerson].map(([resource, p]) => ({ resource, n: p.n, rate: p.approved / p.n, expected: p.expected / p.n, deviation: (p.approved - p.expected) / p.n }))
  return { agreement: rows.length ? agree / rows.length : 1, people: people.sort((a, b) => a.deviation - b.deviation), approveLabel }
}

export interface Recommendation {
  outcome: string
  confidence: number
  neighbors: number
  options: { outcome: string; share: number; medianDays: number; reworkRate: number }[]
  similar: string[]
}

export function recommend(log: EventLog, activity: string, attrs: Record<string, AttrValue>, exclude?: string, k = 25): Recommendation {
  const rows = decisionRows(log, activity).filter((r) => r.caseId !== exclude)
  const sim = similarity(rows, Object.keys(attrs))
  const near = rows.map((r) => ({ r, s: sim(attrs, r.attrs) })).sort((a, b) => b.s - a.s).slice(0, k)
  const caseById = new Map(log.cases.map((c) => [c.id, c]))
  const groups = new Map<string, Row[]>()
  for (const { r } of near) groups.set(r.outcome, [...(groups.get(r.outcome) ?? []), r])
  const options = [...groups].map(([outcome, rs]) => {
    const tail = rs.map((r) => {
      const c = caseById.get(r.caseId)!
      const after = c.events.filter((e) => e.start > r.at)
      return { days: (c.end - r.at) / DAY, rework: after.some((e) => e.outcome && !isApproval(e.outcome)) }
    })
    return { outcome, share: rs.length / near.length, medianDays: median(tail.map((t) => t.days)), reworkRate: tail.filter((t) => t.rework).length / (tail.length || 1) }
  })
  options.sort((a, b) => b.share - a.share)
  return { outcome: options[0]?.outcome ?? '', confidence: options[0]?.share ?? 0, neighbors: near.length, options, similar: near.slice(0, 5).map((x) => x.r.caseId) }
}

import type { AttrValue, EventLog, LogCase, LogEvent } from '../../shared/insight'
import { isGateway, type Graph, type PEdge } from '../../shared/types'

const H = 3600_000
const MIN = 60_000
const DAY = 864e5
const NAMES = ['Sari', 'Hendra', 'Ratna', 'Budi', 'Dewi', 'Agus', 'Lina', 'Yoga', 'Rina', 'Tono', 'Wulan', 'Bima', 'Putri', 'Fajar', 'Maya', 'Joko', 'Nadia', 'Rudi']
const NEGATIVE = /tidak|tolak|gagal|kembal|revisi|belum|kurang|batal/i
const REASONS = ['Dokumen pendukung belum lengkap', 'Data pada formulir tidak sesuai dokumen', 'Tanda tangan atau stempel belum ada', 'Perlu klarifikasi dari pengaju', 'Nilai atau jumlah tidak sesuai ketentuan']

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function slaHours(s?: string): number | undefined {
  const m = s?.match(/(\d+(?:[.,]\d+)?)\s*(menit|jam|hari)/i)
  if (!m) return undefined
  const n = Number(m[1].replace(',', '.'))
  return m[2].toLowerCase() === 'menit' ? n / 60 : m[2].toLowerCase() === 'jam' ? n : n * 24
}

export function simulateLog(graph: Graph, title: string, sopText: string, seed = 7, n = 160): EventLog {
  const r = rng(seed)
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]
  const nodes = new Map(graph.nodes.map((x) => [x.id, x]))
  const outs = new Map<string, PEdge[]>()
  for (const e of graph.edges) outs.set(e.from, [...(outs.get(e.from) ?? []), e])
  let k = 0
  const people = new Map(graph.lanes.map((l, i) => [l.id, Array.from({ length: i % 2 ? 2 : 3 }, () => NAMES[k++ % NAMES.length])]))
  const start = graph.nodes.find((x) => x.kind === 'start') ?? graph.nodes[0]
  const decided = new Set(graph.edges.map((e) => e.cond?.field).filter(Boolean))
  const early = [start, ...graph.nodes.filter((x) => x.kind === 'task')].slice(0, 2).flatMap((x) => x.form ?? [])
  const fields = [...new Map(early.filter((f) => f.options && f.options.length >= 2 && !f.readonly && !decided.has(f.name)).map((f) => [f.name, f])).values()].slice(0, 3)
  const busiest = graph.lanes[0]?.id
  const cases: LogCase[] = []
  for (let i = 0; i < n; i++) {
    const id = `SIM-${String(i + 1).padStart(3, '0')}`
    let day = Date.UTC(2026, 8, 1) + Math.floor((i / n) * 84) * DAY
    while ([0, 6].includes(new Date(day).getUTCDay())) day += DAY
    let t = day + (8 + Math.floor(r() * 8)) * H + Math.floor(r() * 60) * MIN
    const attrs: Record<string, AttrValue> = {}
    for (const f of fields) attrs[f.name] = pick(f.options!)
    const risky = fields.length > 0 && attrs[fields[0].name] === fields[0].options![0]
    const events: LogEvent[] = []
    const visits = new Map<string, number>()
    let prev: LogEvent | undefined
    let node = start
    for (let step = 0; node && step < 80; step++) {
      if (node.kind === 'task' || node.kind === 'subProcess' || node.kind === 'callActivity') {
        const crew = people.get(node.lane) ?? ['Petugas']
        const who = pick(crew)
        const friday = new Date(t).getUTCDay() === 5 && new Date(t).getUTCHours() >= 15
        const slow = node.lane === busiest && who === crew[0] && friday
        const queue = (5 + r() * 120) * MIN * (slow ? 30 : 1)
        const work = (5 + r() * 60) * MIN
        prev = { caseId: id, activity: node.label, resource: who, start: t, claimed: t + queue, end: t + queue + work }
        events.push(prev)
        t = prev.end
      }
      const next = outs.get(node.id) ?? []
      if (!next.length || node.kind === 'end') break
      let edge = next[0]
      if (isGateway(node.kind) && next.length > 1) {
        const seen = (visits.get(node.id) ?? 0) + 1
        visits.set(node.id, seen)
        const neg = next.filter((e) => NEGATIVE.test(`${e.label ?? ''} ${e.cond?.value ?? ''}`))
        const pos = next.filter((e) => !neg.includes(e))
        const pNeg = seen > 2 ? 0 : risky ? 0.65 : 0.12
        edge = neg.length && pos.length ? (r() < pNeg ? pick(neg) : pick(pos)) : pick(next)
        const outcome = String(edge.cond?.value ?? edge.label ?? '').trim().toLowerCase()
        if (prev && outcome && !prev.outcome) {
          prev.outcome = outcome
          if (neg.includes(edge)) prev.note = pick(REASONS)
        }
      }
      node = nodes.get(edge.to)!
    }
    if (events.length) cases.push({ id, attrs, events, start: events[0].start, end: events[events.length - 1].end })
  }
  const sla: Record<string, number> = {}
  for (const x of graph.nodes) {
    const h = slaHours(x.sla)
    if (h && x.kind === 'task') sla[x.label] = h
  }
  return { name: `${title} · SIMULASI dari BPMN`, source: 'simulasi', cases, sla, sopText }
}

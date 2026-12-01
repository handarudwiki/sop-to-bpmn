import { useEffect, useSyncExternalStore } from 'react'
import type { OrgBinding } from '../../shared/bpmn'
import { statusOf, type GateState, type IntelProposal, type SopListItem, type SopStatus, type SopSummary } from '../../shared/sop'
import type { Extraction } from '../../shared/api'
import type { Graph, Scenario } from '../../shared/types'
import { withDecisions, type Decisions, type Finding } from './controls'
import type { PdpTags } from './controls/pdp'
import { buildGraph, graphStats, type Answers } from './graph'
import { preflight } from './preflight'
import { branchCoverage, testPaths } from './testcases'
import { createSopDoc, getSopDoc, listSops, updateSopDoc } from './api'
import { scenarios } from '../data/scenarios'
import { DEMO_ORG } from '../data/alurkerja'

export function basisOf(identity: { label: string; value: string }[] = []): string[] {
  const raw = identity.find((i) => /dasar hukum/i.test(i.label))?.value ?? ''
  return raw
    .split(/\n|;|(?:^|\s)\d{1,2}[.)]\s/)
    .map((x) => x.replace(/\s+/g, ' ').trim())
    .filter((x) => x.length > 3)
    .slice(0, 8)
}

export type AuditGates = { kepatuhan: [GateState, string]; efisiensi: [GateState, string] }
const UNCHECKED: AuditGates = { kepatuhan: ['na', 'Belum diperiksa'], efisiensi: ['na', 'Belum diperiksa'] }

export function computeSummary(s: Scenario, base: Graph, answers: Answers, decisions: Decisions, org?: OrgBinding, tags?: PdpTags, extra: Finding[] = [], audit: AuditGates = UNCHECKED): SopSummary {
  const ctl = withDecisions(s, base, decisions, tags, org)
  const graph = ctl.graph
  const issues = preflight(s, graph, org)
  const jab = ctl.open.filter((f) => f.checker === 'jabatan').length
  const kendali = ctl.open.length - jab
  const contract = issues.filter((i) => i.level === 'error' && !i.code).length
  const logic = issues.filter((i) => i.level === 'error' && i.code === 'logic').length
  const open = graph.nodes.filter((n) => n.kind === 'placeholder').length
  const paths = testPaths(graph)
  const cov = branchCoverage(graph, paths)
  const st = graphStats(graph)
  return {
    gates: [contract || jab ? 'bad' : 'ok', open || logic ? 'bad' : 'ok', kendali ? 'warn' : 'ok', audit.kepatuhan[0], audit.efisiensi[0], open ? 'warn' : 'ok'],
    gateNotes: [
      jab ? `${jab} lane perlu jabatan${contract ? ` · ${contract} lain` : ''}` : contract ? `${contract} masalah` : 'Lolos · 0 error',
      open ? `${open} jalur belum berakhir` : logic ? `${logic} masalah logika` : 'Semua jalur berakhir',
      kendali ? `${kendali} perlu keputusan` : ctl.decided.length ? `${ctl.decided.length} sudah diputuskan` : 'Tidak ada temuan',
      audit.kepatuhan[1],
      audit.efisiensi[1],
      open ? `${paths.length} jalur · menunggu jawaban` : `${paths.length} jalur · ${cov}% cabang`,
    ],
    questions: s.questions.length,
    openQuestions: s.questions.filter((q) => !answers[q.id]).length,
    findings: [...ctl.open, ...extra].map((f) => ({ title: f.title, rule: f.rule, checker: f.checker })),
    pending: contract + open + logic + ctl.open.length + extra.length,
    stats: { actors: st.actors, tasks: st.tasks, gateways: st.gateways, fields: st.fields, tracedPct: st.tracedPct },
    basis: basisOf(s.identity),
  }
}

interface State {
  items: SopListItem[]
  loaded: boolean
  error: string | null
}
let state: State = { items: [], loaded: false, error: null }
const listeners = new Set<() => void>()
const set = (next: Partial<State>) => {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
}
let inflight: Promise<void> | null = null

export function refreshSops(): Promise<void> {
  inflight ??= listSops()
    .then((items) => set({ items, loaded: true, error: null }))
    .catch((e: unknown) => set({ loaded: true, error: e instanceof Error ? e.message : String(e) }))
    .finally(() => {
      inflight = null
    })
  return inflight
}

export function upsertSop(item: SopListItem) {
  set({ items: [item, ...state.items.filter((x) => x.id !== item.id)] })
}

export function removeSop(id: string) {
  set({ items: state.items.filter((x) => x.id !== id) })
}

export function useSops(connected: boolean) {
  const s = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  )
  useEffect(() => {
    if (connected) void refreshSops()
    else set({ items: [], loaded: false, error: null })
  }, [connected])
  return s
}

export function demoSops(): SopListItem[] {
  return scenarios.map((s) => {
    const summary = computeSummary(s, buildGraph(s, {}), {}, {}, DEMO_ORG)
    return { id: s.id, title: s.processName, fileName: s.fileName, source: 'contoh', kind: s.kind, status: statusOf(summary, null), summary, deployed: null, createdAt: '', updatedAt: '' }
  })
}

export function ago(iso: string, now = Date.now()): string {
  if (!iso) return 'contoh'
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000))
  if (m < 1) return 'baru saja'
  if (m < 60) return `${m} mnt lalu`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} jam lalu`
  const d = Math.round(h / 24)
  return d === 1 ? 'kemarin' : `${d} hari lalu`
}

export const humanTitle = (s: string) => (/^[a-z0-9]+(_[a-z0-9]+)+$/.test(s) ? s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : s)

export async function saveExtraction(extraction: Extraction, scenario: Scenario, source: string, org?: OrgBinding): Promise<string> {
  const item = await createSopDoc({ ...extraction, processName: humanTitle(extraction.processName) }, source, computeSummary(scenario, scenario.graph, {}, {}, org ?? DEMO_ORG))
  upsertSop(item)
  return item.id
}

export const DOT: Record<GateState, string> = { ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad', na: 'bg-rule-2' }
export const STATUS_TONE: Record<SopStatus, string> = {
  draf: 'bg-paper-2 text-ink-2',
  'perlu-keputusan': 'bg-warn-soft text-warn-ink',
  siap: 'bg-accent-soft text-accent-strong',
  terdeploy: 'bg-ok-soft text-ok',
}

// Usulan revisi (dari Intelijen atau perubahan dasar hukum) masuk Antrean keputusan SOP; id stabil supaya tidak dobel.
export async function proposeToSop(sopId: string, p: Omit<IntelProposal, 'id' | 'at'>): Promise<void> {
  const id = [...`${p.kind}|${p.title}|${p.change}`].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36)
  const doc = await getSopDoc(sopId)
  await updateSopDoc(sopId, { proposals: [...(doc.proposals ?? []).filter((x) => x.id !== id), { ...p, id, at: new Date().toISOString() }] })
}

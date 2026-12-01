import type { Extraction } from './api'

export type GateState = 'ok' | 'warn' | 'bad' | 'na'
export type SopStatus = 'draf' | 'perlu-keputusan' | 'siap' | 'terdeploy'

export const GATE_NAMES = ['Kontrak AlurKerja', 'Logika alur', 'Kendali', 'Kepatuhan', 'Efisiensi SOP', 'Skenario uji'] as const

export interface SopFinding {
  title: string
  rule: string
  checker: string
}

export interface SopSummary {
  gates: GateState[]
  gateNotes: string[]
  questions: number
  openQuestions: number
  findings: SopFinding[]
  pending: number
  stats: { actors: number; tasks: number; gateways: number; fields: number; tracedPct: number }
  basis: string[]
}

export interface SopDeployed {
  processKey: string
  driveId: number
  env: 'TEST' | 'LIVE'
  at: string
}

export interface SopListItem {
  id: string
  title: string
  fileName: string
  source: string
  kind: string
  status: SopStatus
  summary: SopSummary
  deployed: SopDeployed | null
  createdAt: string
  updatedAt: string
}

// Usulan dari Intelijen Keputusan; reviewer memutuskannya di Antrean keputusan SOP.
export interface IntelProposal {
  id: string
  kind: string
  title: string
  evidence: string
  change: string
  source: string
  at: string
}

export interface SopDoc extends SopListItem {
  extraction: Extraction
  answers: Record<string, string>
  decisions: Record<string, { option: string; reason?: string; at: string }>
  proposals: IntelProposal[]
}

// Ringkasan lama menyimpan 4 gerbang (tanpa Kepatuhan dan Efisiensi SOP).
export function gatesOf(summary: SopSummary): { name: string; state: GateState; note: string }[] {
  const old = summary.gates.length === 4
  const state = old ? [...summary.gates.slice(0, 3), 'na', 'na', summary.gates[3]] : summary.gates
  const note = old ? [...summary.gateNotes.slice(0, 3), 'Belum diperiksa', 'Belum diperiksa', summary.gateNotes[3]] : summary.gateNotes
  return GATE_NAMES.map((name, i) => ({ name, state: (state[i] ?? 'na') as GateState, note: note[i] ?? '' }))
}

export function statusOf(summary: SopSummary, deployed: SopDeployed | null): SopStatus {
  if (deployed) return 'terdeploy'
  if (summary.pending === 0) return 'siap'
  if (summary.findings.length || summary.openQuestions) return 'perlu-keputusan'
  return 'draf'
}

export const STATUS_LABEL: Record<SopStatus, string> = { draf: 'Draf', 'perlu-keputusan': 'Perlu keputusan', siap: 'Siap kirim', terdeploy: 'Ter-deploy' }

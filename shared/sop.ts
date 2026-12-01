import type { Extraction } from './api'

export type GateState = 'ok' | 'warn' | 'bad' | 'na'
export type SopStatus = 'draf' | 'perlu-keputusan' | 'siap' | 'terdeploy'

export const GATE_NAMES = ['Kontrak AlurKerja', 'Logika alur', 'Kendali', 'Skenario uji'] as const

export interface SopFinding {
  title: string
  rule: string
  checker: string
}

export interface SopSummary {
  gates: [GateState, GateState, GateState, GateState]
  gateNotes: [string, string, string, string]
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

export interface SopDoc extends SopListItem {
  extraction: Extraction
  answers: Record<string, string>
  decisions: Record<string, { option: string; reason?: string; at: string }>
}

export function statusOf(summary: SopSummary, deployed: SopDeployed | null): SopStatus {
  if (deployed) return 'terdeploy'
  if (summary.gates.every((g) => g === 'ok')) return 'siap'
  if (summary.findings.length || summary.openQuestions) return 'perlu-keputusan'
  return 'draf'
}

export const STATUS_LABEL: Record<SopStatus, string> = { draf: 'Draf', 'perlu-keputusan': 'Perlu keputusan', siap: 'Siap kirim', terdeploy: 'Ter-deploy' }

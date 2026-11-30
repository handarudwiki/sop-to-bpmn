// Data asli dari pipeline FlowForge (scripts/prepare-data.mts) dan durasi narasi (scripts/tts.mts).
import demoJson from './data/demo.json'
import voiceJson from './data/voice.json'

type Pt = [number, number]

export interface DemoNode {
  id: string
  kind: string
  label: string
  lane: string
  col: number
  refs: string[]
  by?: string
  trigger?: string
  taskType?: string
  sla?: string
  question?: string
  form?: { name: string; label: string; type: string; required: boolean; options?: string[]; readonly?: boolean; currency?: boolean; refs: string[] }[]
}

export interface LayoutNode {
  node: DemoNode
  cx: number
  cy: number
  hw: number
  hh: number
}

export interface DemoLayout {
  width: number
  height: number
  main: { x: number; y: number; w: number; h: number }
  lanes: { lane: { id: string; name: string; role: string; parent?: string }; x: number; y: number; w: number; h: number; depth: number; leaf: boolean }[]
  pools: { pool: { id: string; name: string }; x: number; y: number; w: number; h: number }[]
  nodes: LayoutNode[]
  edges: { edge: { id: string; from: string; to: string; label?: string; isDefault?: boolean; cond?: { field: string; op: string; value: unknown } }; pts: Pt[]; labelAt?: Pt; labelAnchor: 'start' | 'middle' }[]
  msgs: { id: string; label: string; pts: Pt[]; labelAt: Pt }[]
  assocs: { assoc: { id: string; from: string; to: string }; pts: Pt[] }[]
}

export interface LintIssue {
  rule: string
  severity: 'error' | 'warn'
  elementId: string
  message: string
}

export interface Finding {
  id: string
  kind: 'redundan' | 'tidak_efisien' | 'ambigu' | 'celah'
  pattern: string
  impact: 'tinggi' | 'sedang' | 'rendah'
  title: string
  issue: string
  suggestion: string
  nodeIds: string[]
  removableIds: string[]
  refs: string[]
  quote?: string
  saving: { steps: number; handoffs: number; minutes: number | null }
  origin: 'sistem' | 'ai'
  review: { verdict: string; note: string }
}

export interface Demo {
  fileName: string
  title: string
  processName: string
  kindLabel: string
  segments: { id: string; text: string }[]
  orgRoles: string[]
  attempts: number
  validatorErrors: string[]
  stages: { stage: string; detail: string; at: number }[]
  actors: { id: string; name: string; external: boolean; orgRole?: string }[]
  questions: { id: string; aboutId?: string; text: string; why: string; refs: string[]; options: { id: string; label: string; hint: string }[] }[]
  answered: Record<string, string>
  open: { graph: { nodes: DemoNode[] }; layout: DemoLayout; lint: LintIssue[] }
  done: { graph: { nodes: DemoNode[]; edges: { from: string; to: string; label?: string; cond?: { field: string; op: string; value: unknown } }[] }; layout: DemoLayout; lint: LintIssue[]; warnings: string[] }
  xml: string
  inspector: {
    metrics: { activities: number; userTasks: number; handoffs: number; approvals: number; verifications: number; reworkLoops: number; slaMinutes: number; slaCoverage: number; openQuestions: number }
    findings: Finding[]
    potential: { steps: number; handoffs: number; minutes: number | null }
    rejected: { title: string; reason: string }[]
  }
}

export const demo = demoJson as unknown as Demo
export const voice = voiceJson as { voice: string; rate: number; durations: Record<string, number> }

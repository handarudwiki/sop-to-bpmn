// Tipe yang dipakai bersama oleh frontend (render) dan backend (compiler + XML).

export type Ref = string

export type FieldType =
  | 'INPUT_TEXT'
  | 'INPUT_TEXTAREA'
  | 'INPUT_NUMBER'
  | 'INPUT_DATE'
  | 'INPUT_EMAIL'
  | 'INPUT_RADIO'
  | 'INPUT_CHECKBOX'
  | 'INPUT_SELECT'
  | 'INPUT_FILE_UPLOAD'

export interface FormField {
  name: string
  label: string
  type: FieldType
  required: boolean
  options?: string[]
  /** INPUT_NUMBER berformat Rupiah (separator ribuan). */
  currency?: boolean
  /** Salinan field dari langkah sebelumnya, tampil read-only (pola form AlurKerja). */
  readonly?: boolean
  refs: Ref[]
}

// ── Notasi BPMN 2.0 (kategori mengikuti bpmn.id/docs/referensi/notasi) ──

export const EVENT_TRIGGERS = [
  'none',
  'message',
  'timer',
  'error',
  'signal',
  'conditional',
  'compensation',
  'escalation',
  'cancel',
  'terminate',
  'link',
  'multiple',
  'parallelMultiple',
] as const
export type EventTrigger = (typeof EVENT_TRIGGERS)[number]

export const TASK_TYPES = ['user', 'manual', 'service', 'script', 'businessRule', 'send', 'receive'] as const
export type TaskType = (typeof TASK_TYPES)[number]

export const GATEWAY_KINDS = ['xor', 'or', 'and', 'eventBased', 'complex'] as const
export type GatewayKind = (typeof GATEWAY_KINDS)[number]

export type LoopMarker = 'loop' | 'miParallel' | 'miSequential'
export type SubProcessType = 'embedded' | 'event' | 'transaction' | 'adHoc'

export type NodeKind =
  | 'start'
  | 'end'
  | 'catch' // intermediate catching event
  | 'throw' // intermediate throwing event
  | 'boundary'
  | 'task'
  | 'subProcess'
  | 'callActivity'
  | GatewayKind
  | 'dataObject'
  | 'dataStore'
  | 'annotation'
  | 'placeholder'

export const isGateway = (k: NodeKind): k is GatewayKind => (GATEWAY_KINDS as readonly string[]).includes(k)
export const isEvent = (k: NodeKind) => k === 'start' || k === 'end' || k === 'catch' || k === 'throw' || k === 'boundary'
export const isActivity = (k: NodeKind) => k === 'task' || k === 'subProcess' || k === 'callActivity'
export const isArtifactLike = (k: NodeKind) => k === 'dataObject' || k === 'dataStore' || k === 'annotation'

export interface TimerSpec {
  type: 'duration' | 'date' | 'cycle'
  value: string // ISO 8601, mis. PT15M, P1D, R3/PT1H
}

export type CondOp = '==' | '!=' | '>' | '>=' | '<' | '<='
export interface Condition {
  field: string
  op: CondOp
  value: string | number | boolean
}

export interface PNode {
  id: string
  kind: NodeKind
  label: string
  lane: string
  col: number
  row?: number
  refs: Ref[]
  by?: string // id pertanyaan yang membuat elemen ini
  sla?: string
  form?: FormField[]
  question?: string
  // event
  trigger?: EventTrigger
  triggers?: EventTrigger[] // isi untuk multiple / parallelMultiple
  timer?: TimerSpec
  condition?: Condition // conditional event
  linkName?: string
  code?: string // errorCode / escalationCode
  attachedTo?: string // boundary event
  interrupting?: boolean // boundary event & start event di event sub-process
  // activity
  taskType?: TaskType
  marker?: LoopMarker
  collection?: string // variabel koleksi untuk multi-instance
  compensation?: boolean // isForCompensation
  subType?: SubProcessType
  children?: Graph // isi sub-process
  calledElement?: string
  // data
  dataState?: string
  dataIo?: 'input' | 'output'
  isCollection?: boolean
}

export interface PEdge {
  id: string
  from: string
  to: string
  label?: string
  cond?: Condition
  isDefault?: boolean
  route?: 'above' | 'below'
  elbow?: boolean // siku di tengah kolom, bukan keluar dari atas/bawah gateway
  refs?: Ref[]
  by?: string
}

export interface MsgFlow {
  id: string
  from: string // node id atau pool id
  to: string
  label: string
  refs?: Ref[]
}

export interface Assoc {
  id: string
  from: string
  to: string
  kind: 'association' | 'dataInput' | 'dataOutput' | 'compensation'
}

export interface Group {
  id: string
  label: string
  members: string[]
  refs: Ref[]
}

export interface Lane {
  id: string
  name: string // nama aktor di SOP
  role: string // jabatan di Struktur Organisasi hasil pemetaan
  score: number
  reason: string
  refs: Ref[]
  by?: string
  parent?: string // nested lane
}

export interface Pool {
  id: string
  name: string
  refs: Ref[]
  position: 'top' | 'bottom'
}

export interface Patch {
  removeNodes?: string[]
  removeEdges?: string[]
  addLanes?: Lane[]
  addNodes?: PNode[]
  addEdges?: PEdge[]
  addMsgs?: MsgFlow[]
  setRequired?: { node: string; field: string; required: boolean }[]
}

export interface Option {
  id: string
  label: string
  hint: string
  patch?: Patch // hanya dipakai data contoh statis di landing page
}

export interface Question {
  id: string
  about: string
  refs: Ref[]
  text: string
  why: string
  options: Option[]
}

export interface Segment {
  id: Ref
  text: string
  actor?: string
  kelengkapan?: string
  waktu?: string
  output?: string
}

export interface Graph {
  lanes: Lane[]
  pools: Pool[]
  nodes: PNode[]
  edges: PEdge[]
  msgs: MsgFlow[]
  assocs?: Assoc[]
  groups?: Group[]
}

export type DocKind = 'prosa' | 'sop-ap'

export interface Scenario {
  id: string
  title: string
  processName: string
  fileName: string
  kind: DocKind
  kindLabel: string
  summary: string
  identity?: { label: string; value: string }[]
  segments: Segment[]
  orgRoles: string[]
  graph: Graph
  questions: Question[]
  log: { stage: string; detail: string }[]
}

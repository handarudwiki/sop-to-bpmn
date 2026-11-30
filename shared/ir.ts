// Intermediate Representation (IR) yang ditulis LLM. Kode (bukan LLM) yang mengubahnya menjadi BPMN XML.
// Struktur hierarkis: gateway memuat cabangnya, sehingga setiap split punya join secara konstruksi.
import { z } from 'zod'
import { EVENT_TRIGGERS, GATEWAY_KINDS, TASK_TYPES } from './types'

const refs = z.array(z.string())

export const ConditionIR = z.object({
  field: z.string(),
  op: z.enum(['eq', 'ne', 'gt', 'ge', 'lt', 'le']),
  value: z.union([z.string(), z.number(), z.boolean()]),
})
export type ConditionIR = z.infer<typeof ConditionIR>

export const TimerIR = z.object({
  type: z.enum(['duration', 'date', 'cycle']),
  value: z.string(),
})

// Tipe field mengikuti form AlurKerja: text, textarea, number, date, email, select, radio, checkbox, file upload.
export const FIELD_KINDS = ['text', 'longtext', 'number', 'date', 'email', 'select', 'radio', 'checkbox', 'file'] as const

export const DataItemIR = z.object({
  name: z.string(),
  label: z.string(),
  type: z.enum(FIELD_KINDS),
  required: z.boolean(),
  options: z.array(z.string()).optional(),
  /** Untuk type number: nilai uang (Rupiah). */
  currency: z.boolean().optional(),
  sourceRefs: refs,
})
export type DataItemIR = z.infer<typeof DataItemIR>

export const ELEMENT_KINDS = ['task', 'subProcess', 'callActivity', 'event', 'gateway', 'end', 'gap'] as const

export interface BranchIR {
  label: string
  condition?: ConditionIR
  isDefault?: boolean
  path: FlowElementIR[]
  next?: string
  sourceRefs: string[]
}

export interface BoundaryIR {
  id: string
  name: string
  trigger: (typeof EVENT_TRIGGERS)[number]
  triggers?: (typeof EVENT_TRIGGERS)[number][]
  interrupting: boolean
  timer?: z.infer<typeof TimerIR>
  condition?: ConditionIR
  code?: string
  path: FlowElementIR[]
  next?: string
  sourceRefs: string[]
}

export interface FlowElementIR {
  kind: (typeof ELEMENT_KINDS)[number]
  id: string
  name: string
  actorId?: string
  sourceRefs: string[]
  // task
  taskType?: (typeof TASK_TYPES)[number]
  inputs?: DataItemIR[]
  sla?: string
  marker?: 'loop' | 'miParallel' | 'miSequential'
  collection?: string
  compensation?: boolean
  reads?: string[]
  writes?: string[]
  boundaryEvents?: BoundaryIR[]
  // subProcess
  subType?: 'embedded' | 'transaction' | 'adHoc'
  flow?: FlowElementIR[]
  // callActivity
  calledElement?: string
  // event / end
  mode?: 'catch' | 'throw'
  trigger?: (typeof EVENT_TRIGGERS)[number]
  triggers?: (typeof EVENT_TRIGGERS)[number][]
  timer?: z.infer<typeof TimerIR>
  condition?: ConditionIR
  linkName?: string
  code?: string
  // gateway
  gatewayType?: (typeof GATEWAY_KINDS)[number]
  branches?: BranchIR[]
  // gap: titik yang tidak dijelaskan SOP, menunggu jawaban pertanyaan
  questionId?: string
}

const trigger = z.enum(EVENT_TRIGGERS)

export const BranchSchema: z.ZodType<BranchIR> = z.lazy(() =>
  z.object({
    label: z.string(),
    condition: ConditionIR.optional(),
    isDefault: z.boolean().optional(),
    path: z.array(FlowElementSchema),
    next: z.string().optional(),
    sourceRefs: refs,
  }),
)

export const BoundarySchema: z.ZodType<BoundaryIR> = z.lazy(() =>
  z.object({
    id: z.string(),
    name: z.string(),
    trigger,
    triggers: z.array(trigger).optional(),
    interrupting: z.boolean(),
    timer: TimerIR.optional(),
    condition: ConditionIR.optional(),
    code: z.string().optional(),
    path: z.array(FlowElementSchema),
    next: z.string().optional(),
    sourceRefs: refs,
  }),
)

export const FlowElementSchema: z.ZodType<FlowElementIR> = z.lazy(() =>
  z.object({
    kind: z.enum(ELEMENT_KINDS),
    id: z.string(),
    name: z.string(),
    actorId: z.string().optional(),
    sourceRefs: refs,
    taskType: z.enum(TASK_TYPES).optional(),
    inputs: z.array(DataItemIR).optional(),
    sla: z.string().optional(),
    marker: z.enum(['loop', 'miParallel', 'miSequential']).optional(),
    collection: z.string().optional(),
    compensation: z.boolean().optional(),
    reads: z.array(z.string()).optional(),
    writes: z.array(z.string()).optional(),
    boundaryEvents: z.array(BoundarySchema).optional(),
    subType: z.enum(['embedded', 'transaction', 'adHoc']).optional(),
    flow: z.array(FlowElementSchema).optional(),
    calledElement: z.string().optional(),
    mode: z.enum(['catch', 'throw']).optional(),
    trigger: trigger.optional(),
    triggers: z.array(trigger).optional(),
    timer: TimerIR.optional(),
    condition: ConditionIR.optional(),
    linkName: z.string().optional(),
    code: z.string().optional(),
    gatewayType: z.enum(GATEWAY_KINDS).optional(),
    branches: z.array(BranchSchema).optional(),
    questionId: z.string().optional(),
  }),
)

export const ActorIR = z.object({
  id: z.string(),
  name: z.string(),
  external: z.boolean(),
  parentId: z.string().optional(),
  orgRole: z.string().optional(),
  matchScore: z.number().optional(),
  matchReason: z.string().optional(),
  sourceRefs: refs,
})
export type ActorIR = z.infer<typeof ActorIR>

export const StartIR = z.object({
  id: z.string(),
  name: z.string(),
  actorId: z.string(),
  trigger,
  triggers: z.array(trigger).optional(),
  timer: TimerIR.optional(),
  condition: ConditionIR.optional(),
  inputs: z.array(DataItemIR).optional(),
  sourceRefs: refs,
})

export const EventSubProcessIR = z.object({
  id: z.string(),
  name: z.string(),
  actorId: z.string(),
  trigger,
  interrupting: z.boolean(),
  timer: TimerIR.optional(),
  condition: ConditionIR.optional(),
  code: z.string().optional(),
  flow: z.array(FlowElementSchema),
  sourceRefs: refs,
})
export type EventSubProcessIR = z.infer<typeof EventSubProcessIR>

export const DataObjectIR = z.object({
  id: z.string(),
  name: z.string(),
  state: z.string().optional(),
  io: z.enum(['none', 'input', 'output']).optional(),
  isCollection: z.boolean().optional(),
  sourceRefs: refs,
})

export const DataStoreIR = z.object({ id: z.string(), name: z.string(), sourceRefs: refs })

export const MessageIR = z.object({ id: z.string(), from: z.string(), to: z.string(), name: z.string(), sourceRefs: refs })

export const AnnotationIR = z.object({ id: z.string(), text: z.string(), attachTo: z.string(), sourceRefs: refs })

export const GroupIR = z.object({ id: z.string(), name: z.string(), members: z.array(z.string()), sourceRefs: refs })

export const QuestionOptionIR = z.object({
  id: z.string(),
  label: z.string(),
  hint: z.string(),
  flow: z.array(FlowElementSchema).optional(),
  actors: z.array(ActorIR).optional(),
})

export const QuestionIR = z.object({
  id: z.string(),
  aboutId: z.string().optional(),
  text: z.string(),
  why: z.string(),
  sourceRefs: refs,
  options: z.array(QuestionOptionIR),
})
export type QuestionIR = z.infer<typeof QuestionIR>

export const ProcessDraftSchema = z.object({
  name: z.string(),
  actors: z.array(ActorIR),
  start: StartIR,
  flow: z.array(FlowElementSchema),
  eventSubProcesses: z.array(EventSubProcessIR).optional(),
  dataObjects: z.array(DataObjectIR).optional(),
  dataStores: z.array(DataStoreIR).optional(),
  messages: z.array(MessageIR).optional(),
  annotations: z.array(AnnotationIR).optional(),
  groups: z.array(GroupIR).optional(),
  questions: z.array(QuestionIR),
})
export type ProcessDraft = z.infer<typeof ProcessDraftSchema>

/** Gemini sering mengisi `null` untuk field opsional. Buang supaya cocok dengan skema zod. */
export function stripNulls<T>(v: T): T {
  if (Array.isArray(v)) return v.map(stripNulls) as T
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, x] of Object.entries(v)) if (x !== null && x !== undefined) out[k] = stripNulls(x)
    return out as T
  }
  return v
}

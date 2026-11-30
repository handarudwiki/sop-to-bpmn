// JSON Schema untuk structured output Gemini (responseJsonSchema) + konverter ke IR (shared/ir.ts).
// Grammar Gemini menolak skema dengan banyak properti opsional, jadi bentuk "wire" ini:
// - properti non-rekursif selalu required, nilai kosong = null;
// - atribut per jenis elemen dikelompokkan (task / event / gateway / sub) supaya cabang grammar sedikit;
// - hanya array rekursif (flow, branches, boundaryEvents) yang opsional (syarat ref loop di Gemini).
import { FIELD_KINDS, type BoundaryIR, type BranchIR, type FlowElementIR, type ProcessDraft } from '../shared/ir'
import { EVENT_TRIGGERS, GATEWAY_KINDS, TASK_TYPES } from '../shared/types'

const S = { type: 'string' }
const nS = { type: ['string', 'null'] }
const nB = { type: ['boolean', 'null'] }
const refs = { type: 'array', items: S }
const nStrs = { type: ['array', 'null'], items: S }
const obj = (properties: Record<string, unknown>, optional: string[] = []) => ({
  type: 'object',
  properties,
  required: Object.keys(properties).filter((k) => !optional.includes(k)),
})
const nObj = (properties: Record<string, unknown>) => ({ ...obj(properties), type: ['object', 'null'] })
const ref = (name: string) => ({ $ref: `#/$defs/${name}` })
const els = { type: 'array', items: ref('el') }

const $defs = {
  trigger: { type: 'string', enum: [...EVENT_TRIGGERS] },
  timer: nObj({ type: { type: 'string', enum: ['duration', 'date', 'cycle'] }, value: S }),
  cond: nObj({ field: S, op: { type: 'string', enum: ['eq', 'ne', 'gt', 'ge', 'lt', 'le'] }, value: S }),
  field: obj({ name: S, label: S, type: { type: 'string', enum: [...FIELD_KINDS] }, required: { type: 'boolean' }, options: nStrs, currency: nB, sourceRefs: refs }),
  actor: obj({ id: S, name: S, external: { type: 'boolean' }, parentId: nS, orgRole: nS, matchScore: { type: ['number', 'null'] }, matchReason: nS, sourceRefs: refs }),
  ev: obj({
    trigger: ref('trigger'),
    triggers: { type: ['array', 'null'], items: ref('trigger') },
    timer: ref('timer'),
    condition: ref('cond'),
    code: nS,
  }),
  el: obj(
    {
      kind: { type: 'string', enum: ['task', 'subProcess', 'callActivity', 'event', 'gateway', 'end', 'gap'] },
      id: S,
      name: S,
      actorId: nS,
      sourceRefs: refs,
      task: nObj({
        taskType: { type: 'string', enum: [...TASK_TYPES] },
        inputs: { type: ['array', 'null'], items: ref('field') },
        sla: nS,
        marker: { type: ['string', 'null'], enum: ['loop', 'miParallel', 'miSequential', null] },
        collection: nS,
      }),
      event: nObj({ mode: { type: 'string', enum: ['catch', 'throw'] }, def: ref('ev'), linkName: nS }),
      gatewayType: { type: ['string', 'null'], enum: [...GATEWAY_KINDS, null] },
      sub: nObj({
        subType: { type: ['string', 'null'], enum: ['embedded', 'transaction', 'adHoc', 'event', null] },
        calledElement: nS,
        interrupting: nB,
      }),
      questionId: nS,
      flow: els,
      branches: { type: 'array', items: ref('branch') },
      boundaryEvents: { type: 'array', items: ref('boundary') },
    },
    ['flow', 'branches', 'boundaryEvents'],
  ),
  branch: obj({ label: S, condition: ref('cond'), isDefault: nB, next: nS, sourceRefs: refs, path: els }, ['path']),
  boundary: obj({ id: S, name: S, def: ref('ev'), interrupting: { type: 'boolean' }, next: nS, sourceRefs: refs, path: els }, ['path']),
}

const artifactProps = {
  dataObjects: {
    type: 'array',
    items: obj({ id: S, name: S, state: nS, io: { type: 'string', enum: ['none', 'input', 'output'] }, isCollection: nB, sourceRefs: refs }),
  },
  dataStores: { type: 'array', items: obj({ id: S, name: S, sourceRefs: refs }) },
  messages: { type: 'array', items: obj({ id: S, from: S, to: S, name: S, sourceRefs: refs }) },
  annotations: { type: 'array', items: obj({ id: S, text: S, attachTo: S, sourceRefs: refs }) },
  groups: { type: 'array', items: obj({ id: S, name: S, members: refs, sourceRefs: refs }) },
  // Elemen alur yang membaca/menulis data: dipisah dari alur agar tahap 1 tetap ringkas.
  dataLinks: { type: 'array', items: obj({ elementId: S, reads: refs, writes: refs }) },
}

/** Tahap 1: aktor, alur, dan pertanyaan. */
export const processJsonSchema = {
  type: 'object',
  $defs,
  properties: {
    name: S,
    actors: { type: 'array', items: ref('actor') },
    start: obj({ id: S, name: S, actorId: S, def: ref('ev'), inputs: { type: ['array', 'null'], items: ref('field') }, sourceRefs: refs }),
    flow: els,
    questions: {
      type: 'array',
      items: obj({
        id: S,
        aboutId: nS,
        text: S,
        why: S,
        sourceRefs: refs,
        options: { type: 'array', items: obj({ id: S, label: S, hint: S, actors: { type: ['array', 'null'], items: ref('actor') }, flow: els }, ['flow']) },
      }),
    },
  },
  required: ['name', 'actors', 'start', 'flow', 'questions'],
}

/** Tahap 2: artifact & data yang menempel pada alur hasil tahap 1. */
export const artifactJsonSchema = { type: 'object', properties: artifactProps, required: Object.keys(artifactProps) }

// ── wire → IR ──────────────────────────────────────────────────────────────

/* eslint-disable @typescript-eslint/no-explicit-any */
type W = any

const val = (v: unknown) => {
  if (typeof v !== 'string') return v
  if (v === 'true' || v === 'false') return v === 'true'
  return /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : v
}
const cond = (c: W) => (c ? { field: c.field, op: c.op, value: val(c.value) as string | number | boolean } : undefined)
const ev = (d: W) => ({
  trigger: d?.trigger ?? 'none',
  triggers: d?.triggers ?? undefined,
  timer: d?.timer ?? undefined,
  condition: cond(d?.condition),
  code: d?.code ?? undefined,
})

function element(w: W): FlowElementIR {
  const e: FlowElementIR = { kind: w.kind, id: w.id, name: w.name ?? '', actorId: w.actorId ?? undefined, sourceRefs: w.sourceRefs ?? [] }
  if (w.task) {
    Object.assign(e, {
      taskType: w.task.taskType,
      inputs: w.task.inputs ?? undefined,
      sla: w.task.sla ?? undefined,
      marker: w.task.marker ?? undefined,
      collection: w.task.collection ?? undefined,
    })
  }
  if (w.event) Object.assign(e, { mode: w.event.mode, linkName: w.event.linkName ?? undefined }, ev(w.event.def))
  if (w.kind === 'end' && w.event?.def) Object.assign(e, ev(w.event.def))
  if (w.gatewayType) e.gatewayType = w.gatewayType
  if (w.sub) Object.assign(e, { subType: w.sub.subType ?? undefined, calledElement: w.sub.calledElement ?? undefined })
  if (w.questionId) e.questionId = w.questionId
  if (w.flow?.length || w.kind === 'subProcess') e.flow = (w.flow ?? []).map(element)
  if (w.kind === 'gateway') e.branches = (w.branches ?? []).map(branch)
  if (w.boundaryEvents?.length) e.boundaryEvents = w.boundaryEvents.map(boundary)
  return e
}

const branch = (w: W): BranchIR => ({
  label: w.label ?? '',
  condition: cond(w.condition),
  isDefault: w.isDefault ?? undefined,
  next: w.next ?? undefined,
  sourceRefs: w.sourceRefs ?? [],
  path: (w.path ?? []).map(element),
})

const boundary = (w: W): BoundaryIR => {
  const d = ev(w.def)
  return { id: w.id, name: w.name ?? '', ...d, trigger: d.trigger, interrupting: w.interrupting ?? true, next: w.next ?? undefined, sourceRefs: w.sourceRefs ?? [], path: (w.path ?? []).map(element) }
}

const actor = (a: W) => ({
  id: a.id,
  name: a.name,
  external: !!a.external,
  parentId: a.parentId ?? undefined,
  orgRole: a.orgRole ?? undefined,
  matchScore: a.matchScore ?? undefined,
  matchReason: a.matchReason ?? undefined,
  sourceRefs: a.sourceRefs ?? [],
})

const isEsp = (x: W) => x?.kind === 'subProcess' && x.sub?.subType === 'event'

/** Ubah keluaran Gemini (bentuk wire) menjadi IR. Validasi tetap dilakukan zod + validator. */
export function fromWire(w: W, art: W = {}): unknown {
  if (!w || typeof w !== 'object') return w
  w = { ...w, ...art }
  const start = w.start ?? {}
  const draft: ProcessDraft = {
    name: w.name,
    actors: (w.actors ?? []).map(actor),
    start: { id: start.id, name: start.name ?? '', actorId: start.actorId, ...ev(start.def), inputs: start.inputs ?? undefined, sourceRefs: start.sourceRefs ?? [] },
    // Event sub-process dikirim sebagai elemen subProcess bertipe "event" di flow utama (menghemat state grammar).
    flow: (w.flow ?? []).filter((x: W) => !isEsp(x)).map(element),
    eventSubProcesses: (w.flow ?? []).filter(isEsp).map((x: W) => ({
      id: x.id,
      name: x.name ?? '',
      actorId: x.actorId ?? undefined,
      ...ev(x.event?.def),
      interrupting: x.sub?.interrupting ?? true,
      sourceRefs: x.sourceRefs ?? [],
      flow: (x.flow ?? []).map(element),
    })),
    dataObjects: (w.dataObjects ?? []).map((x: W) => ({ ...x, state: x.state ?? undefined, isCollection: x.isCollection ?? undefined })),
    dataStores: w.dataStores ?? [],
    messages: w.messages ?? [],
    annotations: w.annotations ?? [],
    groups: w.groups ?? [],
    questions: (w.questions ?? []).map((q: W) => ({
      id: q.id,
      aboutId: q.aboutId ?? undefined,
      text: q.text,
      why: q.why,
      sourceRefs: q.sourceRefs ?? [],
      options: (q.options ?? []).map((o: W) => ({ id: o.id, label: o.label, hint: o.hint, actors: o.actors?.map(actor), flow: o.flow?.map(element) })),
    })),
  }
  // Tempelkan reads/writes dari tahap 2 ke elemen alur.
  const links = new Map<string, W>((w.dataLinks ?? []).map((l: W) => [l.elementId, l]))
  const attach = (e: FlowElementIR) => {
    const l = links.get(e.id)
    if (l?.reads?.length) e.reads = l.reads
    if (l?.writes?.length) e.writes = l.writes
    e.flow?.forEach(attach)
    e.branches?.forEach((b) => b.path.forEach(attach))
    e.boundaryEvents?.forEach((b) => b.path.forEach(attach))
  }
  draft.flow.forEach(attach)
  draft.eventSubProcesses?.forEach((x) => x.flow.forEach(attach))
  return draft
}

export const segmentsJsonSchema = {
  type: 'object',
  properties: {
    title: S,
    kind: { type: 'string', enum: ['prosa', 'sop-ap'] },
    identity: { type: 'array', items: obj({ label: S, value: S }) },
    context: S,
    segments: { type: 'array', items: obj({ text: S, actor: nS, kelengkapan: nS, waktu: nS, output: nS }) },
  },
  required: ['title', 'kind', 'identity', 'context', 'segments'],
}

const ESSENTIAL = new Set(['name', 'actors', 'start', 'flow', 'questions', 'id', 'kind', 'actorId', 'external', 'sourceRefs', 'label', 'text', 'why', 'options', 'hint', 'type', 'field', 'op', 'value', 'from', 'to', 'attachTo', 'members', 'elementId'])

// Untuk server tanpa batasan grammar Gemini: properti non-esensial opsional dan tanpa null, jadi model tidak menulis null.
export function compactSchema<T>(schema: T): T {
  const walk = (n: W, root: boolean): W => {
    if (Array.isArray(n)) return n.map((x) => walk(x, false))
    if (!n || typeof n !== 'object') return n
    const out: W = {}
    for (const [k, v] of Object.entries(n)) {
      if (k === 'type' && Array.isArray(v)) {
        const t = v.filter((x) => x !== 'null')
        out.type = t.length === 1 ? t[0] : t
      } else if (k === 'enum' && Array.isArray(v)) out.enum = v.filter((x) => x !== null)
      else if (k === 'properties') out.properties = Object.fromEntries(Object.entries(v as object).map(([p, s]) => [p, walk(s, false)]))
      else if (k === 'required' && !root) out.required = (v as string[]).filter((r) => ESSENTIAL.has(r))
      else out[k] = walk(v, false)
    }
    return out
  }
  return walk(schema, true)
}

export const compactProcessSchema = compactSchema(processJsonSchema)
export const compactArtifactSchema = compactSchema(artifactJsonSchema)

export const editOpsJsonSchema = {
  type: 'object',
  properties: {
    ops: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          op: { type: 'string', enum: ['update', 'replace', 'remove', 'insertAfter', 'insertBefore', 'add'] },
          id: { type: 'string' },
          target: { type: 'string', enum: ['actors', 'questions'] },
          value: { type: 'object' },
        },
        required: ['op'],
      },
    },
  },
  required: ['ops'],
}

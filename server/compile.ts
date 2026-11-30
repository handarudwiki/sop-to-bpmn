// Compiler deterministik: IR (hierarkis) → Graph datar dengan petunjuk layout (lane, kolom, baris).
// Join gateway dibuat otomatis di sini, bukan oleh LLM.
import type { BoundaryIR, ConditionIR, DataItemIR, FlowElementIR, ProcessDraft } from '../shared/ir'
import type { Answers } from '../shared/api'
import type { Condition, FieldType, FormField, Graph, Lane, PEdge, PNode, Pool } from '../shared/types'

const OPS: Record<ConditionIR['op'], Condition['op']> = { eq: '==', ne: '!=', gt: '>', ge: '>=', lt: '<', le: '<=' }

export const sid = (s: string) => {
  const x = s.trim().replace(/[^A-Za-z0-9_.-]/g, '_')
  return /^[A-Za-z_]/.test(x) ? x : `_${x}`
}
export const laneId = (actorId: string) => `Lane_${sid(actorId)}`
export const poolId = (actorId: string) => `Participant_${sid(actorId)}`
export const varName = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^(\d)/, '_$1') || 'field'

/**
 * Kondisi IR → kondisi graph. Nilai disesuaikan dengan tipe field form-nya, karena AlurKerja menyimpan
 * select/radio/text sebagai string, number sebagai angka, dan checkbox sebagai boolean.
 */
export const toCond = (c?: ConditionIR, types?: Map<string, DataItemIR['type']>): Condition | undefined => {
  if (!c) return undefined
  const t = types?.get(varName(c.field))
  let value = c.value
  if (t === 'number' && typeof value === 'string' && value.trim() !== '' && !isNaN(Number(value))) value = Number(value)
  else if (t === 'checkbox' && typeof value !== 'boolean') value = String(value).toLowerCase() === 'true' || String(value).toLowerCase() === 'ya'
  else if (t && t !== 'number' && t !== 'checkbox') value = String(value)
  return { field: varName(c.field), op: OPS[c.op] ?? '==', value }
}

const FIELD: Record<DataItemIR['type'], FieldType> = {
  text: 'INPUT_TEXT',
  longtext: 'INPUT_TEXTAREA',
  number: 'INPUT_NUMBER',
  date: 'INPUT_DATE',
  email: 'INPUT_EMAIL',
  select: 'INPUT_SELECT',
  radio: 'INPUT_RADIO',
  checkbox: 'INPUT_CHECKBOX',
  file: 'INPUT_FILE_UPLOAD',
}
const toForm = (inputs?: DataItemIR[]): FormField[] | undefined =>
  inputs?.length
    ? inputs.map((d) => ({
        name: varName(d.name),
        label: d.label || d.name,
        type: FIELD[d.type] ?? 'INPUT_TEXT',
        required: d.required,
        options: d.type === 'select' || d.type === 'radio' ? (d.options ?? []).map((o) => String(o)) : undefined,
        currency: d.type === 'number' && d.currency ? true : undefined,
        refs: d.sourceRefs,
      }))
    : undefined

/** Ganti setiap `gap` yang sudah dijawab dengan alur dari opsi yang dipilih. */
export function applyAnswers(draft: ProcessDraft, answers: Answers) {
  const d: ProcessDraft = structuredClone(draft)
  const byOf = new Map<string, string>()
  const chosen = new Map<string, NonNullable<ProcessDraft['questions'][number]['options']>[number]>()
  for (const q of d.questions) {
    const opt = q.options.find((o) => o.id === answers[q.id])
    if (opt) chosen.set(q.id, opt)
  }
  const mark = (els: FlowElementIR[], qid: string) =>
    walk(els, (e) => {
      byOf.set(e.id, qid)
      for (const b of e.boundaryEvents ?? []) byOf.set(b.id, qid)
    })
  // Gap yang diganti alur jawaban: ID gap → ID elemen pertama penggantinya, supaya `next` yang menunjuk gap tidak putus.
  const renamed = new Map<string, string>()
  const replace = (els: FlowElementIR[] | undefined): FlowElementIR[] | undefined => {
    if (!els) return els
    const out: FlowElementIR[] = []
    for (const e of els) {
      const opt = e.kind === 'gap' && e.questionId ? chosen.get(e.questionId) : undefined
      if (opt) {
        const repl = structuredClone(opt.flow ?? [])
        if (repl[0]) renamed.set(e.id, repl[0].id)
        mark(repl, e.questionId!)
        out.push(...(replace(repl) ?? []))
        continue
      }
      e.flow = replace(e.flow)
      for (const b of e.branches ?? []) b.path = replace(b.path) ?? []
      for (const b of e.boundaryEvents ?? []) b.path = replace(b.path) ?? []
      out.push(e)
    }
    return out
  }
  d.flow = replace(d.flow) ?? []
  for (const es of d.eventSubProcesses ?? []) es.flow = replace(es.flow) ?? []
  const resolve = (id: string) => {
    for (let i = 0; i < 20 && renamed.has(id); i++) id = renamed.get(id)!
    return id
  }
  const retarget = (els: FlowElementIR[]) =>
    walk(els, (e) => {
      for (const b of e.branches ?? []) if (b.next) b.next = resolve(b.next)
      for (const b of e.boundaryEvents ?? []) if (b.next) b.next = resolve(b.next)
    })
  if (renamed.size) {
    retarget(d.flow)
    for (const es of d.eventSubProcesses ?? []) retarget(es.flow)
  }
  inlineForwardJumps(d.flow)
  for (const es of d.eventSubProcesses ?? []) inlineForwardJumps(es.flow)
  for (const [qid, opt] of chosen) {
    for (const a of opt.actors ?? []) {
      if (d.actors.some((x) => x.id === a.id)) continue
      d.actors.push(a)
      byOf.set(a.id, qid)
    }
  }
  return { draft: d, byOf }
}

/** True bila alur bisa jatuh keluar dari urutan ini (tidak diakhiri end/gap/link throw/next). */
function falls(els: FlowElementIR[]): boolean {
  let open = true
  for (const e of els) {
    if (e.kind === 'event' && e.mode === 'catch' && e.trigger === 'link') open = true
    if (!open) continue
    if (e.kind === 'end' || e.kind === 'gap' || (e.kind === 'event' && e.mode === 'throw' && e.trigger === 'link')) open = false
    else if (e.kind === 'gateway') open = (e.branches ?? []).some((b) => !b.next && falls(b.path))
  }
  return open
}

/**
 * LLM sering menaruh langkah sebuah cabang di akhir alur lalu melompat ke sana lewat `next`.
 * Segmen yang hanya dicapai oleh SATU lompatan maju dan berakhir sendiri dipindah ke dalam cabang itu.
 * Semantik tidak berubah; diagram jadi jauh lebih rapi.
 */
export function inlineForwardJumps(els: FlowElementIR[]): void {
  for (let changed = true; changed; ) {
    changed = false
    let open = true
    for (let i = 0; i < els.length && !changed; i++) {
      const e = els[i]
      if (!open && !(e.kind === 'event' && e.mode === 'catch' && e.trigger === 'link')) {
        const sources: { next?: string; path: FlowElementIR[] }[] = []
        const all = els.slice(0, i)
        walk(all, (x) => {
          for (const b of x.branches ?? []) if (b.next === e.id) sources.push(b)
          for (const b of x.boundaryEvents ?? []) if (b.next === e.id) sources.push(b)
        })
        let others = 0
        walk(els.slice(i + 1), (x) => {
          for (const b of [...(x.branches ?? []), ...(x.boundaryEvents ?? [])]) if (b.next === e.id) others++
        })
        if (sources.length === 1 && !others) {
          let j = i
          while (j < els.length && falls(els.slice(i, j + 1))) j++
          const seg = els.slice(i, j + 1)
          if (j < els.length && !falls(seg)) {
            els.splice(i, seg.length)
            sources[0].path.push(...seg)
            delete sources[0].next
            changed = true
            break
          }
        }
      }
      if (e.kind === 'end' || e.kind === 'gap' || (e.kind === 'event' && e.mode === 'throw' && e.trigger === 'link')) open = false
      else if (e.kind === 'gateway') open = (e.branches ?? []).some((b) => !b.next && falls(b.path))
      else if (e.kind === 'event' && e.mode === 'catch' && e.trigger === 'link') open = true
    }
  }
  for (const e of els) {
    if (e.flow) inlineForwardJumps(e.flow)
    for (const b of e.branches ?? []) inlineForwardJumps(b.path)
    for (const b of e.boundaryEvents ?? []) inlineForwardJumps(b.path)
  }
}

export function walk(els: FlowElementIR[] | undefined, fn: (e: FlowElementIR) => void) {
  for (const e of els ?? []) {
    fn(e)
    walk(e.flow, fn)
    for (const b of e.branches ?? []) walk(b.path, fn)
    for (const b of e.boundaryEvents ?? []) walk(b.path, fn)
  }
}

interface Exit {
  from: string
  label?: string
  cond?: Condition
  isDefault?: boolean
  refs?: string[]
  by?: string
}

interface Ctx {
  byOf: Map<string, string>
  warnings: Set<string>
  internal: Map<string, string> // actorId → laneId
  external: Map<string, string> // actorId → poolId
  ids: Set<string>
  entry: Map<string, string> // IR id → node id (target untuk `next`)
  flowSeq: { n: number }
  fieldTypes: Map<string, DataItemIR['type']> // nama variabel field → tipe
}

class Builder {
  nodes: PNode[] = []
  edges: PEdge[] = []
  assocs: NonNullable<Graph['assocs']> = []
  pred = new Map<string, string>() // node → node pendahulu (untuk preferensi baris)
  pending: { exits: Exit[]; target: string }[] = []
  constructor(
    readonly ctx: Ctx,
    readonly fixedLane?: string, // isi sub-process: satu lane sintetis
  ) {}

  uid(raw: string) {
    let id = sid(raw)
    for (let i = 2; this.ctx.ids.has(id); i++) id = `${sid(raw)}_${i}`
    this.ctx.ids.add(id)
    return id
  }

  lane(actorId: string | undefined, hint: string) {
    if (this.fixedLane) return this.fixedLane
    if (actorId && this.ctx.internal.has(actorId)) return this.ctx.internal.get(actorId)!
    if (actorId && this.ctx.external.has(actorId))
      this.ctx.warnings.add(`Aktor eksternal "${actorId}" tidak bisa mengerjakan elemen di proses internal; elemen ditaruh di lane terdekat.`)
    return hint
  }

  add(n: PNode, pred?: string) {
    this.nodes.push(n)
    if (pred) this.pred.set(n.id, pred)
    return n.id
  }

  connect(exits: Exit[], to: string) {
    for (const x of exits) {
      this.edges.push({
        id: `Flow_${++this.ctx.flowSeq.n}`,
        from: x.from,
        to,
        label: x.label,
        cond: x.cond,
        isDefault: x.isDefault || undefined,
        refs: x.refs,
        by: x.by ?? this.nodes.find((n) => n.id === to)?.by,
      })
    }
  }

  activityNode(el: FlowElementIR, col: number, lane: string, by?: string): PNode {
    const base = { label: el.name, lane, col, refs: el.sourceRefs, by, marker: el.marker, collection: el.collection, compensation: el.compensation || undefined }
    if (el.kind === 'callActivity') return { ...base, id: this.uid(el.id), kind: 'callActivity', calledElement: el.calledElement || varName(el.name) }
    if (el.kind === 'subProcess') {
      const id = this.uid(el.id)
      return { ...base, id, kind: 'subProcess', subType: el.subType ?? 'embedded', children: this.child(id, el.name, el.flow ?? [], el.subType ?? 'embedded', by) }
    }
    const taskType = el.taskType ?? 'user'
    let form = toForm(el.inputs)
    if (form && taskType !== 'user') {
      this.ctx.warnings.add(`Field form di "${el.name}" diabaikan karena hanya user task yang punya form di AlurKerja.`)
      form = undefined
    }
    return { ...base, id: this.uid(el.id), kind: 'task', taskType, sla: el.sla, form }
  }

  child(spId: string, name: string, flow: FlowElementIR[], subType: string, by?: string, start?: Partial<PNode>): Graph {
    const lane = `${spId}_lane`
    const b = new Builder(this.ctx, lane)
    let col = 0
    let cur: Exit[] = []
    if (subType !== 'adHoc') {
      const st = b.add({ id: b.uid(`${spId}_start`), kind: 'start', trigger: 'none', lane, col: 0, refs: [], by, ...start, label: start?.label || 'Mulai' })
      cur = [{ from: st }]
      col = 1
    }
    if (subType === 'adHoc') {
      // Aktivitas ad-hoc tidak berurutan: tidak ada sequence flow.
      for (const el of flow) b.seq([el], col++, [], lane, by)
    } else {
      const r = b.seq(flow, col, cur, lane, by)
      if (r.exits.length) {
        const end = b.add({ id: b.uid(`${spId}_end`), kind: 'end', label: 'Selesai', lane, col: r.col, refs: [], by, trigger: 'none' })
        b.connect(r.exits, end)
      }
    }
    b.resolvePending()
    assignRows(b)
    return { lanes: [{ id: lane, name, role: '', score: 1, reason: '', refs: [] }], pools: [], nodes: b.nodes, edges: b.edges, msgs: [], assocs: b.assocs, groups: [] }
  }

  seq(els: FlowElementIR[], col: number, incoming: Exit[], lane: string, by?: string): { exits: Exit[]; col: number } {
    let cur = incoming
    let c = col
    let ln = lane
    for (const el of els) {
      const elBy = this.ctx.byOf.get(el.id) ?? by
      const pred = cur[0]?.from
      if (el.kind === 'gap') {
        const id = this.add({ id: this.uid(`Gap_${el.id}`), kind: 'placeholder', label: el.name || 'Belum dijelaskan', lane: ln, col: c, refs: [], question: el.questionId }, pred)
        this.ctx.entry.set(el.id, id)
        this.connect(cur, id)
        cur = []
        c++
        continue
      }
      if (el.kind === 'end') {
        ln = this.lane(el.actorId, ln)
        const id = this.add(
          { id: this.uid(el.id), kind: 'end', label: el.name, lane: ln, col: c, refs: el.sourceRefs, by: elBy, trigger: el.trigger ?? 'none', triggers: el.triggers, code: el.code },
          pred,
        )
        this.ctx.entry.set(el.id, id)
        this.connect(cur, id)
        cur = []
        c++
        continue
      }
      if (el.kind === 'event') {
        ln = this.lane(el.actorId, ln)
        const mode = el.mode ?? 'catch'
        const trig = el.trigger ?? (mode === 'catch' ? 'message' : 'none')
        const id = this.add(
          {
            id: this.uid(el.id),
            kind: mode === 'throw' ? 'throw' : 'catch',
            label: el.name,
            lane: ln,
            col: c,
            refs: el.sourceRefs,
            by: elBy,
            trigger: trig,
            triggers: el.triggers,
            timer: el.timer,
            condition: toCond(el.condition, this.ctx.fieldTypes),
            linkName: el.linkName ?? (trig === 'link' ? el.name : undefined),
            code: el.code,
          },
          pred,
        )
        this.ctx.entry.set(el.id, id)
        if (trig === 'link' && mode === 'catch') {
          // Link catch tidak punya sequence flow masuk; ia melanjutkan alur dari link throw dengan nama sama.
          if (cur.length) this.ctx.warnings.add(`Link catch "${el.name}" didahului alur biasa; alur itu diputus.`)
          cur = [{ from: id }]
        } else {
          this.connect(cur, id)
          cur = trig === 'link' ? [] : [{ from: id }]
        }
        c++
        continue
      }
      if (el.kind === 'gateway') {
        ln = this.lane(el.actorId, ln)
        const type = el.gatewayType ?? 'xor'
        const split = this.add({ id: this.uid(el.id), kind: type, label: el.name, lane: ln, col: c, refs: el.sourceRefs, by: elBy }, pred)
        this.ctx.entry.set(el.id, split)
        this.connect(cur, split)
        const fall: Exit[] = []
        let maxCol = c + 1
        const branches = el.branches ?? []
        // Satu-satunya cabang tanpa kondisi di XOR/OR otomatis menjadi default flow (Camunda 7 menganggap flow tanpa kondisi selalu benar).
        const bare = branches.filter((b) => !b.condition)
        const autoDefault = (type === 'xor' || type === 'or') && bare.length === 1 && branches.length > 1 ? bare[0] : undefined
        for (const br of branches) {
          const start: Exit = {
            from: split,
            label: br.label,
            cond: type === 'and' || type === 'eventBased' ? undefined : toCond(br.condition, this.ctx.fieldTypes),
            isDefault: br.isDefault || br === autoDefault,
            refs: br.sourceRefs,
            by: elBy,
          }
          const r = this.seq(br.path, c + 1, [start], ln, elBy)
          maxCol = Math.max(maxCol, r.col)
          if (br.next) this.pending.push({ exits: r.exits, target: br.next })
          else fall.push(...r.exits)
        }
        if (fall.length >= 2) {
          const joinKind = type === 'eventBased' ? 'xor' : type
          const join = this.add({ id: this.uid(`${split}_join`), kind: joinKind, label: '', lane: ln, col: maxCol, refs: [], by: elBy }, split)
          this.connect(fall, join)
          cur = [{ from: join }]
          c = maxCol + 1
        } else {
          cur = fall
          c = maxCol
        }
        continue
      }
      // task / subProcess / callActivity
      ln = this.lane(el.actorId, ln)
      const node = this.activityNode(el, c, ln, elBy)
      const id = this.add(node, pred)
      this.ctx.entry.set(el.id, id)
      this.connect(cur, id)
      const after: Exit[] = [{ from: id }]
      let maxCol = c + 1
      for (const bd of el.boundaryEvents ?? []) {
        const r = this.boundary(bd, id, c, ln, this.ctx.byOf.get(bd.id) ?? elBy)
        maxCol = Math.max(maxCol, r.col)
        after.push(...r.exits)
      }
      if (after.length > 1) {
        const merge = this.add({ id: this.uid(`${id}_merge`), kind: 'xor', label: '', lane: ln, col: maxCol, refs: [], by: elBy }, id)
        this.connect(after, merge)
        cur = [{ from: merge }]
        c = maxCol + 1
      } else {
        cur = after
        c++
      }
    }
    return { exits: cur, col: c }
  }

  boundary(bd: BoundaryIR, host: string, col: number, lane: string, by?: string): { exits: Exit[]; col: number } {
    const id = this.add({
      id: this.uid(bd.id),
      kind: 'boundary',
      label: bd.name,
      lane,
      col,
      refs: bd.sourceRefs,
      by,
      attachedTo: host,
      trigger: bd.trigger,
      triggers: bd.triggers,
      interrupting: bd.trigger === 'error' || bd.trigger === 'cancel' || bd.trigger === 'compensation' ? true : bd.interrupting,
      timer: bd.timer,
      condition: toCond(bd.condition, this.ctx.fieldTypes),
      code: bd.code,
    })
    this.ctx.entry.set(bd.id, id)
    if (bd.trigger === 'compensation') {
      // Compensation dihubungkan lewat association ke task kompensasi, bukan sequence flow.
      for (const el of bd.path) {
        if (el.kind !== 'task') continue
        const n = this.activityNode({ ...el, compensation: true }, col, lane, this.ctx.byOf.get(el.id) ?? by)
        const tid = this.add(n, id)
        this.ctx.entry.set(el.id, tid)
        this.assocs.push({ id: `Association_${tid}`, from: id, to: tid, kind: 'compensation' })
      }
      return { exits: [], col: col + 1 }
    }
    const r = this.seq(bd.path, col + 1, [{ from: id, by }], lane, by)
    if (bd.next) {
      this.pending.push({ exits: r.exits, target: bd.next })
      return { exits: [], col: r.col }
    }
    return r
  }

  resolvePending() {
    for (const p of this.pending) {
      const to = this.ctx.entry.get(p.target)
      if (!to) {
        this.ctx.warnings.add(`Target "next" tidak ditemukan: ${p.target}.`)
        continue
      }
      this.connect(p.exits, to)
    }
    this.pending = []
  }
}

/** Tetapkan baris per (lane, kolom) supaya node tidak bertumpuk. Node lebih dulu dibuat = jalur utama. */
function assignRows(b: Builder) {
  const used = new Set<string>()
  const byId = new Map(b.nodes.map((n) => [n.id, n]))
  for (const n of b.nodes) {
    if (n.kind === 'boundary') continue
    const p = b.pred.get(n.id)
    const pn = p ? byId.get(p) : undefined
    let pref = 0
    if (pn?.kind === 'boundary') {
      const host = byId.get(pn.attachedTo ?? '')
      if (host && host.lane === n.lane) pref = (host.row ?? 0) + 1
    } else if (pn && pn.lane === n.lane) pref = pn.row ?? 0
    let r = pref
    while (used.has(`${n.lane}|${n.col}|${r}`)) r++
    used.add(`${n.lane}|${n.col}|${r}`)
    n.row = r
  }
}

export interface CompileOutput {
  graph: Graph
  warnings: string[]
}

export function compileDraft(draft0: ProcessDraft, answers: Answers, orgRoles: string[] = []): CompileOutput {
  const { draft, byOf } = applyAnswers(draft0, answers)
  const ctx: Ctx = {
    byOf,
    warnings: new Set(),
    internal: new Map(),
    external: new Map(),
    ids: new Set(),
    entry: new Map(),
    flowSeq: { n: 0 },
    fieldTypes: collectFieldTypes(draft),
  }
  const internalActors = draft.actors.filter((a) => !a.external)
  const externalActors = draft.actors.filter((a) => a.external)
  for (const a of internalActors) ctx.internal.set(a.id, laneId(a.id))
  for (const a of externalActors) ctx.external.set(a.id, poolId(a.id))
  for (const id of [...ctx.internal.values(), ...ctx.external.values()]) ctx.ids.add(id)

  const lanes: Lane[] = internalActors.map((a) => ({
    id: laneId(a.id),
    name: a.name,
    role: a.orgRole || a.name,
    score: a.orgRole ? Math.max(0, Math.min(1, a.matchScore ?? 0.5)) : -1,
    reason:
      a.matchReason ??
      (orgRoles.length ? 'Tidak ada jabatan yang cocok di Struktur Organisasi.' : 'Daftar jabatan tidak diberikan, jadi nama lane memakai nama aktor.'),
    refs: a.sourceRefs,
    by: byOf.get(a.id),
    parent: a.parentId && ctx.internal.has(a.parentId) ? laneId(a.parentId) : undefined,
  }))
  const pools: Pool[] = externalActors.map((a, i) => ({
    id: poolId(a.id),
    name: a.name,
    refs: a.sourceRefs,
    position: i % 2 === 0 ? 'top' : 'bottom',
  }))
  // Elemen hanya boleh berada di lane daun (lane tanpa anak).
  const parents = new Set(lanes.map((l) => l.parent).filter(Boolean))
  const firstLeaf = lanes.find((l) => !parents.has(l.id))?.id ?? 'Lane_default'
  if (!lanes.length) lanes.push({ id: firstLeaf, name: 'Pelaksana', role: 'Pelaksana', score: -1, reason: 'SOP tidak menyebut aktor.', refs: [] })
  for (const [aid, lid] of ctx.internal) if (parents.has(lid)) ctx.internal.set(aid, firstLeafOf(lid, lanes, parents))

  const b = new Builder(ctx)
  const st = draft.start
  // Aturan start-event-same-lane-successor: aktivitas pertama sesudah start event harus satu lane dengan start event.
  const first = draft.flow[0]
  const firstActivity = first && (first.kind === 'task' || first.kind === 'subProcess' || first.kind === 'callActivity') && first.actorId && ctx.internal.has(first.actorId)
  const startLane = b.lane(firstActivity ? first.actorId! : st.actorId, firstLeaf)
  const startId = b.add({
    id: b.uid(st.id),
    kind: 'start',
    label: st.name,
    lane: startLane,
    col: 0,
    refs: st.sourceRefs,
    by: byOf.get(st.id),
    trigger: st.trigger,
    triggers: st.triggers,
    timer: st.timer,
    condition: toCond(st.condition, ctx.fieldTypes),
    form: toForm(st.inputs),
  })
  ctx.entry.set(st.id, startId)
  const r = b.seq(draft.flow, 1, [{ from: startId }], startLane)
  let lastCol = r.col
  if (r.exits.length) {
    ctx.warnings.add('Alur utama tidak diakhiri end event; compiler menambahkan end event "Proses Selesai".')
    const end = b.add({ id: b.uid('End_auto'), kind: 'end', label: 'Proses Selesai', lane: b.nodes.find((n) => n.id === r.exits[0].from)?.lane ?? startLane, col: r.col, refs: [], trigger: 'none' }, r.exits[0].from)
    b.connect(r.exits, end)
    lastCol++
  }

  // Event sub-process diletakkan setelah alur utama, tanpa sequence flow masuk/keluar.
  for (const es of draft.eventSubProcesses ?? []) {
    const lane = b.lane(es.actorId, startLane)
    const id = b.uid(es.id)
    const by = byOf.get(es.id)
    b.add({
      id,
      kind: 'subProcess',
      subType: 'event',
      label: es.name,
      lane,
      col: lastCol,
      refs: es.sourceRefs,
      by,
      children: b.child(id, es.name, es.flow, 'event', by, {
        label: es.name,
        trigger: es.trigger,
        interrupting: es.interrupting,
        timer: es.timer,
        condition: toCond(es.condition, ctx.fieldTypes),
        code: es.code,
        refs: es.sourceRefs,
      }),
    })
    ctx.entry.set(es.id, id)
  }
  b.resolvePending()
  assignRows(b)

  // Artifact & data: ditaruh di bawah elemen yang terkait.
  const nodeOf = (irId: string) => ctx.entry.get(irId)
  const byNode = new Map(b.nodes.map((n) => [n.id, n]))
  const reads = new Map<string, string[]>()
  const writes = new Map<string, string[]>()
  walk(draft.flow, (e) => {
    const nid = nodeOf(e.id)
    if (!nid) return
    for (const d of e.reads ?? []) reads.set(d, [...(reads.get(d) ?? []), nid])
    for (const d of e.writes ?? []) writes.set(d, [...(writes.get(d) ?? []), nid])
  })
  const extra: PNode[] = []
  const placeNear = (n: PNode, near?: string) => {
    const host = near ? byNode.get(near) : undefined
    n.lane = host?.kind === 'boundary' ? (byNode.get(host.attachedTo ?? '')?.lane ?? n.lane) : (host?.lane ?? startLane)
    n.col = host?.col ?? 0
    extra.push(n)
    if (host) b.pred.set(n.id, host.id)
  }
  for (const d of draft.dataObjects ?? []) {
    const id = b.uid(d.id)
    ctx.entry.set(d.id, id)
    const users = [...(writes.get(d.id) ?? []), ...(reads.get(d.id) ?? [])]
    placeNear(
      { id, kind: 'dataObject', label: d.name, lane: '', col: 0, refs: d.sourceRefs, by: byOf.get(d.id), dataState: d.state, dataIo: d.io === 'none' ? undefined : d.io, isCollection: d.isCollection },
      users[0],
    )
  }
  for (const d of draft.dataStores ?? []) {
    const id = b.uid(d.id)
    ctx.entry.set(d.id, id)
    const users = [...(writes.get(d.id) ?? []), ...(reads.get(d.id) ?? [])]
    placeNear({ id, kind: 'dataStore', label: d.name, lane: '', col: 0, refs: d.sourceRefs, by: byOf.get(d.id) }, users[0])
  }
  for (const [dId, ts] of reads) {
    const did = nodeOf(dId)
    if (!did) {
      ctx.warnings.add(`Data "${dId}" yang dibaca task tidak didefinisikan.`)
      continue
    }
    for (const t of ts) b.assocs.push({ id: `DataInputAssociation_${t}_${did}`, from: did, to: t, kind: 'dataInput' })
  }
  for (const [dId, ts] of writes) {
    const did = nodeOf(dId)
    if (!did) {
      ctx.warnings.add(`Data "${dId}" yang ditulis task tidak didefinisikan.`)
      continue
    }
    for (const t of ts) b.assocs.push({ id: `DataOutputAssociation_${t}_${did}`, from: t, to: did, kind: 'dataOutput' })
  }
  for (const a of draft.annotations ?? []) {
    const id = b.uid(a.id)
    const target = nodeOf(a.attachTo)
    placeNear({ id, kind: 'annotation', label: a.text, lane: '', col: 0, refs: a.sourceRefs, by: byOf.get(a.id) }, target)
    if (target) b.assocs.push({ id: `Association_${id}`, from: target, to: id, kind: 'association' })
  }
  // Baris untuk artifact dihitung setelah node alur, supaya tidak menggeser alur utama.
  const used = new Set(b.nodes.filter((n) => n.kind !== 'boundary').map((n) => `${n.lane}|${n.col}|${n.row}`))
  for (const n of extra) {
    const host = byNode.get(b.pred.get(n.id) ?? '')
    const hostRow = host?.kind === 'boundary' ? (byNode.get(host.attachedTo ?? '')?.row ?? 0) : (host?.row ?? 0)
    let r = host ? hostRow + 1 : 0
    while (used.has(`${n.lane}|${n.col}|${r}`)) r++
    used.add(`${n.lane}|${n.col}|${r}`)
    n.row = r
    b.nodes.push(n)
  }

  const groups: NonNullable<Graph['groups']> = (draft.groups ?? []).map((gr) => ({
    id: b.uid(gr.id),
    label: gr.name,
    members: gr.members.map(nodeOf).filter((x): x is string => !!x),
    refs: gr.sourceRefs,
  }))

  const msgs: Graph['msgs'] = []
  for (const m of draft.messages ?? []) {
    const end = (x: string) => ctx.external.get(x) ?? nodeOf(x)
    const from = end(m.from)
    const to = end(m.to)
    if (!from || !to) {
      ctx.warnings.add(`Message flow "${m.name}" merujuk elemen yang tidak ada (${!from ? m.from : m.to}).`)
      continue
    }
    const ext = (x: string) => [...ctx.external.values()].includes(x)
    if (ext(from) === ext(to)) {
      ctx.warnings.add(`Message flow "${m.name}" harus menghubungkan proses internal dengan pihak eksternal.`)
      continue
    }
    msgs.push({ id: b.uid(m.id), from, to, label: m.name, refs: m.sourceRefs })
  }

  // Lane yang tidak dipakai elemen mana pun (dan bukan induk) dibuang supaya diagram tidak kosong.
  const usedLanes = new Set(b.nodes.map((n) => n.lane))
  const keep = (l: Lane): boolean => usedLanes.has(l.id) || lanes.some((c) => c.parent === l.id && keep(c))
  const finalLanes = lanes.filter(keep)
  if (!finalLanes.length) finalLanes.push(lanes[0])
  const startChain = new Set<string>()
  for (let l: Lane | undefined = finalLanes.find((x) => x.id === startLane); l; l = finalLanes.find((x) => x.id === l!.parent)) startChain.add(l.id)
  finalLanes.sort((a, z) => Number(startChain.has(z.id)) - Number(startChain.has(a.id)))

  addExecWarnings(b.nodes, ctx.warnings)
  inheritReadonlyFields({ nodes: b.nodes, edges: b.edges }, [])
  return {
    graph: { lanes: finalLanes, pools, nodes: b.nodes, edges: b.edges, msgs, assocs: b.assocs, groups },
    warnings: [...ctx.warnings],
  }
}

function firstLeafOf(laneIdv: string, lanes: Lane[], parents: Set<string | undefined>): string {
  const kid = lanes.find((l) => l.parent === laneIdv)
  if (!kid) return laneIdv
  return parents.has(kid.id) ? firstLeafOf(kid.id, lanes, parents) : kid.id
}

/** Catatan untuk analis: notasi valid BPMN 2.0 tetapi perlu perhatian sebelum di-deploy ke Camunda 7 / AlurKerja. */
function addExecWarnings(nodes: PNode[], w: Set<string>) {
  const all: PNode[] = []
  const collect = (ns: PNode[]) => ns.forEach((n) => (all.push(n), n.children && collect(n.children.nodes)))
  collect(nodes)
  const has = (f: (n: PNode) => boolean) => all.filter(f).map((n) => `"${n.label || n.id}"`)
  const list = (xs: string[]) => xs.slice(0, 4).join(', ') + (xs.length > 4 ? ', …' : '')
  const cx = has((n) => n.kind === 'complex')
  if (cx.length) w.add(`Complex gateway ${list(cx)} tidak didukung engine Camunda 7. Ganti dengan kombinasi gateway lain sebelum deploy.`)
  const multi = has((n) => n.trigger === 'multiple' || n.trigger === 'parallelMultiple')
  if (multi.length) w.add(`Event multiple/parallel multiple ${list(multi)} tidak dieksekusi Camunda 7.`)
  const adhoc = has((n) => n.subType === 'adHoc')
  if (adhoc.length) w.add(`Ad-hoc sub-process ${list(adhoc)} tidak didukung Camunda 7.`)
  const loop = has((n) => n.marker === 'loop')
  if (loop.length) w.add(`Marker loop standar ${list(loop)} diabaikan Camunda 7; pertimbangkan multi-instance atau gateway loop.`)
  const impl = has((n) => n.kind === 'task' && ['service', 'send', 'script', 'businessRule'].includes(n.taskType ?? ''))
  if (impl.length) w.add(`Task otomatis ${list(impl)} diberi implementasi placeholder (external task / skrip / decisionRef). Lengkapi di Studio.`)
}

function collectFieldTypes(d: ProcessDraft): Map<string, DataItemIR['type']> {
  const m = new Map<string, DataItemIR['type']>()
  const add = (xs?: DataItemIR[]) => xs?.forEach((x) => m.set(varName(x.name), x.type))
  add(d.start.inputs)
  walk(d.flow, (e) => add(e.inputs))
  for (const es of d.eventSubProcesses ?? []) walk(es.flow, (e) => add(e.inputs))
  return m
}

const isUserTask = (n: PNode) => n.kind === 'task' && (n.taskType ?? 'user') === 'user'

/**
 * Pola form AlurKerja (template resmi & contract.bpmn): user task menampilkan ulang field dari langkah sebelumnya
 * sebagai read-only di atas field miliknya sendiri, supaya pelaksana melihat data yang ia proses.
 * Field yang diisi ulang di task ini (nama sama) tetap editable dan tidak diduplikasi.
 */
function inheritReadonlyFields(g: Pick<Graph, 'nodes' | 'edges'>, inherited: FormField[]) {
  const own = new Map(g.nodes.map((n) => [n.id, (n.form ?? []).filter((f) => !f.readonly)]))
  const pred = new Map<string, string[]>()
  const link = (from: string, to: string) => pred.set(to, [...(pred.get(to) ?? []), from])
  for (const e of g.edges) link(e.from, e.to)
  for (const n of g.nodes) if (n.kind === 'boundary' && n.attachedTo) link(n.attachedTo, n.id)
  const pos = new Map(g.nodes.map((n, i) => [n.id, [n.col, n.row ?? 0, i]]))
  const upstreamFields = (id: string): FormField[] => {
    const seen = new Set<string>()
    const q = [...(pred.get(id) ?? [])]
    while (q.length) {
      const x = q.shift()!
      if (seen.has(x) || x === id) continue
      seen.add(x)
      q.push(...(pred.get(x) ?? []))
    }
    const order = [...seen].sort((a, z) => {
      const [ac, ar, ai] = pos.get(a) ?? [0, 0, 0]
      const [zc, zr, zi] = pos.get(z) ?? [0, 0, 0]
      return ac - zc || ar - zr || ai - zi
    })
    return [...inherited, ...order.flatMap((x) => own.get(x) ?? [])]
  }
  for (const n of g.nodes) {
    const up = upstreamFields(n.id)
    if (isUserTask(n)) {
      const mine = own.get(n.id) ?? []
      const names = new Set(mine.map((f) => f.name))
      const ro: FormField[] = []
      for (const f of up) {
        if (names.has(f.name)) continue
        names.add(f.name)
        ro.push({ ...f, readonly: true })
      }
      if (ro.length || mine.length) n.form = [...ro, ...mine]
    }
    if (n.children) inheritReadonlyFields(n.children, up)
  }
}

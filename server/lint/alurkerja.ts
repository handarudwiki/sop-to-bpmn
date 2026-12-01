// Aturan "bpmnlint-plugin-alurkerja" (https://bpmn.id/rules) yang tidak tersedia di bpmnlint bawaan.
// Plugin aslinya tidak dipublikasikan, jadi aturan ditulis ulang dari deskripsi di bpmn.id dalam format rule bpmnlint.
// Semua aturan bekerja pada pohon bpmn-moddle dan memeriksa sekali per dokumen (saat traversal memasuki bpmn:Definitions).

/* eslint-disable @typescript-eslint/no-explicit-any */
type El = any
interface Reporter {
  report(id: string, message: string, path?: string[]): void
}

const is = (el: El, type: string): boolean => !!el && typeof el.$instanceOf === 'function' && el.$instanceOf(type)
const isAny = (el: El, types: string[]) => types.some((t) => is(el, t))
const name = (el: El) => (el?.name || '').trim() || el?.id
const hasDef = (el: El, type: string) => (el?.eventDefinitions ?? []).some((d: El) => is(d, type))
const isMessageEvent = (el: El) => hasDef(el, 'bpmn:MessageEventDefinition')
const isActivity = (el: El) => isAny(el, ['bpmn:Task', 'bpmn:SubProcess', 'bpmn:CallActivity'])
const isEventSub = (el: El) => is(el, 'bpmn:SubProcess') && el.triggeredByEvent === true
const isCompensationBoundary = (el: El) => is(el, 'bpmn:BoundaryEvent') && hasDef(el, 'bpmn:CompensateEventDefinition')
const linkName = (el: El) => {
  const d = (el?.eventDefinitions ?? []).find((x: El) => is(x, 'bpmn:LinkEventDefinition'))
  return d ? ((d.name || '').trim() || name(el)) : undefined
}

// ── Indeks dokumen ──────────────────────────────────────────────────────────

interface Index {
  defs: El
  processes: El[]
  /** Semua kontainer flow element: process dan sub-process (termasuk transaction, ad-hoc, event sub-process). */
  containers: El[]
  parent: Map<El, El>
  out: Map<El, El[]>
  inc: Map<El, El[]>
  msgOut: Map<El, El[]>
  msgIn: Map<El, El[]>
  messageFlows: El[]
  sequenceFlows: El[]
  boundaries: Map<El, El[]>
  participantOf: Map<El, El>
  /** Lane daun tempat flow node level-atas berada. */
  lane: Map<El, El>
  leafLanes: Map<El, El[]>
  shape: Map<El, El>
}

const cache = new WeakMap<El, Index>()

function buildIndex(defs: El): Index {
  const hit = cache.get(defs)
  if (hit) return hit
  const ix: Index = {
    defs,
    processes: [],
    containers: [],
    parent: new Map(),
    out: new Map(),
    inc: new Map(),
    msgOut: new Map(),
    msgIn: new Map(),
    messageFlows: [],
    sequenceFlows: [],
    boundaries: new Map(),
    participantOf: new Map(),
    lane: new Map(),
    leafLanes: new Map(),
    shape: new Map(),
  }
  const push = (m: Map<El, El[]>, k: El, v: El) => k && m.set(k, [...(m.get(k) ?? []), v])
  const visit = (container: El) => {
    ix.containers.push(container)
    for (const fe of container.flowElements ?? []) {
      ix.parent.set(fe, container)
      if (is(fe, 'bpmn:SequenceFlow')) {
        ix.sequenceFlows.push(fe)
        push(ix.out, fe.sourceRef, fe)
        push(ix.inc, fe.targetRef, fe)
      }
      if (is(fe, 'bpmn:BoundaryEvent') && fe.attachedToRef) push(ix.boundaries, fe.attachedToRef, fe)
      if (is(fe, 'bpmn:SubProcess')) visit(fe)
    }
  }
  for (const re of defs.rootElements ?? []) {
    if (is(re, 'bpmn:Process')) {
      ix.processes.push(re)
      visit(re)
      const leaves: El[] = []
      const walkLanes = (lanes: El[]) => {
        for (const l of lanes ?? []) {
          const kids = l.childLaneSet?.lanes ?? []
          if (kids.length) {
            for (const n of l.flowNodeRef ?? []) if (!ix.lane.has(n)) ix.lane.set(n, l)
            walkLanes(kids)
          } else {
            leaves.push(l)
            for (const n of l.flowNodeRef ?? []) ix.lane.set(n, l)
          }
        }
      }
      for (const ls of re.laneSets ?? []) walkLanes(ls.lanes)
      ix.leafLanes.set(re, leaves)
    }
  }
  for (const re of defs.rootElements ?? []) {
    if (!is(re, 'bpmn:Collaboration')) continue
    for (const p of re.participants ?? []) if (p.processRef) ix.participantOf.set(p.processRef, p)
    for (const mf of re.messageFlows ?? []) {
      ix.messageFlows.push(mf)
      push(ix.msgOut, mf.sourceRef, mf)
      push(ix.msgIn, mf.targetRef, mf)
    }
  }
  for (const d of defs.diagrams ?? []) for (const pe of d.plane?.planeElement ?? []) if (pe.bpmnElement) ix.shape.set(pe.bpmnElement, pe)
  cache.set(defs, ix)
  return ix
}

/** Process paling luar yang memuat elemen. */
function processOf(ix: Index, el: El): El | undefined {
  let cur = el
  while (cur && !is(cur, 'bpmn:Process')) cur = ix.parent.get(cur)
  return cur
}

/** Pool (participant) tempat elemen berada; participant mengembalikan dirinya sendiri. */
function poolOf(ix: Index, el: El): El | undefined {
  if (is(el, 'bpmn:Participant')) return el
  const p = processOf(ix, el)
  return p ? (ix.participantOf.get(p) ?? p) : undefined
}

/** Lane daun elemen; elemen di dalam sub-process memakai lane sub-process level-atasnya. */
function laneOf(ix: Index, el: El): El | undefined {
  let cur = el
  while (cur && !ix.lane.has(cur)) {
    const p = ix.parent.get(cur)
    if (!p || is(p, 'bpmn:Process')) break
    cur = p
  }
  return ix.lane.get(cur)
}

const targets = (ix: Index, el: El) => (ix.out.get(el) ?? []).map((f: El) => f.targetRef).filter(Boolean)

/** Successor untuk analisis graf: sequence flow, host → boundary event, link throw → link catch (nama sama, scope sama). */
function successors(ix: Index, el: El): El[] {
  const next = [...targets(ix, el), ...(ix.boundaries.get(el) ?? [])]
  if (is(el, 'bpmn:IntermediateThrowEvent')) {
    const ln = linkName(el)
    if (ln) {
      const scope = ix.parent.get(el)
      for (const x of scope?.flowElements ?? []) if (is(x, 'bpmn:IntermediateCatchEvent') && linkName(x) === ln) next.push(x)
    }
  }
  return next
}

// ── Pembuat rule ────────────────────────────────────────────────────────────

type Check = (ix: Index, report: (el: El, message: string) => void) => void

/** Rule yang memeriksa seluruh dokumen sekali, saat traversal memasuki bpmn:Definitions. */
const docRule = (check: Check) => () => ({
  check(node: El, reporter: Reporter) {
    if (!is(node, 'bpmn:Definitions')) return
    check(buildIndex(node), (el, message) => reporter.report(el.id, message))
  },
})

const flowNodes = (ix: Index) => [...ix.parent.keys()].filter((x) => is(x, 'bpmn:FlowNode'))

// ── Aturan ──────────────────────────────────────────────────────────────────

const boundaryEventHasOutgoing = docRule((ix, report) => {
  for (const el of flowNodes(ix))
    if (is(el, 'bpmn:BoundaryEvent') && !isCompensationBoundary(el) && !(ix.out.get(el) ?? []).length)
      report(el, 'Boundary event has no outgoing sequence flow — it must have at least one outgoing path (e.g. error or timeout handler)')
})

const boundaryEventValidAttachment = docRule((ix, report) => {
  for (const el of flowNodes(ix))
    if (is(el, 'bpmn:BoundaryEvent') && !el.attachedToRef) report(el, 'Boundary event is not attached to any element — attachedToRef is missing')
})

const endEventNoOutgoing = docRule((ix, report) => {
  for (const el of flowNodes(ix))
    if (is(el, 'bpmn:EndEvent') && (ix.out.get(el) ?? []).length)
      report(el, 'End event has outgoing sequence flow — end events must not have outgoing sequence flow; they are the absolute termination point of a process')
})

const startEventNoIncoming = docRule((ix, report) => {
  for (const el of flowNodes(ix))
    if (is(el, 'bpmn:StartEvent') && (ix.inc.get(el) ?? []).length)
      report(el, 'Start event has incoming sequence flow — start events must not receive sequence flow; they are the absolute entry point of a process')
})

const intermediateEventHasOutgoing = docRule((ix, report) => {
  for (const el of flowNodes(ix)) {
    if (!isAny(el, ['bpmn:IntermediateCatchEvent', 'bpmn:IntermediateThrowEvent'])) continue
    if ((ix.out.get(el) ?? []).length) continue
    // Link throw melanjutkan alur lewat link catch berpasangan; bpmn.id mencatat temuan ini sebagai false positive di Studio.
    if (is(el, 'bpmn:IntermediateThrowEvent') && linkName(el) && successors(ix, el).length) continue
    report(el, 'Intermediate event has no outgoing sequence flow — the process flow dead-ends at this event')
  }
})

/** Aktivitas yang dikecualikan dari task-has-incoming/outgoing. */
const activityExempt = (ix: Index, el: El) => el.isForCompensation === true || isEventSub(el) || is(ix.parent.get(el), 'bpmn:AdHocSubProcess')

const taskHasIncoming = docRule((ix, report) => {
  for (const el of flowNodes(ix))
    if (isActivity(el) && !activityExempt(ix, el) && !(ix.inc.get(el) ?? []).length) report(el, 'Task has no incoming sequence flow — it will never be triggered')
})

const taskHasOutgoing = docRule((ix, report) => {
  for (const el of flowNodes(ix))
    if (isActivity(el) && !activityExempt(ix, el) && !(ix.out.get(el) ?? []).length) report(el, 'Task has no outgoing sequence flow — process flow dead-ends here')
})

const noGenericTask = docRule((ix, report) => {
  for (const el of flowNodes(ix))
    if (el.$type === 'bpmn:Task')
      report(el, 'Task uses generic type — change to a specific type: User Task, Service Task, Script Task, Manual Task, Send Task, Receive Task, or Business Rule Task')
})

const messageStartHasIncoming = docRule((ix, report) => {
  for (const el of flowNodes(ix)) {
    if (!is(el, 'bpmn:StartEvent') || !isMessageEvent(el) || (ix.msgIn.get(el) ?? []).length) continue
    // Start event di dalam event sub-process (sub-process dilipat) dianggap menerima pesan bila message flow masuk ke event sub-process-nya.
    const host = ix.parent.get(el)
    if (isEventSub(host) && (ix.msgIn.get(host) ?? []).length) continue
    report(el, 'Message start event has no incoming message flow — it should receive a message from another pool via message flow')
  }
})

const messageCatchHasIncoming = docRule((ix, report) => {
  for (const el of flowNodes(ix))
    if (is(el, 'bpmn:IntermediateCatchEvent') && isMessageEvent(el) && !(ix.msgIn.get(el) ?? []).length)
      report(el, 'Message intermediate catch event has no incoming message flow — it should receive a message from another pool via message flow')
})

const messageThrowHasOutgoing = docRule((ix, report) => {
  for (const el of flowNodes(ix))
    if (is(el, 'bpmn:IntermediateThrowEvent') && isMessageEvent(el) && !(ix.msgOut.get(el) ?? []).length)
      report(el, 'Message intermediate throw event has no outgoing message flow — it should send a message to another pool via message flow')
})

const messageEndHasOutgoing = docRule((ix, report) => {
  for (const el of flowNodes(ix))
    if (is(el, 'bpmn:EndEvent') && isMessageEvent(el) && !(ix.msgOut.get(el) ?? []).length)
      report(el, 'Message end event has no outgoing message flow — it should send a message to another pool via message flow')
})

const noDirectCatchToThrow = docRule((ix, report) => {
  for (const el of flowNodes(ix)) {
    if (!is(el, 'bpmn:IntermediateCatchEvent') || !isMessageEvent(el)) continue
    if (targets(ix, el).some((t: El) => isAny(t, ['bpmn:IntermediateThrowEvent', 'bpmn:EndEvent']) && isMessageEvent(t)))
      report(el, 'Message catch event is directly connected to a message send event — there should be at least one task/subprocess between receiving and sending a message')
  }
})

const noCrossPoolSequenceFlow = docRule((ix, report) => {
  for (const f of ix.sequenceFlows)
    if (f.sourceRef && f.targetRef && poolOf(ix, f.sourceRef) !== poolOf(ix, f.targetRef))
      report(f, 'Sequence flow crosses pool boundary — use message flow for communication between pools')
})

const noSamePoolMessageFlow = docRule((ix, report) => {
  for (const f of ix.messageFlows) {
    const a = poolOf(ix, f.sourceRef)
    if (a && a === poolOf(ix, f.targetRef)) report(f, 'Message flow connects elements within the same pool — use sequence flow for communication within a pool')
  }
})

const gatewayBalance = (type: string, label: string, severityText: string) =>
  docRule((ix, report) => {
    for (const c of ix.containers) {
      const gws = (c.flowElements ?? []).filter((x: El) => is(x, type))
      const splits = gws.filter((g: El) => (ix.out.get(g) ?? []).length > 1).length
      const joins = gws.filter((g: El) => (ix.inc.get(g) ?? []).length > 1).length
      if (splits > joins) report(c, `Found ${splits} ${label} gateway split(s) but only ${joins} join(s) — ${severityText}`)
      else if (joins > splits) report(c, `Found ${joins} ${label} gateway join(s) but only ${splits} split(s) — there are joins without matching splits`)
    }
  })

const parallelGatewayBalanced = gatewayBalance('bpmn:ParallelGateway', 'parallel', 'parallel paths will never be synchronized')
const inclusiveGatewayBalanced = gatewayBalance('bpmn:InclusiveGateway', 'inclusive', 'OR paths may not be properly synchronized')

const PLACEHOLDER = /^[$#]\{\s*true\s*\}$/i

const xorGatewaySingleBranch = docRule((ix, report) => {
  for (const gw of flowNodes(ix)) {
    if (!is(gw, 'bpmn:ExclusiveGateway') && !is(gw, 'bpmn:InclusiveGateway')) continue
    if ((ix.out.get(gw) ?? []).length === 1 && (ix.inc.get(gw) ?? []).length <= 1)
      report(gw, 'Gateway keputusan hanya punya satu cabang keluar (one outgoing flow): cabang lain dari SOP hilang, jadi keputusan ini tidak pernah bercabang')
  }
})

const xorGatewayHasCondition = docRule((ix, report) => {
  for (const gw of flowNodes(ix)) {
    if (!is(gw, 'bpmn:ExclusiveGateway')) continue
    const outs = ix.out.get(gw) ?? []
    if (outs.length < 2) continue
    for (const f of outs) {
      if (f === gw.default) continue
      const body = String(f.conditionExpression?.body ?? '').trim()
      if (!body) report(f, 'Sequence flow from XOR gateway is missing condition expression — every non-default branch must have a condition')
      else if (PLACEHOLDER.test(body)) report(f, `Sequence flow uses placeholder condition "${body}" — replace with a meaningful condition (e.g. \${status == "approved"})`)
    }
  }
})

const poolHasLane = docRule((ix, report) => {
  for (const [proc, part] of ix.participantOf)
    if (!(ix.leafLanes.get(proc) ?? []).length)
      report(part, `Pool "${name(part)}" has no lanes — every pool must contain at least one lane so each activity can be assigned to a named actor`)
})

const laneHasActivity = docRule((ix, report) => {
  for (const proc of ix.processes) {
    const leaves = ix.leafLanes.get(proc) ?? []
    if (!leaves.length) {
      if (!(proc.flowElements ?? []).some(isActivity))
        report(proc, 'Process has no activities (Task, SubProcess, or CallActivity) — the process only contains events and/or gateways')
      continue
    }
    for (const l of leaves)
      if (!(l.flowNodeRef ?? []).some(isActivity))
        report(l, `Lane "${name(l)}" has no activities (Task, SubProcess, or CallActivity) — every lane must carry at least one piece of real work`)
  }
})

const startEventSameLaneSuccessor = docRule((ix, report) => {
  for (const proc of ix.processes) {
    if (!(ix.leafLanes.get(proc) ?? []).length) continue
    for (const st of proc.flowElements ?? []) {
      if (!is(st, 'bpmn:StartEvent')) continue
      const sl = laneOf(ix, st)
      for (const t of targets(ix, st)) {
        if (!isActivity(t)) continue
        const tl = laneOf(ix, t)
        if (sl && tl && sl !== tl)
          report(st, `Start event is in lane "${name(sl)}" but its first task is in lane "${name(tl)}" — the first task after a start event should be in the same lane`)
      }
    }
  }
})

const startEventTopmostLane = docRule((ix, report) => {
  for (const proc of ix.processes) {
    const leaves = ix.leafLanes.get(proc) ?? []
    if (leaves.length < 2) continue
    const y = (l: El) => ix.shape.get(l)?.bounds?.y
    const top = leaves.every((l) => typeof y(l) === 'number') ? [...leaves].sort((a, b) => y(a) - y(b))[0] : leaves[0]
    for (const st of proc.flowElements ?? []) {
      if (!is(st, 'bpmn:StartEvent')) continue
      const sl = laneOf(ix, st)
      if (sl && sl !== top) report(st, `Start event is in lane "${name(sl)}" which is not the topmost lane (currently "${name(top)}" is the topmost)`)
    }
  }
})

const subprocessHasStartEnd = docRule((ix, report) => {
  for (const sp of ix.containers) {
    if (!is(sp, 'bpmn:SubProcess') || isEventSub(sp) || is(sp, 'bpmn:AdHocSubProcess')) continue
    if (ix.shape.get(sp)?.isExpanded !== true) continue
    const els = sp.flowElements ?? []
    if (!els.some((x: El) => is(x, 'bpmn:StartEvent'))) report(sp, 'Expanded sub-process is missing internal start event')
    if (!els.some((x: El) => is(x, 'bpmn:EndEvent'))) report(sp, 'Expanded sub-process is missing internal end event')
  }
})

/** Node yang ikut analisis keterjangkauan: flow node selain event sub-process dan elemen kompensasi. */
const reachNode = (el: El) => is(el, 'bpmn:FlowNode') && !isEventSub(el) && el.isForCompensation !== true && !isCompensationBoundary(el)

const startEventReachable = docRule((ix, report) => {
  for (const c of ix.containers) {
    if (is(c, 'bpmn:AdHocSubProcess')) continue
    const nodes: El[] = (c.flowElements ?? []).filter(reachNode)
    const starts = nodes.filter((x) => is(x, 'bpmn:StartEvent'))
    const ends = nodes.filter((x) => is(x, 'bpmn:EndEvent'))
    if (!starts.length) continue
    const inScope = new Set(nodes)
    const succ = new Map<El, El[]>(nodes.map((n) => [n, successors(ix, n).filter((x) => inScope.has(x))]))
    const pred = new Map<El, El[]>(nodes.map((n) => [n, []]))
    for (const [n, ss] of succ) for (const s of ss) pred.get(s)!.push(n)
    const bfs = (seed: El[], next: Map<El, El[]>) => {
      const seen = new Set<El>(seed)
      const q = [...seed]
      while (q.length)
        for (const x of next.get(q.shift()) ?? []) {
          if (seen.has(x)) continue
          seen.add(x)
          q.push(x)
        }
      return seen
    }
    const reached = bfs(starts, succ)
    const toEnd = ends.length ? bfs(ends, pred) : undefined
    for (const n of nodes) {
      if (is(n, 'bpmn:StartEvent')) {
        if (toEnd && !toEnd.has(n)) report(n, 'Start event has no path leading to any end event')
      } else if (is(n, 'bpmn:EndEvent')) {
        if (!reached.has(n)) report(n, 'End event is not reachable from any start event')
      } else if (!reached.has(n)) report(n, 'Element is not reachable from any start event (isolated)')
      else if (toEnd && !toEnd.has(n)) report(n, 'Element is on a path that never reaches an end event (dead-end)')
    }
    // Komponen terhubung (tak berarah) yang memuat start event: lebih dari satu berarti beberapa alur terpisah dalam satu pool.
    const undirected = new Map<El, El[]>(nodes.map((n) => [n, [...succ.get(n)!, ...pred.get(n)!]]))
    let components = 0
    const seen = new Set<El>()
    for (const s of starts) {
      if (seen.has(s)) continue
      components++
      for (const x of bfs([s], undirected)) seen.add(x)
    }
    if (components > 1) report(c, `Process contains ${components} disconnected flow paths — each independent flow should be in a separate pool`)
  }
})

/** Titik tunggu yang memutus loop otomatis. */
function isWaitState(el: El): boolean {
  if (isAny(el, ['bpmn:UserTask', 'bpmn:ReceiveTask', 'bpmn:CallActivity', 'bpmn:EventBasedGateway'])) return true
  if (isAny(el, ['bpmn:IntermediateCatchEvent', 'bpmn:BoundaryEvent']))
    return ['bpmn:TimerEventDefinition', 'bpmn:MessageEventDefinition', 'bpmn:SignalEventDefinition', 'bpmn:ConditionalEventDefinition'].some((t) => hasDef(el, t))
  if (is(el, 'bpmn:ServiceTask')) return el.type === 'external' || el.$attrs?.['camunda:type'] === 'external'
  if (is(el, 'bpmn:SubProcess')) return (el.flowElements ?? []).some(isWaitState)
  return false
}

const loopWithoutWaitState = docRule((ix, report) => {
  for (const c of ix.containers) {
    const nodes: El[] = (c.flowElements ?? []).filter((x: El) => is(x, 'bpmn:FlowNode'))
    const inScope = new Set(nodes)
    const succ = (n: El) => successors(ix, n).filter((x) => inScope.has(x))
    // Tarjan SCC
    let index = 0
    const idx = new Map<El, number>()
    const low = new Map<El, number>()
    const stack: El[] = []
    const onStack = new Set<El>()
    const sccs: El[][] = []
    const strong = (v: El) => {
      idx.set(v, index)
      low.set(v, index++)
      stack.push(v)
      onStack.add(v)
      for (const w of succ(v)) {
        if (!idx.has(w)) {
          strong(w)
          low.set(v, Math.min(low.get(v)!, low.get(w)!))
        } else if (onStack.has(w)) low.set(v, Math.min(low.get(v)!, idx.get(w)!))
      }
      if (low.get(v) === idx.get(v)) {
        const comp: El[] = []
        let w: El
        do {
          w = stack.pop()
          onStack.delete(w)
          comp.push(w)
        } while (w !== v)
        sccs.push(comp)
      }
    }
    for (const n of nodes) if (!idx.has(n)) strong(n)
    for (const comp of sccs) {
      const isLoop = comp.length > 1 || succ(comp[0]).includes(comp[0])
      if (!isLoop) continue
      if (comp.some(isWaitState)) continue
      if (comp.some((x) => x.$type === 'bpmn:Task')) continue // sudah dilaporkan no-generic-task
      const ordered = nodes.filter((n) => comp.includes(n))
      const names = ordered.slice(0, 3).map((x) => `"${name(x)}"`).join(', ')
      const more = ordered.length > 3 ? ` and ${ordered.length - 3} more` : ''
      const msg = `Potential infinite loop through ${names}${more}: the loop never waits for a user, message or timer, so it runs forever if its exit condition is never met — add a retry limit or a wait state such as a timer`
      for (const x of ordered) report(x, msg)
    }
  }
})

/** Cache rule untuk StaticResolver bpmnlint: kunci `rule:bpmnlint-plugin-alurkerja/<id>`. */
export const ALURKERJA_RULES: Record<string, () => { check: (node: El, reporter: Reporter) => void }> = {
  'boundary-event-has-outgoing': boundaryEventHasOutgoing,
  'boundary-event-valid-attachment': boundaryEventValidAttachment,
  'end-event-no-outgoing': endEventNoOutgoing,
  'inclusive-gateway-balanced': inclusiveGatewayBalanced,
  'intermediate-event-has-outgoing': intermediateEventHasOutgoing,
  'lane-has-activity': laneHasActivity,
  'loop-without-wait-state': loopWithoutWaitState,
  'message-catch-has-incoming-message-flow': messageCatchHasIncoming,
  'message-end-has-outgoing-message-flow': messageEndHasOutgoing,
  'message-start-has-incoming-message-flow': messageStartHasIncoming,
  'message-throw-has-outgoing-message-flow': messageThrowHasOutgoing,
  'no-cross-pool-sequence-flow': noCrossPoolSequenceFlow,
  'no-direct-catch-to-throw': noDirectCatchToThrow,
  'no-generic-task': noGenericTask,
  'no-same-pool-message-flow': noSamePoolMessageFlow,
  'parallel-gateway-balanced': parallelGatewayBalanced,
  'pool-has-lane': poolHasLane,
  'start-event-no-incoming': startEventNoIncoming,
  'start-event-reachable': startEventReachable,
  'start-event-same-lane-successor': startEventSameLaneSuccessor,
  'start-event-topmost-lane': startEventTopmostLane,
  'subprocess-has-start-end': subprocessHasStartEnd,
  'task-has-incoming': taskHasIncoming,
  'task-has-outgoing': taskHasOutgoing,
  'xor-gateway-has-condition': xorGatewayHasCondition,
  'xor-gateway-single-branch': xorGatewaySingleBranch,
}

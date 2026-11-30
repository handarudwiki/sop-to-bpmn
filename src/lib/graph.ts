import { isActivity, isEvent, isGateway, type Graph, type Patch, type Scenario } from '../../shared/types'

export type Answers = Record<string, string> // questionId -> optionId

export function applyPatch(g: Graph, p: Patch): Graph {
  const removeN = new Set(p.removeNodes ?? [])
  const removeE = new Set(p.removeEdges ?? [])
  let nodes = g.nodes.filter((n) => !removeN.has(n.id)).concat(p.addNodes ?? [])
  if (p.setRequired) {
    nodes = nodes.map((n) => {
      const sets = p.setRequired!.filter((s) => s.node === n.id)
      if (!sets.length || !n.form) return n
      return {
        ...n,
        form: n.form.map((f) => {
          const s = sets.find((x) => x.field === f.name)
          return s ? { ...f, required: s.required } : f
        }),
      }
    })
  }
  return {
    pools: g.pools,
    lanes: g.lanes.concat(p.addLanes ?? []),
    nodes,
    edges: g.edges.filter((e) => !removeE.has(e.id)).concat(p.addEdges ?? []),
    msgs: g.msgs.concat(p.addMsgs ?? []),
  }
}

export function buildGraph(s: Scenario, answers: Answers): Graph {
  return s.questions.reduce((g, q) => {
    const opt = q.options.find((o) => o.id === answers[q.id])
    return opt?.patch ? applyPatch(g, opt.patch) : g
  }, s.graph)
}

export function graphStats(g: Graph) {
  const flow = g.nodes.filter((n) => n.kind !== 'placeholder')
  // Elemen buatan compiler (join gateway tanpa label) tidak dihitung sebagai "tidak tertelusur".
  const traceable = flow.filter((n) => !(isGateway(n.kind) && !n.label))
  const traced = traceable.filter((n) => n.refs.length > 0 || n.by).length
  return {
    tasks: g.nodes.filter((n) => isActivity(n.kind)).length,
    gateways: g.nodes.filter((n) => isGateway(n.kind) && n.label).length,
    events: g.nodes.filter((n) => isEvent(n.kind)).length,
    actors: g.lanes.filter((l) => !g.lanes.some((c) => c.parent === l.id)).length + g.pools.length,
    open: g.nodes.filter((n) => n.kind === 'placeholder').length,
    tracedPct: traceable.length ? Math.round((traced / traceable.length) * 100) : 100,
    fields: g.nodes.reduce((sum, n) => sum + (n.form?.length ?? 0), 0),
  }
}

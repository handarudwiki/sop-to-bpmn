import type { Graph } from '../../../shared/types'

export interface LogicIssue {
  level: 'error' | 'warning'
  text: string
  node?: string
}

const FLOW = new Set(['start', 'end', 'task', 'subProcess', 'callActivity', 'xor', 'or', 'and', 'eventBased', 'catch', 'throw', 'boundary'])

export function checkLogic(g: Graph): LogicIssue[] {
  const out: LogicIssue[] = []
  const succ = new Map<string, string[]>()
  const pred = new Map<string, string[]>()
  const link = (a: string, b: string) => {
    succ.set(a, [...(succ.get(a) ?? []), b])
    pred.set(b, [...(pred.get(b) ?? []), a])
  }
  for (const e of g.edges) link(e.from, e.to)
  for (const n of g.nodes) if (n.kind === 'boundary' && n.attachedTo) link(n.attachedTo, n.id)
  const bfs = (from: string[], next: Map<string, string[]>, block = new Set<string>()) => {
    const seen = new Set(from)
    const queue = [...from]
    while (queue.length) for (const y of next.get(queue.shift()!) ?? []) if (!seen.has(y) && !block.has(y)) seen.add(y), queue.push(y)
    return seen
  }
  const starts = g.nodes.filter((n) => n.kind === 'start').map((n) => n.id)
  const fwd = bfs(starts, succ)
  const bwd = bfs(g.nodes.filter((n) => n.kind === 'end' || n.kind === 'placeholder').map((n) => n.id), pred)
  for (const n of g.nodes) {
    if (!FLOW.has(n.kind)) continue
    if (n.kind !== 'start' && !fwd.has(n.id)) out.push({ level: 'error', text: `"${n.label}" tidak terjangkau dari awal proses.`, node: n.id })
    else if (!bwd.has(n.id)) out.push({ level: 'error', text: `Dari "${n.label}" tidak ada jalan ke akhir proses.`, node: n.id })
  }

  const defs = new Map<string, { node: string; options: string[] }[]>()
  for (const n of g.nodes)
    for (const f of n.form ?? []) if (!f.readonly) defs.set(f.name, [...(defs.get(f.name) ?? []), { node: n.id, options: (f.options ?? []).map(String) }])

  for (const gw of g.nodes.filter((n) => n.kind === 'xor' || n.kind === 'or')) {
    const outs = g.edges.filter((e) => e.from === gw.id)
    const hasDefault = outs.some((e) => !e.cond || e.isDefault)
    const fields = [...new Set(outs.flatMap((e) => (e.cond ? [e.cond.field] : [])))]
    for (const field of fields) {
      const d = defs.get(field)
      if (!d) continue
      const options = [...new Set(d.flatMap((x) => x.options))]
      const eqs = outs.filter((e) => e.cond?.field === field && e.cond.op === '==')
      const values = eqs.map((e) => String(e.cond!.value))
      for (const e of eqs)
        if (options.length && !options.includes(String(e.cond!.value)))
          out.push({ level: 'error', text: `Cabang "${e.label ?? e.id}" memakai nilai "${e.cond!.value}" yang tidak ada di pilihan field "${field}" (${options.join(', ')}).`, node: gw.id })
      if (gw.kind === 'xor' && new Set(values).size < values.length)
        out.push({ level: 'error', text: `Gateway "${gw.label}" punya dua cabang dengan kondisi ${field} yang sama, jadi tidak eksklusif.`, node: gw.id })
      const missing = options.filter((o) => !values.includes(o))
      if (gw.kind === 'xor' && !hasDefault && missing.length)
        out.push({ level: 'error', text: `Gateway "${gw.label}" tidak punya cabang untuk ${field} = ${missing.map((m) => `"${m}"`).join(', ')} dan tidak punya cabang default.`, node: gw.id })
      const writers = new Set(d.map((x) => x.node))
      if (bfs(starts.filter((s) => !writers.has(s)), succ, writers).has(gw.id))
        out.push({ level: 'error', text: `Field "${field}" belum tentu terisi saat "${gw.label}" diputuskan: ada jalur dari awal yang tidak melewati form pengisinya.`, node: gw.id })
    }
  }

  for (const n of g.nodes.filter((x) => x.kind === 'catch' && (x.trigger ?? 'message') === 'message')) {
    const guarded = (pred.get(n.id) ?? []).some((p) => g.nodes.find((x) => x.id === p)?.kind === 'eventBased')
    if (!guarded) out.push({ level: 'warning', text: `"${n.label}" menunggu pesan tanpa batas waktu. Tentukan apa yang terjadi bila pesan tidak pernah datang.`, node: n.id })
  }
  return out
}

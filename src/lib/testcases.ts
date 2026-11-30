import { formFields } from '../../shared/bpmn'
import type { Graph, Lane, PNode } from '../../shared/types'

export interface TestStep {
  node: PNode
  lane?: Lane
  data: { field: string; value: string | number | boolean }[]
}

export type PathKind = 'normal' | 'revisi' | 'ditolak' | 'menunggu'

export interface TestPath {
  id: string
  kind: PathKind
  steps: TestStep[]
  edges: string[]
  complete: boolean
}

const MAX_PATHS = 40

export function testPaths(g: Graph): TestPath[] {
  const out: TestPath[] = []
  const options = new Map(g.nodes.flatMap((n) => formFields(n).map((f) => [f.name, f.options ?? []] as const)))
  const visits = new Map<string, number>()

  const walk = (id: string, steps: TestStep[], taken: string[]) => {
    if (out.length >= MAX_PATHS) return
    const node = g.nodes.find((n) => n.id === id)
    if (!node) return
    const seen = visits.get(id) ?? 0
    if (seen >= 2) return // loop paling banyak sekali
    visits.set(id, seen + 1)

    const here = node.kind === 'xor' ? steps : [...steps, { node, lane: g.lanes.find((l) => l.id === node.lane), data: [] }]
    const outs = g.edges.filter((e) => e.from === id)
    if (node.kind === 'end' || node.kind === 'placeholder' || !outs.length) {
      const revisi = here.some((s, i) => here.findIndex((x) => x.node.id === s.node.id) !== i)
      const kind: PathKind = node.kind === 'placeholder' ? 'menunggu' : revisi ? 'revisi' : /tolak|kembali|batal|gugur/i.test(node.label) ? 'ditolak' : 'normal'
      out.push({ id: `J${out.length + 1}`, kind, steps: here, edges: taken, complete: node.kind === 'end' })
    } else
      for (const e of outs) {
        let next = here
        if (e.cond && here.length) {
          const value = e.cond.op === '==' ? e.cond.value : (options.get(e.cond.field) ?? []).find((o) => o !== e.cond!.value) ?? `≠ ${e.cond.value}`
          const last = here[here.length - 1]
          next = [...here.slice(0, -1), { ...last, data: [...last.data, { field: e.cond.field, value }] }]
        }
        walk(e.to, next, [...taken, e.id])
      }
    visits.set(id, seen)
  }

  for (const s of g.nodes.filter((n) => n.kind === 'start')) walk(s.id, [], [])
  const order: PathKind[] = ['normal', 'revisi', 'ditolak', 'menunggu']
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).map((p, i) => ({ ...p, id: `J${i + 1}` }))
}

export function branchCoverage(g: Graph, paths: TestPath[]): number {
  const branches = g.edges.filter((e) => e.cond).map((e) => e.id)
  if (!branches.length) return 100
  const taken = new Set(paths.filter((p) => p.complete).flatMap((p) => p.edges))
  return Math.round((branches.filter((b) => taken.has(b)).length / branches.length) * 100)
}

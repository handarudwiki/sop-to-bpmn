import { applyPatch } from '../graph'
import type { Graph, Scenario } from '../../../shared/types'
import { checkPdp, type PdpTags } from './pdp'
import { checkSod } from './sod'
import type { Decision, Decisions, Finding } from './types'

export type { Decision, Decisions, Finding } from './types'

export function runControls(s: Scenario, g: Graph, tags?: PdpTags): Finding[] {
  return [...checkSod(s, g), ...checkPdp(s, g, tags)]
}

export function withDecisions(s: Scenario, g: Graph, decisions: Decisions, tags?: PdpTags) {
  const first = runControls(s, g, tags)
  let graph = g
  for (const f of first) {
    const opt = decisions[f.id] && f.options.find((o) => o.id === decisions[f.id].option)
    if (opt?.patch) graph = applyPatch(graph, opt.patch)
  }
  const decided: { finding: Finding; decision: Decision }[] = first
    .filter((f) => decisions[f.id])
    .map((f) => ({ finding: f, decision: decisions[f.id] }))
  const open = runControls(s, graph, tags).filter((f) => !decisions[f.id])
  return { graph, open, decided }
}

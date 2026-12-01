import type { OrgBinding } from '../../../shared/bpmn'
import { applyPatch } from '../graph'
import { applyJabatan, checkJabatan } from './jabatan'
import type { Graph, Scenario } from '../../../shared/types'
import { checkPdp, type PdpTags } from './pdp'
import { checkSod } from './sod'
import type { Decision, Decisions, Finding } from './types'

export type { Decision, Decisions, Finding } from './types'

export function runControls(s: Scenario, g: Graph, tags?: PdpTags, org?: OrgBinding): Finding[] {
  return [...checkJabatan(g, org), ...checkSod(s, g), ...checkPdp(s, g, tags)]
}

export function withDecisions(s: Scenario, g: Graph, decisions: Decisions, tags?: PdpTags, org?: OrgBinding) {
  const first = runControls(s, g, tags, org)
  let graph = g
  for (const f of first) {
    const opt = decisions[f.id] && f.options.find((o) => o.id === decisions[f.id].option)
    if (opt?.patch) graph = applyPatch(graph, opt.patch)
    if (opt && f.checker === 'jabatan') graph = applyJabatan(graph, f, opt.id)
  }
  const decided: { finding: Finding; decision: Decision }[] = first
    .filter((f) => decisions[f.id])
    .map((f) => ({ finding: f, decision: decisions[f.id] }))
  const open = runControls(s, graph, tags, org).filter((f) => !decisions[f.id])
  return { graph, open, decided }
}

import { applyPatch } from '../graph'
import type { Graph, Scenario } from '../types'
import { checkSod } from './sod'
import type { Decision, Decisions, Finding } from './types'

export type { Decision, Decisions, Finding } from './types'

/** Semua pemeriksa kendali atas IR. Logika alur dan data pribadi menyusul (T2, T3). */
export function runControls(s: Scenario, g: Graph): Finding[] {
  return checkSod(s, g)
}

/**
 * Terapkan keputusan manusia: opsi berpatch mengubah graf, opsi lain menutup temuan dengan alasan.
 * `open` = temuan yang masih menunggu keputusan pada graf akhir.
 */
export function withDecisions(s: Scenario, g: Graph, decisions: Decisions) {
  const first = runControls(s, g)
  let graph = g
  for (const f of first) {
    const opt = decisions[f.id] && f.options.find((o) => o.id === decisions[f.id].option)
    if (opt) graph = applyPatch(graph, opt.patch)
  }
  const decided: { finding: Finding; decision: Decision }[] = first
    .filter((f) => decisions[f.id])
    .map((f) => ({ finding: f, decision: decisions[f.id] }))
  const open = runControls(s, graph).filter((f) => !decisions[f.id])
  return { graph, open, decided }
}

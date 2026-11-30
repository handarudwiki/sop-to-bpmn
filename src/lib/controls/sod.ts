import { APPROVER_ROLE, FN_LEXICON, FORWARD, NON_OBJECT, SOD_RULES, type FnClass } from '../../data/rules'
import type { Graph, Lane, Patch, PNode, Ref, Scenario } from '../types'
import type { Finding } from './types'

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

/** Kelas fungsi sebuah tugas dari kata kerjanya. null = tidak dikenali atau hanya meneruskan. */
export function classify(label: string): FnClass | null {
  const w = words(label)
  if (!w.length || FORWARD.has(w[0])) return null
  const text = w.join(' ')
  return FN_LEXICON.find(([, re]) => re.test(text))?.[0] ?? null
}

/** Objek transaksi dalam label, mis. "Beri Persetujuan Kredit" → {kredit}. */
export const objects = (label: string) => new Set(words(label).filter((w) => w.length > 2 && !NON_OBJECT.has(w)))

/** Kalimat sumber dari node, termasuk kalimat pertanyaan yang jawabannya membuat node itu. */
export function refsOf(s: Scenario, nodes: PNode[]): Ref[] {
  const out = new Set<Ref>()
  for (const n of nodes) {
    n.refs.forEach((r) => out.add(r))
    if (n.by) s.questions.find((q) => q.id === n.by)?.refs.forEach((r) => out.add(r))
  }
  return [...out]
}

const approverRole = (s: Scenario, lane: Lane) => s.orgRoles.find((r) => APPROVER_ROLE.test(r) && r !== lane.role) ?? 'Atasan langsung'

/**
 * Pemisahan tugas pada level desain: dua fungsi yang berkonflik di lane yang sama, atas objek yang sama.
 * ponytail: hanya melihat jabatan (lane), bukan orang. Rangkap jabatan dan Plt. butuh data runtime AlurKerja.
 */
export function checkSod(s: Scenario, g: Graph): Finding[] {
  const tasks = g.nodes
    .filter((n) => n.kind === 'task')
    .map((n) => ({ n, c: classify(n.label), o: objects(n.label) }))
    .filter((t) => t.c)
  const out: Finding[] = []

  for (const lane of g.lanes) {
    const inLane = tasks.filter((t) => t.n.lane === lane.id)
    for (const rule of SOD_RULES)
      for (const a of inLane.filter((t) => t.c === rule.a))
        for (const b of inLane.filter((t) => t.c === rule.b)) {
          const shared = [...a.o].filter((x) => b.o.has(x))
          if (!shared.length || (rule.objek && !shared.some((x) => rule.objek!.test(x)))) continue
          if (out.some((f) => f.nodes.includes(a.n.id) && f.nodes.includes(b.n.id))) continue

          const id = `${rule.id}:${a.n.id}+${b.n.id}`
          const role = approverRole(s, lane)
          const laneId = `l_sod_${b.n.id}`
          const trailing = g.edges
            .filter((e) => e.from === b.n.id)
            .map((e) => g.nodes.find((n) => n.id === e.to))
            .filter((n): n is PNode => !!n && n.kind === 'end' && n.lane === lane.id)
          const move = [b.n, ...trailing]
          const split: Patch = {
            removeNodes: move.map((n) => n.id),
            addLanes: [{ id: laneId, name: role, role, score: 1, reason: `Dipisahkan lewat temuan ${rule.id}.`, refs: [], by: id }],
            addNodes: move.map((n) => ({ ...n, lane: laneId })),
          }

          out.push({
            id,
            checker: 'sod',
            rule: rule.id,
            level: 'confirm',
            certainty: 'aturan',
            title: rule.title,
            why: `Lane ${lane.role} menjalankan “${a.n.label}” dan “${b.n.label}”. ${rule.why}`,
            refs: refsOf(s, [a.n, b.n]),
            basis: rule.basis,
            nodes: [a.n.id, b.n.id],
            lanes: [lane.id],
            options: [
              { id: 'split', label: `Pisahkan ke ${role}`, hint: `Lane baru ${role} untuk “${b.n.label}”`, patch: split },
              { id: 'not', label: 'Bukan konflik', hint: 'Klasifikasi tugas keliru; catat alasannya', patch: {} },
              { id: 'accept', label: 'Terima dengan kontrol kompensasi', hint: 'Alasan wajib, tercatat di jejak', patch: {} },
            ],
            needsReason: ['not', 'accept'],
          })
        }
  }
  return out
}

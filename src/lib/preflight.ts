import { bindLanes, formFields, isoDuration, slaOf, type OrgBinding } from '../../shared/bpmn'
import { isGateway, type Graph, type Scenario } from '../../shared/types'
import { checkLogic } from './controls/logic'

export interface Issue {
  level: 'error' | 'warning'
  text: string
  node?: string
  code?: 'open-questions' | 'logic' | 'lane'
}

// Lebih ketat dari linter Studio: linter bisa lolos padahal engine menolak deploy (ENGINE-09005).
export function preflight(s: Scenario, g: Graph, org?: OrgBinding): Issue[] {
  const out: Issue[] = []
  const flow = g.nodes.filter((n) => n.kind !== 'placeholder')

  const open = g.nodes.filter((n) => n.kind === 'placeholder').length
  if (open) out.push({ level: 'error', text: `${open} pertanyaan konfirmasi belum dijawab.`, code: 'open-questions' })

  const bound = bindLanes(g, org)
  for (const l of g.lanes)
    if (!bound.has(l.id))
      out.push({ level: 'error', text: `Lane "${l.role}" belum terhubung ke jabatan di Struktur Organisasi AlurKerja, jadi tugasnya tidak punya penerima.`, code: 'lane' })

  const outs = (id: string) => g.edges.filter((e) => e.from === id).length
  // Gateway gabungan/satu jalur keluar tidak butuh nama maupun kondisi (bpmnlint label-required juga melewatinya; Camunda mengambil satu-satunya jalur).
  const forking = (n: (typeof flow)[number]) => (n.kind === 'xor' || n.kind === 'or') && outs(n.id) > 1
  const named = (n: (typeof flow)[number]) => !isGateway(n.kind) || (n.kind !== 'and' && n.kind !== 'eventBased' && outs(n.id) > 1)
  for (const n of flow.filter(named)) if (!n.label.trim()) out.push({ level: 'error', text: `Elemen ${n.id} belum bernama.`, node: n.id })

  for (const n of flow.filter((x) => x.kind === 'catch' && (x.trigger ?? 'message') === 'message'))
    if (!g.msgs.some((m) => m.to === n.id))
      out.push({ level: 'error', text: `"${n.label}" menunggu pesan, tetapi tidak ada alur pesan yang masuk.`, node: n.id })

  const fields = new Set(flow.flatMap((n) => formFields(n).map((f) => f.name)))
  for (const e of g.edges)
    if (e.cond && !fields.has(e.cond.field))
      out.push({ level: 'error', text: `Cabang "${e.label ?? e.id}" memakai field "${e.cond.field}" yang tidak ada di form mana pun.`, node: e.from })

  for (const n of flow.filter(forking))
    if (g.edges.some((e) => e.from === n.id && !e.cond && !e.isDefault))
      out.push({ level: 'error', text: `Gateway "${n.label}" punya cabang tanpa kondisi.`, node: n.id })

  for (const n of flow.filter((x) => x.kind === 'task')) {
    const w = slaOf(n, s.segments)
    if (!w) out.push({ level: 'warning', text: `"${n.label}" belum punya batas waktu, jadi tidak ada SLA.`, node: n.id })
    else if (!isoDuration(w)) out.push({ level: 'warning', text: `Waktu "${w}" pada "${n.label}" belum bisa dijadikan SLA.`, node: n.id })
  }
  for (const i of checkLogic(g)) out.push({ ...i, code: 'logic' })
  return out
}

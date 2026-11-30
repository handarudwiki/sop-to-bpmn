import { bindLanes, formFields, isoDuration, slaOf, type OrgBinding } from './bpmn'
import type { Graph, Scenario } from './types'

export interface Issue {
  level: 'error' | 'warning'
  text: string
  node?: string
}

/**
 * "Siap deploy" versi FlowForge: 0 error. Lebih ketat dari linter Studio, karena linter bisa lolos
 * sementara engine menolak deploy (ENGINE-09005) atau tugas tidak punya penerima.
 */
export function preflight(s: Scenario, g: Graph, org?: OrgBinding): Issue[] {
  const out: Issue[] = []
  const flow = g.nodes.filter((n) => n.kind !== 'placeholder')

  const open = g.nodes.filter((n) => n.kind === 'placeholder').length
  if (open) out.push({ level: 'error', text: `${open} pertanyaan konfirmasi belum dijawab.` })

  const bound = bindLanes(g, org)
  for (const l of g.lanes)
    if (!bound.has(l.id))
      out.push({ level: 'error', text: `Lane "${l.role}" belum terhubung ke jabatan di Struktur Organisasi AlurKerja, jadi tugasnya tidak punya penerima.` })

  for (const n of flow) if (!n.label.trim()) out.push({ level: 'error', text: `Elemen ${n.id} belum bernama.`, node: n.id })

  for (const n of flow.filter((x) => x.kind === 'catch'))
    if (!g.msgs.some((m) => m.to === n.id))
      out.push({ level: 'error', text: `"${n.label}" menunggu pesan, tetapi tidak ada alur pesan yang masuk.`, node: n.id })

  // ponytail: cek keberadaan field di form mana pun, belum per jalur sebelum gateway.
  const fields = new Set(flow.flatMap((n) => formFields(n).map((f) => f.name)))
  for (const e of g.edges)
    if (e.cond && !fields.has(e.cond.field))
      out.push({ level: 'error', text: `Cabang "${e.label ?? e.id}" memakai field "${e.cond.field}" yang tidak ada di form mana pun.`, node: e.from })

  for (const n of flow.filter((x) => x.kind === 'xor'))
    if (g.edges.some((e) => e.from === n.id && !e.cond))
      out.push({ level: 'error', text: `Gateway "${n.label}" punya cabang tanpa kondisi.`, node: n.id })

  for (const n of flow.filter((x) => x.kind === 'task')) {
    const w = slaOf(n, s)
    if (!w) out.push({ level: 'warning', text: `"${n.label}" belum punya batas waktu, jadi tidak ada SLA.`, node: n.id })
    else if (!isoDuration(w)) out.push({ level: 'warning', text: `Waktu "${w}" pada "${n.label}" belum bisa dijadikan SLA.`, node: n.id })
  }
  return out
}

// Matriks RACI dari diagram BPMN + struktur organisasi. Deterministik, tanpa LLM, dipakai di UI.
// R = jabatan lane pelaksana aktivitas.
// A = satu pihak yang mengesahkan: pelaksana sendiri bila aktivitasnya keputusan/persetujuan; selain itu penyetuju terdekat
//     di alur berikutnya (lane lain); bila tidak ada, atasan langsung R menurut struktur organisasi.
// C = pihak yang memberi masukan: lane lain yang menulis data yang dibaca aktivitas ini, dan pihak eksternal yang mengirim pesan ke aktivitas ini.
// I = pihak yang diberi tahu: lane lain yang menerima serah terima di aktivitas berikutnya, dan pihak eksternal yang menerima pesan dari aktivitas ini.
import { findPosition, norm, type OrgPosition } from './org'
import { isActivity, type Graph, type PNode, type Ref } from './types'

export type RaciLetter = 'R' | 'A' | 'C' | 'I'

export interface RaciColumn {
  key: string
  label: string
  kind: 'jabatan' | 'eksternal'
  /** Jabatan ditemukan di struktur organisasi perusahaan. */
  inOrg: boolean
  unit?: string
  /** Kolom ini tidak punya lane; muncul karena menjadi atasan (A) menurut struktur organisasi. */
  fromOrg?: boolean
}

export interface RaciRow {
  nodeId: string
  activity: string
  refs: Ref[]
  by?: string
  cells: Record<string, RaciLetter[]>
  /** Dari mana A ditentukan. */
  aVia: 'keputusan' | 'penyetuju' | 'atasan' | 'tidak-ada'
}

export interface Raci {
  columns: RaciColumn[]
  rows: RaciRow[]
  issues: string[]
}

const APPROVE_RE = /menyetujui|setujui|disetujui|beri\w* persetujuan|otorisasi|mengesahkan|sahkan|menandatangan|tanda ?tangan|\bparaf|memaraf|memutus|putuskan|approv/
// "Teruskan untuk persetujuan", "ajukan tanda tangan": meminta persetujuan, bukan memberi.
const REQUEST_RE = /(untuk|ke|kepada|meminta|minta|mengajukan|ajukan|teruskan|meneruskan|kirim|mengirim)\b.{0,25}(persetujuan|tanda ?tangan|paraf|otorisasi|keputusan)/

/** Aktivitas yang memberi keputusan/persetujuan (juga dipakai pemeriksaan kepatuhan). */
export const isApproval = (label: string) => {
  const l = label.toLowerCase()
  return APPROVE_RE.test(l) && !REQUEST_RE.test(l)
}

interface Flat {
  node: PNode
  lane: string
}

function flatten(g: Graph, lane?: string, out: Flat[] = [], edges: Graph['edges'] = [], assocs: NonNullable<Graph['assocs']> = []) {
  const laneOf = new Map(g.nodes.map((n) => [n.id, n.lane]))
  for (const n of g.nodes) {
    const l = lane ?? (n.attachedTo ? (laneOf.get(n.attachedTo) ?? n.lane) : n.lane)
    out.push({ node: n, lane: l })
    if (n.children) flatten(n.children, l, out, edges, assocs)
  }
  edges.push(...g.edges)
  assocs.push(...(g.assocs ?? []))
  return { out, edges, assocs }
}

const ORDER: Record<RaciLetter, number> = { R: 0, A: 1, C: 2, I: 3 }

export function buildRaci(graph: Graph, positions: OrgPosition[]): Raci {
  const { out, edges, assocs } = flatten(graph)
  const byId = new Map(out.map((x) => [x.node.id, x]))
  const laneById = new Map(graph.lanes.map((l) => [l.id, l]))
  const issues: string[] = []

  const columns = new Map<string, RaciColumn>()
  const laneCol = (laneId: string) => {
    const l = laneById.get(laneId)
    const label = l ? l.role || l.name : laneId
    const key = `J:${norm(label)}`
    if (!columns.has(key)) {
      const pos = positions.length ? findPosition(positions, label) : undefined
      columns.set(key, { key, label: pos?.title ?? label, kind: 'jabatan', inOrg: !!pos, unit: pos?.unit || undefined })
    }
    return key
  }
  const posCol = (p: OrgPosition) => {
    const key = `J:${norm(p.title)}`
    if (!columns.has(key)) columns.set(key, { key, label: p.title, kind: 'jabatan', inOrg: true, unit: p.unit || undefined, fromOrg: true })
    return key
  }
  const poolCol = (poolId: string) => {
    const p = graph.pools.find((x) => x.id === poolId)
    const key = `P:${poolId}`
    if (!columns.has(key)) columns.set(key, { key, label: p?.name ?? poolId, kind: 'eksternal', inOrg: false })
    return key
  }
  // Kolom jabatan mengikuti urutan lane di diagram.
  for (const l of graph.lanes) if (!graph.lanes.some((c) => c.parent === l.id)) laneCol(l.id)

  const next = new Map<string, string[]>()
  const prev = new Map<string, string[]>()
  for (const e of edges) {
    next.set(e.from, [...(next.get(e.from) ?? []), e.to])
    prev.set(e.to, [...(prev.get(e.to) ?? []), e.from])
  }
  // Aktivitas pertama di setiap jalur (melewati gateway/event), dari arah tertentu.
  const firstActivities = (start: string, dir: Map<string, string[]>, stop: (f: Flat) => boolean) => {
    const found: Flat[] = []
    const seen = new Set([start])
    const queue = [...(dir.get(start) ?? [])]
    while (queue.length) {
      const id = queue.shift()!
      if (seen.has(id)) continue
      seen.add(id)
      const f = byId.get(id)
      if (!f) continue
      if (isActivity(f.node.kind) && stop(f)) {
        found.push(f)
        continue
      }
      queue.push(...(dir.get(id) ?? []))
    }
    return found
  }

  const acts = out.filter((x) => isActivity(x.node.kind) && !(x.node.kind === 'subProcess' && x.node.subType === 'event'))
  const rows: RaciRow[] = acts.map(({ node, lane }) => {
    const cells: Record<string, RaciLetter[]> = {}
    const put = (key: string, l: RaciLetter) => {
      if (!(cells[key] ??= []).includes(l)) cells[key].push(l)
    }
    const r = laneCol(lane)
    put(r, 'R')

    let aVia: RaciRow['aVia'] = 'tidak-ada'
    if (isApproval(node.label)) {
      put(r, 'A')
      aVia = 'keputusan'
    } else {
      const approvers = firstActivities(node.id, next, (f) => isApproval(f.node.label)).filter((f) => laneCol(f.lane) !== r)
      if (approvers.length) {
        put(laneCol(approvers[0].lane), 'A')
        aVia = 'penyetuju'
      } else {
        const l = laneById.get(lane)
        const pos = l && positions.length ? findPosition(positions, l.role || l.name) : undefined
        const boss = pos?.reportsTo ? positions.find((p) => p.id === pos.reportsTo) : undefined
        if (boss) {
          put(posCol(boss), 'A')
          aVia = 'atasan'
        }
      }
    }

    // C: penulis data yang dibaca aktivitas ini (lane lain) + pengirim pesan eksternal.
    for (const a of assocs) {
      if (a.to !== node.id || byId.get(a.from)?.node.kind !== 'dataObject') continue
      for (const w of assocs) {
        if (w.to !== a.from) continue
        const writer = byId.get(w.from)
        if (writer && isActivity(writer.node.kind) && laneCol(writer.lane) !== r) put(laneCol(writer.lane), 'C')
      }
    }
    for (const m of graph.msgs) {
      if (m.to === node.id && graph.pools.some((p) => p.id === m.from)) put(poolCol(m.from), 'C')
      if (m.from === node.id && graph.pools.some((p) => p.id === m.to)) put(poolCol(m.to), 'I')
    }
    // I: penerima serah terima berikutnya di lane lain.
    for (const f of firstActivities(node.id, next, () => true)) {
      const k = laneCol(f.lane)
      if (k !== r && !cells[k]?.includes('A')) put(k, 'I')
    }
    for (const k of Object.keys(cells)) {
      // Satu sel cukup satu peran terkuat selain kombinasi R/A.
      const ls = cells[k].sort((a, b) => ORDER[a] - ORDER[b])
      cells[k] = ls.includes('R') || ls.includes('A') ? ls.filter((x) => x === 'R' || x === 'A') : ls.slice(0, 1)
    }
    return { nodeId: node.id, activity: node.label || '(tanpa nama)', refs: node.refs, by: node.by, cells, aVia }
  })

  const noA = rows.filter((x) => x.aVia === 'tidak-ada')
  if (noA.length)
    issues.push(
      `${noA.length} aktivitas tanpa penanggung jawab akhir (A): ${noA.map((x) => `"${x.activity}"`).join(', ')}. ${
        positions.length ? 'Tetapkan atasan jabatan pelaksananya di struktur organisasi atau tambahkan langkah persetujuan.' : 'Lengkapi struktur organisasi perusahaan supaya atasan langsung bisa dipakai sebagai A.'
      }`,
    )
  if (positions.length) {
    const missing = [...columns.values()].filter((c) => c.kind === 'jabatan' && !c.inOrg)
    if (missing.length) issues.push(`Jabatan di diagram yang tidak ada di struktur organisasi: ${missing.map((c) => `"${c.label}"`).join(', ')}.`)
  } else {
    issues.push('Struktur organisasi perusahaan belum diisi; kolom memakai nama lane apa adanya.')
  }
  const gaps = out.filter((x) => x.node.kind === 'placeholder').length
  if (gaps) issues.push(`${gaps} titik di diagram belum dijawab; RACI untuk bagian itu belum lengkap.`)

  return { columns: [...columns.values()], rows, issues }
}

const csvCell = (s: string) => (/[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

export function raciCsv(r: Raci): string {
  const head = ['Aktivitas', 'Sumber', ...r.columns.map((c) => c.label)]
  const lines = r.rows.map((x) => [x.activity, x.by ? 'jawaban analis' : x.refs.join(' '), ...r.columns.map((c) => (x.cells[c.key] ?? []).join('/'))])
  return [head, ...lines].map((l) => l.map(csvCell).join(',')).join('\n')
}

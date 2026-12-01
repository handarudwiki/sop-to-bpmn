import { bindLanes, type OrgBinding } from '../../../shared/bpmn'
import type { Graph } from '../../../shared/types'
import type { Finding } from './types'

const TOP = /kepala dinas|kepala badan|kadis|direktur|pimpinan|komite|kepala cabang|\bcab\b|change advisory|ketua|camat|bupati|walikota|sekretaris daerah/i
const MID = /kepala (sub|bidang|seksi|bagian|unit)|kasubbag|kabid|kasi|kabag|supervisor|manajer|manager|lead|analis|verifikator|koordinator|penanggung jawab|owner/i

// ponytail: tebakan dari kata kunci + urutan jabatan (pimpinan → staf); reviewer tetap memilih.
export function suggestRole(lane: string, roles: string[]): string {
  const [top, mid, staff] = [roles[0], roles[1] ?? roles[0], roles[roles.length - 1]]
  if (TOP.test(lane)) return top
  if (MID.test(lane)) return mid
  return staff
}

export function checkJabatan(g: Graph, org?: OrgBinding): Finding[] {
  if (!org?.roles.length) return []
  const bound = bindLanes(g, org)
  const names = org.roles.map((r) => r.name)
  const where = org.organizationName ?? 'Struktur Organisasi AlurKerja'
  return g.lanes
    .filter((l) => !bound.has(l.id))
    .map((l) => {
      const best = suggestRole(`${l.name} ${l.role}`, names)
      const ordered = [best, ...names.filter((n) => n !== best)]
      return {
        id: `JAB:${l.id}`,
        checker: 'jabatan' as const,
        rule: 'Jabatan AlurKerja',
        level: 'block' as const,
        certainty: 'aturan' as const,
        title: `Lane "${l.name}" belum punya jabatan di ${where}`,
        why: `Jabatan "${l.role}" tidak ada di ${where}, jadi tugas di lane ini tidak punya penerima saat proses berjalan. Pilih jabatan yang menjalankannya.`,
        refs: l.refs,
        basis: [],
        nodes: g.nodes.filter((n) => n.lane === l.id).map((n) => n.id),
        lanes: [l.id],
        options: ordered.map((n) => ({ id: `role:${org.roles.find((r) => r.name === n)!.id}`, label: n, hint: n === best ? 'Paling mirip dengan pelaksana di SOP' : '' })),
        needsReason: [],
      }
    })
}

export function applyJabatan(g: Graph, f: Finding, optionId: string): Graph {
  const role = f.options.find((o) => o.id === optionId)?.label
  if (!role) return g
  return { ...g, lanes: g.lanes.map((l) => (f.lanes.includes(l.id) ? { ...l, role, by: 'jabatan' } : l)) }
}

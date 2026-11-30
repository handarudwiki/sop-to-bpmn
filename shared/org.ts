// Struktur organisasi perusahaan: daftar jabatan + atasan langsung. Dipakai untuk memetakan lane dan menyusun RACI.
import { z } from 'zod'

export interface OrgPosition {
  id: string
  title: string
  unit: string
  /** ID jabatan atasan langsung; null untuk pucuk pimpinan. */
  reportsTo: string | null
  /** Singkatan / sebutan lain di SOP, mis. "Kacab", "CSO". */
  aliases: string[]
}

export interface OrgStructure {
  positions: OrgPosition[]
  source: 'manual' | 'upload'
  fileName?: string
  updatedAt?: string
  updatedBy?: string
}

export const OrgPositionSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,80}$/),
  title: z.string().trim().min(1).max(160),
  unit: z.string().trim().max(160),
  reportsTo: z.string().nullable(),
  aliases: z.array(z.string().trim().min(1).max(80)).max(20),
})

export const OrgStructureInput = z.object({
  positions: z.array(OrgPositionSchema).max(500),
  source: z.enum(['manual', 'upload']),
  fileName: z.string().max(200).optional(),
})

export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Aturan struktur: judul unik, atasan harus ada, tidak boleh melingkar. */
export function validateOrg(positions: OrgPosition[]): string[] {
  const errors: string[] = []
  const ids = new Map(positions.map((p) => [p.id, p]))
  if (ids.size !== positions.length) errors.push('Ada ID jabatan ganda.')
  const titles = new Map<string, string>()
  for (const p of positions) {
    const t = norm(p.title)
    if (titles.has(t)) errors.push(`Jabatan "${p.title}" tercatat lebih dari sekali.`)
    titles.set(t, p.id)
    if (p.reportsTo && !ids.has(p.reportsTo)) errors.push(`Atasan "${p.title}" tidak ada di daftar.`)
    if (p.reportsTo === p.id) errors.push(`"${p.title}" tidak boleh menjadi atasan dirinya sendiri.`)
  }
  for (const p of positions) {
    const seen = new Set<string>()
    let cur: OrgPosition | undefined = p
    while (cur?.reportsTo) {
      if (seen.has(cur.id)) {
        errors.push(`Rantai atasan "${p.title}" melingkar.`)
        break
      }
      seen.add(cur.id)
      cur = ids.get(cur.reportsTo)
    }
  }
  return [...new Set(errors)]
}

/** Cari jabatan dari nama lane / aktor, termasuk singkatan. */
export function findPosition(positions: OrgPosition[], name: string): OrgPosition | undefined {
  const n = norm(name)
  if (!n) return undefined
  return positions.find((p) => norm(p.title) === n) ?? positions.find((p) => p.aliases.some((a) => norm(a) === n))
}

export const slugId = (s: string) =>
  norm(s).replace(/\s+/g, '_').slice(0, 60) || 'jabatan'

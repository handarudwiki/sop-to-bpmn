// Struktur organisasi per perusahaan: dibuat manual atau diekstraksi Gemini dari dokumen/bagan, lalu ditinjau sebelum disimpan.
import { z } from 'zod'
import type { Me } from '../shared/auth'
import { norm, slugId, validateOrg, type OrgPosition, type OrgStructure, OrgStructureInput } from '../shared/org'
import { prisma } from './db'
import { cleanText, docParts, readDoc } from './docs'
import { generateJson } from './gemini'

const MAX_CHARS = 120_000

export async function getOrg(companyId: string): Promise<OrgStructure> {
  const db = prisma()
  const [rows, meta] = await Promise.all([
    db.orgPosition.findMany({ where: { companyId }, orderBy: { sort: 'asc' } }),
    db.orgStructure.findUnique({ where: { companyId }, select: { source: true, fileName: true, updatedAt: true, editor: { select: { name: true } } } }),
  ])
  return {
    positions: rows.map((r) => ({ id: r.key, title: r.title, unit: r.unit, reportsTo: r.reportsTo, aliases: r.aliases })),
    source: meta?.source ?? 'manual',
    fileName: meta?.fileName ?? undefined,
    updatedAt: meta?.updatedAt.toISOString(),
    updatedBy: meta?.editor?.name,
  }
}

/** Ganti seluruh struktur perusahaan dalam satu transaksi. Melempar daftar error bila struktur tidak valid. */
export async function saveOrg(me: Me, body: unknown): Promise<OrgStructure | { errors: string[] }> {
  const p = OrgStructureInput.safeParse(body)
  if (!p.success) return { errors: p.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`) }
  const positions = p.data.positions.map((x) => ({ ...x, aliases: [...new Set(x.aliases)] }))
  const errors = validateOrg(positions)
  if (errors.length) return { errors }
  const companyId = me.company.id
  await prisma().$transaction([
    prisma().orgPosition.deleteMany({ where: { companyId } }),
    prisma().orgPosition.createMany({
      data: positions.map((x, i) => ({ companyId, key: x.id, title: x.title, unit: x.unit, reportsTo: x.reportsTo, aliases: x.aliases, sort: i })),
    }),
    prisma().orgStructure.upsert({
      where: { companyId },
      create: { companyId, source: p.data.source, fileName: p.data.fileName ?? null, updatedBy: me.user.id },
      update: { source: p.data.source, fileName: p.data.fileName ?? null, updatedBy: me.user.id },
    }),
  ])
  return getOrg(companyId)
}

// ── Ekstraksi dari dokumen ──

const S = { type: 'string' }
const orgJsonSchema = {
  type: 'object',
  properties: {
    positions: {
      type: 'array',
      items: {
        type: 'object',
        properties: { title: S, unit: S, reportsTo: { type: ['string', 'null'] }, aliases: { type: 'array', items: S } },
        required: ['title', 'unit', 'reportsTo', 'aliases'],
      },
    },
  },
  required: ['positions'],
}

const OrgWire = z.object({
  positions: z.array(z.object({ title: z.string(), unit: z.string(), reportsTo: z.string().nullable(), aliases: z.array(z.string()) })),
})

const ORG_PROMPT = `Anda membaca dokumen struktur organisasi perusahaan/instansi (bagan, SK struktur, daftar jabatan, tabel). Tulis daftar JABATAN (bukan nama orang):
- title: nama jabatan lengkap sesuai dokumen ("Kepala Cabang", "Kepala Subbagian Umum"). Satu item per jabatan; jabatan yang sama di beberapa unit ditulis per unit hanya bila namanya berbeda.
- unit: unit/divisi/bagian tempat jabatan itu, kosongkan bila tidak disebut.
- reportsTo: title atasan langsung PERSIS seperti ditulis di item lain, null untuk pucuk pimpinan atau bila tidak jelas.
- aliases: singkatan atau sebutan lain yang muncul di dokumen ("Kacab", "KC", "CSO"). Jangan mengarang singkatan.
Jangan memasukkan nama orang, NIP, atau data pribadi. Jangan mengarang jabatan yang tidak ada di dokumen.`

/** Draf struktur dari dokumen. Tidak disimpan: admin meninjau dulu di editor lalu menyimpan lewat saveOrg. */
export async function extractOrg(input: { buffer?: Buffer; fileName: string; text?: string }): Promise<{ positions: OrgPosition[]; warnings: string[] }> {
  const doc = input.buffer ? await readDoc(input.buffer, input.fileName, { images: true }) : { text: input.text ?? '' }
  if ('text' in doc) {
    const n = cleanText(doc.text).length
    if (n < 10) throw new Error('Dokumen struktur organisasi kosong.')
    if (n > MAX_CHARS) throw new Error('Dokumen terlalu panjang untuk struktur organisasi.')
  }
  const { json } = await generateJson([{ role: 'user', parts: docParts(doc, input.fileName, 'Tulis daftar jabatan dari struktur organisasi ini.') }], ORG_PROMPT, orgJsonSchema)
  const parsed = OrgWire.safeParse(json)
  if (!parsed.success) throw new Error('Gemini mengembalikan struktur organisasi yang tidak sesuai skema.')

  const warnings: string[] = []
  const used = new Set<string>()
  const byTitle = new Map<string, string>()
  const draft: (OrgPosition & { boss: string | null })[] = []
  for (const x of parsed.data.positions.slice(0, 500)) {
    const title = x.title.trim().slice(0, 160)
    if (!title) continue
    if (byTitle.has(norm(title))) {
      warnings.push(`Jabatan "${title}" muncul lebih dari sekali; hanya yang pertama dipakai.`)
      continue
    }
    let id = slugId(title)
    for (let i = 2; used.has(id); i++) id = `${slugId(title).slice(0, 56)}_${i}`
    used.add(id)
    byTitle.set(norm(title), id)
    draft.push({ id, title, unit: x.unit.trim().slice(0, 160), reportsTo: null, aliases: [...new Set(x.aliases.map((a) => a.trim()).filter(Boolean))].slice(0, 20), boss: x.reportsTo })
  }
  for (const d of draft) {
    if (!d.boss) continue
    const boss = byTitle.get(norm(d.boss))
    if (boss && boss !== d.id) d.reportsTo = boss
    else warnings.push(`Atasan "${d.boss}" untuk "${d.title}" tidak ditemukan di daftar jabatan; dikosongkan.`)
  }
  const positions = draft.map(({ boss: _b, ...p }) => p)
  // Putus rantai melingkar dari hasil LLM supaya draf selalu bisa disimpan.
  for (const e of validateOrg(positions)) {
    const m = e.match(/^Rantai atasan "(.+)" melingkar\.$/)
    const p = m && positions.find((x) => x.title === m[1])
    if (p) {
      p.reportsTo = null
      warnings.push(`Rantai atasan "${p.title}" melingkar; atasannya dikosongkan.`)
    }
  }
  if (!positions.length) throw new Error('Tidak ada jabatan yang terbaca dari dokumen ini.')
  return { positions, warnings }
}

// Pustaka regulasi: eksternal bawaan (catalog.ts, sama untuk semua perusahaan) + regulasi internal milik satu perusahaan.
// Regulasi internal disimpan di tabel Regulation dan SELALU difilter dengan companyId dari sesi login.
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { Me } from '../shared/auth'
import { CONCEPTS, type Clause, type Regulation, type RegulationSummary } from '../shared/compliance'
import { EXTERNAL_REGULATIONS } from './catalog'
import { varName } from './compile'
import { prisma } from './db'
import { cleanText, docParts, readDoc } from './docs'
import { generateJson } from './llm'

const MAX_CHARS = 150_000

export const summarize = ({ clauses, ...r }: Regulation): RegulationSummary => ({ ...r, clauseCount: clauses.length })

type Row = {
  id: string
  code: string
  title: string
  issuer: string
  sectors: Regulation['sectors']
  note: string | null
  fileName: string | null
  clauses: unknown
  uploadedAt: Date
  uploader: { id: string; name: string } | null
}

const select = { id: true, code: true, title: true, issuer: true, sectors: true, note: true, fileName: true, clauses: true, uploadedAt: true, uploader: { select: { id: true, name: true } } } as const

const fromRow = (r: Row): Regulation => ({
  id: r.id,
  source: 'internal',
  code: r.code,
  title: r.title,
  issuer: r.issuer,
  sectors: r.sectors,
  note: r.note ?? undefined,
  fileName: r.fileName ?? undefined,
  uploadedAt: r.uploadedAt.toISOString(),
  uploadedBy: r.uploader ?? undefined,
  clauses: r.clauses as Clause[],
})

/** Regulasi yang boleh dilihat satu perusahaan: semua eksternal bawaan + internal miliknya. */
export async function listRegulations(companyId: string): Promise<Regulation[]> {
  if (!process.env.DATABASE_URL) return EXTERNAL_REGULATIONS
  const rows = await prisma().regulation.findMany({ where: { companyId }, orderBy: { uploadedAt: 'desc' }, select })
  return [...EXTERNAL_REGULATIONS, ...rows.map(fromRow)]
}

/** Admin boleh menghapus semua regulasi internal perusahaannya; anggota hanya unggahannya sendiri. */
export async function deleteRegulation(me: Me, id: string): Promise<'ok' | 'not-found' | 'forbidden'> {
  const r = await prisma().regulation.findFirst({ where: { id, companyId: me.company.id }, select: { uploadedBy: true } })
  if (!r) return 'not-found'
  if (me.user.role !== 'admin' && r.uploadedBy !== me.user.id) return 'forbidden'
  await prisma().regulation.deleteMany({ where: { id, companyId: me.company.id } })
  return 'ok'
}

// ── Ingest dokumen regulasi internal ──

const S = { type: 'string' }
const nS = { type: ['string', 'null'] }
const regJsonSchema = {
  type: 'object',
  properties: {
    code: nS,
    title: S,
    issuer: nS,
    sectors: { type: 'array', items: { type: 'string', enum: ['perbankan', 'pemerintah', 'umum'] } },
    clauses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ref: S,
          title: S,
          text: S,
          kind: { type: 'string', enum: ['kewajiban', 'larangan', 'batas'] },
          tags: { type: 'array', items: { type: 'string', enum: [...CONCEPTS] } },
        },
        required: ['ref', 'title', 'text', 'kind', 'tags'],
      },
    },
  },
  required: ['code', 'title', 'issuer', 'sectors', 'clauses'],
}

const RegWire = z.object({
  code: z.string().nullable(),
  title: z.string().min(1),
  issuer: z.string().nullable(),
  sectors: z.array(z.enum(['perbankan', 'pemerintah', 'umum'])),
  clauses: z.array(
    z.object({
      ref: z.string(),
      title: z.string(),
      text: z.string().min(1),
      kind: z.enum(['kewajiban', 'larangan', 'batas']),
      tags: z.array(z.enum(CONCEPTS)),
    }),
  ),
})

const REG_PROMPT = `Anda analis kepatuhan. Dokumen yang diberikan adalah regulasi INTERNAL perusahaan/instansi (kebijakan, pedoman, peraturan direksi, surat edaran, SK). Ubah menjadi daftar ketentuan yang bisa diuji terhadap alur proses bisnis.
- code: nomor dokumen bila ada (mis. "PD-KRD-01/2024"), selain itu null. title: judul dokumen. issuer: penerbit (mis. "Direksi PT Bank X"), null bila tidak disebut.
- sectors: sektor yang paling sesuai ("perbankan", "pemerintah", "umum").
- clauses: satu item per ketentuan yang mengatur perilaku: kewajiban ("wajib", "harus"), larangan ("dilarang", "tidak boleh"), atau batas (batas waktu, batas nominal, batas kewenangan). Lewati definisi, ketentuan umum, dan ketentuan penutup.
  - ref: rujukan persis di dokumen ("Pasal 5 ayat (2)", "Bab III butir 4.b"). Bila tidak bernomor, tulis judul bagian.
  - title: ringkasan 3–8 kata.
  - text: isi ketentuan, salin sedekat mungkin dengan aslinya (boleh dipadatkan bila sangat panjang, jangan menambah isi). Pertahankan angka, nominal, jabatan, dan batas waktu persis.
  - kind: kewajiban / larangan / batas.
  - tags: 1–4 konsep yang paling relevan.
Jangan mengarang ketentuan yang tidak ada di dokumen.`

export async function ingestRegulation(me: Me, input: { buffer?: Buffer; fileName: string; text?: string }): Promise<Regulation> {
  const doc = input.buffer ? await readDoc(input.buffer, input.fileName) : { text: input.text ?? '' }
  if ('text' in doc) {
    const n = cleanText(doc.text).length
    if (n < 40) throw new Error('Dokumen regulasi kosong atau terlalu pendek.')
    if (n > MAX_CHARS) throw new Error(`Dokumen terlalu panjang (${n.toLocaleString('id-ID')} karakter, maks. ${MAX_CHARS.toLocaleString('id-ID')}). Pecah per bab.`)
  }
  const parts = docParts(doc, input.fileName, 'Ubah regulasi internal ini sesuai skema.')
  const { json } = await generateJson([{ role: 'user', parts }], REG_PROMPT, regJsonSchema)
  const parsed = RegWire.safeParse(json)
  if (!parsed.success) throw new Error('LLM mengembalikan struktur regulasi yang tidak sesuai skema.')
  const w = parsed.data
  const seen = new Set<string>()
  const clauses = w.clauses
    .filter((c) => c.text.trim())
    .slice(0, 300)
    .map((c, i) => {
      let id = varName(c.ref).slice(0, 40) || `k${i + 1}`
      while (seen.has(id)) id = `${id}_${i + 1}`
      seen.add(id)
      return { id, ref: c.ref.trim() || `Ketentuan ${i + 1}`, title: c.title.trim(), text: c.text.trim(), kind: c.kind, tags: [...new Set(c.tags)] }
    })
  if (!clauses.length) throw new Error('Tidak ada ketentuan (kewajiban/larangan/batas) yang terbaca dari dokumen ini.')
  const row = await prisma().regulation.create({
    data: {
      id: `int-${varName(w.code || w.title).replace(/_/g, '-').slice(0, 40)}-${randomUUID().slice(0, 8)}`,
      companyId: me.company.id,
      uploadedBy: me.user.id,
      code: w.code?.trim() || w.title.trim().slice(0, 40),
      title: w.title.trim(),
      issuer: w.issuer?.trim() || me.company.name,
      sectors: w.sectors.length ? [...new Set(w.sectors)] : ['umum'],
      note: 'Diekstraksi LLM dari dokumen yang diunggah. Periksa ketentuan sebelum dipakai.',
      fileName: input.fileName,
      clauses,
    },
    select,
  })
  return fromRow(row)
}

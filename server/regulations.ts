// Pustaka regulasi: eksternal bawaan (catalog.ts) + regulasi internal perusahaan yang diunggah.
// Regulasi internal disimpan sebagai JSON di data/regulations/ supaya bisa dipakai ulang lintas SOP.
import mammoth from 'mammoth'
import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { extractText } from 'unpdf'
import { z } from 'zod'
import { CONCEPTS, type Regulation, type RegulationSummary } from '../shared/compliance'
import { EXTERNAL_REGULATIONS } from './catalog'
import { varName } from './compile'
import { generateJson } from './gemini'

const DIR = path.resolve(import.meta.dirname, '../data/regulations')
const ID_RE = /^int-[a-z0-9_-]{1,80}$/
const MAX_CHARS = 150_000

export const summarize = ({ clauses, ...r }: Regulation): RegulationSummary => ({ ...r, clauseCount: clauses.length })

async function readInternal(): Promise<Regulation[]> {
  let files: string[]
  try {
    files = (await readdir(DIR)).filter((f) => f.endsWith('.json'))
  } catch {
    return []
  }
  const out: Regulation[] = []
  for (const f of files) {
    try {
      out.push(JSON.parse(await readFile(path.join(DIR, f), 'utf8')) as Regulation)
    } catch (e) {
      console.warn(`Regulasi internal ${f} tidak terbaca:`, e)
    }
  }
  return out.sort((a, b) => (b.uploadedAt ?? '').localeCompare(a.uploadedAt ?? ''))
}

export async function listRegulations(): Promise<Regulation[]> {
  return [...EXTERNAL_REGULATIONS, ...(await readInternal())]
}

export async function deleteRegulation(id: string): Promise<boolean> {
  // Hanya regulasi internal yang bisa dihapus; ID divalidasi supaya tidak bisa keluar dari folder data.
  if (!ID_RE.test(id)) return false
  try {
    await unlink(path.join(DIR, `${id}.json`))
    return true
  } catch {
    return false
  }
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

async function rawText(buf: Buffer, fileName: string): Promise<{ text: string; pdf?: Buffer }> {
  const ext = fileName.toLowerCase().split('.').pop()
  if (ext === 'docx') return { text: (await mammoth.extractRawText({ buffer: buf })).value }
  if (ext === 'pdf') {
    const { text } = await extractText(new Uint8Array(buf), { mergePages: true })
    // PDF hasil pindai tidak punya lapisan teks: biarkan Gemini membaca PDF-nya langsung.
    return text.replace(/\s+/g, '').length < 200 ? { text: '', pdf: buf } : { text }
  }
  if (ext === 'txt' || ext === 'md') return { text: buf.toString('utf8') }
  throw new Error('Format belum didukung. Gunakan .docx, .pdf, atau .txt.')
}

export async function ingestRegulation(input: { buffer?: Buffer; fileName: string; text?: string }): Promise<Regulation> {
  const src = input.buffer ? await rawText(input.buffer, input.fileName) : { text: input.text ?? '' }
  const text = src.text.replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim()
  if (!src.pdf && text.length < 40) throw new Error('Dokumen regulasi kosong atau terlalu pendek.')
  if (text.length > MAX_CHARS) throw new Error(`Dokumen terlalu panjang (${text.length.toLocaleString('id-ID')} karakter, maks. ${MAX_CHARS.toLocaleString('id-ID')}). Pecah per bab.`)
  const parts = src.pdf
    ? [{ inlineData: { mimeType: 'application/pdf', data: src.pdf.toString('base64') } }, { text: 'Ubah regulasi internal ini sesuai skema.' }]
    : [{ text: `Nama file: ${input.fileName}\n\n${text}` }]
  const { json } = await generateJson([{ role: 'user', parts }], REG_PROMPT, regJsonSchema)
  const parsed = RegWire.safeParse(json)
  if (!parsed.success) throw new Error('Gemini mengembalikan struktur regulasi yang tidak sesuai skema.')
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
  const reg: Regulation = {
    id: `int-${varName(w.code || w.title).replace(/_/g, '-').slice(0, 40)}-${randomUUID().slice(0, 6)}`,
    source: 'internal',
    code: w.code?.trim() || w.title.trim().slice(0, 40),
    title: w.title.trim(),
    issuer: w.issuer?.trim() || 'Internal perusahaan',
    sectors: w.sectors.length ? [...new Set(w.sectors)] : ['umum'],
    note: 'Diekstraksi Gemini dari dokumen yang diunggah. Periksa ketentuan sebelum dipakai.',
    fileName: input.fileName,
    uploadedAt: new Date().toISOString(),
    clauses,
  }
  await mkdir(DIR, { recursive: true })
  await writeFile(path.join(DIR, `${reg.id}.json`), JSON.stringify(reg, null, 2))
  return reg
}

// Tahap 1 (Ingest): teks / .txt / .docx / .pdf → Segment[] bernomor stabil (S1.. untuk prosa, R1.. untuk baris SOP AP).
import mammoth from 'mammoth'
import type { IngestResult } from '../shared/api'
import type { DocKind, Segment } from '../shared/types'
import { llmConfigured, segmentPdf, segmentPdfVision, segmentText, type PageRange, type PdfSegments } from './llm'
import { extractText } from 'unpdf'
import { parseSopApPdf } from './pdfTable'

const KIND_LABEL: Record<DocKind, string> = { prosa: 'Prosa', 'sop-ap': 'Tabel SOP AP' }
const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

type Col = 'no' | 'kegiatan' | 'pelaksana' | 'kelengkapan' | 'waktu' | 'output' | 'ket' | 'actor'
function colOf(h: string): Col {
  const x = h.toLowerCase()
  if (/^no\.?$|^nomor$/.test(x)) return 'no'
  if (x.includes('kegiatan') || x.includes('aktivitas') || x.includes('uraian')) return 'kegiatan'
  if (x.includes('pelaksana')) return 'pelaksana'
  if (x.includes('kelengkapan') || x.includes('persyaratan')) return 'kelengkapan'
  if (x.includes('waktu')) return 'waktu'
  if (x.includes('output') || x.includes('keluaran')) return 'output'
  if (x.startsWith('ket')) return 'ket'
  return 'actor' // kolom pelaksana per jabatan (tanda di sel = pelaksananya)
}

const splitRow = (line: string) => {
  const cells = line.split('|').map(clean)
  if (line.trim().startsWith('|')) cells.shift()
  if (line.trim().endsWith('|')) cells.pop()
  return cells
}

/** Parser teks: tabel bergaris `|` (SOP AP) atau prosa bernomor/kalimat. */
export function ingestText(text: string, fileName = 'Teks yang ditempel', forcedTitle?: string): IngestResult {
  const lines = text.replace(/\r/g, '').split('\n')
  const headerIdx = lines.findIndex((l) => l.includes('|') && /kegiatan|aktivitas/i.test(l))
  const identity: { label: string; value: string }[] = []
  const context: string[] = []
  let title = forcedTitle ?? ''

  if (headerIdx >= 0) {
    const header = splitRow(lines[headerIdx]).map(colOf)
    const headerNames = splitRow(lines[headerIdx])
    const segments: Segment[] = []
    for (const raw of lines.slice(headerIdx + 1)) {
      if (!raw.includes('|')) {
        if (clean(raw)) context.push(clean(raw))
        continue
      }
      const cells = splitRow(raw)
      if (cells.every((c) => /^[-:\s]*$/.test(c))) continue // pemisah markdown
      const get = (c: Col) => cells[header.indexOf(c)] ?? ''
      const kegiatan = get('kegiatan')
      if (!kegiatan) continue
      let actor = get('pelaksana')
      if (!actor) {
        const marked = header.map((c, i) => (c === 'actor' && cells[i] ? headerNames[i] : '')).filter(Boolean)
        actor = marked.join(', ')
      }
      segments.push({
        id: `R${segments.length + 1}`,
        text: kegiatan,
        actor: actor || undefined,
        kelengkapan: get('kelengkapan') || undefined,
        waktu: get('waktu') || undefined,
        output: get('output') || undefined,
      })
    }
    for (const raw of lines.slice(0, headerIdx)) {
      const l = clean(raw)
      if (!l) continue
      const kv = l.match(/^([^:]{2,40}):\s*(.+)$/)
      if (kv) identity.push({ label: clean(kv[1]), value: clean(kv[2]) })
      else if (!title) title = l
      else context.push(l)
    }
    return { fileName, kind: 'sop-ap', kindLabel: KIND_LABEL['sop-ap'], title: title || 'SOP', identity, context: context.join('\n'), segments, log: [] }
  }

  // Prosa
  const items: string[] = []
  const other: string[] = []
  let inItem = false
  for (const raw of lines) {
    const l = clean(raw)
    if (!l) {
      inItem = false
      continue
    }
    const m = l.match(/^(?:\d+[.)]|[a-z][.)]|[-•*])\s+(.+)$/i)
    if (m) {
      items.push(m[1])
      inItem = true
    } else if (inItem && /^\s{2,}/.test(raw)) items[items.length - 1] += ` ${l}`
    else {
      inItem = false
      other.push(l)
    }
  }
  if (!title && other.length && !/[.!?]$/.test(other[0]) && other[0].length < 100) title = other.shift()!
  let segTexts = items
  if (items.length < 2) {
    // Tidak bernomor: satu segmen per kalimat.
    const body = [...other, ...items].join(' ')
    segTexts = body.split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/).map(clean).filter(Boolean)
    other.length = 0
  }
  for (const l of other) {
    const kv = l.match(/^([^:]{2,40}):\s*(.+)$/)
    if (kv && l.length < 160) identity.push({ label: clean(kv[1]), value: clean(kv[2]) })
    else context.push(l)
  }
  const segments = segTexts.map((t, i) => ({ id: `S${i + 1}`, text: t }))
  return { fileName, kind: 'prosa', kindLabel: KIND_LABEL.prosa, title: title || 'SOP', identity, context: context.join('\n'), segments, log: [] }
}

const strip = (html: string) =>
  clean(
    html
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'"),
  )

/** .docx → HTML (mammoth) → teks terstruktur (daftar bernomor, tabel bergaris) → parser teks. */
async function docxText(buf: Buffer): Promise<{ text: string; title: string }> {
  const { value: html } = await mammoth.convertToHtml({ buffer: buf })
  const out: string[] = []
  let title = ''
  const re = /<table[\s\S]*?<\/table>|<(h[1-6]|p|li)[^>]*>([\s\S]*?)<\/\1>/gi
  let m: RegExpExecArray | null
  let n = 0
  while ((m = re.exec(html))) {
    if (m[0].toLowerCase().startsWith('<table')) {
      for (const tr of m[0].match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
        const cells = (tr.match(/<t[dh][\s\S]*?<\/t[dh]>/gi) ?? []).map(strip)
        out.push(`| ${cells.join(' | ')} |`)
      }
      continue
    }
    const tag = m[1].toLowerCase()
    const t = strip(m[2])
    if (!t) continue
    if (tag === 'h1' && !title) title = t
    else if (tag === 'li') out.push(`${++n}. ${t}`)
    else out.push('', t)
  }
  return { text: out.join('\n'), title }
}

export async function ingestDocx(buf: Buffer, fileName: string): Promise<IngestResult> {
  const d = await docxText(buf)
  return ingestText(d.text, fileName, d.title || undefined)
}

// AI lebih dulu untuk semua format; pembaca kode hanya cadangan bila AI tidak dikonfigurasi atau gagal.
async function aiFirst(text: string, fileName: string, fallback: () => IngestResult | Promise<IngestResult>, signal?: AbortSignal): Promise<IngestResult> {
  if (llmConfigured()) {
    try {
      const p = await segmentText(text, signal)
      if (p.segments.length) return fromSegments(p, fileName)
    } catch (e) {
      if (signal?.aborted) throw e
      console.warn('Pembacaan AI gagal; memakai pembaca kode:', (e as Error).message)
    }
  }
  const r = await fallback()
  r.log = [{ stage: 'Membaca dokumen', detail: 'Dibaca kode (cadangan, tanpa AI)' }]
  return r
}

export const ingestPlain = (text: string, signal?: AbortSignal) => aiFirst(text, 'Teks yang ditempel', () => ingestText(text), signal)

export async function ingestPdf(buf: Buffer, fileName: string, range?: PageRange, signal?: AbortSignal): Promise<IngestResult> {
  if (llmConfigured()) {
    try {
      const p = (await segmentPdfVision(buf, range, signal)) ?? (await segmentPdf(buf, range, signal))
      if (p.segments.length) return fromSegments(p, fileName)
    } catch (e) {
      if (signal?.aborted) throw e
      console.warn('Pembacaan AI gagal; mencoba pembaca tabel kode:', (e as Error).message)
    }
  }
  const table = await parseSopApPdf(buf, range).catch(() => null)
  if (table) return fromSegments({ ...table, note: 'Tabel SOP AP dibaca dari tata letak PDF (cadangan, tanpa AI)' }, fileName)
  return fromSegments(await segmentPdf(buf, range, signal), fileName)
}

function fromSegments(p: PdfSegments, fileName: string): IngestResult {
  const kind: DocKind = p.kind === 'sop-ap' ? 'sop-ap' : 'prosa'
  const prefix = kind === 'sop-ap' ? 'R' : 'S'
  const segments: Segment[] = p.segments
    .filter((s) => clean(s.text))
    .map((s, i) => ({
      id: `${prefix}${i + 1}`,
      text: clean(s.text),
      actor: s.actor ? clean(s.actor) : undefined,
      kelengkapan: s.kelengkapan ? clean(s.kelengkapan) : undefined,
      waktu: s.waktu ? clean(s.waktu) : undefined,
      output: s.output ? clean(s.output) : undefined,
    }))
  return {
    fileName,
    kind,
    kindLabel: KIND_LABEL[kind],
    title: clean(p.title) || 'SOP',
    identity: p.identity ?? [],
    context: p.context ?? '',
    segments,
    log: [{ stage: 'Membaca dokumen', detail: p.note ?? 'Dibaca AI' }],
  }
}

export async function ingestFile(buf: Buffer, fileName: string, range?: PageRange, signal?: AbortSignal): Promise<IngestResult> {
  const ext = fileName.toLowerCase().split('.').pop()
  if (ext === 'docx') {
    const d = await docxText(buf)
    const r = await aiFirst(d.text, fileName, () => ingestText(d.text, fileName, d.title || undefined), signal)
    return d.title ? { ...r, title: d.title } : r
  }
  if (ext === 'pdf') return ingestPdf(buf, fileName, range, signal)
  if (ext === 'txt' || ext === 'md') return aiFirst(buf.toString('utf8'), fileName, () => ingestText(buf.toString('utf8'), fileName), signal)
  throw new Error('Format belum didukung. Gunakan .docx, .pdf, atau .txt.')
}

export interface PdfSection {
  title: string
  from: number
  to: number
  count: number
}

// Dokumen panjang sering berisi banyak prosedur (mis. diulang per unit); pengguna memilih satu agar AI hanya membaca halamannya.
export async function pdfSections(buf: Buffer): Promise<{ pages: number; sections: PdfSection[] }> {
  const { text } = await extractText(new Uint8Array(buf), { mergePages: false })
  const pages = Array.isArray(text) ? text : [text]
  const tables: { title: string; page: number }[] = []
  const named: { title: string; page: number }[] = []
  const heads: { title: string; page: number }[] = []
  pages.forEach((t, i) => {
    const uraian = t.match(/^\s*URAIAN PROSEDUR(?:\s+PEMROSESAN)?\s+(.{4,140})$/im)
    if (uraian) tables.push({ title: clean(uraian[1]), page: i + 1 })
    const nama = t.replace(/\s+/g, ' ').match(/Nama\s+SOP\s*:?\s*(.{4,140}?)\s+(?:Dasar Hukum|Kualifikasi Pelaksana)/i)
    if (nama) named.push({ title: clean(nama[1]), page: i + 1 })
    for (const line of t.split('\n')) {
      const m = line.trim().match(/^(?:[A-Z]|\d{1,2})?[.)]?\s*((?:Prosedur|PROSEDUR)\s+[A-Za-z][^•]{6,110})$/)
      if (m && !/\s[–-]\s/.test(m[1]) && !/unit pelayanan|staff/i.test(m[1])) heads.push({ title: clean(m[1]), page: i + 1 })
    }
  })
  const best = [tables, named].find((x) => x.length > 1)
  if (best) heads.splice(0, heads.length, ...best)
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const sections: PdfSection[] = []
  const spans = heads.map((h, i) => (heads.slice(i + 1).find((x) => x.page > h.page)?.page ?? h.page + 1) - h.page).sort((a, b) => a - b)
  const maxSpan = Math.max(3, 2 * (spans[spans.length >> 1] ?? 1))
  heads.forEach((h, i) => {
    const next = heads.slice(i + 1).find((x) => x.page > h.page)
    const to = Math.min(h.page + maxSpan - 1, Math.max(h.page, (next?.page ?? pages.length + 1) - 1))
    const dup = sections.find((s) => key(s.title) === key(h.title))
    if (dup) dup.count++
    else sections.push({ title: h.title, from: h.page, to, count: 1 })
  })
  return { pages: pages.length, sections: sections.length > 1 ? sections : [] }
}

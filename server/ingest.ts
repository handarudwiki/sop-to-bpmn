// Tahap 1 (Ingest): teks / .txt / .docx / .pdf → Segment[] bernomor stabil (S1.. untuk prosa, R1.. untuk baris SOP AP).
import mammoth from 'mammoth'
import type { IngestResult } from '../shared/api'
import type { DocKind, Segment } from '../shared/types'
import { segmentPdf } from './gemini'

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
export async function ingestDocx(buf: Buffer, fileName: string): Promise<IngestResult> {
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
  const r = ingestText(out.join('\n'), fileName, title || undefined)
  return r
}

export async function ingestPdf(buf: Buffer, fileName: string): Promise<IngestResult> {
  const p = await segmentPdf(buf)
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
    log: [{ stage: 'Membaca dokumen', detail: 'PDF dibaca Gemini dan disalin per baris/kalimat' }],
  }
}

export async function ingestFile(buf: Buffer, fileName: string): Promise<IngestResult> {
  const ext = fileName.toLowerCase().split('.').pop()
  if (ext === 'docx') return ingestDocx(buf, fileName)
  if (ext === 'pdf') return ingestPdf(buf, fileName)
  if (ext === 'txt' || ext === 'md') return ingestText(buf.toString('utf8'), fileName)
  throw new Error('Format belum didukung. Gunakan .docx, .pdf, atau .txt.')
}

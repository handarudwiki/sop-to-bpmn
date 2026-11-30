// Pembacaan dokumen pendukung (regulasi internal, struktur organisasi) menjadi teks, atau berkas mentah (gambar) untuk model yang mendukung gambar.
import mammoth from 'mammoth'
import { extractText } from 'unpdf'

export type DocInput = { text: string } | { inline: { mimeType: string; data: Buffer } }

const IMAGE: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }

/**
 * .docx/.txt/.md → teks. .pdf → teks bila punya lapisan teks, selain itu PDF mentah (hasil pindai).
 * Gambar hanya diterima bila `images` true (bagan organisasi).
 */
export async function readDoc(buf: Buffer, fileName: string, opts: { images?: boolean } = {}): Promise<DocInput> {
  const ext = fileName.toLowerCase().split('.').pop() ?? ''
  if (ext === 'docx') return { text: (await mammoth.extractRawText({ buffer: buf })).value }
  if (ext === 'pdf') {
    const { text } = await extractText(new Uint8Array(buf), { mergePages: true })
    return text.replace(/\s+/g, '').length < 200 ? { inline: { mimeType: 'application/pdf', data: buf } } : { text }
  }
  if (ext === 'txt' || ext === 'md' || ext === 'csv') return { text: buf.toString('utf8') }
  if (opts.images && IMAGE[ext]) return { inline: { mimeType: IMAGE[ext], data: buf } }
  throw new Error(`Format belum didukung. Gunakan .docx, .pdf, .txt${opts.images ? ', .csv, atau gambar (.png/.jpg)' : ''}.`)
}

export const cleanText = (t: string) => t.replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim()

/** Bagian pesan LLM untuk dokumen ini. */
export function docParts(doc: DocInput, fileName: string, instruction: string) {
  return 'text' in doc
    ? [{ text: `Nama file: ${fileName}\n\n${cleanText(doc.text)}` }]
    : [{ inlineData: { mimeType: doc.inline.mimeType, data: doc.inline.data.toString('base64') } }, { text: instruction }]
}

import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { pdfSections } from '../server/ingest'
import { parseSopApPdf } from '../server/pdfTable'

const r = await parseSopApPdf(readFileSync('public/examples/sop-ap-surat-keterangan.pdf'))
assert.ok(r, 'tabel SOP AP contoh harus terbaca dari tata letak')
assert.equal(r.title, 'Penerbitan Surat Keterangan')
assert.deepEqual(
  r.segments.map((s) => s.actor),
  ['Petugas Loket', 'Kasubbag Umum', 'Petugas Loket', 'Kasubbag Umum', 'Kepala Dinas', 'Petugas Loket'],
)
assert.deepEqual(
  r.segments.map((s) => s.waktu),
  ['15 menit', '30 menit', '1 jam', '30 menit', '1 hari', '15 menit'],
)
assert.equal(r.segments[0].kelengkapan, 'Formulir permohonan, fotokopi KTP')
assert.ok(r.identity.some((i) => i.label === 'Nomor SOP'))

const messy = 'testdata/sop/A15-bogor-kenaikan-pangkat/A15-kenaikan-pangkat-bapperida-bogor-2024.pdf'
if (existsSync(messy)) assert.equal(await parseSopApPdf(readFileSync(messy)), null, 'tabel rumit harus jatuh ke jalur AI, bukan terbaca kacau')
const perwali = 'testdata/sop/A10-mojokerto-46-sop-dpmptsp/A10-perwali-mojokerto-89-2022-sop-dpmptsp.pdf'
if (existsSync(perwali)) {
  const { sections } = await pdfSections(readFileSync(perwali))
  assert.equal(sections.length, 46, 'setiap tabel "Uraian Prosedur" di Perwali jadi satu prosedur')
  assert.deepEqual(sections[2], { title: 'SURAT IZIN PENYELENGGARAAN REKLAME INSIDENTIL', from: 106, to: 106, count: 1 })
  assert.ok(sections.every((s) => s.to - s.from < 6), 'prosedur terakhir tidak boleh menelan sisa dokumen')
}
console.log('check-pdf: ok')

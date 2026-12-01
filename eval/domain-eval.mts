// Akurasi deteksi lensa domain atas SOP di pustaka, dibanding label tangan per berkas sumber.
// Pakai: npx tsx --tsconfig tsconfig.app.json eval/domain-eval.mts
import { detectDomain } from '../shared/domain'
import { rate } from './stats'

const API = process.env.API || 'http://localhost:8787'
const realFetch = globalThis.fetch
globalThis.fetch = ((u: RequestInfo | URL, o?: RequestInit) => realFetch(typeof u === 'string' && u.startsWith('/') ? API + u : u, o)) as typeof fetch
const { listSops } = await import('../src/lib/api.ts')

const LABEL: [RegExp, string][] = [
  [/kredit|umkm/i, 'bank'],
  [/change-request|rilis/i, 'software'],
  [/pengadaan|pemilihan|penyedia/i, 'pengadaan'],
  [/pencairan|anggaran|keuangan|belanja/i, 'keuangan'],
  [/rekam-medis|puskesmas/i, 'kesehatan'],
  [/pangkat|tunjangan|beasiswa/i, 'sdm'],
  [/dpmptsp|perwali|surat-keterangan|sop-ap|kk|ktp|adminduk|dukcapil/i, 'publik'],
]
const sops = await listSops()
const rows = sops.map((s: { title: string; fileName: string; summary: { basis: string[] } }) => {
  const want = LABEL.find(([re]) => re.test(s.fileName))?.[1] ?? '?'
  const got = detectDomain(`${s.title} ${s.fileName} ${s.summary.basis.join(' ')}`).pack.id
  return { title: s.title, file: s.fileName, want, got }
})
const known = rows.filter((r) => r.want !== '?')
console.log(`| Deteksi lensa domain benar | ${rate(known.filter((r) => r.want === r.got).length, known.length)} |`)
for (const r of rows) console.log(`${r.want === r.got ? 'ok ' : 'X  '} ${r.want.padEnd(10)} ${r.got.padEnd(10)} ${r.title.slice(0, 60)} · ${r.file}`)

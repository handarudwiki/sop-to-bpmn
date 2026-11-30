// Pemeriksaan lapisan kendali (pemisahan tugas). Jalankan: npm run check:controls (butuh bun).
import assert from 'node:assert/strict'
import { scenarios } from '../src/data/scenarios'
import { buildGraph } from '../src/lib/graph'
import { classify } from '../src/lib/controls/sod'
import { runControls, withDecisions } from '../src/lib/controls'

// Klasifikasi kata kerja SOP → kelas fungsi.
assert.equal(classify('Lakukan Penilaian Kredit'), 'VER')
assert.equal(classify('Beri Persetujuan Kredit'), 'OTR')
assert.equal(classify('Tandatangani Surat'), 'OTR')
assert.equal(classify('Verifikasi Berkas Permohonan'), 'VER')
assert.equal(classify('Susun Konsep Surat'), 'INI')
assert.equal(classify('Bayar Tagihan Vendor'), 'KUS')
assert.equal(classify('Daftarkan Vendor Baru'), 'MDV')
assert.equal(classify('Teruskan untuk Persetujuan'), null) // meneruskan bukan menyetujui
assert.equal(classify('Kembalikan Berkas ke Pemohon'), null)

const kredit = scenarios.find((s) => s.id === 'kredit')!
const sopAp = scenarios.find((s) => s.id === 'sop-ap')!
const answers = (s: typeof kredit, pick: Record<string, string> = {}) =>
  Object.fromEntries(s.questions.map((q) => [q.id, pick[q.id] ?? q.options[0].id]))
const sod = (fs: ReturnType<typeof runControls>) => fs.filter((f) => f.checker === 'sod')

{
  // Penyetuju = analis yang menilai → temuan S09 berdasar aturan, dengan sumber dan dasar.
  const g = buildGraph(kredit, answers(kredit, { q3: 'c' }))
  const fs = sod(runControls(kredit, g))
  assert.equal(fs.length, 1)
  const f = fs[0]
  assert.equal(f.rule, 'S09')
  assert.deepEqual([...f.nodes].sort(), ['n_nilai', 'n_setujui'])
  assert.deepEqual(f.lanes, ['l_analis'])
  assert.equal(f.certainty, 'aturan')
  assert.ok(f.refs.includes('S4') && f.refs.includes('S5'))
  assert.ok(f.basis.some((b) => b.reg.includes('SEOJK 35/2017')))
  assert.equal(f.options.length, 3)

  // Opsi "pisahkan" memindahkan persetujuan ke jabatan lain → temuan hilang, keputusan tercatat.
  const split = f.options[0]
  const r = withDecisions(kredit, g, { [f.id]: { option: split.id, at: '2026-11-30T16:00:00Z' } })
  assert.equal(sod(r.open).length, 0)
  assert.equal(r.decided.length, 1)
  const moved = r.graph.nodes.find((n) => n.id === 'n_setujui')!
  assert.notEqual(moved.lane, 'l_analis')
  assert.ok(r.graph.lanes.some((l) => l.id === moved.lane && /Kepala|Komite/.test(l.role)))

  // Opsi "terima dengan kontrol kompensasi" tidak mengubah graf, tetapi menutup temuan.
  const acc = withDecisions(kredit, g, { [f.id]: { option: f.options[2].id, reason: 'Plafon < Rp50 jt', at: '2026-11-30T16:00:00Z' } })
  assert.equal(sod(acc.open).length, 0)
  assert.equal(acc.graph.nodes.find((n) => n.id === 'n_setujui')!.lane, 'l_analis')
}

{
  // Penyetuju jabatan lain → tidak ada temuan.
  assert.equal(sod(runControls(kredit, buildGraph(kredit, answers(kredit)))).length, 0)
  assert.equal(sod(runControls(kredit, buildGraph(kredit, answers(kredit, { q3: 'b' })))).length, 0)
  // SOP AP (verifikasi + paraf di Kasubbag, objek berbeda) → tidak ada positif palsu.
  assert.equal(sod(runControls(sopAp, buildGraph(sopAp, answers(sopAp)))).length, 0)
}

console.log('check-controls: ok')

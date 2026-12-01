import assert from 'node:assert/strict'
import { scenarios } from '../src/data/scenarios'
import { buildGraph } from '../src/lib/graph'
import { classify } from '../src/lib/controls/sod'
import { runControls, withDecisions } from '../src/lib/controls'
import { classifyField, pdpMap } from '../src/lib/controls/pdp'
import { branchCoverage, testPaths } from '../src/lib/testcases'
import { traceMatrix } from '../src/lib/evidence'
import { checkLogic } from '../src/lib/controls/logic'
import { DEMO_ORG } from '../src/data/alurkerja'
import { preflight } from '../src/lib/preflight'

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

  const split = f.options[0]
  const r = withDecisions(kredit, g, { [f.id]: { option: split.id, at: '2026-11-30T16:00:00Z' } })
  assert.equal(sod(r.open).length, 0)
  assert.equal(r.decided.length, 1)
  const moved = r.graph.nodes.find((n) => n.id === 'n_setujui')!
  assert.notEqual(moved.lane, 'l_analis')
  assert.ok(r.graph.lanes.some((l) => l.id === moved.lane && /Kepala|Komite/.test(l.role)))

  const acc = withDecisions(kredit, g, { [f.id]: { option: f.options[2].id, reason: 'Plafon < Rp50 jt', at: '2026-11-30T16:00:00Z' } })
  assert.equal(sod(acc.open).length, 0)
  assert.equal(acc.graph.nodes.find((n) => n.id === 'n_setujui')!.lane, 'l_analis')
}

{
  assert.equal(sod(runControls(kredit, buildGraph(kredit, answers(kredit)))).length, 0)
  assert.equal(sod(runControls(kredit, buildGraph(kredit, answers(kredit, { q3: 'b' })))).length, 0)
  assert.equal(sod(runControls(sopAp, buildGraph(sopAp, answers(sopAp)))).length, 0)
}

{
  assert.equal(classifyField({ name: 'fotokopi_ktp', label: 'Fotokopi KTP' })?.cat, 'umum')
  assert.equal(classifyField({ name: 'slip_gaji', label: 'Slip gaji 3 bulan' })?.cat, 'spesifik')
  assert.equal(classifyField({ name: 'surat_dokter', label: 'Surat keterangan dokter' })?.jenis, 'kesehatan')
  assert.equal(classifyField({ name: 'instansi', label: 'Kementerian Agama' }), null)
  assert.equal(classifyField({ name: 'surat_keterangan', label: 'Surat keterangan', type: 'INPUT_FILE_UPLOAD' }), null)
  assert.equal(classifyField({ name: 'catatan_penilaian', label: 'Catatan penilaian', type: 'INPUT_TEXTAREA' })?.cat, 'bebas')
  const g = buildGraph(sopAp, answers(sopAp))
  const pdp = runControls(sopAp, g).filter((f) => f.checker === 'pdp')
  assert.deepEqual(pdp.map((f) => f.id), ['PDP-M:fotokopi_ktp'])
  assert.ok(pdpMap(g).some((r) => r.field.name === 'fotokopi_ktp' && r.lanes.includes('Petugas Pelayanan')))
}

{
  const g = buildGraph(kredit, answers(kredit))
  const paths = testPaths(g)
  assert.ok(paths.length >= 3)
  assert.ok(paths.every((p) => p.complete))
  assert.ok(paths.some((p) => p.kind === 'revisi') && paths.some((p) => p.kind === 'ditolak'))
  assert.equal(branchCoverage(g, paths), 100)
  assert.ok(testPaths(buildGraph(kredit, {})).some((p) => p.kind === 'menunggu'))
}

{
  const a = answers(kredit)
  const rows = traceMatrix(kredit, buildGraph(kredit, a), a, [])
  assert.equal(rows.length, kredit.segments.length)
  assert.ok(rows.find((r) => r.ref === 'S5')!.decisions.some((d) => d.startsWith('P3')))
  assert.ok(rows.every((r) => r.elements.length > 0))
}

console.log('check-controls: ok')

{
  const logicErrors = (g: ReturnType<typeof buildGraph>) => checkLogic(g).filter((i) => i.level === 'error')
  for (const s of [kredit, sopAp]) assert.deepEqual(logicErrors(buildGraph(s, answers(s))), [], `${s.id}: tanpa masalah logika`)
  const base = buildGraph(sopAp, answers(sopAp))

  const toEnd = base.edges.find((e) => base.nodes.find((n) => n.id === e.to)?.kind === 'end')!
  const deadEnd = { ...base, edges: base.edges.filter((e) => e !== toEnd) }
  assert.ok(logicErrors(deadEnd).some((i) => i.text.includes('tidak ada jalan ke akhir')), 'mutan: jalan keluar dihapus')

  const condEdge = base.edges.find((e) => e.cond)!
  const typo = { ...base, edges: base.edges.map((e) => (e === condEdge ? { ...e, cond: { ...e.cond!, value: `${e.cond!.value}x` } } : e)) }
  assert.ok(logicErrors(typo).some((i) => i.text.includes('tidak ada di pilihan field')), 'mutan: salah ketik nilai')

  const field = condEdge.cond!.field
  const writer = base.nodes.find((n) => n.form?.some((f) => f.name === field && !f.readonly))!
  const end = base.nodes.find((n) => n.kind === 'end')!
  const moved = {
    ...base,
    nodes: base.nodes.map((n) =>
      n.id === writer.id ? { ...n, form: n.form!.filter((f) => f.name !== field) } : n.id === end.id ? { ...n, form: writer.form!.filter((f) => f.name === field) } : n,
    ),
  }
  assert.ok(logicErrors(moved).some((i) => i.text.includes('belum tentu terisi')), 'mutan: field dipindah setelah gateway')

  const gw = base.nodes.find((n) => n.id === condEdge.from)!
  const others = base.edges.filter((e) => e.from === gw.id && e !== condEdge)
  const dup = { ...base, edges: base.edges.map((e) => (others.includes(e) ? { ...e, cond: { ...condEdge.cond! }, isDefault: false } : e)) }
  assert.ok(logicErrors(dup).some((i) => i.text.includes('tidak eksklusif')), 'mutan: dua cabang kondisi sama')
}
console.log('check-logic: ok')

{
  const g = buildGraph(kredit, answers(kredit))
  const jab = runControls(kredit, g, undefined, DEMO_ORG).filter((f) => f.checker === 'jabatan')
  const unbound = preflight(kredit, g, DEMO_ORG).filter((i) => i.text.includes('belum terhubung'))
  assert.ok(jab.length > 0 && jab.length === unbound.length, 'tiap lane tanpa jabatan AlurKerja jadi satu keputusan di antrean')
  for (const f of jab) {
    assert.equal(f.level, 'block')
    assert.deepEqual(f.options.map((o) => o.label).sort(), DEMO_ORG.roles.map((r) => r.name).sort(), 'pilihan = jabatan di Struktur Organisasi')
  }
  const all = Object.fromEntries(jab.map((f) => [f.id, { option: f.options[0].id, at: '2026-12-01T11:00:00Z' }]))
  const r = withDecisions(kredit, g, all, undefined, DEMO_ORG)
  assert.equal(r.open.filter((f) => f.checker === 'jabatan').length, 0)
  assert.equal(r.decided.filter((d) => d.finding.checker === 'jabatan').length, jab.length, 'pemetaan tercatat sebagai keputusan')
  assert.equal(preflight(kredit, r.graph, DEMO_ORG).filter((i) => i.text.includes('belum terhubung')).length, 0, 'setelah dipetakan, lane punya penerima tugas')
  assert.equal(runControls(kredit, g).filter((f) => f.checker === 'jabatan').length, 0, 'tanpa struktur organisasi tidak ada keputusan jabatan')
}

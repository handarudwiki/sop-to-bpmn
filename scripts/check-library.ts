import assert from 'node:assert/strict'
import { scenarios } from '../src/data/scenarios'
import { DEMO_ORG } from '../src/data/alurkerja'
import { buildGraph } from '../src/lib/graph'
import { runControls } from '../src/lib/controls'
import { computeSummary } from '../src/lib/sops'
import { gatesOf, GATE_NAMES, statusOf } from '../shared/sop'
import { cites, IMPACT_RULES } from '../src/data/portfolio'

const s = scenarios.find((x) => x.id === 'sop-ap')!
const fresh = computeSummary(s, buildGraph(s, {}), {}, {}, DEMO_ORG)
assert.equal(fresh.questions, s.questions.length)
assert.equal(fresh.openQuestions, s.questions.length, 'tanpa jawaban semua pertanyaan masih terbuka')
assert.equal(fresh.gates[1], 'bad', 'jalur belum berakhir memblokir gerbang logika')
assert.equal(statusOf(fresh, null), 'perlu-keputusan')
assert.ok(fresh.stats.tasks > 0 && fresh.stats.tracedPct > 0)

const answers = Object.fromEntries(s.questions.map((q) => [q.id, q.options[0].id]))
const g = buildGraph(s, answers)
const decisions = Object.fromEntries(runControls(s, g).map((f) => [f.id, { option: f.options[0].id, reason: 'uji', at: '2026-12-01T00:00:00Z' }]))
const done = computeSummary(s, g, answers, decisions, DEMO_ORG)
assert.equal(done.openQuestions, 0)
assert.equal(done.findings.length, 0, 'temuan yang sudah diputuskan tidak dihitung terbuka')
assert.equal(done.gates[1], 'ok')
assert.equal(done.gates[2], 'ok')

const kredit = scenarios.find((x) => x.id === 'kredit')!
const kAnswers = { ...Object.fromEntries(kredit.questions.map((q) => [q.id, q.options[0].id])), q3: 'c' }
const k = computeSummary(kredit, buildGraph(kredit, kAnswers), kAnswers, {}, DEMO_ORG)
assert.ok(k.findings.length > 0, 'skenario kredit punya temuan pemisahan tugas')
assert.equal(k.gates[2], 'warn')
assert.ok(k.findings.every((f) => f.title && f.rule && f.checker))
assert.equal(fresh.gates.length, 6, 'ringkasan memuat 6 gerbang seperti di Review')
assert.deepEqual([fresh.gates[3], fresh.gates[4]], ['na', 'na'], 'Kepatuhan dan Efisiensi belum diperiksa')
const audited = computeSummary(s, g, answers, decisions, DEMO_ORG, undefined, [], { kepatuhan: ['warn', '2 perlu keputusan'], efisiensi: ['ok', 'Tidak ada pemborosan'] })
assert.deepEqual([audited.gates[3], audited.gates[4]], ['warn', 'ok'])
assert.equal(audited.gateNotes[3], '2 perlu keputusan')
assert.equal(GATE_NAMES.length, 6)
const old = { ...done, gates: ['ok', 'bad', 'warn', 'ok'], gateNotes: ['a', 'b', 'c', 'd'] } as unknown as typeof done
assert.deepEqual(gatesOf(old).map((x) => x.state), ['ok', 'bad', 'warn', 'na', 'na', 'ok'], 'ringkasan lama (4 gerbang) tetap terbaca')
assert.equal(statusOf({ ...done, pending: 0, gates: ['ok', 'ok', 'ok', 'na', 'na', 'ok'] }, null), 'siap', 'siap kirim mengikuti tombol Kirim: tidak ada yang menahan')
assert.ok(cites('Permenpan RB No. 35 Tahun 2012', 'PermenPAN-RB 35/2012'))
assert.ok(cites('Peraturan Menteri Keuangan Nomor 62 Tahun 2023 tentang Perencanaan Anggaran', 'PMK 62/2023'))
assert.ok(cites('POJK Nomor 18/POJK.03/2016', 'POJK 18/POJK.03/2016'))
assert.ok(cites('Kebijakan PD-KRD-01 tentang kredit', 'PD-KRD-01'))
assert.ok(!cites('UU No. 8 Tahun 2010', 'POJK 8/2023'), 'tahun berbeda bukan rujukan yang sama')
assert.ok(!cites('PP 60 Tahun 2008', 'PermenPAN-RB 35/2012'))
assert.ok(!cites('Perda 135 Tahun 2012', 'PermenPAN-RB 35/2012'), 'nomor harus utuh')
assert.ok(IMPACT_RULES.every((r) => cites(r.code, r.code)))
{
  const { humanTitle } = await import('../src/lib/sops')
  assert.equal(humanTitle('pengelolaan_change_request_dan_rilis_aplikasi'), 'Pengelolaan change request dan rilis aplikasi', 'nama proses berbentuk ID dijadikan judul')
  assert.equal(humanTitle('Penerbitan Surat Keterangan'), 'Penerbitan Surat Keterangan', 'judul biasa tidak diubah')
}
console.log('check-library: ok')

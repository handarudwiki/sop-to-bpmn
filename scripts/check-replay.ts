import assert from 'node:assert/strict'
import { fingerprint, replayPlan, type Replay } from '../server/replay'

const segments = [
  { id: 'R1', text: 'Petugas menerima berkas' },
  { id: 'R2', text: 'Kepala Dinas menandatangani' },
]
const extraction = {
  fileName: 'sop.docx',
  kind: 'sop-ap',
  segments,
  attempts: 3,
  errors: ['satu error'],
  draft: { dataObjects: [{}], dataStores: [], messages: [{}, {}], annotations: [] },
  log: [
    { stage: 'Membaca dokumen', detail: '2 baris dinomori R1–R2' },
    { stage: 'Ekstraksi proses', detail: '2 aktor internal' },
    { stage: 'Validasi struktur', detail: '1 error tersisa setelah 3 percobaan' },
    { stage: 'Pemetaan jabatan', detail: 'Nama aktor sudah sama dengan jabatan' },
    { stage: 'Kompilasi BPMN', detail: 'BPMN 2.0 + DI · 9 elemen' },
    { stage: 'BPMN Linter', detail: 'Lolos semua aturan bpmn.id/rules' },
  ],
} as unknown as Replay['extraction']

const plan = replayPlan(extraction)
const total = plan.reduce((a, s) => a + s.waitMs, 0)
assert.equal(total, 90_000, 'total putar ulang 1,5 menit')
const order = [...new Set(plan.map((s) => s.event.stage))]
assert.deepEqual(order, ['Ekstraksi proses', 'Validasi struktur', 'Data & artifact', 'Pemetaan jabatan', 'Kompilasi BPMN', 'BPMN Linter'], 'urutan tahap sama dengan UI')
assert.ok(plan.some((s) => s.event.detail === 'Percobaan 3: memperbaiki bagian yang belum valid'), 'percobaan ulang ikut diputar sesuai jumlah percobaan asli')
const val = plan.filter((s) => s.event.stage === 'Validasi struktur').at(-1)!
assert.equal(val.event.status, 'error', 'error validator asli tetap tampil sebagai error')
assert.equal(plan.find((s) => s.event.stage === 'Data & artifact' && s.event.status === 'done')!.event.detail, '1 data · 2 message flow · 0 anotasi')
assert.equal(plan.at(-1)!.event.detail, 'Lolos semua aturan bpmn.id/rules', 'rincian diambil dari log ekstraksi asli')

assert.equal(fingerprint({ fileName: 'sop.docx', segments }), fingerprint({ fileName: 'sop.docx', segments: segments.map((s) => ({ ...s })) }))
assert.notEqual(fingerprint({ fileName: 'sop.docx', segments }), fingerprint({ fileName: 'sop.docx', segments: [segments[0]] }), 'file lain tidak cocok')
console.log('check-replay: ok')

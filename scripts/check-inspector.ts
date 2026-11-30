// Uji detektor SOP Gap & Redundancy Inspector tanpa LLM: IR → compiler → graph → metrik + detektor.
// SOP "berantakan" wajib memicu setiap pola; SOP "bersih" tidak boleh memicu pola redundan/tidak efisien/ambigu.
// Pakai: npx tsx scripts/check-inspector.ts
import type { FlowElementIR, ProcessDraft } from '../shared/ir'
import { PATTERN_LABEL, type InspectPattern } from '../shared/inspector'
import { compileDraft } from '../server/compile'
import { buildModel, computeMetrics, computeSaving, detect, parseSla } from '../server/inspector'

const R = (...x: string[]) => x
const seg = (id: string, text: string) => ({ id, text })
const task = (id: string, name: string, actorId: string, extra: Partial<FlowElementIR> = {}): FlowElementIR => ({ kind: 'task', id, name, actorId, taskType: 'user', sourceRefs: R('S1'), ...extra })

const actors: ProcessDraft['actors'] = [
  { id: 'cs', name: 'Customer Service', external: false, sourceRefs: R('S1') },
  { id: 'an', name: 'Analis Kredit', external: false, sourceRefs: R('S2') },
  { id: 'ks', name: 'Kepala Seksi', external: false, sourceRefs: R('S4') },
  { id: 'kc', name: 'Kepala Cabang', external: false, sourceRefs: R('S5') },
  { id: 'nas', name: 'Nasabah', external: true, sourceRefs: R('S1') },
]

const messySegs = [
  seg('S1', 'Customer Service menerima berkas permohonan kredit dan memverifikasi berkas permohonan dalam 15 menit.'),
  seg('S2', 'Analis Kredit memverifikasi ulang berkas permohonan, lalu meminta Customer Service melengkapi data.'),
  seg('S3', 'Customer Service melengkapi data nasabah dan segera meneruskan ke pihak terkait.'),
  seg('S4', 'Kepala Seksi menyetujui permohonan kredit.'),
  seg('S5', 'Kepala Cabang menyetujui permohonan kredit, dll.'),
  seg('S6', 'Customer Service mencetak surat persetujuan dan menyerahkannya.'),
  seg('S7', 'Jika berkas tidak lengkap, permohonan dikembalikan ke Customer Service untuk dilengkapi.'),
  seg('S8', 'Jika tidak disetujui, permohonan ditolak.'),
]
const messy: ProcessDraft = {
  name: 'Pengajuan Kredit (berantakan)',
  actors,
  start: { id: 'st', name: 'Permohonan Diterima', actorId: 'cs', trigger: 'none', inputs: [{ name: 'nama_pemohon', label: 'Nama Pemohon', type: 'text', required: true, sourceRefs: R('S1') }], sourceRefs: R('S1') },
  flow: [
    task('t_ver1', 'Verifikasi Berkas Permohonan', 'cs', { sla: '15 menit', sourceRefs: R('S1'), inputs: [{ name: 'lengkap', label: 'Lengkap?', type: 'select', required: true, options: ['ya', 'tidak'], sourceRefs: R('S1') }] }),
    {
      kind: 'gateway',
      id: 'g_lengkap',
      name: 'Berkas Lengkap?',
      actorId: 'cs',
      gatewayType: 'xor',
      sourceRefs: R('S7'),
      branches: [
        { label: 'Tidak', condition: { field: 'lengkap', op: 'eq', value: 'tidak' }, sourceRefs: R('S7'), path: [task('t_lengkapi0', 'Minta Kelengkapan Berkas', 'cs', { sourceRefs: R('S7') })], next: 't_ver1' },
        { label: 'Ya', isDefault: true, sourceRefs: R('S7'), path: [] },
      ],
    },
    task('t_ver2', 'Verifikasi Ulang Berkas Permohonan', 'an', { sourceRefs: R('S2') }),
    task('t_lengkapi', 'Lengkapi Data Nasabah', 'cs', { sourceRefs: R('S3'), inputs: [{ name: 'nama_pemohon', label: 'Nama Pemohon', type: 'text', required: true, sourceRefs: R('S3') }] }),
    task('t_analisis', 'Analisis Kelayakan Kredit', 'an', { sourceRefs: R('S2'), sla: '1 hari kerja' }),
    task('t_setuju1', 'Setujui Permohonan Kredit', 'ks', { sourceRefs: R('S4'), sla: '2 jam', inputs: [{ name: 'keputusan_ks', label: 'Keputusan', type: 'select', required: true, options: ['setuju', 'tolak'], sourceRefs: R('S4') }] }),
    task('t_setuju2', 'Setujui Permohonan Kredit Akhir', 'kc', { sourceRefs: R('S5'), sla: '1 hari kerja', inputs: [{ name: 'keputusan', label: 'Keputusan', type: 'select', required: true, options: ['setuju', 'tolak'], sourceRefs: R('S5') }] }),
    {
      kind: 'gateway',
      id: 'g_setuju',
      name: 'Disetujui?',
      actorId: 'kc',
      gatewayType: 'xor',
      sourceRefs: R('S8'),
      branches: [
        { label: 'Tidak', condition: { field: 'keputusan', op: 'eq', value: 'tolak' }, sourceRefs: R('S8'), path: [{ kind: 'end', id: 'e_tolak', name: 'Permohonan Ditolak', sourceRefs: R('S8') }] },
        { label: 'Ya', isDefault: true, sourceRefs: R('S8'), path: [] },
      ],
    },
    task('t_cetak', 'Cetak Surat Persetujuan', 'cs', { taskType: 'manual', sourceRefs: R('S6') }),
    { kind: 'end', id: 'e_ok', name: 'Kredit Disetujui', sourceRefs: R('S6') },
  ],
  questions: [],
}

const cleanSegs = [
  seg('S1', 'Customer Service menerima permohonan dan memeriksa kelengkapan dokumen dalam 15 menit.'),
  seg('S2', 'Analis Kredit menilai kelayakan kredit dalam 1 hari kerja.'),
  seg('S3', 'Kepala Cabang memutuskan permohonan dalam 2 jam.'),
  seg('S4', 'Customer Service mengirim pemberitahuan hasil kepada nasabah melalui email.'),
]
const clean: ProcessDraft = {
  name: 'Pengajuan Kredit (bersih)',
  actors: actors.filter((a) => a.id !== 'ks'),
  start: { id: 'st', name: 'Permohonan Diterima', actorId: 'cs', trigger: 'none', sourceRefs: R('S1') },
  flow: [
    task('t_cek', 'Periksa Kelengkapan Dokumen', 'cs', { sla: '15 menit', sourceRefs: R('S1') }),
    task('t_nilai', 'Nilai Kelayakan Kredit', 'an', { sla: '1 hari kerja', sourceRefs: R('S2') }),
    task('t_putus', 'Putuskan Permohonan', 'kc', { sla: '2 jam', sourceRefs: R('S3'), inputs: [{ name: 'keputusan', label: 'Keputusan', type: 'select', required: true, options: ['setuju', 'tolak'], sourceRefs: R('S3') }] }),
    task('t_kirim', 'Kirim Pemberitahuan Hasil', 'cs', { taskType: 'send', sourceRefs: R('S4') }),
    {
      kind: 'gateway',
      id: 'g_hasil',
      name: 'Disetujui?',
      actorId: 'cs',
      gatewayType: 'xor',
      sourceRefs: R('S3'),
      branches: [
        { label: 'Tidak', condition: { field: 'keputusan', op: 'eq', value: 'tolak' }, sourceRefs: R('S3'), path: [{ kind: 'end', id: 'e_tolak', name: 'Permohonan Ditolak', sourceRefs: R('S4') }] },
        { label: 'Ya', isDefault: true, sourceRefs: R('S3'), path: [{ kind: 'end', id: 'e_ok', name: 'Kredit Disetujui', sourceRefs: R('S4') }] },
      ],
    },
  ],
  messages: [{ id: 'm1', from: 't_kirim', to: 'nas', name: 'Pemberitahuan Hasil', sourceRefs: R('S4') }],
  questions: [],
}

let failed = false
const expect = (ok: boolean, msg: string) => {
  console.log(`${ok ? 'ok   ' : 'GAGAL'} ${msg}`)
  failed ||= !ok
}

// SLA
expect(parseSla('15 menit') === 15 && parseSla('1 hari kerja') === 480 && parseSla('2 x 24 jam') === 2880 && parseSla('2 jam') === 120 && parseSla('sesuai jadwal') === null, 'parseSla')

for (const [name, draft, segs] of [
  ['berantakan', messy, messySegs],
  ['bersih', clean, cleanSegs],
] as const) {
  const { graph } = compileDraft(draft, {})
  const m = buildModel(graph)
  const metrics = computeMetrics(m)
  const cands = detect(m, segs)
  console.log(`\n[${name}] metrik:`, JSON.stringify(metrics))
  for (const c of cands) console.log(`  ${c.key} ${c.kind}/${c.pattern} (${c.impact}) ${c.title} · elemen ${c.nodeIds.join(',') || '-'} · hapus ${c.removableIds.join(',') || '-'}`)
  const got = new Set(cands.map((c) => c.pattern))
  // Setiap kandidat wajib punya rujukan yang valid.
  const ids = new Set(m.nodes.map((n) => n.node.id))
  const segIds = new Set(segs.map((s) => s.id))
  expect(cands.every((c) => (c.nodeIds.length || c.refs.length) && c.nodeIds.every((x) => ids.has(x)) && c.removableIds.every((x) => ids.has(x)) && c.refs.every((x) => segIds.has(x))), `[${name}] semua rujukan kandidat valid`)
  if (name === 'berantakan') {
    const want: InspectPattern[] = ['verifikasi_ganda', 'input_ganda', 'persetujuan_berlapis', 'serah_terima_bolak_balik', 'rework', 'kerja_manual', 'istilah_kabur', 'tanpa_batas_waktu', 'penolakan_tanpa_pemberitahuan']
    for (const p of want) expect(got.has(p), `[${name}] terdeteksi: ${PATTERN_LABEL[p]}`)
    const vague = cands.find((c) => c.pattern === 'istilah_kabur' && c.refs.includes('S3'))
    expect(!!vague && /segera/.test(vague.quote ?? '') && /pihak terkait/.test(vague.quote ?? ''), `[${name}] frasa kabur S3 dikutip`)
    expect(metrics.reworkLoops === 1 && metrics.approvals === 2, `[${name}] metrik loop & persetujuan`)
    const s = computeSaving(m, ['t_ver2'])
    expect(s.steps === 1 && s.handoffs === 2, `[${name}] menghapus verifikasi ulang memangkas 1 langkah & 2 serah terima (dapat ${JSON.stringify(s)})`)
    const s2 = computeSaving(m, ['t_setuju2'])
    expect(s2.minutes === 480, `[${name}] menit SLA dari langkah yang dihapus (dapat ${s2.minutes})`)
  } else {
    const noisy = cands.filter((c) => c.kind !== 'celah')
    expect(noisy.length === 0, `[${name}] tidak ada temuan redundan/tidak efisien/ambigu palsu`)
    expect(!got.has('penolakan_tanpa_pemberitahuan'), `[${name}] penolakan yang diberitahukan tidak ditandai`)
  }
}
if (failed) process.exit(1)

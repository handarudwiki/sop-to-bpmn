import assert from 'node:assert/strict'
import { akEventLog, anomaly, formalities, queueVsWork, backtest, clusterReasons, consistency, drift, implicitRules, institutionalMemory, parseCsvLog, recommend, type EventLog } from '../shared/insight'
import { sampleLog } from '../src/data/sampleLog'
import { DOMAINS, detectDomain } from '../shared/domain'
import { analyze, toDmn } from '../src/lib/insights'
import { DEFAULT_CAL, servicePromise, workMinutes } from '../src/lib/promise'
import { matchStandard } from '../server/ak'
import { simulateLog } from '../src/lib/simulate'
import type { Graph } from '../shared/types'

const H = 3600_000
const day = (d: number, h = 9) => Date.UTC(2026, 8, d, h)

{
  const csv = 'case_id,activity,resource,start,end,outcome,note,jenis\nC1,Verifikasi,Ani,2026-09-01 09:00,2026-09-01 10:00,lanjut,,billboard\nC1,Tanda tangan,Budi,2026-09-02 09:00,2026-09-02 11:00,setuju,,billboard\n'
  const r = parseCsvLog(csv, 'uji.csv')
  assert.ok(r.ok)
  if (r.ok) {
    assert.equal(r.log.cases.length, 1)
    assert.equal(r.log.cases[0].events.length, 2)
    assert.equal(r.log.cases[0].attrs.jenis, 'billboard')
    assert.equal(r.log.cases[0].events[1].outcome, 'setuju')
  }
  const bad = parseCsvLog('case_id,activity,start\nC1,X,2026-09-01 09:00\n', 'kurang.csv')
  assert.ok(!bad.ok && bad.errors[0].includes('resource'), 'kolom wajib yang hilang disebut')
  const badDate = parseCsvLog('case_id,activity,resource,start,end\nC1,X,A,kemarin,2026-09-01 10:00\n', 'tgl.csv')
  assert.ok(!badDate.ok && badDate.errors[0].includes('baris 2'), 'tanggal rusak disebut nomor barisnya')
  const quoted = parseCsvLog('case_id,activity,resource,start,end,note\nC1,"Periksa, berkas",A,2026-09-01 09:00,2026-09-01 10:00,"Scan ""KTP"" buram"\n', 'q.csv')
  assert.ok(quoted.ok && quoted.log.cases[0].events[0].activity === 'Periksa, berkas' && quoted.log.cases[0].events[0].note === 'Scan "KTP" buram')
}

{
  const t = (hm: string) => `2026-12-01T${hm}:00+07:00`
  const log = akEventLog(
    'Surat Keterangan · AlurKerja LIVE',
    [
      {
        proc_inst_id: '1652',
        variables: { keperluan: { value: 'pindah domisili' }, nama_pemohon: { value: 'Budi' }, berkas_lengkap: { value: 'ya' }, initiator: { value: 'petugas' }, formulir: { value: '{"type":"file_attachment"}' }, jumlah: { value: '3' } },
        history: [
          { act_name: 'Permohonan Masuk', act_type: 'startEvent', assignee: null, start_time: t('00:50'), end_time: t('00:50'), variable_changes: [] },
          { act_name: 'Verifikasi Berkas', act_type: 'userTask', assignee: 'kasubbag@dinas.test', start_time: t('00:56'), end_time: t('01:01'), sla_target_minutes: 120, variable_changes: [{ name: 'berkas_lengkap', value: 'ya' }] },
          { act_name: 'Paraf Konsep', act_type: 'userTask', assignee: 'kasubbag@dinas.test', start_time: t('01:07'), end_time: t('01:10'), variable_changes: [{ name: 'catatan_s_r4', value: 'Konsep sudah sesuai format naskah dinas.' }] },
        ],
      },
      {
        proc_inst_id: '1672',
        variables: { keperluan: { value: 'usaha' }, berkas_lengkap: { value: 'tidak' } },
        history: [
          { act_name: 'Verifikasi Berkas', act_type: 'userTask', assignee: 'petugas@dinas.test', start_time: t('00:52'), end_time: t('00:58'), variable_changes: [{ name: 'berkas_lengkap', value: 'tidak' }] },
          { act_name: 'Kembalikan Berkas', act_type: 'userTask', assignee: 'petugas@dinas.test', start_time: t('00:58'), end_time: t('00:59'), variable_changes: [{ name: 'alasan_pengembalian', value: 'KTP buram' }] },
          { act_name: 'Perbaiki Berkas', act_type: 'userTask', assignee: null, start_time: t('00:58'), end_time: null, variable_changes: [] },
        ],
      },
      { proc_inst_id: '1700', variables: {}, history: [{ act_name: 'Verifikasi Berkas', act_type: 'userTask', assignee: null, start_time: t('01:00'), end_time: null }] },
      { proc_inst_id: '1752', variables: {}, history: [{ act_name: 'Verifikasi Berkas', act_type: 'userTask', assignee: null, start_time: t('01:00'), end_time: t('01:05'), act_inst_state: 2 }] },
    ],
    { 'kasubbag@dinas.test': 'Hendra Saputra' },
  )
  assert.equal(log.source, 'alurkerja')
  assert.equal(log.cases.length, 2, 'instance tanpa tugas selesai atau yang dibatalkan tidak dihitung')
  const [a, b] = log.cases
  assert.deepEqual(a.events.map((e) => e.activity), ['Verifikasi Berkas', 'Paraf Konsep'], 'hanya userTask yang selesai')
  assert.equal(a.events[0].resource, 'Hendra Saputra')
  assert.equal(a.events[0].outcome, 'ya')
  assert.equal(a.events[1].outcome, undefined)
  assert.match(a.events[1].note!, /^Konsep sudah sesuai/)
  assert.deepEqual(a.attrs, { keperluan: 'pindah domisili', jumlah: 3 }, 'tanpa variabel sistem, identitas, berkas, dan hasil keputusan')
  assert.equal(b.events.length, 2)
  assert.equal(b.events[0].resource, 'petugas', 'email tanpa nama dipendekkan')
  assert.equal(b.events[0].outcome, 'tidak')
  assert.equal(b.events[0].note, 'KTP buram', 'alasan di langkah pengembalian ikut ke keputusan penolakannya')
  assert.equal(clusterReasons(log).total, 1)
  const solo: EventLog = { ...log, cases: log.cases.map((c) => ({ ...c, events: c.events.map((e) => ({ ...e, resource: 'Hendra' })) })) }
  assert.deepEqual(consistency(solo, 'Verifikasi Berkas').people, [], 'tanpa rekan pembanding tidak ada deviasi')
  assert.equal(log.sla?.['Verifikasi Berkas'], 2)
  assert.equal(a.start, Date.UTC(2026, 11, 1, 0, 56), 'jam dinding WIB, sama dengan konvensi CSV')
  assert.equal(a.end, Date.UTC(2026, 11, 1, 1, 10))
}

{
  const t = (hm: string) => `2026-12-01T${hm}:00+07:00`
  const claim = (hm: string) => [{ type: 'claim', time: t(hm) }]
  const log = akEventLog('Uji claim', [
    { proc_inst_id: '1', variables: {}, history: [
      { act_name: 'Susun', act_type: 'userTask', assignee: 'a@x.test', start_time: t('01:00'), end_time: t('01:06'), task_events: claim('01:04') },
      { act_name: 'Paraf', act_type: 'userTask', assignee: 'b@x.test', start_time: t('01:06'), end_time: t('01:10'), task_events: [], variable_changes: [{ name: 'paraf', value: 'lanjut' }] },
    ] },
    { proc_inst_id: '2', variables: {}, history: [
      { act_name: 'Susun', act_type: 'userTask', assignee: 'a@x.test', start_time: t('02:00'), end_time: t('02:10'), task_events: claim('02:02') },
    ] },
  ])
  assert.equal(log.cases[0].events[0].claimed, Date.UTC(2026, 11, 1, 1, 4))
  assert.equal(log.cases[0].events[1].claimed, undefined, 'tanpa claim tidak dikarang')
  const q = queueVsWork(log)
  const susun = q.find((x) => x.activity === 'Susun')!
  assert.equal(susun.n, 2)
  assert.equal(susun.claimed, 2)
  assert.equal(susun.queueMin, 3, 'median antre (4 dan 2 menit)')
  assert.equal(susun.workMin, 5, 'median kerja (2 dan 8 menit)')
  const paraf = q.find((x) => x.activity === 'Paraf')!
  assert.equal(paraf.claimed, 0)
  assert.equal(paraf.queueMin, null)

  const day = (i: number) => Date.UTC(2026, 10, 1 + i, 9)
  const many: EventLog = { name: 'formal', cases: Array.from({ length: 20 }, (_, i) => ({ id: 'F' + i, attrs: {}, start: day(i), end: day(i) + 3600_000, events: [
    { caseId: 'F' + i, activity: 'Paraf', resource: 'Hendra', start: day(i), claimed: day(i) + 600_000, end: day(i) + 600_000 + 30_000, outcome: i === 0 ? 'tidak' : 'lanjut' },
    { caseId: 'F' + i, activity: 'Verifikasi', resource: 'Sari', start: day(i), claimed: day(i), end: day(i) + 300_000, outcome: i % 3 ? 'ya' : 'tidak' },
  ] })) }
  const f = formalities(many)
  assert.equal(f[0].activity, 'Paraf')
  assert.equal(f[0].candidate, true, '95% sama dan 30 detik kerja')
  assert.equal(f[0].share, 0.95)
  assert.equal(f[0].workSec, 30)
  assert.equal(f.find((x) => x.activity === 'Verifikasi')!.candidate, false)
  assert.equal(formalities({ ...many, cases: many.cases.slice(0, 10) })[0].candidate, false, 'kurang dari 15 keputusan bukan kandidat')
  assert.equal(analyze(many).needs.formality.have, 20, 'syarat formalitas memakai langkah dengan keputusan terbanyak')
}

{
  const log: EventLog = { name: 'uji', sla: { Survei: 48 }, cases: [] }
  let n = 0
  const add = (resource: string, startH: number, hours: number, weekday: number) => {
    const start = day(7 + weekday, startH)
    log.cases.push({ id: 'K' + ++n, attrs: {}, start, end: start + hours * H, events: [{ caseId: 'K' + n, activity: 'Survei', resource, start, end: start + hours * H }] })
  }
  for (let i = 0; i < 12; i++) add('Rina', 16, 80, 4)
  for (let i = 0; i < 8; i++) add('Rina', 9, 20, 1)
  for (let i = 0; i < 20; i++) add('Dimas', 9, i === 0 ? 60 : 20, 1)
  for (let i = 0; i < 15; i++) add('Sari', 10, 24, 2)
  const a = anomaly(log)
  assert.ok(a, 'anomali ditemukan')
  assert.equal(a!.resource, 'Rina')
  assert.equal(a!.late, 12)
  assert.equal(a!.totalLate, 13)
  assert.match(a!.cause!.label, /Jumat/)
  assert.equal(a!.cause!.lateWith, 12)
  assert.equal(a!.cause!.exclusive, 1, 'hanya Rina yang menerima tugas Jumat sore')
  const flat: EventLog = { ...log, cases: log.cases.filter((c) => c.events[0].resource !== 'Rina') }
  assert.equal(anomaly(flat), null, 'tanpa pola menonjol tidak ada anomali')
}

{
  const log = sampleLog()
  assert.ok(log.cases.length >= 250)
  const a = anomaly(log)!
  assert.equal(a.resource, 'Rina')
  assert.ok(a.late / a.totalLate >= 0.7)
  assert.match(a.cause!.label, /Jumat/)

  const rules = implicitRules(log, 'Nilai kesesuaian lokasi')
  const big = rules.find((r) => r.outcome === 'tolak' && r.conditions.some((c) => c.attr === 'luas' && c.op === 'gt' && Number(c.value) >= 20 && Number(c.value) <= 28))
  assert.ok(big, 'aturan ukuran besar (±24 m²) → tolak ditemukan')
  assert.ok(big!.confidence >= 0.95 && big!.support >= 15)
  assert.equal(big!.inSop, false, 'kriteria ukuran tidak tertulis di SOP')

  const mem = institutionalMemory(log, 'Nilai kesesuaian lokasi')
  assert.ok(mem.length >= 2, 'aturan yang hanya dipakai satu pemutus ditemukan')
  assert.ok(mem.every((m) => m.resource === 'Hendra'))
  assert.ok(mem.some((m) => m.conditions.some((c) => c.value === 'Jl. Gajah Mada')))

  const d = drift(log, 'Paraf Kasubbag')
  assert.ok(d, 'pergeseran ditemukan')
  assert.ok(d!.after - d!.before >= 0.2)
  assert.equal(new Date(d!.changeAt).toISOString().slice(0, 10), '2026-09-14')
  assert.ok(d!.newcomers.includes('Lina'))

  const rs = clusterReasons(log, 'Terima & periksa berkas')
  assert.match(rs.groups[0].label, /KTP/)
  assert.ok(rs.total > 30)

  const c = consistency(log, 'Nilai kesesuaian lokasi')
  assert.equal(c.people[0].resource, 'Hendra', 'pemutus yang paling menyimpang dari rekan pada kasus sebanding')
  assert.ok(c.people[0].deviation <= -0.15)
  assert.ok(c.agreement > 0.5 && c.agreement < 1)

  const bt = backtest(log, { when: [{ attr: 'insidentil', op: 'eq', value: 'ya' }, { attr: 'luas', op: 'lt', value: 10 }], skip: 'Tanda tangani izin' })
  assert.ok(bt.matched > 20)
  assert.ok(bt.medianAfter < bt.medianBefore, 'melewati tanda tangan mempercepat kasus yang cocok')
  assert.ok(bt.differ.length <= bt.matched)

  const open = log.cases.find((x) => x.attrs.jenis === 'billboard' && Number(x.attrs.luas) > 24)!
  const rec = recommend(log, 'Nilai kesesuaian lokasi', open.attrs, open.id)
  assert.equal(rec.outcome, 'tolak')
  assert.ok(rec.confidence >= 0.8 && rec.neighbors >= 10)
}
{
  const log = sampleLog()
  const a = analyze(log)
  assert.equal(a.decision, 'Nilai kesesuaian lokasi', 'aktivitas keputusan dipilih dari yang paling bisa dijelaskan atribut')
  assert.equal(a.drift?.activity, 'Paraf Kasubbag')
  assert.equal(a.reasonActivity, 'Terima & periksa berkas')
  assert.ok(a.reworkHoursPerMonth > 0)
  const xml = toDmn(a.rules, a.decision, 'Keputusan kesesuaian lokasi')
  assert.match(xml, /<definitions[^>]+xmlns="https:\/\/www\.omg\.org\/spec\/DMN\/20191111\/MODEL\/"/)
  assert.match(xml, /hitPolicy="FIRST"/)
  assert.match(xml, /<inputEntry[^>]*><text>&gt; 24\.4<\/text>/)
  assert.match(xml, /<outputEntry[^>]*><text>"tolak"<\/text>/)
  for (const m of xml.matchAll(/<text>([\s\S]*?)<\/text>/g)) assert.ok(!m[1].includes('<') && !/&(?!amp;|lt;|gt;|quot;)/.test(m[1]), `isi teks DMN di-escape: ${m[1]}`)
  const csv = parseCsvLog('case_id,activity,resource,start,end\nC1,X,A,2026-09-01 09:00,2026-09-01 10:00\n', 'kecil.csv')
  assert.ok(csv.ok)
  if (csv.ok) {
    const small = analyze(csv.log)
    assert.equal(small.anomaly, null)
    assert.equal(small.rules.length, 0)
    assert.equal(small.drift, null)
  }
}
{
  assert.equal(detectDomain('Penerbitan Surat Keterangan · AlurKerja LIVE Verifikasi Berkas').pack.id, 'publik')
  assert.equal(detectDomain('Dasar Hukum: Perpres 16/2018 tentang Pengadaan Barang/Jasa; Pejabat Pengadaan menilai penyedia').pack.id, 'pengadaan')
  assert.equal(detectDomain('PMK 62/2023; PPSPM menerbitkan SPM, bendahara membayar').pack.id, 'keuangan')
  assert.equal(detectDomain('Permenkes 24/2022 rekam medis pasien puskesmas').pack.id, 'kesehatan')
  assert.equal(detectDomain('Kenaikan pangkat pegawai ASN diverifikasi BKN').pack.id, 'sdm')
  assert.equal(detectDomain('POJK kebijakan perkreditan; Komite Kredit memutus plafon dan agunan').pack.id, 'bank')
  assert.equal(detectDomain('Change request diuji QA lalu rilis ke production setelah code review').pack.id, 'software')
  assert.equal(detectDomain('Proses tanpa kata kunci').pack.id, 'publik', 'tanpa sinyal kembali ke default')
  for (const d of DOMAINS) assert.equal(new Set(d.focus).size, 10, `${d.id} memuat semua kartu sekali`)
}

{
  const at = (d: number, h: number, m = 0) => Date.UTC(2026, 10, d, h, m)
  assert.equal(workMinutes(at(30, 9), at(30, 11), DEFAULT_CAL), 120, 'Senin 09–11')
  assert.equal(workMinutes(at(30, 11), at(30, 14), DEFAULT_CAL), 120, 'istirahat 12–13 tidak dihitung')
  assert.equal(workMinutes(at(27, 16), at(30, 9), DEFAULT_CAL), 120, 'Jumat 16–17 + Senin 08–09, akhir pekan dilewati')
  assert.equal(workMinutes(at(30, 9), at(30, 11), { ...DEFAULT_CAL, holidays: ['2026-11-30'] }), 0, 'hari libur tidak dihitung')
  const mk = (id: string, jenis: string, d: number, days: number): EventLog['cases'][number] => ({ id, attrs: { jenis }, start: at(d, 8), end: at(d + days, 8), events: [{ caseId: id, activity: 'A', resource: 'x', start: at(d, 8), end: at(d + days, 8) }] })
  const log: EventLog = { name: 'janji', cases: [mk('1', 'usaha', 23, 1), mk('2', 'usaha', 23, 7), mk('3', 'usaha', 24, 7), mk('4', 'domisili', 23, 1), { ...mk('5', 'domisili', 25, 9), done: false }], promise: { attr: 'jenis', days: { usaha: 3, domisili: 3 }, source: 'uji' } }
  const rows = servicePromise(log, DEFAULT_CAL)
  const usaha = rows.find((r) => r.value === 'usaha')!
  assert.equal(usaha.n, 3)
  assert.equal(usaha.late, 2, 'dua kasus usaha melewati 3 hari kerja')
  assert.equal(usaha.standardDays, 3)
  assert.equal(rows.find((r) => r.value === 'domisili')!.n, 1, 'kasus yang belum selesai tidak dihitung')
  const items = [{ name: 'Surat Keterangan Domisili' }, { name: 'Surat Keterangan Usaha' }, { name: 'Surat Keterangan Tidak Mampu' }, { name: 'Surat Keterangan Pindah' }]
  assert.equal(matchStandard(items, 'Surat keterangan pindah domisili ke Kota Contoh'), 'Surat Keterangan Pindah', 'kata pembeda paling awal menang')
  assert.equal(matchStandard(items, 'Surat keterangan tidak mampu untuk pendaftaran beasiswa'), 'Surat Keterangan Tidak Mampu')
  assert.equal(matchStandard(items, 'Surat keterangan usaha untuk kredit usaha rakyat'), 'Surat Keterangan Usaha')
  assert.equal(matchStandard(items, 'Cpoa'), undefined, 'tidak cocok tidak dipaksakan')
}

{
  const node = (id: string, kind: string, label: string, lane: string, extra = {}) => ({ id, kind, label, lane, col: 0, refs: [], ...extra })
  const g = {
    lanes: [{ id: 'L1', name: 'Pejabat Pengadaan', role: '', score: 1, reason: '', refs: [] }, { id: 'L2', name: 'PPK', role: '', score: 1, reason: '', refs: [] }],
    pools: [], msgs: [],
    nodes: [
      node('s', 'start', 'Mulai', 'L1', { form: [{ name: 'metode', label: 'Metode', type: 'select', required: true, options: ['langsung', 'tender'], refs: [] }] }),
      node('a', 'task', 'Evaluasi penawaran', 'L1', { sla: '2 hari', form: [{ name: 'hasil', label: 'Hasil', type: 'select', required: true, options: ['lulus', 'tidak lulus'], refs: [] }] }),
      node('g', 'xor', 'Lulus?', 'L1'),
      node('b', 'task', 'Tetapkan pemenang', 'L2'),
      node('c', 'task', 'Kembalikan dokumen', 'L1'),
      node('e', 'end', 'Selesai', 'L2'),
    ],
    edges: [
      { id: 'e1', from: 's', to: 'a' }, { id: 'e2', from: 'a', to: 'g' },
      { id: 'e3', from: 'g', to: 'b', label: 'lulus', cond: { field: 'hasil', op: '==', value: 'lulus' } }, { id: 'e4', from: 'g', to: 'c', label: 'tidak lulus', cond: { field: 'hasil', op: '==', value: 'tidak lulus' } },
      { id: 'e5', from: 'c', to: 'a' }, { id: 'e6', from: 'b', to: 'e' },
    ],
  } as unknown as Graph
  const log = simulateLog(g, 'Pengadaan uji', 'Perpres 16/2018', 3, 80)
  assert.equal(log.source, 'simulasi')
  assert.equal(log.cases.length, 80)
  assert.ok(log.cases.every((c) => c.events.every((e) => e.claimed! >= e.start && e.end >= e.claimed!)), 'claim di antara mulai dan selesai')
  const outs = new Set(log.cases.flatMap((c) => c.events.map((e) => e.outcome).filter(Boolean)))
  assert.deepEqual([...outs].sort(), ['lulus', 'tidak lulus'], 'keputusan dari label cabang gateway')
  assert.ok(log.cases.every((c) => c.attrs.metode === 'langsung' || c.attrs.metode === 'tender'), 'atribut dari opsi form')
  assert.ok(log.cases.every((c) => !('hasil' in c.attrs)), 'field keputusan gateway tidak jadi atribut kasus')
  assert.equal(log.sla?.['Evaluasi penawaran'], 48)
  assert.ok(log.cases.every((c) => c.events.filter((e) => e.activity === 'Evaluasi penawaran').length <= 4), 'putaran ulang dibatasi')
  assert.deepEqual(simulateLog(g, 'Pengadaan uji', '', 3, 80).cases[5], log.cases[5], 'deterministik untuk seed yang sama')
  assert.equal(analyze(log).domain, 'pengadaan')
}

console.log('check-insight: ok')

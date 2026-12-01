import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { sharedRun } from '../server/audit-cache'
import type { ComplianceReport } from '../shared/compliance'
import type { InspectReport } from '../shared/inspector'
import { complianceToFindings, inspectorToFindings, proposalsToFindings } from '../src/lib/audit'

const hit = { regulationId: 'r1', clauseId: 'c1', source: 'eksternal' as const, code: 'PP 60/2008', ref: 'Ps. 18(3)', title: 'Pemisahan fungsi', text: '…' }
const reg = (over: Partial<ComplianceReport['findings'][number]> = {}) => ({
  id: 'f1',
  severity: 'tinggi' as const,
  category: 'pemisahan_tugas' as const,
  title: 'Penyetuju sekaligus pembayar',
  issue: 'Satu jabatan menyetujui dan membayar.',
  nodeIds: ['t10', 't12'],
  clauses: [hit],
  suggestion: 'Pisahkan pencairan ke jabatan lain.',
  refs: ['R10', 'R12'],
  origin: 'compliance' as const,
  audit: { verdict: 'dikonfirmasi' as const, note: '' },
  ...over,
})
const report = (findings: ComplianceReport['findings']): ComplianceReport => ({ answersKey: '', checkedAt: '', regulations: [], candidates: 3, mappings: [], findings, rejected: [], model: 'uji', log: [] })

{
  const [a, b] = complianceToFindings(report([reg(), reg({ id: 'f2', severity: 'rendah', category: 'dokumentasi', title: 'Arsip tidak disebut', clauses: [] })]))
  assert.equal(a.checker, 'reg')
  assert.equal(a.level, 'block', 'keparahan tinggi menahan pengiriman')
  assert.equal(b.level, 'confirm', 'keparahan rendah cukup dikonfirmasi')
  assert.deepEqual(a.nodes, ['t10', 't12'])
  assert.deepEqual(a.refs, ['R10', 'R12'])
  assert.deepEqual(a.basis, [{ reg: 'PP 60/2008', pasal: 'Ps. 18(3) · Pemisahan fungsi', url: '' }], 'pasal acuan ikut ke kartu keputusan')
  assert.match(a.why, /Pisahkan pencairan/)
  assert.deepEqual(a.needsReason.sort(), ['terima-risiko', 'tidak-berlaku'])
  assert.equal(a.options[0].id, 'revisi')
  const again = complianceToFindings(report([reg({ id: 'beda-tiap-run' })]))[0]
  assert.equal(again.id, a.id, 'id keputusan stabil walau pemeriksaan diulang')
}

{
  const insp: InspectReport = {
    answersKey: '',
    checkedAt: '',
    metrics: { activities: 9, userTasks: 7, handoffs: 6, approvals: 2, verifications: 2, reworkLoops: 1, slaMinutes: 900, slaCoverage: 80, openQuestions: 0 },
    findings: [
      {
        id: 'i1',
        kind: 'redundan',
        pattern: 'verifikasi_ganda',
        impact: 'sedang',
        title: 'Berkas diverifikasi dua kali',
        issue: 'Petugas dan Kasubbag memeriksa kelengkapan yang sama.',
        suggestion: 'Gabungkan verifikasi di Petugas.',
        nodeIds: ['t2', 't3'],
        removableIds: ['t3'],
        refs: ['R2', 'R3'],
        saving: { steps: 1, handoffs: 1, minutes: 60 },
        origin: 'sistem',
        review: { verdict: 'dikonfirmasi', note: '' },
      },
    ],
    potential: { steps: 1, handoffs: 1, minutes: 60 },
    rejected: [],
    model: 'uji',
    log: [],
  }
  const [f] = inspectorToFindings(insp)
  assert.equal(f.checker, 'insp')
  assert.equal(f.level, 'confirm', 'saran efisiensi tidak menahan pengiriman')
  assert.equal(f.rule, 'Redundan · Verifikasi ganda')
  assert.match(f.why, /hemat 1 langkah · 1 serah terima · 1 jam/)
  assert.deepEqual(f.needsReason, ['pertahankan'])
  assert.equal(inspectorToFindings({ ...insp, findings: [{ ...insp.findings[0], id: 'lain' }] })[0].id, f.id, 'id stabil')
  assert.doesNotMatch(f.why, /Belum ditinjau AI/)
  const many = Array.from({ length: 20 }, (_, i) => `t_langkah_dengan_nama_panjang_${i}`)
  const [wide] = inspectorToFindings({ ...insp, findings: [{ ...insp.findings[0], nodeIds: many }] })
  assert.ok(wide.id.length <= 400, `id keputusan dibatasi agar lolos validasi server (${wide.id.length})`)
  assert.equal(inspectorToFindings({ ...insp, findings: [{ ...insp.findings[0], nodeIds: many }] })[0].id, wide.id, 'id panjang tetap stabil')
  assert.notEqual(inspectorToFindings({ ...insp, findings: [{ ...insp.findings[0], nodeIds: [...many, 't_lain'] }] })[0].id, wide.id, 'id panjang tetap unik')
  const added = inspectorToFindings({ ...insp, findings: [{ ...insp.findings[0], origin: 'ai', kind: 'ambigu', pattern: 'kerja_manual' }] })[0]
  assert.equal(added.rule, 'Ambigu · Temuan AI', 'pola dari AI tidak dipakai sebagai label karena sering asal pilih')
  const raw = inspectorToFindings({ ...insp, findings: [{ ...insp.findings[0], review: { verdict: 'belum_ditinjau', note: '' } }] })[0]
  assert.match(raw.why, /Belum ditinjau AI/, 'temuan detektor tanpa tinjauan AI ditandai')
}
{
  const dir = mkdtempSync(path.join(tmpdir(), 'audit-cache-'))
  let runs = 0
  let release!: () => void
  const gate = new Promise<void>((r) => (release = r))
  const work = async (p: (stage: string, status: 'running' | 'done' | 'error', detail?: string) => void) => {
    runs++
    p('Compliance Agent', 'running', 'AI memetakan')
    await gate
    return { ok: runs }
  }
  const seenA: string[] = []
  const seenB: string[] = []
  const a = sharedRun(dir, 'k1', work, () => true, (s) => seenA.push(s))
  const b = sharedRun(dir, 'k1', work, () => true, (s) => seenB.push(s))
  await new Promise((r) => setTimeout(r, 10))
  release()
  assert.deepEqual(await a, { ok: 1 })
  assert.deepEqual(await b, { ok: 1 })
  assert.equal(runs, 1, 'permintaan sama yang bersamaan hanya dihitung sekali')
  assert.deepEqual(seenB, ['Compliance Agent'], 'peminta kedua tetap melihat tahap yang sedang berjalan')
  assert.deepEqual(await sharedRun(dir, 'k1', work, () => true, () => {}), { ok: 1 })
  assert.equal(runs, 1, 'hasil tersimpan dipakai ulang tanpa memanggil AI lagi')

  let n = 0
  const flaky = async () => ({ n: ++n })
  await sharedRun(dir, 'k2', flaky, () => false, () => {})
  await sharedRun(dir, 'k2', flaky, () => false, () => {})
  assert.equal(n, 2, 'hasil yang ditolak keep (mis. AI gagal) tidak disimpan')

  let tries = 0
  const failing = async () => {
    tries++
    throw new Error('Layanan AI tidak bisa dihubungi.')
  }
  await assert.rejects(sharedRun(dir, 'k3', failing, () => true, () => {}), /tidak bisa dihubungi/)
  await assert.rejects(sharedRun(dir, 'k3', failing, () => true, () => {}))
  assert.equal(tries, 2, 'kegagalan tidak disimpan, jadi bisa dicoba ulang')
}
{
  const dir = mkdtempSync(path.join(tmpdir(), 'audit-cache-'))
  let jobSignal: AbortSignal | undefined
  const slow = (_p: unknown, signal?: AbortSignal) =>
    new Promise<{ ok: boolean }>((resolve, reject) => {
      jobSignal = signal
      signal?.addEventListener('abort', () => reject(new Error('dibatalkan')))
      setTimeout(() => resolve({ ok: true }), 5000)
    })
  const a = new AbortController()
  const b = new AbortController()
  const pa = sharedRun(dir, 'k4', slow, () => true, () => {}, a.signal)
  const pb = sharedRun(dir, 'k4', slow, () => true, () => {}, b.signal)
  a.abort()
  await assert.rejects(pa)
  assert.equal(jobSignal?.aborted, false, 'satu tab pergi, tab lain masih menunggu: pemeriksaan jalan terus')
  b.abort()
  await assert.rejects(pb)
  assert.equal(jobSignal?.aborted, true, 'semua tab pergi: panggilan LLM dibatalkan supaya slot tidak terkunci')
}
{
  const [p] = proposalsToFindings([{ id: 'abc', kind: 'Aturan tersirat', title: 'Billboard > 24 m² selalu ditolak', evidence: '58 kasus, 96% konsisten.', change: 'Tambahkan kriteria luas di R3.', source: 'Log contoh', at: '' }])
  assert.equal(p.id, 'intel:abc')
  assert.equal(p.checker, 'intel')
  assert.equal(p.level, 'confirm', 'usulan Intelijen tidak menahan pengiriman')
  assert.match(p.why, /58 kasus.*Usulan: Tambahkan kriteria luas/)
  assert.deepEqual(p.needsReason, ['tolak'], 'menolak usulan wajib beralasan')
}
console.log('check-audit: ok')

import './../server/env'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { ensureDbIdentity } from '../server/auth'
import { prisma } from '../server/db'
import { createSop, deleteSop, getSop, listSops, updateSop, UpdateSopSchema } from '../server/sops'
import type { SopSummary } from '../shared/sop'

assert.ok(UpdateSopSchema.safeParse({ decisions: { ['insp:kerja_manual:' + 't_x+'.repeat(70)]: { option: 'pertahankan', at: '2026-12-01T10:00:00Z' } } }).success, 'kunci keputusan sepanjang id temuan Efisiensi diterima')
assert.ok(!UpdateSopSchema.safeParse({ decisions: { ['x'.repeat(501)]: { option: 'a', at: 'b' } } }).success, 'kunci keputusan tetap dibatasi')

if (!process.env.DATABASE_URL) {
  console.log('check-sops: dilewati (DATABASE_URL kosong)')
  process.exit(0)
}
const who = (n: string) => ({ user: { id: randomUUID(), name: n, email: `${n}@uji.flowforge.local`, role: 'admin' as const }, company: { id: randomUUID(), name: 'Uji ' + n, sector: 'umum' as const } })
const a = who('a')
const b = who('b')
const summary = (gates: SopSummary['gates'], openQuestions = 0): SopSummary => ({ gates, gateNotes: ['', '', '', ''], questions: 2, openQuestions, findings: [], pending: openQuestions, stats: { actors: 3, tasks: 7, gateways: 2, fields: 5, tracedPct: 100 }, basis: ['PermenPAN-RB 35/2012'] })
const extraction = { id: 'x1', processName: 'Penerbitan Surat Keterangan', fileName: 'sk.pdf', kind: 'sop-ap', segments: [{ id: 'R1', text: 'Menerima berkas' }], draft: { name: 'x' } }
try {
  await ensureDbIdentity(a)
  await ensureDbIdentity(b)
  const made = await createSop(a, { extraction, source: 'hlm 1', summary: summary(['ok', 'bad', 'ok', 'warn'], 2) })
  assert.equal(made.status, 'perlu-keputusan')
  assert.equal(made.title, 'Penerbitan Surat Keterangan')
  assert.equal((await listSops(a.company.id)).length, 1)
  assert.equal((await listSops(b.company.id)).length, 0, 'perusahaan lain tidak melihat SOP ini')
  assert.equal(await getSop(b.company.id, made.id), null, 'perusahaan lain tidak bisa membuka SOP ini')
  assert.equal(await getSop(a.company.id, 'bukan-uuid'), null, 'id bukan UUID → tidak ditemukan, bukan error database')
  assert.equal(await updateSop(a.company.id, 'bukan-uuid', { answers: {} }), null)
  assert.equal(await deleteSop(a.company.id, 'bukan-uuid'), false)
  const up = await updateSop(a.company.id, made.id, { answers: { q1: 'o1' }, summary: summary(['ok', 'ok', 'ok', 'ok']) })
  assert.equal(up?.status, 'siap')
  const usulan = { id: 'u1', kind: 'Aturan tersirat', title: 'Billboard > 24 m² selalu ditolak', evidence: '58 kasus, 96% konsisten', change: 'Tambahkan kriteria luas di R3', source: 'Log contoh', at: new Date().toISOString() }
  await updateSop(a.company.id, made.id, { proposals: [usulan] })
  assert.deepEqual((await getSop(a.company.id, made.id))!.proposals, [usulan], 'usulan Intelijen tersimpan di dokumen SOP')
  const dep = await updateSop(a.company.id, made.id, { deployed: { processKey: 'Process_sk', driveId: 9, env: 'TEST', at: new Date().toISOString() } })
  assert.equal(dep?.status, 'terdeploy')
  const full = await getSop(a.company.id, made.id)
  assert.deepEqual(full?.answers, { q1: 'o1' })
  assert.equal(full?.extraction.processName, 'Penerbitan Surat Keterangan')
  assert.equal(await updateSop(b.company.id, made.id, { answers: {} }), null, 'perusahaan lain tidak bisa mengubah')
  assert.equal(await deleteSop(b.company.id, made.id), false, 'perusahaan lain tidak bisa menghapus')
  assert.equal(await deleteSop(a.company.id, made.id), true)
  assert.equal((await listSops(a.company.id)).length, 0)
  console.log('check-sops: ok')
} finally {
  const db = prisma()
  for (const w of [a, b]) {
    await db.user.deleteMany({ where: { id: w.user.id } })
    await db.company.deleteMany({ where: { id: w.company.id } })
  }
  await db.$disconnect()
}

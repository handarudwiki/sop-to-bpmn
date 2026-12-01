import assert from 'node:assert/strict'
import { batchItems, batchRun, runBatch } from '../src/lib/batch'

const calls: string[] = []
let inflight = 0
let peak = 0
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

globalThis.fetch = (async (url: string, init: RequestInit) => {
  inflight++
  peak = Math.max(peak, inflight)
  await new Promise((r) => setTimeout(r, 5))
  try {
    if (url === '/api/ingest') {
      const fd = init.body as FormData
      const tag = `${(fd.get('file') as File).name}#${fd.get('pages')}`
      calls.push(tag)
      if (tag === 'a.pdf#3-3') return reply({ error: 'PDF rusak' }, 422)
      return reply({ tag })
    }
    if (url === '/api/extract') {
      const { ingest } = JSON.parse(init.body as string)
      const extraction = { id: ingest.tag, processName: ingest.tag, kind: 'sop-ap', identity: [], segments: [{ id: 's1' }], draft: { v: 'awal' }, orgRoles: [], model: 'mock', artifactsPending: true, errors: [] }
      return new Response(`{"type":"stage","stage":"x","status":"done"}\n{"type":"result","extraction":${JSON.stringify(extraction)}}\n`)
    }
    if (url === '/api/artifacts') return reply({ draft: { v: 'lengkap' }, errors: [] })
    if (url === '/api/compile') return reply({ graph: { nodes: [], edges: [] } })
    throw new Error(`URL tak terduga ${url}`)
  } finally {
    inflight--
  }
}) as typeof fetch

const a = new File(['a'], 'a.pdf')
const b = new File(['b'], 'b.pdf')
const first = runBatch(a, [{ title: 'P1', from: 1, to: 2, count: 1 }, { title: 'P2', from: 3, to: 3, count: 1 }], [])
await runBatch(b, [{ title: 'P3', from: 1, to: 1, count: 1 }], ['Kepala Dinas'])
await first

const items = batchItems()
assert.deepEqual(calls, ['a.pdf#1-2', 'a.pdf#3-3', 'b.pdf#1-1'], 'urutan dan file per item')
assert.equal(peak, 1, 'satu permintaan pada satu waktu')
assert.deepEqual(items.map((i) => i.status), ['selesai', 'gagal', 'selesai'])
assert.equal(items[1].error, 'PDF rusak')
assert.equal(batchRun(items[1].id), undefined)
const run = batchRun(items[2].id)!
assert.equal(run.extraction.artifactsPending, false)
assert.deepEqual(run.extraction.draft, { v: 'lengkap' })
assert.ok(run.scenario.graph && run.scenario.summary.includes('mock'))

const saved: string[] = []
const save = async (x: { processName: string }, _s: unknown, source: string) => {
  if (x.processName.endsWith('#2-2')) throw new Error('DB mati')
  saved.push(`${x.processName}@${source}`)
  return `sop-${saved.length}`
}
await runBatch(new File(['c'], 'c.pdf'), [{ title: 'P4', from: 1, to: 1, count: 1 }, { title: 'P5', from: 2, to: 2, count: 1 }], [], save)
const [p4, p5] = batchItems().slice(-2)
assert.deepEqual(saved, ['c.pdf#1-1@hlm 1-1'], 'hasil batch disimpan ke pustaka dengan sumber halaman')
assert.equal(p4.sopId, 'sop-1')
assert.equal(p5.status, 'selesai', 'gagal simpan tidak menggagalkan ekstraksi')
assert.equal(p5.saveError, 'DB mati')
assert.ok(batchRun(p5.id), 'hasil tetap bisa dibuka walau tidak tersimpan')
console.log('check:batch OK — antrean berurutan, file per item benar, gagal tidak menghentikan antrean, artifact dilengkapi, hasil tersimpan ke pustaka')

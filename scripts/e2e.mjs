// Uji end-to-end: ingest → extract (Gemini) → compile → validasi XML dengan bpmn-moddle.
// Pakai: node scripts/e2e.mjs <file|teks.txt> [jabatan1,jabatan2,...]
// Login: E2E_EMAIL + E2E_PASSWORD, atau tanpa keduanya skrip mendaftarkan perusahaan uji baru.
import { readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { BpmnModdle } from 'bpmn-moddle'

const API = process.env.API || 'http://localhost:8787'
const [file, roles = ''] = process.argv.slice(2)
const orgRoles = roles ? roles.split(',').map((s) => s.trim()) : []

// Semua /api/* butuh sesi: masuk dulu, lalu kirim cookie di setiap permintaan.
async function session() {
  const email = process.env.E2E_EMAIL ?? `e2e-${Date.now()}@flowforge.test`
  const password = process.env.E2E_PASSWORD ?? `e2e-${Math.random().toString(36).slice(2)}`
  const url = process.env.E2E_EMAIL ? `${API}/api/auth/login` : `${API}/api/auth/register`
  const body = process.env.E2E_EMAIL ? { email, password } : { companyName: 'Perusahaan Uji E2E', sector: 'umum', name: 'E2E', email, password }
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`login gagal: ${res.status} ${await res.text()}`)
  console.log(`masuk sebagai ${email}`)
  return res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
}
const cookie = await session()
const realFetch = globalThis.fetch
globalThis.fetch = (u, init = {}) => realFetch(u, { ...init, headers: { ...init.headers, cookie } })
const fd = new FormData()
fd.append('file', new Blob([readFileSync(file)]), basename(file))
const ingest = await (await fetch(`${API}/api/ingest`, { method: 'POST', body: fd })).json()
if (ingest.error) throw new Error(ingest.error)
console.log(`ingest: ${ingest.kind}, ${ingest.segments.length} segmen`)

const res = await fetch(`${API}/api/extract`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ingest, orgRoles }) })
let extraction
for (const line of (await res.text()).split('\n').filter(Boolean)) {
  const ev = JSON.parse(line)
  if (ev.type === 'stage') console.log(`  [${ev.status}] ${ev.stage}: ${ev.detail ?? ''}`)
  if (ev.type === 'error') throw new Error(ev.message)
  if (ev.type === 'result') extraction = ev.extraction
}
console.log(`errors tersisa: ${extraction.errors.length}`, extraction.errors)
console.log('pertanyaan:', extraction.questions.map((q) => `${q.id}: ${q.text} [${q.options.map((o) => o.id).join('/')}]`))

const moddle = new BpmnModdle()
async function check(answers, tag) {
  const c = await (await fetch(`${API}/api/compile`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ extraction, answers }) })).json()
  if (c.error) throw new Error(JSON.stringify(c))
  const { warnings } = await moddle.fromXML(c.xml)
  const kinds = {}
  for (const n of c.graph.nodes) {
    const k = n.kind === 'task' ? `task:${n.taskType}` : n.trigger ? `${n.kind}:${n.trigger}` : n.kind
    kinds[k] = (kinds[k] ?? 0) + 1
  }
  console.log(`\n[${tag}] moddle warnings: ${warnings.length}`, warnings.map((w) => w.message).slice(0, 5))
  console.log(`  elemen:`, kinds)
  console.log(`  compiler warnings:`, c.warnings)
  console.log(`  BPMN Linter: ${c.lint.length} temuan`, c.lint.map((i) => `${i.severity} ${i.rule} · ${i.elementId}`).slice(0, 10))
  // Semua bpmnElement di DI harus merujuk elemen yang ada.
  const ids = new Set([...c.xml.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]))
  const dangling = [...c.xml.matchAll(/bpmnElement="([^"]+)"/g)].map((m) => m[1]).filter((x) => !ids.has(x))
  if (dangling.length) console.log('  DI merujuk elemen tidak ada:', dangling)
  return c
}
await check({}, 'tanpa jawaban')
const all = Object.fromEntries(extraction.questions.map((q) => [q.id, q.options[0]?.id]))
const c = await check(all, 'semua dijawab opsi pertama')
const out = `/tmp/${basename(file).replace(/\.[^.]+$/, '')}`
writeFileSync(`${out}.bpmn`, c.xml)
writeFileSync(`${out}.extraction.json`, JSON.stringify(extraction, null, 2))
console.log(`\nXML: ${out}.bpmn`)

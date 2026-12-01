// Uji E2E: SOP di pustaka → compile → cocokkan lane ke jabatan AlurKerja → Kirim 7 langkah (sama dengan SendDialog) → instance uji.
// Pakai: npx tsx --tsconfig tsconfig.app.json eval/e2e-deploy.mts [--ids a,b] [--instances 3] [--extract-log file.jsonl]
// Sesi: masuk dulu dengan AlurKerja di browser; server memakai sesi itu.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fallbackRole, rate } from './stats'

const API = process.env.API || 'http://localhost:8787'
const realFetch = globalThis.fetch
globalThis.fetch = ((u: RequestInfo | URL, o?: RequestInit) => realFetch(typeof u === 'string' && u.startsWith('/') ? API + u : u, o)) as typeof fetch

const { compile, getSopDoc, listSops, updateSopDoc } = await import('../src/lib/api.ts')
const { akPost } = await import('../src/lib/ak.ts')
const { bindLanes, toBpmnXml } = await import('../shared/bpmn.ts')

const arg = (k: string) => {
  const i = process.argv.indexOf(k)
  return i > 0 ? process.argv[i + 1] : undefined
}
const instances = Number(arg('--instances') ?? 3)
const org = await akPost<{ organizationName: string; roles: { id: number; name: string }[] }>('org')
const roles = org.roles.map((r) => r.name)
const ids = arg('--ids')?.split(',') ?? (await listSops()).map((s: { id: string }) => s.id)
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)

interface Rec {
  id: string
  title: string
  sec: number
  lintErrors?: number
  lintWarnings?: number
  placeholders?: number
  autoAnswered?: number
  segments?: number
  covered?: number
  elements?: number
  grounded?: number
  lanes?: number
  lanesAuto?: number
  corrections?: string[]
  rgSentences?: number
  rgFindings?: number
  processKey?: string
  deployed?: boolean
  started?: number
  failedAt?: string
  error?: string
}
const out: Rec[] = []
for (const id of ids) {
  const t0 = Date.now()
  const rec: Rec = { id, title: '', sec: 0 }
  let at = 'baca'
  try {
    const doc = await getSopDoc(id)
    const x = doc.extraction
    rec.title = doc.title
    const defaults = Object.fromEntries(x.questions.filter((q) => !doc.answers?.[q.id] && q.options[0]).map((q) => [q.id, q.options[0].id]))
    rec.autoAnswered = Object.keys(defaults).length
    at = 'compile'
    const c = await compile(x, { ...defaults, ...doc.answers })
    rec.lintErrors = c.lint.filter((i) => i.severity === 'error').length
    rec.lintWarnings = c.lint.length - rec.lintErrors
    rec.placeholders = c.graph.nodes.filter((n) => n.kind === 'placeholder').length
    const used = new Set([...c.graph.nodes.flatMap((n) => n.refs), ...c.graph.edges.flatMap((e) => e.refs ?? [])])
    rec.segments = x.segments.length
    rec.covered = x.segments.filter((sg) => used.has(sg.id)).length
    const els = c.graph.nodes.filter((n) => n.kind !== 'placeholder' && n.kind !== 'annotation')
    rec.elements = els.length
    rec.grounded = els.filter((n) => n.refs.length || n.by).length
    const g = structuredClone(c.graph)
    const bound = bindLanes(g, org)
    const missing = g.lanes.filter((l) => !bound.has(l.id))
    rec.lanes = g.lanes.length
    rec.lanesAuto = g.lanes.length - missing.length
    rec.corrections = missing.map((l) => {
      const to = fallbackRole(`${l.name} ${l.role}`, roles)
      const was = `${l.name} → ${to}`
      l.role = to
      return was
    })
    const xml = toBpmnXml({ id: x.id, processName: x.processName, segments: x.segments, questions: x.questions, fileName: x.fileName, identity: x.identity, org }, g)
    const name = `${slug(x.processName || doc.title)}-flowforge.bpmn`
    at = 'file'
    const f = await akPost<{ id: number }>('file', { name })
    at = 'upload'
    const up = await akPost<{ id: number }>('upload', { id: f.id, name, xml, note: `FlowForge E2E: ${x.processName} dari ${x.fileName}` })
    at = 'check'
    try {
      const rg = await akPost<{ sentences: number; findings: number }>('check', { xml })
      rec.rgSentences = rg.sentences
      rec.rgFindings = rg.findings
    } catch {
      rec.rgFindings = -1
    }
    at = 'deploy'
    await akPost('deploy', { xml, name: x.processName, driveId: up.id })
    rec.processKey = `Process_${x.id.replace(/[^a-z0-9]/gi, '_')}`
    rec.deployed = true
    await updateSopDoc(id, { deployed: { processKey: rec.processKey, driveId: up.id, env: 'TEST', at: new Date().toISOString() } })
    at = 'settings'
    const starter = bindLanes(g, org).get(g.nodes.find((n) => n.kind === 'start')?.lane ?? '')
    await akPost('settings', { driveId: up.id, processId: rec.processKey, name: x.processName, description: `Disusun FlowForge dari ${x.fileName}`, starterGroup: starter })
    at = 'start'
    rec.started = 0
    for (let i = 0; i < instances; i++) {
      try {
        await akPost('start', { processKey: rec.processKey, variables: {} })
        rec.started++
      } catch (e) {
        if (!rec.started) rec.error = `start: ${e instanceof Error ? e.message : String(e)}`
      }
    }
  } catch (e) {
    rec.failedAt = at
    rec.error = e instanceof Error ? e.message : String(e)
  }
  rec.sec = Math.round((Date.now() - t0) / 1000)
  out.push(rec)
  console.log(`${rec.deployed ? 'DEPLOY' : 'GAGAL'} ${rec.title.slice(0, 60)} · lint ${rec.lintErrors ?? '-'} error · lane ${rec.lanesAuto ?? '-'}/${rec.lanes ?? '-'} · koreksi ${rec.corrections?.length ?? '-'} · instance ${rec.started ?? 0}${rec.failedAt ? ` · gagal di ${rec.failedAt}: ${rec.error}` : ''}`)
}

const n = out.length
const k = (f: (r: Rec) => boolean) => out.filter(f).length
const med = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0)
const lines = [
  `# Uji E2E deploy FlowForge → AlurKerja TEST (${new Date().toISOString().slice(0, 16).replace('T', ' ')})`,
  '',
  `Workspace: ${org.organizationName} · ${n} SOP · ${instances} instance uji per proses.`,
  '',
  '| Ukuran | Hasil |',
  '|---|---|',
]
const logPath = arg('--extract-log')
if (logPath && existsSync(logPath)) {
  const ex = readFileSync(logPath, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { ok: boolean; sec: number })
  lines.push(`| Ekstraksi LLM berhasil | ${rate(ex.filter((e) => e.ok).length, ex.length)} · median ${Math.round(med(ex.filter((e) => e.ok).map((e) => e.sec)) / 60)} menit/SOP |`)
}
lines.push(
  `| Langkah SOP muncul di BPMN (cakupan, gabungan per kalimat) | ${rate(out.reduce((a, r) => a + (r.covered ?? 0), 0), out.reduce((a, r) => a + (r.segments ?? 0), 0))} |`,
  `| Elemen BPMN punya kalimat sumber (anti-halusinasi) | ${rate(out.reduce((a, r) => a + (r.grounded ?? 0), 0), out.reduce((a, r) => a + (r.elements ?? 0), 0))} |`,
  `| BPMN tanpa error BPMN Linter | ${rate(k((r) => r.lintErrors === 0), n)} |`,
  `| Semua lane cocok jabatan AlurKerja tanpa koreksi | ${rate(k((r) => r.lanes !== undefined && r.lanesAuto === r.lanes), n)} |`,
  `| Deploy berhasil tanpa koreksi lane | ${rate(k((r) => !!r.deployed && !r.corrections?.length), n)} |`,
  `| Deploy berhasil (setelah koreksi lane bila perlu) | ${rate(k((r) => !!r.deployed), n)} |`,
  `| Instance uji berjalan | ${rate(k((r) => (r.started ?? 0) > 0), n)} |`,
  `| Rata-rata temuan Reading Guide | ${(out.filter((r) => (r.rgFindings ?? -1) >= 0).reduce((a, r) => a + r.rgFindings!, 0) / Math.max(1, k((r) => (r.rgFindings ?? -1) >= 0))).toFixed(1)} per SOP |`,
  `| Pertanyaan dijawab otomatis (opsi pertama) | ${out.reduce((a, r) => a + (r.autoAnswered ?? 0), 0)} pertanyaan di ${k((r) => (r.autoAnswered ?? 0) > 0)} SOP |`,
  `| Waktu Kirim 7 langkah | median ${med(out.map((r) => r.sec))} dtk/SOP |`,
  '',
  '| SOP | Cakupan | Bersumber | Lint error | Lane cocok | Koreksi lane | Reading Guide | Deploy | Instance |',
  '|---|---|---|---|---|---|---|---|---|',
  ...out.map((r) => `| ${r.title.slice(0, 70)} | ${r.covered ?? '—'}/${r.segments ?? '—'} | ${r.grounded ?? '—'}/${r.elements ?? '—'} | ${r.lintErrors ?? '—'} | ${r.lanesAuto ?? '—'}/${r.lanes ?? '—'} | ${r.corrections?.join('; ') || '—'} | ${r.rgFindings ?? '—'} temuan | ${r.deployed ? 'ya' : `gagal (${r.failedAt}: ${r.error?.slice(0, 80)})`} | ${r.started ?? 0} |`),
  '',
  'Cakupan dan bersumber dihitung dari jejak sumber tiap elemen (refs), digabung per kalimat SOP; kalimat dalam satu SOP tidak sepenuhnya independen, jadi IK-nya sedikit terlalu sempit. IK95% = interval kepercayaan 95% (Wilson). Pertanyaan yang belum dijawab pemilik proses diisi opsi pertama, sama seperti `scripts/e2e.mjs`. Koreksi lane memetakan pelaksana yang tidak cocok ke jabatan terdekat (pimpinan, kepala unit, petugas) dan mewakili satu tindakan reviewer.',
)
mkdirSync('eval/results', { recursive: true })
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
writeFileSync(`eval/results/e2e-deploy-${stamp}.json`, JSON.stringify(out, null, 2))
writeFileSync(`eval/results/e2e-deploy-${stamp}.md`, lines.join('\n') + '\n')
console.log('\n' + lines.join('\n'))

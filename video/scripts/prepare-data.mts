// Menjalankan pipeline FlowForge yang asli pada SOP contoh, lalu menyimpan hasilnya untuk video demo.
// Ingest .docx → Gemini (ekstraksi + validasi + retry) → compiler → BPMN XML → BPMN Linter → Inspector.
// Pakai (dari root repo): npx tsx video/scripts/prepare-data.mts [--reuse]
// --reuse memakai draf IR dari run sebelumnya (video/src/data/draft.json) tanpa memanggil Gemini untuk ekstraksi.
import '../../server/env.ts'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { extractDraft } from '../../server/gemini.ts'
import { ingestFile } from '../../server/ingest.ts'
import { compileDraft } from '../../server/compile.ts'
import { toBpmnXml } from '../../server/bpmn.ts'
import { lintXml } from '../../server/lint/index.ts'
import { inspectProcess } from '../../server/inspector.ts'
import { layoutGraph } from '../../shared/layout.ts'
import type { Graph } from '../../shared/types.ts'

const FILE = 'public/examples/sop-pengajuan-kredit.docx'
const ORG_ROLES = ['Customer Service Officer', 'Analis Kredit', 'Kepala Cabang', 'Teller']

const t0 = Date.now()
const stages: { stage: string; detail: string; at: number }[] = []
const progress = (stage: string, status: string, detail?: string) => {
  if (status === 'done' || status === 'error') stages.push({ stage, detail: detail ?? '', at: Date.now() - t0 })
  console.log(`· ${stage} ${status} ${detail ?? ''}`)
}

const ingest = await ingestFile(readFileSync(FILE), 'sop-pengajuan-kredit.docx')
progress('Membaca dokumen', 'done', ingest.log[0]?.detail)
const CACHE = 'video/src/data/draft.json'
const out = process.argv.includes('--reuse') && existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : await extractDraft(ingest, ORG_ROLES, progress)
writeFileSync(CACHE, JSON.stringify(out, null, 1))
const draft = out.draft as import('../../shared/ir.ts').ProcessDraft
console.log(`ekstraksi: ${out.attempts} percobaan, ${out.errors.length} error tersisa`)

const answered = Object.fromEntries(draft.questions.map((q) => [q.id, q.options[0]?.id]).filter(([, o]) => o))
const serialize = (g: Graph) => {
  const lay = layoutGraph(g)
  return { ...lay, nodes: [...lay.nodes.values()] }
}
const segments = ingest.segments
const open = compileDraft(draft, {}, ORG_ROLES)
const done = compileDraft(draft, answered, ORG_ROLES)
const xml = toBpmnXml({ id: 'demo', processName: draft.name, segments, questions: draft.questions }, done.graph)
const lint = await lintXml(xml)
const lintOpen = await lintXml(toBpmnXml({ id: 'demo', processName: draft.name, segments, questions: draft.questions }, open.graph))
progress('BPMN Linter', 'done', `${lint.length} temuan setelah pertanyaan dijawab`)
const inspector = await inspectProcess({ graph: done.graph, processName: draft.name, segments, answers: answered, questions: draft.questions }, progress)

const data = {
  generatedAt: new Date().toISOString(),
  fileName: ingest.fileName,
  title: ingest.title,
  processName: draft.name,
  kindLabel: ingest.kindLabel,
  segments,
  orgRoles: ORG_ROLES,
  attempts: out.attempts,
  validatorErrors: out.errors,
  stages,
  actors: draft.actors,
  questions: draft.questions.map((q) => ({ id: q.id, aboutId: q.aboutId, text: q.text, why: q.why, refs: q.sourceRefs, options: q.options.map((o) => ({ id: o.id, label: o.label, hint: o.hint })) })),
  answered,
  open: { graph: open.graph, layout: serialize(open.graph), lint: lintOpen },
  done: { graph: done.graph, layout: serialize(done.graph), lint, warnings: done.warnings },
  xml,
  inspector,
}
writeFileSync('video/src/data/demo.json', JSON.stringify(data, null, 1))
console.log(`selesai dalam ${((Date.now() - t0) / 1000).toFixed(0)} s → video/src/data/demo.json`)

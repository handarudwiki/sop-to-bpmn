// Uji tanpa LLM: IR yang memakai semua notasi → validator → compiler → XML → bpmn-moddle.
// Pakai: npx tsx scripts/check-notation.ts [--write /tmp/out.bpmn]
import { writeFileSync } from 'node:fs'
import { BpmnModdle } from 'bpmn-moddle'
import { fixture } from './check-notation-fixture'
import { toBpmnXml } from '../server/bpmn'
import { compileDraft } from '../server/compile'
import { parseDraft, validateDraft, validateMessageFlows } from '../server/validate'

const segs = Array.from({ length: 20 }, (_, i) => ({ id: `S${i + 1}`, text: `Kalimat contoh ${i + 1}` }))

const draft = fixture
const parsed = parseDraft(draft)
if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
const errors = [...validateDraft(parsed.draft, segs.map((s) => s.id)), ...validateMessageFlows(parsed.draft)]
console.log('validator:', errors.length ? errors : 'lolos')

const moddle = new BpmnModdle()
let failed = errors.length > 0
for (const answers of [{}, { q1: 'a' }, { q1: 'b' }]) {
  const { graph, warnings } = compileDraft(parsed.draft, answers)
  const xml = toBpmnXml({ id: 'uji', processName: draft.name, segments: segs, questions: draft.questions }, graph)
  const { warnings: mw } = await moddle.fromXML(xml)
  const ids = new Set([...xml.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]))
  const dangling = [...xml.matchAll(/(?:bpmnElement|sourceRef|targetRef|attachedToRef|default|messageRef|signalRef|errorRef|escalationRef|categoryValueRef|dataObjectRef)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((x) => !ids.has(x))
  const tags = [...new Set([...xml.matchAll(/<bpmn:(\w+)/g)].map((m) => m[1]))].sort()
  console.log(`\njawaban ${JSON.stringify(answers)}: moddle warnings ${mw.length}, referensi menggantung ${dangling.length}`)
  if (mw.length) console.log(mw.map((w) => w.message).slice(0, 8))
  if (dangling.length) console.log(dangling)
  console.log('compiler:', warnings)
  console.log('tag BPMN:', tags.join(' '))
  failed ||= mw.length > 0 || dangling.length > 0
  const out = process.argv[process.argv.indexOf('--write') + 1]
  if (process.argv.includes('--write') && out) writeFileSync(out, xml)
}
if (process.argv.includes('--extraction')) {
  const ex = { id: 'uji', title: draft.name, processName: draft.name, fileName: 'fixture', kind: 'prosa', kindLabel: 'Fixture', identity: [], segments: segs, orgRoles: [], draft: parsed.draft, questions: draft.questions.map((q) => ({ id: q.id, about: q.aboutId ?? '', refs: q.sourceRefs, text: q.text, why: q.why, options: q.options.map((o) => ({ id: o.id, label: o.label, hint: o.hint })) })), model: '-', attempts: 0, errors: [], log: [] }
  writeFileSync(process.argv[process.argv.indexOf('--extraction') + 1], JSON.stringify(ex))
}
if (failed) process.exit(1)

// Uji tanpa LLM: IR yang memakai semua notasi → validator → compiler → XML → bpmn-moddle.
// Pakai: npx tsx scripts/check-notation.ts [--write /tmp/out.bpmn]
import { writeFileSync } from 'node:fs'
import { BpmnModdle } from 'bpmn-moddle'
import { fixture } from './check-notation-fixture'
import type { ProcessDraft } from '../shared/ir'
import { toBpmnXml } from '../shared/bpmn'
import { compileDraft } from '../server/compile'
import { parseDraft, validateDraft, validateMessageFlows } from '../server/validate'

const segs = Array.from({ length: 20 }, (_, i) => ({ id: `S${i + 1}`, text: `Kalimat contoh ${i + 1}` }))

const draft = fixture
const parsed = parseDraft(draft)
if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
const errors = [...validateDraft(parsed.draft, segs.map((s) => s.id)), ...validateMessageFlows(parsed.draft)]
console.log('validator:', errors.length ? errors : 'lolos')

{
  const R = (...x: string[]) => x
  const end = { kind: 'end' as const, id: 'e_tolak', name: 'Permohonan Ditolak', actorId: 'a1', sourceRefs: R('S2') }
  const dup = parseDraft({
    name: 'Uji ID duplikat',
    actors: [{ id: 'a1', name: 'Petugas', external: false, sourceRefs: R('S1') }],
    start: { id: 'st', name: 'Mulai', actorId: 'a1', trigger: 'none', sourceRefs: R('S1') },
    flow: [
      { kind: 'task', id: 't1', name: 'Periksa', actorId: 'a1', taskType: 'user', sourceRefs: R('S1'), inputs: [{ name: 'hasil', label: 'Hasil', type: 'select', required: true, options: ['lengkap', 'kurang', 'palsu'], sourceRefs: R('S1') }] },
      {
        kind: 'gateway', id: 'g1', name: 'Hasil?', actorId: 'a1', gatewayType: 'xor', sourceRefs: R('S2'),
        branches: [
          { label: 'Lengkap', condition: { field: 'hasil', op: 'eq', value: 'lengkap' }, sourceRefs: R('S2'), path: [{ kind: 'end', id: 'e_ok', name: 'Selesai', actorId: 'a1', sourceRefs: R('S2') }] },
          { label: 'Kurang', condition: { field: 'hasil', op: 'eq', value: 'kurang' }, sourceRefs: R('S2'), path: [end] },
          { label: 'Palsu', isDefault: true, sourceRefs: R('S2'), path: [{ ...end }] },
        ],
      },
    ],
    questions: [],
  })
  if (!dup.ok) throw new Error(dup.errors.join('\n'))
  const palsu = (dup.draft.flow[1].branches ?? [])[2]
  const dupErrors = validateDraft(dup.draft, segs.map((s) => s.id))
  if (palsu.path.length || palsu.next !== 'e_tolak' || dupErrors.length) throw new Error(`elemen yang ditulis ulang harus jadi lompatan: ${JSON.stringify({ path: palsu.path, next: palsu.next, dupErrors })}`)
  console.log('elemen ditulis ulang di cabang lain → lompatan next: ok')

}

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
  const formIssues = checkForms(xml)
  if (formIssues.length) console.log('form tidak sesuai format AlurKerja:', formIssues.slice(0, 10))
  failed ||= mw.length > 0 || dangling.length > 0 || formIssues.length > 0
  const out = process.argv[process.argv.indexOf('--write') + 1]
  if (process.argv.includes('--write') && out) writeFileSync(out, xml)
}
// Regresi: cabang yang melompat (next) ke gap harus tersambung ke alur jawaban setelah pertanyaan dijawab.
{
  const jump: ProcessDraft = {
    name: 'Lompat ke gap',
    actors: [{ id: 'a', name: 'Analis', external: false, sourceRefs: ['S1'] }],
    start: { id: 's', name: 'Pengajuan Masuk', actorId: 'a', trigger: 'none', sourceRefs: ['S1'] },
    flow: [
      { kind: 'task', id: 't1', name: 'Nilai Pengajuan', actorId: 'a', taskType: 'user', sourceRefs: ['S1'], inputs: [{ name: 'layak', label: 'Layak?', type: 'select', required: true, options: ['ya', 'tidak'], sourceRefs: ['S1'] }] },
      {
        kind: 'gateway', id: 'g', name: 'Layak?', actorId: 'a', gatewayType: 'xor', sourceRefs: ['S1'],
        branches: [
          { label: 'Ya', condition: { field: 'layak', op: 'eq', value: 'ya' }, sourceRefs: ['S1'], path: [{ kind: 'end', id: 'e_ok', name: 'Pengajuan Diterima', sourceRefs: ['S1'] }] },
          { label: 'Tidak', isDefault: true, sourceRefs: ['S1'], path: [], next: 'gap1' },
        ],
      },
      { kind: 'gap', id: 'gap1', name: 'Penanganan belum jelas', questionId: 'q', sourceRefs: [] },
    ],
    questions: [{ id: 'q', text: 'Apa yang terjadi bila tidak layak?', why: '', sourceRefs: ['S1'], options: [
      { id: 'o1', label: 'Ditolak', hint: '', flow: [{ kind: 'end', id: 'e_tolak', name: 'Pengajuan Ditolak', sourceRefs: [] }] },
      { id: 'o2', label: 'Dikembalikan', hint: '', flow: [{ kind: 'task', id: 't_kembali', name: 'Kembalikan Berkas', actorId: 'a', taskType: 'user', sourceRefs: [] }, { kind: 'end', id: 'e_kembali', name: 'Berkas Dikembalikan', sourceRefs: [] }] },
    ] }],
  }
  for (const [opt, target] of [['o1', 'e_tolak'], ['o2', 't_kembali']] as const) {
    const { graph } = compileDraft(jump, { q: opt })
    const linked = graph.edges.some((e) => e.from === 'g' && e.to === target)
    console.log(`\nregresi next → gap (${opt}): ${linked ? 'tersambung' : 'TERPUTUS'}`)
    failed ||= !linked
  }
}

if (process.argv.includes('--extraction')) {
  const ex = { id: 'uji', title: draft.name, processName: draft.name, fileName: 'fixture', kind: 'prosa', kindLabel: 'Fixture', identity: [], segments: segs, orgRoles: [], draft: parsed.draft, questions: draft.questions.map((q) => ({ id: q.id, about: q.aboutId ?? '', refs: q.sourceRefs, text: q.text, why: q.why, options: q.options.map((o) => ({ id: o.id, label: o.label, hint: o.hint })) })), model: '-', attempts: 0, errors: [], log: [] }
  writeFileSync(process.argv[process.argv.indexOf('--extraction') + 1], JSON.stringify(ex))
}
if (failed) process.exit(1)

/**
 * Kunci field per tipe, sesuai form yang dibuat AlurKerja Studio (contract.bpmn di alurkerja-id/app-v2 dan skill alurkerja-form).
 * `logic` boleh ada di tipe mana pun.
 */
function checkForms(xml: string): string[] {
  const base = ['label', 'name', 'form_field_type', 'ui_type', 'defaultValue', 'tooltip', 'disabled', 'constraints']
  const KEYS: Record<string, string[]> = {
    INPUT_TEXT: [...base, 'placeholder'],
    INPUT_TEXTAREA: [...base, 'placeholder'],
    INPUT_EMAIL: [...base, 'placeholder'],
    INPUT_NUMBER: [...base, 'placeholder', 'separator'],
    INPUT_DATE: [...base, 'placeholder', 'format', 'dateValidation'],
    INPUT_SELECT: [...base, 'placeholder', 'select_searchable', 'multiple', 'select_options'],
    INPUT_RADIO: [...base, 'orientation', 'select_options'],
    INPUT_CHECKBOX: base,
    INPUT_FILE_UPLOAD: ['ui_type', 'label', 'name', 'tooltip', 'disabled', 'multiple_file', 'max_file_size', 'extensions', 'constraints'],
  }
  const issues: string[] = []
  if (xml.includes('alurkerja:form') && !xml.includes('xmlns:alurkerja="http://alurkerja.id/schema/bpmn"')) issues.push('namespace alurkerja tidak ada')
  for (const m of xml.matchAll(/<bpmn:(\w+) id="([^"]+)"[^>]*? alurkerja:form="([^"]*)"/g)) {
    const [, tag, id, raw] = m
    if (raw.includes('&quot;')) issues.push(`${id}: form memakai &quot; (harus &#34;)`)
    const form = JSON.parse(raw.replace(/&#34;/g, '"').replace(/&lt;/g, '<').replace(/&amp;/g, '&'))
    const main = form[0]
    if (main?.ui_type !== 'MAIN_DIV' || main.children?.[0]?.ui_type !== 'FORM_MAIN' || main.children[0].children?.[0]?.ui_type !== 'DIV') issues.push(`${id}: struktur bukan MAIN_DIV → FORM_MAIN → DIV`)
    const fields = main?.children?.[0]?.children?.[0]?.children ?? []
    let seenEditable = false
    for (const f of fields) {
      const type = f.form_field_type ?? f.ui_type
      const want = KEYS[type]
      if (!want) {
        issues.push(`${id}.${f.name}: tipe ${type} tidak dikenal`)
        continue
      }
      const got = Object.keys(f).filter((k) => k !== 'logic').sort()
      const exp = [...want].sort()
      if (got.join() !== exp.join()) issues.push(`${id}.${f.name} (${type}): kunci ${got.join(',')} ≠ ${exp.join(',')}`)
      if (typeof f.label?.en !== 'string' || typeof f.label?.id !== 'string') issues.push(`${id}.${f.name}: label harus {en, id}`)
      if (f.disabled && f.logic?.expression !== `${f.name}==""`) issues.push(`${id}.${f.name}: field read-only harus memakai logic ${f.name}==""`)
      if (f.disabled && seenEditable) issues.push(`${id}.${f.name}: field read-only harus di atas field editable`)
      if (!f.disabled) seenEditable = true
      if (type === 'INPUT_DATE' && f.format !== 'dd/MM/yyyy') issues.push(`${id}.${f.name}: format tanggal harus dd/MM/yyyy`)
    }
    if (tag === 'userTask' && !/camunda:assignee="\$\{initiator\}"/.test(m[0])) issues.push(`${id}: user task tanpa camunda:assignee`)
  }
  for (const m of xml.matchAll(/<bpmn:userTask id="([^"]+)"[\s\S]*?<\/bpmn:userTask>/g))
    for (const ev of ['create', 'assignment', 'update', 'complete'])
      if (!m[0].includes(`delegateExpression="\${globalTaskListener}" event="${ev}"`)) issues.push(`${m[1]}: taskListener ${ev} tidak ada`)
  return issues
}

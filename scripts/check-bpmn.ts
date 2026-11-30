// Pemeriksaan kontrak AlurKerja pada output compiler. Jalankan: npm run check:bpmn (butuh bun).
// Kontraknya diuji end-to-end di AlurKerja lokal 30 Nov (knowledge/notes/12-eksplorasi-e2e-alurkerja.md).
import assert from 'node:assert/strict'
import { DEMO_ORG } from '../src/data/alurkerja'
import { scenarios } from '../src/data/scenarios'
import { isoDuration, toBpmnXml } from '../src/lib/bpmn'
import { buildGraph } from '../src/lib/graph'
import { preflight } from '../src/lib/preflight'

assert.equal(isoDuration('15 menit'), 'PT15M')
assert.equal(isoDuration('1 jam'), 'PT1H')
assert.equal(isoDuration('1,5 jam'), 'PT90M')
assert.equal(isoDuration('2 hari kerja'), 'P2D')
assert.equal(isoDuration('1,5 hari'), undefined)
assert.equal(isoDuration('segera'), undefined)

const answered = (id: string) => {
  const s = scenarios.find((x) => x.id === id)!
  return { s, g: buildGraph(s, Object.fromEntries(s.questions.map((q) => [q.id, q.options[0].id]))) }
}
const errors = (issues: ReturnType<typeof preflight>) => issues.filter((i) => i.level === 'error')
const catches = (xml: string) => xml.match(/<bpmn:intermediateCatchEvent[\s\S]*?<\/bpmn:intermediateCatchEvent>/g) ?? []

{
  // SOP AP, semua pertanyaan dijawab: siap deploy ke organisasi demo.
  const { s, g } = answered('sop-ap')
  assert.deepEqual(errors(preflight(s, g, DEMO_ORG)), [])
  const xml = toBpmnXml(s, g, DEMO_ORG)
  const tasks = xml.match(/<bpmn:userTask [^>]*>/g) ?? []
  assert.ok(tasks.length >= 7)
  for (const t of tasks) {
    assert.match(t, /camunda:candidateGroups="\d+"/)
    assert.match(t, /alurkerja:form="/)
    assert.match(t, /alurkerja:slaDuration="P/)
    assert.match(t, /dokumentasi:dokumentasi="/)
  }
  assert.ok(!xml.includes('${initiator}'))
  assert.match(xml, /candidateStarter:organizationId="1" camunda:candidateStarterGroups="3"/)
  assert.equal((xml.match(/orgselect:organizationRoleId=/g) ?? []).length, g.lanes.length)
  assert.ok(!xml.match(/<bpmn:startEvent[\s\S]*?<\/bpmn:startEvent>/)![0].includes('messageEventDefinition'))
  assert.match(xml, /sourceRef="p_pemohon" targetRef="Participant_main"/)
  assert.ok(catches(xml).length > 0)
  for (const c of catches(xml)) assert.match(c, /messageRef="Message_/)
}

{
  // Belum dijawab: tetap Draf.
  const s = scenarios.find((x) => x.id === 'sop-ap')!
  assert.ok(errors(preflight(s, buildGraph(s, {}), DEMO_ORG)).some((i) => i.text.includes('pertanyaan')))
}

{
  // Kredit: jabatan bank tidak ada di organisasi demo → Draf, dan tugas tidak diberi penerima palsu.
  const { s, g } = answered('kredit')
  assert.ok(errors(preflight(s, g, DEMO_ORG)).some((i) => i.text.includes('belum terhubung')))
  const xml = toBpmnXml(s, g, DEMO_ORG)
  assert.ok(!xml.includes('camunda:candidateGroups') && !xml.includes('${initiator}'))
  for (const c of catches(xml)) assert.match(c, /messageRef="Message_/)
}

console.log('check-bpmn: ok')

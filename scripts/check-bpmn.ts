import assert from 'node:assert/strict'
import { DEMO_ORG } from '../src/data/alurkerja'
import { scenarios } from '../src/data/scenarios'
import { isoDuration, toBpmnXml } from '../shared/bpmn'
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
  const { s, g } = answered('sop-ap')
  assert.deepEqual(errors(preflight(s, g, DEMO_ORG)), [])
  const xml = toBpmnXml({ ...s, org: DEMO_ORG }, g)
  const tasks = xml.match(/<bpmn:userTask [^>]*>/g) ?? []
  assert.ok(tasks.length >= 7)
  for (const t of tasks) {
    assert.match(t, /camunda:candidateGroups="\d+"/)
    assert.match(t, /alurkerja:form="/)
    assert.match(t, /alurkerja:slaDuration="P/)
    assert.match(t, /dokumentasi:dokumentasi="/)
  }
  assert.ok(!xml.includes('${initiator}'))
  assert.match(xml, /<bpmn:participant id="Participant_main" name="Dinas Contoh"/)
  assert.match(xml, /<bpmn:process id="[^"]+" name="Penerbitan Surat Keterangan"/)
  assert.match(xml, /candidateStarter:organizationId="1" camunda:candidateStarterGroups="3"/)
  assert.equal((xml.match(/orgselect:organizationRoleId=/g) ?? []).length, g.lanes.length)
  assert.ok(!xml.match(/<bpmn:startEvent[\s\S]*?<\/bpmn:startEvent>/)![0].includes('messageEventDefinition'))
  assert.match(xml, /sourceRef="p_pemohon" targetRef="Participant_main"/)
  assert.ok(catches(xml).length > 0)
  for (const c of catches(xml)) assert.match(c, /messageRef="Message_/)
}

{
  const s = scenarios.find((x) => x.id === 'sop-ap')!
  assert.ok(errors(preflight(s, buildGraph(s, {}), DEMO_ORG)).some((i) => i.text.includes('pertanyaan')))
}

{
  const { s, g } = answered('kredit')
  assert.ok(errors(preflight(s, g, DEMO_ORG)).some((i) => i.text.includes('belum terhubung')))
  const xml = toBpmnXml({ ...s, org: DEMO_ORG }, g)
  assert.ok(!xml.includes('camunda:candidateGroups') && xml.includes('${initiator}'))
  assert.match(toBpmnXml({ ...s }, g), /<bpmn:participant id="Participant_main" name="Pengajuan Kredit"/)
  for (const c of catches(xml)) assert.match(c, /messageRef="Message_/)
}

{
  const { s, g } = answered('sop-ap')
  const ins = (id: string) => g.edges.filter((e) => e.to === id)
  const t = g.nodes.filter((n) => n.kind === 'task' || n.kind === 'end').sort((a, b) => ins(b.id).length - ins(a.id).length)[0]
  const j = structuredClone(g)
  for (const e of j.edges) if (e.to === t.id) e.to = 'g_join_uji'
  j.nodes.push({ id: 'g_join_uji', kind: 'xor', label: '', lane: t.lane, col: t.col, refs: [] })
  j.edges.push({ id: 'f_join_uji', from: 'g_join_uji', to: t.id })
  assert.deepEqual(errors(preflight(s, j, DEMO_ORG)), [], 'gateway gabungan tanpa nama dan tanpa kondisi pada jalur tunggalnya tidak menahan deploy')

  const fork = g.nodes.find((n) => n.kind === 'xor' && g.edges.filter((e) => e.from === n.id).length > 1)!
  const k = structuredClone(g)
  const branch = k.edges.find((e) => e.from === fork.id && !e.isDefault)!
  delete branch.cond
  assert.ok(errors(preflight(s, k, DEMO_ORG)).some((i) => i.text.includes('cabang tanpa kondisi')), 'cabang keputusan tanpa kondisi tetap error')
}

console.log('check-bpmn: ok')

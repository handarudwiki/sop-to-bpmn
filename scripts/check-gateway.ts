import assert from 'node:assert/strict'
import { toBpmnXml } from '../shared/bpmn'
import type { Graph } from '../shared/types'
import { DEMO_ORG } from '../src/data/alurkerja'
import { lintXml } from '../server/lint'

const lane = { id: 'L1', name: 'Petugas Pelayanan', role: 'Petugas Pelayanan', score: 1, reason: '', refs: [] }
const node = (id: string, kind: string, label: string) => ({ id, kind, label, lane: 'L1', col: 0, refs: [] })
const g = {
  lanes: [lane],
  pools: [],
  msgs: [],
  nodes: [node('s', 'start', 'Mulai'), node('a', 'task', 'Triase CR'), node('g', 'xor', 'CR disetujui?'), node('b', 'task', 'Estimasi'), node('e', 'end', 'Selesai')],
  edges: [
    { id: 'f1', from: 's', to: 'a' },
    { id: 'f2', from: 'a', to: 'g' },
    { id: 'f3', from: 'g', to: 'b', label: 'disetujui', cond: { field: 'cr_disetujui', op: '==', value: 'ya' } },
    { id: 'f4', from: 'b', to: 'e' },
  ],
} as unknown as Graph

const xml = toBpmnXml({ id: 'uji_gateway', processName: 'Uji gateway', segments: [], questions: [], fileName: 'uji.pdf', identity: [], org: DEMO_ORG }, g)
const f3 = xml.match(/<bpmn:sequenceFlow id="f3"[\s\S]*?(\/>|<\/bpmn:sequenceFlow>)/)![0]
assert.ok(!f3.includes('conditionExpression'), 'cabang tunggal exclusive gateway tidak boleh membawa kondisi (Camunda ENGINE-09005)')
assert.ok(f3.includes('name="disetujui"'), 'label cabang tetap ditulis')

const issues = await lintXml(xml)
assert.ok(
  issues.some((i) => i.elementId === 'g' && /satu cabang|one outgoing/i.test(i.message)),
  'linter memperingatkan gateway yang hanya punya satu cabang keluar',
)
{
  const g2 = {
    lanes: [lane],
    pools: [],
    msgs: [],
    nodes: [node('s', 'start', 'Mulai'), node('a', 'task', 'Susun surat'), node('do1', 'dataObject', 'Surat izin'), node('e', 'end', 'Pemohon unduh surat')],
    edges: [
      { id: 'f1', from: 's', to: 'a' },
      { id: 'f2', from: 'a', to: 'e' },
    ],
    assocs: [
      { id: 'DataOutputAssociation_a_do1', kind: 'dataOutput', from: 'a', to: 'do1' },
      { id: 'DataInputAssociation_e_do1', kind: 'dataInput', from: 'do1', to: 'e' },
    ],
  } as unknown as Graph
  const x2 = toBpmnXml({ id: 'uji_data_event', processName: 'Uji data ke event', segments: [], questions: [], fileName: 'uji.pdf', identity: [], org: DEMO_ORG }, g2)
  const ids = new Set([...x2.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]))
  const dangling = [...x2.matchAll(/bpmnElement="([^"]+)"/g)].map((m) => m[1]).filter((x) => !ids.has(x))
  assert.deepEqual(dangling, [], 'diagram tidak boleh merujuk asosiasi data yang tidak ditulis (Camunda ENGINE-09005)')
  assert.ok(x2.includes('<bpmn:dataOutputAssociation id="DataOutputAssociation_a_do1">'), 'asosiasi data dari task tetap ditulis')
}
console.log('check-gateway: ok')

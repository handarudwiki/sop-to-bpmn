// Uji BPMN Linter (https://bpmn.id/rules): setiap aturan punya contoh salah (wajib terdeteksi) dan contoh benar (tidak boleh terdeteksi),
// lalu fixture semua notasi dikompilasi dan dilint.
// Pakai: npx tsx scripts/check-lint.ts
import { LINT_RULES } from '../shared/lint'
import { lintXml } from '../server/lint'

// ── Pembuat XML mini (semantik + DI) ──

interface N {
  t: string
  id: string
  name?: string
  attrs?: string
  body?: string
  lane?: string
  children?: Spec
  expanded?: boolean
  at?: [number, number] // posisi manual (untuk uji overlap)
  noDi?: boolean
}
type F = [id: string, from: string, to: string, cond?: string]
interface Spec {
  nodes: N[]
  flows: F[]
}
interface LaneSpec {
  id: string
  name?: string
  children?: LaneSpec[]
}
interface Doc {
  process: Spec
  lanes?: LaneSpec[]
  pool?: boolean
  ext?: { id: string; name: string }[]
  msgs?: [string, string, string][]
  roots?: string
}

const ev = {
  msg: '<bpmn:messageEventDefinition />',
  timer: '<bpmn:timerEventDefinition><bpmn:timeDuration xsi:type="bpmn:tFormalExpression">PT5M</bpmn:timeDuration></bpmn:timerEventDefinition>',
  terminate: '<bpmn:terminateEventDefinition />',
  comp: '<bpmn:compensateEventDefinition />',
  link: (n: string) => `<bpmn:linkEventDefinition name="${n}" />`,
  cond: (body: string) => `<bpmn:conditionalEventDefinition><bpmn:condition xsi:type="bpmn:tFormalExpression">${body}</bpmn:condition></bpmn:conditionalEventDefinition>`,
}
const isEvent = (t: string) => /Event$/.test(t)
const isGw = (t: string) => /Gateway$/.test(t)
const size = (n: N): [number, number] => (isEvent(n.t) ? [36, 36] : isGw(n.t) ? [50, 50] : n.children && n.expanded ? [Math.max(1, n.children.nodes.length) * 140 + 60, 170] : [100, 80])

function semantic(s: Spec, pad: string): string {
  const out: string[] = []
  for (const n of s.nodes) {
    const io = [
      ...s.flows.filter((f) => f[2] === n.id).map((f) => `<bpmn:incoming>${f[0]}</bpmn:incoming>`),
      ...s.flows.filter((f) => f[1] === n.id).map((f) => `<bpmn:outgoing>${f[0]}</bpmn:outgoing>`),
    ]
    const inner = [...io, n.body ?? '', n.children ? semantic(n.children, pad + '  ') : ''].join('')
    out.push(`${pad}<bpmn:${n.t} id="${n.id}"${n.name === undefined ? ` name="${n.id}"` : n.name ? ` name="${n.name}"` : ''} ${n.attrs ?? ''}>${inner}</bpmn:${n.t}>`)
  }
  for (const [id, a, b, c] of s.flows)
    out.push(`${pad}<bpmn:sequenceFlow id="${id}" sourceRef="${a}" targetRef="${b}"${c !== undefined ? ` name="${id}"` : ''}>${c !== undefined ? `<bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${c}</bpmn:conditionExpression>` : ''}</bpmn:sequenceFlow>`)
  return out.join('\n')
}

function build(d: Doc): string {
  const leaves: string[] = []
  const collectLeaves = (ls: LaneSpec[]) => ls.forEach((l) => (l.children?.length ? collectLeaves(l.children) : leaves.push(l.id)))
  collectLeaves(d.lanes ?? [])
  const row = (lane?: string) => Math.max(0, leaves.indexOf(lane ?? leaves[0]))
  const pos = new Map<string, [number, number, number, number]>()
  const shapes: string[] = []
  const edges: string[] = []
  let x = 80
  const place = (s: Spec, ox: number | null, oy: number | null) => {
    s.nodes.forEach((n) => {
      const [w, h] = size(n)
      let px: number
      let py: number
      if (n.at) [px, py] = n.at
      else if (n.t === 'boundaryEvent') {
        const host = pos.get(/attachedToRef="([^"]+)"/.exec(n.attrs ?? '')?.[1] ?? '')
        ;[px, py] = host ? [host[0] + 20, host[1] + host[3] - 18] : [x, 300]
      } else if (ox !== null && oy !== null) {
        px = ox
        py = oy
        ox += 140
      } else {
        px = x
        py = 60 + row(n.lane) * 220 + (170 - h) / 2
        x += w + 60
      }
      pos.set(n.id, [px, py, w, h])
      if (!n.noDi) shapes.push(`<bpmndi:BPMNShape id="${n.id}_di" bpmnElement="${n.id}"${n.children ? ` isExpanded="${!!n.expanded}"` : ''}><dc:Bounds x="${px}" y="${py}" width="${w}" height="${h}" /></bpmndi:BPMNShape>`)
      if (n.children && n.expanded) place(n.children, px + 30, py + 45)
    })
    for (const [id, a, b] of s.flows) {
      const p = pos.get(a)
      const q = pos.get(b)
      if (p && q) edges.push(`<bpmndi:BPMNEdge id="${id}_di" bpmnElement="${id}"><di:waypoint x="${p[0] + p[2] / 2}" y="${p[1] + p[3] / 2}" /><di:waypoint x="${q[0] + q[2] / 2}" y="${q[1] + q[3] / 2}" /></bpmndi:BPMNEdge>`)
    }
  }
  place(d.process, null, null)
  // Sub-process yang dilipat: anak-anaknya di plane tersendiri tidak diperlukan untuk uji; tidak dibuat DI agar tetap valid kita beri shape di luar.
  const collapsedKids = (s: Spec) =>
    s.nodes.forEach((n) => {
      if (n.children && !n.expanded) {
        let cx = 80
        for (const k of n.children.nodes) {
          const [w, h] = size(k)
          pos.set(k.id, [cx, 900, w, h])
          cx += 140
        }
      }
    })
  collapsedKids(d.process)
  const width = Math.max(x + 60, 600)
  const lanesXml: string[] = []
  const laneShapes: string[] = []
  const nodesIn = (laneId: string): string[] => {
    const own = d.process.nodes.filter((n) => (n.lane ?? leaves[0]) === laneId).map((n) => n.id)
    return own
  }
  const laneXml = (ls: LaneSpec[], pad: string): string =>
    ls
      .map((l) => {
        const kids = l.children?.length ? `${pad}  <bpmn:childLaneSet id="CLS_${l.id}">\n${laneXml(l.children, pad + '    ')}\n${pad}  </bpmn:childLaneSet>\n` : ''
        const refsOf = (x: LaneSpec): string[] => (x.children?.length ? x.children.flatMap(refsOf) : nodesIn(x.id))
        const refs = refsOf(l).map((r) => `${pad}  <bpmn:flowNodeRef>${r}</bpmn:flowNodeRef>`).join('\n')
        const leafRows = (x: LaneSpec): number[] => (x.children?.length ? x.children.flatMap(leafRows) : [row(x.id)])
        const rows = leafRows(l)
        laneShapes.push(`<bpmndi:BPMNShape id="${l.id}_di" bpmnElement="${l.id}" isHorizontal="true"><dc:Bounds x="${l.children?.length ? 30 : 60}" y="${40 + Math.min(...rows) * 220}" width="${width - (l.children?.length ? 30 : 60)}" height="${rows.length * 220}" /></bpmndi:BPMNShape>`)
        return `${pad}<bpmn:lane id="${l.id}" name="${l.name ?? l.id}">\n${refs}\n${kids}${pad}</bpmn:lane>`
      })
      .join('\n')
  if (d.lanes?.length) lanesXml.push(`    <bpmn:laneSet id="LS">\n${laneXml(d.lanes, '      ')}\n    </bpmn:laneSet>`)
  const poolH = Math.max(1, leaves.length) * 220
  const collab = d.pool || d.ext?.length || d.msgs?.length
  const ext = d.ext ?? []
  ext.forEach((p, i) => pos.set(p.id, [0, 80 + poolH + i * 140, width, 100]))
  pos.set('P_main', [0, 40, width, poolH])
  const msgXml = (d.msgs ?? []).map(([id, a, b]) => `<bpmn:messageFlow id="${id}" sourceRef="${a}" targetRef="${b}" />`)
  const msgEdges = (d.msgs ?? []).map(([id, a, b]) => {
    const p = pos.get(a)!
    const q = pos.get(b)!
    return `<bpmndi:BPMNEdge id="${id}_di" bpmnElement="${id}"><di:waypoint x="${p[0] + p[2] / 2}" y="${p[1] + p[3] / 2}" /><di:waypoint x="${q[0] + q[2] / 2}" y="${q[1] + q[3] / 2}" /></bpmndi:BPMNEdge>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:camunda="http://camunda.org/schema/1.0/bpmn" id="Defs" targetNamespace="http://bpmn.io/schema/bpmn">
${collab ? `  <bpmn:collaboration id="Collab"><bpmn:participant id="P_main" name="Proses" processRef="Proc" />${ext.map((p) => `<bpmn:participant id="${p.id}" name="${p.name}" />`).join('')}${msgXml.join('')}</bpmn:collaboration>` : ''}
${d.roots ?? ''}
  <bpmn:process id="Proc" isExecutable="true">
${lanesXml.join('\n')}
${semantic(d.process, '    ')}
  </bpmn:process>
  <bpmndi:BPMNDiagram id="Dia"><bpmndi:BPMNPlane id="Plane" bpmnElement="${collab ? 'Collab' : 'Proc'}">
${collab ? `<bpmndi:BPMNShape id="P_main_di" bpmnElement="P_main" isHorizontal="true"><dc:Bounds x="0" y="40" width="${width}" height="${poolH}" /></bpmndi:BPMNShape>` : ''}
${ext.map((p) => { const b = pos.get(p.id)!; return `<bpmndi:BPMNShape id="${p.id}_di" bpmnElement="${p.id}" isHorizontal="true"><dc:Bounds x="${b[0]}" y="${b[1]}" width="${b[2]}" height="${b[3]}" /></bpmndi:BPMNShape>` }).join('\n')}
${laneShapes.join('\n')}
${shapes.join('\n')}
${edges.join('\n')}
${msgEdges.join('\n')}
  </bpmndi:BPMNPlane></bpmndi:BPMNDiagram>
</bpmn:definitions>`
}

/** Rantai berurutan: start → ... → end dengan flow otomatis f1, f2, ... */
function chain(...nodes: N[]): Spec {
  return { nodes, flows: nodes.slice(1).map((n, i) => [`f${i + 1}`, nodes[i].id, n.id] as F) }
}
const S = (id = 's', extra: Partial<N> = {}): N => ({ t: 'startEvent', id, ...extra })
const E = (id = 'e', extra: Partial<N> = {}): N => ({ t: 'endEvent', id, ...extra })
const U = (id: string, extra: Partial<N> = {}): N => ({ t: 'userTask', id, ...extra })
const G = (t: string, id: string, extra: Partial<N> = {}): N => ({ t, id, ...extra })
const ok = (): Doc => ({ process: chain(S(), U('t1'), E()), pool: true, lanes: [{ id: 'L1' }] })
const withSpec = (process: Spec, more: Partial<Doc> = {}): Doc => ({ process, pool: true, lanes: [{ id: 'L1' }], ...more })

/** XOR split/join dengan kondisi benar, mengikuti cabang ya/tidak. */
const xor = (c1: string | undefined, c2: string | undefined, def?: string): Spec => ({
  nodes: [S(), U('t1'), G('exclusiveGateway', 'g1', { name: 'Setuju?', attrs: def ? `default="${def}"` : '' }), U('ta'), U('tb'), G('exclusiveGateway', 'g2', { name: '' }), E()],
  flows: [['f1', 's', 't1'], ['f2', 't1', 'g1'], ['fa', 'g1', 'ta', c1], ['fb', 'g1', 'tb', c2], ['f3', 'ta', 'g2'], ['f4', 'tb', 'g2'], ['f5', 'g2', 'e']].map((f) => (f[3] === undefined ? f.slice(0, 3) : f)) as F[],
})
const gwPair = (type: string, joinType = type): Spec => ({
  nodes: [S(), U('t1'), G(type, 'g1', { name: 'Cabang?' }), U('ta'), U('tb'), G(joinType, 'g2', { name: '' }), E()],
  flows: [['f1', 's', 't1'], ['f2', 't1', 'g1'], ['fa', 'g1', 'ta', type === 'parallelGateway' ? undefined : '${a}'], ['fb', 'g1', 'tb', type === 'parallelGateway' ? undefined : '${b}'], ['f3', 'ta', 'g2'], ['f4', 'tb', 'g2'], ['f5', 'g2', 'e']].map((f) => (f[3] === undefined ? f.slice(0, 3) : f)) as F[],
})
const gwSplitOnly = (type: string): Spec => ({
  nodes: [S(), U('t1'), G(type, 'g1', { name: 'Cabang?' }), U('ta'), U('tb'), E('ea'), E('eb')],
  flows: [['f1', 's', 't1'], ['f2', 't1', 'g1'], ['fa', 'g1', 'ta', type === 'parallelGateway' ? undefined : '${a}'], ['fb', 'g1', 'tb', type === 'parallelGateway' ? undefined : '${b}'], ['f3', 'ta', 'ea'], ['f4', 'tb', 'eb']].map((f) => (f[3] === undefined ? f.slice(0, 3) : f)) as F[],
})

// ── Kasus uji per aturan: [contoh salah, contoh benar] ──

const sub = (kids: Spec, extra: Partial<N> = {}): N => ({ t: 'subProcess', id: 'sp', name: 'Sub', children: kids, expanded: true, ...extra })
const cases: Record<string, [Doc, Doc]> = {
  'ad-hoc-sub-process': [
    withSpec(chain(S(), { t: 'adHocSubProcess', id: 'sp', name: 'Adhoc', expanded: true, children: chain(S('s2'), U('a1'), E('e2')) }, E())),
    withSpec(chain(S(), { t: 'adHocSubProcess', id: 'sp', name: 'Adhoc', expanded: true, children: { nodes: [U('a1'), U('a2')], flows: [] } }, E())),
  ],
  'boundary-event-has-outgoing': [
    withSpec({ nodes: [S(), U('t1'), { t: 'boundaryEvent', id: 'b1', attrs: 'attachedToRef="t1"', body: ev.timer }, E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'e']] }),
    withSpec({ nodes: [S(), U('t1'), { t: 'boundaryEvent', id: 'b1', attrs: 'attachedToRef="t1"', body: ev.timer }, E(), U('t2'), E('e2')], flows: [['f1', 's', 't1'], ['f2', 't1', 'e'], ['f3', 'b1', 't2'], ['f4', 't2', 'e2']] }),
  ],
  'boundary-event-valid-attachment': [
    withSpec({ nodes: [S(), U('t1'), { t: 'boundaryEvent', id: 'b1', body: ev.timer, at: [400, 300] }, E(), U('t2'), E('e2')], flows: [['f1', 's', 't1'], ['f2', 't1', 'e'], ['f3', 'b1', 't2'], ['f4', 't2', 'e2']] }),
    withSpec({ nodes: [S(), U('t1'), { t: 'boundaryEvent', id: 'b1', attrs: 'attachedToRef="t1"', body: ev.timer }, E(), U('t2'), E('e2')], flows: [['f1', 's', 't1'], ['f2', 't1', 'e'], ['f3', 'b1', 't2'], ['f4', 't2', 'e2']] }),
  ],
  'conditional-event': [
    withSpec(chain(S(), U('t1'), { t: 'intermediateCatchEvent', id: 'c1', body: '<bpmn:conditionalEventDefinition><bpmn:condition xsi:type="bpmn:tFormalExpression" /></bpmn:conditionalEventDefinition>' }, E())),
    withSpec(chain(S(), U('t1'), { t: 'intermediateCatchEvent', id: 'c1', body: ev.cond('${saldo > 0}') }, E())),
  ],
  'conditional-flows': [withSpec(gwPair('inclusiveGateway')), withSpec(gwPair('inclusiveGateway'))],
  'end-event-no-outgoing': [
    withSpec({ nodes: [S(), U('t1'), E('e1'), U('t2'), E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'e1'], ['f3', 'e1', 't2'], ['f4', 't2', 'e']] }),
    ok(),
  ],
  'end-event-required': [withSpec(chain(S(), U('t1'))), ok()],
  'event-sub-process-typed-start-event': [
    withSpec({ nodes: [...chain(S(), U('t1'), E()).nodes, { t: 'subProcess', id: 'esp', name: 'Esp', attrs: 'triggeredByEvent="true"', expanded: true, children: chain(S('s2'), U('t2'), E('e2')) }], flows: chain(S(), U('t1'), E()).flows }),
    withSpec({ nodes: [...chain(S(), U('t1'), E()).nodes, { t: 'subProcess', id: 'esp', name: 'Esp', attrs: 'triggeredByEvent="true"', expanded: true, children: chain(S('s2', { body: ev.timer }), U('t2'), E('e2')) }], flows: chain(S(), U('t1'), E()).flows }),
  ],
  'event-based-gateway': [
    withSpec({ nodes: [S(), U('t1'), G('eventBasedGateway', 'g1'), { t: 'intermediateCatchEvent', id: 'c1', body: ev.timer }, E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'g1'], ['f3', 'g1', 'c1'], ['f4', 'c1', 'e']] }),
    withSpec({ nodes: [S(), U('t1'), G('eventBasedGateway', 'g1'), { t: 'intermediateCatchEvent', id: 'c1', body: ev.timer }, { t: 'intermediateCatchEvent', id: 'c2', body: ev.msg }, E(), E('e2')], flows: [['f1', 's', 't1'], ['f2', 't1', 'g1'], ['f3', 'g1', 'c1'], ['f4', 'c1', 'e'], ['f5', 'g1', 'c2'], ['f6', 'c2', 'e2']] }),
  ],
  'fake-join': [
    withSpec({ nodes: [S(), U('t1'), G('exclusiveGateway', 'g1', { name: 'Ok?', attrs: 'default="fb"' }), U('ta'), U('tb'), E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'g1'], ['fa', 'g1', 'ta', '${ok}'], ['fb', 'g1', 'tb'], ['f3', 'ta', 'tb'], ['f4', 'tb', 'e']] }),
    withSpec(xor('${ok}', undefined, 'fb')),
  ],
  global: [
    { ...ok(), roots: '<bpmn:message id="M_unused" name="Tidak Dipakai" />' },
    { ...withSpec(chain(S('s', { body: '<bpmn:messageEventDefinition messageRef="M1" />' }), U('t1'), E()), { ext: [{ id: 'P_x', name: 'Luar' }], msgs: [['mf', 'P_x', 's']] }), roots: '<bpmn:message id="M1" name="Pesan" />' },
  ],
  'inclusive-gateway-balanced': [withSpec(gwSplitOnly('inclusiveGateway')), withSpec(gwPair('inclusiveGateway'))],
  'intermediate-event-has-outgoing': [
    withSpec({ nodes: [S(), U('t1'), { t: 'intermediateCatchEvent', id: 'c1', body: ev.timer }, E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'c1'], ['f3', 't1', 'e']] }),
    withSpec(chain(S(), U('t1'), { t: 'intermediateCatchEvent', id: 'c1', body: ev.timer }, E())),
  ],
  'label-required': [withSpec(chain(S(), U('t1', { name: '' }), E())), ok()],
  'lane-has-activity': [
    withSpec({ nodes: [S('s', { lane: 'L1' }), U('t1', { lane: 'L1' }), E('e', { lane: 'L2' })], flows: [['f1', 's', 't1'], ['f2', 't1', 'e']] }, { lanes: [{ id: 'L1' }, { id: 'L2' }] }),
    withSpec({ nodes: [S('s', { lane: 'L1' }), U('t1', { lane: 'L1' }), U('t2', { lane: 'L2' }), E('e', { lane: 'L2' })], flows: [['f1', 's', 't1'], ['f2', 't1', 't2'], ['f3', 't2', 'e']] }, { lanes: [{ id: 'L1' }, { id: 'L2' }] }),
  ],
  'link-event': [
    withSpec({ nodes: [S(), U('t1'), { t: 'intermediateThrowEvent', id: 'lt', body: ev.link('A') }, { t: 'intermediateCatchEvent', id: 'lc', body: ev.link('B') }, U('t2'), E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'lt'], ['f3', 'lc', 't2'], ['f4', 't2', 'e']] }),
    withSpec({ nodes: [S(), U('t1'), { t: 'intermediateThrowEvent', id: 'lt', body: ev.link('A') }, { t: 'intermediateCatchEvent', id: 'lc', body: ev.link('A') }, U('t2'), E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'lt'], ['f3', 'lc', 't2'], ['f4', 't2', 'e']] }),
  ],
  'loop-without-wait-state': [
    withSpec({ nodes: [S(), U('t1'), { t: 'serviceTask', id: 'svc', attrs: 'camunda:class="x.Send"' }, G('exclusiveGateway', 'g1', { name: 'Gagal?', attrs: 'default="fok"' }), E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'svc'], ['f3', 'svc', 'g1'], ['fr', 'g1', 'svc', '${gagal}'], ['fok', 'g1', 'e']] }),
    withSpec({ nodes: [S(), U('t1'), { t: 'serviceTask', id: 'svc', attrs: 'camunda:class="x.Send"' }, G('exclusiveGateway', 'g1', { name: 'Gagal?', attrs: 'default="fok"' }), { t: 'intermediateCatchEvent', id: 'w', body: ev.timer }, E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'svc'], ['f3', 'svc', 'g1'], ['fr', 'g1', 'w', '${gagal}'], ['fw', 'w', 'svc'], ['fok', 'g1', 'e']] }),
  ],
  'message-catch-has-incoming-message-flow': [
    withSpec(chain(S(), U('t1'), { t: 'intermediateCatchEvent', id: 'm1', body: ev.msg }, E())),
    withSpec(chain(S(), U('t1'), { t: 'intermediateCatchEvent', id: 'm1', body: ev.msg }, E()), { ext: [{ id: 'P_x', name: 'Pemasok' }], msgs: [['mf', 'P_x', 'm1']] }),
  ],
  'message-end-has-outgoing-message-flow': [
    withSpec(chain(S(), U('t1'), E('e', { body: ev.msg }))),
    withSpec(chain(S(), U('t1'), E('e', { body: ev.msg })), { ext: [{ id: 'P_x', name: 'Pelanggan' }], msgs: [['mf', 'e', 'P_x']] }),
  ],
  'message-start-has-incoming-message-flow': [
    withSpec(chain(S('s', { body: ev.msg }), U('t1'), E())),
    withSpec(chain(S('s', { body: ev.msg }), U('t1'), E()), { ext: [{ id: 'P_x', name: 'Pelanggan' }], msgs: [['mf', 'P_x', 's']] }),
  ],
  'message-throw-has-outgoing-message-flow': [
    withSpec(chain(S(), U('t1'), { t: 'intermediateThrowEvent', id: 'm1', body: ev.msg }, E())),
    withSpec(chain(S(), U('t1'), { t: 'intermediateThrowEvent', id: 'm1', body: ev.msg }, E()), { ext: [{ id: 'P_x', name: 'Pelanggan' }], msgs: [['mf', 'm1', 'P_x']] }),
  ],
  'no-bpmndi': [withSpec(chain(S(), U('t1', { noDi: true }), E())), ok()],
  'no-complex-gateway': [withSpec(gwPair('complexGateway', 'exclusiveGateway')), withSpec(xor('${ok}', undefined, 'fb'))],
  'no-cross-pool-sequence-flow': [
    (() => {
      const d = ok()
      const xml = build(d)
      return { ...d, raw: xml.replace('<bpmn:participant id="P_main" name="Proses" processRef="Proc" />', '<bpmn:participant id="P_main" name="Proses" processRef="Proc" /><bpmn:participant id="P_b" name="Lain" processRef="Proc2" />').replace('</bpmn:process>', '</bpmn:process><bpmn:process id="Proc2"><bpmn:startEvent id="s9" name="s9"><bpmn:outgoing>fx</bpmn:outgoing></bpmn:startEvent></bpmn:process>').replace('<bpmn:sequenceFlow id="f2"', '<bpmn:sequenceFlow id="fx" sourceRef="s9" targetRef="t1" /><bpmn:sequenceFlow id="f2"') } as Doc
    })(),
    ok(),
  ],
  'no-direct-catch-to-throw': [
    withSpec(chain(S(), U('t1'), { t: 'intermediateCatchEvent', id: 'mc', body: ev.msg }, E('e', { body: ev.msg })), { ext: [{ id: 'P_x', name: 'Luar' }], msgs: [['m1', 'P_x', 'mc'], ['m2', 'e', 'P_x']] }),
    withSpec(chain(S(), U('t1'), { t: 'intermediateCatchEvent', id: 'mc', body: ev.msg }, U('t2'), E('e', { body: ev.msg })), { ext: [{ id: 'P_x', name: 'Luar' }], msgs: [['m1', 'P_x', 'mc'], ['m2', 'e', 'P_x']] }),
  ],
  'no-disconnected': [withSpec({ nodes: [...ok().process.nodes, U('lone')], flows: ok().process.flows }), ok()],
  'no-duplicate-sequence-flows': [withSpec({ nodes: ok().process.nodes, flows: [...ok().process.flows, ['fdup', 's', 't1']] }), ok()],
  'no-gateway-join-fork': [
    withSpec({ nodes: [S(), U('t1'), G('exclusiveGateway', 'g1', { name: 'Lengkap?', attrs: 'default="fy"' }), U('tr'), U('ty'), E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'g1'], ['fn', 'g1', 'tr', '${!lengkap}'], ['fr', 'tr', 'g1'], ['fy', 'g1', 'ty'], ['f3', 'ty', 'e']] }),
    withSpec({ nodes: [S(), U('t1'), G('exclusiveGateway', 'gj', { name: '' }), G('exclusiveGateway', 'g1', { name: 'Lengkap?', attrs: 'default="fy"' }), U('tr'), U('ty'), E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'gj'], ['fj', 'gj', 'g1'], ['fn', 'g1', 'tr', '${!lengkap}'], ['fr', 'tr', 'gj'], ['fy', 'g1', 'ty'], ['f3', 'ty', 'e']] }),
  ],
  'no-generic-task': [withSpec(chain(S(), { t: 'task', id: 't1' }, E())), ok()],
  'no-implicit-end': [withSpec(chain(S(), U('t1'))), ok()],
  'no-implicit-split': [
    withSpec({ nodes: [S(), U('t1'), U('ta'), U('tb'), E(), E('e2')], flows: [['f1', 's', 't1'], ['fa', 't1', 'ta'], ['fb', 't1', 'tb'], ['f3', 'ta', 'e'], ['f4', 'tb', 'e2']] }),
    withSpec(gwPair('parallelGateway')),
  ],
  'no-implicit-start': [withSpec(chain(U('t1'), E())), ok()],
  'no-inclusive-gateway': [withSpec(gwPair('inclusiveGateway')), withSpec(gwPair('parallelGateway'))],
  'no-overlapping-elements': [withSpec(chain(S(), U('t1', { at: [200, 105] }), U('t2', { at: [230, 115] }), E())), ok()],
  'no-same-pool-message-flow': [
    withSpec({ nodes: [S(), U('t1', { t: 'sendTask' }), U('t2', { t: 'receiveTask' }), E()], flows: [['f1', 's', 't1'], ['f2', 't1', 't2'], ['f3', 't2', 'e']] }, { msgs: [['mf', 't1', 't2']] }),
    withSpec({ nodes: [S(), U('t1', { t: 'sendTask' }), U('t2', { t: 'receiveTask' }), E()], flows: [['f1', 's', 't1'], ['f2', 't1', 't2'], ['f3', 't2', 'e']] }, { ext: [{ id: 'P_x', name: 'Luar' }], msgs: [['mf', 't1', 'P_x'], ['mf2', 'P_x', 't2']] }),
  ],
  'parallel-gateway-balanced': [withSpec(gwSplitOnly('parallelGateway')), withSpec(gwPair('parallelGateway'))],
  'pool-has-lane': [{ process: ok().process, pool: true }, ok()],
  'superfluous-gateway': [withSpec(chain(S(), U('t1'), G('exclusiveGateway', 'g1', { name: 'X?' }), U('t2'), E())), ok()],
  'superfluous-termination': [withSpec(chain(S(), U('t1'), E('e', { body: ev.terminate }))), ok()],
  'single-blank-start-event': [
    withSpec({ nodes: [S(), S('s2'), G('exclusiveGateway', 'gj', { name: '' }), U('t1'), E()], flows: [['f1', 's', 'gj'], ['f2', 's2', 'gj'], ['f3', 'gj', 't1'], ['f4', 't1', 'e']] }),
    ok(),
  ],
  'single-event-definition': [withSpec(chain(S(), U('t1'), { t: 'intermediateCatchEvent', id: 'c1', body: ev.timer + ev.cond('${x}') }, E())), withSpec(chain(S(), U('t1'), { t: 'intermediateCatchEvent', id: 'c1', body: ev.timer }, E()))],
  'start-event-no-incoming': [
    withSpec({ nodes: [S(), U('t1'), G('exclusiveGateway', 'g1', { name: 'Lengkap?', attrs: 'default="fy"' }), E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'g1'], ['fn', 'g1', 's', '${!lengkap}'], ['fy', 'g1', 'e']] }),
    ok(),
  ],
  'start-event-reachable': [
    withSpec({ nodes: [S(), U('t1'), G('exclusiveGateway', 'g1', { name: 'Ok?', attrs: 'default="fy"' }), U('rev'), U('chk'), E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'g1'], ['fn', 'g1', 'rev', '${!ok}'], ['fr', 'rev', 'chk'], ['fc', 'chk', 'rev'], ['fy', 'g1', 'e']] }),
    withSpec({ nodes: [S(), G('exclusiveGateway', 'gj', { name: '' }), U('t1'), G('exclusiveGateway', 'g1', { name: 'Ok?', attrs: 'default="fy"' }), U('rev'), E()], flows: [['f1', 's', 'gj'], ['fj', 'gj', 't1'], ['f2', 't1', 'g1'], ['fn', 'g1', 'rev', '${!ok}'], ['fr', 'rev', 'gj'], ['fy', 'g1', 'e']] }),
  ],
  'start-event-required': [withSpec(chain(U('t1'), E())), ok()],
  'start-event-same-lane-successor': [
    withSpec({ nodes: [S('s', { lane: 'L1' }), U('t1', { lane: 'L2' }), U('t2', { lane: 'L1' }), E('e', { lane: 'L1' })], flows: [['f1', 's', 't1'], ['f2', 't1', 't2'], ['f3', 't2', 'e']] }, { lanes: [{ id: 'L1' }, { id: 'L2' }] }),
    withSpec({ nodes: [S('s', { lane: 'L1' }), U('t1', { lane: 'L1' }), U('t2', { lane: 'L2' }), E('e', { lane: 'L2' })], flows: [['f1', 's', 't1'], ['f2', 't1', 't2'], ['f3', 't2', 'e']] }, { lanes: [{ id: 'L1' }, { id: 'L2' }] }),
  ],
  'start-event-topmost-lane': [
    withSpec({ nodes: [S('s', { lane: 'L2' }), U('t1', { lane: 'L2' }), U('t2', { lane: 'L1' }), E('e', { lane: 'L1' })], flows: [['f1', 's', 't1'], ['f2', 't1', 't2'], ['f3', 't2', 'e']] }, { lanes: [{ id: 'L1' }, { id: 'L2' }] }),
    withSpec({ nodes: [S('s', { lane: 'L1' }), U('t1', { lane: 'L1' }), U('t2', { lane: 'L2' }), E('e', { lane: 'L2' })], flows: [['f1', 's', 't1'], ['f2', 't1', 't2'], ['f3', 't2', 'e']] }, { lanes: [{ id: 'L1' }, { id: 'L2' }] }),
  ],
  'sub-process-blank-start-event': [withSpec(chain(S(), sub(chain(S('s2', { body: ev.timer }), U('a1'), E('e2'))), E())), withSpec(chain(S(), sub(chain(S('s2'), U('a1'), E('e2'))), E()))],
  'subprocess-has-start-end': [withSpec(chain(S(), sub({ nodes: [U('a1'), U('a2')], flows: [['fi', 'a1', 'a2']] }), E())), withSpec(chain(S(), sub(chain(S('s2'), U('a1'), E('e2'))), E()))],
  'task-has-incoming': [withSpec({ nodes: [S(), U('t1'), U('t2'), E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'e'], ['f3', 't2', 'e']] }), ok()],
  'task-has-outgoing': [withSpec({ nodes: [S(), U('t1'), U('t2'), E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'e'], ['f3', 't1', 't2']] }), ok()],
  'xor-gateway-has-condition': [withSpec(xor('${true}', undefined)), withSpec(xor('${disetujui == true}', undefined, 'fb'))],
  'xor-gateway-single-branch': [
    withSpec({ nodes: [S(), U('t1'), G('exclusiveGateway', 'g1', { name: 'Setuju?' }), U('ta'), E()], flows: [['f1', 's', 't1'], ['f2', 't1', 'g1'], ['fa', 'g1', 'ta'], ['f3', 'ta', 'e']] }),
    withSpec(xor('${a}', '${b}')),
  ],
}
// conditional-flows: contoh salah = cabang inclusive tanpa kondisi.
cases['conditional-flows'][0] = withSpec({ ...gwPair('inclusiveGateway'), flows: gwPair('inclusiveGateway').flows.map((f) => (f[0] === 'fb' ? (f.slice(0, 3) as F) : f)) })

// ── Jalankan ──

let failed = false
const missing = LINT_RULES.filter((r) => !cases[r.id]).map((r) => r.id)
if (missing.length) {
  console.log('Aturan tanpa kasus uji:', missing)
  failed = true
}
for (const r of LINT_RULES) {
  const c = cases[r.id]
  if (!c) continue
  const [bad, good] = c.map((d) => (d as Doc & { raw?: string }).raw ?? build(d))
  const badHits = (await lintXml(bad, { includeInactive: true })).filter((i) => i.rule === r.id)
  const goodHits = (await lintXml(good, { includeInactive: true })).filter((i) => i.rule === r.id)
  const pass = badHits.length > 0 && goodHits.length === 0
  failed ||= !pass
  console.log(`${pass ? 'ok  ' : 'GAGAL'} ${r.id.padEnd(42)} salah→${badHits.length} benar→${goodHits.length}${r.active ? '' : ' (nonaktif di Studio)'}`)
  if (!pass && goodHits.length) console.log('      contoh benar ikut terdeteksi:', goodHits.map((i) => `${i.elementId}: ${i.message}`))
}

// Fixture semua notasi → compiler → XML → linter (aturan aktif saja).
const { fixture } = await import("./check-notation-fixture")
const { compileDraft } = await import('../server/compile')
const { toBpmnXml } = await import('../shared/bpmn')
const segs = Array.from({ length: 20 }, (_, i) => ({ id: `S${i + 1}`, text: `Kalimat contoh ${i + 1}` }))
for (const answers of [{}, { q1: 'a' }, { q1: 'b' }]) {
  const { graph } = compileDraft(fixture, answers)
  const xml = toBpmnXml({ id: 'uji', processName: fixture.name, segments: segs, questions: fixture.questions }, graph)
  const issues = await lintXml(xml)
  console.log(`\nfixture jawaban ${JSON.stringify(answers)}: ${issues.filter((i) => i.severity === 'error').length} error, ${issues.filter((i) => i.severity === 'warn').length} warning`)
  for (const i of issues) console.log(`  ${i.severity.padEnd(5)} ${i.rule} · ${i.elementId}: ${i.message}`)
  // Selama pertanyaan masih terbuka, gap memang membuat jalan buntu; setelah dijawab diagram wajib bebas error.
  if (Object.keys(answers).length && issues.some((i) => i.severity === 'error')) failed = true
}
if (failed) process.exit(1)

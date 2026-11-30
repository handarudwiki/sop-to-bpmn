import type { FormField, Graph, PNode, Scenario } from './types'
import { layoutGraph } from './layout'

/** Struktur Organisasi target di AlurKerja (id organisasi + node jabatan). */
export interface OrgBinding {
  organizationId: number
  roles: { id: number; name: string }[]
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Teks di dalam HTML dokumentasi (sebelum seluruh HTML di-escape lagi untuk atribut).
const h = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// alurkerja:form wajib memakai &#34; (bukan &quot;) agar bisa di-deploy.
const encForm = (v: unknown) =>
  JSON.stringify(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&#34;')

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
const slug = (s: string) => norm(s).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')

/** Lane → id node jabatan. Aturannya sama dengan "Match lanes by name" di Studio (abaikan huruf besar-kecil dan spasi). */
export function bindLanes(g: Graph, org?: OrgBinding): Map<string, number> {
  const out = new Map<string, number>()
  for (const lane of g.lanes) {
    const role = org?.roles.find((r) => norm(r.name) === norm(lane.role))
    if (role) out.set(lane.id, role.id)
  }
  return out
}

/** Kolom Waktu SOP → durasi ISO 8601 untuk alurkerja:slaDuration ("15 menit" → PT15M, "1 jam" → PT1H, "2 hari" → P2D). */
export function isoDuration(text?: string): string | undefined {
  const m = text?.toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(menit|jam|hari)/)
  if (!m) return undefined
  const n = Number(m[1].replace(',', '.'))
  // ponytail: hari pecahan butuh jumlah jam kerja per hari; tambahkan bila SOP nyata memakainya.
  if (m[2] === 'hari') return Number.isInteger(n) && n > 0 ? `P${n}D` : undefined
  const minutes = Math.round(m[2] === 'jam' ? n * 60 : n)
  if (minutes <= 0) return undefined
  return minutes % 60 === 0 ? `PT${minutes / 60}H` : `PT${minutes}M`
}

export const slaOf = (n: PNode, s: Scenario) => n.sla ?? s.segments.find((x) => x.id === n.refs[0])?.waktu

/** Cek Siap Deploy mewajibkan form di setiap user task, dan form publik butuh form di start event. */
export function formFields(n: PNode): FormField[] {
  if (n.form?.length) return n.form
  if (n.kind === 'task') return [{ name: `catatan_${n.id}`, label: 'Catatan', type: 'INPUT_TEXTAREA', required: false, refs: n.refs }]
  if (n.kind === 'start')
    return [{ name: 'keterangan_pengajuan', label: 'Keterangan pengajuan', type: 'INPUT_TEXTAREA', required: true, refs: n.refs }]
  return []
}

function fieldJson(f: FormField) {
  const base = {
    label: { en: f.label, id: f.label },
    name: f.name,
    tooltip: { enable: false, message: '' },
    disabled: false,
    constraints: { required: f.required },
  }
  if (f.type === 'INPUT_FILE_UPLOAD') {
    return { ...base, ui_type: 'INPUT_FILE_UPLOAD', multiple_file: false, max_file_size: '10', extensions: 'pdf' }
  }
  if (f.type === 'INPUT_SELECT') {
    return {
      ...base,
      form_field_type: 'INPUT_SELECT',
      ui_type: 'INPUT',
      placeholder: 'Select...',
      defaultValue: null,
      select_searchable: false,
      multiple: false,
      select_options: {
        url: '',
        method: '',
        option_key: 'key',
        option_label: 'label',
        options: (f.options ?? []).map((o) => ({ key: o, label: o[0].toUpperCase() + o.slice(1) })),
      },
    }
  }
  return { ...base, form_field_type: f.type, ui_type: 'INPUT', placeholder: '', defaultValue: null }
}

function formAttr(n: PNode) {
  const fields = formFields(n)
  if (!fields.length) return ''
  const form = [
    {
      ui_type: 'MAIN_DIV',
      className: '!p-2',
      element_actions: { delete: false },
      children: [
        {
          title: n.label,
          description: '',
          ui_type: 'FORM_MAIN',
          className: 'w-full',
          element_actions: { delete: false },
          children: [
            { ui_type: 'DIV', className: 'flex flex-col', element_actions: { delete: false }, children: fields.map(fieldJson) },
          ],
        },
      ],
    },
  ]
  return ` alurkerja:form="${encForm(form)}"`
}

function docOf(n: PNode, s: Scenario) {
  if (n.by) return `Sumber: jawaban analis (${n.by.toUpperCase().replace('Q', 'P')})`
  const quotes = n.refs.map((r) => {
    const seg = s.segments.find((x) => x.id === r)
    return `${r} "${seg?.text ?? ''}"`
  })
  return `Sumber: ${quotes.join(' · ')}${n.sla ? ` · Waktu baku: ${n.sla}` : ''}`
}

// Studio (tab Docs → Import) dan dokumen SOP PDF/Word hanya membaca dokumentasi:dokumentasi, bukan <bpmn:documentation>.
function nodeHtml(n: PNode, s: Scenario) {
  if (n.by) return `<p>Sumber: jawaban analis atas pertanyaan konfirmasi ${h(n.by.toUpperCase().replace('Q', 'P'))}.</p>`
  const parts = n.refs.map((r) => {
    const seg = s.segments.find((x) => x.id === r)
    if (!seg) return ''
    const meta = [
      seg.kelengkapan && `Kelengkapan: ${seg.kelengkapan}`,
      seg.waktu && `Waktu baku: ${seg.waktu}`,
      seg.output && `Output: ${seg.output}`,
    ].filter((x): x is string => !!x)
    const actor = seg.actor ? ` (pelaksana di SOP: ${h(seg.actor)})` : ''
    const list = meta.length ? `<ul>${meta.map((x) => `<li>${h(x)}</li>`).join('')}</ul>` : ''
    return `<p><strong>Sumber ${h(r)}</strong>${actor}: “${h(seg.text)}”</p>${list}`
  })
  return parts.join('') || '<p>Tidak ada kalimat sumber langsung.</p>'
}

const dok = (html: string) => ` dokumentasi:dokumentasi="${esc(html)}"`

/**
 * IR → BPMN 2.0 dialek AlurKerja. Kontraknya diuji end-to-end 30 Nov (knowledge/notes/12-eksplorasi-e2e-alurkerja.md):
 * lolos linter Studio, deploy TEST/LIVE, dan instance berjalan. Tanpa `org`, tugas tidak diberi penerima dan preflight menandai Draf.
 */
export function toBpmnXml(s: Scenario, g: Graph, org?: OrgBinding): string {
  const lay = layoutGraph(g)
  const pid = `Process_${s.id.replace(/[^a-z0-9]/gi, '_')}`
  const flowNodes = g.nodes.filter((n) => n.kind !== 'placeholder')
  const placeholders = g.nodes.filter((n) => n.kind === 'placeholder')
  const realIds = new Set(flowNodes.map((n) => n.id))
  const flows = g.edges.filter((e) => realIds.has(e.from) && realIds.has(e.to))
  const pending = g.edges.filter((e) => realIds.has(e.from) && !realIds.has(e.to))
  const io = (id: string) =>
    flows.filter((f) => f.to === id).map((f) => `      <bpmn:incoming>${f.id}</bpmn:incoming>`).concat(
      flows.filter((f) => f.from === id).map((f) => `      <bpmn:outgoing>${f.id}</bpmn:outgoing>`),
    )
  const roleOf = bindLanes(g, org)
  const starts = new Set(flowNodes.filter((n) => n.kind === 'start').map((n) => n.id))
  const startNode = flowNodes.find((n) => n.kind === 'start')
  const starter = startNode ? roleOf.get(startNode.lane) : undefined
  // Start event dibuat none start agar bisa diberi form (termasuk form publik); pesan ke start diarahkan ke pool utama.
  const msgTo = (id: string) => (starts.has(id) ? 'Participant_main' : id)
  const msgs = g.msgs.filter(
    (m) => (realIds.has(m.from) || m.from.startsWith('p_')) && (realIds.has(m.to) || m.to.startsWith('p_')),
  )

  const out: string[] = []
  out.push('<?xml version="1.0" encoding="UTF-8"?>')
  out.push(
    `<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:camunda="http://camunda.org/schema/1.0/bpmn" xmlns:alurkerja="http://alurkerja.id/schema/bpmn" xmlns:userAssignment="https://alurkerja.com/userAssignment" xmlns:candidateStarter="http://alurkerja/schema/candidateStarter" xmlns:orgselect="https://orgselect.com" xmlns:dokumentasi="https://alurkerja.com" id="Definitions_${s.id}" targetNamespace="http://bpmn.io/schema/bpmn" exporter="FlowForge" exporterVersion="0.2">`,
  )
  // Engine menolak message catch tanpa messageRef (ENGINE-09005), walau linter Studio meloloskannya.
  for (const n of flowNodes.filter((x) => x.kind === 'catch'))
    out.push(`  <bpmn:message id="Message_${n.id}" name="${slug(n.label) || n.id}" />`)

  const procHtml =
    (s.identity ?? []).map((i) => `<p><strong>${h(i.label)}:</strong> ${h(i.value)}</p>`).join('') +
    `<p>Disusun dengan FlowForge dari dokumen ${h(s.fileName)}. Setiap langkah menunjuk kalimat sumbernya.</p>`
  out.push('  <bpmn:collaboration id="Collaboration_1">')
  out.push(
    `    <bpmn:participant id="Participant_main" name="${esc(s.processName)}" processRef="${pid}"${dok(procHtml)} />`,
  )
  for (const p of g.pools)
    out.push(
      `    <bpmn:participant id="${p.id}" name="${esc(p.name)}"${dok(`<p>Pihak luar: ${h(p.name)}. Interaksinya dimodelkan sebagai alur pesan.</p>`)} />`,
    )
  for (const m of msgs)
    out.push(`    <bpmn:messageFlow id="${m.id}" name="${esc(m.label)}" sourceRef="${m.from}" targetRef="${msgTo(m.to)}" />`)
  out.push('  </bpmn:collaboration>')

  const starterAttrs =
    (org ? ` candidateStarter:organizationId="${org.organizationId}"` : '') +
    (starter !== undefined ? ` camunda:candidateStarterGroups="${starter}"` : '')
  out.push(`  <bpmn:process id="${pid}" name="${esc(s.processName)}" isExecutable="true"${starterAttrs}>`)
  out.push('    <bpmn:laneSet id="LaneSet_1">')
  for (const lane of g.lanes) {
    // Nama lane = nama jabatan agar Match lanes by name / Check SOP lanes di Studio bisa memetakannya.
    const role = roleOf.get(lane.id)
    const roleAttr = role !== undefined ? ` orgselect:organizationRoleId="${role}"` : ''
    const html = `<p>Jabatan: <strong>${h(lane.role)}</strong>. Nama aktor di SOP: ${h(lane.name)}.</p>`
    out.push(`      <bpmn:lane id="${lane.id}" name="${esc(lane.role)}"${roleAttr}${dok(html)}>`)
    out.push(`        <bpmn:documentation>Aktor di SOP: ${esc(lane.name)}</bpmn:documentation>`)
    for (const n of flowNodes.filter((x) => x.lane === lane.id)) out.push(`        <bpmn:flowNodeRef>${n.id}</bpmn:flowNodeRef>`)
    out.push('      </bpmn:lane>')
  }
  out.push('    </bpmn:laneSet>')

  for (const n of flowNodes) {
    const doc = `      <bpmn:documentation>${esc(docOf(n, s))}</bpmn:documentation>`
    const name = esc(n.label)
    const d = dok(nodeHtml(n, s))
    if (n.kind === 'start') {
      out.push(`    <bpmn:startEvent id="${n.id}" name="${name}"${formAttr(n)}${d}>`, doc, ...io(n.id), '    </bpmn:startEvent>')
    } else if (n.kind === 'end') {
      out.push(`    <bpmn:endEvent id="${n.id}" name="${name}"${d}>`, doc, ...io(n.id), '    </bpmn:endEvent>')
    } else if (n.kind === 'catch') {
      out.push(
        `    <bpmn:intermediateCatchEvent id="${n.id}" name="${name}"${d}>`,
        doc,
        ...io(n.id),
        `      <bpmn:messageEventDefinition messageRef="Message_${n.id}" />`,
        '    </bpmn:intermediateCatchEvent>',
      )
    } else if (n.kind === 'xor') {
      out.push(`    <bpmn:exclusiveGateway id="${n.id}" name="${name}"${d}>`, doc, ...io(n.id), '    </bpmn:exclusiveGateway>')
    } else {
      // Role lane tidak otomatis jadi penerima tugas di AlurKerja; tugas harus menyebut id node jabatan.
      const role = roleOf.get(n.lane)
      const assign = role !== undefined ? ` camunda:candidateGroups="${role}" userAssignment:candidateGroupsType="select_from_groups"` : ''
      const sla = isoDuration(slaOf(n, s))
      out.push(
        `    <bpmn:userTask id="${n.id}" name="${name}"${assign}${formAttr(n)}${sla ? ` alurkerja:slaDuration="${sla}"` : ''}${d}>`,
        doc,
        '      <bpmn:extensionElements>',
        ...['create', 'assignment', 'update', 'complete'].map(
          (ev) => `        <camunda:taskListener delegateExpression="\${globalTaskListener}" event="${ev}" />`,
        ),
        '      </bpmn:extensionElements>',
        ...io(n.id),
        '    </bpmn:userTask>',
      )
    }
  }

  for (const f of flows) {
    const name = f.label ? ` name="${esc(f.label)}"` : ''
    if (f.cond) {
      const expr = `\${${f.cond.field} ${f.cond.op} '${f.cond.value}'}`
      out.push(
        `    <bpmn:sequenceFlow id="${f.id}"${name} sourceRef="${f.from}" targetRef="${f.to}">`,
        `      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${esc(expr)}</bpmn:conditionExpression>`,
        '    </bpmn:sequenceFlow>',
      )
    } else {
      out.push(`    <bpmn:sequenceFlow id="${f.id}"${name} sourceRef="${f.from}" targetRef="${f.to}" />`)
    }
  }

  // Pertanyaan terbuka jadi textAnnotation agar file tetap valid saat diimpor (status tetap Draf, lihat preflight).
  for (const ph of placeholders) {
    const q = s.questions.find((x) => x.id === ph.question)
    out.push(
      `    <bpmn:textAnnotation id="Ann_${ph.id}">`,
      `      <bpmn:text>${esc(`PERTANYAAN TERBUKA: ${q?.text ?? ph.label}`)}</bpmn:text>`,
      '    </bpmn:textAnnotation>',
    )
  }
  for (const e of pending) out.push(`    <bpmn:association id="Assoc_${e.id}" sourceRef="${e.from}" targetRef="Ann_${e.to}" />`)
  out.push('  </bpmn:process>')

  out.push('  <bpmndi:BPMNDiagram id="BPMNDiagram_1">')
  out.push('    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Collaboration_1">')
  const r = Math.round
  const bounds = (x: number, y: number, w: number, hh: number) =>
    `<dc:Bounds x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(hh)}" />`
  out.push(
    `      <bpmndi:BPMNShape id="Participant_main_di" bpmnElement="Participant_main" isHorizontal="true">${bounds(lay.main.x, lay.main.y, lay.main.w, lay.main.h)}</bpmndi:BPMNShape>`,
  )
  for (const lb of lay.lanes) {
    out.push(
      `      <bpmndi:BPMNShape id="${lb.lane.id}_di" bpmnElement="${lb.lane.id}" isHorizontal="true">${bounds(lay.main.x + 30, lb.y, lay.main.w - 30, lb.h)}</bpmndi:BPMNShape>`,
    )
  }
  for (const pb of lay.pools) {
    out.push(
      `      <bpmndi:BPMNShape id="${pb.pool.id}_di" bpmnElement="${pb.pool.id}" isHorizontal="true">${bounds(pb.x, pb.y, pb.w, pb.h)}</bpmndi:BPMNShape>`,
    )
  }
  for (const nb of lay.nodes.values()) {
    const n = nb.node
    if (n.kind === 'placeholder') {
      out.push(
        `      <bpmndi:BPMNShape id="Ann_${n.id}_di" bpmnElement="Ann_${n.id}">${bounds(nb.cx - nb.hw, nb.cy - nb.hh, nb.hw * 2, nb.hh * 2)}</bpmndi:BPMNShape>`,
      )
      continue
    }
    const marker = n.kind === 'xor' ? ' isMarkerVisible="true"' : ''
    out.push(
      `      <bpmndi:BPMNShape id="${n.id}_di" bpmnElement="${n.id}"${marker}>${bounds(nb.cx - nb.hw, nb.cy - nb.hh, nb.hw * 2, nb.hh * 2)}</bpmndi:BPMNShape>`,
    )
  }
  const wp = (pts: [number, number][]) => pts.map(([x, y]) => `<di:waypoint x="${r(x)}" y="${r(y)}" />`).join('')
  for (const eg of lay.edges) {
    const id = realIds.has(eg.edge.to) ? eg.edge.id : `Assoc_${eg.edge.id}`
    out.push(`      <bpmndi:BPMNEdge id="${id}_di" bpmnElement="${id}">${wp(eg.pts)}</bpmndi:BPMNEdge>`)
  }
  const mainEdge = { top: lay.main.y, bottom: lay.main.y + lay.main.h }
  for (const mg of lay.msgs) {
    const m = msgs.find((x) => x.id === mg.id)
    if (!m) continue
    let pts = mg.pts
    if (starts.has(m.to)) {
      // Pesan ke start event dipindah ke batas pool utama.
      const pos = g.pools.find((p) => p.id === m.from)?.position ?? 'bottom'
      pts = [mg.pts[0], [mg.pts[0][0], pos === 'top' ? mainEdge.top : mainEdge.bottom]]
    }
    out.push(`      <bpmndi:BPMNEdge id="${mg.id}_di" bpmnElement="${mg.id}">${wp(pts)}</bpmndi:BPMNEdge>`)
  }
  out.push('    </bpmndi:BPMNPlane>')
  out.push('  </bpmndi:BPMNDiagram>')
  out.push('</bpmn:definitions>')
  return out.join('\n')
}

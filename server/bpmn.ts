// Graph → BPMN 2.0 XML (+ DI) dengan ekstensi AlurKerja/Camunda 7. LLM tidak pernah menulis XML.
import { layoutGraph, type Layout } from '../shared/layout'
import { isGateway, type EventTrigger, type FormField, type Graph, type PEdge, type PNode, type Segment } from '../shared/types'
import { varName } from './compile'

export interface XmlContext {
  id: string
  processName: string
  segments: Segment[]
  questions: { id: string; text: string }[]
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// Isi elemen teks (ekspresi kondisi): cukup & dan <, supaya tertulis seperti di Studio: ${proposal=="revisi"}.
const escText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

// alurkerja:form wajib memakai &#34; (bukan &quot;) agar bisa di-deploy.
const encForm = (v: unknown) => JSON.stringify(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&#34;')

// Bentuk field mengikuti form yang dibuat AlurKerja Studio (skill alurkerja-form, hibah-ekraf-template.bpmn, contract.bpmn).
const optionsOf = (f: FormField) => ({
  url: '',
  method: '',
  option_key: 'key',
  option_label: 'label',
  options: (f.options ?? []).map((o) => ({ key: o, label: o ? o[0].toUpperCase() + o.slice(1) : o })),
})
const NO_DATE_LIMIT = { minDate: { fromField: false, isToday: false, value: '' }, maxDate: { fromField: false, isToday: false, value: null } }

function fieldJson(f: FormField) {
  const label = { en: f.label, id: f.label }
  const tooltip = { enable: false, message: '' }
  const disabled = !!f.readonly
  const constraints = f.required ? { required: true } : {}
  // Field read-only dari langkah sebelumnya: pola Studio menambahkan logic `nama==""`.
  const logic = f.readonly ? { logic: { expression: `${f.name}==""` } } : {}
  if (f.type === 'INPUT_FILE_UPLOAD')
    return { ui_type: 'INPUT_FILE_UPLOAD', label, name: f.name, tooltip, disabled, multiple_file: false, max_file_size: '50', extensions: 'jpg,png,pdf,docx,xlsx', constraints, ...logic }
  const input = { label, name: f.name, form_field_type: f.type, ui_type: 'INPUT' }
  switch (f.type) {
    case 'INPUT_SELECT':
      return { ...input, placeholder: 'Select...', tooltip, defaultValue: null, select_searchable: false, multiple: false, disabled, select_options: optionsOf(f), constraints, ...logic }
    case 'INPUT_RADIO':
      return { ...input, orientation: 'horizontal', defaultValue: null, tooltip, disabled, select_options: optionsOf(f), constraints, ...logic }
    case 'INPUT_DATE':
      return { ...input, placeholder: '', format: 'dd/MM/yyyy', dateValidation: NO_DATE_LIMIT, defaultValue: null, tooltip, disabled, constraints, ...logic }
    case 'INPUT_NUMBER':
      return {
        ...input,
        placeholder: '',
        defaultValue: null,
        tooltip,
        disabled,
        separator: f.currency ? { currency: 'Rp', separator: { type: 'separator_thousand', thousand: ',', decimal: '' } } : { currency: '', separator: { type: '', thousand: '', decimal: '' } },
        constraints,
        ...logic,
      }
    case 'INPUT_CHECKBOX':
      return { ...input, defaultValue: null, tooltip, disabled, constraints, ...logic }
    default: // INPUT_TEXT, INPUT_TEXTAREA, INPUT_EMAIL
      return { ...input, placeholder: '', defaultValue: null, tooltip, disabled, constraints, ...logic }
  }
}

function formAttr(n: PNode) {
  if (!n.form?.length) return ''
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
          children: [{ ui_type: 'DIV', className: 'flex flex-col', element_actions: { delete: false }, children: n.form.map(fieldJson) }],
        },
      ],
    },
  ]
  return ` alurkerja:form="${encForm(form)}"`
}

// Gaya ekspresi AlurKerja: ${proposal=="revisi"}, ${nominal>50000000}, ${setuju==true}.
const condExpr = (c: NonNullable<PNode['condition']>) =>
  `\${${c.field}${c.op}${typeof c.value === 'string' ? JSON.stringify(c.value) : String(c.value)}}`

const pad = (n: number) => ' '.repeat(n)

/** Definisi root (message, signal, error, escalation, category) dikumpulkan selama emit. */
class Roots {
  items = new Map<string, string>()
  ref(kind: 'Message' | 'Signal' | 'Error' | 'Escalation', name: string, code?: string) {
    const id = `${kind}_${varName(name)}`
    if (!this.items.has(id)) {
      const tag = kind.toLowerCase()
      const codeAttr = kind === 'Error' ? ` errorCode="${esc(code || varName(name))}"` : kind === 'Escalation' ? ` escalationCode="${esc(code || varName(name))}"` : ''
      this.items.set(id, `  <bpmn:${tag} id="${id}" name="${esc(name)}"${codeAttr} />`)
    }
    return id
  }
}

export function toBpmnXml(ctx: XmlContext, g: Graph): string {
  const roots = new Roots()
  const pid = `Process_${ctx.id.replace(/[^a-z0-9]/gi, '_')}`
  const docOf = (n: { refs?: string[]; by?: string; sla?: string; dataState?: string }) => {
    if (n.by) return `Sumber: jawaban analis (${n.by.toUpperCase().replace(/^Q/, 'P')})`
    const quotes = (n.refs ?? []).map((r) => `${r} "${ctx.segments.find((x) => x.id === r)?.text ?? ''}"`)
    const parts = [quotes.length ? `Sumber: ${quotes.join(' · ')}` : '', n.sla ? `Waktu baku: ${n.sla}` : ''].filter(Boolean)
    return parts.join(' · ')
  }
  const doc = (n: Parameters<typeof docOf>[0], ind: number) => {
    const d = docOf(n)
    return d ? [`${pad(ind)}<bpmn:documentation>${esc(d)}</bpmn:documentation>`] : []
  }

  const eventDefs = (n: PNode, ind: number, throwing: boolean): string[] => {
    const trig = n.trigger ?? 'none'
    const list: EventTrigger[] = trig === 'multiple' || trig === 'parallelMultiple' ? (n.triggers?.length ? n.triggers : []) : [trig]
    const out: string[] = []
    const p = pad(ind)
    for (const t of list) {
      if (t === 'none' || t === 'multiple' || t === 'parallelMultiple') continue
      if (t === 'message') {
        const ref = roots.ref('Message', n.label || n.id)
        const impl = throwing ? ` camunda:type="external" camunda:topic="${varName(n.label || n.id)}"` : ''
        out.push(`${p}<bpmn:messageEventDefinition id="${n.id}_med" messageRef="${ref}"${impl} />`)
      } else if (t === 'timer') {
        const tm = n.timer
        const tag = tm?.type === 'date' ? 'timeDate' : tm?.type === 'cycle' ? 'timeCycle' : 'timeDuration'
        const val = tm?.value || `\${${varName(n.id)}_waktu}`
        out.push(`${p}<bpmn:timerEventDefinition id="${n.id}_ted">`, `${p}  <bpmn:${tag} xsi:type="bpmn:tFormalExpression">${esc(val)}</bpmn:${tag}>`, `${p}</bpmn:timerEventDefinition>`)
      } else if (t === 'error') {
        const ref = n.code || !(n.kind === 'boundary' || n.kind === 'start') ? ` errorRef="${roots.ref('Error', n.label || n.id, n.code)}"` : ''
        out.push(`${p}<bpmn:errorEventDefinition id="${n.id}_eed"${ref} />`)
      } else if (t === 'escalation') {
        const ref = n.code || !(n.kind === 'boundary' || n.kind === 'start') ? ` escalationRef="${roots.ref('Escalation', n.label || n.id, n.code)}"` : ''
        out.push(`${p}<bpmn:escalationEventDefinition id="${n.id}_esd"${ref} />`)
      } else if (t === 'signal') {
        out.push(`${p}<bpmn:signalEventDefinition id="${n.id}_sed" signalRef="${roots.ref('Signal', n.label || n.id)}" />`)
      } else if (t === 'conditional') {
        const expr = n.condition ? condExpr(n.condition) : `\${${varName(n.id)}_kondisi}`
        out.push(
          `${p}<bpmn:conditionalEventDefinition id="${n.id}_ced">`,
          `${p}  <bpmn:condition xsi:type="bpmn:tFormalExpression">${escText(expr)}</bpmn:condition>`,
          `${p}</bpmn:conditionalEventDefinition>`,
        )
      } else if (t === 'compensation') out.push(`${p}<bpmn:compensateEventDefinition id="${n.id}_cpd" />`)
      else if (t === 'cancel') out.push(`${p}<bpmn:cancelEventDefinition id="${n.id}_cnd" />`)
      else if (t === 'terminate') out.push(`${p}<bpmn:terminateEventDefinition id="${n.id}_trd" />`)
      else if (t === 'link') out.push(`${p}<bpmn:linkEventDefinition id="${n.id}_led" name="${esc(n.linkName || n.label)}" />`)
    }
    return out
  }

  /** Emit isi satu scope (proses atau sub-process). */
  const emitScope = (sg: Graph, ind: number, isProcess: boolean): string[] => {
    const out: string[] = []
    const p = pad(ind)
    const real = sg.nodes.filter((n) => n.kind !== 'placeholder')
    const realIds = new Set(real.map((n) => n.id))
    const flows = sg.edges.filter((e) => realIds.has(e.from) && realIds.has(e.to))
    const pending = sg.edges.filter((e) => realIds.has(e.from) && !realIds.has(e.to))
    const assocs = sg.assocs ?? []
    const io = (id: string) =>
      flows
        .filter((f) => f.to === id)
        .map((f) => `${p}  <bpmn:incoming>${f.id}</bpmn:incoming>`)
        .concat(flows.filter((f) => f.from === id).map((f) => `${p}  <bpmn:outgoing>${f.id}</bpmn:outgoing>`))
    const dataIo = isProcess ? real.filter((n) => n.kind === 'dataObject' && n.dataIo) : []
    const dataIoIds = new Set(dataIo.map((n) => n.id))

    const dataAssoc = (n: PNode): string[] => {
      const ins = assocs.filter((a) => a.kind === 'dataInput' && a.to === n.id)
      const outs = assocs.filter((a) => a.kind === 'dataOutput' && a.from === n.id)
      const r: string[] = []
      if (ins.length) r.push(`${p}  <bpmn:property id="Property_${n.id}" name="__targetRef_placeholder" />`)
      for (const a of ins)
        r.push(
          `${p}  <bpmn:dataInputAssociation id="${a.id}">`,
          `${p}    <bpmn:sourceRef>${a.from}</bpmn:sourceRef>`,
          `${p}    <bpmn:targetRef>Property_${n.id}</bpmn:targetRef>`,
          `${p}  </bpmn:dataInputAssociation>`,
        )
      for (const a of outs) r.push(`${p}  <bpmn:dataOutputAssociation id="${a.id}">`, `${p}    <bpmn:targetRef>${a.to}</bpmn:targetRef>`, `${p}  </bpmn:dataOutputAssociation>`)
      return r
    }
    const loop = (n: PNode): string[] => {
      if (n.marker === 'loop') return [`${p}  <bpmn:standardLoopCharacteristics />`]
      if (n.marker === 'miParallel' || n.marker === 'miSequential') {
        const coll = n.collection ? varName(n.collection) : `${varName(n.label || n.id)}_list`
        return [
          `${p}  <bpmn:multiInstanceLoopCharacteristics${n.marker === 'miSequential' ? ' isSequential="true"' : ''} camunda:collection="\${${coll}}" camunda:elementVariable="item" />`,
        ]
      }
      return []
    }

    if (dataIo.length) {
      out.push(`${p}<bpmn:ioSpecification id="${pid}_io">`)
      for (const d of dataIo) {
        const tag = d.dataIo === 'input' ? 'dataInput' : 'dataOutput'
        out.push(`${p}  <bpmn:${tag} id="${d.id}" name="${esc(d.label)}"${d.isCollection ? ' isCollection="true"' : ''} />`)
      }
      out.push(`${p}  <bpmn:inputSet id="${pid}_is">`, ...dataIo.filter((d) => d.dataIo === 'input').map((d) => `${p}    <bpmn:dataInputRefs>${d.id}</bpmn:dataInputRefs>`), `${p}  </bpmn:inputSet>`)
      out.push(`${p}  <bpmn:outputSet id="${pid}_os">`, ...dataIo.filter((d) => d.dataIo === 'output').map((d) => `${p}    <bpmn:dataOutputRefs>${d.id}</bpmn:dataOutputRefs>`), `${p}  </bpmn:outputSet>`)
      out.push(`${p}</bpmn:ioSpecification>`)
    }

    if (isProcess) {
      out.push(`${p}<bpmn:laneSet id="LaneSet_1">`)
      const flowNodeIds = (laneIds: Set<string>) =>
        real.filter((n) => laneIds.has(n.lane) && !['dataObject', 'dataStore', 'annotation'].includes(n.kind)).map((n) => n.id)
      const descendants = (id: string): Set<string> => {
        const s = new Set([id])
        for (const l of sg.lanes) if (l.parent === id) for (const x of descendants(l.id)) s.add(x)
        return s
      }
      const emitLane = (laneId: string, ind2: number) => {
        const lane = sg.lanes.find((l) => l.id === laneId)!
        const q = pad(ind2)
        // Nama lane = nama jabatan agar Check SOP Lanes di Studio bisa memetakannya.
        out.push(`${q}<bpmn:lane id="${lane.id}" name="${esc(lane.role)}">`)
        out.push(`${q}  <bpmn:documentation>Aktor di SOP: ${esc(lane.name)}</bpmn:documentation>`)
        for (const id of flowNodeIds(descendants(lane.id))) out.push(`${q}  <bpmn:flowNodeRef>${id}</bpmn:flowNodeRef>`)
        const kids = sg.lanes.filter((l) => l.parent === lane.id)
        if (kids.length) {
          out.push(`${q}  <bpmn:childLaneSet id="LaneSet_${lane.id}">`)
          for (const k of kids) emitLane(k.id, ind2 + 4)
          out.push(`${q}  </bpmn:childLaneSet>`)
        }
        out.push(`${q}</bpmn:lane>`)
      }
      for (const l of sg.lanes.filter((l) => !l.parent || !sg.lanes.some((x) => x.id === l.parent))) emitLane(l.id, ind + 2)
      out.push(`${p}</bpmn:laneSet>`)
    }

    for (const n of real) {
      const name = esc(n.label)
      const d = doc(n, ind + 2)
      if (n.kind === 'start') {
        const interrupting = n.interrupting === false ? ' isInterrupting="false"' : ''
        const parallel = n.trigger === 'parallelMultiple' ? ' parallelMultiple="true"' : ''
        out.push(`${p}<bpmn:startEvent id="${n.id}" name="${name}"${interrupting}${parallel}${formAttr(n)}>`, ...d, ...io(n.id), ...eventDefs(n, ind + 2, false), `${p}</bpmn:startEvent>`)
      } else if (n.kind === 'end') {
        out.push(`${p}<bpmn:endEvent id="${n.id}" name="${name}">`, ...d, ...io(n.id), ...eventDefs(n, ind + 2, true), `${p}</bpmn:endEvent>`)
      } else if (n.kind === 'catch') {
        const parallel = n.trigger === 'parallelMultiple' ? ' parallelMultiple="true"' : ''
        out.push(`${p}<bpmn:intermediateCatchEvent id="${n.id}" name="${name}"${parallel}>`, ...d, ...io(n.id), ...eventDefs(n, ind + 2, false), `${p}</bpmn:intermediateCatchEvent>`)
      } else if (n.kind === 'throw') {
        out.push(`${p}<bpmn:intermediateThrowEvent id="${n.id}" name="${name}">`, ...d, ...io(n.id), ...eventDefs(n, ind + 2, true), `${p}</bpmn:intermediateThrowEvent>`)
      } else if (n.kind === 'boundary') {
        const cancel = n.interrupting === false ? ' cancelActivity="false"' : ''
        const parallel = n.trigger === 'parallelMultiple' ? ' parallelMultiple="true"' : ''
        out.push(`${p}<bpmn:boundaryEvent id="${n.id}" name="${name}" attachedToRef="${n.attachedTo}"${cancel}${parallel}>`, ...d, ...io(n.id), ...eventDefs(n, ind + 2, false), `${p}</bpmn:boundaryEvent>`)
      } else if (isGateway(n.kind)) {
        const tag = { xor: 'exclusiveGateway', or: 'inclusiveGateway', and: 'parallelGateway', eventBased: 'eventBasedGateway', complex: 'complexGateway' }[n.kind]
        const def = flows.find((f) => f.from === n.id && f.isDefault && n.kind !== 'and' && n.kind !== 'eventBased')
        out.push(`${p}<bpmn:${tag} id="${n.id}" name="${name}"${def ? ` default="${def.id}"` : ''}>`, ...d, ...io(n.id), `${p}</bpmn:${tag}>`)
      } else if (n.kind === 'task') {
        const comp = n.compensation ? ' isForCompensation="true"' : ''
        const body = [...d]
        const tail = [...io(n.id), ...dataAssoc(n), ...loop(n)]
        const t = n.taskType ?? 'user'
        if (t === 'user') {
          out.push(
            `${p}<bpmn:userTask id="${n.id}" name="${name}"${comp} camunda:assignee="\${initiator}" userAssignment:assigneeType="create_using_expression"${formAttr(n)}>`,
            ...body,
            `${p}  <bpmn:extensionElements>`,
            ...['create', 'assignment', 'update', 'complete'].map((ev) => `${p}    <camunda:taskListener delegateExpression="\${globalTaskListener}" event="${ev}" />`),
            `${p}  </bpmn:extensionElements>`,
            ...tail,
            `${p}</bpmn:userTask>`,
          )
        } else if (t === 'manual') {
          out.push(`${p}<bpmn:manualTask id="${n.id}" name="${name}"${comp}>`, ...body, ...tail, `${p}</bpmn:manualTask>`)
        } else if (t === 'service' || t === 'send') {
          const tag = t === 'service' ? 'serviceTask' : 'sendTask'
          out.push(`${p}<bpmn:${tag} id="${n.id}" name="${name}"${comp} camunda:type="external" camunda:topic="${varName(n.label || n.id)}">`, ...body, ...tail, `${p}</bpmn:${tag}>`)
        } else if (t === 'script') {
          out.push(
            `${p}<bpmn:scriptTask id="${n.id}" name="${name}"${comp} scriptFormat="groovy">`,
            ...body,
            ...tail,
            `${p}  <bpmn:script>${esc(`// TODO: implementasi skrip "${n.label}"`)}</bpmn:script>`,
            `${p}</bpmn:scriptTask>`,
          )
        } else if (t === 'businessRule') {
          out.push(`${p}<bpmn:businessRuleTask id="${n.id}" name="${name}"${comp} camunda:decisionRef="${varName(n.label || n.id)}">`, ...body, ...tail, `${p}</bpmn:businessRuleTask>`)
        } else if (t === 'receive') {
          out.push(`${p}<bpmn:receiveTask id="${n.id}" name="${name}"${comp} messageRef="${roots.ref('Message', n.label || n.id)}">`, ...body, ...tail, `${p}</bpmn:receiveTask>`)
        }
      } else if (n.kind === 'callActivity') {
        out.push(`${p}<bpmn:callActivity id="${n.id}" name="${name}" calledElement="${esc(n.calledElement || varName(n.label))}">`, ...d, ...io(n.id), ...dataAssoc(n), ...loop(n), `${p}</bpmn:callActivity>`)
      } else if (n.kind === 'subProcess') {
        const tag = n.subType === 'transaction' ? 'transaction' : n.subType === 'adHoc' ? 'adHocSubProcess' : 'subProcess'
        const trig = n.subType === 'event' ? ' triggeredByEvent="true"' : ''
        out.push(`${p}<bpmn:${tag} id="${n.id}" name="${name}"${trig}>`, ...d, ...io(n.id), ...dataAssoc(n), ...loop(n))
        if (n.children) out.push(...emitScope(n.children, ind + 2, false))
        out.push(`${p}</bpmn:${tag}>`)
      } else if (n.kind === 'dataObject' && !dataIoIds.has(n.id)) {
        out.push(`${p}<bpmn:dataObject id="DataObject_${n.id}"${n.isCollection ? ' isCollection="true"' : ''} />`)
        out.push(`${p}<bpmn:dataObjectReference id="${n.id}" name="${name}" dataObjectRef="DataObject_${n.id}">`, ...d)
        if (n.dataState) out.push(`${p}  <bpmn:dataState id="${n.id}_state" name="${esc(n.dataState)}" />`)
        out.push(`${p}</bpmn:dataObjectReference>`)
      } else if (n.kind === 'dataStore') {
        out.push(`${p}<bpmn:dataStoreReference id="${n.id}" name="${name}">`, ...d, `${p}</bpmn:dataStoreReference>`)
      }
    }

    for (const f of flows) {
      const name = f.label ? ` name="${esc(f.label)}"` : ''
      if (f.cond) {
        out.push(
          `${p}<bpmn:sequenceFlow id="${f.id}"${name} sourceRef="${f.from}" targetRef="${f.to}">`,
          `${p}  <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${escText(condExpr(f.cond))}</bpmn:conditionExpression>`,
          `${p}</bpmn:sequenceFlow>`,
        )
      } else out.push(`${p}<bpmn:sequenceFlow id="${f.id}"${name} sourceRef="${f.from}" targetRef="${f.to}" />`)
    }

    // Artifact: text annotation, pertanyaan terbuka, association, group.
    for (const n of sg.nodes) {
      if (n.kind === 'annotation') out.push(`${p}<bpmn:textAnnotation id="${n.id}">`, `${p}  <bpmn:text>${esc(n.label)}</bpmn:text>`, `${p}</bpmn:textAnnotation>`)
      if (n.kind === 'placeholder') {
        const q = ctx.questions.find((x) => x.id === n.question)
        out.push(`${p}<bpmn:textAnnotation id="Ann_${n.id}">`, `${p}  <bpmn:text>${esc(`PERTANYAAN TERBUKA: ${q?.text ?? n.label}`)}</bpmn:text>`, `${p}</bpmn:textAnnotation>`)
      }
    }
    for (const e of pending) out.push(`${p}<bpmn:association id="Assoc_${e.id}" sourceRef="${e.from}" targetRef="Ann_${e.to}" />`)
    for (const a of assocs) {
      if (a.kind === 'association') out.push(`${p}<bpmn:association id="${a.id}" sourceRef="${a.from}" targetRef="${a.to}" />`)
      if (a.kind === 'compensation') out.push(`${p}<bpmn:association id="${a.id}" associationDirection="One" sourceRef="${a.from}" targetRef="${a.to}" />`)
    }
    for (const gr of sg.groups ?? []) {
      roots.items.set(`Category_${gr.id}`, `  <bpmn:category id="Category_${gr.id}">\n    <bpmn:categoryValue id="CategoryValue_${gr.id}" value="${esc(gr.label)}" />\n  </bpmn:category>`)
      out.push(`${p}<bpmn:group id="${gr.id}" categoryValueRef="CategoryValue_${gr.id}" />`)
    }
    return out
  }

  const body = emitScope(g, 4, true)
  const lay = layoutGraph(g)
  const realIds = new Set(g.nodes.filter((n) => n.kind !== 'placeholder').map((n) => n.id))
  const poolIds = new Set(g.pools.map((p) => p.id))

  const out: string[] = []
  out.push('<?xml version="1.0" encoding="UTF-8"?>')
  out.push(
    `<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:camunda="http://camunda.org/schema/1.0/bpmn" xmlns:alurkerja="http://alurkerja.id/schema/bpmn" xmlns:userAssignment="https://alurkerja.com/userAssignment" id="Definitions_${esc(ctx.id)}" targetNamespace="http://bpmn.io/schema/bpmn" exporter="FlowForge" exporterVersion="0.2">`,
  )
  out.push('  <bpmn:collaboration id="Collaboration_1">')
  out.push(`    <bpmn:participant id="Participant_main" name="${esc(ctx.processName)}" processRef="${pid}" />`)
  for (const p of g.pools) out.push(`    <bpmn:participant id="${p.id}" name="${esc(p.name)}" />`)
  for (const m of g.msgs) {
    if ((realIds.has(m.from) || poolIds.has(m.from)) && (realIds.has(m.to) || poolIds.has(m.to)))
      out.push(`    <bpmn:messageFlow id="${m.id}" name="${esc(m.label)}" sourceRef="${m.from}" targetRef="${m.to}" />`)
  }
  out.push('  </bpmn:collaboration>')
  out.push(...roots.items.values())
  out.push(`  <bpmn:process id="${pid}" name="${esc(ctx.processName)}" isExecutable="true">`)
  out.push(...body)
  out.push('  </bpmn:process>')
  out.push(...diagram('BPMNDiagram_1', 'Collaboration_1', g, lay, true))
  // Sub-process collapsed punya plane sendiri (drill-down di bpmn-js / Studio).
  const subs = (ns: PNode[]): PNode[] => ns.flatMap((n) => (n.children ? [n, ...subs(n.children.nodes)] : []))
  for (const sp of subs(g.nodes)) out.push(...diagram(`BPMNDiagram_${sp.id}`, sp.id, sp.children!, layoutGraph(sp.children!), false))
  out.push('</bpmn:definitions>')
  return out.join('\n')
}

function diagram(id: string, element: string, g: Graph, lay: Layout, top: boolean): string[] {
  const out: string[] = []
  const r = Math.round
  const bounds = (x: number, y: number, w: number, h: number) => `<dc:Bounds x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" />`
  const wp = (pts: [number, number][]) => pts.map(([x, y]) => `<di:waypoint x="${r(x)}" y="${r(y)}" />`).join('')
  out.push(`  <bpmndi:BPMNDiagram id="${id}">`)
  out.push(`    <bpmndi:BPMNPlane id="${id}_plane" bpmnElement="${element}">`)
  if (top) {
    out.push(`      <bpmndi:BPMNShape id="Participant_main_di" bpmnElement="Participant_main" isHorizontal="true">${bounds(lay.main.x, lay.main.y, lay.main.w, lay.main.h)}</bpmndi:BPMNShape>`)
    for (const lb of lay.lanes)
      out.push(`      <bpmndi:BPMNShape id="${lb.lane.id}_di" bpmnElement="${lb.lane.id}" isHorizontal="true">${bounds(lb.x, lb.y, lb.w, lb.h)}</bpmndi:BPMNShape>`)
    for (const pb of lay.pools)
      out.push(`      <bpmndi:BPMNShape id="${pb.pool.id}_di" bpmnElement="${pb.pool.id}" isHorizontal="true">${bounds(pb.x, pb.y, pb.w, pb.h)}</bpmndi:BPMNShape>`)
  }
  for (const nb of lay.nodes.values()) {
    const n = nb.node
    const el = n.kind === 'placeholder' ? `Ann_${n.id}` : n.id
    const extra = n.kind === 'xor' ? ' isMarkerVisible="true"' : n.kind === 'subProcess' ? ' isExpanded="false"' : ''
    out.push(`      <bpmndi:BPMNShape id="${el}_di" bpmnElement="${el}"${extra}>${bounds(nb.cx - nb.hw, nb.cy - nb.hh, nb.hw * 2, nb.hh * 2)}</bpmndi:BPMNShape>`)
  }
  for (const gg of lay.groups) out.push(`      <bpmndi:BPMNShape id="${gg.group.id}_di" bpmnElement="${gg.group.id}">${bounds(gg.x, gg.y, gg.w, gg.h)}</bpmndi:BPMNShape>`)
  const realIds = new Set(g.nodes.filter((n) => n.kind !== 'placeholder').map((n) => n.id))
  for (const eg of lay.edges) {
    const e: PEdge = eg.edge
    const eid = realIds.has(e.to) ? e.id : `Assoc_${e.id}`
    out.push(`      <bpmndi:BPMNEdge id="${eid}_di" bpmnElement="${eid}">${wp(eg.pts)}</bpmndi:BPMNEdge>`)
  }
  for (const ag of lay.assocs) out.push(`      <bpmndi:BPMNEdge id="${ag.assoc.id}_di" bpmnElement="${ag.assoc.id}">${wp(ag.pts)}</bpmndi:BPMNEdge>`)
  if (top) for (const mg of lay.msgs) out.push(`      <bpmndi:BPMNEdge id="${mg.id}_di" bpmnElement="${mg.id}">${wp(mg.pts)}</bpmndi:BPMNEdge>`)
  out.push('    </bpmndi:BPMNPlane>')
  out.push('  </bpmndi:BPMNDiagram>')
  return out
}

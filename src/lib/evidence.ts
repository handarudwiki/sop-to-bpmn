import { formFields } from '../../shared/bpmn'
import type { Decision, Finding } from './controls'
import type { Answers } from './graph'
import type { Graph, PNode, Ref, Scenario } from '../../shared/types'

export interface TraceRow {
  ref: Ref
  text: string
  elements: PNode[]
  roles: string[]
  sla?: string
  fields: string[]
  decisions: string[]
}

export function traceMatrix(s: Scenario, g: Graph, answers: Answers, decided: { finding: Finding; decision: Decision }[]): TraceRow[] {
  return s.segments.map((seg) => {
    const fromQuestion = s.questions.filter((q) => q.refs.includes(seg.id)).map((q) => q.id)
    const elements = g.nodes.filter((n) => n.kind !== 'placeholder' && (n.refs.includes(seg.id) || (n.by && fromQuestion.includes(n.by))))
    const roles = [...new Set(elements.map((n) => g.lanes.find((l) => l.id === n.lane)?.role).filter((r): r is string => !!r))]
    const fields = [...new Set(g.nodes.flatMap((n) => formFields(n).filter((f) => f.refs.includes(seg.id)).map((f) => f.label)))]
    const decisions = [
      ...s.questions
        .filter((q) => q.refs.includes(seg.id) && answers[q.id])
        .map((q) => `P${s.questions.indexOf(q) + 1}: ${q.options.find((o) => o.id === answers[q.id])?.label}`),
      ...decided
        .filter((d) => d.finding.refs.includes(seg.id))
        .map((d) => `${d.finding.rule}: ${d.finding.options.find((o) => o.id === d.decision.option)?.label}`),
    ]
    return { ref: seg.id, text: seg.text, elements, roles, sla: seg.waktu ?? elements.find((n) => n.sla)?.sla, fields, decisions }
  })
}

export function toCsv(rows: (string | number | undefined)[][]): string {
  const cell = (v: string | number | undefined) => {
    const t = String(v ?? '')
    return /[",\n;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
  }
  return rows.map((r) => r.map(cell).join(',')).join('\n')
}

export function downloadText(name: string, text: string, mime = 'text/plain') {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

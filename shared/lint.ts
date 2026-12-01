// Katalog aturan BPMN Linter (sumber: https://bpmn.id/rules). Dipakai backend (konfigurasi linter) dan frontend (judul aturan).
// `active: false` = aturan dinonaktifkan di BPMN Studio AlurKerja; tetap diimplementasikan tetapi tidak dijalankan secara bawaan.

export type LintSeverity = 'error' | 'warn'
export type LintSource = 'bpmnlint' | 'alurkerja' | 'flowforge'

export interface LintRule {
  id: string
  title: string
  severity: LintSeverity
  source: LintSource
  active: boolean
}

export interface LintIssue {
  rule: string
  severity: LintSeverity
  /** ID elemen BPMN yang dilaporkan (node, flow, lane, pool, atau process). */
  elementId: string
  message: string
}

const r = (id: string, title: string, severity: LintSeverity, source: LintSource, active = true): LintRule => ({ id, title, severity, source, active })

export const LINT_RULES: LintRule[] = [
  r('ad-hoc-sub-process', 'Ad-hoc Sub-Process', 'error', 'bpmnlint', false),
  r('boundary-event-has-outgoing', 'Boundary Event Has Outgoing', 'error', 'alurkerja'),
  r('boundary-event-valid-attachment', 'Boundary Event Valid Attachment', 'error', 'alurkerja'),
  r('conditional-event', 'Conditional Event', 'error', 'bpmnlint', false),
  r('conditional-flows', 'Conditional Flows', 'error', 'bpmnlint'),
  r('end-event-no-outgoing', 'End Event No Outgoing', 'error', 'alurkerja'),
  r('end-event-required', 'End Event Required', 'error', 'bpmnlint'),
  r('event-sub-process-typed-start-event', 'Event Sub-Process Typed Start Event', 'error', 'bpmnlint'),
  r('event-based-gateway', 'Event-based Gateway', 'error', 'bpmnlint', false),
  r('fake-join', 'Fake Join (Deprecated)', 'warn', 'bpmnlint', false),
  r('global', 'Global Elements', 'warn', 'bpmnlint'),
  r('inclusive-gateway-balanced', 'Inclusive Gateway Balanced', 'warn', 'alurkerja'),
  r('intermediate-event-has-outgoing', 'Intermediate Event Has Outgoing', 'error', 'alurkerja'),
  r('label-required', 'Label Required', 'error', 'bpmnlint'),
  r('lane-has-activity', 'Lane Has Activity', 'error', 'alurkerja'),
  r('link-event', 'Link Event', 'error', 'bpmnlint'),
  r('loop-without-wait-state', 'Loop Without Wait State', 'warn', 'alurkerja'),
  r('message-catch-has-incoming-message-flow', 'Message Catch Has Incoming Message Flow', 'error', 'alurkerja'),
  r('message-end-has-outgoing-message-flow', 'Message End Has Outgoing Message Flow', 'error', 'alurkerja'),
  r('message-start-has-incoming-message-flow', 'Message Start Has Incoming Message Flow', 'error', 'alurkerja'),
  r('message-throw-has-outgoing-message-flow', 'Message Throw Has Outgoing Message Flow', 'error', 'alurkerja'),
  r('no-bpmndi', 'No BPMNDI Information', 'error', 'bpmnlint'),
  r('no-complex-gateway', 'No Complex Gateway', 'error', 'bpmnlint'),
  r('no-cross-pool-sequence-flow', 'No Cross-Pool Sequence Flow', 'error', 'alurkerja'),
  r('no-direct-catch-to-throw', 'No Direct Catch to Throw', 'error', 'alurkerja'),
  r('no-disconnected', 'No Disconnected', 'error', 'bpmnlint'),
  r('no-duplicate-sequence-flows', 'No Duplicate Sequence Flows', 'error', 'bpmnlint'),
  r('no-gateway-join-fork', 'No Gateway Join Fork', 'warn', 'bpmnlint'),
  r('no-generic-task', 'No Generic Task', 'error', 'alurkerja'),
  r('no-implicit-end', 'No Implicit End', 'error', 'bpmnlint'),
  r('no-implicit-split', 'No Implicit Split', 'error', 'bpmnlint'),
  r('no-implicit-start', 'No Implicit Start', 'error', 'bpmnlint'),
  r('no-inclusive-gateway', 'No Inclusive Gateway', 'error', 'bpmnlint', false),
  r('no-overlapping-elements', 'No Overlapping Elements', 'warn', 'bpmnlint'),
  r('no-same-pool-message-flow', 'No Same-Pool Message Flow', 'error', 'alurkerja'),
  r('parallel-gateway-balanced', 'Parallel Gateway Balanced', 'error', 'alurkerja'),
  r('pool-has-lane', 'Pool Has Lane', 'error', 'alurkerja'),
  r('superfluous-gateway', 'Redundant Gateway', 'warn', 'bpmnlint'),
  r('superfluous-termination', 'Redundant Termination', 'warn', 'bpmnlint'),
  r('single-blank-start-event', 'Single Blank Start Event', 'error', 'bpmnlint'),
  r('single-event-definition', 'Single Event Definition', 'error', 'bpmnlint'),
  r('start-event-no-incoming', 'Start Event No Incoming', 'error', 'alurkerja'),
  r('start-event-reachable', 'Start Event Reachable', 'error', 'alurkerja'),
  r('start-event-required', 'Start Event Required', 'error', 'bpmnlint'),
  r('start-event-same-lane-successor', 'Start Event Same Lane Successor', 'error', 'alurkerja'),
  r('start-event-topmost-lane', 'Start Event Topmost Lane', 'error', 'alurkerja'),
  r('sub-process-blank-start-event', 'Sub-Process Blank Start Event', 'error', 'bpmnlint'),
  r('subprocess-has-start-end', 'Sub-Process Has Start and End', 'error', 'alurkerja'),
  r('task-has-incoming', 'Task Has Incoming', 'error', 'alurkerja'),
  r('task-has-outgoing', 'Task Has Outgoing', 'error', 'alurkerja'),
  r('xor-gateway-has-condition', 'XOR Gateway Has Condition', 'error', 'alurkerja'),
  r('xor-gateway-single-branch', 'XOR Gateway Single Branch', 'warn', 'flowforge'),
]

export const LINT_RULE_BY_ID = new Map(LINT_RULES.map((x) => [x.id, x]))
export const lintRuleUrl = (id: string) => `https://bpmn.id/rules/${id}`

import type { PNode, TaskType } from '@shared/types'

export const TASK_LABEL: Record<TaskType, string> = {
  user: 'User task',
  manual: 'Manual task',
  service: 'Service task',
  script: 'Script task',
  businessRule: 'Business rule task',
  send: 'Send task',
  receive: 'Receive task',
}

export function kindLabel(n: PNode): string {
  if (n.kind === 'task') return TASK_LABEL[n.taskType ?? 'user']
  const trig = n.trigger && n.trigger !== 'none' ? ` · ${n.trigger}` : ''
  switch (n.kind) {
    case 'start':
      return `Start event${trig}`
    case 'end':
      return `End event${trig}`
    case 'catch':
      return `Intermediate catch${trig}`
    case 'throw':
      return `Intermediate throw${trig}`
    case 'boundary':
      return `Boundary ${n.interrupting === false ? 'non-interrupting' : 'interrupting'}${trig}`
    case 'subProcess':
      return { embedded: 'Sub-process', event: 'Event sub-process', transaction: 'Transaction', adHoc: 'Ad-hoc sub-process' }[n.subType ?? 'embedded']
    case 'callActivity':
      return 'Call activity'
    case 'xor':
      return 'Exclusive gateway (XOR)'
    case 'or':
      return 'Inclusive gateway (OR)'
    case 'and':
      return 'Parallel gateway (AND)'
    case 'eventBased':
      return 'Event-based gateway'
    case 'complex':
      return 'Complex gateway'
    case 'dataObject':
      return n.dataIo === 'input' ? 'Data input' : n.dataIo === 'output' ? 'Data output' : 'Data object'
    case 'dataStore':
      return 'Data store'
    case 'annotation':
      return 'Text annotation'
    default:
      return 'Pertanyaan terbuka'
  }
}

import { median, type EventLog, type WorkCalendar } from '../../shared/insight'

export type { WorkCalendar }

export const DEFAULT_CAL: WorkCalendar = { days: [1, 2, 3, 4, 5], start: 480, end: 1020, breakStart: 720, breakEnd: 780, holidays: [] }

const DAY = 864e5
const MIN = 6e4
const overlap = (a1: number, a2: number, b1: number, b2: number) => Math.max(0, Math.min(a2, b2) - Math.max(a1, b1))

export function workMinutes(a: number, b: number, cal: WorkCalendar): number {
  let total = 0
  for (let d = Math.floor(a / DAY) * DAY; d < b; d += DAY) {
    const date = new Date(d)
    if (!cal.days.includes(date.getUTCDay()) || cal.holidays.includes(date.toISOString().slice(0, 10))) continue
    total += overlap(a, b, d + cal.start * MIN, d + cal.end * MIN) - overlap(a, b, d + cal.breakStart * MIN, d + cal.breakEnd * MIN)
  }
  return Math.round(total / MIN)
}

export interface PromiseRow {
  value: string
  n: number
  medianDays: number
  standardDays: number
  late: number
  lateCases: string[]
}

export function servicePromise(log: EventLog, cal: WorkCalendar = log.calendar ?? DEFAULT_CAL): PromiseRow[] {
  const spec = log.promise
  if (!spec) return []
  const perDay = cal.end - cal.start - (cal.breakEnd - cal.breakStart)
  const by = new Map<string, { id: string; days: number }[]>()
  for (const c of log.cases) {
    const v = String(c.attrs[spec.attr] ?? '')
    if (c.done === false || !(v in spec.days)) continue
    by.set(v, [...(by.get(v) ?? []), { id: c.id, days: workMinutes(c.start, c.end, cal) / perDay }])
  }
  return [...by]
    .map(([value, xs]) => {
      const standardDays = spec.days[value]
      const late = xs.filter((x) => x.days > standardDays)
      return { value, n: xs.length, medianDays: Math.round(median(xs.map((x) => x.days)) * 10) / 10, standardDays, late: late.length, lateCases: late.map((x) => x.id) }
    })
    .sort((x, y) => y.late / y.n - x.late / x.n || y.n - x.n)
}

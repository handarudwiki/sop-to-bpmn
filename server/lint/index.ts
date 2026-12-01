// BPMN Linter sesuai katalog https://bpmn.id/rules: rule bawaan bpmnlint + rule plugin AlurKerja (./alurkerja.ts).
import { createRequire } from 'node:module'
import { BpmnModdle } from 'bpmn-moddle'
import { LINT_RULES, LINT_RULE_BY_ID, type LintIssue, type LintSeverity } from '../../shared/lint'
import { ALURKERJA_RULES } from './alurkerja'

const require = createRequire(import.meta.url)
const { Linter } = require('bpmnlint') as { Linter: new (opts: { config: unknown; resolver: unknown }) => { lint(root: unknown): Promise<Record<string, Report[]>> } }
const StaticResolver = require('bpmnlint/lib/resolver/static-resolver') as new (cache: Record<string, unknown>) => unknown

interface Report {
  id?: string
  message: string
  category: 'error' | 'warn' | 'info' | 'rule-error'
}

const PLUGIN = 'alurkerja'
const custom = (source?: string) => source === 'alurkerja' || source === 'flowforge'
const configName = (id: string) => (custom(LINT_RULE_BY_ID.get(id)?.source) ? `${PLUGIN}/${id}` : id)

const cache: Record<string, unknown> = {}
for (const r of LINT_RULES) {
  cache[custom(r.source) ? `rule:bpmnlint-plugin-${PLUGIN}/${r.id}` : `rule:bpmnlint/${r.id}`] =
    custom(r.source) ? ALURKERJA_RULES[r.id] : require(`bpmnlint/rules/${r.id}`)
}
const resolver = new StaticResolver(cache)

export interface LintOptions {
  /** Jalankan juga aturan yang dinonaktifkan di BPMN Studio (ad-hoc-sub-process, conditional-event, event-based-gateway, fake-join, no-inclusive-gateway). */
  includeInactive?: boolean
  /** Override per aturan: 'off' | 'warn' | 'error'. */
  rules?: Record<string, 'off' | LintSeverity>
}

function linterFor(opts: LintOptions) {
  const rules: Record<string, string> = {}
  for (const r of LINT_RULES) {
    const level = opts.rules?.[r.id] ?? (r.active || opts.includeInactive ? r.severity : 'off')
    rules[configName(r.id)] = level
  }
  return new Linter({ config: { rules }, resolver })
}

const moddle = new BpmnModdle()

/** Lint BPMN XML. Mengembalikan temuan berurutan: error dulu, lalu warning. */
export async function lintXml(xml: string, opts: LintOptions = {}): Promise<LintIssue[]> {
  const { rootElement } = await moddle.fromXML(xml)
  // Linter baru setiap kali: bpmnlint meng-cache instance rule, dan beberapa rule bawaan menyimpan state di closure
  // (mis. no-duplicate-sequence-flows) sehingga instance yang dipakai ulang melaporkan duplikat palsu.
  const results = await linterFor(opts).lint(rootElement)
  const issues: LintIssue[] = []
  for (const [key, reports] of Object.entries(results)) {
    const rule = key.replace(`${PLUGIN}/`, '')
    for (const r of reports) {
      if (r.category === 'rule-error') {
        console.error(`[lint] aturan ${rule} gagal dijalankan: ${r.message}`)
        continue
      }
      issues.push({ rule, severity: r.category === 'error' ? 'error' : 'warn', elementId: r.id ?? '', message: r.message })
    }
  }
  const rank = (s: LintSeverity) => (s === 'error' ? 0 : 1)
  return issues.sort((a, b) => rank(a.severity) - rank(b.severity))
}

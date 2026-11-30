// Pakai: npx tsx eval/compare.mts eval/results/v1-….json eval/results/v2-….json
import { readFileSync } from 'node:fs'

const [a, b] = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f, 'utf8')))
const metrics: [string, string, 'higher' | 'lower'][] = [
  ['tTotal', 'waktu total (dtk)', 'lower'],
  ['tDiagram', 'waktu sampai diagram (dtk)', 'lower'],
  ['calls', 'panggilan LLM', 'lower'],
  ['completionTokens', 'token keluar', 'lower'],
  ['validPct', 'lolos validator (%)', 'higher'],
  ['lintErrors', 'error linter', 'lower'],
  ['tracePct', 'jejak sumber (%)', 'higher'],
  ['laneAccPct', 'ketepatan lane SOP AP (%)', 'higher'],
  ['actorsFoundPct', 'aktor ditemukan (%)', 'higher'],
  ['gatewaysOkPct', 'gateway cukup (%)', 'higher'],
  ['gapsCaughtPct', 'celah jadi pertanyaan (%)', 'higher'],
]
const agg = (rs: any[], k: string) => {
  const ok = rs.filter((r) => r.ok)
  if (k === 'validPct') return ok.length ? (100 * ok.filter((r) => r.valid).length) / ok.length : NaN
  if (k === 'gatewaysOkPct') return ok.length ? (100 * ok.filter((r) => r.gatewaysOk).length) / ok.length : NaN
  const xs = ok.map((r) => r[k]).filter((x) => typeof x === 'number')
  return xs.length ? xs.reduce((s: number, x: number) => s + x, 0) / xs.length : NaN
}
const fmt = (x: number) => (Number.isNaN(x) ? '-' : String(Math.round(x * 10) / 10))
for (const c of [...new Set([...a.results, ...b.results].map((r: any) => r.case))]) {
  const ra = a.results.filter((r: any) => r.case === c)
  const rb = b.results.filter((r: any) => r.case === c)
  console.log(`\n${c} (${a.variant}: ${ra.filter((r: any) => r.ok).length}/${ra.length} ok, ${b.variant}: ${rb.filter((r: any) => r.ok).length}/${rb.length} ok)`)
  for (const [k, label, better] of metrics) {
    const x = agg(ra, k)
    const y = agg(rb, k)
    const verdict = Number.isNaN(x) || Number.isNaN(y) ? '' : x === y ? '=' : (better === 'higher') === y > x ? 'lebih baik' : 'LEBIH BURUK'
    console.log(`  ${label.padEnd(30)} ${fmt(x).padStart(8)} → ${fmt(y).padEnd(8)} ${verdict}`)
  }
}

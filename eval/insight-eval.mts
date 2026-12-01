// Evaluasi Intelijen Keputusan tanpa LLM: pola tertanam (recall), log acak (alarm palsu), dan data sedikit (tidak mengklaim).
// Pakai: npx tsx --tsconfig tsconfig.app.json eval/insight-eval.mts
import { mkdirSync, writeFileSync } from 'node:fs'
import { clusterReasons, type EventLog } from '../shared/insight'
import { sampleLog } from '../src/data/sampleLog'
import { analyze } from '../src/lib/insights'
import { servicePromise } from '../src/lib/promise'
import { rate } from './stats'

const base = sampleLog()
const a = analyze(base)
const planted: [string, boolean][] = [
  ['Anomali beban: Rina, karena tugas masuk Jumat sore', a.anomaly?.resource === 'Rina' && /Jumat/.test(a.anomaly?.cause?.label ?? '')],
  ['Aturan tersirat: luas > ±24 m² → tolak', a.rules.some((r) => r.outcome === 'tolak' && r.conditions.some((c) => c.attr === 'luas' && c.op === 'gt' && Number(c.value) >= 20 && Number(c.value) <= 28))],
  ['Pergeseran: Paraf Kasubbag mulai dilewati', a.drift?.activity === 'Paraf Kasubbag'],
  ['Aturan pribadi Hendra: lokasi Jl. Gajah Mada', a.memory.some((m) => m.resource === 'Hendra' && m.conditions.some((c) => String(c.value) === 'Jl. Gajah Mada'))],
  ['Aturan pribadi Hendra: tanpa IMB → tolak', a.memory.some((m) => m.resource === 'Hendra' && m.conditions.some((c) => c.attr === 'imb'))],
  ['Alasan teratas: scan KTP tidak terbaca', /KTP/i.test(a.reasonActivity ? (clusterReasons(base, a.reasonActivity).groups[0]?.label ?? '') : '')],
  ['Janji layanan: umbul-umbul dan spanduk melewati standar 3 hari', servicePromise(base).filter((r) => r.late > r.n / 2).map((r) => r.value).sort().join() === 'spanduk,umbul-umbul'],
]

function rng(seed: number) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}
function shuffled(log: EventLog, seed: number): EventLog {
  const r = rng(seed)
  const people = [...new Set(log.cases.flatMap((c) => c.events.map((e) => e.resource)))]
  const outcomes = log.cases.flatMap((c) => c.events.map((e) => e.outcome))
  const attrs = log.cases.map((c) => c.attrs)
  for (let i = outcomes.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[outcomes[i], outcomes[j]] = [outcomes[j], outcomes[i]]
  }
  for (let i = attrs.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[attrs[i], attrs[j]] = [attrs[j], attrs[i]]
  }
  let k = 0
  return {
    ...log,
    name: `acak-${seed}`,
    roster: undefined,
    cases: log.cases.map((c, ci) => ({
      ...c,
      attrs: attrs[ci],
      events: c.events.map((e) => ({ ...e, resource: people[Math.floor(r() * people.length)], outcome: outcomes[k++], note: e.note })),
    })),
  }
}

const SEEDS = 20
const fp = { anomaly: 0, rules: 0, memory: 0 }
for (let s = 1; s <= SEEDS; s++) {
  const x = analyze(shuffled(base, s))
  if (x.anomaly) fp.anomaly++
  if (x.rules.length) fp.rules++
  if (x.memory.length) fp.memory++
}

const small = [4, 10, 14].map((n) => {
  const log: EventLog = { ...base, name: `kecil-${n}`, cases: base.cases.slice(0, n) }
  const x = analyze(log)
  const claims = (['rules', 'memory', 'advice', 'drift'] as const).filter((id) => !x.needs[id].ok && ((id === 'rules' && x.rules.length) || (id === 'memory' && x.memory.length) || (id === 'drift' && x.drift)))
  return { n, locked: Object.entries(x.needs).filter(([, v]) => !v.ok).map(([k]) => k), claims }
})

const found = planted.filter(([, ok]) => ok).length
const lines = [
  `# Evaluasi Intelijen Keputusan (${new Date().toISOString().slice(0, 16).replace('T', ' ')})`,
  '',
  '| Ukuran | Hasil |',
  '|---|---|',
  `| Pola tertanam ditemukan (recall) | ${rate(found, planted.length)} |`,
  `| Alarm palsu anomali beban pada log acak | ${rate(fp.anomaly, SEEDS)} |`,
  `| Alarm palsu aturan tersirat pada log acak | ${rate(fp.rules, SEEDS)} |`,
  `| Alarm palsu aturan pribadi pada log acak | ${rate(fp.memory, SEEDS)} |`,
  `| Klaim saat data di bawah syarat (4, 10, 14 kasus) | ${small.reduce((n, s) => n + s.claims.length, 0)} klaim |`,
  '',
  '| Pola tertanam | Ditemukan |',
  '|---|---|',
  ...planted.map(([p, ok]) => `| ${p} | ${ok ? 'ya' : 'tidak'} |`),
  '',
  '| Data kecil | Kartu terkunci |',
  '|---|---|',
  ...small.map((s) => `| ${s.n} kasus | ${s.locked.join(', ')} |`),
  '',
  `Log acak: ${SEEDS} salinan log contoh dengan pelaksana, keputusan, dan atribut diacak sehingga semua korelasi putus; temuan apa pun di sana adalah alarm palsu. IK95% = interval kepercayaan 95% (Wilson).`,
]
mkdirSync('eval/results', { recursive: true })
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
writeFileSync(`eval/results/insight-eval-${stamp}.md`, lines.join('\n') + '\n')
console.log(lines.join('\n'))

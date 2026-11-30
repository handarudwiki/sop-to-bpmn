import { ArrowUpRight, Download, Funnel, GitCompareArrows, Layers, ListChecks, RefreshCw, Scale, Search, Upload } from 'lucide-react'
import { useMemo, useState } from 'react'
import { DEMO_ORG } from '../data/alurkerja'
import { IMPACT_RULES, PORTFOLIO_SAMPLE, type GateState, type PortfolioRow } from '../data/portfolio'
import { scenarios } from '../data/scenarios'
import type { RealRun } from '../components/workspace/ProcessingStep'
import { akLoginHref, useAk } from '../lib/ak'
import { pdfSections, type PdfSection } from '../lib/api'
import { runBatch, useBatch, type BatchItem } from '../lib/batch'
import { withDecisions } from '../lib/controls'
import { downloadText, toCsv } from '../lib/evidence'
import { buildGraph } from '../lib/graph'
import { preflight } from '../lib/preflight'
import type { Scenario } from '@shared/types'
import type { OrgBinding } from '@shared/bpmn'

const LIVE_META: Record<string, { unit: string; basis: string[]; rules: string[] }> = {
  kredit: { unit: 'Bank contoh', basis: ['SEOJK 35/2017 (acuan kendali)'], rules: ['seojk35'] },
  'sop-ap': { unit: 'Dinas contoh', basis: ['PermenPAN-RB 35/2012'], rules: ['permenpan35'] },
}

function liveRow(s: Scenario, id = s.id, meta = LIVE_META[s.id] ?? { unit: '—', basis: [], rules: [] }, org: OrgBinding = DEMO_ORG): PortfolioRow {
  const g0 = buildGraph(s, {})
  const ctl = withDecisions(s, g0, {})
  const issues = preflight(s, ctl.graph, org).filter((i) => i.level === 'error')
  const contract = issues.filter((i) => !i.code).length
  const logic = issues.filter((i) => i.code === 'logic').length
  const open = ctl.graph.nodes.filter((n) => n.kind === 'placeholder').length
  const gates: PortfolioRow['gates'] = [contract ? 'bad' : 'ok', open || logic ? 'bad' : 'ok', ctl.open.length ? 'warn' : 'ok', open ? 'warn' : 'ok']
  return {
    id,
    unit: meta.unit,
    name: s.processName,
    gates,
    questions: s.questions.length,
    findings: [...new Set(ctl.open.map((f) => (f.checker === 'pdp' ? 'DATA PRIBADI' : 'PEMISAHAN TUGAS')))],
    basis: meta.basis,
    rules: meta.rules,
    status: gates.every((x) => x === 'ok') ? 'Siap' : 'Draf',
    live: id,
  }
}

function batchRow(b: BatchItem, run: RealRun, org: OrgBinding): PortfolioRow {
  const basis = run.extraction.identity.find((i) => /dasar hukum/i.test(i.label))?.value
  return liveRow(run.scenario, b.id, {
    unit: `${b.fileName} · hlm ${b.range}`,
    basis: basis ? [basis.length > 60 ? `${basis.slice(0, 57)}…` : basis] : [],
    rules: run.extraction.kind === 'sop-ap' ? ['permenpan35'] : [],
  }, org)
}

const BATCH_STATUS: Record<BatchItem['status'], [string, string]> = {
  antre: ['Antre', 'bg-paper-2 text-muted'],
  proses: ['Diproses', 'bg-accent-soft text-accent-strong'],
  selesai: ['Selesai', 'bg-ok-soft text-ok'],
  gagal: ['Gagal', 'bg-bad-soft text-bad-ink'],
}

function BatchPanel({ items }: { items: BatchItem[] }) {
  const ak = useAk()
  const [file, setFile] = useState<File | null>(null)
  const [sections, setSections] = useState<PdfSection[]>([])
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const choose = async (f?: File) => {
    if (!f) return
    setFile(f)
    setSections([])
    setError(null)
    setReading(true)
    try {
      const r = await pdfSections(f)
      const list = r.sections.length ? r.sections : [{ title: f.name.replace(/\.pdf$/i, ''), from: 1, to: r.pages, count: 1 }]
      setSections(list)
      setPicked(new Set(list.map((_, i) => i)))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setReading(false)
    }
  }
  const start = () => {
    if (!file) return
    void runBatch(file, sections.filter((_, i) => picked.has(i)), ak.org?.roles.map((r) => r.name) ?? [])
    setFile(null)
    setSections([])
  }
  const toggle = (i: number) =>
    setPicked((p) => {
      const n = new Set(p)
      if (!n.delete(i)) n.add(i)
      return n
    })

  return (
    <section className="card p-5" aria-label="Proses batch">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <Layers size={16} aria-hidden="true" /> Proses banyak prosedur sekaligus
          </h2>
          <p className="mt-1 max-w-[720px] text-[12.5px] text-muted">
            Unggah satu PDF berisi beberapa prosedur. FlowForge memisahkannya per prosedur lalu memprosesnya satu per satu. Setiap hasil masuk ke tabel di bawah dan bisa dibuka untuk direview.
          </p>
        </div>
        {ak.connected ? (
          <label className="btn btn-ghost cursor-pointer">
            <Upload size={15} aria-hidden="true" /> Pilih PDF
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              onChange={(e) => {
                void choose(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
        ) : (
          <a href={akLoginHref()} className="btn btn-primary">
            Masuk dengan AlurKerja
          </a>
        )}
      </div>
      {reading && (
        <p className="mt-3 flex items-center gap-2 text-[12.5px] text-ink-2">
          <RefreshCw size={14} className="animate-spin text-accent" aria-hidden="true" /> Mencari daftar prosedur di {file?.name}…
        </p>
      )}
      {error && <p className="mt-3 text-[12.5px] text-bad-ink">{error}</p>}
      {sections.length > 0 && (
        <div className="mt-4">
          <p className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink-2">
            {file?.name}: {sections.length} prosedur ditemukan. Pilih yang akan diproses.
            <button onClick={() => setPicked(picked.size ? new Set() : new Set(sections.map((_, i) => i)))} className="font-medium text-accent-strong hover:underline">
              {picked.size ? 'Kosongkan pilihan' : 'Pilih semua'}
            </button>
          </p>
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {sections.map((s, i) => (
              <li key={`${s.from}-${s.title}`}>
                <label className="flex cursor-pointer items-center gap-2 rounded-[8px] bg-paper px-2.5 py-2 text-[12.5px]">
                  <input type="checkbox" checked={picked.has(i)} onChange={() => toggle(i)} />
                  <span className="min-w-0 flex-1 truncate">{s.title}</span>
                  <span className="font-mono text-[10.5px] text-muted">
                    hlm {s.from}
                    {s.to !== s.from ? `–${s.to}` : ''}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <button onClick={start} disabled={!picked.size} className="btn btn-primary mt-3">
            Proses {picked.size} prosedur
          </button>
        </div>
      )}
      {items.length > 0 && (
        <ul className="mt-4 divide-y divide-rule rounded-[10px] border border-rule" aria-live="polite">
          {items.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-[12.5px]">
              <span className={`rounded-[4px] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${BATCH_STATUS[b.status][1]}`}>{BATCH_STATUS[b.status][0]}</span>
              <span className="min-w-0 flex-1 truncate">{b.title}</span>
              <span className="font-mono text-[10.5px] text-muted">
                hlm {b.range}
                {b.seconds != null ? ` · ${b.seconds} dtk` : ''}
              </span>
              {b.run && (
                <a href={`#/workspace/${b.id}`} className="font-medium text-accent-strong hover:underline">
                  Buka review
                </a>
              )}
              {b.error && <span className="w-full text-[11.5px] text-bad-ink">{b.error}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const GATE_NAMES = ['Kontrak AlurKerja', 'Logika alur', 'Kendali', 'Skenario uji']
const DOT: Record<GateState, string> = { ok: 'bg-ok border-ok', warn: 'bg-warn border-warn', bad: 'bg-bad border-bad', na: 'bg-surface border-rule-2' }
const GATE_WORD: Record<GateState, string> = { ok: 'lolos', warn: 'perlu keputusan', bad: 'memblokir', na: 'belum dicek' }
const FACT_RULES = IMPACT_RULES.filter((r) => r.fact)

type Filter = 'semua' | 'siap' | 'draf' | 'temuan'

export default function Portfolio() {
  const batch = useBatch()
  const akOrg = useAk().org
  const rows = useMemo(() => [...batch.flatMap((b) => (b.run ? [batchRow(b, b.run, akOrg ?? DEMO_ORG)] : [])), ...scenarios.map((s) => liveRow(s)), ...PORTFOLIO_SAMPLE], [batch, akOrg])
  const batchDone = batch.filter((b) => b.run).length
  const [filter, setFilter] = useState<Filter>('semua')
  const [q, setQ] = useState('')
  const [ruleId, setRuleId] = useState(IMPACT_RULES[0].id)

  const rule = IMPACT_RULES.find((r) => r.id === ruleId)!
  const impact = useMemo(() => {
    const t0 = performance.now()
    const hit = rows.filter((r) => r.rules.includes(ruleId))
    return { hit: new Set(hit.map((r) => r.id)), ms: performance.now() - t0 }
  }, [rows, ruleId])
  const outdated = rows.filter((r) => r.rules.some((id) => FACT_RULES.some((f) => f.id === id)))

  const shown = rows.filter(
    (r) =>
      (filter === 'semua' || (filter === 'siap' && r.status === 'Siap') || (filter === 'draf' && r.status === 'Draf') || (filter === 'temuan' && r.findings.length)) &&
      `${r.name} ${r.unit}`.toLowerCase().includes(q.toLowerCase()),
  )
  const count = (f: Filter) => rows.filter((r) => f === 'semua' || (f === 'siap' && r.status === 'Siap') || (f === 'draf' && r.status === 'Draf') || (f === 'temuan' && r.findings.length)).length

  const revisionList = () =>
    downloadText(
      `daftar-revisi-${ruleId}.csv`,
      toCsv([
        ['SOP', 'Unit', 'Dasar hukum', 'Aturan', 'Yang perlu ditinjau', 'Status', 'Catatan'],
        ...rows
          .filter((r) => impact.hit.has(r.id))
          .map((r) => [r.name, r.unit, r.basis.join('; '), rule.label, rule.touches.join('; '), r.status, rule.fact ? 'status peraturan dari JDIH BPK' : 'simulasi prototipe']),
      ]),
      'text/csv',
    )

  return (
    <main className="relative">
      <div className="glow-top pointer-events-none absolute inset-x-0 top-0 h-[420px]" aria-hidden="true" />
      <div className="relative mx-auto max-w-[1600px] space-y-5 px-4 pt-8 pb-16 sm:px-6">
        <div className="card flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.01em]">Portofolio SOP</h1>
              <span className="rounded-[4px] bg-warn-soft px-2 py-1 font-mono text-[10.5px] font-semibold text-warn-ink">PROTOTIPE</span>
            </div>
            <p className="mt-1.5 font-mono text-[12px] text-muted">
              {batchDone ? `${batchDone} SOP dari batch · ` : ''}
              {scenarios.length} SOP demo dihitung langsung · {PORTFOLIO_SAMPLE.length} baris contoh
            </p>
            <a href="#/workspace" className="btn btn-ghost mt-3">
              <Upload size={15} aria-hidden="true" /> Unggah SOP
            </a>
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-3">
            {[
              [count('siap'), 'Siap kirim', 'text-ok'],
              [count('draf'), 'Draf', 'text-warn-ink'],
              [rows.reduce((a, r) => a + r.questions, 0), 'Pertanyaan terbuka', 'text-ink'],
              [count('temuan'), 'SOP dengan temuan kendali', 'text-warn-ink'],
              [outdated.length, 'Dasar hukum perlu dicek', 'text-accent-strong'],
            ].map(([v, l, c]) => (
              <div key={l as string}>
                <dd className={`text-[24px] leading-none font-semibold tabular-nums ${c}`}>{v}</dd>
                <dt className="mt-1 text-[11.5px] text-muted">{l}</dt>
              </div>
            ))}
          </dl>
        </div>

        <BatchPanel items={batch} />

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
          <section className="card min-w-0 overflow-hidden" aria-label="Daftar SOP">
            <div className="flex flex-wrap items-center gap-2 border-b border-rule px-3 py-2.5">
              <label className="flex w-full items-center gap-2 rounded-[8px] border border-rule-2 bg-surface px-2.5 py-1.5 sm:w-56">
                <Search size={14} className="text-faint" aria-hidden="true" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari SOP…" aria-label="Cari SOP" className="w-full bg-transparent text-[12.5px] outline-none" />
              </label>
              {(['semua', 'siap', 'draf', 'temuan'] as Filter[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  aria-pressed={filter === f}
                  className={`rounded-[8px] px-2.5 py-1.5 text-[12px] font-medium ${filter === f ? 'bg-graphite text-on-graphite' : 'bg-paper-2 text-ink-2 hover:bg-rule'}`}
                >
                  {{ semua: 'Semua', siap: 'Siap', draf: 'Draf', temuan: 'Ada temuan kendali' }[f]} {count(f)}
                </button>
              ))}
              <span className="flex items-center gap-1.5 rounded-[8px] border border-warn bg-warn-soft px-2.5 py-1.5 text-[12px] font-medium text-warn-ink">
                <Funnel size={13} aria-hidden="true" /> Disorot: {rule.label}
              </span>
            </div>
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full min-w-[860px] border-collapse text-[13px]">
                <thead>
                  <tr className="bg-paper text-left">
                    {['SOP', 'Gerbang', 'Pertanyaan', 'Temuan kendali', 'Dasar hukum', 'Status'].map((h) => (
                      <th key={h} className="border-b border-rule px-3 py-2 font-mono text-[10px] font-medium tracking-[0.08em] text-muted uppercase">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => {
                    const hit = impact.hit.has(r.id)
                    return (
                      <tr key={r.id} className={`align-middle ${hit ? 'bg-warn-soft/70' : ''}`}>
                        <td className="border-b border-rule px-3 py-2.5">
                          <span className="flex items-center gap-2">
                            {r.live ? (
                              <a href={`#/workspace/${r.live}`} className="font-medium text-ink hover:text-accent-strong hover:underline">
                                {r.name}
                              </a>
                            ) : (
                              <span className="font-medium text-ink">{r.name}</span>
                            )}
                            <span className={`rounded-[4px] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${r.live ? 'bg-accent-soft text-accent-strong' : 'bg-paper-2 text-faint'}`}>
                              {r.id.startsWith('batch-') ? 'BATCH' : r.live ? 'DEMO' : 'CONTOH'}
                            </span>
                            {r.live && <ArrowUpRight size={13} className="text-muted" aria-hidden="true" />}
                          </span>
                          <span className="font-mono text-[10.5px] text-muted">{r.unit}</span>
                        </td>
                        <td className="border-b border-rule px-3 py-2.5">
                          <span className="flex items-center gap-1.5">
                            {r.gates.map((gs, i) => (
                              <span key={i} title={`${GATE_NAMES[i]}: ${GATE_WORD[gs]}`} className={`inline-block h-2.5 w-2.5 rounded-full border-[1.5px] ${DOT[gs]}`} />
                            ))}
                          </span>
                        </td>
                        <td className={`border-b border-rule px-3 py-2.5 font-mono text-[12px] ${r.questions ? 'text-ink' : 'text-faint'}`}>{r.questions}</td>
                        <td className="border-b border-rule px-3 py-2.5">
                          <span className="flex flex-wrap gap-1">
                            {r.findings.length ? (
                              r.findings.map((f) => (
                                <span key={f} className="rounded-[4px] bg-warn-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-warn-ink">
                                  {f}
                                </span>
                              ))
                            ) : (
                              <span className="text-faint">—</span>
                            )}
                          </span>
                        </td>
                        <td className="border-b border-rule px-3 py-2.5">
                          <span className="flex flex-wrap gap-1">
                            {r.basis.map((b) => {
                              const flag = r.rules.some((id) => FACT_RULES.some((f) => f.id === id)) && !b.includes('acuan')
                              return (
                                <span key={b} className={`rounded-[4px] px-1.5 py-0.5 font-mono text-[10.5px] ${flag ? 'bg-accent-soft text-accent-strong' : 'bg-paper-2 text-muted'}`}>
                                  {b}
                                </span>
                              )
                            })}
                          </span>
                        </td>
                        <td className="border-b border-rule px-3 py-2.5">
                          <span className={`rounded-[4px] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold ${r.status === 'Siap' ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn-ink'}`}>
                            {r.status.toUpperCase()}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p className="px-3 py-2.5 text-[11.5px] text-muted">
              Gerbang: {GATE_NAMES.join(' · ')}. Klik SOP demo atau hasil batch untuk membuka review-nya.
            </p>
          </section>

          <aside className="card flex min-w-0 flex-col gap-4 p-4 xl:self-start" aria-label="Simulasi perubahan aturan">
            <div>
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                <GitCompareArrows size={16} aria-hidden="true" /> Simulasi perubahan aturan
              </h2>
              <p className="mt-1 text-[12px] text-muted">Pilih aturan yang berubah. FlowForge menelusuri jejak aturan → kontrol → elemen → kalimat SOP.</p>
            </div>
            <label className="block">
              <span className="sr-only">Aturan yang berubah</span>
              <select
                value={ruleId}
                onChange={(e) => setRuleId(e.target.value)}
                className="w-full rounded-[9px] border border-rule-2 bg-surface px-3 py-2 text-[13px] font-medium text-ink outline-none focus:border-accent"
              >
                {IMPACT_RULES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
              <span className="mt-1.5 flex items-center gap-2 text-[11.5px] text-muted">
                <span className={`rounded-[4px] px-1.5 py-0.5 font-mono text-[10px] font-semibold ${rule.fact ? 'bg-ok-soft text-ok' : 'bg-paper-2 text-muted'}`}>
                  {rule.fact ? 'FAKTA · JDIH BPK' : 'SIMULASI'}
                </span>
                {rule.detail}
              </span>
            </label>
            <div className="rounded-[10px] bg-warn-soft p-3.5">
              <p className="flex items-end gap-2">
                <span className="text-[34px] leading-none font-semibold text-warn-ink tabular-nums">{impact.hit.size}</span>
                <span className="text-[13px] text-warn-ink">dari {rows.length} SOP terdampak</span>
              </p>
              <p className="mt-1 font-mono text-[10.5px] text-warn-ink">
                Ditelusuri dalam {impact.ms < 1 ? '<1' : impact.ms.toFixed(1)} ms · perlu tinjauan tim hukum sebelum revisi
              </p>
            </div>
            <div>
              <h3 className="mono-label mb-2 text-muted">Yang perlu ditinjau di SOP</h3>
              <ul className="space-y-1.5">
                {rule.touches.map((t) => (
                  <li key={t} className="flex items-center gap-2 rounded-[8px] bg-paper px-2.5 py-2 text-[12.5px] text-ink">
                    <ListChecks size={13} className="text-muted" aria-hidden="true" /> {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-[10px] border border-rule p-3">
              <p className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
                <Scale size={14} className="text-accent-strong" aria-hidden="true" /> Cek status dasar hukum
              </p>
              <ul className="mt-1.5 space-y-1 text-[12px] text-ink-2">
                {FACT_RULES.map((f) => {
                  const n = rows.filter((r) => r.rules.includes(f.id)).length
                  return n ? (
                    <li key={f.id}>
                      <span className="font-medium">{n} SOP</span> merujuk {f.label}
                    </li>
                  ) : null
                })}
              </ul>
              <p className="mt-1.5 text-[11px] text-muted">Status peraturan dicek di JDIH BPK, 30 Nov 2026.</p>
            </div>
            <button onClick={revisionList} disabled={!impact.hit.size} className="btn btn-primary justify-center">
              <Download size={15} aria-hidden="true" /> Daftar revisi {impact.hit.size} SOP (CSV)
            </button>
          </aside>
        </div>
      </div>
    </main>
  )
}

import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, Check, CircleX, Download, ExternalLink, ShieldCheck, Maximize2, Minus, Plus, RefreshCw, RotateCcw, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Answers, CompileResult, Extraction } from '@shared/api'
import { layoutGraph } from '@shared/layout'
import type { MappingStatus, NodeMapping } from '@shared/compliance'
import { LINT_RULE_BY_ID, lintRuleUrl, type LintIssue } from '@shared/lint'
import type { Graph, Question, Ref } from '@shared/types'
import CountUp from '../rb/CountUp'
import JellyRadio from '../rb/JellyRadio'
import Diagram from '../Diagram'
import { kindLabel } from '../../lib/notation'
import { graphStats } from '../../lib/graph'
import { compile } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useCompliance } from '../../lib/useCompliance'
import { useInspector } from '../../lib/useInspector'
import ComplianceTab from './ComplianceTab'
import InspectorTab from './InspectorTab'
import RaciTab from './RaciTab'
import { FormTab, MappingTab, NotationTab, XmlTab } from './Tabs'

const ease = [0.16, 1, 0.3, 1] as const
type Tab = 'diagram' | 'notasi' | 'form' | 'jabatan' | 'raci' | 'inspeksi' | 'kepatuhan' | 'xml'

const fileSlug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'proses'

export default function Review({ extraction, onRestart }: { extraction: Extraction; onRestart: () => void }) {
  const [answers, setAnswers] = useState<Answers>({})
  const [result, setResult] = useState<CompileResult | null>(null)
  const [compiling, setCompiling] = useState(true)
  const [compileError, setCompileError] = useState<string | null>(null)
  const [selectedRef, setSelectedRef] = useState<Ref | null>(null)
  const [selectedNode, setSelectedNode] = useState<string | null>(null)
  const [flashQ, setFlashQ] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('diagram')
  const { me } = useAuth()
  const compliance = useCompliance(extraction, answers, me?.company.sector)
  const inspector = useInspector(extraction, answers)

  // Kompilasi ulang (deterministik, tanpa LLM) setiap kali jawaban berubah.
  useEffect(() => {
    const ctl = new AbortController()
    setCompiling(true)
    compile(extraction, answers, ctl.signal)
      .then((r) => {
        setResult(r)
        setCompileError(null)
      })
      .catch((e: unknown) => !ctl.signal.aborted && setCompileError(e instanceof Error ? e.message : String(e)))
      .finally(() => !ctl.signal.aborted && setCompiling(false))
    return () => ctl.abort()
  }, [extraction, answers])

  const graph: Graph = useMemo(() => result?.graph ?? { lanes: [], pools: [], nodes: [], edges: [], msgs: [] }, [result])
  const layout = useMemo(() => layoutGraph(graph), [graph])
  const stats = graphStats(graph)
  const xml = result?.xml ?? ''
  const fileName = `${fileSlug(extraction.processName)}.bpmn`
  const node = selectedNode ? graph.nodes.find((n) => n.id === selectedNode) : undefined
  const activeRefs = useMemo(() => new Set<Ref>(selectedRef ? [selectedRef] : (node?.refs ?? [])), [selectedRef, node])
  const openCount = extraction.questions.filter((q) => !answers[q.id]).length
  const notes = [...extraction.errors.map((e) => `Validator: ${e}`), ...(result?.warnings ?? [])]
  // Tanda kepatuhan di diagram hanya untuk hasil yang masih sesuai dengan jawaban saat ini.
  const mappings = useMemo(
    () => new Map<string, NodeMapping>(compliance.report && !compliance.stale ? compliance.report.mappings.map((m) => [m.nodeId, m]) : []),
    [compliance.report, compliance.stale],
  )
  const flags = useMemo(
    () => new Map([...mappings].flatMap(([id, m]) => (m.status === 'patuh' ? [] : [[id, m.status] as const]))),
    [mappings],
  )
  const focusNode = (id: string) => {
    setSelectedRef(null)
    setSelectedNode(id)
    setTab('diagram')
  }

  const download = () => {
    const blob = new Blob([xml], { type: 'application/xml' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = fileName
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const focusQuestion = (qid: string) => {
    setFlashQ(qid)
    document.getElementById(`q-${qid}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    setTimeout(() => setFlashQ(null), 1400)
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-5 card p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="serif text-[36px] leading-[1.02]">{extraction.processName}</h1>
            <span className="mono-label rounded-[4px] bg-paper-2 px-2 py-1 text-muted">{extraction.kindLabel}</span>
          </div>
          <p className="mt-1 font-mono text-[12px] text-muted">
            Draf dari {extraction.fileName} · {extraction.segments.length} {extraction.kind === 'prosa' ? 'kalimat' : 'baris'} sumber · {extraction.model} ·{' '}
            {extraction.attempts} percobaan
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-x-6 gap-y-3 sm:grid-cols-6">
          <Stat label="Aktor" value={stats.actors} />
          <Stat label="Aktivitas" value={stats.tasks} />
          <Stat label="Gateway" value={stats.gateways} />
          <Stat label="Event" value={stats.events} />
          <Stat label="Tertelusur" value={stats.tracedPct} suffix="%" accent />
          <Stat label="Pertanyaan" value={openCount} warn={openCount > 0} />
        </dl>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button onClick={onRestart} className="btn btn-ghost">
            <RotateCcw size={15} aria-hidden="true" /> Dokumen lain
          </button>
          <button onClick={download} disabled={!xml} className="btn btn-primary">
            <Download size={15} aria-hidden="true" /> Ekspor .bpmn
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
        <SourcePanel
          extraction={extraction}
          graph={graph}
          activeRefs={activeRefs}
          selectedRef={selectedRef}
          onSelect={(r) => {
            setSelectedNode(null)
            setSelectedRef((cur) => (cur === r ? null : r))
          }}
        />

        <div className="min-w-0 space-y-5">
          {extraction.questions.length > 0 && (
            <QuestionsRow
              questions={extraction.questions}
              answers={answers}
              flash={flashQ}
              onAnswer={(qid, oid) => {
                setAnswers((a) => ({ ...a, [qid]: oid }))
                setSelectedNode(null)
                setSelectedRef(null)
              }}
              onUndo={(qid) =>
                setAnswers((a) => {
                  const next = { ...a }
                  delete next[qid]
                  return next
                })
              }
              onHover={(refs) => {
                setSelectedNode(null)
                setSelectedRef(refs?.[0] ?? null)
              }}
            />
          )}

          {notes.length > 0 && (
            <details className="rounded-[var(--radius-card)] border border-warn/40 bg-warn-soft/60 px-4 py-3">
              <summary className="flex cursor-pointer items-center gap-2 text-[13.5px] font-medium text-warn-ink">
                <AlertTriangle size={15} aria-hidden="true" /> {notes.length} catatan sebelum deploy
              </summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[12.5px] leading-snug text-warn-ink">
                {notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </details>
          )}

          {result && <LintPanel issues={result.lint} graph={graph} openQuestions={openCount} onFocus={focusNode} />}

          <section className="card" aria-label="Hasil">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-4 py-3">
              <JellyRadio
                items={[
                  { value: 'diagram', label: 'Diagram' },
                  { value: 'notasi', label: 'Notasi' },
                  { value: 'form', label: 'Form' },
                  { value: 'jabatan', label: 'Jabatan' },
                  { value: 'raci', label: 'RACI' },
                  { value: 'inspeksi', label: inspector.report ? `Inspeksi · ${inspector.report.findings.length}` : 'Inspeksi' },
                  { value: 'kepatuhan', label: flags.size ? `Kepatuhan · ${flags.size}` : 'Kepatuhan' },
                  { value: 'xml', label: 'BPMN XML' },
                ]}
                value={tab}
                onChange={(v) => setTab(v as Tab)}
                size="sm"
                chipColor="var(--color-paper-2)"
                activeColor="var(--color-graphite)"
                textColor="var(--color-ink-2)"
                activeTextColor="var(--color-on-graphite)"
                jelly={0.25}
                bounce={0.1}
                swell={0.06}
                barge={3}
                radius={6}
                ariaLabel="Tampilan hasil"
              />
              <div className="flex items-center gap-4">
                {compiling && (
                  <span className="flex items-center gap-1.5 font-mono text-[11px] text-muted">
                    <RefreshCw size={12} className="animate-spin" aria-hidden="true" /> mengompilasi
                  </span>
                )}
                <Legend />
              </div>
            </div>
            {compileError ? (
              <p className="p-5 text-[13.5px] text-warn-ink">Kompilasi gagal: {compileError}</p>
            ) : !result ? (
              <p className="p-5 text-[13.5px] text-muted">Mengompilasi draf…</p>
            ) : (
              <AnimatePresence mode="wait">
                <motion.div key={tab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                  {tab === 'diagram' && (
                    <DiagramPanel
                      graph={graph}
                      layout={layout}
                      extraction={extraction}
                      activeRefs={activeRefs}
                      selectedNode={selectedNode}
                      onSelectNode={(id) => {
                        setSelectedRef(null)
                        setSelectedNode(id)
                      }}
                      onSelectQuestion={focusQuestion}
                      flags={flags}
                      mappings={mappings}
                    />
                  )}
                  {tab === 'notasi' && <NotationTab graph={graph} />}
                  {tab === 'form' && <FormTab graph={graph} />}
                  {tab === 'jabatan' && <MappingTab orgRoles={extraction.orgRoles} graph={graph} />}
                  {tab === 'raci' && <RaciTab graph={graph} processName={extraction.processName} onFocusNode={focusNode} />}
                  {tab === 'inspeksi' && (
                    <InspectorTab
                      state={inspector}
                      graph={graph}
                      onFocusNode={focusNode}
                      onSelectRef={(r) => {
                        setSelectedNode(null)
                        setSelectedRef(r)
                      }}
                    />
                  )}
                  {tab === 'kepatuhan' && <ComplianceTab state={compliance} graph={graph} onFocusNode={focusNode} />}
                  {tab === 'xml' && <XmlTab xml={xml} fileName={fileName} onDownload={download} />}
                </motion.div>
              </AnimatePresence>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

function Stat({ label, value, suffix, accent, warn }: { label: string; value: number; suffix?: string; accent?: boolean; warn?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="mono-label text-muted">{label}</dt>
      <dd className={`serif text-[34px] leading-none tabular-nums ${warn ? 'text-warn-ink' : accent ? 'text-accent-strong' : 'text-ink'}`}>
        <CountUp to={value} duration={0.9} trigger="load" />
        {suffix}
      </dd>
    </div>
  )
}

function Legend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
      <li className="flex items-center gap-1.5">
        <span className="rounded-[3px] bg-accent-soft px-1 font-mono text-[10px] font-semibold text-accent-strong">S2</span> sumber
      </li>
      <li className="flex items-center gap-1.5">
        <span className="rounded-[3px] bg-ok-soft px-1 font-mono text-[10px] font-semibold text-ok">jawaban ✓</span> dari jawaban
      </li>
      <li className="flex items-center gap-1.5">
        <span className="inline-block h-3 w-5 rounded-[3px] border border-dashed border-warn bg-warn-soft" /> perlu jawaban
      </li>
    </ul>
  )
}

function SourcePanel({
  extraction,
  graph,
  activeRefs,
  selectedRef,
  onSelect,
}: {
  extraction: Extraction
  graph: Graph
  activeRefs: Set<Ref>
  selectedRef: Ref | null
  onSelect: (r: Ref) => void
}) {
  const derived = (r: Ref) => graph.nodes.filter((n) => n.refs.includes(r)).length
  return (
    <aside className="min-w-0 card xl:sticky xl:top-20 xl:self-start" aria-label="Sumber SOP">
      <div className="flex items-center justify-between border-b border-rule px-4 py-3">
        <h2 className="text-[15px] font-semibold">Sumber SOP</h2>
        <span className="mono-label text-muted">klik untuk menelusuri</span>
      </div>
      <ol className="max-h-[70vh] space-y-1.5 overflow-y-auto p-2.5 scroll-thin">
        {extraction.segments.map((seg) => {
          const on = activeRefs.has(seg.id)
          const count = derived(seg.id)
          return (
            <li key={seg.id}>
              <button
                onClick={() => onSelect(seg.id)}
                aria-pressed={selectedRef === seg.id}
                className={`w-full rounded-[8px] border px-3 py-2.5 text-left transition-colors duration-150 ${
                  on ? 'border-accent bg-accent-soft' : 'border-transparent hover:border-rule hover:bg-paper'
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className={`font-mono text-[11px] font-semibold ${on ? 'text-accent-strong' : 'text-muted'}`}>{seg.id}</span>
                  <span className={`font-mono text-[10.5px] ${count ? 'text-faint' : 'text-warn-ink'}`}>→ {count} elemen</span>
                </span>
                <span className={`mt-1 block text-[13.5px] leading-snug ${on ? 'text-ink' : 'text-ink-2'}`}>{seg.text}</span>
                {seg.actor && (
                  <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10.5px] text-muted">
                    <span>{seg.actor}</span>
                    {seg.waktu && <span>⏱ {seg.waktu}</span>}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ol>
    </aside>
  )
}

function QuestionsRow({
  questions,
  answers,
  flash,
  onAnswer,
  onUndo,
  onHover,
}: {
  questions: Question[]
  answers: Answers
  flash: string | null
  onAnswer: (qid: string, oid: string) => void
  onUndo: (qid: string) => void
  onHover: (refs: Ref[] | null) => void
}) {
  const open = questions.filter((q) => !answers[q.id]).length
  return (
    <section aria-label="Pertanyaan klarifikasi">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-[17px] font-semibold">{open > 0 ? `${open} hal tidak dijelaskan SOP` : 'Semua pertanyaan terjawab'}</h2>
        <span className="text-[13px] text-muted">{open > 0 ? 'Model tidak menebak. Jawaban Anda mengubah draf.' : 'Draf siap diekspor ke AlurKerja.'}</span>
      </div>
      <div className={`grid grid-cols-1 gap-3 ${questions.length > 2 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
        {questions.map((q, i) => {
          const chosen = answers[q.id]
          const opt = q.options.find((o) => o.id === chosen)
          return (
            <motion.article
              id={`q-${q.id}`}
              key={q.id}
              layout
              onMouseEnter={() => onHover(q.refs)}
              onMouseLeave={() => onHover(null)}
              animate={flash === q.id ? { scale: [1, 1.015, 1] } : { scale: 1 }}
              transition={{ duration: 0.5, ease }}
              className={`flex min-w-0 flex-col rounded-[var(--radius-card)] border p-4 shadow-soft ${
                opt ? 'border-rule bg-ok-soft/60' : flash === q.id ? 'border-warn bg-warn-soft' : 'border-rule bg-surface'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className={`rounded-[4px] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold ${opt ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn-ink'}`}>P{i + 1}</span>
                {q.refs.length > 0 && <span className="font-mono text-[10.5px] text-muted">dari {q.refs.join(', ')}</span>}
              </div>
              <p className="mt-2 text-[14.5px] leading-snug font-medium text-ink">{q.text}</p>
              <p className="mt-1.5 text-[12.5px] leading-snug text-muted">{q.why}</p>
              <div className="mt-auto pt-3">
                <AnimatePresence mode="wait" initial={false}>
                  {opt ? (
                    <motion.div
                      key="done"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      className="flex items-center justify-between gap-2 rounded-[var(--radius-ctl)] border border-rule bg-surface px-3 py-2"
                    >
                      <span className="flex min-w-0 items-center gap-2 text-[13px] text-ink">
                        <Check size={15} className="shrink-0 text-ok" aria-hidden="true" />
                        <span className="truncate">{opt.label}</span>
                      </span>
                      <button onClick={() => onUndo(q.id)} className="flex shrink-0 items-center gap-1 text-[12.5px] text-muted hover:text-ink">
                        <Undo2 size={13} aria-hidden="true" /> Batalkan
                      </button>
                    </motion.div>
                  ) : (
                    <motion.div key="opts" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="grid gap-2">
                      {q.options.map((o) => (
                        <button
                          key={o.id}
                          onClick={() => onAnswer(q.id, o.id)}
                          className="group rounded-[var(--radius-ctl)] border border-rule-2 bg-surface px-3 py-2 text-left transition-colors duration-150 hover:border-accent hover:bg-accent-soft"
                        >
                          <span className="block text-[13px] font-medium text-ink group-hover:text-accent-strong">{o.label}</span>
                          <span className="block text-[11.5px] text-muted">{o.hint}</span>
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.article>
          )
        })}
      </div>
    </section>
  )
}

function DiagramPanel({
  graph,
  layout,
  extraction,
  activeRefs,
  selectedNode,
  onSelectNode,
  onSelectQuestion,
  flags,
  mappings,
}: {
  graph: Graph
  layout: ReturnType<typeof layoutGraph>
  extraction: Extraction
  activeRefs: Set<Ref>
  selectedNode: string | null
  onSelectNode: (id: string | null) => void
  onSelectQuestion: (qid: string) => void
  flags: Map<string, Exclude<MappingStatus, 'patuh'>>
  mappings: Map<string, NodeMapping>
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(0.8)
  const [zoom, setZoom] = useState<number | null>(null)
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setFit(Math.min(1, (el.clientWidth - 8) / layout.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [layout.width])
  const z = zoom ?? Math.max(fit, 0.62)
  const node = selectedNode ? graph.nodes.find((n) => n.id === selectedNode) : undefined
  const host = node?.attachedTo ? graph.nodes.find((n) => n.id === node.attachedTo) : undefined
  const lane = node ? graph.lanes.find((l) => l.id === (host?.lane ?? node.lane)) : undefined
  const children = node?.children?.nodes.filter((c) => c.kind !== 'start' && c.kind !== 'end' && c.label) ?? []
  const mapping = node ? mappings.get(node.id) : undefined

  return (
    <div>
      <div className="flex items-center justify-end gap-1 border-b border-rule px-3 py-2">
        <button className="rounded-[var(--radius-ctl)] p-1.5 text-muted hover:bg-paper-2 hover:text-ink" onClick={() => setZoom(Math.max(0.4, +(z - 0.1).toFixed(2)))} aria-label="Perkecil">
          <Minus size={15} />
        </button>
        <span className="w-12 text-center font-mono text-[11.5px] text-muted tabular-nums">{Math.round(z * 100)}%</span>
        <button className="rounded-[var(--radius-ctl)] p-1.5 text-muted hover:bg-paper-2 hover:text-ink" onClick={() => setZoom(Math.min(1.4, +(z + 0.1).toFixed(2)))} aria-label="Perbesar">
          <Plus size={15} />
        </button>
        <button className="ml-1 flex items-center gap-1.5 rounded-[var(--radius-ctl)] px-2 py-1.5 text-[12px] text-muted hover:bg-paper-2 hover:text-ink" onClick={() => setZoom(fit)}>
          <Maximize2 size={13} /> Pas layar
        </button>
      </div>
      <div ref={boxRef} className="overflow-auto bg-paper p-1 scroll-thin" style={{ maxHeight: '68vh' }}>
        <Diagram
          graph={graph}
          layout={layout}
          processName={extraction.processName}
          activeRefs={activeRefs}
          selectedNode={selectedNode}
          onSelectNode={onSelectNode}
          onSelectQuestion={onSelectQuestion}
          flags={flags}
          zoom={z}
        />
      </div>
      <div className="min-h-[64px] border-t border-rule px-4 py-3">
        {node && node.kind !== 'placeholder' ? (
          <div className="flex flex-col gap-1.5 text-[13px] sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-6">
            <span className="font-display text-[15px] font-semibold text-ink">{node.label || '(tanpa nama)'}</span>
            <span className="rounded-[4px] bg-paper-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-2">{kindLabel(node)}</span>
            {lane && (
              <span className="text-muted">
                Lane <span className="text-ink-2">{lane.name}</span> → <span className="text-ink-2">{lane.role}</span>
              </span>
            )}
            <span className="text-muted">
              Sumber:{' '}
              {node.by ? (
                <span className="text-ok">jawaban analis</span>
              ) : node.refs.length ? (
                node.refs.map((r) => (
                  <span key={r} className="text-ink-2">
                    <span className="font-mono text-accent-strong">{r}</span> “{extraction.segments.find((s) => s.id === r)?.text}”{' '}
                  </span>
                ))
              ) : (
                <span className="text-faint">dibuat compiler</span>
              )}
            </span>
            {node.sla && <span className="text-muted">Waktu baku {node.sla}</span>}
            {node.timer && (
              <span className="text-muted">
                Timer <span className="font-mono text-ink-2">{node.timer.type} {node.timer.value}</span>
              </span>
            )}
            {node.calledElement && (
              <span className="text-muted">
                Memanggil <span className="font-mono text-ink-2">{node.calledElement}</span>
              </span>
            )}
            {node.dataState && <span className="text-muted">State [{node.dataState}]</span>}
            {children.length > 0 && (
              <span className="text-muted">
                Isi: <span className="text-ink-2">{children.map((c) => c.label).join(' → ')}</span>
              </span>
            )}
            {mapping && (
              <span className="text-muted">
                Kepatuhan:{' '}
                <span className={mapping.status === 'melanggar' ? 'font-medium text-bad-ink' : mapping.status === 'perhatian' ? 'font-medium text-warn-ink' : 'font-medium text-ok'}>
                  {mapping.status === 'perhatian' ? 'perlu perhatian' : mapping.status}
                </span>{' '}
                · <span className="text-ink-2">{mapping.clauses.map((c) => `${c.code} ${c.ref}`).join(', ')}</span>
              </span>
            )}
          </div>
        ) : (
          <p className="text-[13px] text-muted">Klik elemen diagram untuk melihat jenis notasi dan kalimat sumbernya. Kotak kuning menunggu jawaban Anda.</p>
        )}
      </div>
    </div>
  )
}

/** Temuan BPMN Linter (aturan https://bpmn.id/rules) atas XML yang akan diekspor. */
function LintPanel({ issues, graph, openQuestions, onFocus }: { issues: LintIssue[]; graph: Graph; openQuestions: number; onFocus: (id: string) => void }) {
  const errors = issues.filter((i) => i.severity === 'error').length
  const warns = issues.length - errors
  const labelOf = useMemo(() => {
    const m = new Map<string, string>()
    const add = (g: Graph) => {
      for (const n of g.nodes) {
        m.set(n.id, n.label || n.id)
        if (n.children) add(n.children)
      }
      for (const l of g.lanes) m.set(l.id, l.role || l.name)
      for (const p of g.pools) m.set(p.id, p.name)
    }
    add(graph)
    return m
  }, [graph])
  const focusable = (id: string) => graph.nodes.some((n) => n.id === id)

  if (!issues.length)
    return (
      <div className="flex items-center gap-2 rounded-[var(--radius-card)] border border-ok/40 bg-ok-soft px-4 py-3 text-[13.5px] font-medium text-ink">
        <ShieldCheck size={15} className="text-ok" aria-hidden="true" /> Lolos BPMN Linter · semua aturan aktif bpmn.id/rules terpenuhi
      </div>
    )

  return (
    <details className="rounded-[var(--radius-card)] border border-bad/30 bg-bad-soft/60 px-4 py-3" open={errors > 0 && openQuestions === 0}>
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-[13.5px] font-medium text-bad-ink">
        <CircleX size={15} aria-hidden="true" /> BPMN Linter · {errors} error · {warns} warning
        {openQuestions > 0 && <span className="font-normal text-muted">(sebagian bisa hilang setelah {openQuestions} pertanyaan dijawab)</span>}
      </summary>
      <ul className="mt-2 space-y-1.5 text-[12.5px] leading-snug">
        {issues.map((i, k) => {
          const rule = LINT_RULE_BY_ID.get(i.rule)
          const target = labelOf.get(i.elementId) ?? i.elementId
          return (
            <li key={`${i.rule}-${i.elementId}-${k}`} className="flex flex-wrap items-baseline gap-x-2">
              <span className={`mono-label rounded-[4px] px-1.5 py-0.5 ${i.severity === 'error' ? 'bg-bad/15 text-bad-ink' : 'bg-warn/15 text-warn-ink'}`}>{i.severity === 'error' ? 'Error' : 'Warning'}</span>
              <a href={lintRuleUrl(i.rule)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-ink underline-offset-2 hover:underline">
                {rule?.title ?? i.rule} <ExternalLink size={11} aria-hidden="true" />
              </a>
              {focusable(i.elementId) ? (
                <button type="button" onClick={() => onFocus(i.elementId)} className="text-accent-strong underline-offset-2 hover:underline">
                  {target}
                </button>
              ) : (
                <span className="text-muted">{target}</span>
              )}
              <span className="basis-full text-ink-2">{i.message}</span>
            </li>
          )
        })}
      </ul>
    </details>
  )
}

import { AnimatePresence, motion } from 'motion/react'
import { Briefcase, Check, CircleCheck, Gauge, LoaderCircle, Lock, Maximize2, Minus, OctagonX, Package, Plus, RotateCcw, Scale, Send, ShieldAlert, Undo2, UsersRound } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import JellyRadio from '../rb/JellyRadio'
import Diagram from '../Diagram'
import { buildGraph, graphStats, type Answers } from '../../lib/graph'
import { layoutGraph } from '@shared/layout'
import { toBpmnXml, varName } from '@shared/bpmn'
import type { Answers as ServerAnswers, CompileResult, Extraction } from '@shared/api'
import { classifyPdp, compile, completeArtifacts, updateSopDoc } from '../../lib/api'
import { computeSummary, upsertSop } from '../../lib/sops'
import { useCompliance } from '../../lib/useCompliance'
import { useInspector } from '../../lib/useInspector'
import { complianceToFindings, inspectorToFindings } from '../../lib/audit'
import { answersKey } from '@shared/compliance'
import { preflight } from '../../lib/preflight'
import { DEMO_ORG } from '../../data/alurkerja'
import { useAk } from '../../lib/ak'
import { withDecisions, type Decision, type Decisions, type Finding } from '../../lib/controls'
import { classifyField, notPersonal, pdpMap, type PdpTags } from '../../lib/controls/pdp'
import { formFields } from '@shared/bpmn'
import { traceMatrix, type LogEvent } from '../../lib/evidence'
import { branchCoverage, testPaths } from '../../lib/testcases'
import type { Graph, Question, Ref, Scenario } from '@shared/types'
import type { SopDeployed } from '@shared/sop'
import EvidenceDrawer from './EvidenceDrawer'
import RaciTab from './RaciTab'
import SendDialog from './SendDialog'
import { FormTab, MappingTab, ScenarioTab, TraceTab, XmlTab } from './Tabs'

const ease = [0.16, 1, 0.3, 1] as const
type Tab = 'diagram' | 'form' | 'jabatan' | 'raci' | 'skenario' | 'jejak' | 'xml'

export default function Review({
  scenario,
  extraction: initial,
  onRestart,
  sopId,
  initialAnswers,
  initialDecisions,
  initialDeployed,
}: {
  scenario: Scenario
  extraction?: Extraction
  onRestart: () => void
  sopId?: string
  initialAnswers?: Answers
  initialDecisions?: Decisions
  initialDeployed?: SopDeployed | null
}) {
  const [extraction, setExtraction] = useState(initial)
  useEffect(() => {
    if (!initial?.artifactsPending) return
    const c = new AbortController()
    completeArtifacts(initial, c.signal)
      .then((r) => setExtraction({ ...initial, draft: r.draft, errors: r.errors, artifactsPending: false }))
      .catch(() => !c.signal.aborted && setExtraction({ ...initial, artifactsPending: false }))
    return () => c.abort()
  }, [initial])
  const completing = !!extraction?.artifactsPending
  const [answers, setAnswers] = useState<Answers>(() => initialAnswers ?? {})
  const [selectedRef, setSelectedRef] = useState<Ref | null>(null)
  const [selectedNode, setSelectedNode] = useState<string | null>(null)
  const [flashQ, setFlashQ] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('diagram')
  const [saved, setSaved] = useState<string | null>(null)

  const [decisions, setDecisions] = useState<Decisions>(() => initialDecisions ?? {})
  const [focusF, setFocusF] = useState<string | null>(null)
  const [events, setEvents] = useState<LogEvent[]>(() => [
    { type: 'ekstraksi', ref: scenario.fileName, label: `Draf dari ${scenario.fileName}`, at: new Date().toISOString() },
  ])
  const [drawer, setDrawer] = useState(false)
  const [sending, setSending] = useState(false)
  const log = (e: Omit<LogEvent, 'at'>) => setEvents((x) => [...x, { ...e, at: new Date().toISOString() }])
  const qLabel = (qid: string) => `P${scenario.questions.findIndex((q) => q.id === qid) + 1}`

  const ak = useAk()
  const org = ak.org ?? DEMO_ORG
  const compliance = useCompliance(extraction, answers as ServerAnswers)
  const inspector = useInspector(extraction, answers as ServerAnswers)
  const auditOn = !!extraction && !completing && ak.connected
  const auditKey = answersKey(answers as ServerAnswers)
  const tried = useRef<{ reg: string | null; insp: string | null }>({ reg: null, insp: null })
  const { regs: regList, running: regRunning, run: runCompliance } = compliance
  const { running: inspRunning, run: runInspector } = inspector
  useEffect(() => {
    if (!auditOn || !regList || regRunning || tried.current.reg === auditKey) return
    const t = setTimeout(
      () => {
        tried.current.reg = auditKey
        void runCompliance()
      },
      tried.current.reg === null ? 0 : 4000,
    )
    return () => clearTimeout(t)
  }, [auditOn, auditKey, regList, regRunning, runCompliance])
  useEffect(() => {
    if (!auditOn || inspRunning || tried.current.insp === auditKey) return
    const t = setTimeout(
      () => {
        tried.current.insp = auditKey
        void runInspector()
      },
      tried.current.insp === null ? 0 : 4000,
    )
    return () => clearTimeout(t)
  }, [auditOn, auditKey, inspRunning, runInspector])
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!regRunning && !inspRunning) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [regRunning, inspRunning])
  const progressText = (stages: Record<string, { status: string }>, startedAt: number | null, idle: string) => {
    const stage = Object.entries(stages).filter(([, st]) => st.status === 'running').at(-1)?.[0] ?? idle
    const sec = startedAt ? Math.max(0, Math.round((now - startedAt) / 1000)) : 0
    return `${stage} · ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
  }
  const regFindings = useMemo(() => (compliance.report ? complianceToFindings(compliance.report) : []), [compliance.report])
  const inspFindings = useMemo(() => (inspector.report ? inspectorToFindings(inspector.report) : []), [inspector.report])
  const extraOpen = useMemo(() => [...regFindings, ...inspFindings].filter((f) => !decisions[f.id]), [regFindings, inspFindings, decisions])
  const extraDecided = useMemo(
    () => [...regFindings, ...inspFindings].filter((f) => decisions[f.id]).map((f) => ({ finding: f, decision: decisions[f.id] })),
    [regFindings, inspFindings, decisions],
  )
  const regBlocking = useMemo(() => extraOpen.filter((f) => f.checker === 'reg' && f.level === 'block'), [extraOpen])
  const local = useMemo(() => (extraction ? scenario.graph : buildGraph(scenario, answers)), [extraction, scenario, answers])
  const [remote, setRemote] = useState<{ r: CompileResult; answers: Answers } | null>(null)
  const [compileError, setCompileError] = useState<string | null>(null)
  useEffect(() => {
    if (!extraction) return
    const c = new AbortController()
    compile(extraction, answers as ServerAnswers, c.signal)
      .then((r) => {
        setRemote({ r, answers })
        setCompileError(null)
      })
      .catch((e: unknown) => !c.signal.aborted && setCompileError(e instanceof Error ? e.message : String(e)))
    return () => c.abort()
  }, [extraction, answers])
  const base = remote?.r.graph ?? local
  const [pdpTags, setPdpTags] = useState<PdpTags>(() => new Map())
  const lastSaved = useRef(JSON.stringify({ a: initialAnswers ?? {}, d: initialDecisions ?? {}, x: [] }))
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [saveError, setSaveError] = useState<{ message: string; retry: boolean } | null>(null)
  // Satu PATCH dalam satu waktu; isi yang ditolak server (4xx) tidak dikirim ulang, gangguan sementara dicoba ulang dengan jeda bertambah, maks. 5 kali.
  const attempt = useRef<{ key: string; inflight: boolean; tries: number; nextAt: number } | null>(null)
  // Tab yang tidak mengubah jawaban/keputusan hanya memperbarui ringkasan, supaya tidak menimpa perubahan dari tab lain.
  const ownAD = useRef(JSON.stringify({ a: initialAnswers ?? {}, d: initialDecisions ?? {} }))
  const [retryTick, setRetryTick] = useState(0)
  useEffect(() => {
    if (!sopId || !extraction || !remote || remote.answers !== answers) return
    const key = JSON.stringify({ a: answers, d: decisions, x: regBlocking.map((f) => f.id) })
    if (key === lastSaved.current) return
    const a = attempt.current
    if (a?.inflight || (a?.key === key && Date.now() < a.nextAt)) return
    const tries = a?.key === key ? a.tries : 0
    const t = setTimeout(() => {
      attempt.current = { key, inflight: true, tries, nextAt: 0 }
      setSaveState('saving')
      const ad = JSON.stringify({ a: answers, d: decisions })
      const summary = computeSummary(scenario, remote.r.graph, answers, decisions, org, pdpTags, regBlocking)
      updateSopDoc(sopId, ad === ownAD.current ? { summary } : { answers, decisions, summary })
        .then((item) => {
          lastSaved.current = key
          ownAD.current = ad
          attempt.current = null
          upsertSop(item)
          setSaveError(null)
          setSaveState('saved')
        })
        .catch((e: unknown) => {
          const status = (e as { status?: number }).status ?? 0
          const retry = !(status >= 400 && status < 500 && ![401, 408, 429].includes(status)) && tries < 4
          const wait = 5000 * 2 ** tries
          attempt.current = { key, inflight: false, tries: tries + 1, nextAt: retry ? Date.now() + wait : Infinity }
          setSaveError({ message: e instanceof Error ? e.message : String(e), retry })
          setSaveState('error')
          if (retry) setTimeout(() => setRetryTick((n) => n + 1), wait)
        })
    }, 600)
    return () => clearTimeout(t)
  }, [sopId, extraction, remote, answers, decisions, scenario, org, pdpTags, regBlocking, saveState, retryTick])
  const [deployed, setDeployed] = useState(initialDeployed ?? null)
  const recordDeploy = (d: { processKey: string; driveId: number }) => {
    const next: SopDeployed = { ...d, env: 'TEST', at: new Date().toISOString() }
    setDeployed(next)
    if (!sopId) return
    updateSopDoc(sopId, { deployed: next })
      .then(upsertSop)
      .catch(() => setSaveState('error'))
  }
  const asked = useRef(new Set<string>())
  useEffect(() => {
    if (!ak.connected) return
    const fields = [...new Map(base.nodes.flatMap((n) => formFields(n)).map((f) => [f.name, f])).values()].filter(
      (f) => !asked.current.has(f.name) && !classifyField(f) && !notPersonal(f),
    )
    if (!fields.length) return
    fields.forEach((f) => asked.current.add(f.name))
    classifyPdp(fields.map((f) => f.label))
      .then((tags) =>
        setPdpTags((m) => {
          const next = new Map(m)
          fields.forEach((f, i) => tags[i] && next.set(f.name, tags[i]!))
          return next
        }),
      )
      .catch(() => {})
  }, [base, ak.connected])
  const ctl = useMemo(() => withDecisions(scenario, base, decisions, pdpTags, org), [scenario, base, decisions, pdpTags, org])
  const jabOpen = ctl.open.filter((f) => f.checker === 'jabatan').length
  const ctlOpen = ctl.open.length - jabOpen
  const ctlDecided = ctl.decided.filter((d) => d.finding.checker !== 'jabatan').length
  const graph = ctl.graph
  const openAll = useMemo(() => [...ctl.open, ...extraOpen], [ctl, extraOpen])
  const decidedAll = useMemo(() => [...ctl.decided, ...extraDecided], [ctl, extraDecided])
  const flagged = useMemo(() => new Set(openAll.flatMap((f) => f.nodes)), [openAll])
  const layout = useMemo(() => layoutGraph(graph), [graph])
  const stats = graphStats(graph)
  const xml = useMemo(
    () =>
      toBpmnXml(
        { id: scenario.id, processName: scenario.processName, segments: scenario.segments, questions: scenario.questions, fileName: scenario.fileName, identity: scenario.identity, org },
        graph,
      ),
    [scenario, graph, org],
  )
  const issues = useMemo(() => preflight(scenario, graph, org), [scenario, graph, org])
  const contractErrors = issues.filter((i) => i.level === 'error' && !i.code).length
  const logicErrors = issues.filter((i) => i.level === 'error' && i.code === 'logic').length
  const openPaths = graph.nodes.filter((n) => n.kind === 'placeholder').length
  const paths = useMemo(() => testPaths(graph), [graph])
  const coverage = branchCoverage(graph, paths)
  const pdpRows = useMemo(() => pdpMap(graph, pdpTags), [graph, pdpTags])
  const trace = useMemo(() => traceMatrix(scenario, graph, answers, ctl.decided), [scenario, graph, answers, ctl.decided])
  const pending = contractErrors + openPaths + logicErrors + ctl.open.length + regBlocking.length
  const toQueue = () => document.getElementById('antrean')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  const fileName = `${scenario.id === 'kredit' ? 'pengajuan-kredit' : scenario.id === 'sop-ap' ? 'penerbitan-surat-keterangan' : varName(scenario.processName).replace(/_/g, '-')}.bpmn`
  const focusNode = (id: string) => {
    setTab('diagram')
    setSelectedRef(null)
    setSelectedNode(id)
  }

  const node = selectedNode ? graph.nodes.find((n) => n.id === selectedNode) : undefined
  const focused = openAll.find((f) => f.id === focusF)
  const activeRefs = useMemo(
    () => new Set<Ref>(selectedRef ? [selectedRef] : focused ? focused.refs : (node?.refs ?? [])),
    [selectedRef, focused, node],
  )
  const regOpen = extraOpen.filter((f) => f.checker === 'reg').length
  const inspOpen = extraOpen.filter((f) => f.checker === 'insp').length
  const regCount = compliance.selected.size
  const complianceGate = (): Gate => {
    const base = { id: 'kepatuhan', label: 'Kepatuhan' }
    if (!ak.connected && !compliance.report) return { ...base, status: 'warn', detail: 'Masuk dengan AlurKerja untuk memeriksa' }
    if (compliance.running) return { ...base, status: 'run', detail: progressText(compliance.stages, compliance.startedAt, `Memeriksa ${regCount} regulasi`), onClick: toQueue }
    if (compliance.error && !compliance.report) return { ...base, status: 'warn', detail: 'Belum diperiksa · klik untuk ulang', onClick: () => void compliance.run() }
    if (!compliance.report) return { ...base, status: 'run', detail: completing ? 'Menunggu data lengkap…' : 'Menyiapkan pemeriksaan…' }
    if (regOpen) return { ...base, status: 'warn', detail: `${regOpen} perlu keputusan · ${regCount} regulasi`, onClick: toQueue }
    return { ...base, status: 'ok', detail: `${regFindings.length ? `${regFindings.length} diputuskan` : 'Tidak ada temuan'} · ${regCount} regulasi`, onClick: toQueue }
  }
  const efficiencyGate = (): Gate => {
    const base = { id: 'efisiensi', label: 'Efisiensi SOP' }
    if (!ak.connected && !inspector.report) return { ...base, status: 'warn', detail: 'Masuk dengan AlurKerja untuk memeriksa' }
    if (inspector.running) return { ...base, status: 'run', detail: progressText(inspector.stages, inspector.startedAt, 'Mencari langkah ganda'), onClick: toQueue }
    if (inspector.error && !inspector.report) return { ...base, status: 'warn', detail: 'Belum diperiksa · klik untuk ulang', onClick: () => void inspector.run() }
    if (!inspector.report) return { ...base, status: 'run', detail: completing ? 'Menunggu data lengkap…' : 'Menyiapkan pemeriksaan…' }
    const p = inspector.report.potential
    if (inspOpen) return { ...base, status: 'warn', detail: `${inspOpen} saran${p.steps ? ` · hemat ${p.steps} langkah` : ''}`, onClick: toQueue }
    return { ...base, status: 'ok', detail: inspFindings.length ? `${inspFindings.length} diputuskan` : 'Tidak ada pemborosan', onClick: toQueue }
  }
  const gates: Gate[] = [
    {
      id: 'kontrak',
      label: 'Kontrak AlurKerja',
      status: contractErrors || jabOpen ? 'bad' : 'ok',
      detail: jabOpen ? `${jabOpen} lane perlu jabatan${contractErrors ? ` · ${contractErrors} lain` : ''}` : contractErrors ? `${contractErrors} masalah` : 'Lolos · 0 error',
      onClick: jabOpen ? toQueue : () => setTab('xml'),
    },
    {
      id: 'logika',
      label: 'Logika alur',
      status: openPaths || logicErrors ? 'bad' : 'ok',
      detail: openPaths ? `${openPaths} jalur belum berakhir` : logicErrors ? `${logicErrors} masalah logika` : 'Semua jalur berakhir',
      onClick: toQueue,
    },
    {
      id: 'kendali',
      label: 'Kendali',
      status: ctlOpen ? 'warn' : 'ok',
      detail: ctlOpen ? `${ctlOpen} perlu keputusan` : ctlDecided ? `${ctlDecided} sudah diputuskan` : 'Tidak ada temuan',
      onClick: toQueue,
    },
    ...(extraction ? [complianceGate(), efficiencyGate()] : []),
    {
      id: 'skenario',
      label: 'Skenario uji',
      status: openPaths ? 'warn' : 'ok',
      detail: openPaths ? `${paths.length} jalur · menunggu jawaban` : `${paths.length} jalur · ${coverage}% cabang`,
      onClick: () => setTab('skenario'),
    },
  ]

  const send = () => setSending(true)

  const download = () => {
    const blob = new Blob([xml], { type: 'application/xml' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = fileName
    a.click()
    URL.revokeObjectURL(a.href)
    setSaved(fileName)
    setTimeout(() => setSaved(null), 2800)
  }

  const focusQuestion = (qid: string) => {
    setFlashQ(qid)
    document.getElementById(`q-${qid}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    setTimeout(() => setFlashQ(null), 1400)
  }

  return (
    <div className="space-y-5">
      <div className="space-y-4">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-[26px] leading-tight font-extrabold tracking-[-0.03em]">{scenario.processName}</h1>
              {completing ? (
                <span className="rounded-full bg-paper-2 px-2.5 py-1 text-[12px] font-bold text-ink-2">Melengkapi data…</span>
              ) : pending > 0 ? (
                <span className="flex items-center gap-1.5 rounded-full bg-bad-soft px-2.5 py-1 text-[12px] font-bold text-bad-ink">
                  <OctagonX size={13} aria-hidden="true" /> Diblokir · {pending} hal
                </span>
              ) : (
                <span className="flex items-center gap-1.5 rounded-full bg-ok-soft px-2.5 py-1 text-[12px] font-bold text-ok">
                  <CircleCheck size={13} aria-hidden="true" /> {deployed ? `Terdeploy di ${deployed.env}` : 'Siap dikirim'}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {[scenario.kindLabel, scenario.fileName, `${stats.actors} aktor`, `${stats.tasks} task`, `${stats.gateways} gateway`, `${stats.fields} field`, `${stats.tracedPct}% tertelusur`].map((m) => (
                <span key={m} className="rounded-[8px] border border-rule bg-surface px-2.5 py-1 font-mono text-[11px] text-ink-2">
                  {m}
                </span>
              ))}
              {sopId && (
                <span role="status" className="text-[11.5px] text-muted">
                  {saveState === 'saving' ? 'Menyimpan…' : saveState === 'saved' ? 'Tersimpan di SOP Perusahaan' : saveState === 'error' ? `Gagal menyimpan: ${saveError?.message ?? 'galat'}${saveError?.retry ? ' · dicoba lagi otomatis' : ' · disimpan lagi saat ada perubahan'}` : 'Tersimpan di SOP Perusahaan'}
                </span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-1.5 xl:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={onRestart} className="btn btn-line">
                <RotateCcw size={15} aria-hidden="true" /> Dokumen lain
              </button>
              <button onClick={() => setDrawer(true)} className="btn btn-line">
                <Package size={15} aria-hidden="true" /> Paket bukti
              </button>
              <button onClick={send} disabled={pending > 0 || completing} className="btn btn-accent">
                {pending > 0 ? <Lock size={15} aria-hidden="true" /> : <Send size={15} aria-hidden="true" />} Kirim ke AlurKerja
              </button>
            </div>
            <p className="text-[12px] text-muted">
              {ak.org ? `Jabatan dari ${ak.org.organizationName} (AlurKerja)` : 'Jabatan dari data contoh'}
              {compileError && <span className="text-bad"> · kompilasi gagal: {compileError}</span>}
            </p>
          </div>
        </div>
        {pending > 0 && !completing && (
          <div role="status" className="flex flex-col gap-2 rounded-[14px] border border-[oklch(85%_0.06_25)] bg-bad-soft px-4 py-3 text-[13px] text-bad-ink sm:flex-row sm:items-center">
            <OctagonX size={18} className="shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 font-semibold">
              {[
                jabOpen && `${jabOpen} lane belum punya jabatan AlurKerja`,
                contractErrors && `${contractErrors} masalah kontrak AlurKerja`,
                openPaths && `${openPaths} pertanyaan belum dijawab`,
                logicErrors && `${logicErrors} masalah logika alur`,
                ctlOpen && `${ctlOpen} temuan kendali perlu keputusan`,
                regBlocking.length && `${regBlocking.length} temuan kepatuhan perlu keputusan`,
              ]
                .filter(Boolean)
                .join(' · ')}{' '}
              menahan pengiriman ke AlurKerja.
            </span>
            <button onClick={toQueue} className="shrink-0 text-[12.5px] font-bold underline underline-offset-2">
              Lihat antrean keputusan
            </button>
          </div>
        )}
        <GateBar gates={gates} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,260px)_minmax(0,1fr)_minmax(0,360px)]">
        <SourcePanel
          scenario={scenario}
          graph={graph}
          activeRefs={activeRefs}
          selectedRef={selectedRef}
          onSelect={(r) => {
            setSelectedNode(null)
            setSelectedRef((cur) => (cur === r ? null : r))
          }}
        />

          <section className="card min-w-0 xl:self-start" aria-label="Hasil">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-4 py-3">
              <JellyRadio
                items={[
                  { value: 'diagram', label: 'Diagram' },
                  { value: 'form', label: 'Form & data pribadi' },
                  { value: 'jabatan', label: 'Jabatan' },
                  { value: 'raci', label: 'RACI' },
                  { value: 'skenario', label: `Skenario uji · ${paths.length}` },
                  { value: 'jejak', label: 'Jejak' },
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
              <Legend />
            </div>

            <AnimatePresence mode="wait">
              <motion.div key={tab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                {tab === 'diagram' && (
                  <DiagramPanel
                    graph={graph}
                    flagged={flagged}
                    layout={layout}
                    scenario={scenario}
                    activeRefs={activeRefs}
                    selectedNode={selectedNode}
                    onSelectNode={(id) => {
                      setSelectedRef(null)
                      setSelectedNode(id)
                    }}
                    onSelectQuestion={focusQuestion}
                  />
                )}
                {tab === 'form' && <FormTab graph={graph} scenario={scenario} pdpTags={pdpTags} />}
                {tab === 'jabatan' && <MappingTab scenario={scenario} graph={graph} />}
                {tab === 'skenario' && <ScenarioTab scenario={scenario} paths={paths} coverage={coverage} />}
                {tab === 'raci' && <RaciTab graph={graph} processName={scenario.processName} onFocusNode={focusNode} />}
                {tab === 'jejak' && <TraceTab scenario={scenario} rows={trace} />}
                {tab === 'xml' && <XmlTab xml={xml} fileName={fileName} onDownload={download} issues={issues} />}
              </motion.div>
            </AnimatePresence>
          </section>

        <DecisionQueue
          scenario={scenario}
          answers={answers}
          flash={flashQ}
          findings={openAll}
          decided={decidedAll}
          focus={focusF}
          onFocus={setFocusF}
          onAnswer={(qid, oid) => {
            const q = scenario.questions.find((x) => x.id === qid)!
            log({ type: 'jawab', ref: qLabel(qid), label: `${q.text} → ${q.options.find((o) => o.id === oid)?.label}` })
            setAnswers((a) => ({ ...a, [qid]: oid }))
            setSelectedNode(null)
            setSelectedRef(null)
          }}
          onUndo={(qid) => {
            log({ type: 'batal-jawab', ref: qLabel(qid), label: scenario.questions.find((x) => x.id === qid)!.text })
            setAnswers((a) => {
              const next = { ...a }
              delete next[qid]
              return next
            })
          }}
          onHover={(refs) => {
            setSelectedNode(null)
            setSelectedRef(refs?.[0] ?? null)
          }}
          onDecide={(id, d) => {
            const f = openAll.find((x) => x.id === id)
            log({ type: 'putus', ref: f?.rule ?? id, label: `${f?.title} → ${f?.options.find((o) => o.id === d.option)?.label}`, reason: d.reason })
            setDecisions((x) => ({ ...x, [id]: d }))
            setFocusF(null)
          }}
          onUndoDecision={(id) => {
            const f = decidedAll.find((x) => x.finding.id === id)?.finding
            log({ type: 'batal-putus', ref: f?.rule ?? id, label: f?.title ?? id })
            setDecisions((x) => {
              const next = { ...x }
              delete next[id]
              return next
            })
          }}
        />
      </div>
      <AnimatePresence>
        {saved && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.35, ease }}
            role="status"
            className="fixed right-6 bottom-6 z-50 flex items-center gap-3 rounded-full bg-ink py-3 pr-5 pl-4 text-[14px] text-accent-ink shadow-float"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ok text-accent-ink">
              <Check size={14} aria-hidden="true" />
            </span>
            {saved} diunduh, siap diunggah ke AlurKerja Studio
          </motion.div>
        )}
      </AnimatePresence>
      <SendDialog open={sending} onClose={() => setSending(false)} scenario={scenario} graph={graph} fileName={fileName} ak={ak} onDeployed={recordDeploy} />
      <EvidenceDrawer
        open={drawer}
        onClose={() => setDrawer(false)}
        scenario={scenario}
        graph={graph}
        xml={xml}
        fileName={fileName}
        events={events}
        trace={trace}
        paths={paths}
        pdp={pdpRows}
        pending={pending}
        onDownloadBpmn={download}
      />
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
        <span className="rounded-[3px] bg-ok-soft px-1 font-mono text-[10px] font-semibold text-ok">P1 ✓</span> dari jawaban
      </li>
      <li className="flex items-center gap-1.5">
        <span className="inline-block h-3 w-5 rounded-[3px] border border-dashed border-warn bg-warn-soft" /> perlu jawaban
      </li>
      <li className="flex items-center gap-1.5">
        <span className="inline-block h-3 w-5 rounded-[3px] border-2 border-warn bg-warn-soft" /> temuan kendali
      </li>
    </ul>
  )
}

function SourcePanel({
  scenario,
  graph,
  activeRefs,
  selectedRef,
  onSelect,
}: {
  scenario: Scenario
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
        {scenario.segments.map((seg) => {
          const on = activeRefs.has(seg.id)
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
                  <span className="font-mono text-[10.5px] text-faint">→ {derived(seg.id)} elemen</span>
                </span>
                <span className={`mt-1 block text-[13.5px] leading-snug ${on ? 'text-ink' : 'text-ink-2'}`}>{seg.text}</span>
                {seg.actor && (
                  <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10.5px] text-muted">
                    <span>{seg.actor}</span>
                    <span>⏱ {seg.waktu}</span>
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
  stacked,
  onAnswer,
  onUndo,
  onHover,
}: {
  stacked?: boolean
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
      <div className={`mb-3 flex items-baseline justify-between gap-3 ${stacked ? 'hidden' : ''}`}>
        <h2 className="text-[17px] font-semibold">
          {open > 0 ? `${open} hal tidak dijelaskan SOP` : 'Semua pertanyaan terjawab'}
        </h2>
        <span className="text-[13px] text-muted">{open > 0 ? 'Model tidak menebak. Jawaban Anda mengubah draf.' : 'Draf siap diekspor ke AlurKerja.'}</span>
      </div>
      <div className={`grid grid-cols-1 gap-3 ${stacked ? '' : questions.length > 2 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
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
                <span className={`rounded-[4px] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold ${opt ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn-ink'}`}>
                  P{i + 1}
                </span>
                <span className="font-mono text-[10.5px] text-muted">dari {q.refs.join(', ')}</span>
                {stacked && !opt && <span className="ml-auto rounded-[4px] bg-bad-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-bad">MEMBLOKIR DEPLOY</span>}
              </div>
              <p className="mt-2 text-[14.5px] leading-snug font-medium text-ink">{q.text}</p>
              {!(stacked && opt) && <p className="mt-1.5 text-[12.5px] leading-snug text-muted">{q.why}</p>}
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
  flagged,
  layout,
  scenario,
  activeRefs,
  selectedNode,
  onSelectNode,
  onSelectQuestion,
}: {
  graph: Graph
  flagged: Set<string>
  layout: ReturnType<typeof layoutGraph>
  scenario: Scenario
  activeRefs: Set<Ref>
  selectedNode: string | null
  onSelectNode: (id: string | null) => void
  onSelectQuestion: (qid: string) => void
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
  const lane = node ? graph.lanes.find((l) => l.id === node.lane) : undefined

  return (
    <div>
      <div className="flex items-center justify-end gap-1 border-b border-rule px-3 py-2">
        <button className="rounded-[var(--radius-ctl)] p-1.5 text-muted hover:bg-paper-2 hover:text-ink" onClick={() => setZoom(Math.max(0.5, +(z - 0.1).toFixed(2)))} aria-label="Perkecil">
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
          processName={scenario.processName}
          activeRefs={activeRefs}
          selectedNode={selectedNode}
          onSelectNode={onSelectNode}
          onSelectQuestion={onSelectQuestion}
          zoom={z}
          flagged={flagged}
        />
      </div>
      <div className="min-h-[64px] border-t border-rule px-4 py-3">
        {node && node.kind !== 'placeholder' ? (
          <div className="flex flex-col gap-1.5 text-[13px] sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-6">
            <span className="font-display text-[15px] font-semibold text-ink">{node.label}</span>
            <span className="text-muted">
              Lane <span className="text-ink-2">{lane?.name}</span> → <span className="text-ink-2">{lane?.role}</span>
            </span>
            <span className="text-muted">
              Sumber:{' '}
              {node.by ? (
                <span className="text-ok">jawaban analis ({node.by.toUpperCase().replace('Q', 'P')})</span>
              ) : (
                node.refs.map((r) => (
                  <span key={r} className="text-ink-2">
                    <span className="font-mono text-accent-strong">{r}</span> “{scenario.segments.find((s) => s.id === r)?.text}”{' '}
                  </span>
                ))
              )}
            </span>
            {node.sla && <span className="text-muted">Waktu baku {node.sla}</span>}
          </div>
        ) : (
          <p className="text-[13px] text-muted">Klik elemen diagram untuk melihat kalimat sumbernya. Kotak kuning menunggu jawaban Anda.</p>
        )}
      </div>
    </div>
  )
}

type GateStatus = 'ok' | 'warn' | 'bad' | 'run'
interface Gate {
  id: string
  label: string
  status: GateStatus
  detail: string
  onClick?: () => void
}
const GATE_TONE: Record<GateStatus, { Icon: typeof CircleCheck; bg: string; fg: string; border: string }> = {
  ok: { Icon: CircleCheck, bg: 'bg-ok-soft', fg: 'text-ok', border: 'border-rule' },
  warn: { Icon: ShieldAlert, bg: 'bg-warn-soft', fg: 'text-warn-ink', border: 'border-rule' },
  bad: { Icon: OctagonX, bg: 'bg-bad-soft', fg: 'text-bad', border: 'border-bad' },
  run: { Icon: LoaderCircle, bg: 'bg-paper-2', fg: 'text-muted', border: 'border-rule' },
}

function GateBar({ gates }: { gates: Gate[] }) {
  return (
    <ol className={`grid gap-3 sm:grid-cols-2 ${gates.length > 4 ? 'lg:grid-cols-3 2xl:grid-cols-6' : 'xl:grid-cols-4'}`} aria-label="Gerbang">
      {gates.map((g) => {
        const t = GATE_TONE[g.status]
        return (
          <li key={g.id}>
            <button onClick={g.onClick} className={`flex w-full items-center gap-3 rounded-[16px] border ${t.border} bg-surface px-4 py-3.5 text-left transition-colors duration-150 hover:bg-paper`}>
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] ${t.bg}`}>
                <t.Icon size={17} className={`${t.fg} ${g.status === 'run' ? 'animate-spin' : ''}`} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-bold text-ink">{g.label}</span>
                <span className={`block truncate text-[11.5px] ${g.status === 'ok' ? 'text-muted' : t.fg}`}>{g.detail}</span>
              </span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

function QueueSection({ label, count, tone, children }: { label: string; count: number; tone: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className={`mb-2 flex items-center gap-2 px-1 font-mono text-[10.5px] font-semibold tracking-[0.08em] uppercase ${tone}`}>
        {label}
        <span className="rounded-[4px] bg-paper-2 px-1.5 py-0.5 text-muted">{count}</span>
      </h3>
      <div className="space-y-2">{children}</div>
    </section>
  )
}

function DecisionQueue({
  scenario,
  answers,
  flash,
  findings,
  decided,
  focus,
  onFocus,
  onAnswer,
  onUndo,
  onHover,
  onDecide,
  onUndoDecision,
}: {
  scenario: Scenario
  answers: Answers
  flash: string | null
  findings: Finding[]
  decided: { finding: Finding; decision: Decision }[]
  focus: string | null
  onFocus: (id: string | null) => void
  onAnswer: (qid: string, oid: string) => void
  onUndo: (qid: string) => void
  onHover: (refs: Ref[] | null) => void
  onDecide: (id: string, d: Decision) => void
  onUndoDecision: (id: string) => void
}) {
  const answered = scenario.questions.filter((q) => answers[q.id]).length
  const total = scenario.questions.length + findings.length + decided.length
  const done = answered + decided.length
  return (
    <aside id="antrean" className="card min-w-0 xl:sticky xl:top-20 xl:self-start" aria-label="Antrean keputusan">
      <div className="space-y-2.5 border-b border-rule px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Antrean keputusan</h2>
          <span className="font-mono text-[11px] text-muted tabular-nums">
            {done} dari {total} selesai
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-paper-2">
          <div className="h-full rounded-full bg-ok transition-[width] duration-500" style={{ width: `${total ? (done / total) * 100 : 100}%` }} />
        </div>
        <p className="text-[12px] text-muted">AI menandai, Anda memutuskan. Semua keputusan tercatat di jejak.</p>
      </div>
      <div className="max-h-[calc(100vh-200px)] space-y-5 overflow-y-auto p-3 scroll-thin">
        {findings.length > 0 && (
          <QueueSection label="Perlu keputusan" count={findings.length} tone="text-warn-ink">
            {findings.map((f) => (
              <FindingCard key={f.id} f={f} focused={focus === f.id} onFocus={onFocus} onDecide={onDecide} />
            ))}
          </QueueSection>
        )}
        <QueueSection label="Pertanyaan SOP" count={scenario.questions.length - answered} tone="text-warn-ink">
          <QuestionsRow questions={scenario.questions} answers={answers} flash={flash} stacked onAnswer={onAnswer} onUndo={onUndo} onHover={onHover} />
        </QueueSection>
        {decided.length > 0 && (
          <QueueSection label="Sudah diputuskan" count={decided.length} tone="text-ok">
            {decided.map(({ finding, decision }) => {
              const o = finding.options.find((x) => x.id === decision.option)
              return (
                <div key={finding.id} className="rounded-[9px] bg-paper px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 text-[12.5px] text-ink-2">
                      <CircleCheck size={14} className="shrink-0 text-ok" aria-hidden="true" />
                      <span className="truncate">
                        <span className="font-mono text-[11px] font-semibold">{finding.rule}</span> · {o?.label}
                      </span>
                    </span>
                    <button onClick={() => onUndoDecision(finding.id)} className="flex shrink-0 items-center gap-1 text-[12px] text-muted hover:text-ink">
                      <Undo2 size={13} aria-hidden="true" /> Batalkan
                    </button>
                  </div>
                  {decision.reason && <p className="mt-1 pl-6 text-[11.5px] text-muted">Alasan: {decision.reason}</p>}
                </div>
              )
            })}
          </QueueSection>
        )}
      </div>
    </aside>
  )
}

function FindingCard({ f, focused, onFocus, onDecide }: { f: Finding; focused: boolean; onFocus: (id: string | null) => void; onDecide: (id: string, d: Decision) => void }) {
  const [pick, setPick] = useState(f.options[0].id)
  const [reason, setReason] = useState('')
  const tag =
    f.checker === 'jabatan'
      ? { label: 'KONTRAK ALURKERJA · JABATAN', Icon: Briefcase }
      : f.checker === 'pdp'
      ? { label: 'DATA PRIBADI · MINIMISASI', Icon: Lock }
      : f.checker === 'reg'
        ? { label: `KEPATUHAN · ${f.rule}`, Icon: Scale }
        : f.checker === 'insp'
          ? { label: `EFISIENSI · ${f.rule}`, Icon: Gauge }
          : { label: `PEMISAHAN TUGAS · ${f.rule}`, Icon: UsersRound }
  const needs = f.needsReason.includes(pick)
  const ready = !needs || reason.trim().length >= 5
  return (
    <article
      onMouseEnter={() => onFocus(f.id)}
      onMouseLeave={() => onFocus(null)}
      className={`rounded-[12px] border p-3.5 transition-colors duration-150 ${focused ? 'border-warn bg-warn-soft/50' : 'border-warn/70 bg-surface'}`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-warn-soft">
          <tag.Icon size={13} className="text-warn-ink" aria-hidden="true" />
        </span>
        <span className="rounded-[4px] bg-warn-soft px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-warn-ink">{tag.label}</span>
        <span className="rounded-[4px] bg-paper-2 px-1.5 py-0.5 font-mono text-[10.5px] text-muted">{f.certainty === 'aturan' ? 'ATURAN PASTI' : 'SARAN'}</span>
      </div>
      <h3 className="mt-2 text-[15px] leading-snug font-semibold text-ink">{f.title}</h3>
      <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{f.why}</p>
      <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted">
        Sumber
        {f.refs.map((r) => (
          <span key={r} className="rounded-[4px] bg-warn-soft px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-warn-ink">
            {r}
          </span>
        ))}
      </p>
      {f.basis.length > 0 && (
        <div className="mt-2.5 space-y-1.5 rounded-[9px] bg-paper px-3 py-2.5">
          <p className="mono-label text-muted">Mengacu pada</p>
          {f.basis.map((b) => {
            const body = (
              <>
                <Scale size={13} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
                <span>
                  <span className="font-medium">{b.reg}</span> · {b.pasal}
                </span>
              </>
            )
            return b.url ? (
              <a key={b.reg + b.pasal} href={b.url} target="_blank" rel="noreferrer" className="flex items-start gap-2 text-[12px] leading-snug text-ink-2 hover:text-accent-strong">
                {body}
              </a>
            ) : (
              <p key={b.reg + b.pasal} className="flex items-start gap-2 text-[12px] leading-snug text-ink-2">
                {body}
              </p>
            )
          })}
        </div>
      )}
      <fieldset className="mt-3 space-y-1.5">
        <legend className="sr-only">Keputusan untuk {f.title}</legend>
        {f.options.map((o, i) => (
          <label
            key={o.id}
            className={`flex cursor-pointer items-start gap-2.5 rounded-[9px] border px-3 py-2 transition-colors duration-150 ${
              pick === o.id ? 'border-accent bg-accent-soft' : 'border-rule-2 bg-surface hover:border-accent-line'
            }`}
          >
            <input type="radio" name={f.id} value={o.id} checked={pick === o.id} onChange={() => setPick(o.id)} className="mt-1 accent-[var(--color-accent)]" />
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-1.5 text-[13px] font-medium text-ink">
                {o.label}
                {i === 0 && <span className="rounded-[4px] bg-ok-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ok">DISARANKAN</span>}
              </span>
              <span className="block text-[11.5px] text-muted">{o.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {needs && (
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          aria-label="Alasan keputusan"
          placeholder={
            f.checker === 'pdp' ? 'Masa retensi dan alasan (wajib), mis. 5 tahun sesuai jadwal retensi arsip' : 'Alasan (wajib), mis. plafon di bawah Rp50 juta dan ada review bulanan'
          }
          className="mt-2 w-full rounded-[9px] border border-rule-2 bg-surface px-3 py-2 text-[12.5px] text-ink outline-none focus:border-accent"
        />
      )}
      <button
        disabled={!ready}
        onClick={() => onDecide(f.id, { option: pick, reason: needs ? reason.trim() : undefined, at: new Date().toISOString() })}
        className="btn btn-primary mt-3 w-full justify-center"
      >
        Konfirmasi keputusan
      </button>
    </article>
  )
}

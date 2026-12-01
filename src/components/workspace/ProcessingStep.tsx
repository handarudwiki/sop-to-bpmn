import { motion } from 'motion/react'
import { AlertTriangle, ArrowLeft, Check, Clock, LoaderCircle, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Extraction, IngestResult } from '@shared/api'
import type { Scenario, Segment } from '@shared/types'
import { compile, extract } from '../../lib/api'

export interface RealRun {
  scenario: Scenario
  extraction: Extraction
}

type Status = 'pending' | 'running' | 'done' | 'error'
interface Stage {
  key: string
  label: string
  status: Status
  detail?: string
}

const clock = (s: number) => `${s >= 60 ? `${Math.floor(s / 60)} mnt ` : ''}${Math.floor(s % 60)} dtk`

function LivePreview({ segments, progress, note }: { segments: Segment[]; progress: number; note: string }) {
  const actors = [...new Set(segments.map((s) => s.actor?.trim()).filter((a): a is string => !!a))].slice(0, 6)
  const lanes = actors.length ? actors : ['']
  const shown = Math.max(progress > 0 ? 1 : 0, Math.round(segments.length * progress))
  const span = Math.max(segments.length - 1, 1)
  return (
    <section className="panel flex min-w-0 flex-col p-6" aria-label="Pratinjau langsung">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[16px] font-extrabold">Pratinjau langsung</h2>
        <span className="font-mono text-[11.5px] text-muted">
          {actors.length ? `${actors.length} lane · ` : ''}
          {segments.length} langkah
        </span>
      </div>
      <div className="flex min-h-[320px] flex-1 flex-col overflow-hidden rounded-[14px] border border-rule bg-paper" aria-hidden="true">
        {lanes.map((lane, li) => (
          <div key={lane || li} className="flex min-h-[80px] flex-1 border-b border-rule last:border-b-0">
            <div className="flex w-[110px] shrink-0 items-center border-r border-rule bg-paper-2/60 px-3 text-[12px] leading-snug font-bold text-ink-2 sm:w-[150px]">{lane || 'Pelaksana dikenali saat ekstraksi'}</div>
            <div className="relative flex-1">
              {segments.map((s, i) =>
                i < shown && (!actors.length || s.actor?.trim() === lane) ? (
                  <motion.span
                    key={s.id}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.3 }}
                    className={`absolute top-1/2 h-9 w-[14%] max-w-[72px] min-w-[30px] -translate-y-1/2 rounded-[9px] border ${i === shown - 1 && progress < 1 ? 'border-dashed border-accent bg-accent-soft' : 'border-rule-2 bg-surface'}`}
                    style={{ left: `calc(${(i / span) * 80}% + 8px)` }}
                  />
                ) : null,
              )}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-4 flex items-start gap-2.5 rounded-[12px] bg-paper-2 px-3.5 py-3 text-[12.5px] text-ink-2">
        <Clock size={15} className="mt-px shrink-0 text-muted" aria-hidden="true" />
        {note}
      </p>
    </section>
  )
}

function Board({ title, meta, elapsed, state, stages, segments, note, footer }: { title: string; meta: string; elapsed: number; state: 'working' | 'done' | 'error'; stages: Stage[]; segments: Segment[]; note: string; footer: ReactNode }) {
  const progress = state === 'done' ? 1 : stages.filter((s) => s.status === 'done').length / stages.length
  return (
    <div>
      <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.03em]">{title}</h1>
      <p className="mt-1.5 text-[13.5px] text-muted">{meta}</p>
      <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
        <section className="panel flex flex-col p-6" aria-label="Tahapan">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-[16px] font-extrabold">Tahapan</h2>
            <span className={`rounded-full px-3 py-1 font-mono text-[12px] ${state === 'done' ? 'bg-ok-soft text-ok' : state === 'error' ? 'bg-warn-soft text-warn-ink' : 'bg-accent-soft text-accent-strong'}`}>{clock(elapsed)}</span>
          </div>
          <ol className="space-y-1.5" aria-live="polite">
            {stages.map((st) => (
              <li key={st.key} className={`flex items-start gap-3.5 rounded-[14px] px-3.5 py-3 ${st.status === 'running' ? 'bg-accent-soft' : ''}`}>
                <span
                  className={`mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${st.status === 'done' ? 'bg-ok-soft text-ok' : st.status === 'running' ? 'bg-accent text-white' : st.status === 'error' ? 'bg-warn-soft text-warn-ink' : 'border border-rule-2'}`}
                >
                  {st.status === 'done' ? <Check size={13} strokeWidth={3} aria-label="selesai" /> : st.status === 'running' ? <LoaderCircle size={13} className="animate-spin" aria-label="berjalan" /> : st.status === 'error' ? <AlertTriangle size={13} aria-label="gagal" /> : null}
                </span>
                <div className="min-w-0">
                  <p className={`text-[14px] font-bold ${st.status === 'pending' ? 'text-faint' : 'text-ink'}`}>{st.label}</p>
                  {st.detail && st.status !== 'pending' && (
                    <motion.p
                      key={st.detail}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                      className={`mt-0.5 text-[12px] ${st.status === 'error' ? 'text-warn-ink' : 'text-muted'}`}
                    >
                      {st.detail}
                    </motion.p>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {footer}
        </section>
        <LivePreview segments={segments} progress={progress} note={note} />
      </div>
    </div>
  )
}

const AI_NOTE = <p className="mt-auto pt-5 text-[12px] text-muted">AI hanya menyusun rancangan alur. File BPMN ditulis dan diperiksa oleh FlowForge.</p>
const STEP_MS = 1050

export default function ProcessingStep({ scenario, onDone }: { scenario: Scenario; onDone: () => void }) {
  const [done, setDone] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const total = scenario.log.length

  useEffect(() => {
    if (done >= total) {
      const t = setTimeout(onDone, 900)
      return () => clearTimeout(t)
    }
    const t = setTimeout(() => setDone((d) => d + 1), STEP_MS)
    return () => clearTimeout(t)
  }, [done, total, onDone])

  const startRef = useRef(0)
  useEffect(() => {
    startRef.current = performance.now()
  }, [])
  useEffect(() => {
    if (done >= total) return
    const t = setInterval(() => setElapsed((performance.now() - startRef.current) / 1000), 100)
    return () => clearInterval(t)
  }, [done, total])

  const finished = done >= total
  return (
    <Board
      title={finished ? 'Draf BPMN siap direview' : 'Menyusun draf BPMN'}
      meta={`${scenario.fileName} · ${scenario.kindLabel} · SOP contoh`}
      elapsed={elapsed}
      state={finished ? 'done' : 'working'}
      stages={scenario.log.map((l, i) => ({ key: l.stage, label: l.stage, status: i < done ? 'done' : i === done ? 'running' : 'pending', detail: i < done ? l.detail : undefined }))}
      segments={scenario.segments}
      note={finished ? 'Selesai. Membuka review…' : 'Ini replay hasil ekstraksi SOP contoh; unggah SOP Anda untuk ekstraksi sungguhan.'}
      footer={AI_NOTE}
    />
  )
}

const STAGES = ['Membaca dokumen', 'Ekstraksi proses', 'Validasi struktur', 'Data & artifact', 'Pemetaan jabatan', 'Kompilasi BPMN', 'BPMN Linter']
const STAGE_LABEL: Record<string, string> = {
  'Ekstraksi proses': 'Menyusun alur',
  'Validasi struktur': 'Memeriksa susunan alur',
  'Data & artifact': 'Melengkapi data dan catatan',
  'Pemetaan jabatan': 'Mencocokkan jabatan',
  'Kompilasi BPMN': 'Menyusun file BPMN',
  'BPMN Linter': 'Memeriksa aturan BPMN',
}

export function ExtractStep({
  ingest,
  orgRoles,
  onDone,
  onBack,
}: {
  ingest: IngestResult
  orgRoles: string[]
  onDone: (r: RealRun) => void
  onBack: () => void
}) {
  const [state, setState] = useState<Record<string, { status: Status; detail?: string }>>({})
  const [error, setError] = useState<string | null>(null)
  const [finished, setFinished] = useState(false)
  const [run, setRun] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const startRef = useRef(0)
  const doneRef = useRef(onDone)
  useEffect(() => {
    doneRef.current = onDone
  }, [onDone])

  useEffect(() => {
    const ctl = new AbortController()
    setState({})
    setError(null)
    setFinished(false)
    startRef.current = performance.now()
    // Ditunda satu tick: remount StrictMode membatalkan timer ini, jadi LLM tidak dipanggil dua kali.
    const timer = setTimeout(() => extract(
      ingest,
      orgRoles,
      (ev) => {
        if (ev.type !== 'stage') return
        setState((s) => {
          const next = { ...s, [ev.stage]: { status: ev.status, detail: ev.detail ?? s[ev.stage]?.detail } }
          const i = STAGES.indexOf(ev.stage)
          for (const st of STAGES.slice(0, Math.max(0, i))) if (next[st]?.status === 'running' && st !== 'Validasi struktur') next[st] = { ...next[st], status: 'done' }
          return next
        })
      },
      ctl.signal,
    )
      .then(async (x) => {
        const { graph } = await compile(x, {}, ctl.signal)
        const scenario: Scenario = { ...x, summary: `${x.segments.length} segmen · ${x.model}`, graph }
        setFinished(true)
        setTimeout(() => doneRef.current({ scenario, extraction: x }), 700)
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        setError(e instanceof Error ? e.message : String(e))
      }), 0)
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [ingest, orgRoles, run])

  useEffect(() => {
    if (finished || error) return
    const t = setInterval(() => setElapsed((performance.now() - startRef.current) / 1000), 100)
    const keep = (e: Event) => e.preventDefault()
    window.addEventListener('beforeunload', keep)
    return () => {
      clearInterval(t)
      window.removeEventListener('beforeunload', keep)
    }
  }, [finished, error, run])

  const statusOf = (st: string): Status => {
    const s = state[st]?.status
    if (s) return s === 'running' && finished ? 'done' : s
    if (error) return 'pending'
    return finished ? 'done' : 'pending'
  }
  const stages = STAGES.map((st): Stage => ({ key: st, label: STAGE_LABEL[st] ?? st, status: statusOf(st), detail: state[st]?.detail }))
  const active = stages.find((s) => s.status === 'running')

  return (
    <Board
      title={finished ? 'Draf BPMN siap direview' : error ? 'Penyusunan terhenti' : 'Menyusun draf BPMN'}
      meta={`${ingest.fileName} · ${ingest.kindLabel} · ${ingest.segments.length} ${ingest.kind === 'prosa' ? 'kalimat' : 'baris'} terbaca`}
      elapsed={elapsed}
      state={finished ? 'done' : error ? 'error' : 'working'}
      stages={stages}
      segments={ingest.segments}
      note={finished ? 'Selesai. Membuka review…' : `${active ? `${active.label}. ` : ''}Biarkan tab ini terbuka sampai selesai; setelah itu draf otomatis tersimpan di SOP Perusahaan.`}
      footer={
        error ? (
          <div className="mt-4 rounded-[14px] bg-warn-soft p-4">
            <p className="text-[13.5px] font-semibold text-warn-ink">{error}</p>
            <div className="mt-3 flex gap-2">
              <button onClick={onBack} className="btn btn-line">
                <ArrowLeft size={15} aria-hidden="true" /> Kembali
              </button>
              <button onClick={() => setRun((r) => r + 1)} className="btn btn-accent">
                <RotateCcw size={15} aria-hidden="true" /> Coba lagi
              </button>
            </div>
          </div>
        ) : (
          AI_NOTE
        )
      }
    />
  )
}

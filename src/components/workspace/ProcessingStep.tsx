import { motion } from 'motion/react'
import { AlertTriangle, ArrowLeft, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Extraction, IngestResult } from '@shared/api'
import LatticeLoader from '../rb/LatticeLoader'
import StatusMark from '../rb/StatusMark'
import type { Scenario } from '@shared/types'
import { compile, extract } from '../../lib/api'

export interface RealRun {
  scenario: Scenario
  extraction: Extraction
}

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

  const startRef = useRef(performance.now())
  useEffect(() => {
    if (done >= total) return
    const t = setInterval(() => setElapsed((performance.now() - startRef.current) / 1000), 100)
    return () => clearInterval(t)
  }, [done, total])

  return (
    <div className="mx-auto max-w-[760px]">
      <h1 className="serif text-[44px] leading-[1.02]">Mengekstrak proses</h1>
      <p className="mt-2 text-[15px] text-ink-2">
        {scenario.fileName} · {scenario.kindLabel}
      </p>

      <div className="mt-8 card">
        <div className="border-b border-rule px-5 py-4">
          <LatticeLoader
            label="Menyusun draf BPMN"
            doneLabel="Draf siap direview"
            status={done >= total ? 'done' : 'working'}
            pattern="snake"
            color="var(--color-accent)"
            doneColor="var(--color-ok)"
            showTimer
            elapsed={elapsed}
            fontSize={14}
          />
        </div>
        <ol className="divide-y divide-rule">
          {scenario.log.map((l, i) => {
            const status = i < done ? 'done' : i === done ? 'running' : 'pending'
            return (
              <li key={l.stage} className="flex items-start gap-4 px-5 py-4">
                <StatusMark
                  status={status}
                  size={20}
                  color="var(--color-accent)"
                  doneColor="var(--color-ok)"
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <p className={`text-[15px] font-medium ${status === 'pending' ? 'text-faint' : 'text-ink'}`}>{l.stage}</p>
                  {status === 'done' && (
                    <motion.p
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                      className="mt-1 font-mono text-[12.5px] text-muted"
                    >
                      {l.detail}
                    </motion.p>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      </div>
    </div>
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

type Status = 'pending' | 'running' | 'done' | 'error'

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
    return () => clearInterval(t)
  }, [finished, error, run])

  const statusOf = (st: string): Status => {
    const s = state[st]?.status
    if (s) return s === 'running' && finished ? 'done' : s
    if (error) return 'pending'
    return finished ? 'done' : 'pending'
  }

  return (
    <div className="mx-auto max-w-[760px]">
      <h1 className="serif text-[44px] leading-[1.02]">Mengekstrak proses</h1>
      <p className="mt-2 text-[15px] text-ink-2">
        {ingest.fileName} · {ingest.kindLabel} · {ingest.segments.length} {ingest.kind === 'prosa' ? 'kalimat' : 'baris'}
      </p>
      <div className="mt-8 card">
        <div className="border-b border-rule px-5 py-4">
          <LatticeLoader
            label={error ? 'Ekstraksi gagal' : 'Menyusun draf BPMN'}
            doneLabel="Draf siap direview"
            status={finished ? 'done' : 'working'}
            pattern="snake"
            color={error ? 'var(--color-warn)' : 'var(--color-accent)'}
            doneColor="var(--color-ok)"
            showTimer
            elapsed={elapsed}
            fontSize={14}
          />
        </div>
        <ol className="divide-y divide-rule">
          {STAGES.map((st) => {
            const status = statusOf(st)
            const detail = state[st]?.detail
            return (
              <li key={st} className="flex items-start gap-4 px-5 py-4">
                {status === 'error' ? (
                  <AlertTriangle size={20} className="mt-0.5 shrink-0 text-warn-ink" aria-hidden="true" />
                ) : (
                  <StatusMark status={status} size={20} color="var(--color-accent)" doneColor="var(--color-ok)" className="mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className={`text-[15px] font-medium ${status === 'pending' ? 'text-faint' : 'text-ink'}`}>{STAGE_LABEL[st] ?? st}</p>
                  {detail && status !== 'pending' && (
                    <motion.p
                      key={detail}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                      className={`mt-1 font-mono text-[12.5px] ${status === 'error' ? 'text-warn-ink' : 'text-muted'}`}
                    >
                      {detail}
                    </motion.p>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      </div>
      {error ? (
        <div className="mt-4 rounded-[16px] border border-warn/50 bg-warn-soft p-4">
          <p className="text-[14px] font-medium text-warn-ink">{error}</p>
          <div className="mt-3 flex gap-2">
            <button onClick={onBack} className="btn btn-ghost">
              <ArrowLeft size={15} aria-hidden="true" /> Kembali
            </button>
            <button onClick={() => setRun((r) => r + 1)} className="btn btn-primary">
              <RotateCcw size={15} aria-hidden="true" /> Coba lagi
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-4 font-mono text-[11.5px] text-faint">AI hanya menyusun rancangan alur. File BPMN ditulis dan diperiksa oleh FlowForge.</p>
      )}
    </div>
  )
}

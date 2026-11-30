import { motion } from 'motion/react'
import { AlertTriangle, ArrowLeft, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Extraction, IngestResult } from '@shared/api'
import LatticeLoader from '../rb/LatticeLoader'
import StatusMark from '../rb/StatusMark'
import { extract } from '../../lib/api'

const STAGES = ['Membaca dokumen', 'Ekstraksi proses', 'Validasi struktur', 'Data & artifact', 'Pemetaan jabatan', 'Kompilasi BPMN', 'BPMN Linter']

type Status = 'pending' | 'running' | 'done' | 'error'

export default function ProcessingStep({
  ingest,
  orgRoles,
  onDone,
  onBack,
}: {
  ingest: IngestResult
  orgRoles: string[]
  onDone: (x: Extraction) => void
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
    // Ditunda satu tick: remount StrictMode membatalkan timer sebelum request terkirim, jadi kuota Gemini tidak terbuang.
    const timer = setTimeout(() => extract(
      ingest,
      orgRoles,
      (ev) => {
        if (ev.type !== 'stage') return
        setState((s) => {
          const next = { ...s, [ev.stage]: { status: ev.status, detail: ev.detail ?? s[ev.stage]?.detail } }
          // Tahap sebelumnya otomatis selesai saat tahap berikutnya berjalan.
          const i = STAGES.indexOf(ev.stage)
          for (const st of STAGES.slice(0, Math.max(0, i))) if (next[st]?.status === 'running' && st !== 'Validasi struktur') next[st] = { ...next[st], status: 'done' }
          return next
        })
      },
      ctl.signal,
    )
      .then((x) => {
        setFinished(true)
        setTimeout(() => doneRef.current(x), 700)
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
        {ingest.fileName} · {ingest.kindLabel} · {ingest.segments.length} segmen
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
                  <p className={`text-[15px] font-medium ${status === 'pending' ? 'text-faint' : 'text-ink'}`}>{st}</p>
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
        <p className="mt-4 font-mono text-[11.5px] text-faint">Gemini menulis IR; validator dan compiler di server yang menulis BPMN XML.</p>
      )}
    </div>
  )
}

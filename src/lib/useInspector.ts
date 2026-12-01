import { useCallback, useEffect, useRef, useState } from 'react'
import type { Answers, Extraction } from '@shared/api'
import { answersKey } from '@shared/compliance'
import type { InspectReport } from '@shared/inspector'
import { inspectSop } from './api'
import type { StageState } from './useCompliance'

/** State SOP Gap & Redundancy Inspector. Disimpan di Review supaya hasil tidak hilang saat berpindah tab. */
export function useInspector(extraction: Extraction | undefined, answers: Answers) {
  const [running, setRunning] = useState(false)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [stages, setStages] = useState<StageState>({})
  const [report, setReport] = useState<InspectReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const ctl = useRef<AbortController | null>(null)

  useEffect(() => () => ctl.current?.abort(), [])

  const run = useCallback(async () => {
    if (!extraction) return
    ctl.current?.abort()
    const c = new AbortController()
    ctl.current = c
    setRunning(true)
    setStartedAt(Date.now())
    setError(null)
    setStages({})
    try {
      const r = await inspectSop(
        extraction,
        answers,
        (ev) => ev.type === 'stage' && setStages((s) => ({ ...s, [ev.stage]: { status: ev.status, detail: ev.detail ?? s[ev.stage]?.detail } })),
        c.signal,
      )
      setReport(r)
    } catch (e) {
      if (!c.signal.aborted) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (!c.signal.aborted) setRunning(false)
    }
  }, [extraction, answers])

  const stale = !!report && report.answersKey !== answersKey(answers)
  return { run, running, startedAt, stages, report, error, stale }
}

export type InspectorState = ReturnType<typeof useInspector>

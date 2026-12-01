import { useCallback, useEffect, useRef, useState } from 'react'
import type { Answers, Extraction } from '@shared/api'
import { answersKey, type ComplianceReport, type RegulationSummary, type Sector } from '@shared/compliance'
import { checkCompliance, deleteRegulation, listRegulations, uploadRegulation } from './api'

export type StageState = Record<string, { status: 'running' | 'done' | 'error'; detail?: string }>

/** Tebak sektor dari isi SOP untuk pilihan regulasi eksternal awal. Pengguna tetap bisa mengubahnya. */
function guessSectors(x: Extraction, company?: Sector): Set<Sector> {
  const text = `${x.processName} ${x.segments.map((s) => `${s.text} ${s.actor ?? ''}`).join(' ')}`.toLowerCase()
  const s = new Set<Sector>(['umum'])
  if (company) s.add(company)
  if (/nasabah|kredit|rekening|bank|pembiayaan|teller|transfer|debitur/.test(text)) s.add('perbankan')
  if (/pemohon|dinas|kasubbag|kepala bagian|surat keterangan|instansi|kecamatan|kelurahan|masyarakat|loket|asn\b/.test(text) || x.kind === 'sop-ap') s.add('pemerintah')
  return s
}

/** State fitur kepatuhan. Disimpan di Review supaya hasil tidak hilang saat berpindah tab. */
export function useCompliance(extraction: Extraction | undefined, answers: Answers, companySector?: Sector) {
  const [regs, setRegs] = useState<RegulationSummary[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [uploading, setUploading] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [stages, setStages] = useState<StageState>({})
  const [report, setReport] = useState<ComplianceReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const ctl = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!extraction) return
    const c = new AbortController()
    listRegulations(c.signal)
      .then((list) => {
        setRegs(list)
        const sectors = guessSectors(extraction, companySector)
        setSelected(new Set(list.filter((r) => r.source === 'internal' || r.sectors.some((s) => sectors.has(s))).map((r) => r.id)))
      })
      .catch((e: unknown) => !c.signal.aborted && setLoadError(e instanceof Error ? e.message : String(e)))
    return () => {
      c.abort()
      ctl.current?.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extraction])

  const toggle = useCallback((id: string) => {
    setSelected((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const setMany = useCallback((ids: string[], on: boolean) => {
    setSelected((cur) => {
      const next = new Set(cur)
      for (const id of ids) if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])

  const upload = useCallback(async (file: File) => {
    setUploading(file.name)
    setUploadError(null)
    try {
      const reg = await uploadRegulation(file)
      setRegs((cur) => [...(cur ?? []), reg])
      setSelected((cur) => new Set(cur).add(reg.id))
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : String(e))
    } finally {
      setUploading(null)
    }
  }, [])

  const remove = useCallback(async (id: string) => {
    try {
      await deleteRegulation(id)
      setRegs((cur) => cur?.filter((r) => r.id !== id) ?? null)
      setSelected((cur) => {
        const next = new Set(cur)
        next.delete(id)
        return next
      })
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : String(e))
    }
  }, [])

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
      const r = await checkCompliance(
        extraction,
        answers,
        [...selected],
        (ev) => ev.type === 'stage' && setStages((s) => ({ ...s, [ev.stage]: { status: ev.status, detail: ev.detail ?? s[ev.stage]?.detail } })),
        c.signal,
      )
      setReport(r)
    } catch (e) {
      if (!c.signal.aborted) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (!c.signal.aborted) setRunning(false)
    }
  }, [extraction, answers, selected])

  const stale = !!report && report.answersKey !== answersKey(answers)
  return { regs, loadError, selected, toggle, setMany, upload, uploading, uploadError, remove, run, running, startedAt, stages, report, error, stale }
}

export type ComplianceState = ReturnType<typeof useCompliance>

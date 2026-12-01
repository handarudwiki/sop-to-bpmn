import { AnimatePresence, motion } from 'motion/react'
import { LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { IngestResult } from '@shared/api'
import type { SopDoc } from '@shared/sop'
import { useAk } from '../lib/ak'
import { compile, getSopDoc } from '../lib/api'
import { batchRun } from '../lib/batch'
import { saveExtraction } from '../lib/sops'
import { scenarios } from '../data/scenarios'
import InputStep from '../components/workspace/InputStep'
import ProcessingStep, { ExtractStep, type RealRun } from '../components/workspace/ProcessingStep'
import Review from '../components/workspace/Review'

type Step = 'input' | 'processing' | 'review'
const STEPS: { id: Step; label: string }[] = [
  { id: 'input', label: 'Dokumen' },
  { id: 'processing', label: 'Ekstraksi' },
  { id: 'review', label: 'Review' },
]

const linkId = () => window.location.hash.replace(/^#\/workspace\/?/, '').split('?')[0]
const deepLink = () => scenarios.find((s) => s.id === linkId())?.id
const batchLink = () => batchRun(linkId())
const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)

interface Saved {
  id: string
  answers: SopDoc['answers']
  decisions: SopDoc['decisions']
  deployed?: SopDoc['deployed']
  proposals?: SopDoc['proposals']
}

export default function Workspace() {
  const ak = useAk()
  const libraryId = isUuid(linkId()) ? linkId() : null
  const [step, setStep] = useState<Step>(() => (deepLink() || batchLink() || libraryId ? 'review' : 'input'))
  const [scenarioId, setScenarioId] = useState(() => deepLink() ?? scenarios[0].id)
  const scenario = scenarios.find((s) => s.id === scenarioId)!
  // Jabatan dibekukan saat mulai agar refresh org chart tidak mengulang ekstraksi.
  const [job, setJob] = useState<{ ingest: IngestResult; orgRoles: string[] } | null>(null)
  const [real, setReal] = useState<RealRun | null>(() => batchLink() ?? null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const idx = STEPS.findIndex((s) => s.id === step)

  useEffect(() => {
    if (!libraryId) return
    const c = new AbortController()
    getSopDoc(libraryId, c.signal)
      .then(async (doc) => {
        const { graph } = await compile(doc.extraction, doc.answers, c.signal)
        setSaved({ id: doc.id, answers: doc.answers, decisions: doc.decisions, deployed: doc.deployed, proposals: doc.proposals })
        setReal({ scenario: { ...doc.extraction, summary: `${doc.extraction.segments.length} segmen · ${doc.extraction.model}`, graph }, extraction: doc.extraction })
      })
      .catch((e: unknown) => !c.signal.aborted && setLoadError(e instanceof Error ? e.message : String(e)))
    return () => c.abort()
  }, [libraryId])

  const finish = async (r: RealRun) => {
    setReal(r)
    setStep('review')
    if (!ak.connected) return
    try {
      const id = await saveExtraction(r.extraction, r.scenario, '', ak.org ?? undefined)
      history.replaceState(null, '', `#/workspace/${id}`)
      setSaved({ id, answers: {}, decisions: {} })
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e))
    }
  }

  if (libraryId && !real)
    return (
      <div className="panel mx-auto mt-10 flex max-w-[560px] flex-col items-center gap-3 px-6 py-14 text-center">
        {loadError ? (
          <>
            <h1 className="text-[20px] font-extrabold">SOP tidak bisa dibuka</h1>
            <p className="text-[13.5px] text-muted">{loadError}</p>
            <a href="#/sop" className="btn btn-accent mt-2">
              Kembali ke SOP Perusahaan
            </a>
          </>
        ) : (
          <>
            <LoaderCircle size={22} className="animate-spin text-accent" aria-hidden="true" />
            <p className="text-[14px] text-muted">Membuka SOP dan menyusun ulang diagramnya…</p>
          </>
        )}
      </div>
    )

  return (
    <div className="relative">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <a href="#/sop" className="text-[12.5px] text-muted hover:text-ink">
          SOP Perusahaan
        </a>
        <span className="text-faint" aria-hidden="true">
          /
        </span>
        <ol className="inline-flex items-center gap-1 rounded-full border border-rule bg-surface p-1" aria-label="Langkah">
          {STEPS.map((s, i) => (
            <li
              key={s.id}
              aria-current={i === idx ? 'step' : undefined}
              className={`flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors duration-300 ${i === idx ? 'bg-accent text-accent-ink' : i < idx ? 'text-ink' : 'text-faint'}`}
            >
              <span className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10.5px] ${i === idx ? 'bg-white/20 text-white' : i < idx ? 'bg-ok-soft text-ok' : 'bg-paper-2 text-faint'}`}>{i < idx ? '✓' : i + 1}</span>
              {s.label}
            </li>
          ))}
        </ol>
      </div>
      {saveError && (
        <p role="alert" className="mb-4 rounded-[12px] bg-warn-soft px-4 py-3 text-[13px] text-warn-ink">
          Draf belum tersimpan ke SOP Perusahaan: {saveError}
        </p>
      )}

      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}>
          {step === 'input' && (
            <InputStep
              scenarios={scenarios}
              selected={scenarioId}
              onSelect={setScenarioId}
              onStart={(ingest) => {
                setJob(ingest ? { ingest, orgRoles: ak.org?.roles.map((r) => r.name) ?? [] } : null)
                setReal(null)
                setSaved(null)
                setStep('processing')
              }}
            />
          )}
          {step === 'processing' &&
            (job ? <ExtractStep ingest={job.ingest} orgRoles={job.orgRoles} onDone={(r) => void finish(r)} onBack={() => setStep('input')} /> : <ProcessingStep scenario={scenario} onDone={() => setStep('review')} />)}
          {step === 'review' &&
            (real ? (
              <Review scenario={real.scenario} extraction={real.extraction} onRestart={() => setStep('input')} sopId={saved?.id} initialAnswers={saved?.answers} initialDecisions={saved?.decisions} initialDeployed={saved?.deployed} initialProposals={saved?.proposals} />
            ) : (
              <Review scenario={scenario} onRestart={() => setStep('input')} />
            ))}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

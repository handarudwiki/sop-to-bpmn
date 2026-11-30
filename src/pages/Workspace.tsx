import { AnimatePresence, motion } from 'motion/react'
import { LayoutGrid } from 'lucide-react'
import { useState } from 'react'
import type { IngestResult } from '@shared/api'
import { useAk } from '../lib/ak'
import { batchRun } from '../lib/batch'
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

const deepLink = () => scenarios.find((s) => window.location.hash === `#/workspace/${s.id}`)?.id
const batchLink = () => batchRun(window.location.hash.slice('#/workspace/'.length))

export default function Workspace() {
  const [step, setStep] = useState<Step>(() => (deepLink() || batchLink() ? 'review' : 'input'))
  const [scenarioId, setScenarioId] = useState(() => deepLink() ?? scenarios[0].id)
  const scenario = scenarios.find((s) => s.id === scenarioId)!
  // Jabatan dibekukan saat mulai agar refresh org chart tidak mengulang ekstraksi.
  const [job, setJob] = useState<{ ingest: IngestResult; orgRoles: string[] } | null>(null)
  const [real, setReal] = useState<RealRun | null>(() => batchLink() ?? null)
  const ak = useAk()
  const idx = STEPS.findIndex((s) => s.id === step)

  return (
    <main className="relative">
      <div className="glow-top pointer-events-none absolute inset-x-0 top-0 h-[420px]" aria-hidden="true" />
      <div className="bg-grid pointer-events-none absolute inset-x-0 top-0 h-[420px] opacity-50" aria-hidden="true" />
      <div className="relative mx-auto max-w-[1600px] px-4 pt-8 pb-16 sm:px-6">
      <div className="mb-8 flex flex-wrap items-center gap-3">
      <a href="#/portofolio" className="btn btn-ghost">
        <LayoutGrid size={15} aria-hidden="true" /> Portofolio
      </a>
      <ol className="inline-flex items-center gap-1 rounded-full border border-rule bg-surface/80 p-1 shadow-soft backdrop-blur-md" aria-label="Langkah">
        {STEPS.map((s, i) => (
          <li
            key={s.id}
            aria-current={i === idx ? 'step' : undefined}
            className={`flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] transition-colors duration-300 ${
              i === idx ? 'bg-ink text-accent-ink shadow-soft' : i < idx ? 'text-ink' : 'text-faint'
            }`}
          >
            <span
              className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10.5px] ${
                i === idx ? 'bg-accent text-accent-ink' : i < idx ? 'bg-ok-soft text-ok' : 'bg-paper-2 text-faint'
              }`}
            >
              {i < idx ? '✓' : i + 1}
            </span>
            {s.label}
          </li>
        ))}
      </ol>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        >
          {step === 'input' && (
            <InputStep
              scenarios={scenarios}
              selected={scenarioId}
              onSelect={setScenarioId}
              onStart={(ingest) => {
                setJob(ingest ? { ingest, orgRoles: ak.org?.roles.map((r) => r.name) ?? [] } : null)
                setReal(null)
                setStep('processing')
              }}
            />
          )}
          {step === 'processing' &&
            (job ? (
              <ExtractStep
                ingest={job.ingest}
                orgRoles={job.orgRoles}
                onDone={(r) => {
                  setReal(r)
                  setStep('review')
                }}
                onBack={() => setStep('input')}
              />
            ) : (
              <ProcessingStep scenario={scenario} onDone={() => setStep('review')} />
            ))}
          {step === 'review' &&
            (real ? (
              <Review scenario={real.scenario} extraction={real.extraction} onRestart={() => setStep('input')} />
            ) : (
              <Review scenario={scenario} onRestart={() => setStep('input')} />
            ))}
        </motion.div>
      </AnimatePresence>
      </div>
    </main>
  )
}

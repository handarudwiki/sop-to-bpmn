import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, CircleAlert, CircleCheck, ExternalLink, LoaderCircle, LogIn, RotateCcw, Send, TriangleAlert, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { akLoginHref, akPost, isLocalOrigin, type AkOrg, type AkState } from '../../lib/ak'
import { bindLanes, toBpmnXml } from '@shared/bpmn'
import type { Graph, Scenario } from '@shared/types'

const ease = [0.16, 1, 0.3, 1] as const

type StepState = 'wait' | 'run' | 'ok' | 'warn' | 'error'
interface Step {
  key: string
  title: string
  detail?: string
  state: StepState
}

const PLAN: Pick<Step, 'key' | 'title'>[] = [
  { key: 'org', title: 'Ambil struktur organisasi' },
  { key: 'file', title: 'Siapkan berkas di Drive' },
  { key: 'upload', title: 'Unggah BPMN + dokumentasi sumber' },
  { key: 'check', title: 'Uji baca balik (Reading Guide AlurKerja)' },
  { key: 'deploy', title: 'Deploy ke TEST' },
  { key: 'settings', title: 'Atur izin mulai dan kategori (TEST)' },
  { key: 'start', title: 'Jalankan satu instance uji' },
]

export default function SendDialog({
  open,
  onClose,
  scenario,
  graph,
  fileName,
  ak,
  onDeployed,
}: {
  open: boolean
  onClose: () => void
  scenario: Scenario
  graph: Graph
  fileName: string
  ak: AkState
  onDeployed?: (d: { processKey: string; driveId: number }) => void
}) {
  const [steps, setSteps] = useState<Step[]>(PLAN.map((p) => ({ ...p, state: 'wait' })))
  const [result, setResult] = useState<{ studioUrl: string | null } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const running = useRef(false)
  const connected = !!ak.status?.connected
  const traced = graph.nodes.filter((n) => n.kind !== 'placeholder' && (n.refs.length || n.by)).length
  const processKey = `Process_${scenario.id.replace(/[^a-z0-9]/gi, '_')}`
  // Nama berbeda agar tidak menimpa berkas yang diunggah manual.
  const akName = fileName.replace(/\.bpmn$/i, '-flowforge.bpmn')

  const set = (key: string, patch: Partial<Step>) => setSteps((xs) => xs.map((s) => (s.key === key ? { ...s, ...patch } : s)))

  const run = async () => {
    if (running.current) return
    running.current = true
    setFailed(null)
    setResult(null)
    setSteps(PLAN.map((p) => ({ ...p, state: 'wait' })))
    let at = 'org'
    try {
      set('org', { state: 'run' })
      const org = await akPost<AkOrg>('org')
      const bound = bindLanes(graph, org)
      const missing = graph.lanes.filter((l) => !bound.has(l.id)).map((l) => l.role)
      if (missing.length) throw new Error(`Jabatan belum ada di struktur organisasi "${org.organizationName}": ${missing.join(', ')}`)
      set('org', { state: 'ok', detail: `${bound.size}/${graph.lanes.length} lane cocok dengan jabatan di ${org.organizationName}` })
      const xml = toBpmnXml(
        { id: scenario.id, processName: scenario.processName, segments: scenario.segments, questions: scenario.questions, fileName: scenario.fileName, identity: scenario.identity, org },
        graph,
      )

      at = 'file'
      set('file', { state: 'run' })
      const f = await akPost<{ id: number; created: boolean }>('file', { name: akName })
      set('file', { state: 'ok', detail: `${akName} · ${f.created ? 'berkas baru' : 'berkas lama, disimpan sebagai versi baru'}` })

      at = 'upload'
      set('upload', { state: 'run' })
      const up = await akPost<{ id: number; slug: string; studioUrl: string | null }>('upload', { id: f.id, name: akName, xml, note: `FlowForge: ${scenario.processName} dari ${scenario.fileName}` })
      set('upload', { state: 'ok', detail: `${traced} elemen membawa kalimat SOP · drive #${up.id}` })

      at = 'check'
      set('check', { state: 'run' })
      try {
        const rg = await akPost<{ sentences: number; findings: number }>('check', { xml })
        set('check', { state: rg.findings ? 'warn' : 'ok', detail: `${rg.sentences} kalimat terbaca · ${rg.findings} temuan Reading Guide` })
      } catch (e) {
        set('check', { state: 'warn', detail: `Dilewati: ${e instanceof Error ? e.message : e}` })
      }

      at = 'deploy'
      set('deploy', { state: 'run' })
      await akPost('deploy', { xml, name: scenario.processName, driveId: up.id })
      set('deploy', { state: 'ok', detail: `${processKey} · environment TEST · versi proses baru` })
      onDeployed?.({ processKey, driveId: up.id })

      at = 'settings'
      set('settings', { state: 'run' })
      const starter = bound.get(graph.nodes.find((n) => n.kind === 'start')?.lane ?? '')
      const cfg = await akPost<{ categoryId: number | null }>('settings', {
        driveId: up.id,
        processId: processKey,
        name: scenario.processName,
        description: `Disusun FlowForge dari ${scenario.fileName}`,
        starterGroup: starter,
      })
      set('settings', { state: 'ok', detail: `Allow Start TEST · kategori FlowForge${cfg.categoryId ? ` #${cfg.categoryId}` : ''}` })

      at = 'start'
      set('start', { state: 'run' })
      try {
        const inst = await akPost<{ id?: string }>('start', { processKey, variables: {} })
        set('start', { state: 'ok', detail: `Instance uji berjalan${inst?.id ? ` · ${String(inst.id).slice(0, 8)}` : ''}` })
      } catch (e) {
        set('start', { state: 'warn', detail: `Dilewati: ${e instanceof Error ? e.message : e}` })
      }
      setResult({ studioUrl: up.studioUrl })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      set(at, { state: 'error', detail: msg })
      setFailed(msg)
    } finally {
      running.current = false
    }
  }

  useEffect(() => {
    if (open && connected) run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, connected])

  const done = !!result
  const busy = !done && !failed && steps.some((s) => s.state === 'run')

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <button className="absolute inset-0 bg-graphite/40" aria-label="Tutup" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Kirim ke AlurKerja"
            initial={{ y: 16, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 10, opacity: 0 }}
            transition={{ duration: 0.4, ease }}
            className="relative w-full max-w-[600px] rounded-[18px] bg-surface p-6 shadow-float"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-[18px] font-semibold">
                  <Send size={17} aria-hidden="true" /> Kirim ke AlurKerja
                </h2>
                <p className="mt-1 text-[12.5px] text-muted">
                  {connected ? `Workspace ${ak.status?.tenant} · ${ak.status?.user?.name ?? ak.status?.user?.username ?? 'akun AlurKerja'}` : 'Belum terhubung ke AlurKerja'}
                </p>
              </div>
              <span className="rounded-[4px] bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent-strong">TEST · LIVE TETAP MANUAL</span>
            </div>

            {!connected ? (
              <div className="mt-5 space-y-3 rounded-[12px] border border-rule bg-paper p-4">
                <p className="text-[13.5px] text-ink">
                  Masuk dengan akun AlurKerja Anda. FlowForge memakai sesi Keycloak yang sama (OIDC + PKCE) dan tidak pernah menyimpan password.
                </p>
                {isLocalOrigin() ? (
                  <a href={akLoginHref()} className="btn btn-primary">
                    <LogIn size={15} aria-hidden="true" /> Masuk dengan AlurKerja
                  </a>
                ) : (
                  <p className="text-[12.5px] text-warn-ink">Integrasi hanya aktif dari http://localhost:5181 (alamat publik tidak diberi akses ke sesi AlurKerja).</p>
                )}
                {ak.error && <p className="text-[12.5px] text-bad">{ak.error}</p>}
              </div>
            ) : (
              <ol className="mt-5 space-y-2">
                {steps.map((s) => (
                  <li
                    key={s.key}
                    className={`flex items-center gap-3 rounded-[11px] border px-3.5 py-2.5 transition-colors duration-300 ${
                      s.state === 'run' ? 'border-accent-line bg-accent-soft' : s.state === 'error' ? 'border-bad bg-bad-soft' : s.state === 'wait' ? 'border-rule bg-paper opacity-60' : 'border-rule bg-surface'
                    }`}
                  >
                    {s.state === 'ok' ? (
                      <CircleCheck size={18} className="shrink-0 text-ok" aria-hidden="true" />
                    ) : s.state === 'run' ? (
                      <LoaderCircle size={18} className="shrink-0 animate-spin text-accent" aria-hidden="true" />
                    ) : s.state === 'warn' ? (
                      <TriangleAlert size={18} className="shrink-0 text-warn-ink" aria-hidden="true" />
                    ) : s.state === 'error' ? (
                      <CircleAlert size={18} className="shrink-0 text-bad" aria-hidden="true" />
                    ) : (
                      <span className="h-[18px] w-[18px] shrink-0 rounded-full border-2 border-rule-2" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-medium text-ink">{s.title}</span>
                      {s.detail && <span className={`block font-mono text-[11px] ${s.state === 'error' ? 'text-bad' : 'text-muted'}`}>{s.detail}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <p className={`text-[12.5px] ${done ? 'font-medium text-ok' : failed ? 'text-bad' : 'text-muted'}`}>
                {done ? 'Proses ter-deploy di AlurKerja TEST.' : failed ? 'Pengiriman berhenti. Perbaiki lalu coba lagi.' : busy ? 'Mengirim…' : ''}
              </p>
              <div className="flex flex-wrap gap-2">
                <button onClick={onClose} className="rounded-[var(--radius-ctl)] p-2 text-muted hover:bg-paper-2" aria-label="Tutup">
                  <X size={16} />
                </button>
                {failed && (
                  <button onClick={run} className="btn btn-ghost">
                    <RotateCcw size={15} aria-hidden="true" /> Coba lagi
                  </button>
                )}
                {done && result?.studioUrl && (
                  <a href={result.studioUrl} target="_blank" rel="noreferrer" className="btn btn-ghost">
                    Buka di Studio <ExternalLink size={14} aria-hidden="true" />
                  </a>
                )}
                {done && (
                  <a href="#/intelijen" className="btn btn-primary">
                    Lihat intelijen proses <ArrowRight size={15} aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

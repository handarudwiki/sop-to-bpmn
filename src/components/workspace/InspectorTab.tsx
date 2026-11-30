import { AlertTriangle, CheckCircle2, ChevronDown, Play, RefreshCw, ScanSearch, Scissors } from 'lucide-react'
import { useMemo, useState } from 'react'
import { fmtMinutes, INSPECT_KINDS, KIND_LABEL, PATTERN_LABEL, type Impact, type InspectFinding, type InspectKind, type Saving } from '@shared/inspector'
import type { Graph, PNode, Ref } from '@shared/types'
import type { InspectorState } from '../../lib/useInspector'
import { kindLabel } from '../../lib/notation'

const STAGES = ['Metrik proses', 'Detektor pola', 'Inspector Agent', 'Rekonsiliasi']

const IMPACT: Record<Impact, { label: string; cls: string }> = {
  tinggi: { label: 'Tinggi', cls: 'bg-bad-soft text-bad-ink border-bad/40' },
  sedang: { label: 'Sedang', cls: 'bg-warn-soft text-warn-ink border-warn/40' },
  rendah: { label: 'Rendah', cls: 'bg-paper-2 text-ink-2 border-rule-2' },
}

const KIND_CLS: Record<InspectKind, string> = {
  redundan: 'bg-accent-soft text-accent-strong',
  tidak_efisien: 'bg-warn-soft text-warn-ink',
  ambigu: 'bg-paper-2 text-ink-2',
  celah: 'bg-bad-soft text-bad-ink',
}

function allNodes(g: Graph, out = new Map<string, PNode>()) {
  for (const n of g.nodes) {
    out.set(n.id, n)
    if (n.children) allNodes(n.children, out)
  }
  return out
}

const savingText = (s: Saving) =>
  [s.steps ? `${s.steps} langkah` : '', s.handoffs ? `${s.handoffs} serah terima` : '', s.minutes ? `±${fmtMinutes(s.minutes)}` : ''].filter(Boolean).join(' · ')

export default function InspectorTab({
  state,
  graph,
  onFocusNode,
  onSelectRef,
}: {
  state: InspectorState
  graph: Graph
  onFocusNode: (id: string) => void
  onSelectRef: (r: Ref) => void
}) {
  const nodes = useMemo(() => allNodes(graph), [graph])
  const [filter, setFilter] = useState<InspectKind | 'semua'>('semua')
  const { report, running, stale } = state

  if (running || state.error || !report) return <RunStatus state={state} />
  const shown = filter === 'semua' ? report.findings : report.findings.filter((f) => f.kind === filter)
  return (
    <div className="space-y-4 p-4 sm:p-5">
      {stale && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-warn/40 bg-warn-soft/70 px-4 py-3 text-[13px] text-warn-ink">
          <span className="flex items-center gap-2">
            <AlertTriangle size={15} aria-hidden="true" /> Jawaban pertanyaan berubah setelah inspeksi ini. Hasil di bawah untuk versi diagram sebelumnya.
          </span>
          <button onClick={() => void state.run()} className="btn btn-ghost py-1.5 text-[12.5px]">
            <RefreshCw size={13} aria-hidden="true" /> Inspeksi ulang
          </button>
        </div>
      )}
      <Summary state={state} />
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Saring jenis temuan">
        {(['semua', ...INSPECT_KINDS] as const).map((k) => {
          const n = k === 'semua' ? report.findings.length : report.findings.filter((f) => f.kind === k).length
          const on = filter === k
          return (
            <button
              key={k}
              onClick={() => setFilter(k)}
              aria-pressed={on}
              disabled={!n && k !== 'semua'}
              className={`rounded-full border px-3 py-1 text-[12.5px] disabled:opacity-40 ${on ? 'border-graphite bg-graphite text-on-graphite' : 'border-rule-2 bg-surface text-ink-2 hover:border-accent'}`}
            >
              {k === 'semua' ? 'Semua' : KIND_LABEL[k]} · {n}
            </button>
          )
        })}
        <button onClick={() => void state.run()} className="btn btn-ghost ml-auto py-1.5 text-[12.5px]">
          <RefreshCw size={13} aria-hidden="true" /> Inspeksi ulang
        </button>
      </div>
      {!report.findings.length ? (
        <p className="rounded-[var(--radius-card)] border border-ok/40 bg-ok-soft px-4 py-3 text-[13.5px] text-ink">
          Tidak ada langkah redundan, tidak efisien, ambigu, atau celah yang ditemukan.
        </p>
      ) : (
        <div className="space-y-3">
          {shown.map((f) => (
            <FindingCard key={f.id} f={f} nodes={nodes} onFocusNode={onFocusNode} onSelectRef={onSelectRef} />
          ))}
        </div>
      )}
      {report.rejected.length > 0 && (
        <details className="rounded-[var(--radius-card)] border border-rule bg-paper px-4 py-3">
          <summary className="cursor-pointer text-[13px] font-medium text-ink-2">{report.rejected.length} kandidat ditolak setelah ditinjau</summary>
          <ul className="mt-2 space-y-1.5 text-[12.5px] leading-snug">
            {report.rejected.map((r, i) => (
              <li key={i}>
                <span className="font-medium text-ink">{r.title}</span> <span className="text-muted">— {r.reason}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

function RunStatus({ state }: { state: InspectorState }) {
  if (!state.running && !state.error && !Object.keys(state.stages).length) {
    return (
      <div className="p-4 sm:p-5">
        <div className="rounded-[var(--radius-card)] border border-dashed border-rule-2 p-6">
          <ScanSearch size={22} className="text-accent" aria-hidden="true" />
          <p className="mt-3 text-[15px] font-semibold text-ink">SOP Gap & Redundancy Inspector</p>
          <p className="mt-1.5 max-w-[46rem] text-[13.5px] leading-relaxed text-muted">
            Sebelum SOP didigitalkan, Inspector mencari langkah yang tumpang tindih, tidak bernilai tambah, ambigu, atau berlubang. Detektor sistem menghitung pola dari diagram dan
            kalimat SOP (verifikasi ganda, persetujuan berlapis, serah terima bolak-balik, kerja ulang, istilah kabur, dan lainnya). Inspector Agent meninjau setiap kandidat dan
            membuang yang sebenarnya kontrol wajib. Potensi pemangkasan dihitung dari diagram, bukan ditebak.
          </p>
          <button onClick={() => void state.run()} className="btn btn-primary mt-4">
            <Play size={14} aria-hidden="true" /> Jalankan inspeksi
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="p-4 sm:p-5">
      <div className="rounded-[var(--radius-card)] border border-rule bg-paper p-4">
        <ol className="space-y-2.5">
          {STAGES.map((s) => {
            const st = state.stages[s]
            return (
              <li key={s} className="flex items-start gap-3">
                <span className="mt-0.5 shrink-0">
                  {st?.status === 'done' ? (
                    <CheckCircle2 size={16} className="text-ok" aria-hidden="true" />
                  ) : st?.status === 'running' ? (
                    <RefreshCw size={16} className="animate-spin text-accent" aria-hidden="true" />
                  ) : st?.status === 'error' ? (
                    <AlertTriangle size={16} className="text-warn" aria-hidden="true" />
                  ) : (
                    <span className="block h-4 w-4 rounded-full border border-rule-2" aria-hidden="true" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className={`block text-[13.5px] font-medium ${st ? 'text-ink' : 'text-faint'}`}>{s}</span>
                  {st?.detail && <span className="block font-mono text-[11.5px] text-muted">{st.detail}</span>}
                </span>
              </li>
            )
          })}
        </ol>
        {state.error && (
          <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <p className="flex items-start gap-2 text-[13px] leading-snug text-warn-ink">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {state.error}
            </p>
            <button onClick={() => void state.run()} className="btn btn-ghost py-1.5 text-[12.5px]">
              <RefreshCw size={13} aria-hidden="true" /> Coba lagi
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function Summary({ state }: { state: InspectorState }) {
  const r = state.report!
  const m = r.metrics
  const p = r.potential
  const pot = savingText(p)
  const tiles: { label: string; value: string; warn?: boolean }[] = [
    { label: 'Aktivitas', value: String(m.activities) },
    { label: 'Serah terima', value: String(m.handoffs) },
    { label: 'Persetujuan', value: String(m.approvals) },
    { label: 'Loop perbaikan', value: String(m.reworkLoops), warn: m.reworkLoops > 0 },
    { label: 'SLA tercatat', value: `${m.slaCoverage}%`, warn: m.slaCoverage < 100 },
  ]
  return (
    <div className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-rule bg-paper p-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0">
        <p className="serif text-[28px] leading-none text-ink">
          {r.findings.length} temuan
          {pot && (
            <span className="ml-2 inline-flex items-center gap-1.5 align-middle font-sans text-[13px] font-medium text-ok">
              <Scissors size={14} aria-hidden="true" /> potensi pangkas {pot}
            </span>
          )}
        </p>
        <p className="mt-1.5 text-[12.5px] text-muted">
          {INSPECT_KINDS.map((k) => `${r.findings.filter((f) => f.kind === k).length} ${KIND_LABEL[k].toLowerCase()}`).join(' · ')}
          {m.slaMinutes > 0 && ` · total SLA tercatat ${fmtMinutes(m.slaMinutes)}`}
          {m.openQuestions > 0 && ` · ${m.openQuestions} pertanyaan masih terbuka`}
        </p>
      </div>
      <dl className="grid grid-cols-3 gap-x-5 gap-y-2 sm:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.label}>
            <dt className="mono-label text-muted">{t.label}</dt>
            <dd className={`serif text-[26px] leading-none tabular-nums ${t.warn ? 'text-warn-ink' : 'text-ink'}`}>{t.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function FindingCard({ f, nodes, onFocusNode, onSelectRef }: { f: InspectFinding; nodes: Map<string, PNode>; onFocusNode: (id: string) => void; onSelectRef: (r: Ref) => void }) {
  const [open, setOpen] = useState(f.impact !== 'rendah')
  const saving = savingText(f.saving)
  return (
    <article className={`rounded-[var(--radius-card)] border bg-surface shadow-soft ${f.impact === 'tinggi' ? 'border-bad/40' : 'border-rule'}`}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-start gap-3 px-4 py-3 text-left">
        <span className={`mt-0.5 shrink-0 rounded-[4px] border px-1.5 py-0.5 font-mono text-[10.5px] font-semibold ${IMPACT[f.impact].cls}`}>{IMPACT[f.impact].label}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-semibold leading-snug text-ink">{f.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted">
            <span className={`rounded-[3px] px-1.5 py-0.5 font-semibold ${KIND_CLS[f.kind]}`}>{KIND_LABEL[f.kind]}</span>
            {f.id} · {PATTERN_LABEL[f.pattern]}
            {saving && <span className="text-ok">· pangkas {saving}</span>}
          </span>
        </span>
        <ChevronDown size={15} className={`mt-1 shrink-0 text-faint transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="space-y-3 border-t border-rule px-4 py-3">
          <p className="text-[13.5px] leading-relaxed text-ink-2">{f.issue}</p>
          {f.quote && <blockquote className="border-l-2 border-warn pl-3 text-[13px] italic text-ink-2">“{f.quote}”</blockquote>}
          {(f.nodeIds.length > 0 || f.refs.length > 0) && (
            <div>
              <p className="mono-label mb-1.5 text-muted">Elemen & sumber</p>
              <div className="flex flex-wrap gap-1.5">
                {f.nodeIds.map((id) => {
                  const n = nodes.get(id)
                  const cut = f.removableIds.includes(id)
                  return (
                    <button
                      key={id}
                      onClick={() => onFocusNode(id)}
                      title={cut ? 'Disarankan dihapus/digabung · tampilkan di diagram' : 'Tampilkan di diagram'}
                      className={`rounded-[6px] border px-2 py-1 text-left text-[12px] hover:border-accent hover:bg-accent-soft ${cut ? 'border-ok/50 bg-ok-soft text-ink line-through decoration-ok/70' : 'border-rule-2 bg-surface text-ink'}`}
                    >
                      {n?.label || id}
                      {n && <span className="ml-1 font-mono text-[10px] text-muted no-underline">{kindLabel(n)}</span>}
                    </button>
                  )
                })}
                {f.refs.map((r) => (
                  <button key={r} onClick={() => onSelectRef(r)} className="rounded-[6px] border border-rule-2 bg-paper px-2 py-1 font-mono text-[11px] text-ink-2 hover:border-accent" title="Sorot kalimat SOP">
                    {r}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="rounded-[10px] border border-accent-line/60 bg-accent-soft/60 px-3 py-2.5">
            <p className="mono-label text-accent-strong">Saran</p>
            <p className="mt-1 text-[13px] leading-relaxed text-ink">{f.suggestion}</p>
          </div>
          <p className="text-[12px] leading-snug text-muted">
            <span className="font-medium text-ink-2">
              {f.origin === 'ai' ? 'Inspector Agent' : f.review.verdict === 'belum_ditinjau' ? 'Detektor sistem' : `Detektor sistem, ${f.review.verdict} Inspector Agent`}:
            </span>{' '}
            {f.review.note}
          </p>
        </div>
      )}
    </article>
  )
}

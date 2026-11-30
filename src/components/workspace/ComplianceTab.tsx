import { AlertTriangle, Building2, CheckCircle2, ChevronDown, FileUp, Landmark, Play, RefreshCw, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import {
  CATEGORY_LABEL,
  type ClauseHit,
  type ComplianceFinding,
  type MappingStatus,
  type RegulationSummary,
  type Severity,
} from '@shared/compliance'
import type { Graph, PNode } from '@shared/types'
import { useAk } from '../../lib/ak'
import type { ComplianceState } from '../../lib/useCompliance'
import { kindLabel } from '../../lib/notation'

const STAGES = ['Knowledge graph', 'Retrieval pasal', 'Compliance Agent', 'Audit Agent', 'Rekonsiliasi']

const SEV: Record<Severity, { label: string; cls: string }> = {
  tinggi: { label: 'Tinggi', cls: 'bg-bad-soft text-bad-ink border-bad/40' },
  sedang: { label: 'Sedang', cls: 'bg-warn-soft text-warn-ink border-warn/40' },
  rendah: { label: 'Rendah', cls: 'bg-paper-2 text-ink-2 border-rule-2' },
}

const STATUS: Record<MappingStatus, { label: string; cls: string }> = {
  melanggar: { label: 'Melanggar', cls: 'bg-bad-soft text-bad-ink' },
  perhatian: { label: 'Perlu perhatian', cls: 'bg-warn-soft text-warn-ink' },
  patuh: { label: 'Patuh', cls: 'bg-ok-soft text-ok' },
}

function allNodes(g: Graph, out = new Map<string, PNode>()) {
  for (const n of g.nodes) {
    out.set(n.id, n)
    if (n.children) allNodes(n.children, out)
  }
  return out
}

const fmtDate = (iso: string) => new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })

export default function ComplianceTab({ state, graph, onFocusNode }: { state: ComplianceState; graph: Graph; onFocusNode: (id: string) => void }) {
  const nodes = useMemo(() => allNodes(graph), [graph])
  const { report, running, stale } = state
  return (
    <div className="grid grid-cols-1 gap-5 p-4 sm:p-5 xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
      <RegulationLibrary state={state} />
      <div className="min-w-0 space-y-4">
        {running || state.error || !report ? (
          <RunStatus state={state} />
        ) : (
          <>
            {stale && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-warn/40 bg-warn-soft/70 px-4 py-3 text-[13px] text-warn-ink">
                <span className="flex items-center gap-2">
                  <AlertTriangle size={15} aria-hidden="true" /> Jawaban pertanyaan berubah setelah pemeriksaan ini. Hasil di bawah untuk versi diagram sebelumnya.
                </span>
                <button onClick={() => void state.run()} className="btn btn-ghost py-1.5 text-[12.5px]">
                  <RefreshCw size={13} aria-hidden="true" /> Periksa ulang
                </button>
              </div>
            )}
            <Summary state={state} total={[...nodes.values()].filter((n) => n.kind !== 'annotation' && n.kind !== 'placeholder').length} />
            {report.findings.length > 0 ? (
              <section aria-label="Temuan kepatuhan" className="space-y-3">
                {report.findings.map((f) => (
                  <FindingCard key={f.id} f={f} nodes={nodes} onFocusNode={onFocusNode} />
                ))}
              </section>
            ) : (
              <p className="flex items-center gap-2 rounded-[var(--radius-card)] border border-ok/40 bg-ok-soft px-4 py-3 text-[13.5px] text-ink">
                <ShieldCheck size={16} className="text-ok" aria-hidden="true" /> Tidak ada temuan yang lolos Audit Agent untuk regulasi yang dipilih.
              </p>
            )}
            <MappingTable state={state} nodes={nodes} onFocusNode={onFocusNode} />
            {report.rejected.length > 0 && (
              <details className="rounded-[var(--radius-card)] border border-rule bg-paper px-4 py-3">
                <summary className="cursor-pointer text-[13px] font-medium text-ink-2">{report.rejected.length} temuan awal dibuang Audit Agent atau validator</summary>
                <ul className="mt-2 space-y-1.5 text-[12.5px] leading-snug text-muted">
                  {report.rejected.map((r, i) => (
                    <li key={i}>
                      <span className="font-medium text-ink-2">{r.title}</span>: {r.reason}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <details className="rounded-[var(--radius-card)] border border-rule bg-paper px-4 py-3">
              <summary className="cursor-pointer text-[13px] font-medium text-ink-2">Jejak pemeriksaan</summary>
              <ol className="mt-2 space-y-1 font-mono text-[11.5px] text-muted">
                {report.log.map((l) => (
                  <li key={l.stage}>
                    <span className="text-ink-2">{l.stage}</span> · {l.detail}
                  </li>
                ))}
                <li>
                  {report.model} · {fmtDate(report.checkedAt)}
                </li>
              </ol>
            </details>
          </>
        )}
      </div>
    </div>
  )
}

function RegulationLibrary({ state }: { state: ComplianceState }) {
  // Penghapusan diizinkan untuk setiap akun workspace; batas hak tetap di AlurKerja.
  const { status } = useAk()
  const canDelete = (_r: RegulationSummary) => !!status?.connected
  const input = useRef<HTMLInputElement>(null)
  const { regs, selected } = state
  const ext = regs?.filter((r) => r.source === 'eksternal') ?? []
  const int = regs?.filter((r) => r.source === 'internal') ?? []
  const count = regs?.filter((r) => selected.has(r.id)).length ?? 0
  return (
    <aside className="min-w-0 space-y-4" aria-label="Pustaka regulasi">
      <div className="rounded-[var(--radius-card)] border border-rule bg-paper">
        <header className="flex items-center justify-between gap-2 border-b border-rule px-4 py-3">
          <h3 className="flex items-center gap-2 text-[14px] font-semibold">
            <Landmark size={15} className="text-muted" aria-hidden="true" /> Regulasi eksternal
          </h3>
          <span className="mono-label text-muted">bawaan</span>
        </header>
        <div className="flex flex-wrap gap-1.5 px-4 pt-3">
          {(['perbankan', 'pemerintah'] as const).map((s) => {
            const ids = ext.filter((r) => r.sectors.includes(s)).map((r) => r.id)
            const on = ids.length > 0 && ids.every((id) => selected.has(id))
            return (
              <button
                key={s}
                onClick={() => state.setMany(ids, !on)}
                aria-pressed={on}
                className={`rounded-full border px-2.5 py-1 text-[11.5px] capitalize transition-colors ${on ? 'border-ink bg-ink text-accent-ink' : 'border-rule-2 bg-surface text-ink-2 hover:border-accent-line'}`}
              >
                {s}
              </button>
            )
          })}
        </div>
        {state.loadError && <p className="px-4 pt-3 text-[12.5px] text-warn-ink">Pustaka gagal dimuat: {state.loadError}</p>}
        {!regs && !state.loadError && <p className="px-4 py-3 text-[12.5px] text-muted">Memuat pustaka…</p>}
        <ul className="max-h-[300px] space-y-0.5 overflow-y-auto p-2 scroll-thin">
          {ext.map((r) => (
            <RegRow key={r.id} r={r} on={selected.has(r.id)} onToggle={() => state.toggle(r.id)} />
          ))}
        </ul>
        <p className="border-t border-rule px-4 py-2.5 text-[11.5px] leading-snug text-muted">
          Isi pasal bawaan berupa ringkasan, bukan kutipan resmi. Verifikasi ke naskah resmi sebelum dijadikan dasar keputusan.
        </p>
      </div>

      <div className="rounded-[var(--radius-card)] border border-rule bg-paper">
        <header className="flex items-center justify-between gap-2 border-b border-rule px-4 py-3">
          <h3 className="flex items-center gap-2 text-[14px] font-semibold">
            <Building2 size={15} className="text-muted" aria-hidden="true" /> Regulasi internal
          </h3>
          <span className="mono-label max-w-[50%] truncate text-muted" title={status?.tenant}>
            {status?.tenant}
          </span>
        </header>
        <div className="p-3">
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const f = e.dataTransfer.files[0]
              if (f && !state.uploading) void state.upload(f)
            }}
            disabled={!!state.uploading}
            className="flex w-full flex-col items-center gap-1.5 rounded-[12px] border-2 border-dashed border-rule-2 bg-surface px-4 py-4 text-center transition-colors hover:border-accent-line disabled:cursor-wait"
          >
            {state.uploading ? (
              <>
                <RefreshCw size={18} className="animate-spin text-accent" aria-hidden="true" />
                <span className="text-[13px] font-medium text-ink">Membaca ketentuan…</span>
                <span className="max-w-full truncate font-mono text-[11px] text-muted">{state.uploading}</span>
              </>
            ) : (
              <>
                <FileUp size={18} className="text-accent" aria-hidden="true" />
                <span className="text-[13px] font-medium text-ink">Unggah kebijakan, pedoman, atau peraturan direksi</span>
                <span className="font-mono text-[11px] text-muted">.docx · .pdf · .txt · maks. 10 MB</span>
              </>
            )}
          </button>
          <input
            ref={input}
            type="file"
            accept=".docx,.pdf,.txt,.md"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void state.upload(f)
              e.target.value = ''
            }}
          />
          {state.uploadError && <p className="mt-2 text-[12.5px] leading-snug text-warn-ink">{state.uploadError}</p>}
        </div>
        {int.length > 0 ? (
          <ul className="space-y-0.5 px-2 pb-2">
            {int.map((r) => (
              <RegRow
                key={r.id}
                r={r}
                on={selected.has(r.id)}
                onToggle={() => state.toggle(r.id)}
                onDelete={
                  canDelete(r)
                    ? () => {
                        if (confirm(`Hapus "${r.title}" dari pustaka regulasi internal perusahaan?`)) void state.remove(r.id)
                      }
                    : undefined
                }
              />
            ))}
          </ul>
        ) : (
          <p className="px-4 pb-3 text-[12px] leading-snug text-muted">Belum ada. Ketentuan yang diunggah hanya terlihat oleh anggota perusahaan ini dan bisa dipakai untuk SOP lain.</p>
        )}
      </div>

      <button onClick={() => void state.run()} disabled={!count || state.running} className="btn btn-primary w-full justify-center py-3">
        {state.running ? <RefreshCw size={15} className="animate-spin" aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
        {state.report ? 'Periksa ulang' : 'Periksa kepatuhan'} ({count} regulasi)
      </button>
    </aside>
  )
}

function RegRow({ r, on, onToggle, onDelete }: { r: RegulationSummary; on: boolean; onToggle: () => void; onDelete?: () => void }) {
  return (
    <li className={`flex items-start gap-2 rounded-[8px] px-2 py-2 ${on ? 'bg-surface' : ''}`}>
      <input id={`reg-${r.id}`} type="checkbox" checked={on} onChange={onToggle} className="mt-1 accent-[var(--color-accent)]" />
      <label htmlFor={`reg-${r.id}`} className="min-w-0 flex-1 cursor-pointer">
        <span className="block font-mono text-[11px] font-semibold text-accent-strong">{r.code}</span>
        <span className="block text-[12.5px] leading-snug text-ink">{r.title}</span>
        <span className="mt-0.5 block font-mono text-[10.5px] text-muted">
          {r.clauseCount} {r.source === 'internal' ? 'ketentuan' : 'pasal'} · {r.sectors.join(', ')}
          {r.fileName && ` · ${r.fileName}`}
          {r.uploadedBy && ` · ${r.uploadedBy.name}`}
        </span>
      </label>
      {onDelete && (
        <button onClick={onDelete} className="rounded p-1 text-faint hover:bg-paper-2 hover:text-bad-ink" aria-label={`Hapus ${r.title}`}>
          <Trash2 size={13} />
        </button>
      )}
    </li>
  )
}

function RunStatus({ state }: { state: ComplianceState }) {
  if (!state.running && !state.error && !Object.keys(state.stages).length) {
    return (
      <div className="rounded-[var(--radius-card)] border border-dashed border-rule-2 p-6">
        <ShieldAlert size={22} className="text-accent" aria-hidden="true" />
        <p className="mt-3 text-[15px] font-semibold text-ink">Governance & Compliance Guardrail</p>
        <p className="mt-1.5 max-w-[46rem] text-[13.5px] leading-relaxed text-muted">
          Setiap elemen diagram dipetakan ke pasal regulasi eksternal dan ketentuan internal perusahaan. Pasal kandidat diambil lewat knowledge graph (konsep elemen,
          tetangga di alur, dan kemiripan teks). Compliance Agent menandai risiko dan menyarankan revisi alur. Audit Agent memeriksa ulang setiap temuan dan membuang yang
          tidak didukung pasal.
        </p>
      </div>
    )
  }
  return (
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
        <p className="mt-4 flex items-start gap-2 text-[13px] leading-snug text-warn-ink">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {state.error}
        </p>
      )}
    </div>
  )
}

function Summary({ state, total }: { state: ComplianceState; total: number }) {
  const r = state.report!
  const by = (s: Severity) => r.findings.filter((f) => f.severity === s).length
  const verdict = by('tinggi')
    ? { t: 'Belum layak produksi', d: 'Ada temuan tinggi yang harus diperbaiki di alur sebelum deploy.', cls: 'text-bad-ink' }
    : by('sedang')
      ? { t: 'Perlu perbaikan', d: 'Kontrol wajib belum terlihat di alur.', cls: 'text-warn-ink' }
      : by('rendah')
        ? { t: 'Layak dengan catatan', d: 'Hanya catatan dokumentasi.', cls: 'text-ink' }
        : { t: 'Tidak ada temuan', d: 'Untuk regulasi yang dipilih.', cls: 'text-ok' }
  const ext = r.regulations.filter((x) => x.source === 'eksternal').length
  return (
    <div className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-rule bg-paper p-4 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <p className={`serif text-[28px] leading-none ${verdict.cls}`}>{verdict.t}</p>
        <p className="mt-1.5 text-[12.5px] text-muted">
          {verdict.d} Diperiksa terhadap {ext} regulasi eksternal dan {r.regulations.length - ext} regulasi internal, {r.candidates} pasal kandidat.
        </p>
      </div>
      <dl className="grid grid-cols-4 gap-x-5">
        {(['tinggi', 'sedang', 'rendah'] as const).map((s) => (
          <div key={s}>
            <dt className="mono-label text-muted">{SEV[s].label}</dt>
            <dd className={`serif text-[30px] leading-none tabular-nums ${s === 'tinggi' && by(s) ? 'text-bad-ink' : s === 'sedang' && by(s) ? 'text-warn-ink' : 'text-ink'}`}>{by(s)}</dd>
          </div>
        ))}
        <div>
          <dt className="mono-label text-muted">Terpetakan</dt>
          <dd className="serif text-[30px] leading-none tabular-nums text-accent-strong">
            {r.mappings.length}
            <span className="text-[16px] text-muted">/{total}</span>
          </dd>
        </div>
      </dl>
    </div>
  )
}

function ClauseChip({ c }: { c: ClauseHit }) {
  return (
    <details className="group rounded-[8px] border border-rule bg-surface px-2.5 py-1.5 open:w-full">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[12px]">
        <span className={`rounded-[3px] px-1 font-mono text-[9.5px] font-semibold uppercase ${c.source === 'internal' ? 'bg-ok-soft text-ok' : 'bg-accent-soft text-accent-strong'}`}>{c.source}</span>
        <span className="font-medium text-ink">
          {c.code} {c.ref}
        </span>
        <span className="text-muted">· {c.title}</span>
        <ChevronDown size={12} className="text-faint transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <p className="mt-1.5 text-[12px] leading-snug text-ink-2">{c.text}</p>
    </details>
  )
}

function NodeChip({ n, id, onClick }: { n?: PNode; id: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="rounded-[6px] border border-rule-2 bg-surface px-2 py-1 text-left text-[12px] text-ink hover:border-accent hover:bg-accent-soft" title="Tampilkan di diagram">
      {n?.label || id}
      {n && <span className="ml-1 font-mono text-[10px] text-muted">{kindLabel(n)}</span>}
    </button>
  )
}

function FindingCard({ f, nodes, onFocusNode }: { f: ComplianceFinding; nodes: Map<string, PNode>; onFocusNode: (id: string) => void }) {
  const [open, setOpen] = useState(f.severity === 'tinggi')
  return (
    <article className={`rounded-[var(--radius-card)] border bg-surface shadow-soft ${f.severity === 'tinggi' ? 'border-bad/40' : 'border-rule'}`}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-start gap-3 px-4 py-3 text-left">
        <span className={`mt-0.5 shrink-0 rounded-[4px] border px-1.5 py-0.5 font-mono text-[10.5px] font-semibold ${SEV[f.severity].cls}`}>{SEV[f.severity].label}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-semibold leading-snug text-ink">{f.title}</span>
          <span className="mt-0.5 block font-mono text-[11px] text-muted">
            {f.id} · {CATEGORY_LABEL[f.category]} · {f.clauses.map((c) => `${c.code} ${c.ref}`).join(' · ')}
          </span>
        </span>
        <ChevronDown size={15} className={`mt-1 shrink-0 text-faint transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="space-y-3 border-t border-rule px-4 py-3">
          <p className="text-[13.5px] leading-relaxed text-ink-2">{f.issue}</p>
          <div>
            <p className="mono-label mb-1.5 text-muted">Elemen</p>
            <div className="flex flex-wrap gap-1.5">
              {f.nodeIds.map((id) => (
                <NodeChip key={id} id={id} n={nodes.get(id)} onClick={() => onFocusNode(id)} />
              ))}
              {f.refs.length > 0 && <span className="self-center font-mono text-[11px] text-muted">sumber {f.refs.join(', ')}</span>}
            </div>
          </div>
          <div>
            <p className="mono-label mb-1.5 text-muted">Dasar</p>
            <div className="flex flex-wrap gap-1.5">
              {f.clauses.map((c) => (
                <ClauseChip key={`${c.regulationId}:${c.clauseId}`} c={c} />
              ))}
            </div>
          </div>
          <div className="rounded-[10px] border border-accent-line/60 bg-accent-soft/60 px-3 py-2.5">
            <p className="mono-label text-accent-strong">Saran revisi alur</p>
            <p className="mt-1 text-[13px] leading-relaxed text-ink">{f.suggestion}</p>
          </div>
          <p className="text-[12px] leading-snug text-muted">
            <span className="font-medium text-ink-2">
              Audit Agent {f.origin === 'audit' ? 'menambahkan temuan ini' : f.audit.verdict === 'diubah' ? 'mengoreksi' : 'mengonfirmasi'}:
            </span>{' '}
            {f.audit.note}
          </p>
        </div>
      )}
    </article>
  )
}

function MappingTable({ state, nodes, onFocusNode }: { state: ComplianceState; nodes: Map<string, PNode>; onFocusNode: (id: string) => void }) {
  const r = state.report!
  if (!r.mappings.length) return null
  return (
    <details className="rounded-[var(--radius-card)] border border-rule bg-paper" open={r.mappings.length <= 12}>
      <summary className="cursor-pointer px-4 py-3 text-[14px] font-semibold">Pemetaan elemen → pasal ({r.mappings.length})</summary>
      <div className="overflow-x-auto border-t border-rule scroll-thin">
        <table className="w-full min-w-[760px] table-fixed border-collapse text-[12.5px]">
          <thead>
            <tr className="bg-paper-2 text-left font-mono text-[10.5px] text-muted uppercase">
              <th className="w-[22%] px-3 py-2 font-medium">Elemen</th>
              <th className="w-[13%] px-3 py-2 font-medium">Status</th>
              <th className="w-[30%] px-3 py-2 font-medium">Pasal</th>
              <th className="px-3 py-2 font-medium">Catatan</th>
            </tr>
          </thead>
          <tbody>
            {r.mappings.map((m) => (
              <tr key={m.nodeId} className="border-t border-rule align-top">
                <td className="px-3 py-2">
                  <NodeChip id={m.nodeId} n={nodes.get(m.nodeId)} onClick={() => onFocusNode(m.nodeId)} />
                </td>
                <td className="px-3 py-2">
                  <span className={`rounded-[4px] px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${STATUS[m.status].cls}`}>{STATUS[m.status].label}</span>
                </td>
                <td className="px-3 py-2">
                  <ul className="space-y-0.5">
                    {m.clauses.map((c) => (
                      <li key={`${c.regulationId}:${c.clauseId}`} title={c.text} className="leading-snug">
                        <span className={`mr-1 font-mono text-[9.5px] font-semibold uppercase ${c.source === 'internal' ? 'text-ok' : 'text-accent-strong'}`}>{c.source === 'internal' ? 'int' : 'eks'}</span>
                        {c.code} {c.ref}
                      </li>
                    ))}
                  </ul>
                </td>
                <td className="px-3 py-2 leading-snug text-ink-2">{m.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

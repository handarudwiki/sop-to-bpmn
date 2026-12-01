import { Activity, FileCheck, FileText, FolderKanban, Layers, MessageCircle, ShieldAlert, TriangleAlert, Upload } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import AppShell, { PageHeader } from '../components/AppShell'
import DecisionTips from '../components/DecisionTips'
import { useAk } from '../lib/ak'
import { analysisOf, useInsightLog } from '../lib/insights'
import { domainById } from '@shared/domain'
import { ago, demoSops, DOT, STATUS_TONE, useSops } from '../lib/sops'
import { GATE_NAMES, gatesOf, STATUS_LABEL, type SopListItem } from '@shared/sop'

const GATE_COLOR = ['var(--color-accent-strong)', 'var(--color-accent)', 'var(--color-glow-indigo)', 'var(--color-glow-lilac)', 'var(--color-glow-sky)', 'var(--color-warn)']

function Kpi({ label, value, note, icon: Icon, badge, hi }: { label: string; value: ReactNode; note: string; icon: typeof FileText; badge?: string; hi?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-col gap-4 rounded-[20px] p-[22px] ${hi ? 'bg-gradient-to-br from-accent to-accent-strong text-accent-ink' : 'panel'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`flex h-10 w-10 items-center justify-center rounded-[12px] ${hi ? 'bg-white/15' : 'bg-accent-soft'}`}>
          <Icon size={19} className={hi ? 'text-white' : 'text-accent'} aria-hidden="true" />
        </span>
        {badge && <span className={`rounded-full px-2 py-1 text-[11.5px] font-bold ${hi ? 'bg-surface text-accent-strong' : 'bg-ok-soft text-ok'}`}>{badge}</span>}
      </div>
      <div className="min-w-0">
        <p className={`text-[13px] font-semibold ${hi ? 'text-white/80' : 'text-muted'}`}>{label}</p>
        <p className="mt-1.5 flex flex-wrap items-end gap-x-2.5 gap-y-1">
          <span className={`text-[34px] leading-none font-extrabold tracking-[-0.03em] ${hi ? 'text-white' : 'text-ink'}`}>{value}</span>
          <span className={`pb-1 text-[12px] ${hi ? 'text-white/75' : 'text-muted'}`}>{note}</span>
        </p>
      </div>
    </div>
  )
}

function GateRings({ items }: { items: SopListItem[] }) {
  const pct = GATE_NAMES.map((_, i) => (items.length ? Math.round((100 * items.filter((s) => gatesOf(s.summary)[i].state === 'ok').length) / items.length) : 0))
  const worst = pct.indexOf(Math.min(...pct))
  const blocked = items.filter((s) => gatesOf(s.summary)[worst].state !== 'ok').length
  return (
    <section className="panel flex flex-col gap-4 p-[22px]" aria-label="Status gerbang">
      <div>
        <h2 className="text-[16px] font-extrabold">Status gerbang</h2>
        <p className="mt-0.5 text-[12px] text-muted">Persentase SOP yang lolos tiap gerbang</p>
      </div>
      <div className="flex items-center gap-5">
        <svg width="168" height="168" viewBox="0 0 168 168" className="shrink-0" role="img" aria-label={GATE_NAMES.map((g, i) => `${g} ${pct[i]}%`).join(', ')}>
          {pct.map((p, i) => {
            const r = 76 - i * 12
            const c = 2 * Math.PI * r
            return (
              <g key={i} transform="rotate(-90 84 84)">
                <circle cx="84" cy="84" r={r} fill="none" stroke="var(--color-paper-2)" strokeWidth="9" />
                <circle cx="84" cy="84" r={r} fill="none" stroke={GATE_COLOR[i]} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(c * p) / 100} ${c}`} />
              </g>
            )
          })}
        </svg>
        <ul className="min-w-0 flex-1 space-y-3">
          {GATE_NAMES.map((g, i) => (
            <li key={g} className="flex items-center gap-2 text-[12.5px]">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: GATE_COLOR[i] }} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-ink-2">{g}</span>
              <span className="font-extrabold text-ink tabular-nums">{pct[i]}%</span>
            </li>
          ))}
        </ul>
      </div>
      {items.length > 0 && blocked > 0 && (
        <p className="flex gap-2.5 rounded-[12px] bg-warn-soft px-3.5 py-3 text-[12px] leading-snug text-warn-ink">
          <TriangleAlert size={16} className="mt-px shrink-0" aria-hidden="true" />
          {GATE_NAMES[worst]} paling sering menahan: {blocked} SOP belum lolos.
        </p>
      )}
    </section>
  )
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

function monthlyCounts(items: SopListItem[], now = new Date()) {
  const keys = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1)
    return { y: d.getFullYear(), m: d.getMonth() }
  })
  const at = (iso: string | undefined, k: { y: number; m: number }) => {
    if (!iso) return false
    const d = new Date(iso)
    return d.getFullYear() === k.y && d.getMonth() === k.m
  }
  return keys.map((k) => ({ label: MONTHS[k.m], made: items.filter((s) => at(s.createdAt, k)).length, deployed: items.filter((s) => at(s.deployed?.at, k)).length }))
}

function ConversionChart({ items }: { items: SopListItem[] }) {
  const data = monthlyCounts(items)
  const max = Math.max(4, ...data.map((d) => d.made))
  const step = Math.ceil(max / 4)
  const top = step * 4
  return (
    <section className="panel min-w-0 flex-1 p-[22px]" aria-label="Konversi SOP">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-extrabold">Konversi SOP ke AlurKerja</h2>
          <p className="mt-0.5 text-[12px] text-muted">SOP diekstraksi dan yang sudah ter-deploy, 6 bulan terakhir</p>
        </div>
        <ul className="flex gap-4 text-[12px] text-ink-2">
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-accent-line" aria-hidden="true" /> Diekstraksi
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-accent" aria-hidden="true" /> Ter-deploy
          </li>
        </ul>
      </div>
      <div className="mt-5 flex gap-3">
        <div className="flex h-[210px] flex-col justify-between pb-6 font-mono text-[11px] text-faint" aria-hidden="true">
          {[4, 3, 2, 1, 0].map((i) => (
            <span key={i}>{i * step}</span>
          ))}
        </div>
        <div className="flex h-[210px] flex-1 items-end justify-around" role="img" aria-label={data.map((d) => `${d.label}: ${d.made} diekstraksi, ${d.deployed} ter-deploy`).join('; ')}>
          {data.map((d, i) => (
            <div key={d.label + i} className="flex h-full flex-col items-center justify-end gap-2">
              {i === data.length - 1 && (d.made > 0 || d.deployed > 0) && (
                <span className="rounded-[8px] bg-graphite px-2 py-1 text-[11px] font-bold text-white tabular-nums">
                  {d.made} · {d.deployed}
                </span>
              )}
              <div className="flex items-end gap-1.5">
                <span className="w-[22px] rounded-t-[7px] rounded-b-[3px] bg-accent-line" style={{ height: Math.max(3, (d.made / top) * 176) }} />
                <span className="w-[22px] rounded-t-[7px] rounded-b-[3px] bg-accent" style={{ height: Math.max(3, (d.deployed / top) * 176) }} />
              </div>
              <span className="text-[12px] text-muted">{d.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function ReviewQueue({ items, demo }: { items: SopListItem[]; demo: boolean }) {
  const queue = items.filter((s) => s.status !== 'terdeploy').slice(0, 6)
  return (
    <section className="panel min-w-0 overflow-hidden" aria-label="Antrean review SOP">
      <div className="flex flex-wrap items-start justify-between gap-3 px-[22px] pt-[22px] pb-3">
        <div>
          <h2 className="text-[16px] font-extrabold">Antrean review SOP</h2>
          <p className="mt-0.5 text-[12px] text-muted">Draf yang menunggu keputusan sebelum dikirim ke AlurKerja</p>
        </div>
        <a href="#/sop" className="btn btn-line px-3.5 py-2.5 text-[12.5px]">
          <FolderKanban size={14} aria-hidden="true" /> Semua SOP
        </a>
      </div>
      {queue.length === 0 ? (
        <p className="px-[22px] pb-6 text-[13px] text-muted">Tidak ada SOP yang menunggu review.</p>
      ) : (
        <div className="scroll-thin overflow-x-auto px-3 pb-3">
          <table className="w-full min-w-[760px] text-[13px]">
            <thead>
              <tr className="bg-paper-2 text-left font-mono text-[10.5px] tracking-[0.08em] text-muted">
                {['SOP', 'Sumber', 'Gerbang', 'Pertanyaan', 'Status', 'Diperbarui'].map((h, i) => (
                  <th key={h} className={`px-3 py-3 font-medium ${i === 0 ? 'rounded-l-[10px]' : ''} ${i === 5 ? 'rounded-r-[10px]' : ''}`}>
                    {h.toUpperCase()}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {queue.map((s) => (
                <tr key={s.id} className="border-t border-rule">
                  <td className="px-3 py-3">
                    <a href={`#/workspace/${s.id}`} className="flex items-center gap-3 font-bold text-ink hover:text-accent-strong">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-accent-soft">
                        <FileText size={15} className="text-accent" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 truncate">{s.title}</span>
                    </a>
                  </td>
                  <td className="max-w-[220px] truncate px-3 py-3 text-ink-2">{demo ? 'SOP contoh' : s.fileName}</td>
                  <td className="px-3 py-3">
                    <span className="flex gap-1.5" title={gatesOf(s.summary).map((g) => `${g.name}: ${g.note}`).join('\n')}>
                      {gatesOf(s.summary).map((g) => (
                        <span key={g.name} className={`h-2.5 w-2.5 rounded-full ${DOT[g.state]}`} />
                      ))}
                    </span>
                  </td>
                  <td className={`px-3 py-3 font-mono ${s.summary.openQuestions ? 'text-ink' : 'text-faint'}`}>{s.summary.openQuestions}</td>
                  <td className="px-3 py-3">
                    <span className={`rounded-full px-2.5 py-1 text-[11.5px] font-bold ${STATUS_TONE[s.status]}`}>{STATUS_LABEL[s.status]}</span>
                  </td>
                  <td className="px-3 py-3 text-[12.5px] text-muted">{ago(s.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export default function Dashboard() {
  const ak = useAk()
  const lib = useSops(ak.connected)
  const demo = !ak.connected
  const items = useMemo(() => (demo ? demoSops() : lib.items), [demo, lib.items])
  const log = useInsightLog()
  const intel = analysisOf(log)
  const readyIntel = Object.values(intel.needs).filter((n) => n.ok).length

  const ready = items.filter((s) => s.status === 'siap' || s.status === 'terdeploy').length
  const openQ = items.reduce((a, s) => a + s.summary.openQuestions, 0)
  const withFindings = items.filter((s) => s.summary.findings.length).length
  const week = items.filter((s) => s.createdAt && Date.now() - Date.parse(s.createdAt) < 7 * 864e5).length
  const today = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <AppShell active="dashboard">
      <PageHeader
        title="Dashboard"
        subtitle={demo ? `${today} · mode demo dengan ${items.length} SOP contoh. Masuk untuk melihat SOP perusahaan Anda.` : `${today} · ${items.length} SOP di workspace ${ak.org?.organizationName ?? ak.status?.tenant ?? ''}`}
        badge={demo ? <span className="rounded-full bg-warn-soft px-2.5 py-1 font-mono text-[10.5px] font-semibold text-warn-ink">MODE DEMO</span> : undefined}
        actions={
          <>
            <a href="#/sop" className="btn btn-line">
              <Layers size={15} aria-hidden="true" /> Proses batch
            </a>
            <a href="#/workspace" className="btn btn-accent">
              <Upload size={15} aria-hidden="true" /> Unggah SOP
            </a>
          </>
        }
      />
      {!demo && lib.error && (
        <p role="alert" className="mb-5 rounded-[14px] bg-bad-soft px-4 py-3 text-[13px] text-bad-ink">
          Pustaka SOP tidak bisa dimuat: {lib.error}
        </p>
      )}
      {!demo && lib.loaded && !lib.error && items.length === 0 ? (
        <section className="panel flex flex-col items-center gap-4 px-6 py-16 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-[16px] bg-accent-soft">
            <FileCheck size={26} className="text-accent" aria-hidden="true" />
          </span>
          <h2 className="text-[20px] font-extrabold">Belum ada SOP di workspace ini</h2>
          <p className="max-w-[460px] text-[14px] leading-relaxed text-muted">Unggah satu SOP untuk melihat draf BPMN, pertanyaan konfirmasi, dan status gerbangnya. Dokumen berisi banyak prosedur bisa diproses sekaligus.</p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <a href="#/workspace" className="btn btn-accent">
              <Upload size={15} aria-hidden="true" /> Unggah SOP
            </a>
            <a href="#/sop" className="btn btn-line">
              <Layers size={15} aria-hidden="true" /> Proses banyak prosedur
            </a>
          </div>
        </section>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
            <div className="grid gap-5 sm:grid-cols-2">
              <Kpi hi label="SOP siap kirim" value={ready} note={`dari ${items.length} SOP`} icon={FileCheck} badge={week ? `${week} baru minggu ini` : undefined} />
              <Kpi label="Pertanyaan terbuka" value={openQ} note="menunggu pemilik proses" icon={MessageCircle} />
              <Kpi label="Temuan kendali" value={withFindings} note="SOP perlu keputusan kendali" icon={ShieldAlert} />
              <Kpi
                label="Analisis Intelijen siap"
                value={`${readyIntel}/${Object.keys(intel.needs).length}`}
                note={`lensa ${domainById(intel.domain).name} · ${intel.cases} kasus ${log.source === 'alurkerja' ? 'nyata' : 'simulasi'}`}
                icon={Activity}
              />
            </div>
            <GateRings items={items} />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
            <ConversionChart items={items} />
            <DecisionTips />
          </div>
          <ReviewQueue items={items} demo={demo} />
        </div>
      )}
    </AppShell>
  )
}

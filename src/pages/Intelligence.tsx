import { motion } from 'motion/react'
import { Activity, ArrowRight, CircleCheck, Clock3, FileText, Repeat, Scale, Sparkles, TrendingDown } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { akPost, useAk } from '../lib/ak'
import Diagram from '../components/Diagram'
import { scenarios } from '../data/scenarios'
import { buildGraph } from '../lib/graph'
import { layoutGraph } from '@shared/layout'

// Semua angka di halaman ini simulasi.

const s = scenarios.find((x) => x.id === 'sop-ap')!
const graph = buildGraph(s, Object.fromEntries(s.questions.map((q) => [q.id, q.options[0].id])))
const layout = layoutGraph(graph)

const STEPS = [
  { ref: 'R1', task: 'Terima dan Periksa Berkas', role: 'Petugas Pelayanan', sop: '15 menit', sopMin: 15, actual: '22 menit', actualMin: 22, late: 18 },
  { ref: 'R2', task: 'Verifikasi Berkas Permohonan', role: 'Kepala Subbagian Umum', sop: '30 menit', sopMin: 30, actual: '41 menit', actualMin: 41, late: 27, note: '18% berkas dikembalikan' },
  { ref: 'R3', task: 'Susun Konsep Surat', role: 'Petugas Pelayanan', sop: '1 jam', sopMin: 60, actual: '52 menit', actualMin: 52, late: 9 },
  { ref: 'R4', task: 'Paraf Konsep Surat', role: 'Kepala Subbagian Umum', sop: '30 menit', sopMin: 30, actual: '18 menit', actualMin: 18, late: 4, note: 'dilewati 12%' },
  { ref: 'R5', task: 'Tandatangani Surat', role: 'Kepala Dinas', sop: '1 hari', sopMin: 480, actual: '2,4 hari', actualMin: 1152, late: 46, note: 'bottleneck' },
  { ref: 'R6', task: 'Serahkan Surat Keterangan', role: 'Petugas Pelayanan', sop: '15 menit', sopMin: 15, actual: '19 menit', actualMin: 19, late: 12 },
]

interface Rec {
  id: string
  ref: string
  kind: string
  title: string
  why: string
  evidence: string
  options: { id: string; label: string; save: number }[]
}

const RECS: Rec[] = [
  {
    id: 'r5',
    ref: 'R5',
    kind: 'BOTTLENECK',
    title: 'Tanda tangan Kepala Dinas menahan alur',
    why: '46% instance melewati waktu baku 1 hari. Antrean menumpuk saat Kepala Dinas tidak di tempat.',
    evidence: '59 dari 128 instance · median 2,4 hari',
    options: [
      { id: 'plh', label: 'Tetapkan Plh: Sekretaris Dinas menandatangani saat Kepala Dinas tidak di tempat', save: 0.9 },
      { id: 'tte', label: 'Tanda tangan elektronik (TTE) agar bisa dari mana saja', save: 0.7 },
      { id: 'esk', label: 'Timer eskalasi H+1 ke Sekretaris Dinas', save: 0.5 },
    ],
  },
  {
    id: 'r4',
    ref: 'R4',
    kind: 'KEPATUHAN SOP',
    title: 'Paraf Konsep Surat dilewati pada 12% instance',
    why: 'Kalimat R4 mewajibkan paraf, tetapi 15 instance langsung ke tanda tangan.',
    evidence: '15 dari 128 instance',
    options: [
      { id: 'wajib', label: 'Jadikan wajib di BPMN sehingga tidak bisa dilewati', save: 0 },
      { id: 'ubah', label: 'Ubah SOP: paraf opsional untuk surat berisiko rendah', save: 0.1 },
    ],
  },
  {
    id: 'r2',
    ref: 'R2',
    kind: 'REWORK',
    title: '18% berkas dikembalikan karena fotokopi KTP tidak terbaca',
    why: 'Setiap pengembalian menambah rata-rata 1,1 hari.',
    evidence: '23 dari 128 instance',
    options: [
      { id: 'nik', label: 'Verifikasi NIK tanpa salinan KTP (sejalan keputusan data pribadi)', save: 0.2 },
      { id: 'panduan', label: 'Tambah panduan unggah di form publik', save: 0.15 },
    ],
  },
]

const BASE_CYCLE = 2.9
const SOP_CYCLE = 1.3

export default function Intelligence() {
  const [pick, setPick] = useState<Record<string, string | null>>({ r5: null, r4: null, r2: null })
  const [drafted, setDrafted] = useState(false)
  const flagged = useMemo(() => new Set(['s_r5', 's_r4', 's_r2']), [])
  const save = RECS.reduce((a, r) => a + (r.options.find((o) => o.id === pick[r.id])?.save ?? 0), 0)
  const cycle = Math.max(SOP_CYCLE, +(BASE_CYCLE - save).toFixed(1))
  const onTime = Math.min(95, Math.round(54 + save * 22))
  const chosen = Object.values(pick).filter(Boolean).length

  return (
    <main className="relative">
      <div className="glow-top pointer-events-none absolute inset-x-0 top-0 h-[420px]" aria-hidden="true" />
      <div className="relative mx-auto max-w-[1600px] space-y-5 px-4 pt-8 pb-16 sm:px-6">
        <LiveProcesses />
        <div className="card flex flex-col gap-5 p-5 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.01em]">Intelijen proses</h1>
              <span className="rounded-[4px] bg-warn-soft px-2 py-1 font-mono text-[10.5px] font-semibold text-warn-ink">SEGERA · DATA SIMULASI</span>
            </div>
            <p className="mt-1.5 text-[13.5px] text-ink-2">
              {s.processName} · LIVE di AlurKerja · 30 hari terakhir. Eksekusi nyata dibandingkan dengan kalimat SOP sumbernya.
            </p>
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-3">
            {[
              ['128', 'Instance', 'text-ink'],
              [`${BASE_CYCLE.toLocaleString('id-ID')} hari`, `Waktu siklus (SOP ${SOP_CYCLE.toLocaleString('id-ID')} hari)`, 'text-warn-ink'],
              ['54%', 'Tepat waktu baku', 'text-warn-ink'],
              ['12%', 'Langkah dilewati', 'text-bad'],
              ['18%', 'Berkas dikembalikan', 'text-warn-ink'],
            ].map(([v, l, c]) => (
              <div key={l}>
                <dd className={`text-[24px] leading-none font-semibold tabular-nums ${c}`}>{v}</dd>
                <dt className="mt-1 text-[11.5px] text-muted">{l}</dt>
              </div>
            ))}
          </dl>
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
          <div className="min-w-0 space-y-5">
            <section className="card overflow-hidden" aria-label="Peta panas proses">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-3">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                  <Activity size={16} aria-hidden="true" /> Peta proses dari eksekusi
                </h2>
                <span className="text-[12px] text-muted">Disorot: langkah yang menyimpang dari SOP</span>
              </div>
              <div className="overflow-x-auto bg-paper p-1 scroll-thin">
                <Diagram graph={graph} layout={layout} processName={s.processName} activeRefs={new Set()} selectedNode={null} onSelectNode={() => {}} zoom={0.62} flagged={flagged} />
              </div>
            </section>

            <section className="card overflow-hidden" aria-label="Kepatuhan per kalimat SOP">
              <div className="border-b border-rule px-4 py-3">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                  <Clock3 size={16} aria-hidden="true" /> Waktu aktual vs waktu baku SOP
                </h2>
              </div>
              <ul className="divide-y divide-rule">
                {STEPS.map((st) => {
                  const ratio = st.actualMin / st.sopMin
                  const bad = ratio > 1.5
                  return (
                    <li key={st.ref} className={`grid grid-cols-[40px_minmax(0,1fr)_minmax(0,220px)_90px] items-center gap-3 px-4 py-2.5 ${bad ? 'bg-warn-soft/60' : ''}`}>
                      <span className="font-mono text-[11.5px] font-semibold text-accent-strong">{st.ref}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-medium text-ink">{st.task}</span>
                        <span className="block truncate text-[11.5px] text-muted">
                          {st.role}
                          {st.note && <span className={bad ? ' font-semibold text-warn-ink' : ' text-ink-2'}> · {st.note}</span>}
                        </span>
                      </span>
                      <span className="block">
                        <span className="relative block h-2 rounded-full bg-paper-2">
                          <span className="absolute inset-y-0 left-0 rounded-full bg-rule-2" style={{ width: `${Math.min(100, 100 / Math.max(1, ratio))}%` }} />
                          <motion.span
                            className={`absolute inset-y-0 left-0 rounded-full ${bad ? 'bg-warn' : ratio > 1 ? 'bg-accent-line' : 'bg-ok'}`}
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.min(100, (ratio / Math.max(1, ratio)) * 100)}%` }}
                            transition={{ duration: 0.9 }}
                          />
                        </span>
                        <span className="mt-1 flex justify-between font-mono text-[10.5px] text-muted">
                          <span>SOP {st.sop}</span>
                          <span className={bad ? 'font-semibold text-warn-ink' : ''}>aktual {st.actual}</span>
                        </span>
                      </span>
                      <span className={`text-right font-mono text-[12px] ${st.late > 30 ? 'font-semibold text-bad' : 'text-ink-2'}`}>{st.late}% telat</span>
                    </li>
                  )
                })}
              </ul>
            </section>
          </div>

          <aside className="card min-w-0 xl:self-start" aria-label="Rekomendasi">
            <div className="border-b border-rule px-4 py-3">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                <Sparkles size={16} className="text-accent" aria-hidden="true" /> Rekomendasi AI, dengan opsi
              </h2>
              <p className="mt-1 text-[12px] text-muted">Setiap rekomendasi menunjuk kalimat SOP dan bukti dari eksekusi. Anda memilih opsinya.</p>
            </div>
            <div className="space-y-3 p-3">
              {RECS.map((r) => (
                <article key={r.id} className="rounded-[12px] border border-rule p-3.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-[4px] bg-warn-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-warn-ink">{r.kind}</span>
                    <span className="rounded-[4px] bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent-strong">SOP {r.ref}</span>
                  </div>
                  <h3 className="mt-2 text-[14px] leading-snug font-semibold text-ink">{r.title}</h3>
                  <p className="mt-1 text-[12px] leading-relaxed text-ink-2">{r.why}</p>
                  <p className="mt-1 font-mono text-[10.5px] text-muted">Bukti: {r.evidence}</p>
                  <div className="mt-2.5 space-y-1.5">
                    {r.options.map((o) => {
                      const on = pick[r.id] === o.id
                      return (
                        <button
                          key={o.id}
                          onClick={() => setPick((p) => ({ ...p, [r.id]: on ? null : o.id }))}
                          aria-pressed={on}
                          className={`flex w-full items-start justify-between gap-2 rounded-[9px] border px-3 py-2 text-left text-[12.5px] transition-colors ${on ? 'border-accent bg-accent-soft text-accent-strong' : 'border-rule-2 text-ink hover:border-accent-line'}`}
                        >
                          <span>{o.label}</span>
                          {o.save > 0 && <span className="shrink-0 font-mono text-[10.5px] text-ok">−{o.save.toLocaleString('id-ID')} hari</span>}
                        </button>
                      )
                    })}
                  </div>
                </article>
              ))}
            </div>
            <div className="space-y-3 border-t border-rule p-4">
              <p className="mono-label text-muted">Simulasi what-if</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-[10px] bg-paper p-3">
                  <p className="flex items-center gap-1.5 text-[11.5px] text-muted">
                    <TrendingDown size={13} aria-hidden="true" /> Waktu siklus
                  </p>
                  <p className="mt-1 text-[22px] leading-none font-semibold text-ink tabular-nums">
                    {cycle.toLocaleString('id-ID')} <span className="text-[13px] font-normal text-muted">hari</span>
                  </p>
                  <p className="mt-1 font-mono text-[10.5px] text-muted">dari {BASE_CYCLE.toLocaleString('id-ID')} hari</p>
                </div>
                <div className="rounded-[10px] bg-paper p-3">
                  <p className="flex items-center gap-1.5 text-[11.5px] text-muted">
                    <CircleCheck size={13} aria-hidden="true" /> Tepat waktu baku
                  </p>
                  <p className="mt-1 text-[22px] leading-none font-semibold text-ink tabular-nums">{onTime}%</p>
                  <p className="mt-1 font-mono text-[10.5px] text-muted">dari 54%</p>
                </div>
              </div>
              <button onClick={() => setDrafted(true)} disabled={!chosen} className="btn btn-primary w-full justify-center">
                <Repeat size={15} aria-hidden="true" /> Buat SOP v2 dan draf BPMN baru ({chosen} perubahan)
              </button>
              {drafted && (
                <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="flex items-start gap-2 rounded-[10px] bg-ok-soft px-3 py-2.5 text-[12.5px] text-ok">
                  <FileText size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                  Draf SOP v2 dan BPMN v2 siap ditinjau, lalu melewati empat gerbang yang sama sebelum dikirim.
                </motion.p>
              )}
              <p className="flex items-start gap-1.5 text-[11px] text-muted">
                <Scale size={12} className="mt-0.5 shrink-0" aria-hidden="true" /> Perubahan jabatan penanda tangan (Plh) perlu dasar hukum internal; ditinjau pemilik proses.
              </p>
            </div>
          </aside>
        </div>

        <section className="card flex flex-wrap items-center justify-center gap-3 px-5 py-4 text-[13px] text-ink-2" aria-label="Siklus">
          {['Dokumen SOP', 'BPMN berjejak', 'AlurKerja (TEST → LIVE)', 'Intelijen proses', 'SOP v2'].map((t, i, arr) => (
            <span key={t} className="flex items-center gap-3">
              <span className={`rounded-full px-3 py-1.5 ${i === 3 ? 'bg-accent text-accent-ink' : 'bg-paper-2'}`}>{t}</span>
              {i < arr.length - 1 && <ArrowRight size={14} className="text-faint" aria-hidden="true" />}
            </span>
          ))}
        </section>
      </div>
    </main>
  )
}

interface Insight {
  key: string
  name: string
  version: number | null
  active: number
  ended: number
  avgSeconds: number | null
}

const fmtDuration = (sec: number | null) => (sec === null ? '—' : sec < 3600 ? `${Math.max(1, Math.round(sec / 60))} menit` : sec < 86400 ? `${(sec / 3600).toFixed(1)} jam` : `${(sec / 86400).toFixed(1)} hari`)

function LiveProcesses() {
  const ak = useAk()
  const [rows, setRows] = useState<Insight[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!ak.connected) return
    akPost<Insight[]>('insights')
      .then(setRows)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [ak.connected])
  return (
    <section className="card p-5" aria-label="Data nyata dari AlurKerja">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[18px] font-semibold">Proses yang berjalan di AlurKerja</h2>
        <span className="rounded-[4px] bg-ok-soft px-2 py-1 font-mono text-[10.5px] font-semibold text-ok">DATA NYATA</span>
      </div>
      {!ak.connected ? (
        <p className="mt-2 text-[13px] text-muted">Masuk dengan AlurKerja untuk melihat proses yang sudah di-deploy beserta instance-nya.</p>
      ) : error ? (
        <p className="mt-2 text-[13px] text-warn-ink">{error}</p>
      ) : !rows ? (
        <p className="mt-2 text-[13px] text-muted">Mengambil data dari AlurKerja…</p>
      ) : !rows.length ? (
        <p className="mt-2 text-[13px] text-muted">Belum ada proses yang di-deploy.</p>
      ) : (
        <div className="mt-3 overflow-x-auto scroll-thin">
          <table className="w-full min-w-[560px] text-[13px]">
            <thead>
              <tr className="text-left font-mono text-[10.5px] text-muted uppercase">
                <th className="py-2 pr-3 font-medium">Proses</th>
                <th className="py-2 pr-3 font-medium">Versi</th>
                <th className="py-2 pr-3 font-medium">Instance aktif</th>
                <th className="py-2 pr-3 font-medium">Selesai</th>
                <th className="py-2 font-medium">Rata-rata durasi</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.key}-${r.version}`} className="border-t border-rule">
                  <td className="py-2 pr-3">
                    <span className="block font-medium text-ink">{r.name || r.key}</span>
                    <span className="font-mono text-[11px] text-muted">{r.key}</span>
                  </td>
                  <td className="py-2 pr-3 font-mono">{r.version ?? '—'}</td>
                  <td className="py-2 pr-3 font-mono">{r.active}</td>
                  <td className="py-2 pr-3 font-mono">{r.ended}</td>
                  <td className="py-2 font-mono">{fmtDuration(r.avgSeconds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

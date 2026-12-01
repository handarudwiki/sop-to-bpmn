import { CircleAlert, CircleCheck, CircleDashed, FileText, FileUp, Layers, LoaderCircle, Search, Send, Table2, Trash2, Upload } from 'lucide-react'
import { useMemo, useState } from 'react'
import AppShell, { PageHeader } from '../components/AppShell'
import { useAk } from '../lib/ak'
import { deleteSopDoc, pdfSections, type PdfSection } from '../lib/api'
import { runBatch, useBatch, type BatchItem } from '../lib/batch'
import { detectDomain } from '@shared/domain'
import { ago, demoSops, DOT, removeSop, saveExtraction, STATUS_TONE, useSops } from '../lib/sops'
import { gatesOf, STATUS_LABEL, type SopListItem, type SopStatus } from '@shared/sop'

const BATCH_STATUS: Record<BatchItem['status'], [string, string]> = {
  antre: ['Antre', 'bg-paper-2 text-muted'],
  proses: ['Diproses', 'bg-accent-soft text-accent-strong'],
  selesai: ['Selesai', 'bg-ok-soft text-ok'],
  gagal: ['Gagal', 'bg-bad-soft text-bad-ink'],
}

function BatchStrip() {
  const ak = useAk()
  const items = useBatch()
  const [file, setFile] = useState<File | null>(null)
  const [sections, setSections] = useState<PdfSection[]>([])
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const choose = async (f?: File) => {
    if (!f) return
    setFile(f)
    setSections([])
    setError(null)
    setReading(true)
    try {
      const r = await pdfSections(f)
      const list = r.sections.length ? r.sections : [{ title: f.name.replace(/\.pdf$/i, ''), from: 1, to: r.pages, count: 1 }]
      setSections(list)
      setPicked(new Set(list.length > 8 ? [] : list.map((_, i) => i)))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setReading(false)
    }
  }
  const start = () => {
    if (!file) return
    const org = ak.org ?? undefined
    void runBatch(file, sections.filter((_, i) => picked.has(i)), ak.org?.roles.map((r) => r.name) ?? [], (x, scenario, source) => saveExtraction(x, scenario, source, org))
    setFile(null)
    setSections([])
  }
  const toggle = (i: number) =>
    setPicked((p) => {
      const n = new Set(p)
      if (!n.delete(i)) n.add(i)
      return n
    })
  const done = items.filter((i) => i.status === 'selesai' || i.status === 'gagal').length

  return (
    <section id="batch" className="mb-5 scroll-mt-6 rounded-[18px] border-[1.5px] border-dashed border-accent-line bg-surface p-4" aria-label="Proses banyak prosedur">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-accent-soft">
          <FileUp size={20} className="text-accent" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold text-ink">Proses banyak prosedur sekaligus</p>
          <p className="text-[12.5px] text-muted">Satu PDF berisi banyak prosedur dipisah otomatis (judul "Prosedur", kolom "Nama SOP", atau tabel "Uraian Prosedur"), lalu diproses satu per satu.</p>
        </div>
        {ak.connected ? (
          <label className="btn btn-accent shrink-0 cursor-pointer">
            <Layers size={15} aria-hidden="true" /> Pilih PDF
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              onChange={(e) => {
                void choose(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
        ) : (
          <a href="#/masuk" className="btn btn-accent shrink-0">
            Masuk untuk memproses
          </a>
        )}
      </div>
      {reading && (
        <p className="mt-3 flex items-center gap-2 text-[12.5px] text-ink-2">
          <LoaderCircle size={14} className="animate-spin text-accent" aria-hidden="true" /> Mencari daftar prosedur di {file?.name}…
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-[12.5px] text-bad-ink">
          {error}
        </p>
      )}
      {sections.length > 0 && (
        <div className="mt-4 space-y-2.5">
          <p className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink-2">
            {file?.name}: {sections.length} prosedur ditemukan. Pilih yang akan diproses.
            <button onClick={() => setPicked(picked.size ? new Set() : new Set(sections.map((_, i) => i)))} className="font-bold text-accent-strong hover:underline">
              {picked.size ? 'Kosongkan pilihan' : 'Pilih semua'}
            </button>
          </p>
          <ul className="scroll-thin grid max-h-[280px] gap-1.5 overflow-y-auto sm:grid-cols-2">
            {sections.map((s, i) => (
              <li key={`${s.from}-${s.title}`}>
                <label className="flex cursor-pointer items-center gap-2 rounded-[10px] bg-paper-2 px-3 py-2 text-[12.5px]">
                  <input type="checkbox" checked={picked.has(i)} onChange={() => toggle(i)} />
                  <span className="min-w-0 flex-1 truncate">{s.title}</span>
                  <span className="font-mono text-[10.5px] text-muted">
                    hlm {s.from}
                    {s.to !== s.from ? `–${s.to}` : ''}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2.5">
            <button onClick={start} disabled={!picked.size} className="btn btn-accent">
              Proses {picked.size} prosedur
            </button>
            <button
              onClick={() => {
                setFile(null)
                setSections([])
              }}
              className="btn btn-line"
            >
              Batal
            </button>
            {picked.size > 0 && <span className="text-[12px] text-muted">Perkiraan ±{Math.max(1, Math.round(picked.size * 2.5))} menit. Jangan tutup tab ini selama antrean berjalan.</span>}
          </div>
        </div>
      )}
      {items.length > 0 && (
        <div className="mt-4 space-y-2">
          <div className="flex items-center gap-2.5">
            <span className="h-1.5 flex-1 rounded-full bg-paper-2">
              <span className="block h-1.5 rounded-full bg-accent transition-[width]" style={{ width: `${(done / items.length) * 100}%` }} />
            </span>
            <span className="font-mono text-[11.5px] text-ink-2">
              {done} / {items.length} selesai
            </span>
          </div>
          <ul className="divide-y divide-rule rounded-[12px] border border-rule" aria-live="polite">
            {items.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-[12.5px]">
                <span className={`rounded-[6px] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${BATCH_STATUS[b.status][1]}`}>{BATCH_STATUS[b.status][0]}</span>
                <span className="min-w-0 flex-1 truncate">{b.title}</span>
                <span className="font-mono text-[10.5px] text-muted">
                  hlm {b.range}
                  {b.seconds != null ? ` · ${b.seconds} dtk` : ''}
                </span>
                {b.run && (
                  <a href={`#/workspace/${b.sopId ?? b.id}`} className="font-bold text-accent-strong hover:underline">
                    Buka review
                  </a>
                )}
                {(b.error || b.saveError) && <span className="w-full text-[11.5px] text-bad-ink">{b.error ?? `Tidak tersimpan: ${b.saveError}`}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function Detail({ s, demo, onDeleted }: { s: SopListItem; demo: boolean; onDeleted: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const del = async () => {
    setBusy(true)
    setError(null)
    try {
      await deleteSopDoc(s.id)
      removeSop(s.id)
      onDeleted()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
      setConfirm(false)
    }
  }
  return (
    <aside className="panel flex flex-col gap-5 p-[22px] xl:sticky xl:top-6" aria-label={`Detail ${s.title}`}>
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-accent-soft">
            {s.kind === 'sop-ap' ? <Table2 size={18} className="text-accent" aria-hidden="true" /> : <FileText size={18} className="text-accent" aria-hidden="true" />}
          </span>
          <span className={`rounded-full px-2.5 py-1 text-[11.5px] font-bold ${STATUS_TONE[s.status]}`}>{STATUS_LABEL[s.status]}</span>
        </div>
        <h2 className="text-[18px] leading-snug font-extrabold">{s.title}</h2>
        <p className="text-[12px] break-all text-muted">{demo ? 'SOP contoh bawaan FlowForge' : [s.fileName, s.source, ago(s.updatedAt)].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="grid grid-cols-3 gap-2.5">
        {[
          [s.summary.stats.tasks, 'task'],
          [s.summary.stats.actors, 'aktor'],
          [s.summary.stats.gateways, 'gateway'],
        ].map(([v, l]) => (
          <div key={l} className="rounded-[14px] bg-paper-2 px-3.5 py-3">
            <p className="text-[20px] font-extrabold text-ink">{v}</p>
            <p className="text-[11.5px] text-muted">{l}</p>
          </div>
        ))}
      </div>
      <div className="space-y-2.5">
        <p className="font-mono text-[10.5px] tracking-[0.1em] text-muted">GERBANG</p>
        {gatesOf(s.summary).map((g) => (
          <div key={g.name} className="flex items-start gap-2.5">
            {g.state === 'ok' ? (
              <CircleCheck size={17} className="mt-px shrink-0 text-ok" aria-hidden="true" />
            ) : g.state === 'na' ? (
              <CircleDashed size={17} className="mt-px shrink-0 text-faint" aria-hidden="true" />
            ) : (
              <CircleAlert size={17} className={`mt-px shrink-0 ${g.state === 'bad' ? 'text-bad' : 'text-warn'}`} aria-hidden="true" />
            )}
            <span className="min-w-0">
              <span className="block text-[13px] font-bold text-ink">{g.name}</span>
              <span className="block text-[11.5px] text-muted">{g.note}</span>
            </span>
          </div>
        ))}
      </div>
      {s.summary.findings.length > 0 && (
        <div className="space-y-2">
          <p className="font-mono text-[10.5px] tracking-[0.1em] text-muted">TEMUAN KENDALI · {s.summary.findings.length}</p>
          {s.summary.findings.slice(0, 3).map((f) => (
            <p key={f.rule + f.title} className="rounded-[12px] border border-rule px-3 py-2.5 text-[12px] leading-snug text-ink-2">
              {f.title}
            </p>
          ))}
        </div>
      )}
      <div className="space-y-2">
        <p className="font-mono text-[10.5px] tracking-[0.1em] text-muted">DI ALURKERJA</p>
        <p className="flex items-start gap-2.5 rounded-[12px] bg-paper-2 px-3.5 py-2.5 text-[12.5px] text-ink-2">
          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${s.deployed ? 'bg-ok' : 'bg-rule-2'}`} aria-hidden="true" />
          <span className="min-w-0 wrap-anywhere">{s.deployed ? `${s.deployed.env} · ${s.deployed.processKey} · ${ago(s.deployed.at)}` : 'Belum dikirim'}</span>
        </p>
      </div>
      {error && (
        <p role="alert" className="text-[12.5px] text-bad-ink">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <a href={`#/workspace/${s.id}`} className="btn btn-accent flex-1 justify-center">
          {s.status === 'siap' ? <Send size={15} aria-hidden="true" /> : null} {s.status === 'siap' ? 'Buka dan kirim' : 'Buka review'}
        </a>
        {!demo &&
          (confirm ? (
            <span className="flex items-center gap-1.5">
              <button onClick={() => void del()} disabled={busy} className="btn btn-line border-[oklch(85%_0.06_25)] text-bad-ink">
                {busy ? 'Menghapus…' : 'Hapus permanen'}
              </button>
              <button onClick={() => setConfirm(false)} className="btn btn-line">
                Batal
              </button>
            </span>
          ) : (
            <button onClick={() => setConfirm(true)} className="btn btn-line" aria-label={`Hapus ${s.title}`}>
              <Trash2 size={15} aria-hidden="true" />
            </button>
          ))}
      </div>
    </aside>
  )
}

const TABS: (SopStatus | 'semua')[] = ['semua', 'draf', 'perlu-keputusan', 'siap', 'terdeploy']

export default function SopLibrary() {
  const ak = useAk()
  const lib = useSops(ak.connected)
  const demo = !ak.connected
  const items = useMemo(() => (demo ? demoSops() : lib.items), [demo, lib.items])
  const [tab, setTab] = useState<SopStatus | 'semua'>('semua')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const shown = items.filter((s) => (tab === 'semua' || s.status === tab) && `${s.title} ${s.fileName}`.toLowerCase().includes(q.trim().toLowerCase()))
  const current = shown.find((s) => s.id === sel) ?? shown[0]
  const count = (t: SopStatus | 'semua') => items.filter((s) => t === 'semua' || s.status === t).length

  return (
    <AppShell active="sop">
      <PageHeader
        title="SOP Perusahaan"
        subtitle={demo ? 'Mode demo: dua SOP contoh. Masuk dengan AlurKerja untuk menyimpan dan mengelola SOP perusahaan Anda.' : `${items.length} SOP tersimpan. Sumber untuk review, Dashboard, dan Kepatuhan.`}
        actions={
          <a href="#/workspace" className="btn btn-accent">
            <Upload size={15} aria-hidden="true" /> Unggah SOP
          </a>
        }
      />
      <BatchStrip />
      {!demo && lib.error && (
        <p role="alert" className="mb-5 rounded-[14px] bg-bad-soft px-4 py-3 text-[13px] text-bad-ink">
          Pustaka SOP tidak bisa dimuat: {lib.error}
        </p>
      )}
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="scroll-thin flex gap-1 overflow-x-auto rounded-[12px] border border-rule bg-surface p-1" role="tablist" aria-label="Status">
          {TABS.map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`flex shrink-0 items-center gap-1.5 rounded-[9px] px-3 py-2 text-[12.5px] font-semibold ${tab === t ? 'bg-graphite text-white' : 'text-ink-2 hover:bg-paper-2'}`}>
              {t === 'semua' ? 'Semua' : STATUS_LABEL[t]}
              <span className={`font-mono text-[11px] ${tab === t ? 'text-on-graphite-2' : 'text-faint'}`}>{count(t)}</span>
            </button>
          ))}
        </div>
        <label className="flex w-full items-center gap-2 rounded-[10px] border border-rule bg-surface px-3 py-2.5 lg:w-72">
          <Search size={15} className="text-muted" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari judul atau berkas SOP" aria-label="Cari SOP" className="w-full bg-transparent text-[13px] outline-none" />
        </label>
      </div>
      {!demo && !lib.loaded ? (
        <p className="panel flex items-center gap-2 px-5 py-10 text-[13px] text-muted">
          <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> Memuat SOP…
        </p>
      ) : items.length === 0 ? (
        <div className="panel flex flex-col items-center gap-3 px-6 py-14 text-center">
          <h2 className="text-[18px] font-extrabold">Belum ada SOP</h2>
          <p className="max-w-[440px] text-[13.5px] text-muted">Unggah SOP pertama Anda, atau proses PDF berisi banyak prosedur lewat kotak di atas.</p>
          <a href="#/workspace" className="btn btn-accent">
            <Upload size={15} aria-hidden="true" /> Unggah SOP
          </a>
        </div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="panel min-w-0 overflow-hidden">
            {shown.length === 0 ? (
              <p className="px-5 py-10 text-[13px] text-muted">Tidak ada SOP yang cocok dengan filter ini.</p>
            ) : (
              <div className="scroll-thin overflow-x-auto p-2">
                <table className="w-full min-w-[640px] text-[13px]">
                  <thead>
                    <tr className="text-left font-mono text-[10.5px] tracking-[0.08em] text-muted">
                      {['DOKUMEN SOP', 'GERBANG', 'PERTANYAAN', 'STATUS', 'DIPERBARUI'].map((h) => (
                        <th key={h} className="px-3 py-3 font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((s) => {
                      const on = current?.id === s.id
                      return (
                        <tr key={s.id} onClick={() => setSel(s.id)} className={`cursor-pointer border-t border-rule ${on ? 'bg-accent-soft/60' : 'hover:bg-paper'}`}>
                          <td className="px-3 py-3">
                            <button onClick={() => setSel(s.id)} className="flex items-center gap-3 text-left" aria-pressed={on}>
                              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${s.kind === 'sop-ap' ? 'bg-accent-soft' : 'bg-ok-soft'}`}>
                                {s.kind === 'sop-ap' ? <Table2 size={16} className="text-accent" aria-hidden="true" /> : <FileText size={16} className="text-ok" aria-hidden="true" />}
                              </span>
                              <span className="min-w-0">
                                <span className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-ink">{s.title}</span>
                                  <span className="rounded-full bg-paper-2 px-2 py-0.5 text-[10.5px] font-semibold text-ink-2">{detectDomain(`${s.title} ${s.fileName} ${s.summary.basis.join(' ')}`).pack.name}</span>
                                </span>
                                <span className="block max-w-[340px] truncate text-[11.5px] text-muted">
                                  {demo ? 'contoh' : [s.fileName, s.source].filter(Boolean).join(' · ')}
                                </span>
                              </span>
                            </button>
                          </td>
                          <td className="px-3 py-3">
                            <span className="flex gap-1.5" title={gatesOf(s.summary).map((g) => `${g.name}: ${g.note}`).join('\n')}>
                              {gatesOf(s.summary).map((g) => (
                                <span key={g.name} className={`h-2.5 w-2.5 rounded-full ${DOT[g.state]}`} />
                              ))}
                            </span>
                          </td>
                          <td className={`px-3 py-3 font-mono ${s.summary.openQuestions ? 'text-ink' : 'text-faint'}`}>{s.summary.openQuestions}</td>
                          <td className="px-3 py-3">
                            <span className={`rounded-full px-2.5 py-1 text-[11.5px] font-bold whitespace-nowrap ${STATUS_TONE[s.status]}`}>{STATUS_LABEL[s.status]}</span>
                          </td>
                          <td className="px-3 py-3 text-[12.5px] whitespace-nowrap text-muted">{ago(s.updatedAt)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {current && <Detail key={current.id} s={current} demo={demo} onDeleted={() => setSel(null)} />}
        </div>
      )}
    </AppShell>
  )
}

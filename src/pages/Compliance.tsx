import { BookOpen, ChevronDown, FileText, Landmark, ListChecks, LoaderCircle, Scale, Send, ShieldAlert, Trash2, Upload } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Regulation, RegulationSummary } from '@shared/compliance'
import { STATUS_LABEL, type SopListItem } from '@shared/sop'
import AppShell, { PageHeader } from '../components/AppShell'
import { cites, IMPACT_RULES } from '../data/portfolio'
import { akLoginHref, isLocalOrigin, useAk } from '../lib/ak'
import { deleteRegulation, getRegulation, listRegulations, uploadRegulation } from '../lib/api'
import { demoSops, proposeToSop, STATUS_TONE, useSops } from '../lib/sops'

type Tab = 'pustaka' | 'temuan' | 'dampak'

interface ImpactRow {
  id: string
  name: string
  unit: string
  basis: string[]
  status: string
  rules: string[]
  href?: string
  sample?: boolean
}

const FACTS = IMPACT_RULES.filter((r) => r.fact)
const SECTOR: Record<string, string> = { perbankan: 'Perbankan', pemerintah: 'Pemerintah', umum: 'Umum' }
const KIND_TONE: Record<string, string> = { kewajiban: 'bg-accent-soft text-accent-strong', larangan: 'bg-bad-soft text-bad-ink', batas: 'bg-warn-soft text-warn-ink' }

const sopRow = (s: SopListItem): ImpactRow => ({
  id: s.id,
  name: s.title,
  unit: [s.fileName, s.source].filter(Boolean).join(' · ') || 'SOP contoh',
  basis: s.summary.basis,
  status: STATUS_LABEL[s.status],
  rules: IMPACT_RULES.filter((r) => s.summary.basis.some((b) => cites(b, r.code))).map((r) => r.id),
  href: `#/workspace/${s.id}`,
})


function Kpi({ icon, label, value, note, tone }: { icon: ReactNode; label: string; value: ReactNode; note: string; tone?: 'accent' }) {
  const on = tone === 'accent'
  return (
    <div className={`flex flex-col gap-3 rounded-[18px] p-5 ${on ? 'bg-accent text-white' : 'panel'}`}>
      <p className={`flex items-center gap-2.5 text-[13px] font-semibold ${on ? 'text-white/85' : 'text-ink-2'}`}>
        <span className={`flex h-8 w-8 items-center justify-center rounded-[9px] ${on ? 'bg-white/15' : 'bg-paper-2'}`}>{icon}</span>
        {label}
      </p>
      <p className="text-[30px] leading-none font-extrabold tabular-nums">{value}</p>
      <p className={`text-[12px] ${on ? 'text-white/75' : 'text-muted'}`}>{note}</p>
    </div>
  )
}

function Clauses({ id }: { id: string }) {
  const [reg, setReg] = useState<Regulation | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const c = new AbortController()
    getRegulation(id, c.signal)
      .then(setReg)
      .catch((e: unknown) => !c.signal.aborted && setError(e instanceof Error ? e.message : String(e)))
    return () => c.abort()
  }, [id])
  if (error)
    return (
      <p role="alert" className="text-[12.5px] text-bad-ink">
        {error}
      </p>
    )
  if (!reg)
    return (
      <p className="flex items-center gap-2 text-[12.5px] text-muted">
        <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> Memuat ketentuan…
      </p>
    )
  return (
    <div className="space-y-2">
      {reg.note && <p className="text-[11.5px] text-muted">{reg.note}</p>}
      <ul className="scroll-thin max-h-[320px] space-y-1.5 overflow-y-auto pr-1">
        {reg.clauses.map((c) => (
          <li key={c.id} className="rounded-[10px] bg-surface px-3 py-2.5">
            <p className="flex flex-wrap items-center gap-2 text-[12.5px] font-bold text-ink">
              <span className="font-mono text-[11px] font-medium text-muted">{c.ref}</span>
              {c.title}
              <span className={`rounded-[5px] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase ${KIND_TONE[c.kind]}`}>{c.kind}</span>
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-2">{c.text}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Library({ regs, sops, onChange }: { regs: RegulationSummary[]; sops: SopListItem[]; onChange: (next: RegulationSummary[]) => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const del = async (id: string) => {
    setError(null)
    try {
      await deleteRegulation(id)
      onChange(regs.filter((r) => r.id !== id))
      setOpen(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setConfirm(null)
    }
  }
  return (
    <div className="panel min-w-0 overflow-hidden">
      {error && (
        <p role="alert" className="mx-4 mt-4 rounded-[12px] bg-bad-soft px-3.5 py-2.5 text-[12.5px] text-bad-ink">
          {error}
        </p>
      )}
      <div className="scroll-thin overflow-x-auto p-2">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="text-left font-mono text-[10.5px] tracking-[0.08em] text-muted">
              {['REGULASI', 'JENIS', 'SEKTOR', 'KETENTUAN', 'SOP MERUJUK', ''].map((h) => (
                <th key={h} className="px-3 py-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {regs.map((r) => {
              const on = open === r.id
              const used = sops.filter((s) => s.summary.basis.some((b) => cites(b, r.code))).length
              return [
                <tr key={r.id} className={`border-t border-rule ${on ? 'bg-accent-soft/50' : 'hover:bg-paper'}`}>
                  <td className="px-3 py-3">
                    <button onClick={() => setOpen(on ? null : r.id)} aria-expanded={on} className="flex items-center gap-3 text-left">
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${r.source === 'internal' ? 'bg-ok-soft' : 'bg-accent-soft'}`}>
                        {r.source === 'internal' ? <FileText size={16} className="text-ok" aria-hidden="true" /> : <Landmark size={16} className="text-accent" aria-hidden="true" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-bold text-ink">{r.code}</span>
                        <span className="block max-w-[320px] truncate text-[11.5px] text-muted">{r.title}</span>
                      </span>
                    </button>
                  </td>
                  <td className="px-3 py-3 text-ink-2">{r.source === 'internal' ? 'Internal' : 'Eksternal'}</td>
                  <td className="px-3 py-3 text-[12px] text-ink-2">{r.sectors.map((x) => SECTOR[x] ?? x).join(', ')}</td>
                  <td className="px-3 py-3 font-mono">{r.clauseCount}</td>
                  <td className={`px-3 py-3 font-mono ${used ? 'text-ink' : 'text-faint'}`}>{used}</td>
                  <td className="px-3 py-3 text-right">
                    <button onClick={() => setOpen(on ? null : r.id)} className="rounded-[8px] p-1.5 text-muted hover:bg-paper-2" aria-label={on ? `Tutup ketentuan ${r.code}` : `Lihat ketentuan ${r.code}`}>
                      <ChevronDown size={16} className={`transition-transform ${on ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </button>
                  </td>
                </tr>,
                on && (
                  <tr key={`${r.id}-detail`} className="bg-paper-2/70">
                    <td colSpan={6} className="px-4 py-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[12.5px] text-ink-2">
                          <span className="font-bold text-ink">{r.title}</span> · {r.issuer}
                          {r.source === 'internal' && r.uploadedBy ? ` · diunggah ${r.uploadedBy.name}` : ''}
                        </p>
                        {r.source === 'internal' &&
                          (confirm === r.id ? (
                            <span className="flex items-center gap-1.5">
                              <button onClick={() => void del(r.id)} className="btn btn-line text-bad-ink">
                                Hapus permanen
                              </button>
                              <button onClick={() => setConfirm(null)} className="btn btn-line">
                                Batal
                              </button>
                            </span>
                          ) : (
                            <button onClick={() => setConfirm(r.id)} className="btn btn-line">
                              <Trash2 size={14} aria-hidden="true" /> Hapus
                            </button>
                          ))}
                      </div>
                      <Clauses id={r.id} />
                    </td>
                  </tr>
                ),
              ]
            })}
          </tbody>
        </table>
      </div>
      <p className="px-5 pb-4 text-[11.5px] text-muted">Regulasi eksternal adalah ringkasan bawaan; verifikasi ke naskah resmi. Klik nama regulasi untuk melihat ketentuannya.</p>
    </div>
  )
}

function Findings({ sops, demo }: { sops: SopListItem[]; demo: boolean }) {
  const withFindings = sops.filter((s) => s.summary.findings.length)
  if (!withFindings.length)
    return (
      <div className="panel px-6 py-12 text-center">
        <p className="text-[15px] font-extrabold">Tidak ada temuan terbuka</p>
        <p className="mt-1 text-[13px] text-muted">Semua temuan kendali di SOP {demo ? 'contoh' : 'perusahaan'} sudah diputuskan.</p>
      </div>
    )
  return (
    <ul className="space-y-3">
      {withFindings.map((s) => (
        <li key={s.id} className="panel p-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <ShieldAlert size={17} className="text-warn" aria-hidden="true" />
            <p className="min-w-0 flex-1 text-[14px] font-extrabold">{s.title}</p>
            <span className={`rounded-full px-2.5 py-1 text-[11.5px] font-bold ${STATUS_TONE[s.status]}`}>{STATUS_LABEL[s.status]}</span>
            <a href={`#/workspace/${s.id}`} className="btn btn-line">
              Putuskan di review
            </a>
          </div>
          <ul className="mt-3 space-y-1.5">
            {s.summary.findings.map((f) => (
              <li key={f.rule + f.title} className="flex flex-wrap items-center gap-2 rounded-[10px] bg-paper-2 px-3 py-2 text-[12.5px] text-ink">
                <span className="rounded-[5px] bg-warn-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-warn-ink uppercase">{f.checker === 'pdp' ? 'Data pribadi' : 'Pemisahan tugas'}</span>
                <span className="min-w-0 flex-1">{f.title}</span>
                <span className="font-mono text-[10.5px] text-muted">{f.rule}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  )
}

type Impact = { row: ImpactRow; rule: (typeof FACTS)[number] }

function ImpactList({ impacts, canApply }: { impacts: Impact[]; canApply: boolean }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (!impacts.length)
    return (
      <div className="panel px-6 py-10 text-center">
        <p className="text-[15px] font-extrabold">Tidak ada SOP yang dasar hukumnya berubah</p>
        <p className="mx-auto mt-1 max-w-[560px] text-[13px] text-muted">
          FlowForge mencocokkan kolom Dasar Hukum setiap SOP dengan peraturan yang sudah diubah atau dicabut (dicek di JDIH BPK, 30 Nov 2026). Bila ada SOP yang merujuk salah satu peraturan berikut, SOP itu muncul di sini untuk ditinjau.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {FACTS.map((f) => (
            <span key={f.id} title={f.detail} className="rounded-full bg-paper-2 px-3 py-1.5 text-[12px] font-semibold text-ink-2">
              {f.label}
            </span>
          ))}
        </div>
      </div>
    )
  const apply = async ({ row, rule }: Impact) => {
    setBusy(`${row.id}|${rule.id}`)
    setError(null)
    try {
      await proposeToSop(row.id, {
        kind: 'Perubahan dasar hukum',
        title: `Dasar hukum ${rule.code} sudah berubah`,
        evidence: `${rule.label} (JDIH BPK, dicek 30 Nov 2026). ${rule.detail}.`,
        change: `Perbarui kolom Dasar Hukum dan tinjau: ${rule.touches.join(', ')}.`,
        source: 'Kepatuhan & Regulasi · perubahan dasar hukum',
      })
      window.location.assign(`#/workspace/${row.id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(null)
    }
  }
  return (
    <div className="space-y-3">
      {error && <p role="alert" className="rounded-[12px] bg-bad-soft px-4 py-3 text-[13px] text-bad-ink">Usulan tidak bisa dikirim: {error}</p>}
      {impacts.map((x) => (
        <div key={`${x.row.id}|${x.rule.id}`} className="panel flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
          <div className="min-w-0 flex-1">
            <a href={x.row.href} className="text-[14px] font-bold text-ink hover:text-accent-strong hover:underline">{x.row.name}</a>
            <p className="mt-0.5 text-[12.5px] text-ink-2"><b>{x.rule.label}.</b> {x.rule.detail}.</p>
            <p className="text-[12px] text-muted">Perlu ditinjau: {x.rule.touches.join(', ')}</p>
          </div>
          {canApply && (
            <button onClick={() => void apply(x)} disabled={!!busy} className="btn btn-accent shrink-0 justify-center px-4 py-2.5 text-[12.5px] font-bold">
              <Send size={14} aria-hidden="true" /> {busy === `${x.row.id}|${x.rule.id}` ? 'Mengirim…' : 'Terapkan ke SOP'}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

export default function Compliance() {
  const ak = useAk()
  const demo = !ak.connected
  const lib = useSops(ak.connected)
  const sops = useMemo(() => (demo ? demoSops() : lib.items), [demo, lib.items])
  const [regs, setRegs] = useState<RegulationSummary[] | null>(null)
  const [regError, setRegError] = useState<string | null>(null)
  const [uploading, setUploading] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('pustaka')

  useEffect(() => {
    if (!ak.connected) return
    const c = new AbortController()
    listRegulations(c.signal)
      .then(setRegs)
      .catch((e: unknown) => !c.signal.aborted && setRegError(e instanceof Error ? e.message : String(e)))
    return () => c.abort()
  }, [ak.connected])

  const upload = async (file?: File) => {
    if (!file) return
    setUploading(file.name)
    setUploadError(null)
    try {
      const reg = await uploadRegulation(file)
      setRegs((cur) => [...(cur ?? []), reg])
      setTab('pustaka')
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : String(e))
    } finally {
      setUploading(null)
    }
  }

  const impacts = useMemo(() => sops.map(sopRow).flatMap((row) => FACTS.filter((f) => row.rules.includes(f.id)).map((rule) => ({ row, rule }))), [sops])
  const findings = sops.flatMap((s) => s.summary.findings)
  const top = Object.entries(
    sops.reduce<Record<string, number>>((m, s) => {
      for (const t of new Set(s.summary.findings.map((f) => f.title))) m[t] = (m[t] ?? 0) + 1
      return m
    }, {}),
  )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
  const ext = regs?.filter((r) => r.source === 'eksternal').length ?? 0
  const clauses = regs?.reduce((a, r) => a + r.clauseCount, 0) ?? 0
  const citing = new Set(impacts.map((x) => x.row.id)).size


  const tabs: [Tab, string, number | string][] = [
    ['pustaka', 'Pustaka regulasi', regs?.length ?? '—'],
    ['temuan', 'Temuan kendali', findings.length],
    ['dampak', 'Perubahan dasar hukum', impacts.length],
  ]

  return (
    <AppShell active="kepatuhan">
      <PageHeader
        title="Kepatuhan & Regulasi"
        subtitle="Pustaka regulasi eksternal dan kebijakan internal, temuan kendali di setiap SOP, dan SOP yang perlu ditinjau karena dasar hukumnya berubah."
        actions={
          ak.connected ? (
            <label className={`btn btn-accent cursor-pointer ${uploading ? 'pointer-events-none opacity-70' : ''}`}>
              {uploading ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : <Upload size={15} aria-hidden="true" />}
              {uploading ? 'Memecah ketentuan…' : 'Unggah regulasi internal'}
              <input
                type="file"
                accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="sr-only"
                disabled={!!uploading}
                onChange={(e) => {
                  void upload(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
          ) : null
        }
      />
      {uploadError && (
        <p role="alert" className="mb-5 rounded-[14px] bg-bad-soft px-4 py-3 text-[13px] text-bad-ink">
          Regulasi tidak bisa diunggah: {uploadError}
        </p>
      )}
      {uploading && <p className="mb-5 rounded-[14px] bg-accent-soft px-4 py-3 text-[13px] text-accent-strong">{uploading}: LLM sedang memecah dokumen menjadi ketentuan (kewajiban, larangan, batas). Biasanya kurang dari satu menit.</p>}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi tone="accent" icon={<BookOpen size={16} aria-hidden="true" />} label="Regulasi aktif" value={regs ? regs.length : '—'} note={regs ? `${ext} eksternal · ${regs.length - ext} internal` : 'Masuk untuk memuat pustaka'} />
        <Kpi icon={<ListChecks size={16} className="text-accent" aria-hidden="true" />} label="Ketentuan siap dicek" value={regs ? clauses : '—'} note="kewajiban, larangan, dan batas" />
        <Kpi icon={<ShieldAlert size={16} className="text-bad" aria-hidden="true" />} label="Temuan terbuka" value={findings.length} note={`di ${sops.filter((s) => s.summary.findings.length).length} dari ${sops.length} SOP`} />
        <Kpi icon={<Scale size={16} className="text-warn" aria-hidden="true" />} label="Dasar hukum perlu dicek" value={citing} note={`SOP yang merujuk peraturan yang sudah diubah/dicabut (${FACTS.length} dipantau)`} />
      </div>

      <div className="mb-4 flex w-fit max-w-full gap-1 overflow-x-auto rounded-[12px] border border-rule bg-surface p-1" role="tablist" aria-label="Bagian">
        {tabs.map(([t, label, n]) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`flex shrink-0 items-center gap-1.5 rounded-[9px] px-3.5 py-2 text-[13px] font-semibold ${tab === t ? 'bg-graphite text-white' : 'text-ink-2 hover:bg-paper-2'}`}>
            {label}
            <span className={`font-mono text-[11px] ${tab === t ? 'text-on-graphite-2' : 'text-faint'}`}>{n}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          {tab === 'pustaka' &&
            (demo ? (
              <div className="panel flex flex-col items-center gap-3 px-6 py-14 text-center">
                <Landmark size={26} className="text-accent" aria-hidden="true" />
                <h2 className="text-[18px] font-extrabold">Pustaka regulasi tersimpan per perusahaan</h2>
                <p className="max-w-[460px] text-[13.5px] text-muted">Masuk untuk membuka regulasi eksternal bawaan (perbankan, pemerintahan, data pribadi) dan mengunggah kebijakan internal perusahaan.</p>
                {isLocalOrigin() ? (
                  <a href={akLoginHref()} className="btn btn-accent">
                    Masuk dengan AlurKerja
                  </a>
                ) : (
                  <a href="#/masuk" className="btn btn-accent">
                    Masuk
                  </a>
                )}
              </div>
            ) : regError ? (
              <p role="alert" className="panel px-5 py-8 text-[13px] text-bad-ink">
                Pustaka regulasi tidak bisa dimuat: {regError}
              </p>
            ) : !regs ? (
              <p className="panel flex items-center gap-2 px-5 py-10 text-[13px] text-muted">
                <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> Memuat pustaka regulasi…
              </p>
            ) : (
              <Library regs={regs} sops={sops} onChange={setRegs} />
            ))}
          {tab === 'temuan' && <Findings sops={sops} demo={demo} />}
          {tab === 'dampak' && <ImpactList impacts={impacts} canApply={!demo} />}
        </div>

        <aside className="flex min-w-0 flex-col gap-5 xl:self-start" aria-label="Ringkasan temuan">

          <section className="panel flex flex-col gap-3 p-5">
            <h2 className="text-[16px] font-extrabold">Temuan paling sering</h2>
            {top.length === 0 ? (
              <p className="text-[12.5px] text-muted">Belum ada temuan kendali terbuka.</p>
            ) : (
              top.map(([t, n], i) => (
                <button key={t} onClick={() => setTab('temuan')} className="flex items-center gap-2.5 rounded-[12px] bg-paper-2 px-3.5 py-2.5 text-left hover:bg-accent-soft">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${i === 0 ? 'bg-bad' : 'bg-warn'}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1 text-[12.5px] text-ink">{t}</span>
                  <span className="font-mono text-[11px] text-muted">{n} SOP</span>
                </button>
              ))
            )}
          </section>
        </aside>
      </div>
    </AppShell>
  )
}

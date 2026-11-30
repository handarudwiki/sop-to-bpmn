import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, ArrowRight, Building2, CheckCircle2, ClipboardPaste, Download, FileText, RefreshCw, Table2, Type, Upload, Users } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { IngestResult } from '@shared/api'
import type { Scenario } from '@shared/types'
import JellyRadio from '../rb/JellyRadio'
import { scenarios } from '../../data/scenarios'
import { ingestFile, ingestText } from '../../lib/api'
import { useAuth } from '../../lib/auth'

interface Props {
  ingest: IngestResult | null
  orgRoles: string[]
  onIngest: (r: IngestResult | null) => void
  onOrgRoles: (r: string[]) => void
  onStart: () => void
}

type Mode = 'file' | 'text'
type Source = { kind: 'file'; name: string; size: number } | { kind: 'text'; chars: number; lines: number }

const EXAMPLES = [
  { id: 'kredit', file: 'sop-pengajuan-kredit.docx', label: 'SOP Pengajuan Kredit', note: 'Prosa bebas, gaya SOP perbankan', icon: FileText },
  { id: 'sop-ap', file: 'sop-ap-surat-keterangan.pdf', label: 'SOP AP Surat Keterangan', note: 'Tabel SOP AP pemerintah (fiktif)', icon: Table2 },
]

function exampleText(s: Scenario): string {
  if (s.kind === 'prosa') return `${s.title}\n\n${s.segments.map((x, i) => `${i + 1}. ${x.text}`).join('\n')}`
  const head = '| No | Kegiatan | Pelaksana | Kelengkapan | Waktu | Output |'
  const rows = s.segments.map((x, i) => `| ${i + 1} | ${x.text} | ${x.actor} | ${x.kelengkapan} | ${x.waktu} | ${x.output} |`)
  const ident = (s.identity ?? []).map((i) => `${i.label}: ${i.value}`)
  return `${s.title}\n${ident.join('\n')}\n\n${head}\n${rows.join('\n')}`
}

const kb = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`)
const ease = [0.16, 1, 0.3, 1] as const
const MAX = 10 * 1024 * 1024

export default function InputStep({ ingest, orgRoles, onIngest, onOrgRoles, onStart }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<Mode>('file')
  const [drag, setDrag] = useState(false)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [source, setSource] = useState<Source | null>(ingest ? { kind: 'file', name: ingest.fileName, size: 0 } : null)
  const [text, setText] = useState('')
  const [rolesText, setRolesText] = useState(orgRoles.join('\n'))
  const ctl = useRef<AbortController | null>(null)
  const { org } = useAuth()
  // Struktur organisasi perusahaan dipakai bila sudah disimpan; server juga memakainya, jadi daftar manual hanya cadangan.
  const companyRoles = org?.positions.map((p) => p.title) ?? []
  const companyKey = companyRoles.join('\n')

  useEffect(() => {
    onOrgRoles(
      (companyKey || rolesText)
        .split(companyKey ? /\n/ : /\n|,/)
        .map((s) => s.trim())
        .filter(Boolean),
    )
  }, [rolesText, companyKey, onOrgRoles])

  const run = async (src: Source, job: (signal: AbortSignal) => Promise<IngestResult>) => {
    ctl.current?.abort()
    const c = new AbortController()
    ctl.current = c
    setSource(src)
    setError(null)
    setReading(true)
    onIngest(null)
    try {
      onIngest(await job(c.signal))
    } catch (e) {
      if (!c.signal.aborted) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (!c.signal.aborted) setReading(false)
    }
  }

  const acceptFile = (f: File) => {
    if (f.size > MAX) {
      setSource({ kind: 'file', name: f.name, size: f.size })
      setError('File lebih dari 10 MB.')
      return
    }
    void run({ kind: 'file', name: f.name, size: f.size }, (s) => ingestFile(f, s))
  }

  const pickExample = async (ex: (typeof EXAMPLES)[number]) => {
    const blob = await (await fetch(`/examples/${ex.file}`)).blob()
    setRolesText(scenarios.find((s) => s.id === ex.id)!.orgRoles.join('\n'))
    acceptFile(new File([blob], ex.file, { type: blob.type }))
  }

  useEffect(() => {
    if (mode !== 'text') return
    if (!text.trim()) {
      ctl.current?.abort()
      setSource(null)
      setError(null)
      setReading(false)
      onIngest(null)
      return
    }
    const t = setTimeout(() => {
      void run({ kind: 'text', chars: text.length, lines: text.split('\n').filter((l) => l.trim()).length }, (s) => ingestText(text, s))
    }, 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, mode])

  const switchMode = (m: Mode) => {
    ctl.current?.abort()
    setMode(m)
    setSource(null)
    setError(null)
    setReading(false)
    onIngest(null)
  }

  const statusLabel = source?.kind === 'file' ? source.name : 'Teks yang ditempel'
  const statusMeta = source ? (source.kind === 'file' ? (source.size ? kb(source.size) : '') : `${source.lines} baris · ${source.chars} karakter`) : ''
  const ready = !!ingest && !reading

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,480px)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-6">
        <div>
          <h1 className="serif text-[44px] leading-[1.02]">Masukkan dokumen SOP</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-2">Unggah file atau tempel teks SOP. Prosa bebas maupun tabel SOP AP.</p>
        </div>

        <JellyRadio
          items={[
            { value: 'file', label: 'Unggah file', icon: <Upload size={14} aria-hidden="true" /> },
            { value: 'text', label: 'Tempel teks', icon: <Type size={14} aria-hidden="true" /> },
          ]}
          value={mode}
          onChange={(v) => switchMode(v as Mode)}
          size="md"
          chipColor="var(--color-surface)"
          activeColor="var(--color-ink)"
          textColor="var(--color-ink-2)"
          activeTextColor="var(--color-accent-ink)"
          jelly={0.25}
          bounce={0.1}
          swell={0.05}
          barge={3}
          radius={999}
          ariaLabel="Cara memasukkan SOP"
        />

        <AnimatePresence mode="wait" initial={false}>
          {mode === 'file' ? (
            <motion.div key="file" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.25, ease }}>
              <button
                type="button"
                onClick={() => input.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDrag(true)
                }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDrag(false)
                  const f = e.dataTransfer.files[0]
                  if (f) acceptFile(f)
                }}
                className={`group relative flex w-full flex-col items-center gap-3 overflow-hidden rounded-[20px] border-2 border-dashed px-6 py-10 text-center transition-all duration-200 ${
                  drag ? 'scale-[1.01] border-accent bg-accent-soft' : 'border-rule-2 bg-surface/70 hover:border-accent-line hover:bg-surface'
                }`}
              >
                <span
                  className={`flex h-14 w-14 items-center justify-center rounded-2xl transition-colors duration-200 ${
                    drag ? 'bg-accent text-accent-ink' : 'bg-ink text-accent-ink group-hover:bg-accent-strong'
                  }`}
                >
                  <Upload size={22} aria-hidden="true" />
                </span>
                <span className="text-[16px] font-medium text-ink">{drag ? 'Lepaskan untuk mengunggah' : 'Seret file ke sini, atau klik untuk memilih'}</span>
                <span className="font-mono text-[11.5px] text-muted">.docx · .pdf · .txt · maks. 10 MB</span>
              </button>
              <input
                ref={input}
                type="file"
                accept=".docx,.pdf,.txt,.md"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) acceptFile(f)
                  e.target.value = ''
                }}
              />
            </motion.div>
          ) : (
            <motion.div key="text" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.25, ease }}>
              <div className="overflow-hidden rounded-[20px] border border-rule-2 bg-surface shadow-soft focus-within:border-accent-line">
                <label htmlFor="sop-text" className="sr-only">
                  Teks SOP
                </label>
                <textarea
                  id="sop-text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={9}
                  placeholder={'Tempel isi SOP di sini, misalnya:\n1. Petugas menerima pengajuan kredit.\n2. Petugas memeriksa kelengkapan dokumen.\n…\n\nTabel SOP AP: pisahkan kolom dengan "|" dan sertakan baris judul (No | Kegiatan | Pelaksana | …).'}
                  className="block w-full resize-y bg-transparent px-5 py-4 text-[14.5px] leading-relaxed text-ink outline-none placeholder:text-faint"
                />
                <div className="flex items-center justify-between gap-3 border-t border-rule bg-paper px-4 py-2.5">
                  <span className="font-mono text-[11px] text-muted">{text.length} karakter</span>
                  <div className="flex items-center gap-2">
                    {text && (
                      <button onClick={() => setText('')} className="text-[12.5px] text-muted hover:text-ink">
                        Kosongkan
                      </button>
                    )}
                    <button
                      onClick={async () => {
                        try {
                          setText(await navigator.clipboard.readText())
                        } catch {
                          document.getElementById('sop-text')?.focus()
                        }
                      }}
                      className="flex items-center gap-1.5 rounded-full border border-rule-2 bg-surface px-3 py-1.5 text-[12.5px] font-medium text-ink hover:border-accent-line hover:text-accent-strong"
                    >
                      <ClipboardPaste size={13} aria-hidden="true" /> Tempel
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {source && (
            <motion.div
              key={statusLabel + String(reading) + String(!!error)}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35, ease }}
              className={`rounded-[16px] border p-4 shadow-soft ${reading ? 'border-rule bg-surface' : ingest ? 'border-ok/40 bg-ok-soft' : 'border-warn/50 bg-warn-soft'}`}
            >
              <div className="flex items-center gap-3">
                {reading ? (
                  <RefreshCw size={18} className="shrink-0 animate-spin text-accent" aria-hidden="true" />
                ) : ingest ? (
                  <CheckCircle2 size={18} className="shrink-0 text-ok" aria-hidden="true" />
                ) : (
                  <AlertTriangle size={18} className="shrink-0 text-warn-ink" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium text-ink">{statusLabel}</p>
                  <p className="font-mono text-[11px] text-muted">
                    {statusMeta && `${statusMeta} · `}
                    {reading
                      ? source.kind === 'file' && /\.pdf$/i.test(source.name)
                        ? 'Gemini membaca PDF…'
                        : 'membaca dokumen…'
                      : ingest
                        ? `terbaca: ${ingest.kindLabel}, ${ingest.segments.length} ${ingest.kind === 'sop-ap' ? 'baris' : 'kalimat'}`
                        : 'gagal dibaca'}
                  </p>
                </div>
                {!reading && source.kind === 'file' && (
                  <button onClick={() => input.current?.click()} className="shrink-0 text-[12.5px] font-medium text-muted hover:text-ink">
                    Ganti
                  </button>
                )}
              </div>
              {!reading && error && <p className="mt-3 text-[13px] leading-relaxed text-warn-ink">{error}</p>}
            </motion.div>
          )}
        </AnimatePresence>

        {companyRoles.length ? (
          <div className="rounded-[16px] border border-rule bg-surface p-4">
            <p className="flex items-center gap-2 text-[14px] font-semibold">
              <Building2 size={15} className="text-muted" aria-hidden="true" /> Struktur organisasi perusahaan
              <span className="font-normal text-muted">· {companyRoles.length} jabatan</span>
            </p>
            <p className="mt-1 text-[12.5px] text-muted">Aktor di SOP dipetakan ke jabatan ini (termasuk singkatannya). Atasan langsung dipakai untuk matriks RACI.</p>
            <ul className="mt-2.5 flex flex-wrap gap-1.5">
              {companyRoles.slice(0, 12).map((r) => (
                <li key={r} className="rounded-full border border-rule-2 bg-paper px-2.5 py-1 text-[12px] text-ink-2">
                  {r}
                </li>
              ))}
              {companyRoles.length > 12 && <li className="px-1 py-1 text-[12px] text-muted">+{companyRoles.length - 12} lagi</li>}
            </ul>
            <a href="#/perusahaan" className="mt-2.5 inline-block text-[12.5px] font-medium text-accent-strong hover:underline">
              Kelola struktur organisasi
            </a>
          </div>
        ) : (
          <div className="rounded-[16px] border border-rule bg-surface p-4">
            <label htmlFor="org-roles" className="flex items-center gap-2 text-[14px] font-semibold">
              <Users size={15} className="text-muted" aria-hidden="true" /> Jabatan di Struktur Organisasi
              <span className="font-normal text-muted">(opsional)</span>
            </label>
            <p className="mt-1 text-[12.5px] text-muted">
              Satu jabatan per baris. Lebih baik simpan{' '}
              <a href="#/perusahaan" className="font-medium text-accent-strong hover:underline">
                struktur organisasi perusahaan
              </a>{' '}
              sekali, lalu dipakai otomatis untuk semua SOP dan RACI.
            </p>
            <textarea
              id="org-roles"
              value={rolesText}
              onChange={(e) => setRolesText(e.target.value)}
              rows={4}
              placeholder={'Customer Service Officer\nAnalis Kredit\nKepala Cabang'}
              className="mt-2 block w-full resize-y rounded-[10px] border border-rule-2 bg-paper px-3 py-2 text-[13.5px] text-ink outline-none placeholder:text-faint focus:border-accent-line"
            />
          </div>
        )}

        <button onClick={onStart} disabled={!ready} className="btn btn-primary w-full justify-center py-4 text-[15px]">
          Ekstrak proses dengan Gemini <ArrowRight size={16} aria-hidden="true" />
        </button>

        <div>
          <p className="mono-label text-muted">{mode === 'file' ? 'File contoh' : 'Teks contoh'}</p>
          <ul className="mt-3 space-y-2.5">
            {EXAMPLES.map((ex) => {
              const sc = scenarios.find((s) => s.id === ex.id)!
              return (
                <li key={ex.id} className="card flex items-center gap-3 p-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-paper-2 text-ink-2">
                    <ex.icon size={18} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium text-ink">{ex.label}</p>
                    <p className="truncate font-mono text-[11px] text-muted">{mode === 'file' ? `${ex.file} · ${ex.note}` : ex.note}</p>
                  </div>
                  {mode === 'file' ? (
                    <>
                      <a
                        href={`/examples/${ex.file}`}
                        download
                        className="flex shrink-0 items-center gap-1.5 rounded-full border border-rule-2 bg-surface px-3 py-1.5 text-[12.5px] font-medium text-ink hover:border-accent-line hover:text-accent-strong"
                      >
                        <Download size={13} aria-hidden="true" /> Unduh
                      </a>
                      <button onClick={() => pickExample(ex)} className="shrink-0 text-[12.5px] font-medium text-accent-strong hover:underline">
                        Pakai
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => {
                        setRolesText(sc.orgRoles.join('\n'))
                        setText(exampleText(sc))
                      }}
                      className="flex shrink-0 items-center gap-1.5 rounded-full border border-rule-2 bg-surface px-3 py-1.5 text-[12.5px] font-medium text-ink hover:border-accent-line hover:text-accent-strong"
                    >
                      <ClipboardPaste size={13} aria-hidden="true" /> Isi teks
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      </div>

      <section className="card min-w-0 self-start overflow-hidden" aria-label="Pratinjau dokumen">
        <div className="flex items-center justify-between gap-3 border-b border-rule bg-paper px-5 py-3">
          <span className="truncate font-mono text-[12px] text-ink-2">{ingest ? ingest.fileName : 'Pratinjau dokumen'}</span>
          <span className="mono-label shrink-0 text-muted">{ingest ? 'isi terbaca · segmen bernomor' : 'menunggu dokumen'}</span>
        </div>
        <AnimatePresence mode="wait">
          {ingest ? (
            <motion.div key={ingest.fileName + ingest.segments.length} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }} className="p-5 sm:p-8">
              <h2 className="serif text-[30px] leading-tight">{ingest.title}</h2>
              {ingest.identity.length > 0 && (
                <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 text-[13.5px] sm:grid-cols-[auto_minmax(0,1fr)]">
                  {ingest.identity.map((it) => (
                    <div key={it.label + it.value} className="contents">
                      <dt className="font-mono text-[11.5px] text-muted uppercase">{it.label}</dt>
                      <dd className="text-ink-2">{it.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {ingest.kind === 'prosa' ? (
                <ol className="mt-6 max-w-[46rem] space-y-3 text-[16px] leading-relaxed text-ink-2">
                  {ingest.segments.map((seg) => (
                    <li key={seg.id} className="flex gap-3">
                      <span className="w-7 shrink-0 text-right font-mono text-[12px] text-accent-strong">{seg.id}</span>
                      {seg.text}
                    </li>
                  ))}
                </ol>
              ) : (
                <SopApTable ingest={ingest} />
              )}
            </motion.div>
          ) : (
            <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="grid gap-4 p-6 sm:grid-cols-2 sm:p-8">
              {[
                { icon: FileText, t: 'Prosa bebas', d: 'Kalimat dinomori S1, S2, … dan menjadi jangkar jejak setiap elemen BPMN.' },
                { icon: Table2, t: 'Tabel SOP AP', d: 'Kolom Pelaksana jadi lane, Kelengkapan jadi field form, Waktu jadi SLA, Output jadi data object.' },
              ].map((x) => (
                <div key={x.t} className="rounded-[14px] border border-dashed border-rule-2 p-5">
                  <x.icon size={20} className="text-accent" aria-hidden="true" />
                  <p className="mt-3 text-[15px] font-semibold text-ink">{x.t}</p>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{x.d}</p>
                </div>
              ))}
              <p className="text-[13px] text-muted sm:col-span-2">Isi dokumen akan tampil di sini setelah file diunggah atau teks ditempel.</p>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </div>
  )
}

function SopApTable({ ingest }: { ingest: IngestResult }) {
  const actors = [...new Set(ingest.segments.map((x) => x.actor ?? '—'))]
  return (
    <div className="mt-6 overflow-x-auto scroll-thin rounded-[12px] border border-rule">
      <table className="w-full min-w-[760px] border-collapse text-[13px]">
        <thead>
          <tr className="bg-paper-2 text-left">
            <th rowSpan={2} className="border-b border-rule px-3 py-2 font-mono text-[11px] font-medium text-muted">
              NO
            </th>
            <th rowSpan={2} className="border-b border-rule px-3 py-2 font-mono text-[11px] font-medium text-muted">
              KEGIATAN
            </th>
            <th colSpan={actors.length} className="border-b border-l border-rule px-3 py-2 text-center font-mono text-[11px] font-medium text-muted">
              PELAKSANA
            </th>
            <th colSpan={3} className="border-b border-l border-rule px-3 py-2 text-center font-mono text-[11px] font-medium text-muted">
              MUTU BAKU
            </th>
          </tr>
          <tr className="bg-paper-2 text-left">
            {actors.map((a) => (
              <th key={a} className="border-b border-l border-rule px-2 py-2 text-center text-[11.5px] font-medium text-ink-2">
                {a}
              </th>
            ))}
            {['Kelengkapan', 'Waktu', 'Output'].map((h) => (
              <th key={h} className="border-b border-l border-rule px-2 py-2 text-[11.5px] font-medium text-ink-2">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ingest.segments.map((seg) => (
            <tr key={seg.id} className="align-top">
              <td className="border-b border-rule px-3 py-2.5 font-mono text-accent-strong">{seg.id}</td>
              <td className="border-b border-rule px-3 py-2.5 text-ink">{seg.text}</td>
              {actors.map((a) => (
                <td key={a} className="border-b border-l border-rule px-2 py-2.5 text-center">
                  {(seg.actor ?? '—') === a && <span className="inline-block h-3.5 w-6 rounded-[3px] border border-ink-2 bg-paper-2" aria-label="pelaksana" />}
                </td>
              ))}
              <td className="border-b border-l border-rule px-2 py-2.5 text-ink-2">{seg.kelengkapan}</td>
              <td className="border-b border-l border-rule px-2 py-2.5 whitespace-nowrap text-ink-2">{seg.waktu}</td>
              <td className="border-b border-l border-rule px-2 py-2.5 text-ink-2">{seg.output}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

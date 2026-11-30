import { AnimatePresence, motion } from 'motion/react'
import { ClipboardList, Download, FileCode, FlaskConical, Info, ListChecks, Lock, Package, Table2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { PdpRow } from '../../lib/controls/pdp'
import { downloadText, hashChain, sha256Hex, shortHash, toCsv, type LogEvent, type TraceRow } from '../../lib/evidence'
import type { TestPath } from '../../lib/testcases'
import type { Graph, Scenario } from '@shared/types'

const ease = [0.16, 1, 0.3, 1] as const

const EVENT_LABEL: Record<LogEvent['type'], string> = {
  ekstraksi: 'Ekstraksi',
  jawab: 'Jawaban',
  'batal-jawab': 'Jawaban dibatalkan',
  putus: 'Keputusan kendali',
  'batal-putus': 'Keputusan dibatalkan',
}

export default function EvidenceDrawer({
  open,
  onClose,
  scenario,
  graph,
  xml,
  fileName,
  events,
  trace,
  paths,
  pdp,
  pending,
  onDownloadBpmn,
}: {
  open: boolean
  onClose: () => void
  scenario: Scenario
  graph: Graph
  xml: string
  fileName: string
  events: LogEvent[]
  trace: TraceRow[]
  paths: TestPath[]
  pdp: PdpRow[]
  pending: number
  onDownloadBpmn: () => void
}) {
  const [chain, setChain] = useState<string[]>([])
  const [xmlHash, setXmlHash] = useState('')

  useEffect(() => {
    if (!open) return
    let live = true
    hashChain(events).then((h) => live && setChain(h))
    sha256Hex(xml).then((h) => live && setXmlHash(h))
    return () => {
      live = false
    }
  }, [open, events, xml])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const base = scenario.id
  const files = [
    { icon: FileCode, title: fileName, desc: 'BPMN 2.0 + jejak sumber di dokumentasi setiap elemen', fmt: 'BPMN', run: onDownloadBpmn },
    {
      icon: Table2,
      title: 'Matriks jejak',
      desc: 'Kalimat SOP → elemen → jabatan → SLA → form → keputusan',
      fmt: 'CSV',
      run: () =>
        downloadText(
          `matriks-jejak-${base}.csv`,
          toCsv([
            ['Kalimat SOP', 'Isi', 'Elemen BPMN', 'Jabatan', 'SLA', 'Field form', 'Keputusan manusia'],
            ...trace.map((r) => [r.ref, r.text, r.elements.map((n) => n.label).join('; '), r.roles.join('; '), r.sla, r.fields.join('; '), r.decisions.join('; ')]),
          ]),
          'text/csv',
        ),
    },
    {
      icon: FlaskConical,
      title: 'Skenario uji',
      desc: `${paths.length} jalur, data uji, acuan SOP`,
      fmt: 'CSV',
      run: () =>
        downloadText(
          `skenario-uji-${base}.csv`,
          toCsv([
            ['Jalur', 'Langkah', 'Tugas', 'Jabatan', 'Data uji'],
            ...paths.flatMap((p) => p.steps.map((s, i) => [p.id, i + 1, s.node.label, s.lane?.role ?? '', s.data.map((d) => `${d.field}=${d.value}`).join('; ')])),
          ]),
          'text/csv',
        ),
    },
    {
      icon: Lock,
      title: 'Draf catatan pemrosesan (RoPA)',
      desc: 'Field data pribadi, kategori Pasal 4, usulan retensi',
      fmt: 'CSV',
      run: () =>
        downloadText(
          `ropa-${base}.csv`,
          toCsv([
            ['Field', 'Kategori', 'Jenis', 'Pasal', 'Diproses oleh', 'Retensi (usulan)'],
            ...pdp.filter((r) => r.tag && r.tag.cat !== 'bebas').map((r) => [r.field.label, r.tag!.cat, r.tag!.jenis, r.tag!.pasal, r.lanes.join('; '), 'diisi pemilik proses']),
          ]),
          'text/csv',
        ),
    },
    {
      icon: ListChecks,
      title: 'Log konfirmasi',
      desc: `${events.length} kejadian: siapa memutuskan apa, kapan, dengan alasan`,
      fmt: 'JSON',
      run: () => downloadText(`log-konfirmasi-${base}.json`, JSON.stringify(events.map((e, i) => ({ ...e, sha256: chain[i] })), null, 2), 'application/json'),
    },
    {
      icon: ClipboardList,
      title: 'Isi awal monitoring SOP AP',
      desc: 'Tabel 7 PermenPAN-RB 35/2012; kolom penilaian diisi manusia',
      fmt: 'CSV',
      run: () =>
        downloadText(
          `monitoring-sop-${base}.csv`,
          toCsv([
            ['No', 'Prosedur', 'Berjalan dengan baik / tidak', 'Catatan', 'Tindakan yang harus diambil', 'Paraf penilai'],
            ...graph.nodes.filter((n) => n.kind === 'task').map((n, i) => [i + 1, n.label, '', '', '', '']),
          ]),
          'text/csv',
        ),
    },
  ]

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <button className="absolute inset-0 bg-graphite/40" aria-label="Tutup paket bukti" onClick={onClose} />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Paket bukti"
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ duration: 0.35, ease }}
            className="absolute top-0 right-0 flex h-full w-full max-w-[580px] flex-col bg-surface shadow-float"
          >
            <header className="flex items-center justify-between border-b border-rule px-5 py-4">
              <div>
                <h2 className="flex items-center gap-2 text-[17px] font-semibold">
                  <Package size={17} aria-hidden="true" /> Paket bukti
                  <span className="rounded-[4px] bg-paper-2 px-1.5 py-0.5 font-mono text-[10.5px] text-muted">VERSI {events.length}</span>
                </h2>
                <p className="mt-0.5 text-[12px] text-muted">{scenario.processName}</p>
              </div>
              <button autoFocus onClick={onClose} className="rounded-[var(--radius-ctl)] p-2 text-muted hover:bg-paper-2 hover:text-ink" aria-label="Tutup">
                <X size={18} />
              </button>
            </header>

            <div className="flex-1 space-y-5 overflow-y-auto p-5 scroll-thin">
              <p className="flex items-start gap-2.5 rounded-[10px] bg-accent-soft p-3 text-[12.5px] leading-relaxed text-accent-strong">
                <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                AlurKerja mencatat apa yang terjadi saat proses berjalan. Paket ini mencatat mengapa prosesnya dirancang begitu: dari kalimat SOP mana, dan siapa yang
                mengonfirmasi.
              </p>

              <section>
                <h3 className="mono-label mb-2 text-muted">Sidik jari versi · SHA-256 berantai</h3>
                <ol className="overflow-hidden rounded-[10px] border border-rule">
                  {[...events].reverse().slice(0, 6).map((e, k) => {
                    const i = events.length - 1 - k
                    return (
                      <li key={`${e.at}-${i}`} className={`flex items-center gap-3 border-b border-rule px-3 py-2.5 last:border-b-0 ${k === 0 ? 'bg-paper' : ''}`}>
                        <span className={`rounded-[4px] px-1.5 py-0.5 font-mono text-[10.5px] ${k === 0 ? 'bg-graphite text-on-graphite' : 'bg-paper-2 text-muted'}`}>v{i + 1}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] text-ink">
                            {EVENT_LABEL[e.type]}: {e.label}
                          </span>
                          <span className="block text-[11px] text-muted">
                            {new Date(e.at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
                            {e.reason && ` · alasan: ${e.reason}`}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-ink-2">{shortHash(chain[i] ?? '')}</span>
                      </li>
                    )
                  })}
                </ol>
                <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                  Hash tiap kejadian mengikat hash sebelumnya, jadi perubahan isi atau urutan bisa dideteksi. BPMN saat ini:{' '}
                  <span className="font-mono text-ink-2">{shortHash(xmlHash)}</span>
                </p>
              </section>

              <section>
                <h3 className="mono-label mb-2 text-muted">Isi paket</h3>
                <ul className="space-y-1.5">
                  {files.map((f) => (
                    <li key={f.title}>
                      <button onClick={f.run} className="flex w-full items-center gap-3 rounded-[10px] border border-rule px-3 py-2.5 text-left hover:border-accent-line hover:bg-paper">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-paper-2">
                          <f.icon size={16} className="text-ink-2" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-medium text-ink">{f.title}</span>
                          <span className="block truncate text-[11.5px] text-muted">{f.desc}</span>
                        </span>
                        <span className="shrink-0 rounded-[4px] bg-paper-2 px-1.5 py-0.5 font-mono text-[10px] text-muted">{f.fmt}</span>
                        <Download size={15} className="shrink-0 text-ink-2" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <footer className="flex items-center justify-between gap-3 border-t border-rule px-5 py-3.5">
              <p className={`text-[12px] ${pending ? 'text-warn-ink' : 'text-ok'}`}>
                {pending ? `Ditandai DRAF sampai ${pending} hal di antrean diputuskan.` : 'Semua keputusan tercatat. Siap dibawa ke AlurKerja.'}
              </p>
              <button onClick={onClose} className="btn btn-ghost">
                Selesai
              </button>
            </footer>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

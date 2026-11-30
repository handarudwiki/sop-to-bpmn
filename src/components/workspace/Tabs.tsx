import { AlertTriangle, Check, CircleCheck, CircleMinus, CircleQuestionMark, Copy, Download, FlaskConical, Lock, Play, TriangleAlert, Upload, XCircle } from 'lucide-react'
import { useMemo, useState } from 'react'
import { formFields } from '@shared/bpmn'
import type { Issue } from '../../lib/preflight'
import { dpiaChecklist, pdpMap, type PdpCat, type PdpTags } from '../../lib/controls/pdp'
import { downloadText, toCsv, type TraceRow } from '../../lib/evidence'
import type { PathKind, TestPath } from '../../lib/testcases'
import type { FormField, Graph, Scenario } from '@shared/types'

function FieldPreview({ f }: { f: FormField }) {
  if (f.type === 'INPUT_FILE_UPLOAD') {
    return (
      <div className="flex items-center gap-2 rounded-[var(--radius-ctl)] border border-dashed border-rule-2 bg-paper px-3 py-2.5 text-[12.5px] text-muted">
        <Upload size={14} aria-hidden="true" /> Unggah PDF, maks. 10 MB
      </div>
    )
  }
  if (f.type === 'INPUT_SELECT') {
    return (
      <div className="flex gap-2">
        {(f.options ?? []).map((o) => (
          <span key={o} className="rounded-[var(--radius-ctl)] border border-rule-2 bg-surface px-3 py-1.5 text-[12.5px] text-ink-2 capitalize">
            {o}
          </span>
        ))}
      </div>
    )
  }
  return <div className={`rounded-[var(--radius-ctl)] border border-rule-2 bg-surface ${f.type === 'INPUT_TEXTAREA' ? 'h-14' : 'h-9'}`} />
}

export function FormTab({ graph, scenario, pdpTags }: { graph: Graph; scenario: Scenario; pdpTags?: PdpTags }) {
  const tasks = graph.nodes.filter((n) => n.kind === 'start' || n.kind === 'task')
  const condFields = new Map(graph.edges.filter((e) => e.cond).map((e) => [e.cond!.field, e]))
  return (
    <div className="p-4 sm:p-5">
      <PrivacyPanel graph={graph} scenario={scenario} pdpTags={pdpTags} />
      <h3 className="mt-8 mb-2 text-[15px] font-semibold text-ink">Form per tugas</h3>
      <p className="mb-4 max-w-[52rem] text-[13.5px] text-ink-2">
        Setiap user task dan start event diberi form, syarat Cek Siap Deploy AlurKerja. Field bertanda <span className="font-mono text-[12.5px]">bawaan</span>{' '}
        tidak punya sumber di SOP. Field yang menentukan cabang gateway memakai nama variabel yang sama dengan kondisinya, sesuai aturan{' '}
        <span className="font-mono text-[12.5px]">alurkerja:form</span>.
      </p>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {tasks.map((t) => (
          <article key={t.id} className="min-w-0 rounded-[var(--radius-card)] border border-rule bg-paper">
            <header className="flex items-center justify-between gap-2 border-b border-rule px-4 py-3">
              <h3 className="text-[15px] font-semibold">{t.label}</h3>
              <span className="font-mono text-[10.5px] text-muted">
                {t.kind === 'start' ? 'start event' : 'user task'}
                {!t.form?.length && ' · bawaan'}
              </span>
            </header>
            <div className="space-y-4 p-4">
              {formFields(t).map((f) => {
                const cond = condFields.get(f.name)
                return (
                  <div key={f.name}>
                    <div className="mb-1.5 flex items-baseline justify-between gap-2">
                      <span className="text-[13px] font-medium text-ink">
                        {f.label}
                        {f.required && <span className="ml-0.5 text-accent">*</span>}
                      </span>
                      <span className="font-mono text-[10px] text-faint">{f.type}</span>
                    </div>
                    <FieldPreview f={f} />
                    <p className="mt-1.5 font-mono text-[10.5px] text-muted">
                      name: {f.name} · dari {f.refs.join(', ')}
                      {cond && (
                        <span className="text-accent-strong">
                          {' '}
                          · dipakai {'${'}
                          {cond.cond!.field} {cond.cond!.op} '{cond.cond!.value}'{'}'}
                        </span>
                      )}
                    </p>
                  </div>
                )
              })}
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}

export function MappingTab({ scenario, graph }: { scenario: Scenario; graph: Graph }) {
  return (
    <div className="p-4 sm:p-5">
      <p className="mb-4 max-w-[52rem] text-[13.5px] text-ink-2">
        Fitur Check SOP Lanes di Studio mencocokkan nama lane dengan Struktur Organisasi secara persis, jadi singkatan dan istilah berbeda tidak tertangkap.
        FlowForge memetakan aktor lebih dulu, lalu menamai lane sesuai jabatan, sehingga pencocokan di Studio langsung berhasil.
      </p>
      <div className="overflow-x-auto scroll-thin rounded-[var(--radius-card)] border border-rule">
        <table className="w-full min-w-[720px] border-collapse text-[13.5px]">
          <thead>
            <tr className="bg-paper-2 text-left">
              {['Aktor di SOP', 'Jabatan di Struktur Organisasi', 'Keyakinan', 'Alasan', 'Sumber'].map((h) => (
                <th key={h} className="border-b border-rule px-4 py-2.5 font-mono text-[10.5px] font-medium tracking-[0.06em] text-muted uppercase">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {graph.lanes.map((l) => {
              const low = l.score < 0.8
              return (
                <tr key={l.id} className="align-top">
                  <td className="border-b border-rule px-4 py-3 font-medium text-ink">{l.name}</td>
                  <td className="border-b border-rule px-4 py-3 text-ink-2">{l.role}</td>
                  <td className="border-b border-rule px-4 py-3">
                    <span
                      className={`rounded-[4px] px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                        l.by ? 'bg-ok-soft text-ok' : low ? 'bg-warn-soft text-warn-ink' : 'bg-accent-soft text-accent-strong'
                      }`}
                    >
                      {l.by ? 'ditetapkan' : `${Math.round(l.score * 100)}%${low ? ' · cek' : ''}`}
                    </span>
                  </td>
                  <td className="border-b border-rule px-4 py-3 text-ink-2">{l.reason}</td>
                  <td className="border-b border-rule px-4 py-3 font-mono text-[12px] text-muted">
                    {l.by ? (l.by.startsWith('q') ? l.by.toUpperCase().replace('Q', 'P') : `Kendali ${l.by.split(':')[0]}`) : l.refs.join(', ')}
                  </td>
                </tr>
              )
            })}
            {graph.pools.map((p) => (
              <tr key={p.id} className="align-top">
                <td className="border-b border-rule px-4 py-3 font-medium text-ink">{p.name}</td>
                <td className="border-b border-rule px-4 py-3 text-muted">Pihak eksternal, jadi pool terpisah</td>
                <td className="border-b border-rule px-4 py-3">
                  <span className="rounded-[4px] bg-paper-2 px-1.5 py-0.5 font-mono text-[11px] text-muted">pool</span>
                </td>
                <td className="border-b border-rule px-4 py-3 text-ink-2">Tidak ditugaskan task. Berinteraksi lewat message flow.</td>
                <td className="border-b border-rule px-4 py-3 font-mono text-[12px] text-muted">{p.refs.join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-[12.5px] text-muted">
        Jabatan tersedia di workspace: <span className="text-ink-2">{scenario.orgRoles.join(' · ')}</span>
      </p>
    </div>
  )
}

function highlight(xml: string) {
  const esc = xml.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  // Warnai atribut sebelum nama tag agar span sisipan tidak ikut tercocokkan.
  return esc
    .replace(/([\w:]+)="(.*?)"/g, '<span class="text-on-graphite-2">$1</span>=<span class="text-ok-soft">"$2"</span>')
    .replace(/(&lt;\/?)([\w:]+)/g, '$1<span class="text-accent-line">$2</span>')
}

export function XmlTab({ xml, fileName, onDownload, issues }: { xml: string; fileName: string; onDownload: () => void; issues: Issue[] }) {
  const html = useMemo(() => highlight(xml), [xml])
  const [ok, setOk] = useState(false)
  return (
    <div className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[46rem] text-[13.5px] text-ink-2">
          Ditulis oleh compiler, bukan oleh model. Unggah lewat Studio → Drive → <span className="font-medium text-ink">Upload BPMN or DMN file</span>.
        </p>
        <div className="flex gap-2">
          <button
            className="btn btn-ghost"
            onClick={async () => {
              await navigator.clipboard.writeText(xml)
              setOk(true)
              setTimeout(() => setOk(false), 1500)
            }}
          >
            {ok ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />} {ok ? 'Tersalin' : 'Salin XML'}
          </button>
          <button className="btn btn-primary" onClick={onDownload}>
            <Download size={15} aria-hidden="true" /> Unduh
          </button>
        </div>
      </div>
      <Preflight issues={issues} />
      <figure className="overflow-hidden rounded-[var(--radius-card)] border border-graphite-rule bg-graphite">
        <figcaption className="flex items-center justify-between border-b border-graphite-rule px-4 py-2.5 font-mono text-[11.5px] text-on-graphite-2">
          <span>{fileName}</span>
          <span>{(new Blob([xml]).size / 1024).toFixed(1)} KB</span>
        </figcaption>
        <pre
          className="max-h-[60vh] overflow-auto p-4 font-mono text-[11.5px] leading-[1.65] text-on-graphite scroll-thin"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </figure>
    </div>
  )
}

function Preflight({ issues }: { issues: Issue[] }) {
  const errors = issues.filter((i) => i.level === 'error')
  const ordered = [...errors, ...issues.filter((i) => i.level === 'warning')]
  return (
    <section
      aria-label="Pemeriksaan siap deploy"
      className={`mb-4 rounded-[var(--radius-card)] border px-4 py-3 ${errors.length ? 'border-rule-2 bg-warn-soft' : 'border-rule bg-ok-soft'}`}
    >
      <p className={`flex items-center gap-2 text-[14px] font-semibold ${errors.length ? 'text-warn-ink' : 'text-ok'}`}>
        {errors.length ? <AlertTriangle size={16} aria-hidden="true" /> : <CircleCheck size={16} aria-hidden="true" />}
        {errors.length
          ? `Draf: ${errors.length} hal harus diselesaikan sebelum deploy`
          : 'Siap deploy ke AlurKerja: penerima tugas, form, SLA, pesan, dan dokumentasi sudah lengkap'}
      </p>
      {ordered.length > 0 && (
        <ul className="mt-2 space-y-1">
          {ordered.map((i, k) => (
            <li key={k} className="flex gap-2 text-[13px] text-ink-2">
              {i.level === 'error' ? (
                <XCircle size={14} className="mt-[3px] shrink-0 text-warn-ink" aria-label="Wajib" />
              ) : (
                <AlertTriangle size={14} className="mt-[3px] shrink-0 text-muted" aria-label="Saran" />
              )}
              <span>{i.text}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const CAT_STYLE: Record<PdpCat, { label: string; cls: string }> = {
  spesifik: { label: 'Spesifik', cls: 'bg-warn-soft text-warn-ink' },
  umum: { label: 'Umum', cls: 'bg-accent-soft text-accent-strong' },
  bebas: { label: 'Periksa isi bebas', cls: 'bg-paper-2 text-muted' },
}

function PrivacyPanel({ graph, scenario, pdpTags }: { graph: Graph; scenario: Scenario; pdpTags?: PdpTags }) {
  const rows = useMemo(() => pdpMap(graph, pdpTags), [graph, pdpTags])
  const dpia = useMemo(() => dpiaChecklist(graph, rows), [graph, rows])
  const personal = rows.filter((r) => r.tag && r.tag.cat !== 'bebas')
  const spesifik = rows.filter((r) => r.tag?.cat === 'spesifik').length
  const exportRopa = () =>
    downloadText(
      `ropa-${scenario.id}.csv`,
      toCsv([
        ['Field', 'Jenis input', 'Kategori UU 27/2022', 'Jenis data', 'Pasal', 'Diproses oleh', 'Sumber SOP', 'Tujuan (usulan)', 'Retensi (usulan)'],
        ...personal.map((r) => [r.field.label, r.field.type, r.tag!.cat, r.tag!.jenis, r.tag!.pasal, r.lanes.join('; '), r.field.refs.join(' '), scenario.processName, 'diisi pemilik proses']),
      ]),
      'text/csv',
    )
  return (
    <section aria-label="Data pribadi">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-[46rem]">
          <h3 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            <Lock size={15} className="text-warn" aria-hidden="true" /> Peta data pribadi · {rows.length} field, {personal.length} data pribadi, {spesifik} spesifik
          </h3>
          <p className="mt-1 text-[12.5px] text-muted">
            Kategori menurut UU 27/2022 Pasal 4, dari label field (klasifikasi awal, perlu konfirmasi). Membantu menyusun DPIA; bukan nasihat hukum dan tidak
            menggantikan DPO.
          </p>
        </div>
        <button onClick={exportRopa} disabled={!personal.length} className="btn btn-ghost">
          <Download size={14} aria-hidden="true" /> Draf RoPA (Ps. 31)
        </button>
      </div>
      <div className="mt-3 overflow-x-auto scroll-thin rounded-[var(--radius-card)] border border-rule">
        <table className="w-full min-w-[640px] border-collapse text-[13px]">
          <thead>
            <tr className="bg-paper-2 text-left">
              {['Field form', 'Kategori', 'Diproses oleh', 'Sumber'].map((h) => (
                <th key={h} className="border-b border-rule px-3 py-2 font-mono text-[10.5px] font-medium tracking-[0.06em] text-muted uppercase">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.field.name} className="align-top">
                <td className="border-b border-rule px-3 py-2.5">
                  <span className="flex items-center gap-1.5 font-medium text-ink">
                    {r.tag && r.tag.cat !== 'bebas' && <Lock size={12} className={r.tag.cat === 'spesifik' ? 'text-warn' : 'text-accent'} aria-hidden="true" />}
                    {r.field.label}
                  </span>
                  <span className="font-mono text-[10.5px] text-muted">{r.field.name}</span>
                </td>
                <td className="border-b border-rule px-3 py-2.5">
                  {r.tag ? (
                    <span className={`rounded-[4px] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase ${CAT_STYLE[r.tag.cat].cls}`}>
                      {CAT_STYLE[r.tag.cat].label}
                      {r.tag.cat !== 'bebas' && ` · ${r.tag.jenis} · ${r.tag.pasal}`}
                    </span>
                  ) : (
                    <span className="text-[12px] text-faint">bukan data pribadi</span>
                  )}
                </td>
                <td className="border-b border-rule px-3 py-2.5 text-[12.5px] text-ink-2">{r.lanes.join(', ')}</td>
                <td className="border-b border-rule px-3 py-2.5 font-mono text-[11px] text-accent-strong">{r.field.refs.join(' ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 rounded-[var(--radius-card)] border border-rule p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-[13.5px] font-semibold text-ink">Pemicu DPIA · UU 27/2022 Pasal 34 ayat (2)</h4>
          <span className="rounded-[4px] bg-warn-soft px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-warn-ink">
            {dpia.filter((d) => d.status === 'terpicu').length} TERPICU · {dpia.filter((d) => d.status === 'tanya').length} PERLU JAWABAN
          </span>
        </div>
        <ul className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
          {dpia.map((d) => {
            const Icon = d.status === 'terpicu' ? TriangleAlert : d.status === 'tanya' ? CircleQuestionMark : CircleMinus
            return (
              <li
                key={d.huruf}
                className={`flex items-start gap-2 rounded-[9px] px-3 py-2 ${d.status === 'terpicu' ? 'bg-warn-soft' : d.status === 'tanya' ? 'bg-paper' : ''}`}
              >
                <Icon size={14} className={`mt-0.5 shrink-0 ${d.status === 'terpicu' ? 'text-warn' : d.status === 'tanya' ? 'text-accent-strong' : 'text-faint'}`} aria-hidden="true" />
                <span>
                  <span className="block text-[12.5px] font-medium text-ink">
                    {d.huruf}. {d.label}
                  </span>
                  <span className="block text-[11.5px] text-muted">
                    {d.status === 'terpicu' ? 'terpicu · ' : d.status === 'tanya' ? '' : 'tidak · '}
                    {d.note}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

const KIND_LABEL: Record<PathKind, { label: string; cls: string }> = {
  normal: { label: 'Normal', cls: 'bg-paper-2 text-ink-2' },
  revisi: { label: 'Revisi', cls: 'bg-accent-soft text-accent-strong' },
  ditolak: { label: 'Ditolak', cls: 'bg-paper-2 text-ink-2' },
  menunggu: { label: 'Menunggu jawaban', cls: 'bg-bad-soft text-bad' },
}

export function ScenarioTab({ scenario, paths, coverage }: { scenario: Scenario; paths: TestPath[]; coverage: number }) {
  const [sel, setSel] = useState(0)
  const p = paths[Math.min(sel, paths.length - 1)]
  const waiting = paths.filter((x) => !x.complete).length
  const exportCsv = () =>
    downloadText(
      `skenario-uji-${scenario.id}.csv`,
      toCsv([
        ['Jalur', 'Kategori', 'Langkah', 'Tugas yang diharapkan', 'Jabatan', 'Data uji', 'Acuan SOP'],
        ...paths.flatMap((x) =>
          x.steps.map((st, i) => [
            x.id,
            KIND_LABEL[x.kind].label,
            i + 1,
            st.node.label,
            st.lane?.role ?? '',
            st.data.map((d) => `${d.field}=${d.value}`).join('; '),
            st.node.by ? st.node.by.toUpperCase().replace('Q', 'P') : st.node.refs.join(' '),
          ]),
        ),
      ]),
      'text/csv',
    )
  return (
    <div className="space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-[44rem]">
          <h3 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            <FlaskConical size={15} className="text-accent" aria-hidden="true" /> {paths.length} skenario · {coverage}% cabang tercakup · loop diuji 0 dan 1 kali
          </h3>
          <p className="mt-1 text-[12.5px] text-muted">
            Acuan hasil diambil dari kalimat SOP. Pelengkap Generate Test Suite AlurKerja: skenario terikat ke versi draf, jadi bisa diulang setelah perbaikan.
            {waiting > 0 && ` ${waiting} jalur menunggu jawaban pertanyaan.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={exportCsv} className="btn btn-ghost">
            <Download size={14} aria-hidden="true" /> CSV
          </button>
          <button disabled title="Menunggu integrasi API AlurKerja (direct-start/direct-complete)" className="btn btn-primary">
            <Play size={14} aria-hidden="true" /> Jalankan di TEST
          </button>
        </div>
      </div>
      <ol className="overflow-hidden rounded-[var(--radius-card)] border border-rule">
        {paths.map((x, i) => {
          const end = x.steps[x.steps.length - 1]?.node
          return (
            <li key={x.id}>
              <button
                onClick={() => setSel(i)}
                aria-pressed={i === sel}
                className={`flex w-full items-center gap-3 border-b border-rule px-3.5 py-2.5 text-left last:border-b-0 hover:bg-paper ${
                  i === sel ? 'bg-accent-soft shadow-[inset_3px_0_0_var(--color-accent)]' : 'bg-surface'
                }`}
              >
                <span className="w-7 shrink-0 font-mono text-[12px] font-semibold text-muted">{x.id}</span>
                <span className={`shrink-0 rounded-[4px] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase ${KIND_LABEL[x.kind].cls}`}>{KIND_LABEL[x.kind].label}</span>
                <span className="min-w-0 flex-1 truncate text-[13px] text-ink">
                  {x.steps
                    .filter((st) => st.data.length)
                    .map((st) => st.data.map((d) => `${d.field.replace(/_/g, ' ')} ${d.value}`).join(', '))
                    .join(' → ') || 'jalur utama'}{' '}
                  → {end?.label}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-muted">{x.steps.length} langkah</span>
                <span className="shrink-0 rounded-[4px] bg-paper-2 px-1.5 py-0.5 font-mono text-[10px] text-muted">BELUM DIJALANKAN</span>
              </button>
            </li>
          )
        })}
      </ol>
      {p && (
        <div className="overflow-x-auto scroll-thin rounded-[var(--radius-card)] border border-rule">
          <table className="w-full min-w-[640px] border-collapse text-[12.5px]">
            <caption className="px-3.5 pt-3 pb-1 text-left text-[13.5px] font-semibold text-ink">
              {p.id} {KIND_LABEL[p.kind].label}: langkah, data uji, dan acuan SOP
            </caption>
            <thead>
              <tr className="text-left">
                {['#', 'Tugas yang diharapkan', 'Jabatan', 'Data uji', 'Acuan'].map((h) => (
                  <th key={h} className="border-b border-rule px-3 py-2 font-mono text-[10px] font-medium tracking-[0.06em] text-muted uppercase">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.steps.map((st, i) => (
                <tr key={`${st.node.id}-${i}`}>
                  <td className="border-b border-rule px-3 py-2 font-mono text-muted">{i + 1}</td>
                  <td className="border-b border-rule px-3 py-2 text-ink">{st.node.label}</td>
                  <td className="border-b border-rule px-3 py-2 text-ink-2">{st.lane?.role ?? '—'}</td>
                  <td className="border-b border-rule px-3 py-2 font-mono text-[11.5px] text-ink">
                    {st.data.length ? st.data.map((d) => `${d.field} = ${d.value}`).join(', ') : <span className="text-faint">—</span>}
                  </td>
                  <td className="border-b border-rule px-3 py-2">
                    {st.node.by ? (
                      <span className="rounded-[4px] bg-ok-soft px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-ok">{st.node.by.toUpperCase().replace('Q', 'P')}</span>
                    ) : (
                      st.node.refs.map((r) => (
                        <span key={r} className="mr-1 rounded-[4px] bg-accent-soft px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-accent-strong">
                          {r}
                        </span>
                      ))
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function TraceTab({ scenario, rows }: { scenario: Scenario; rows: TraceRow[] }) {
  const mapped = rows.filter((r) => r.elements.length).length
  const exportCsv = () =>
    downloadText(
      `matriks-jejak-${scenario.id}.csv`,
      toCsv([
        ['Kalimat SOP', 'Isi', 'Elemen BPMN', 'Jabatan', 'SLA', 'Field form', 'Keputusan manusia'],
        ...rows.map((r) => [r.ref, r.text, r.elements.map((n) => n.label).join('; '), r.roles.join('; '), r.sla, r.fields.join('; '), r.decisions.join('; ')]),
      ]),
      'text/csv',
    )
  return (
    <div className="space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-[44rem]">
          <h3 className="text-[15px] font-semibold text-ink">
            Matriks jejak · {mapped} dari {rows.length} kalimat terpetakan
          </h3>
          <p className="mt-1 text-[12.5px] text-muted">
            AlurKerja mencatat apa yang terjadi saat proses berjalan. Matriks ini mencatat mengapa prosesnya dirancang begitu: dari kalimat SOP mana, dan siapa yang
            mengonfirmasi. Kalimat tanpa elemen adalah celah yang perlu ditinjau.
          </p>
        </div>
        <button onClick={exportCsv} className="btn btn-ghost">
          <Download size={14} aria-hidden="true" /> CSV
        </button>
      </div>
      <div className="overflow-x-auto scroll-thin rounded-[var(--radius-card)] border border-rule">
        <table className="w-full min-w-[760px] border-collapse text-[12.5px]">
          <thead>
            <tr className="bg-paper-2 text-left">
              {['Kalimat SOP', 'Elemen BPMN', 'Jabatan', 'SLA', 'Field', 'Keputusan'].map((h) => (
                <th key={h} className="border-b border-rule px-3 py-2 font-mono text-[10px] font-medium tracking-[0.06em] text-muted uppercase">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.ref} className={`align-top ${r.elements.length ? '' : 'bg-warn-soft'}`}>
                <td className="w-[30%] border-b border-rule px-3 py-2.5">
                  <span className="font-mono text-[11px] font-semibold text-accent-strong">{r.ref}</span>
                  <span className="mt-0.5 block text-ink-2">{r.text}</span>
                </td>
                <td className="border-b border-rule px-3 py-2.5 text-ink">{r.elements.map((n) => n.label).join(', ') || <span className="text-warn-ink">belum terpetakan</span>}</td>
                <td className="border-b border-rule px-3 py-2.5 text-ink-2">{r.roles.join(', ') || '—'}</td>
                <td className="border-b border-rule px-3 py-2.5 font-mono text-[11.5px] text-ink-2">{r.sla ?? '—'}</td>
                <td className="border-b border-rule px-3 py-2.5 text-ink-2">{r.fields.join(', ') || '—'}</td>
                <td className="border-b border-rule px-3 py-2.5 text-ink-2">
                  {r.decisions.length ? r.decisions.map((d) => <span key={d} className="block">{d}</span>) : <span className="text-faint">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

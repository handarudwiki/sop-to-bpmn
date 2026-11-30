import { Check, Copy, Download, Lock, Upload } from 'lucide-react'
import { useMemo, useState } from 'react'
import { isGateway, type FormField, type Graph, type PNode } from '@shared/types'
import { kindLabel, TASK_LABEL } from '../../lib/notation'

function FieldPreview({ f }: { f: FormField }) {
  if (f.type === 'INPUT_FILE_UPLOAD') {
    return (
      <div className="flex items-center gap-2 rounded-[var(--radius-ctl)] border border-dashed border-rule-2 bg-paper px-3 py-2.5 text-[12.5px] text-muted">
        <Upload size={14} aria-hidden="true" /> Unggah jpg, png, pdf, docx, xlsx · maks. 50 MB
      </div>
    )
  }
  if (f.type === 'INPUT_CHECKBOX') {
    return <div className="size-4 rounded-[4px] border border-rule-2 bg-surface" />
  }
  if (f.type === 'INPUT_NUMBER' || f.type === 'INPUT_DATE' || f.type === 'INPUT_EMAIL') {
    const hint = f.type === 'INPUT_DATE' ? 'dd/MM/yyyy' : f.type === 'INPUT_EMAIL' ? 'nama@contoh.com' : f.currency ? 'Rp 0' : '0'
    return <div className="flex h-9 items-center rounded-[var(--radius-ctl)] border border-rule-2 bg-surface px-3 font-mono text-[12px] text-faint">{hint}</div>
  }
  if (f.type === 'INPUT_SELECT' || f.type === 'INPUT_RADIO') {
    return (
      <div className="flex flex-wrap gap-2">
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

const fmt = (v: unknown) => (typeof v === 'string' ? JSON.stringify(v) : String(v))

export function FormTab({ graph }: { graph: Graph }) {
  const tasks = graph.nodes.filter((n) => n.form?.length)
  const condFields = new Map(graph.edges.filter((e) => e.cond).map((e) => [e.cond!.field, e]))
  return (
    <div className="p-4 sm:p-5">
      <p className="mb-4 max-w-[52rem] text-[13.5px] text-ink-2">
        Field dibuat untuk start event dan user task, dengan format <span className="font-mono text-[12.5px]">alurkerja:form</span> yang sama dengan Studio. Data dari langkah
        sebelumnya tampil read-only (ikon gembok) di atas field yang diisi di langkah itu. Field yang menentukan cabang gateway memakai nama variabel yang sama dengan kondisinya.
      </p>
      {!tasks.length && <p className="text-[13.5px] text-muted">Tidak ada task yang memerlukan form.</p>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {tasks.map((t) => (
          <article key={t.id} className="min-w-0 rounded-[var(--radius-card)] border border-rule bg-paper">
            <header className="flex items-center justify-between gap-2 border-b border-rule px-4 py-3">
              <h3 className="text-[15px] font-semibold">{t.label}</h3>
              <span className="font-mono text-[10.5px] text-muted">{t.kind === 'start' ? 'start event' : TASK_LABEL[t.taskType ?? 'user'].toLowerCase()}</span>
            </header>
            <div className="space-y-4 p-4">
              {t.form!.map((f) => {
                const cond = condFields.get(f.name)
                return (
                  <div key={f.name} className={f.readonly ? 'opacity-70' : undefined}>
                    <div className="mb-1.5 flex items-baseline justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[13px] font-medium text-ink">
                        {f.readonly && <Lock size={11} className="text-muted" aria-label="Read-only dari langkah sebelumnya" />}
                        {f.label}
                        {f.required && !f.readonly && <span className="ml-0.5 text-accent">*</span>}
                      </span>
                      <span className="font-mono text-[10px] text-faint">{f.type}</span>
                    </div>
                    <FieldPreview f={f} />
                    <p className="mt-1.5 font-mono text-[10.5px] text-muted">
                      name: {f.name}
                      {f.refs.length > 0 && ` · dari ${f.refs.join(', ')}`}
                      {cond && (
                        <span className="text-accent-strong">
                          {' '}
                          · dipakai {'${'}
                          {cond.cond!.field} {cond.cond!.op} {fmt(cond.cond!.value)}
                          {'}'}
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

export function MappingTab({ orgRoles, graph }: { orgRoles: string[]; graph: Graph }) {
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
              const unmapped = l.score < 0
              const low = !unmapped && l.score < 0.8
              const parent = graph.lanes.find((p) => p.id === l.parent)
              return (
                <tr key={l.id} className="align-top">
                  <td className="border-b border-rule px-4 py-3 font-medium text-ink">
                    {parent && <span className="text-muted">{parent.name} › </span>}
                    {l.name}
                  </td>
                  <td className="border-b border-rule px-4 py-3 text-ink-2">{unmapped ? <span className="text-muted">— (nama lane = nama aktor)</span> : l.role}</td>
                  <td className="border-b border-rule px-4 py-3">
                    <span
                      className={`rounded-[4px] px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                        l.by ? 'bg-ok-soft text-ok' : unmapped || low ? 'bg-warn-soft text-warn-ink' : 'bg-accent-soft text-accent-strong'
                      }`}
                    >
                      {l.by ? 'ditetapkan' : unmapped ? 'belum' : `${Math.round(l.score * 100)}%${low ? ' · cek' : ''}`}
                    </span>
                  </td>
                  <td className="border-b border-rule px-4 py-3 text-ink-2">{l.reason}</td>
                  <td className="border-b border-rule px-4 py-3 font-mono text-[12px] text-muted">{l.by ? 'jawaban' : l.refs.join(', ')}</td>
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
        Jabatan tersedia di workspace: <span className="text-ink-2">{orgRoles.length ? orgRoles.join(' · ') : 'tidak diberikan'}</span>
      </p>
    </div>
  )
}

/** Ringkasan notasi BPMN yang dipakai draf, dikelompokkan per kategori bpmn.id. */
export function NotationTab({ graph }: { graph: Graph }) {
  const all: PNode[] = []
  const collect = (ns: PNode[]) =>
    ns.forEach((n) => {
      all.push(n)
      if (n.children) collect(n.children.nodes)
    })
  collect(graph.nodes)
  const edges = [...graph.edges, ...graph.nodes.flatMap((n) => n.children?.edges ?? [])]
  const count = (items: string[]) => {
    const m = new Map<string, number>()
    for (const k of items) m.set(k, (m.get(k) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }
  const markers = all.flatMap((n) => [
    n.marker === 'loop' ? 'Loop' : n.marker === 'miParallel' ? 'Multi-instance paralel' : n.marker === 'miSequential' ? 'Multi-instance berurutan' : '',
    n.compensation ? 'Compensation' : '',
  ])
  const assocs = graph.assocs ?? []
  const groups: { title: string; items: [string, number][] }[] = [
    { title: 'Activity', items: count(all.filter((n) => n.kind === 'task' || n.kind === 'subProcess' || n.kind === 'callActivity').map(kindLabel)) },
    { title: 'Marker activity', items: count(markers.filter(Boolean)) },
    { title: 'Event', items: count(all.filter((n) => ['start', 'end', 'catch', 'throw', 'boundary'].includes(n.kind)).map(kindLabel)) },
    { title: 'Gateway', items: count(all.filter((n) => isGateway(n.kind)).map((n) => `${kindLabel(n)}${n.label ? ' · split' : ' · join'}`)) },
    { title: 'Pool & lane', items: count([...graph.lanes.map((l) => (l.parent ? 'Nested lane' : 'Lane')), ...graph.pools.map(() => 'Black box pool')]) },
    {
      title: 'Flow',
      items: count([
        ...edges.map((e) => (e.isDefault ? 'Default flow' : e.cond ? 'Conditional flow' : 'Sequence flow')),
        ...graph.msgs.map(() => 'Message flow'),
        ...assocs.map((a) => (a.kind === 'dataInput' ? 'Data input association' : a.kind === 'dataOutput' ? 'Data output association' : 'Association')),
      ]),
    },
    {
      title: 'Artifact',
      items: count([
        ...all.filter((n) => n.kind === 'dataObject' || n.kind === 'dataStore' || n.kind === 'annotation').map(kindLabel),
        ...(graph.groups ?? []).map(() => 'Group'),
        ...all.filter((n) => n.kind === 'placeholder').map(() => 'Pertanyaan terbuka (text annotation)'),
      ]),
    },
  ]
  return (
    <div className="p-4 sm:p-5">
      <p className="mb-4 max-w-[52rem] text-[13.5px] text-ink-2">
        Notasi BPMN 2.0 yang dipilih Gemini untuk SOP ini. Kategori mengikuti referensi notasi bpmn.id. Tipe task ditentukan dari cara pekerjaan dilakukan: lewat aplikasi (user), fisik tanpa sistem
        (manual), atau otomatis oleh sistem (service, script, business rule, send, receive).
      </p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {groups.map((g) => (
          <article key={g.title} className="rounded-[var(--radius-card)] border border-rule bg-paper">
            <h3 className="border-b border-rule px-4 py-2.5 text-[14px] font-semibold">{g.title}</h3>
            {g.items.length ? (
              <ul className="divide-y divide-rule">
                {g.items.map(([k, v]) => (
                  <li key={k} className="flex items-center justify-between gap-3 px-4 py-2 text-[13px]">
                    <span className="text-ink-2">{k}</span>
                    <span className="font-mono text-[12px] text-ink tabular-nums">{v}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-3 text-[12.5px] text-faint">Tidak dipakai di SOP ini</p>
            )}
          </article>
        ))}
      </div>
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

export function XmlTab({ xml, fileName, onDownload }: { xml: string; fileName: string; onDownload: () => void }) {
  const html = useMemo(() => highlight(xml), [xml])
  const [ok, setOk] = useState(false)
  return (
    <div className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[46rem] text-[13.5px] text-ink-2">
          Ditulis oleh compiler di server, bukan oleh model. Unggah lewat Studio → Drive → <span className="font-medium text-ink">Upload BPMN or DMN file</span>.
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
      <figure className="overflow-hidden rounded-[var(--radius-card)] border border-graphite-rule bg-graphite">
        <figcaption className="flex items-center justify-between border-b border-graphite-rule px-4 py-2.5 font-mono text-[11.5px] text-on-graphite-2">
          <span>{fileName}</span>
          <span>{(new Blob([xml]).size / 1024).toFixed(1)} KB</span>
        </figcaption>
        <pre className="max-h-[60vh] overflow-auto p-4 font-mono text-[11.5px] leading-[1.65] text-on-graphite scroll-thin" dangerouslySetInnerHTML={{ __html: html }} />
      </figure>
    </div>
  )
}

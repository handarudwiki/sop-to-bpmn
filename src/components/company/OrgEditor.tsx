import { AlertTriangle, CheckCircle2, FileUp, Plus, RefreshCw, Save, Trash2, Undo2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { validateOrg, type OrgPosition, type OrgStructure } from '@shared/org'
import { extractOrg, saveOrg } from '../../lib/api'
import { isAdmin, useAuth } from '../../lib/auth'

const newId = () => `j_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const inputCls = 'w-full rounded-[8px] border border-rule-2 bg-surface px-2.5 py-1.5 text-[13px] text-ink outline-none placeholder:text-faint focus:border-accent-line disabled:bg-paper disabled:text-ink-2'

/** Urutan pohon: pucuk pimpinan dulu, bawahan menjorok di bawah atasannya. */
function tree(positions: OrgPosition[]) {
  const kids = new Map<string | null, OrgPosition[]>()
  const ids = new Set(positions.map((p) => p.id))
  for (const p of positions) {
    const k = p.reportsTo && ids.has(p.reportsTo) ? p.reportsTo : null
    kids.set(k, [...(kids.get(k) ?? []), p])
  }
  const out: { p: OrgPosition; depth: number }[] = []
  const seen = new Set<string>()
  const walk = (k: string | null, depth: number) => {
    for (const p of kids.get(k) ?? []) {
      if (seen.has(p.id)) continue
      seen.add(p.id)
      out.push({ p, depth })
      walk(p.id, depth + 1)
    }
  }
  walk(null, 0)
  // Sisa (rantai melingkar) tetap ditampilkan supaya bisa diperbaiki.
  for (const p of positions) if (!seen.has(p.id)) out.push({ p, depth: 0 })
  return out
}

export default function OrgEditor() {
  const { me, org, setOrg } = useAuth()
  const admin = isAdmin(me)
  const saved = org ?? { positions: [], source: 'manual' as const }
  const [draft, setDraft] = useState<OrgPosition[]>(saved.positions)
  const [meta, setMeta] = useState<Pick<OrgStructure, 'source' | 'fileName'>>({ source: saved.source, fileName: saved.fileName })
  const [warnings, setWarnings] = useState<string[]>([])
  const [busy, setBusy] = useState<'extract' | 'save' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved.positions)
  const errors = useMemo(() => [...(draft.some((p) => !p.title.trim()) ? ['Nama jabatan tidak boleh kosong.'] : []), ...validateOrg(draft)], [draft])
  const rows = useMemo(() => tree(draft), [draft])

  const patch = (id: string, v: Partial<OrgPosition>) => setDraft((d) => d.map((p) => (p.id === id ? { ...p, ...v } : p)))
  const remove = (id: string) => setDraft((d) => d.filter((p) => p.id !== id).map((p) => (p.reportsTo === id ? { ...p, reportsTo: null } : p)))
  const add = (reportsTo: string | null = null) => setDraft((d) => [...d, { id: newId(), title: '', unit: '', reportsTo, aliases: [] }])

  const upload = async (f: File) => {
    if (draft.length && !confirm('Ganti draf struktur saat ini dengan hasil ekstraksi dokumen? Perubahan yang belum disimpan akan hilang.')) return
    setBusy('extract')
    setError(null)
    setWarnings([])
    try {
      const out = await extractOrg(f)
      setDraft(out.positions)
      setWarnings(out.warnings)
      setMeta({ source: 'upload', fileName: f.name })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const save = async () => {
    setBusy('save')
    setError(null)
    try {
      const out = await saveOrg({ positions: draft.map((p) => ({ ...p, title: p.title.trim(), unit: p.unit.trim() })), source: meta.source, fileName: meta.fileName })
      setOrg(out)
      setDraft(out.positions)
      setWarnings([])
      setSavedAt(new Date().toLocaleTimeString('id-ID', { timeStyle: 'short' }))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <section aria-label="Struktur organisasi" className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-[18px] font-semibold">Struktur organisasi</h2>
          <p className="mt-1 max-w-[46rem] text-[13.5px] leading-relaxed text-muted">
            Daftar jabatan dan atasan langsungnya. Dipakai untuk menamai lane saat ekstraksi SOP dan menentukan siapa yang Accountable di matriks RACI.
            {saved.updatedAt && (
              <span className="mt-1 block font-mono text-[11.5px]">
                Disimpan {new Date(saved.updatedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
                {saved.updatedBy && ` oleh ${saved.updatedBy}`}
                {saved.source === 'upload' && saved.fileName && ` · dari ${saved.fileName}`}
              </span>
            )}
          </p>
        </div>
        {admin && (
          <div className="flex shrink-0 flex-wrap gap-2">
            <button onClick={() => input.current?.click()} disabled={!!busy} className="btn btn-ghost">
              {busy === 'extract' ? <RefreshCw size={15} className="animate-spin" aria-hidden="true" /> : <FileUp size={15} aria-hidden="true" />}
              {busy === 'extract' ? 'Gemini membaca dokumen…' : 'Ekstrak dari dokumen'}
            </button>
            <input
              ref={input}
              type="file"
              accept=".docx,.pdf,.txt,.csv,.png,.jpg,.jpeg,.webp"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void upload(f)
                e.target.value = ''
              }}
            />
            {dirty && (
              <button onClick={() => (setDraft(saved.positions), setMeta({ source: saved.source, fileName: saved.fileName }), setWarnings([]))} disabled={!!busy} className="btn btn-ghost">
                <Undo2 size={15} aria-hidden="true" /> Batalkan perubahan
              </button>
            )}
            <button onClick={() => void save()} disabled={!dirty || errors.length > 0 || !!busy} className="btn btn-primary">
              {busy === 'save' ? <RefreshCw size={15} className="animate-spin" aria-hidden="true" /> : <Save size={15} aria-hidden="true" />} Simpan struktur
            </button>
          </div>
        )}
      </div>

      {!admin && <p className="rounded-[10px] border border-rule bg-paper px-3 py-2 text-[12.5px] text-muted">Hanya admin perusahaan yang dapat mengubah struktur organisasi.</p>}
      {meta.source === 'upload' && dirty && (
        <p className="rounded-[10px] border border-accent-line/60 bg-accent-soft/60 px-3 py-2 text-[12.5px] text-ink">
          Draf dari <span className="font-medium">{meta.fileName}</span>. Periksa nama jabatan dan atasannya, lalu simpan.
        </p>
      )}
      {warnings.length > 0 && (
        <ul className="list-disc space-y-1 rounded-[10px] border border-warn/40 bg-warn-soft/70 py-2 pr-3 pl-7 text-[12.5px] text-warn-ink">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {(error || (dirty && errors.length > 0)) && (
        <p role="alert" className="flex items-start gap-2 text-[13px] text-warn-ink">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {error ?? errors.join(' ')}
        </p>
      )}
      {savedAt && !dirty && (
        <p className="flex items-center gap-2 text-[13px] text-ok">
          <CheckCircle2 size={15} aria-hidden="true" /> Tersimpan pukul {savedAt}.
        </p>
      )}

      <div className="overflow-x-auto rounded-[var(--radius-card)] border border-rule scroll-thin">
        <table className="w-full min-w-[860px] table-fixed border-collapse text-[13px]">
          <thead>
            <tr className="bg-paper-2 text-left font-mono text-[10.5px] text-muted uppercase">
              <th className="w-[32%] px-3 py-2 font-medium">Jabatan</th>
              <th className="w-[20%] px-3 py-2 font-medium">Unit</th>
              <th className="w-[22%] px-3 py-2 font-medium">Atasan langsung</th>
              <th className="w-[20%] px-3 py-2 font-medium">Sebutan lain di SOP</th>
              <th className="w-[6%] px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, depth }) => (
              <tr key={p.id} className="border-t border-rule align-middle">
                <td className="px-3 py-1.5">
                  <div className="flex items-center gap-1.5" style={{ paddingLeft: Math.min(depth, 6) * 16 }}>
                    {depth > 0 && <span className="font-mono text-[11px] text-faint">└</span>}
                    <input aria-label="Nama jabatan" className={inputCls} value={p.title} disabled={!admin} onChange={(e) => patch(p.id, { title: e.target.value })} placeholder="mis. Kepala Cabang" />
                  </div>
                </td>
                <td className="px-3 py-1.5">
                  <input aria-label="Unit" className={inputCls} value={p.unit} disabled={!admin} onChange={(e) => patch(p.id, { unit: e.target.value })} placeholder={p.title ? "" : "mis. Cabang"} />
                </td>
                <td className="px-3 py-1.5">
                  <select aria-label="Atasan langsung" className={inputCls} value={p.reportsTo ?? ''} disabled={!admin} onChange={(e) => patch(p.id, { reportsTo: e.target.value || null })}>
                    <option value="">— pucuk pimpinan —</option>
                    {draft
                      .filter((x) => x.id !== p.id)
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.title || '(tanpa nama)'}
                        </option>
                      ))}
                  </select>
                </td>
                <td className="px-3 py-1.5">
                  <input
                    aria-label="Sebutan lain"
                    className={inputCls}
                    defaultValue={p.aliases.join(', ')}
                    key={`${p.id}:${p.aliases.join('|')}`}
                    disabled={!admin}
                    onBlur={(e) => patch(p.id, { aliases: [...new Set(e.target.value.split(',').map((s) => s.trim()).filter(Boolean))] })}
                    placeholder={p.title ? "" : "mis. Kacab, KC"}
                  />
                </td>
                <td className="px-2 py-1.5 text-right">
                  {admin && (
                    <span className="inline-flex gap-0.5">
                      <button onClick={() => add(p.id)} className="rounded p-1 text-faint hover:bg-paper-2 hover:text-ink" aria-label={`Tambah bawahan ${p.title}`} title="Tambah bawahan">
                        <Plus size={14} />
                      </button>
                      <button onClick={() => remove(p.id)} className="rounded p-1 text-faint hover:bg-paper-2 hover:text-bad-ink" aria-label={`Hapus ${p.title}`} title="Hapus">
                        <Trash2 size={14} />
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-[13px] text-muted">
                  Belum ada jabatan. {admin ? 'Tambahkan manual atau ekstrak dari dokumen struktur organisasi (SK, bagan, daftar jabatan).' : ''}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {admin && (
        <button onClick={() => add()} className="btn btn-ghost">
          <Plus size={15} aria-hidden="true" /> Tambah jabatan
        </button>
      )}
    </section>
  )
}

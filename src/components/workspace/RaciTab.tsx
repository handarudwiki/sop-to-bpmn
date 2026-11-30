import { AlertTriangle, Download } from 'lucide-react'
import { useMemo } from 'react'
import { buildRaci, raciCsv, type RaciLetter, type RaciRow } from '@shared/raci'
import type { Graph } from '@shared/types'
import { useAk } from '../../lib/ak'

const LETTER: Record<RaciLetter, { label: string; cls: string }> = {
  R: { label: 'Responsible: mengerjakan', cls: 'bg-ink text-accent-ink' },
  A: { label: 'Accountable: mengesahkan / bertanggung jawab akhir', cls: 'bg-accent text-accent-ink' },
  C: { label: 'Consulted: memberi masukan/data', cls: 'bg-ok-soft text-ok' },
  I: { label: 'Informed: diberi tahu', cls: 'bg-paper-2 text-ink-2' },
}

const A_VIA: Record<RaciRow['aVia'], string> = {
  keputusan: 'aktivitas keputusan',
  penyetuju: 'penyetuju berikutnya di alur',
  atasan: 'atasan langsung (struktur organisasi)',
  'tidak-ada': 'belum ditentukan',
}

export default function RaciTab({ graph, processName, onFocusNode }: { graph: Graph; processName: string; onFocusNode: (id: string) => void }) {
  const { positions, org, status } = useAk()
  const raci = useMemo(() => buildRaci(graph, positions), [graph, positions])

  const download = () => {
    // BOM supaya Excel membaca UTF-8 dengan benar.
    const blob = new Blob(['\ufeff', raciCsv(raci)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `raci-${processName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'proses'}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <p className="max-w-[56rem] text-[13.5px] leading-relaxed text-ink-2">
          Disusun dari diagram dan struktur organisasi {org ? `AlurKerja ${org.organizationName} (${positions.length} jabatan)` : '(masuk dengan AlurKerja untuk memakai struktur organisasi)'}. R = lane pelaksana. A = pelaksana
          sendiri bila aktivitasnya keputusan, penyetuju berikutnya di alur, atau atasan langsung R. C = lane yang menyiapkan data untuk aktivitas ini dan pihak luar yang mengirim
          pesan. I = lane penerima serah terima berikutnya dan pihak luar yang menerima pesan. Diperbarui otomatis saat diagram berubah.
        </p>
        <button onClick={download} disabled={!raci.rows.length} className="btn btn-ghost shrink-0">
          <Download size={15} aria-hidden="true" /> Ekspor CSV
        </button>
      </div>

      {raci.issues.length > 0 && (
        <ul className="space-y-1 rounded-[var(--radius-card)] border border-warn/40 bg-warn-soft/60 px-4 py-3 text-[12.5px] leading-snug text-warn-ink">
          {raci.issues.map((i) => (
            <li key={i} className="flex gap-2">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> {i}
              {i.includes('struktur organisasi') && (
                <a href={`${status?.baseUrl ?? ''}/studio/${status?.tenant ?? ''}/organization-structure`} target="_blank" rel="noreferrer" className="shrink-0 font-medium underline">
                  Buka di AlurKerja
                </a>
              )}
            </li>
          ))}
        </ul>
      )}

      {raci.rows.length ? (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-rule scroll-thin">
          <table className="w-full border-collapse text-[13px]" style={{ minWidth: 320 + raci.columns.length * 120 }}>
            <thead>
              <tr className="bg-paper-2 align-bottom">
                <th className="sticky left-0 z-10 w-[280px] bg-paper-2 px-3 py-2 text-left font-mono text-[10.5px] font-medium text-muted uppercase">Aktivitas</th>
                {raci.columns.map((c) => (
                  <th key={c.key} className="border-l border-rule px-2 py-2 text-center align-bottom">
                    <span className={`block text-[12px] font-semibold leading-tight ${c.kind === 'eksternal' ? 'text-muted' : 'text-ink'}`}>{c.label}</span>
                    <span className="mt-0.5 block font-mono text-[10px] font-normal text-muted">
                      {c.kind === 'eksternal' ? 'pihak luar' : c.fromOrg ? 'atasan (struktur)' : c.unit || (c.inOrg ? 'jabatan' : '')}
                    </span>
                    {c.kind === 'jabatan' && !c.inOrg && positions.length > 0 && (
                      <span className="mt-1 inline-block rounded-[3px] bg-warn-soft px-1 font-mono text-[9.5px] text-warn-ink">tidak di struktur</span>
                    )}
                  </th>
                ))}
                <th className="border-l border-rule px-3 py-2 text-left font-mono text-[10.5px] font-medium text-muted uppercase">A dari</th>
              </tr>
            </thead>
            <tbody>
              {raci.rows.map((r) => (
                <tr key={r.nodeId} className="border-t border-rule">
                  <td className="sticky left-0 z-10 bg-surface px-3 py-2">
                    <button onClick={() => onFocusNode(r.nodeId)} className="text-left text-[13px] font-medium text-ink hover:text-accent-strong hover:underline" title="Tampilkan di diagram">
                      {r.activity}
                    </button>
                    <span className="block font-mono text-[10.5px] text-muted">{r.by ? 'dari jawaban analis' : r.refs.join(', ')}</span>
                  </td>
                  {raci.columns.map((c) => (
                    <td key={c.key} className="border-l border-rule px-2 py-2 text-center">
                      <span className="inline-flex gap-1">
                        {(r.cells[c.key] ?? []).map((l) => (
                          <span key={l} title={LETTER[l].label} className={`inline-flex h-6 w-6 items-center justify-center rounded-[5px] font-mono text-[12px] font-bold ${LETTER[l].cls}`}>
                            {l}
                          </span>
                        ))}
                      </span>
                    </td>
                  ))}
                  <td className={`border-l border-rule px-3 py-2 text-[12px] ${r.aVia === 'tidak-ada' ? 'font-medium text-warn-ink' : 'text-muted'}`}>{A_VIA[r.aVia]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-[13.5px] text-muted">Belum ada aktivitas di diagram.</p>
      )}

      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[12px] text-muted">
        {(Object.keys(LETTER) as RaciLetter[]).map((l) => (
          <li key={l} className="flex items-center gap-1.5">
            <span className={`inline-flex h-5 w-5 items-center justify-center rounded-[4px] font-mono text-[11px] font-bold ${LETTER[l].cls}`}>{l}</span> {LETTER[l].label}
          </li>
        ))}
      </ul>
    </div>
  )
}

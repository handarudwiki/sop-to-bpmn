import { CATEGORY_LABEL, type ComplianceReport } from '../../shared/compliance'
import { fmtMinutes, KIND_LABEL, PATTERN_LABEL, type InspectReport } from '../../shared/inspector'
import type { IntelProposal } from '../../shared/sop'
import type { Finding } from './controls'

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)

const fnv = (s: string) => {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(36)
}
// Kunci keputusan dibatasi server (500 karakter); temuan AI bisa menyentuh belasan langkah.
const bounded = (id: string) => (id.length <= 400 ? id : `${id.slice(0, 380)}~${fnv(id)}`)

export function complianceToFindings(r: ComplianceReport): Finding[] {
  return r.findings.map((f) => ({
    id: `reg:${f.category}:${slug(f.title)}`,
    checker: 'reg',
    rule: CATEGORY_LABEL[f.category] ?? f.category,
    level: f.severity === 'rendah' ? 'confirm' : 'block',
    certainty: 'saran',
    title: f.title,
    why: `${f.issue} Saran: ${f.suggestion}`,
    refs: f.refs,
    basis: f.clauses.map((c) => ({ reg: c.code, pasal: `${c.ref} · ${c.title}`, url: '' })),
    nodes: f.nodeIds,
    lanes: [],
    options: [
      { id: 'revisi', label: 'Revisi SOP sesuai saran', hint: f.suggestion },
      { id: 'tidak-berlaku', label: 'Tidak berlaku untuk SOP ini', hint: 'Alasan wajib, tercatat di jejak' },
      { id: 'terima-risiko', label: 'Terima risiko dengan kontrol kompensasi', hint: 'Alasan wajib, tercatat di jejak' },
    ],
    needsReason: ['tidak-berlaku', 'terima-risiko'],
  }))
}

export function inspectorToFindings(r: InspectReport): Finding[] {
  return r.findings.map((f) => {
    const s = f.saving
    const parts = [s.steps && `${s.steps} langkah`, s.handoffs && `${s.handoffs} serah terima`, s.minutes && fmtMinutes(s.minutes)].filter(Boolean)
    return {
      id: bounded(`insp:${f.pattern}:${f.nodeIds.join('+') || slug(f.title)}`),
      checker: 'insp',
      rule: `${KIND_LABEL[f.kind]} · ${f.origin === 'ai' ? 'Temuan AI' : PATTERN_LABEL[f.pattern]}`,
      level: 'confirm',
      certainty: 'saran',
      title: f.title,
      why: `${f.issue} Saran: ${f.suggestion}${parts.length ? ` Potensi hemat ${parts.join(' · ')}.` : ''}${f.review.verdict === 'belum_ditinjau' ? ' Belum ditinjau AI (hasil detektor sistem).' : ''}`,
      refs: f.refs,
      basis: [],
      nodes: f.nodeIds,
      lanes: [],
      options: [
        { id: 'sederhanakan', label: 'Sederhanakan sesuai saran', hint: f.suggestion },
        { id: 'pertahankan', label: 'Pertahankan, langkah ini kontrol wajib', hint: 'Alasan wajib, tercatat di jejak' },
      ],
      needsReason: ['pertahankan'],
    }
  })
}

export function proposalsToFindings(list: IntelProposal[]): Finding[] {
  return list.map((p) => ({
    id: `intel:${p.id}`,
    checker: 'intel',
    rule: p.kind,
    level: 'confirm',
    certainty: 'saran',
    title: p.title,
    why: `${p.evidence} Usulan: ${p.change}`,
    refs: [],
    basis: [{ reg: 'Intelijen Keputusan', pasal: p.source, url: '' }],
    nodes: [],
    lanes: [],
    options: [
      { id: 'setujui', label: 'Setujui revisi SOP', hint: 'Masuk daftar revisi SOP, tercatat di jejak' },
      { id: 'tolak', label: 'Tolak usulan', hint: 'Alasan wajib, tercatat di jejak' },
    ],
    needsReason: ['tolak'],
  }))
}

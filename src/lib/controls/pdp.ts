import { BASIS } from '../../data/rules'
import type { FormField, Graph, PNode, Scenario } from '../../../shared/types'
import { formFields } from '../../../shared/bpmn'
import type { Finding } from './types'

export type PdpCat = 'spesifik' | 'umum' | 'bebas'
export interface PdpTag {
  cat: PdpCat
  jenis: string
  pasal: string
}

const LEXICON: [RegExp, PdpTag][] = [
  [/rekam medi|diagnos|surat (keterangan )?(dokter|sehat|sakit)|hasil (lab|pemeriksaan)|riwayat penyakit|bpjs kesehatan|disabilitas/, { cat: 'spesifik', jenis: 'kesehatan', pasal: 'Ps. 4(2) a' }],
  [/sidik jari|biometri|retina|\biris\b|swafoto|selfie|pengenalan wajah/, { cat: 'spesifik', jenis: 'biometrik', pasal: 'Ps. 4(2) b' }],
  [/skck|catatan kepolisian|riwayat pidana/, { cat: 'spesifik', jenis: 'catatan kejahatan', pasal: 'Ps. 4(2) d' }],
  [/akta (kelahiran|lahir)|data anak|\bnisn\b/, { cat: 'spesifik', jenis: 'data anak', pasal: 'Ps. 4(2) e' }],
  [/rekening|slip gaji|penghasilan|saldo|kartu kredit|buku tabungan/, { cat: 'spesifik', jenis: 'keuangan pribadi', pasal: 'Ps. 4(2) f' }],
  [/\bktp\b|\bnik\b|kartu keluarga|\bkk\b|paspor|npwp|nomor (hp|telepon)|e-?mail|alamat/, { cat: 'umum', jenis: 'identitas', pasal: 'Ps. 4(3) f' }],
]
const FREE_TEXT: PdpTag = { cat: 'bebas', jenis: 'isi bebas', pasal: '—' }
const NOT_PERSONAL = /kementerian agama|pengadilan agama|dinas kesehatan|rekening kas (daerah|negara)|anak perusahaan|alamat kantor|nomor surat/

export const notPersonal = (f: Pick<FormField, 'name' | 'label'>) => NOT_PERSONAL.test(`${f.name.replace(/_/g, ' ')} ${f.label}`.toLowerCase())

export type PdpTags = Map<string, PdpTag>

export function classifyField(f: Pick<FormField, 'name' | 'label'> & { type?: FormField['type'] }, tags?: PdpTags): PdpTag | null {
  const text = `${f.name.replace(/_/g, ' ')} ${f.label}`.toLowerCase()
  if (NOT_PERSONAL.test(text)) return null
  return LEXICON.find(([re]) => re.test(text))?.[1] ?? tags?.get(f.name) ?? (f.type === 'INPUT_TEXTAREA' ? FREE_TEXT : null)
}

export interface PdpRow {
  field: FormField
  tag: PdpTag | null
  nodes: PNode[]
  lanes: string[]
}

export function pdpMap(g: Graph, tags?: PdpTags): PdpRow[] {
  const rows = new Map<string, PdpRow>()
  for (const n of g.nodes.filter((x) => x.kind === 'start' || x.kind === 'task'))
    for (const f of formFields(n)) {
      const r = rows.get(f.name) ?? { field: f, tag: classifyField(f, tags), nodes: [], lanes: [] }
      r.nodes.push(n)
      const role = g.lanes.find((l) => l.id === n.lane)?.role
      if (role && !r.lanes.includes(role)) r.lanes.push(role)
      rows.set(f.name, r)
    }
  return [...rows.values()]
}

export type DpiaStatus = 'terpicu' | 'tidak' | 'tanya'
export interface DpiaItem {
  huruf: string
  label: string
  status: DpiaStatus
  note: string
}

export function dpiaChecklist(g: Graph, rows: PdpRow[]): DpiaItem[] {
  const spesifik = rows.filter((r) => r.tag?.cat === 'spesifik')
  const scoring = g.nodes.find((n) => n.kind === 'task' && /penilaian|menilai|skor|evaluasi|analisis/i.test(n.label))
  return [
    { huruf: 'a', label: 'Keputusan otomatis berdampak signifikan', status: 'tidak', note: 'setiap keputusan diambil manusia di user task' },
    {
      huruf: 'b',
      label: 'Data pribadi spesifik',
      status: spesifik.length ? 'terpicu' : 'tidak',
      note: spesifik.length ? spesifik.map((r) => r.field.label).join(', ') : 'tidak ditemukan di form',
    },
    { huruf: 'c', label: 'Skala besar', status: 'tanya', note: 'perlu jawaban pemilik proses' },
    {
      huruf: 'd',
      label: 'Evaluasi, penskoran, pemantauan sistematis',
      status: scoring ? 'terpicu' : 'tidak',
      note: scoring ? scoring.label : 'tidak ada tugas penilaian',
    },
    { huruf: 'e', label: 'Pencocokan atau penggabungan data', status: 'tanya', note: 'perlu jawaban (mis. cek ke Dukcapil/SLIK?)' },
    { huruf: 'f', label: 'Teknologi baru', status: 'tidak', note: '—' },
    { huruf: 'g', label: 'Membatasi hak subjek data', status: 'tidak', note: '—' },
  ]
}

export function checkPdp(s: Scenario, g: Graph, tags?: PdpTags): Finding[] {
  void s
  return pdpMap(g, tags)
    .filter((r) => r.tag?.jenis === 'identitas' && r.field.type === 'INPUT_FILE_UPLOAD')
    .map((r) => ({
      id: `PDP-M:${r.field.name}`,
      checker: 'pdp' as const,
      rule: 'PDP-M',
      level: 'confirm' as const,
      certainty: 'saran' as const,
      title: `Perlu menyimpan salinan ${r.field.label}?`,
      why: `${r.field.label} memuat NIK dan foto wajah. Bila hanya untuk verifikasi identitas, salinan file mungkin tidak perlu disimpan.`,
      refs: r.field.refs,
      basis: [BASIS.pdpMinimisasi, BASIS.pdpKategori],
      nodes: r.nodes.map((n) => n.id),
      lanes: [...new Set(r.nodes.map((n) => n.lane))],
      options: [
        { id: 'verify', label: 'Cukup verifikasi NIK', hint: 'File tidak disimpan setelah diverifikasi', patch: {} },
        { id: 'keep', label: 'Simpan salinan, tetapkan retensi', hint: 'Masa retensi wajib, tercatat di RoPA', patch: {} },
        { id: 'dpo', label: 'Tanyakan ke DPO', hint: 'Ditandai menunggu keputusan DPO', patch: {} },
      ],
      needsReason: ['keep', 'dpo'],
    }))
}

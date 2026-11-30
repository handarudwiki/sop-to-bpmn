// Kontrak fitur Governance & Compliance Guardrail: pustaka regulasi (eksternal bawaan + internal unggahan),
// pemetaan elemen BPMN → pasal, dan temuan dari Compliance Agent yang sudah diperiksa Audit Agent.
import type { Answers, Extraction } from './api'
import type { Ref } from './types'

/** Konsep yang menghubungkan elemen proses dengan pasal di knowledge graph (Graph RAG). */
export const CONCEPTS = [
  'identifikasi_nasabah',
  'data_pribadi',
  'transaksi_keuangan',
  'kredit',
  'persetujuan',
  'verifikasi',
  'pemisahan_tugas',
  'pelaporan',
  'pencatatan_arsip',
  'akses_sistem',
  'pengaduan',
  'layanan_publik',
  'waktu_layanan',
  'penolakan',
  'pihak_ketiga',
  'komunikasi_eksternal',
] as const
export type Concept = (typeof CONCEPTS)[number]

export const CONCEPT_LABEL: Record<Concept, string> = {
  identifikasi_nasabah: 'Identifikasi nasabah/pemohon',
  data_pribadi: 'Data pribadi',
  transaksi_keuangan: 'Transaksi keuangan',
  kredit: 'Kredit/pembiayaan',
  persetujuan: 'Persetujuan/otorisasi',
  verifikasi: 'Verifikasi/pemeriksaan',
  pemisahan_tugas: 'Pemisahan tugas',
  pelaporan: 'Pelaporan',
  pencatatan_arsip: 'Pencatatan & arsip',
  akses_sistem: 'Akses sistem',
  pengaduan: 'Pengaduan',
  layanan_publik: 'Layanan publik',
  waktu_layanan: 'Batas waktu layanan',
  penolakan: 'Penolakan/pengembalian',
  pihak_ketiga: 'Pihak ketiga',
  komunikasi_eksternal: 'Komunikasi ke pihak luar',
}

export type RegSource = 'eksternal' | 'internal'
export type Sector = 'perbankan' | 'pemerintah' | 'umum'
export type ClauseKind = 'kewajiban' | 'larangan' | 'batas'

export interface Clause {
  id: string
  /** Rujukan di dokumen aslinya, mis. "Pasal 23 ayat (1)" atau "Bab III butir 4". */
  ref: string
  title: string
  text: string
  kind: ClauseKind
  tags: Concept[]
}

export interface Regulation {
  id: string
  source: RegSource
  /** Nomor dokumen, mis. "UU 8/2010" atau "PD-KRD-01". */
  code: string
  title: string
  issuer: string
  sectors: Sector[]
  /** Catatan sumber/keterbatasan, mis. "ringkasan, verifikasi ke naskah resmi". */
  note?: string
  fileName?: string
  uploadedAt?: string
  /** Pengunggah regulasi internal. */
  uploadedBy?: { id: string; name: string }
  clauses: Clause[]
}

export type RegulationSummary = Omit<Regulation, 'clauses'> & { clauseCount: number }

export type Severity = 'tinggi' | 'sedang' | 'rendah'

export const FINDING_CATEGORIES = [
  'otorisasi',
  'pemisahan_tugas',
  'kontrol_hilang',
  'data_pribadi',
  'pelaporan',
  'batas_waktu',
  'dokumentasi',
  'lainnya',
] as const
export type FindingCategory = (typeof FINDING_CATEGORIES)[number]

export const CATEGORY_LABEL: Record<FindingCategory, string> = {
  otorisasi: 'Otorisasi',
  pemisahan_tugas: 'Pemisahan tugas',
  kontrol_hilang: 'Kontrol tidak ada',
  data_pribadi: 'Data pribadi',
  pelaporan: 'Pelaporan',
  batas_waktu: 'Batas waktu',
  dokumentasi: 'Dokumentasi',
  lainnya: 'Lainnya',
}

/** Pasal yang dirujuk, sudah dilengkapi info regulasinya supaya UI tidak perlu memuat ulang pustaka. */
export interface ClauseHit {
  regulationId: string
  clauseId: string
  source: RegSource
  code: string
  ref: string
  title: string
  text: string
}

export interface ComplianceFinding {
  id: string
  severity: Severity
  category: FindingCategory
  title: string
  issue: string
  /** ID elemen di Graph hasil kompilasi. */
  nodeIds: string[]
  clauses: ClauseHit[]
  suggestion: string
  refs: Ref[]
  /** Agent yang pertama kali menemukan. */
  origin: 'compliance' | 'audit'
  audit: { verdict: 'dikonfirmasi' | 'diubah'; note: string }
}

export type MappingStatus = 'patuh' | 'perhatian' | 'melanggar'

export interface NodeMapping {
  nodeId: string
  status: MappingStatus
  clauses: ClauseHit[]
  note: string
}

export interface ComplianceReport {
  /** Kunci jawaban saat pemeriksaan dijalankan. Berbeda dengan jawaban sekarang = hasil sudah usang. */
  answersKey: string
  checkedAt: string
  regulations: RegulationSummary[]
  /** Jumlah pasal kandidat hasil retrieval yang diberikan ke agent. */
  candidates: number
  mappings: NodeMapping[]
  findings: ComplianceFinding[]
  /** Temuan Compliance Agent yang ditolak Audit Agent atau validator. */
  rejected: { title: string; reason: string }[]
  model: string
  log: { stage: string; detail: string }[]
}

export interface ComplianceRequest {
  extraction: Pick<Extraction, 'id' | 'processName' | 'segments' | 'draft' | 'orgRoles'>
  answers: Answers
  regulationIds: string[]
}

export type ComplianceEvent =
  | { type: 'stage'; stage: string; status: 'running' | 'done' | 'error'; detail?: string }
  | { type: 'result'; report: ComplianceReport }
  | { type: 'error'; message: string }

export const answersKey = (a: Answers) =>
  Object.keys(a)
    .sort()
    .map((k) => `${k}=${a[k]}`)
    .join('&')

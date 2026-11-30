// Kontrak fitur SOP Gap & Redundancy Inspector: langkah yang tumpang tindih, tidak efisien, ambigu, atau celah
// di SOP terdeteksi sebelum BPMN di-deploy, beserta potensi pemangkasan yang dihitung dari diagram.
import type { Answers, Extraction } from './api'
import type { Ref } from './types'

export const INSPECT_KINDS = ['redundan', 'tidak_efisien', 'ambigu', 'celah'] as const
export type InspectKind = (typeof INSPECT_KINDS)[number]

export const KIND_LABEL: Record<InspectKind, string> = {
  redundan: 'Redundan',
  tidak_efisien: 'Tidak efisien',
  ambigu: 'Ambigu',
  celah: 'Celah',
}

export const INSPECT_PATTERNS = [
  'verifikasi_ganda',
  'input_ganda',
  'persetujuan_berlapis',
  'serah_terima_bolak_balik',
  'rework',
  'kerja_manual',
  'istilah_kabur',
  'tanpa_batas_waktu',
  'penolakan_tanpa_pemberitahuan',
  'lainnya',
] as const
export type InspectPattern = (typeof INSPECT_PATTERNS)[number]

export const PATTERN_LABEL: Record<InspectPattern, string> = {
  verifikasi_ganda: 'Verifikasi ganda',
  input_ganda: 'Data diinput ulang',
  persetujuan_berlapis: 'Persetujuan berlapis',
  serah_terima_bolak_balik: 'Serah terima bolak-balik',
  rework: 'Kerja ulang (rework)',
  kerja_manual: 'Kerja manual/fisik',
  istilah_kabur: 'Istilah kabur',
  tanpa_batas_waktu: 'Tanpa batas waktu',
  penolakan_tanpa_pemberitahuan: 'Penolakan tanpa pemberitahuan',
  lainnya: 'Lainnya',
}

export type Impact = 'tinggi' | 'sedang' | 'rendah'

/** Potensi pemangkasan, dihitung sistem dari elemen yang bisa dihapus/digabung (bukan ditebak model). */
export interface Saving {
  steps: number
  handoffs: number
  /** Total SLA langkah yang bisa dipangkas, dalam menit kerja. Null bila langkahnya tidak punya SLA. */
  minutes: number | null
}

export interface InspectFinding {
  id: string
  kind: InspectKind
  pattern: InspectPattern
  impact: Impact
  title: string
  issue: string
  suggestion: string
  /** ID elemen di Graph hasil kompilasi. */
  nodeIds: string[]
  /** Elemen yang disarankan dihapus atau digabung; dasar perhitungan saving. */
  removableIds: string[]
  /** Kalimat SOP sumber. */
  refs: Ref[]
  /** Frasa kabur yang dikutip dari SOP (pola istilah_kabur). */
  quote?: string
  saving: Saving
  /** "sistem" = detektor deterministik (dikonfirmasi agent), "ai" = ditambahkan Inspector Agent. */
  origin: 'sistem' | 'ai'
  review: { verdict: 'dikonfirmasi' | 'diubah' | 'belum_ditinjau'; note: string }
}

export interface ProcessMetrics {
  activities: number
  userTasks: number
  /** Perpindahan kerja antar-lane di sepanjang alur. */
  handoffs: number
  approvals: number
  verifications: number
  reworkLoops: number
  /** Total SLA yang tercantum di SOP, dalam menit kerja (1 hari kerja = 8 jam). */
  slaMinutes: number
  /** Persentase aktivitas manusia yang punya SLA. */
  slaCoverage: number
  openQuestions: number
}

export interface InspectReport {
  answersKey: string
  checkedAt: string
  metrics: ProcessMetrics
  findings: InspectFinding[]
  /** Total potensi pemangkasan dari elemen removable unik di semua temuan. */
  potential: Saving
  /** Kandidat detektor yang ditolak Inspector Agent atau validator. */
  rejected: { title: string; reason: string }[]
  model: string
  log: { stage: string; detail: string }[]
}

export interface InspectRequest {
  extraction: Pick<Extraction, 'id' | 'processName' | 'segments' | 'draft' | 'orgRoles'>
  answers: Answers
}

export type InspectEvent =
  | { type: 'stage'; stage: string; status: 'running' | 'done' | 'error'; detail?: string }
  | { type: 'result'; report: InspectReport }
  | { type: 'error'; message: string }

export const fmtMinutes = (m: number) => {
  if (m < 60) return `${Math.round(m)} menit`
  if (m < 480) return `${+(m / 60).toFixed(1)} jam`
  return `${+(m / 480).toFixed(1)} hari kerja`
}

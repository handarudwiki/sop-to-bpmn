import type { Basis } from '../../data/rules'
import type { Option, Ref } from '../types'

export type Checker = 'sod' | 'pdp' | 'logic' | 'reg'

/** Satu temuan gerbang. Pola UX-nya sama dengan pertanyaan klarifikasi: alasan → opsi → manusia memilih. */
export interface Finding {
  id: string
  checker: Checker
  rule: string
  /** block = memblokir deploy; confirm = wajib diputuskan, tidak memblokir. */
  level: 'block' | 'confirm'
  /** aturan = cek deterministik; saran = butuh konfirmasi (mis. klasifikasi kata kerja tidak yakin). */
  certainty: 'aturan' | 'saran'
  title: string
  why: string
  refs: Ref[]
  basis: Basis[]
  nodes: string[]
  lanes: string[]
  options: Option[]
  /** Opsi yang mewajibkan alasan tertulis. */
  needsReason: string[]
}

export interface Decision {
  option: string
  reason?: string
  at: string
}

export type Decisions = Record<string, Decision>

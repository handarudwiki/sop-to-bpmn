import type { Basis } from '../../data/rules'
import type { Option, Ref } from '../../../shared/types'

export type Checker = 'sod' | 'pdp' | 'logic' | 'reg' | 'insp' | 'jabatan' | 'intel'

export interface Finding {
  id: string
  checker: Checker
  rule: string
  level: 'block' | 'confirm'
  certainty: 'aturan' | 'saran'
  title: string
  why: string
  refs: Ref[]
  basis: Basis[]
  nodes: string[]
  lanes: string[]
  options: Option[]
  needsReason: string[]
}

export interface Decision {
  option: string
  reason?: string
  at: string
}

export type Decisions = Record<string, Decision>

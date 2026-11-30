// Kontrak login dan perusahaan (tenant). Semua data internal (regulasi, struktur organisasi) dimiliki satu perusahaan.
import type { Sector } from './compliance'

export type Role = 'admin' | 'member'

export interface User {
  id: string
  name: string
  email: string
  role: Role
}

export interface Company {
  id: string
  name: string
  sector: Sector
}

export interface Me {
  user: User
  company: Company
}

export interface Member extends User {
  createdAt: string
}

export const PASSWORD_MIN = 8

// Identitas sesi: pengguna AlurKerja + workspace AlurKerja sebagai perusahaan (tenant). Semua data internal dimiliki satu workspace.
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



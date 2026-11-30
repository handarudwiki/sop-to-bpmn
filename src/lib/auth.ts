import { createContext, useContext } from 'react'
import type { Company, Me } from '@shared/auth'
import type { OrgStructure } from '@shared/org'

export interface AuthState {
  /** undefined = masih memeriksa sesi; null = belum masuk. */
  me: Me | null | undefined
  setMe: (me: Me | null) => void
  setCompany: (c: Company) => void
  signOut: () => Promise<void>
  /** Struktur organisasi perusahaan yang sedang masuk (dimuat sekali, diperbarui setelah disimpan). */
  org: OrgStructure | null
  setOrg: (o: OrgStructure) => void
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const v = useContext(AuthContext)
  if (!v) throw new Error('useAuth dipakai di luar AuthProvider')
  return v
}

export const isAdmin = (me: Me | null | undefined) => me?.user.role === 'admin'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Company, Me } from '@shared/auth'
import type { OrgStructure } from '@shared/org'
import { getOrg, logout, me as fetchMe, UNAUTHORIZED } from '../lib/api'
import { AuthContext, type AuthState } from '../lib/auth'

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMeState] = useState<Me | null | undefined>(undefined)
  const [org, setOrg] = useState<OrgStructure | null>(null)

  useEffect(() => {
    fetchMe()
      .then(setMeState)
      .catch(() => setMeState(null))
    const onUnauthorized = () => setMeState(null)
    window.addEventListener(UNAUTHORIZED, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED, onUnauthorized)
  }, [])

  // Struktur organisasi dimuat ulang setiap kali perusahaan yang masuk berganti.
  const companyId = me?.company.id
  useEffect(() => {
    if (!companyId) return
    const c = new AbortController()
    getOrg(c.signal)
      .then(setOrg)
      .catch(() => !c.signal.aborted && setOrg({ positions: [], source: 'manual' }))
    return () => {
      c.abort()
      setOrg(null)
    }
  }, [companyId])

  const setMe = useCallback((m: Me | null) => setMeState(m), [])
  const setCompany = useCallback((company: Company) => setMeState((cur) => (cur ? { ...cur, company } : cur)), [])
  const signOut = useCallback(async () => {
    await logout().catch(() => undefined)
    setMeState(null)
  }, [])

  const value = useMemo<AuthState>(() => ({ me, setMe, setCompany, signOut, org, setOrg }), [me, setMe, setCompany, signOut, org])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

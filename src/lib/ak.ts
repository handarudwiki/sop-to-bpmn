import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { OrgBinding } from '../../shared/bpmn'
import type { OrgPosition } from '../../shared/org'

export interface AkStatus {
  configured: boolean
  connected: boolean
  user?: { name?: string; username?: string } | null
  tenant?: string
  baseUrl?: string
}

export interface AkOrg extends OrgBinding {
  organizationName: string
  roles: { id: number; name: string; parentId: number | null }[]
}

export async function akPost<T>(route: string, body: unknown = {}): Promise<T> {
  const r = await fetch(`/api/ak/${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-FlowForge': '1' },
    body: JSON.stringify(body),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error ?? `Gagal (${r.status})`)
  return j as T
}

export const akLoginHref = () => `/api/ak/login?return=${encodeURIComponent('/' + window.location.hash)}`
export const isLocalOrigin = () => /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)

function useAkState() {
  const [status, setStatus] = useState<AkStatus | null>(() => (isLocalOrigin() ? null : { configured: false, connected: false }))
  const [org, setOrg] = useState<AkOrg | null>(null)
  const [error, setError] = useState<string | null>(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('akError'))

  const refresh = useCallback(async () => {
    try {
      const s: AkStatus = await fetch('/api/ak/status').then((r) => r.json())
      setStatus(s)
      if (s.connected) {
        setOrg(await akPost<AkOrg>('org'))
        setError(null)
      } else setOrg(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    if (!isLocalOrigin()) return
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refresh])

  const logout = useCallback(async () => {
    await akPost('logout')
    await refresh()
  }, [refresh])

  const positions = useMemo<OrgPosition[]>(
    () =>
      org?.roles.map((r) => ({ id: `ak-${r.id}`, title: r.name, unit: org.organizationName, reportsTo: r.parentId === null ? null : `ak-${r.parentId}`, aliases: [] })) ?? [],
    [org],
  )
  const connected = !!status?.connected
  const userName = status?.user?.name || status?.user?.username || 'Pengguna AlurKerja'
  return { status, org, error, refresh, logout, positions, connected, userName }
}

export type AkState = ReturnType<typeof useAkState>

const AkContext = createContext<AkState | null>(null)

export function AkProvider({ children }: { children: ReactNode }) {
  return createElement(AkContext.Provider, { value: useAkState() }, children)
}

export function useAk(): AkState {
  const v = useContext(AkContext)
  if (!v) throw new Error('useAk dipakai di luar AkProvider')
  return v
}

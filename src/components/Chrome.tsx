import { ArrowLeft, ArrowRight, LoaderCircle, LogIn, LogOut, PanelsTopLeft } from 'lucide-react'
import { useState } from 'react'
import { akLoginHref, akPost, isLocalOrigin, useAk } from '../lib/ak'

export const embedded = window.self !== window.top

function InstallButton() {
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  const [msg, setMsg] = useState('')
  const install = async () => {
    setState('busy')
    try {
      const r = await akPost<{ appUrl: string; created: boolean }>('install')
      setState('idle')
      window.open(r.appUrl, '_blank', 'noopener')
    } catch (e) {
      setState('error')
      setMsg(e instanceof Error ? e.message : String(e))
    }
  }
  return (
    <button onClick={() => void install()} disabled={state === 'busy'} className="btn btn-ghost" title={state === 'error' ? msg : 'Pasang FlowForge sebagai halaman di AlurKerja'}>
      {state === 'busy' ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : <PanelsTopLeft size={15} aria-hidden="true" />}
      <span className="hidden lg:inline">{state === 'error' ? 'Gagal memasang' : 'Pasang di AlurKerja'}</span>
    </button>
  )
}

export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" className="fill-ink" />
      <path d="M11 8.5V23.5M11 9.5H19.5M11 16.2H16.5" fill="none" className="stroke-accent-ink" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="22.4" cy="9.5" r="2.5" className="fill-glow-indigo" />
      <circle cx="19.3" cy="16.2" r="2.1" className="fill-accent-ink" opacity="0.7" />
    </svg>
  )
}

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="text-[16.5px] font-semibold tracking-[-0.02em] text-ink">FlowForge</span>
    </span>
  )
}

function AkSession() {
  const ak = useAk()
  if (ak.connected)
    return (
      <span className="flex items-center gap-2">
        <span className="hidden min-w-0 items-center gap-2 rounded-full border border-rule-2 bg-surface py-1 pr-3 pl-2 text-[12.5px] sm:flex" title={`Masuk lewat AlurKerja (${ak.status?.baseUrl})`}>
          <span className="h-2 w-2 shrink-0 rounded-full bg-ok" aria-hidden="true" />
          <span className="font-medium text-ink">AlurKerja · {ak.status?.tenant}</span>
          <span className="max-w-[160px] truncate text-muted">{ak.userName}</span>
        </span>
        {!embedded && <InstallButton />}
        <button onClick={() => void ak.logout()} className="btn btn-ghost" aria-label="Keluar dari FlowForge">
          <LogOut size={15} aria-hidden="true" /> <span className="hidden md:inline">Keluar</span>
        </button>
      </span>
    )
  if (isLocalOrigin() && ak.status?.configured !== false)
    return (
      <a href={akLoginHref()} className="btn btn-primary">
        <LogIn size={15} aria-hidden="true" /> Masuk dengan AlurKerja
      </a>
    )
  return <span className="mono-label hidden rounded-full border border-rule-2 bg-surface px-3 py-1.5 text-muted sm:inline">Mode demo</span>
}

export function Nav({ view }: { view: 'landing' | 'workspace' }) {
  if (view === 'workspace') {
    return (
      <header className="sticky top-0 z-40 border-b border-rule bg-paper/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-4">
            <a href="#/" aria-label="FlowForge, beranda">
              <Logo />
            </a>
            <span className="hidden h-5 w-px bg-rule-2 sm:block" aria-hidden="true" />
            <span className="hidden text-[13.5px] text-muted sm:block">Workspace</span>
          </div>
          <div className="flex items-center gap-3">
            {!embedded && (
              <a href="#/" className="btn btn-ghost">
                <ArrowLeft size={15} aria-hidden="true" /> <span className="hidden sm:inline">Beranda</span>
              </a>
            )}
            <AkSession />
          </div>
        </div>
      </header>
    )
  }
  return (
    <header className="sticky top-3 z-40 px-3 sm:top-4">
      <div className="mx-auto flex h-14 max-w-[1120px] items-center justify-between gap-4 rounded-full border border-rule bg-surface/75 py-2 pr-2 pl-4 shadow-lift backdrop-blur-xl">
        <a href="#/" aria-label="FlowForge, beranda">
          <Logo />
        </a>
        <nav className="hidden items-center gap-7 text-[14px] text-ink-2 md:flex" aria-label="Utama">
          <a className="link-underline" href="#gerbang">
            Gerbang
          </a>
          <a className="link-underline" href="#cara-kerja">
            Cara kerja
          </a>
          <a className="link-underline" href="#pembeda">
            Pembeda
          </a>
          <a className="link-underline" href="#alurkerja">
            AlurKerja
          </a>
        </nav>
        <a href="#/portofolio" className="btn btn-primary">
          Buka aplikasi <ArrowRight size={15} aria-hidden="true" />
        </a>
      </div>
    </header>
  )
}

export function Footer({ view }: { view: 'landing' | 'workspace' }) {
  return (
    <footer className="border-t border-rule">
      <div
        className={`mx-auto flex ${view === 'workspace' ? 'max-w-[1600px]' : 'max-w-[1200px]'} flex-col gap-3 px-4 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6`}
      >
        <span className="flex items-center gap-3">
          <LogoMark size={22} />
          <span>
            <span className="font-medium text-ink">FlowForge</span> · Dokumen SOP menjadi BPMN yang bisa ditelusuri, untuk AlurKerja.
          </span>
        </span>
        <span className="mono-label">ANGEL Innovation Hackathon 2026 · Topik 1</span>
      </div>
    </footer>
  )
}

import { ArrowUpRight, FolderKanban, LayoutDashboard, Lightbulb, LoaderCircle, LogIn, LogOut, PanelsTopLeft, ShieldCheck } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { akPost, useAk } from '../lib/ak'
import { embedded, LogoMark } from './Chrome'

export type Menu = 'dashboard' | 'sop' | 'intel' | 'kepatuhan'

const MENUS: { id: Menu; label: string; href: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', href: '#/dashboard', icon: LayoutDashboard },
  { id: 'sop', label: 'SOP Perusahaan', href: '#/sop', icon: FolderKanban },
  { id: 'intel', label: 'Intelijen Keputusan', href: '#/intelijen', icon: Lightbulb },
  { id: 'kepatuhan', label: 'Kepatuhan & Regulasi', href: '#/kepatuhan', icon: ShieldCheck },
]

function InstallLink() {
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  const [msg, setMsg] = useState('')
  const install = async () => {
    setState('busy')
    try {
      const r = await akPost<{ appUrl: string }>('install')
      setState('idle')
      window.open(r.appUrl, '_blank', 'noopener')
    } catch (e) {
      setState('error')
      const m = e instanceof Error ? e.message : String(e)
      setMsg(/Insufficient permissions|403/.test(m) ? 'Butuh peran admin atau SOP owner di AlurKerja.' : m)
    }
  }
  return (
    <div>
      <button onClick={() => void install()} disabled={state === 'busy'} className="flex items-center gap-1.5 text-[12px] font-semibold text-on-graphite-2 hover:text-on-graphite disabled:opacity-60">
        {state === 'busy' ? <LoaderCircle size={13} className="animate-spin" aria-hidden="true" /> : <PanelsTopLeft size={13} aria-hidden="true" />}
        Pasang sebagai halaman AlurKerja
      </button>
      {state === 'error' && (
        <p role="alert" className="mt-1.5 text-[11.5px] leading-snug text-[oklch(80%_0.1_25)]">
          {msg}
        </p>
      )}
    </div>
  )
}

function ConnectionCard() {
  const ak = useAk()
  if (!ak.connected)
    return (
      <div className="rounded-[18px] bg-gradient-to-br from-navy to-graphite p-4 text-on-graphite">
        <p className="text-[12.5px] font-semibold">Belum terhubung</p>
        <p className="mt-1.5 text-[12px] leading-relaxed text-on-graphite-2">Masuk dengan akun AlurKerja untuk memproses SOP Anda sendiri.</p>
        <a href="#/masuk" className="mt-3 flex items-center justify-center gap-1.5 rounded-[10px] bg-surface px-3 py-2.5 text-[12.5px] font-bold text-navy">
          <LogIn size={14} aria-hidden="true" /> Masuk
        </a>
      </div>
    )
  const appUrl = ak.status?.baseUrl && ak.status.tenant ? `${ak.status.baseUrl}/${ak.status.tenant}/app` : null
  return (
    <div className="space-y-3 rounded-[18px] bg-gradient-to-br from-navy to-graphite p-4 text-on-graphite">
      <p className="flex items-center gap-2 text-[12.5px] font-semibold">
        <span className="h-2 w-2 rounded-full bg-[oklch(80%_0.15_160)]" aria-hidden="true" /> Terhubung ke AlurKerja
      </p>
      <p className="truncate text-[12px] text-on-graphite-2" title={ak.userName}>
        {ak.userName} · {ak.status?.tenant}
      </p>
      {!embedded && appUrl && (
        <a href={appUrl} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1.5 rounded-[10px] bg-surface px-3 py-2.5 text-[12.5px] font-bold text-navy">
          Buka AlurKerja <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      )}
      {!embedded && <InstallLink />}
      <button onClick={() => void ak.logout()} className="flex items-center gap-1.5 text-[12px] font-semibold text-on-graphite-2 hover:text-on-graphite">
        <LogOut size={13} aria-hidden="true" /> Keluar
      </button>
    </div>
  )
}

export default function AppShell({ active, children }: { active: Menu | null; children: ReactNode }) {
  const ak = useAk()
  const workspace = ak.connected ? `${ak.org?.organizationName ?? ak.status?.tenant} · AlurKerja` : 'Mode demo'
  return (
    <div className="flex min-h-dvh bg-canvas">
      <aside className="sticky top-0 hidden h-dvh w-[256px] shrink-0 flex-col gap-7 border-r border-rule bg-surface px-5 pt-7 pb-6 lg:flex" aria-label="Navigasi utama">
        <a href={embedded ? '#/dashboard' : '#/'} className="flex items-center gap-3" aria-label="FlowForge, beranda">
          <LogoMark size={38} />
          <span className="min-w-0">
            <span className="block text-[17px] leading-tight font-extrabold tracking-[-0.02em] text-ink">FlowForge</span>
            <span className="block truncate text-[11.5px] text-muted">{workspace}</span>
          </span>
        </a>
        <nav className="space-y-1">
          <p className="px-3 pb-1.5 font-mono text-[10.5px] tracking-[0.12em] text-faint">MENU</p>
          {MENUS.map((m) => (
            <a
              key={m.id}
              href={m.href}
              aria-current={active === m.id ? 'page' : undefined}
              className={`flex items-center gap-3 rounded-[12px] px-3 py-2.5 text-[14px] font-semibold transition-colors ${
                active === m.id ? 'bg-accent text-accent-ink shadow-[0_8px_18px_-10px_oklch(54%_0.2_268/0.7)]' : 'text-ink-2 hover:bg-paper-2 hover:text-ink'
              }`}
            >
              <m.icon size={19} aria-hidden="true" /> {m.label}
            </a>
          ))}
        </nav>
        <div className="flex-1" />
        <ConnectionCard />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-rule bg-surface/90 px-4 py-3 backdrop-blur lg:hidden">
          <a href="#/" aria-label="FlowForge, beranda">
            <LogoMark size={30} />
          </a>
          <nav className="scroll-thin flex min-w-0 flex-1 gap-1 overflow-x-auto" aria-label="Navigasi utama">
            {MENUS.map((m) => (
              <a key={m.id} href={m.href} aria-current={active === m.id ? 'page' : undefined} className={`shrink-0 rounded-[10px] px-3 py-2 text-[13px] font-semibold ${active === m.id ? 'bg-accent text-accent-ink' : 'text-ink-2'}`}>
                {m.label}
              </a>
            ))}
          </nav>
          {ak.connected ? (
            <button onClick={() => void ak.logout()} className="btn btn-line shrink-0 px-3 py-2" aria-label="Keluar">
              <LogOut size={15} aria-hidden="true" />
            </button>
          ) : (
            <a href="#/masuk" className="btn btn-accent shrink-0 px-3 py-2 text-[13px]">
              Masuk
            </a>
          )}
        </header>
        <main className="min-w-0 flex-1 px-4 pt-7 pb-12 sm:px-8">{children}</main>
      </div>
    </div>
  )
}

export function PageHeader({ title, subtitle, actions, badge }: { title: string; subtitle?: ReactNode; actions?: ReactNode; badge?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.03em]">{title}</h1>
          {badge}
        </div>
        {subtitle && <p className="mt-1.5 max-w-[760px] text-[13.5px] leading-relaxed text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  )
}

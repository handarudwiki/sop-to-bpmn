import { Building2, Check, KeyRound, Network, Play, Rocket, ShieldCheck, TriangleAlert, Users } from 'lucide-react'
import { useEffect } from 'react'
import { LogoMark } from '../components/Chrome'
import { akLoginHref, isLocalOrigin, useAk } from '../lib/ak'

const POINTS = [
  { icon: KeyRound, text: 'Satu akun AlurKerja, tanpa password baru di FlowForge' },
  { icon: Network, text: 'Struktur organisasi dan jabatan langsung terbaca' },
  { icon: Rocket, text: 'Deploy TEST, Reading Guide, dan instance uji dari satu layar' },
]

export default function Login() {
  const ak = useAk()
  useEffect(() => {
    if (ak.connected) window.location.hash = '#/dashboard'
  }, [ak.connected])
  const host = ak.status?.baseUrl?.replace(/^https?:\/\//, '') ?? 'AlurKerja'
  const canLogin = isLocalOrigin() && ak.status?.configured !== false

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,640px)_minmax(0,1fr)]">
      <section className="relative hidden flex-col overflow-hidden bg-gradient-to-b from-navy to-graphite px-14 py-12 text-on-graphite lg:flex" aria-label="Tentang FlowForge">
        <div className="pointer-events-none absolute -top-56 left-64 h-[620px] w-[620px] rounded-full bg-[radial-gradient(closest-side,oklch(54%_0.2_268/0.45),transparent)]" aria-hidden="true" />
        <a href="#/" className="relative flex items-center gap-3" aria-label="FlowForge, beranda">
          <LogoMark size={40} />
          <span className="text-[19px] font-extrabold text-white">FlowForge</span>
        </a>
        <div className="relative my-auto space-y-6">
          <span className="inline-block rounded-full border border-white/15 bg-white/5 px-3 py-1.5 font-mono text-[11px] tracking-[0.12em] text-on-graphite-2">ADD-ON UNTUK ALURKERJA</span>
          <h1 className="text-[40px] leading-[1.12] font-extrabold tracking-[-0.03em] text-white">SOP yang selama ini hanya dibaca, kini menjadi proses yang berjalan.</h1>
          <ul className="space-y-3.5">
            {POINTS.map((p) => (
              <li key={p.text} className="flex items-center gap-3 text-[14.5px] text-[oklch(90%_0.03_268)]">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-white/10">
                  <p.icon size={16} className="text-[oklch(80%_0.09_268)]" aria-hidden="true" />
                </span>
                {p.text}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative rounded-[18px] border border-white/10 bg-white/5 p-[18px]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[14px] font-bold text-white">Penerbitan Surat Keterangan</span>
            <span className="rounded-full bg-[oklch(57%_0.13_160/0.25)] px-2.5 py-1 text-[11px] font-bold text-[oklch(85%_0.12_160)]">Ter-deploy TEST</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {['Kontrak', 'Logika', 'Kendali', 'Kepatuhan', 'Efisiensi', 'Skenario uji'].map((g) => (
              <span key={g} className="flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1.5 text-[11.5px] text-[oklch(90%_0.03_268)]">
                <Check size={12} className="text-[oklch(85%_0.12_160)]" aria-hidden="true" /> {g}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="flex flex-col items-center justify-center bg-canvas px-4 py-12">
        <div className="w-full max-w-[440px] space-y-6 rounded-[24px] border border-rule bg-surface p-8 shadow-float sm:p-10">
          <a href="#/" className="flex items-center gap-2.5 lg:hidden" aria-label="FlowForge, beranda">
            <LogoMark size={32} />
            <span className="text-[17px] font-extrabold text-ink">FlowForge</span>
          </a>
          <div className="space-y-2">
            <h2 className="text-[26px] font-extrabold tracking-[-0.03em]">Masuk ke FlowForge</h2>
            <p className="text-[14px] leading-relaxed text-muted">Gunakan akun AlurKerja Anda. FlowForge tidak pernah melihat password Anda.</p>
          </div>
          {ak.error && (
            <p role="alert" className="flex gap-2 rounded-[12px] bg-bad-soft px-3.5 py-3 text-[13px] leading-snug text-bad-ink">
              <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {ak.error}
            </p>
          )}
          <div className="space-y-2">
            <span className="text-[12.5px] font-bold text-ink-2">Workspace AlurKerja</span>
            <div className="flex items-center gap-2.5 rounded-[12px] border border-rule bg-paper-2 px-3.5 py-3">
              <Building2 size={16} className="text-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink">{ak.status?.tenant ?? '—'}</span>
              <span className="font-mono text-[11.5px] text-muted">{host}</span>
            </div>
          </div>
          {canLogin ? (
            <a href={akLoginHref()} className="btn btn-accent w-full justify-center py-4 text-[15.5px] font-bold">
              <span className="flex h-6 w-6 items-center justify-center rounded-[7px] bg-surface text-[10px] font-extrabold text-accent-strong">AK</span>
              Masuk dengan AlurKerja
            </a>
          ) : (
            <p className="rounded-[12px] bg-warn-soft px-3.5 py-3 text-[13px] leading-snug text-warn-ink">
              Login AlurKerja hanya tersedia dari aplikasi yang berjalan di localhost. Di sini Anda tetap bisa mencoba SOP contoh.
            </p>
          )}
          <div className="flex items-center gap-3 text-[12px] text-muted">
            <span className="h-px flex-1 bg-rule" /> atau <span className="h-px flex-1 bg-rule" />
          </div>
          <a href="#/workspace" className="btn btn-line w-full justify-center py-3.5 text-[14px] font-bold">
            <Play size={15} aria-hidden="true" /> Coba dengan SOP contoh
          </a>
          <ul className="space-y-2.5 border-t border-rule pt-4 text-[12px] leading-relaxed text-muted">
            <li className="flex gap-2.5">
              <ShieldCheck size={15} className="mt-0.5 shrink-0 text-ok" aria-hidden="true" /> OIDC + PKCE ke Keycloak AlurKerja. Token disimpan di server, bukan di browser.
            </li>
            <li className="flex gap-2.5">
              <Users size={15} className="mt-0.5 shrink-0 text-ok" aria-hidden="true" /> Hak akses mengikuti peran Anda di AlurKerja.
            </li>
          </ul>
        </div>
      </section>
    </div>
  )
}

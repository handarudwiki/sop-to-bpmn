import { AlertTriangle, ArrowRight, Building2, LogIn, RefreshCw } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { PASSWORD_MIN } from '@shared/auth'
import type { Sector } from '@shared/compliance'
import JellyRadio from '../components/rb/JellyRadio'
import { login, register } from '../lib/api'
import { useAuth } from '../lib/auth'

type Mode = 'masuk' | 'daftar'

const SECTORS: { value: Sector; label: string }[] = [
  { value: 'perbankan', label: 'Perbankan / jasa keuangan' },
  { value: 'pemerintah', label: 'Instansi pemerintah / BUMN layanan publik' },
  { value: 'umum', label: 'Lainnya' },
]

function Field({ id, label, ...p }: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label htmlFor={id} className="block">
      <span className="text-[13px] font-medium text-ink">{label}</span>
      <input
        id={id}
        {...p}
        className="mt-1.5 block w-full rounded-[10px] border border-rule-2 bg-surface px-3 py-2.5 text-[14px] text-ink outline-none placeholder:text-faint focus:border-accent-line"
      />
    </label>
  )
}

export default function Login() {
  const { setMe } = useAuth()
  const [mode, setMode] = useState<Mode>('masuk')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [f, setF] = useState({ email: '', password: '', name: '', companyName: '', sector: 'perbankan' as Sector })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      setMe(mode === 'masuk' ? await login(f.email, f.password) : await register(f))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="relative">
      <div className="glow-top pointer-events-none absolute inset-x-0 top-0 h-[420px]" aria-hidden="true" />
      <div className="relative mx-auto grid max-w-[1040px] grid-cols-1 gap-10 px-4 pt-14 pb-20 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:items-start">
        <div className="lg:pt-6">
          <h1 className="serif text-[48px] leading-[1.02]">{mode === 'masuk' ? 'Masuk ke workspace perusahaan' : 'Daftarkan perusahaan Anda'}</h1>
          <p className="mt-4 max-w-[34rem] text-[15.5px] leading-relaxed text-ink-2">
            Setiap perusahaan punya workspace sendiri. Regulasi internal dan struktur organisasi yang diunggah hanya bisa dilihat anggota perusahaan itu.
          </p>
          <ul className="mt-6 space-y-2.5 text-[14px] text-ink-2">
            <li className="flex gap-2.5">
              <Building2 size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" /> Akun pertama menjadi admin perusahaan, lalu menambahkan anggota tim.
            </li>
            <li className="flex gap-2.5">
              <Building2 size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" /> Struktur organisasi dipakai untuk menamai lane dan menyusun matriks RACI.
            </li>
          </ul>
        </div>

        <form onSubmit={submit} className="card space-y-4 p-6" aria-label={mode === 'masuk' ? 'Masuk' : 'Daftar perusahaan'}>
          <JellyRadio
            items={[
              { value: 'masuk', label: 'Masuk' },
              { value: 'daftar', label: 'Daftar perusahaan' },
            ]}
            value={mode}
            onChange={(v) => {
              setMode(v as Mode)
              setError(null)
            }}
            size="md"
            chipColor="var(--color-paper-2)"
            activeColor="var(--color-ink)"
            textColor="var(--color-ink-2)"
            activeTextColor="var(--color-accent-ink)"
            jelly={0.25}
            bounce={0.1}
            swell={0.05}
            barge={3}
            radius={999}
            ariaLabel="Masuk atau daftar"
          />
          {mode === 'daftar' && (
            <>
              <Field id="company" label="Nama perusahaan / instansi" value={f.companyName} onChange={set('companyName')} required minLength={2} maxLength={160} placeholder="PT Bank Contoh Tbk" />
              <label htmlFor="sector" className="block">
                <span className="text-[13px] font-medium text-ink">Sektor</span>
                <select
                  id="sector"
                  value={f.sector}
                  onChange={set('sector')}
                  className="mt-1.5 block w-full rounded-[10px] border border-rule-2 bg-surface px-3 py-2.5 text-[14px] text-ink outline-none focus:border-accent-line"
                >
                  {SECTORS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <Field id="name" label="Nama Anda" value={f.name} onChange={set('name')} required maxLength={120} autoComplete="name" />
            </>
          )}
          <Field id="email" label="Email" type="email" value={f.email} onChange={set('email')} required autoComplete="email" />
          <Field
            id="password"
            label="Password"
            type="password"
            value={f.password}
            onChange={set('password')}
            required
            minLength={mode === 'daftar' ? PASSWORD_MIN : undefined}
            autoComplete={mode === 'masuk' ? 'current-password' : 'new-password'}
            placeholder={mode === 'daftar' ? `Minimal ${PASSWORD_MIN} karakter` : undefined}
          />
          {error && (
            <p role="alert" className="flex items-start gap-2 text-[13px] leading-snug text-warn-ink">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {error}
            </p>
          )}
          <button type="submit" disabled={busy} className="btn btn-primary w-full justify-center py-3">
            {busy ? <RefreshCw size={15} className="animate-spin" aria-hidden="true" /> : mode === 'masuk' ? <LogIn size={15} aria-hidden="true" /> : <ArrowRight size={15} aria-hidden="true" />}
            {mode === 'masuk' ? 'Masuk' : 'Buat workspace perusahaan'}
          </button>
          <p className="text-[12px] leading-snug text-muted">
            {mode === 'masuk' ? 'Belum punya akun? Minta admin perusahaan menambahkan Anda, atau daftarkan perusahaan baru.' : 'Anda menjadi admin perusahaan ini.'}
          </p>
        </form>
      </div>
    </main>
  )
}

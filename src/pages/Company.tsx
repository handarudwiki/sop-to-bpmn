import { AlertTriangle, CheckCircle2, RefreshCw, Save } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import type { Sector } from '@shared/compliance'
import Members from '../components/company/Members'
import OrgEditor from '../components/company/OrgEditor'
import { updateCompany } from '../lib/api'
import { isAdmin, useAuth } from '../lib/auth'

function Profile() {
  const { me, setCompany } = useAuth()
  const admin = isAdmin(me)
  const [name, setName] = useState(me!.company.name)
  const [sector, setSector] = useState<Sector>(me!.company.sector)
  const [state, setState] = useState<'idle' | 'busy' | 'ok'>('idle')
  const [error, setError] = useState<string | null>(null)
  const dirty = name !== me!.company.name || sector !== me!.company.sector

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setState('busy')
    setError(null)
    try {
      setCompany(await updateCompany({ name, sector }))
      setState('ok')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setState('idle')
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3" aria-label="Profil perusahaan">
      <h2 className="text-[18px] font-semibold">Profil perusahaan</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_240px_auto] sm:items-end">
        <label className="block">
          <span className="text-[13px] font-medium text-ink">Nama</span>
          <input
            value={name}
            onChange={(e) => (setName(e.target.value), setState('idle'))}
            disabled={!admin}
            required
            minLength={2}
            maxLength={160}
            className="mt-1.5 block w-full rounded-[10px] border border-rule-2 bg-surface px-3 py-2 text-[14px] text-ink outline-none focus:border-accent-line disabled:bg-paper"
          />
        </label>
        <label className="block">
          <span className="text-[13px] font-medium text-ink">Sektor</span>
          <select
            value={sector}
            onChange={(e) => (setSector(e.target.value as Sector), setState('idle'))}
            disabled={!admin}
            className="mt-1.5 block w-full rounded-[10px] border border-rule-2 bg-surface px-3 py-2 text-[14px] text-ink outline-none focus:border-accent-line disabled:bg-paper"
          >
            <option value="perbankan">Perbankan / jasa keuangan</option>
            <option value="pemerintah">Pemerintah / layanan publik</option>
            <option value="umum">Lainnya</option>
          </select>
        </label>
        {admin && (
          <button type="submit" disabled={!dirty || state === 'busy'} className="btn btn-primary">
            {state === 'busy' ? <RefreshCw size={15} className="animate-spin" aria-hidden="true" /> : <Save size={15} aria-hidden="true" />} Simpan
          </button>
        )}
      </div>
      <p className="text-[12.5px] text-muted">Sektor menentukan regulasi eksternal yang dipilih otomatis di tab Kepatuhan.</p>
      {state === 'ok' && !dirty && (
        <p className="flex items-center gap-2 text-[13px] text-ok">
          <CheckCircle2 size={15} aria-hidden="true" /> Tersimpan.
        </p>
      )}
      {error && (
        <p role="alert" className="flex items-start gap-2 text-[13px] text-warn-ink">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {error}
        </p>
      )}
    </form>
  )
}

export default function Company() {
  const { me, org } = useAuth()
  return (
    <main className="relative">
      <div className="glow-top pointer-events-none absolute inset-x-0 top-0 h-[320px]" aria-hidden="true" />
      <div className="relative mx-auto max-w-[1200px] space-y-6 px-4 pt-8 pb-16 sm:px-6">
        <div>
          <p className="mono-label text-muted">Perusahaan</p>
          <h1 className="serif mt-1 text-[40px] leading-[1.02]">{me!.company.name}</h1>
        </div>
        <div className="card p-5">
          <Profile />
        </div>
        <div className="card p-5">{org ? <OrgEditor /> : <p className="text-[13.5px] text-muted">Memuat struktur organisasi…</p>}</div>
        <div className="card p-5">
          <Members />
        </div>
      </div>
    </main>
  )
}

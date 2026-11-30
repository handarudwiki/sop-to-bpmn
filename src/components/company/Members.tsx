import { AlertTriangle, RefreshCw, Trash2, UserPlus } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { PASSWORD_MIN, type Member, type Role } from '@shared/auth'
import { addMember, listMembers, removeMember } from '../../lib/api'
import { isAdmin, useAuth } from '../../lib/auth'

const inputCls = 'w-full rounded-[8px] border border-rule-2 bg-surface px-2.5 py-2 text-[13px] text-ink outline-none placeholder:text-faint focus:border-accent-line'

export default function Members() {
  const { me } = useAuth()
  const admin = isAdmin(me)
  const [members, setMembers] = useState<Member[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'member' as Role })

  useEffect(() => {
    listMembers()
      .then(setMembers)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const m = await addMember(f)
      setMembers((cur) => [...(cur ?? []), m])
      setF({ name: '', email: '', password: '', role: 'member' })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (m: Member) => {
    if (!confirm(`Hapus akun ${m.name} (${m.email}) dari perusahaan ini?`)) return
    try {
      await removeMember(m.id)
      setMembers((cur) => cur?.filter((x) => x.id !== m.id) ?? null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <section aria-label="Anggota" className="space-y-4">
      <div>
        <h2 className="text-[18px] font-semibold">Anggota</h2>
        <p className="mt-1 text-[13.5px] text-muted">Semua anggota memakai regulasi internal dan struktur organisasi yang sama. Admin bisa mengubah struktur dan mengelola anggota.</p>
      </div>
      <div className="overflow-x-auto rounded-[var(--radius-card)] border border-rule scroll-thin">
        <table className="w-full min-w-[560px] border-collapse text-[13px]">
          <thead>
            <tr className="bg-paper-2 text-left font-mono text-[10.5px] text-muted uppercase">
              <th className="px-3 py-2 font-medium">Nama</th>
              <th className="px-3 py-2 font-medium">Email</th>
              <th className="px-3 py-2 font-medium">Peran</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {!members && !error && (
              <tr>
                <td colSpan={4} className="px-3 py-4 text-muted">
                  Memuat…
                </td>
              </tr>
            )}
            {members?.map((m) => (
              <tr key={m.id} className="border-t border-rule">
                <td className="px-3 py-2 text-ink">
                  {m.name}
                  {m.id === me?.user.id && <span className="ml-1.5 text-muted">(Anda)</span>}
                </td>
                <td className="px-3 py-2 text-ink-2">{m.email}</td>
                <td className="px-3 py-2">
                  <span className={`rounded-[4px] px-1.5 py-0.5 text-[11px] font-medium ${m.role === 'admin' ? 'bg-accent-soft text-accent-strong' : 'bg-paper-2 text-ink-2'}`}>{m.role}</span>
                </td>
                <td className="px-3 py-2 text-right">
                  {admin && m.id !== me?.user.id && (
                    <button onClick={() => void remove(m)} className="rounded p-1 text-faint hover:bg-paper-2 hover:text-bad-ink" aria-label={`Hapus ${m.name}`}>
                      <Trash2 size={14} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {admin && (
        <form onSubmit={submit} className="grid grid-cols-1 gap-2 rounded-[var(--radius-card)] border border-rule bg-paper p-3 sm:grid-cols-[1fr_1fr_1fr_auto_auto]" aria-label="Tambah anggota">
          <input aria-label="Nama" className={inputCls} placeholder="Nama" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={120} />
          <input aria-label="Email" className={inputCls} placeholder="Email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
          <input
            aria-label="Password awal"
            className={inputCls}
            placeholder={`Password awal (min. ${PASSWORD_MIN})`}
            type="password"
            autoComplete="new-password"
            minLength={PASSWORD_MIN}
            value={f.password}
            onChange={(e) => setF({ ...f, password: e.target.value })}
            required
          />
          <select aria-label="Peran" className={inputCls} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
            <option value="member">member</option>
            <option value="admin">admin</option>
          </select>
          <button type="submit" disabled={busy} className="btn btn-primary justify-center">
            {busy ? <RefreshCw size={15} className="animate-spin" aria-hidden="true" /> : <UserPlus size={15} aria-hidden="true" />} Tambah
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="flex items-start gap-2 text-[13px] text-warn-ink">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {error}
        </p>
      )}
    </section>
  )
}

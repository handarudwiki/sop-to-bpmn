import { ArrowRight, FileX, GitBranch, Users } from 'lucide-react'
import { useMemo } from 'react'
import { clusterReasons, describe } from '@shared/insight'
import { useAk } from '../lib/ak'
import { analysisOf, useAkLogs, useInsightLog } from '../lib/insights'

export default function DecisionTips() {
  const log = useInsightLog()
  const real = useAkLogs(useAk().connected)
  const a = analysisOf(log)
  const tips = useMemo(() => {
    const out: { kind: string; body: string; action: string; href: string; icon: typeof GitBranch }[] = []
    const rule = a.rules[0]
    if (rule)
      out.push({
        kind: 'Aturan tersirat',
        body: `${rule.conditions.map(describe).join(' dan ')} → ${rule.outcome} (${rule.support} kasus, ${Math.round(rule.confidence * 100)}%).${rule.inSop ? '' : ' SOP belum menyebutnya.'}`,
        action: 'Jadikan tabel DMN',
        href: '#/intelijen?fokus=aturan',
        icon: GitBranch,
      })
    if (a.anomaly)
      out.push({
        kind: 'Anomali beban',
        body: `${a.anomaly.resource} menanggung ${a.anomaly.late} dari ${a.anomaly.totalLate} keterlambatan.${a.anomaly.cause ? ` Pola: ${a.anomaly.cause.label}.` : ''}`,
        action: 'Lihat akar masalah',
        href: '#/intelijen?fokus=anomali',
        icon: Users,
      })
    const cand = a.formal.find((f) => f.candidate)
    if (cand)
      out.push({ kind: 'Langkah formalitas', body: `${cand.activity}: ${Math.round(cand.share * 100)}% “${cand.outcome}”, median kerja ${cand.workSec} detik (${cand.n} keputusan).`, action: 'Lihat kandidat otomasi', href: '#/intelijen?fokus=formalitas', icon: Users })
    const q = a.needs.queue.ok ? [...a.queue].filter((x) => x.queueMin !== null).sort((x, y) => (y.queueMin ?? 0) - (x.queueMin ?? 0))[0] : undefined
    if (q && q.queueMin !== null && q.workMin !== null)
      out.push({ kind: 'Antre terlama', body: `${q.activity}: ${Math.round((q.queueMin / Math.max(1e-9, q.queueMin + q.workMin)) * 100)}% waktunya habis menunggu diambil.`, action: 'Lihat antre per langkah', href: '#/intelijen?fokus=antre', icon: GitBranch })
    const top = a.reasonActivity ? clusterReasons(log, a.reasonActivity).groups[0] : undefined
    if (top)
      out.push({ kind: 'Alasan revisi teratas', body: `${top.label} (${Math.round(top.share * 100)}% catatan di "${a.reasonActivity}").`, action: 'Lihat semua alasan', href: '#/intelijen?fokus=alasan', icon: FileX })
    return out
  }, [a, log])

  return (
    <section className="panel flex flex-col gap-3.5 p-[22px]" aria-label="Saran keputusan dari log">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-extrabold">Saran keputusan dari log</h2>
          <p className="mt-0.5 text-[12px] text-muted">
            Dihitung dari {a.cases} kasus · {log.source === 'contoh' ? (real.status === 'loading' ? 'log simulasi, riwayat AlurKerja sedang diambil' : 'log simulasi') : log.name}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-[11.5px] font-bold text-accent-strong">{tips.length} temuan</span>
      </div>
      {tips.length === 0 && <p className="text-[13px] text-muted">Belum ada pola yang cukup kuat di log ini.</p>}
      {tips.map((t) => (
        <a key={t.kind} href={t.href} className="group flex gap-3 rounded-[14px] bg-paper-2 p-3.5 transition-colors hover:bg-accent-soft">
          <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] border border-rule bg-surface">
            <t.icon size={16} className="text-accent" aria-hidden="true" />
          </span>
          <span className="min-w-0 space-y-1.5">
            <span className="block font-mono text-[10px] tracking-[0.1em] text-muted">{t.kind.toUpperCase()}</span>
            <span className="block text-[12.5px] leading-snug text-ink">{t.body}</span>
            <span className="flex items-center gap-1 text-[12px] font-bold text-accent-strong">
              {t.action} <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </span>
          </span>
        </a>
      ))}
    </section>
  )
}

import {
  Bookmark,
  BookOpen,
  Bot,
  CalendarClock,
  GitBranch,
  Info,
  Microscope,
  Lock,
  ExternalLink,
  RotateCcw,
  RefreshCw,
  Send,
  Scale,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from "lucide-react"
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import AppShell, { PageHeader } from "../components/AppShell"
import { domainById, type CardId } from "@shared/domain"
import { servicePromise } from "../lib/promise"
import {
  backtest,
  clusterReasons,
  describe,
  matches,
  parseCsvLog,
  recommend,
  type AttrValue,
  type Condition,
  type EventLog,
} from "@shared/insight"
import { akLoginHref, useAk } from "../lib/ak"
import type { SopListItem } from "@shared/sop"
import { humanTitle, proposeToSop, useSops } from "../lib/sops"
import {
  analysisOf,
  downloadFile,
  loadAkLogs,
  setLog,
  toCsv,
  useAkLogs,
  useInsightLog,
  type Analysis,
} from "../lib/insights"
import { sampleLog } from "../data/sampleLog"

const pct = (x: number) => `${Math.round(x * 100)}%`
const days = (x: number) =>
  x >= 1
    ? `${x.toFixed(1).replace(".", ",")} hari`
    : x * 24 >= 1
      ? `${(x * 24).toFixed(1).replace(".", ",")} jam`
      : `${Math.round(x * 1440)} menit`
const dateId = (t: number) =>
  new Date(t).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
const ORANGE = "text-[oklch(52%_0.15_45)]"

function Card({
  id,
  kicker,
  title,
  sub,
  children,
  tone,
}: {
  id?: string
  kicker?: string
  title: string
  sub?: string
  children?: ReactNode
  tone?: "warn"
}) {
  return (
    <section
      id={id}
      className='panel flex min-w-0 scroll-mt-6 flex-col gap-4 p-[22px]'
      aria-label={title}
    >
      <div className='space-y-1.5'>
        {kicker && (
          <p
            className={`font-mono text-[11px] tracking-[0.12em] ${tone === "warn" ? ORANGE : "text-accent"}`}
          >
            {kicker}
          </p>
        )}
        <h2 className='text-[18px] leading-snug font-extrabold tracking-[-0.01em]'>
          {title}
        </h2>
        {sub && (
          <p className='text-[12.5px] leading-relaxed text-muted'>{sub}</p>
        )}
      </div>
      {children}
    </section>
  )
}

function Note({
  tone,
  icon: Icon,
  children,
}: {
  tone: "ok" | "warn" | "info"
  icon: typeof Info
  children: ReactNode
}) {
  const cls =
    tone === "ok"
      ? "bg-ok-soft text-[oklch(40%_0.1_160)]"
      : tone === "warn"
        ? "bg-warn-soft text-warn-ink"
        : "bg-paper-2 text-ink-2"
  return (
    <div
      className={`flex gap-2.5 rounded-[12px] px-3.5 py-3 text-[12.5px] leading-relaxed ${cls}`}
    >
      <Icon size={16} className='mt-0.5 shrink-0' aria-hidden='true' />
      <div className='min-w-0'>{children}</div>
    </div>
  )
}

type ApplyTarget = { sopId: string | null; sops: SopListItem[]; source: string; connected: boolean; real: boolean }
const ApplyCtx = createContext<ApplyTarget>({ sopId: null, sops: [], source: "", connected: false, real: false })

// Usulan masuk Antrean keputusan SOP tujuan; reviewer memutuskannya di Review.
function ApplyButton({ kind, title, evidence, change }: { kind: string; title: string; evidence: string; change: string }) {
  const ctx = useContext(ApplyCtx)
  const [pick, setPick] = useState("")
  const [state, setState] = useState<"idle" | "saving" | "error">("idle")
  const target = ctx.sopId ?? pick
  if (!ctx.real)
    return <p className='flex-1 text-[12px] text-muted'>Data contoh: temuan ini ilustrasi, bukan dasar revisi SOP.</p>
  if (!ctx.connected)
    return (
      <a href={akLoginHref()} className='btn btn-line flex-1 justify-center px-3 py-2.5 text-[12.5px] font-bold'>
        Masuk dengan AlurKerja untuk menerapkan
      </a>
    )
  const apply = async () => {
    setState("saving")
    try {
      await proposeToSop(target, { kind, title, evidence, change, source: ctx.source })
      window.location.assign(`#/workspace/${target}`)
    } catch {
      setState("error")
    }
  }
  return (
    <div className='flex min-w-0 flex-1 flex-wrap items-center gap-2'>
      {!ctx.sopId && (
        <select
          aria-label='SOP tujuan'
          value={pick}
          onChange={(e) => setPick(e.target.value)}
          className='min-w-0 flex-1 rounded-[12px] border border-rule-2 bg-surface px-3 py-2.5 text-[12.5px] font-bold text-ink'
        >
          <option value=''>Pilih SOP tujuan…</option>
          {ctx.sops.map((x) => (
            <option key={x.id} value={x.id}>
              {x.title}
            </option>
          ))}
        </select>
      )}
      <button onClick={() => void apply()} disabled={!target || state === "saving"} className='btn btn-accent flex-1 justify-center px-3 py-2.5 text-[12.5px] font-bold'>
        <Send size={14} aria-hidden='true' /> {state === "saving" ? "Mengirim ke antrean…" : "Terapkan ke SOP"}
      </button>
      {state === "error" && <span className='text-[12px] text-warn-ink'>Gagal menyimpan usulan, coba lagi.</span>}
    </div>
  )
}

function CaseList({ ids }: { ids: string[] }) {
  return (
    <div className='flex flex-wrap gap-1.5'>
      {ids.slice(0, 40).map((c) => (
        <span
          key={c}
          className='rounded-[6px] bg-surface px-2 py-1 font-mono text-[11px] text-ink-2 ring-1 ring-rule'
        >
          {c}
        </span>
      ))}
      {ids.length > 40 && (
        <span className='px-1 py-1 text-[11px] text-muted'>
          +{ids.length - 40} lainnya
        </span>
      )}
    </div>
  )
}

const SOURCE_BADGE: Record<string, [string, string]> = {
  alurkerja: ["DATA NYATA", "bg-ok-soft text-ok"],
  contoh: ["DATA CONTOH", "bg-warn-soft text-warn-ink"],
  csv: ["UNGGAHAN CSV", "bg-accent-soft text-accent-strong"],
};

function SourceBar({
  log,
  onError,
}: {
  log: EventLog;
  onError: (e: string[] | null) => void;
}) {
  const ak = useAk();
  const real = useAkLogs(ak.connected);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const rel = (ms: number) => {
    const m = Math.round(ms / 60_000);
    return m <= 0 ? "kurang dari 1 menit" : `${m} menit`;
  };
  const from = Math.min(...log.cases.map((c) => c.start));
  const to = Math.max(...log.cases.map((c) => c.end));
  const sample = useMemo(() => sampleLog(), []);
  useEffect(() => {
    if (log.source === "simulasi") setLog(real.logs[0] ?? sample);
  }, [log, real.logs, sample]);
  const choices = [
    ...real.logs,
    ...(log.source === "csv" ? [log] : []),
    log.source === "contoh" ? log : sample,
  ];
  const upload = async (f?: File) => {
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) return onError(["Berkas lebih dari 20 MB."]);
    const r = parseCsvLog(await f.text(), f.name);
    if (!r.ok) return onError(r.errors);
    if (r.log.cases.length < 2)
      return onError([
        "Log hanya berisi satu kasus. Butuh beberapa kasus untuk dianalisis.",
      ]);
    onError(null);
    setLog(r.log);
  };
  const [badge, tone] = SOURCE_BADGE[log.source ?? "csv"] ?? SOURCE_BADGE.csv;
  const finished = log.cases.length;
  const real0 = real.logs.length;
  const pickSource = (v: string) => {
    if (v === "upload") return document.getElementById("log-upload")?.click();
    setLog(choices[Number(v)]);
  };
  return (
    <div className="panel mb-5 space-y-2 p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <label className="shrink-0 text-[13px] font-bold text-muted" htmlFor="log-source">
              Proses
            </label>
            <select
              id="log-source"
              value={String(choices.indexOf(log))}
              onChange={(e) => pickSource(e.target.value)}
              className="min-w-0 truncate rounded-[9px] border border-rule-2 bg-surface px-2.5 py-1.5 text-[14px] font-bold text-ink"
            >
              {real0 > 0 && (
                <optgroup label="Data nyata dari AlurKerja">
                  {real.logs.map((l, i) => (
                    <option key={`r-${l.name}`} value={i}>
                      {l.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Lainnya">
                {choices.slice(real0).map((l) => (
                  <option key={`o-${l.source}-${l.name}`} value={choices.indexOf(l)}>
                    {l.source === "csv" ? `Unggahan · ${l.name}` : `Data contoh · ${l.name}`}
                  </option>
                ))}
                <option value="upload">Unggah log dari sistem lain (CSV)…</option>
              </optgroup>
            </select>
            <span className={`shrink-0 rounded-full px-2 py-1 font-mono text-[10.5px] font-semibold ${tone}`}>{badge}</span>
            <input
              id="log-upload"
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                void upload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          <p className="mt-1 text-[12px] text-muted">
            {finished} kasus · {dateId(from)} – {dateId(to)}
            {log.source === "alurkerja" && real.at && ` · diperbarui ${rel(now - real.at)} lalu`}
            {log.source === "contoh" && " · pola sengaja ditanam untuk demo"}
            {" · "}
            <button onClick={() => downloadFile("contoh-event-log-izin-reklame.csv", toCsv(sample), "text/csv")} className="font-semibold text-accent-strong hover:underline">
              format CSV
            </button>
          </p>
        </div>
        {ak.connected && (
          <button
            onClick={() => loadAkLogs(true)}
            disabled={real.status === "loading"}
            title="Ambil ulang riwayat proses dari AlurKerja"
            className="btn btn-line self-start px-3 py-2.5 text-[12.5px] lg:self-center"
          >
            <RefreshCw size={14} className={real.status === "loading" ? "animate-spin" : ""} aria-hidden="true" /> Perbarui data
          </button>
        )}
      </div>
      {!ak.connected ? (
        <p className="text-[12.5px] text-muted">
          Ini data contoh.{" "}
          <a href={akLoginHref()} className="font-bold text-accent-strong">
            Masuk dengan AlurKerja
          </a>{" "}
          untuk memakai riwayat proses nyata.
        </p>
      ) : real.status === "loading" ? (
        <p role="status" className="text-[12.5px] text-muted">
          Mengambil riwayat proses dari AlurKerja…
        </p>
      ) : real.status === "error" ? (
        <p role="alert" className="text-[12.5px] text-warn-ink">
          Riwayat proses AlurKerja tidak bisa dibaca: {real.error}
        </p>
      ) : null}
    </div>
  );
}

function Kpis({ a, log }: { a: Analysis; log: EventLog }) {
  const unwritten = a.rules.filter((r) => !r.inSop).length
  const auto = a.rules.filter(
    (r) => r.support >= 30 && r.confidence >= 0.95,
  ).length
  const items: [string, string, string, typeof GitBranch][] = [
    [
      "Aturan tersirat",
      String(a.rules.length),
      log.sopText
        ? `${unwritten} belum tertulis di SOP`
        : "belum dicocokkan dengan SOP",
      GitBranch,
    ],
    [
      "Konsistensi pemutus",
      a.consistency ? pct(a.consistency.agreement) : "—",
      "keputusan sama dengan kasus serupa",
      Scale,
    ],
    ["Kandidat otomasi", String(auto), "aturan ≥95% pada ≥30 kasus", Bot],
    [
      "Jam tunggu revisi",
      `${a.reworkHoursPerMonth.toLocaleString("id-ID")} jam`,
      "per bulan akibat kasus dikembalikan",
      RotateCcw,
    ],
  ]
  return (
    <div className='mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4'>
      {items.map(([l, v, n, Icon], i) => (
        <div
          key={l}
          className={`flex flex-col gap-2 rounded-[20px] p-[18px] ${i === 0 ? "bg-gradient-to-br from-accent to-accent-strong text-white" : "panel"}`}
        >
          <span className='flex items-center gap-2.5'>
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-[10px] ${i === 0 ? "bg-white/15" : "bg-accent-soft"}`}
            >
              <Icon
                size={16}
                className={i === 0 ? "text-white" : "text-accent"}
                aria-hidden='true'
              />
            </span>
            <span
              className={`text-[12.5px] font-semibold ${i === 0 ? "text-white/85" : "text-muted"}`}
            >
              {l}
            </span>
          </span>
          <span
            className={`text-[28px] leading-tight font-extrabold tracking-[-0.03em] ${i === 0 ? "text-white" : "text-ink"}`}
          >
            {v}
          </span>
          <span
            className={`text-[11.5px] ${i === 0 ? "text-white/75" : "text-muted"}`}
          >
            {n}
          </span>
        </div>
      ))}
    </div>
  )
}

function AnomalyCard({ a, log }: { a: Analysis; log: EventLog }) {
  const [open, setOpen] = useState(false)
  const x = a.anomaly
  if (!log.sla || !Object.keys(log.sla).length)
    return (
      <Card
        id='anomali'
        kicker='TEMUAN 1 · SIAPA YANG MENANGGUNG'
        title='Beban dan keterlambatan per orang'
        tone='warn'
      >
        <Note tone='info' icon={Info}>
          {log.source === "alurkerja" ? (
            "Proses ini belum punya SLA per langkah. Atur SLA pada user task di modeler AlurKerja agar keterlambatan bisa dihitung."
          ) : (
            <>
              Log ini belum punya batas waktu per aktivitas. Tambahkan kolom{" "}
              <code className='font-mono'>sla_jam</code> agar keterlambatan
              bisa dihitung.
            </>
          )}
        </Note>
      </Card>
    )
  if (!x)
    return (
      <Card
        id='anomali'
        kicker='TEMUAN 1 · SIAPA YANG MENANGGUNG'
        title='Tidak ada anomali beban'
        sub='Keterlambatan tersebar merata, tidak bertumpu pada satu orang.'
        tone='warn'
      />
    )
  const others = x.points.filter((p) => p.resource !== x.resource).slice(0, 3)
  const maxDue = Math.max(...x.points.map((p) => p.due)) * 1.12
  const maxRate = Math.max(0.5, ...x.points.map((p) => p.rate))
  const W = 760
  const Hh = 300
  const px = (v: number) => 46 + (v / maxDue) * (W - 80)
  const py = (v: number) => 44 + (1 - v / maxRate) * (Hh - 72)
  const rad = (h: number) => Math.min(34, 6 + Math.sqrt(h) * 1.6)
  const proposal = `Usulan perubahan BPMN (${log.name}): ${x.cause ? `tugas yang ${x.cause.label} hampir selalu jatuh ke ${x.resource} (${pct(x.cause.exclusive)}). ` : ""}Tambahkan anggota cadangan pada grup penerima tugas tersebut atau atur rotasi penugasan, lalu pantau tingkat keterlambatan ${x.resource} (sekarang ${pct(x.rate)}).`
  return (
    <Card
      id='anomali'
      kicker='TEMUAN 1 · SIAPA YANG MENANGGUNG'
      title={`${x.resource} menanggung ${x.late} dari ${x.totalLate} keterlambatan`}
      tone='warn'
    >
      <div className='grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]'>
        <svg
          viewBox={`0 0 ${W} ${Hh + 30}`}
          className='h-auto w-full max-w-[820px]'
          role='img'
          aria-label={x.points
            .map(
              (p) => `${p.resource}: ${p.due} tugas, ${pct(p.rate)} terlambat`,
            )
            .join("; ")}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <g key={f}>
              <line
                x1='46'
                x2={W - 20}
                y1={py(f * maxRate)}
                y2={py(f * maxRate)}
                stroke='var(--color-rule)'
              />
              <text
                x='38'
                y={py(f * maxRate) + 4}
                textAnchor='end'
                fontSize='10.5'
                fill='var(--color-faint)'
                fontFamily='var(--font-mono)'
              >
                {Math.round(f * maxRate * 100)}%
              </text>
            </g>
          ))}
          <text
            x={(W + 46) / 2}
            y={Hh + 24}
            textAnchor='middle'
            fontSize='11.5'
            fill='var(--color-muted)'
          >
            Tugas dengan batas waktu
          </text>
          <text x='58' y='24' fontSize='11' fill='var(--color-faint)'>
            ukuran titik = total jam terlambat
          </text>
          {x.points.map((p) => {
            const hi = p.resource === x.resource
            const r = hi ? rad(p.lateHours) : 6
            const named = hi || p.rate > 0 || others.includes(p)
            return (
              <g key={p.resource}>
                <circle
                  cx={px(p.due)}
                  cy={py(p.rate)}
                  r={r}
                  fill={hi ? "oklch(70% 0.14 45 / 0.8)" : "var(--color-accent)"}
                >
                  <title>{`${p.resource}: ${p.due} tugas, ${pct(p.rate)} terlambat`}</title>
                </circle>
                {named && (
                  <text
                    x={px(p.due) + r + 6}
                    y={py(p.rate) + 4}
                    fontSize={hi ? 12.5 : 11.5}
                    fontWeight={hi ? 800 : 600}
                    fill={hi ? "oklch(52% 0.15 45)" : "var(--color-ink-2)"}
                  >
                    {p.resource}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
        <div className='space-y-5'>
          <div>
            <p
              className={`text-[34px] leading-none font-extrabold tracking-[-0.03em] ${ORANGE}`}
            >
              {pct(x.rate)}
            </p>
            <p className='mt-1.5 text-[13.5px] leading-relaxed text-ink-2'>
              tugas {x.resource} terlambat ({x.late} dari {x.due}), menyumbang{" "}
              {Math.round(x.lateHours)} dari {Math.round(x.totalLateHours)} jam
              keterlambatan.
            </p>
          </div>
          {others.length > 0 && (
            <div>
              <p
                className={`text-[34px] leading-none font-extrabold tracking-[-0.03em] ${ORANGE}`}
              >
                {others.map((o) => o.late).join(" · ")}
              </p>
              <p className='mt-1.5 text-[13.5px] leading-relaxed text-ink-2'>
                tugas terlambat milik{" "}
                {others.map((o) => `${o.resource} (${o.due} tugas)`).join(", ")}
                .
              </p>
            </div>
          )}
          {x.cause && (
            <div>
              <p
                className={`text-[34px] leading-none font-extrabold tracking-[-0.03em] ${ORANGE}`}
              >
                {x.cause.lateWith} / {x.late}
              </p>
              <p className='mt-1.5 text-[13.5px] leading-relaxed text-ink-2'>
                keterlambatan {x.resource} terjadi pada tugas yang{" "}
                {x.cause.label}.
              </p>
            </div>
          )}
          <div className='space-y-2.5 rounded-[14px] bg-paper-2 p-4'>
            <p className='flex items-center gap-2 text-[13.5px] font-extrabold text-ink'>
              <Microscope
                size={16}
                className='text-accent'
                aria-hidden='true'
              />{" "}
              {x.cause && x.cause.exclusive >= 0.8
                ? "Masalah struktur, bukan orang"
                : "Perlu dilihat lebih dekat"}
            </p>
            <p className='text-[12.5px] leading-relaxed text-ink-2'>
              {x.cause
                ? `${pct(x.cause.exclusive)} tugas yang ${x.cause.label} ditangani ${x.resource}. Di luar pola itu, ${x.resource} terlambat ${x.cause.outsideLate} dari ${x.cause.outsideTotal} tugas.`
                : `Tidak ada satu pola waktu atau jenis kasus yang menjelaskan sebagian besar keterlambatan ${x.resource}.`}
            </p>
            <div className='flex flex-wrap gap-2'>
              <ApplyButton kind='Beban pemutus' title={`Keterlambatan menumpuk pada ${x.resource}`} evidence={`${x.resource} terlambat ${x.late} dari ${x.due} tugas (${pct(x.rate)}), ${pct(x.late / Math.max(1, x.totalLate))} dari semua keterlambatan.`} change={proposal} />
              <button
                onClick={() => setOpen((v) => !v)}
                className='btn btn-line px-3 py-2.5 text-[12.5px] font-bold'
                aria-expanded={open}
              >
                {open ? "Tutup" : `${x.cases.length} kasus`}
              </button>
            </div>
            {open && <CaseList ids={x.cases} />}
          </div>
        </div>
      </div>
    </Card>
  )
}

function attrInfo(log: EventLog) {
  const keys = [...new Set(log.cases.flatMap((c) => Object.keys(c.attrs)))]
  return keys.map((k) => {
    const vals = log.cases.map((c) => c.attrs[k]).filter((v) => v !== undefined)
    const numeric = vals.every((v) => typeof v === "number")
    return {
      key: k,
      numeric,
      values: numeric ? [] : [...new Set(vals.map(String))].slice(0, 30),
    }
  })
}

function BacktestCard({ a, log }: { a: Analysis; log: EventLog }) {
  const info = useMemo(() => attrInfo(log), [log])
  const defaults = useMemo(() => {
    if (log.source === "contoh")
      return {
        skip: "Tanda tangani izin",
        when: [
          { attr: "insidentil", op: "eq", value: "ya" },
          { attr: "luas", op: "lt", value: 10 },
        ] as Condition[],
      }
    const cat = info.find((i) => !i.numeric && i.values.length)
    return {
      skip: a.activities.at(-2) ?? a.activities[0] ?? "",
      when: cat
        ? ([{ attr: cat.key, op: "eq", value: cat.values[0] }] as Condition[])
        : [],
    }
  }, [log, info, a.activities])
  const [skip, setSkip] = useState(defaults.skip)
  const [when, setWhen] = useState<Condition[]>(defaults.when)
  useEffect(() => {
    setSkip(defaults.skip)
    setWhen(defaults.when)
  }, [defaults])
  const r = useMemo(() => backtest(log, { when, skip }), [log, when, skip])
  const same = r.matched - r.differ.length
  const setCond = (i: number, c: Partial<Condition>) =>
    setWhen((w) => w.map((x, j) => (j === i ? { ...x, ...c } : x)))
  const fresh = (key: string): Condition => {
    const m = info.find((x) => x.key === key)!
    return {
      attr: m.key,
      op: m.numeric ? "lt" : "eq",
      value: m.numeric ? 10 : (m.values[0] ?? ""),
    }
  }
  const rows: [string, number, number, (x: number) => string][] = [
    ["Median selesai", r.medianBefore, r.medianAfter, days],
  ]
  if (log.caseSlaHours)
    rows.push(["Melewati SLA proses", r.slaBefore, r.slaAfter, pct])
  const sel =
    "rounded-[9px] border border-rule-2 bg-surface px-2.5 py-1.5 text-[12.5px]"
  return (
    <Card
      id='uji'
      kicker='TEMUAN 2 · UJI ATURAN PADA KASUS NYATA'
      title='Kalau aturan ini sudah berlaku, apa yang terjadi?'
      sub='Bukan simulasi probabilitas. Kasus nyata yang cocok diputar ulang tanpa langkah yang dilewati, lalu dibandingkan dengan keputusan aslinya.'
    >
      <div className='space-y-2.5 rounded-[12px] bg-paper-2 p-3.5'>
        <label className='flex flex-wrap items-center gap-2 text-[12.5px] font-semibold text-ink-2'>
          Lewati langkah
          <select
            value={skip}
            onChange={(e) => setSkip(e.target.value)}
            className={`${sel} font-semibold text-ink`}
          >
            {a.activities.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {when.map((c, i) => {
          const meta = info.find((x) => x.key === c.attr)
          return (
            <div
              key={i}
              className='flex flex-wrap items-center gap-2 text-[12.5px]'
            >
              <span className='font-semibold text-ink-2'>
                {i ? "dan" : "bila"}
              </span>
              <select
                value={c.attr}
                onChange={(e) => setCond(i, fresh(e.target.value))}
                className={sel}
                aria-label='Atribut'
              >
                {info.map((x) => (
                  <option key={x.key} value={x.key}>
                    {x.key.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
              {meta?.numeric ? (
                <>
                  <select
                    value={c.op}
                    onChange={(e) =>
                      setCond(i, { op: e.target.value as Condition["op"] })
                    }
                    className={sel}
                    aria-label='Operator'
                  >
                    {(["lt", "lte", "gt", "gte"] as const).map((o) => (
                      <option key={o} value={o}>
                        {{ lt: "<", lte: "≤", gt: ">", gte: "≥" }[o]}
                      </option>
                    ))}
                  </select>
                  <input
                    type='number'
                    value={Number(c.value)}
                    onChange={(e) =>
                      setCond(i, { value: Number(e.target.value) })
                    }
                    className={`${sel} w-24`}
                    aria-label='Nilai'
                  />
                </>
              ) : (
                <select
                  value={String(c.value)}
                  onChange={(e) => setCond(i, { value: e.target.value })}
                  className={sel}
                  aria-label='Nilai'
                >
                  {(meta?.values ?? []).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              )}
              <button
                onClick={() => setWhen((w) => w.filter((_, j) => j !== i))}
                className='text-[12px] font-semibold text-muted hover:text-bad'
              >
                hapus
              </button>
            </div>
          )
        })}
        {when.length < 3 && info.length > 0 && (
          <button
            onClick={() => setWhen((w) => [...w, fresh(info[0].key)])}
            className='text-[12.5px] font-bold text-accent-strong'
          >
            + syarat
          </button>
        )}
      </div>
      {r.matched === 0 ? (
        <Note tone='info' icon={Info}>
          Tidak ada kasus yang cocok dengan syarat ini dan melalui langkah "
          {skip}".
        </Note>
      ) : (
        <>
          <p className='text-[12.5px] text-muted'>
            {r.matched} dari {r.total} kasus cocok.
          </p>
          <div className='space-y-3'>
            {rows.map(([m, b, aft, f]) => {
              const max = Math.max(b, aft, 0.0001)
              return (
                <div key={m} className='space-y-1.5'>
                  <p className='text-[12.5px] font-bold text-ink-2'>{m}</p>
                  {(
                    [
                      ["Sekarang", b, "bg-rule-2"],
                      ["Dengan aturan", aft, "bg-accent"],
                    ] as const
                  ).map(([l, v, cls]) => (
                    <div key={l} className='flex items-center gap-2.5'>
                      <span className='w-24 shrink-0 text-[11.5px] text-muted'>
                        {l}
                      </span>
                      <span className='h-3 flex-1 rounded-full bg-paper-2'>
                        <span
                          className={`block h-3 rounded-full ${cls}`}
                          style={{ width: `${Math.max(2, (v / max) * 100)}%` }}
                        />
                      </span>
                      <span className='w-16 shrink-0 text-right text-[12.5px] font-extrabold tabular-nums'>
                        {f(v)}
                      </span>
                    </div>
                  ))}
                </div>
              )
            })}
          </div>
          <Note tone={r.differ.length ? "warn" : "ok"} icon={ShieldCheck}>
            {same} dari {r.matched} kasus yang cocok diputus sama seperti
            aslinya.
            {r.differ.length
              ? ` ${r.differ.length} kasus berbeda (${r.differ.slice(0, 6).join(", ")}${r.differ.length > 6 ? "…" : ""}). Tinjau kasus ini sebelum aturan dipakai.`
              : ""}
          </Note>
          <ApplyButton
            kind='Uji aturan'
            title={`Lewati "${skip}" bila ${when.map(describe).join(" dan ")}`}
            evidence={`Diuji pada kasus nyata: ${same} dari ${r.matched} kasus yang cocok diputus sama seperti aslinya.`}
            change={`Ubah SOP: langkah "${skip}" tidak perlu dijalankan bila ${when.map(describe).join(" dan ")}. Tambahkan kondisi ini pada gateway sebelum langkah tersebut.`}
          />
        </>
      )}
    </Card>
  )
}

function DriftCard({ a, log }: { a: Analysis; log: EventLog }) {
  const d = a.drift
  const spanDays = Math.round((a.to - a.from) / 864e5)
  if (!d)
    return (
      <Card
        id='geser'
        kicker='TEMUAN 3 · PERGESERAN DARI SOP'
        title={
          spanDays < 28
            ? "Pergeseran belum bisa dinilai"
            : "Tidak ada pergeseran berarti"
        }
        sub={
          spanDays < 28
            ? `Butuh riwayat minimal 4 minggu dengan beberapa kasus tiap minggu; log ini baru mencakup ${Math.max(1, spanDays)} hari.`
            : "Pola menjalankan setiap langkah stabil sepanjang periode log."
        }
        tone='warn'
      />
    )
  const skipping = d.after > d.before
  const max = Math.max(...d.weeks.map((w) => w.share), 0.05)
  const who = d.newcomers
    .map((n) => (log.roster?.[n]?.role ? `${n} (${log.roster[n].role})` : n))
    .join(", ")
  const question = `Sejak ${dateId(d.changeAt)}, langkah "${d.activity}" ${skipping ? "mulai sering dilewati" : "lebih sering dijalankan"} (${pct(d.before)} → ${pct(d.after)} kasus). Apakah ini perubahan kebijakan yang disengaja?`
  return (
    <Card
      id='geser'
      kicker='TEMUAN 3 · PERGESERAN DARI SOP'
      title={`Sejak ${dateId(d.changeAt)}, "${d.activity}" ${skipping ? "mulai dilewati" : "makin sering dijalankan"}`}
      sub={`Persentase kasus selesai per minggu yang ${skipping ? "melewati" : "tidak melewati"} langkah ini.`}
      tone='warn'
    >
      <div
        className='flex h-[190px] items-end gap-1.5'
        role='img'
        aria-label={d.weeks
          .map((w) => `minggu ${dateId(w.start)}: ${pct(w.share)}`)
          .join("; ")}
      >
        {d.weeks.map((w) => {
          const after = w.start >= d.changeAt
          return (
            <div
              key={w.start}
              className='flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5'
              title={`${dateId(w.start)}: ${pct(w.share)} dari ${w.n} kasus`}
            >
              {w.start === d.changeAt && (
                <span className='rounded-[6px] bg-graphite px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap text-white'>
                  {new Date(w.start)
                    .toISOString()
                    .slice(5, 10)
                    .split("-")
                    .reverse()
                    .join("/")}
                </span>
              )}
              <span
                className={`w-full rounded-t-[6px] rounded-b-[2px] ${after === skipping ? "bg-warn" : "bg-accent-line"}`}
                style={{ height: `${Math.max(3, (w.share / max) * 140)}px` }}
              />
            </div>
          )
        })}
      </div>
      <Note tone='warn' icon={CalendarClock}>
        {pct(d.before)} → {pct(d.after)} kasus.{" "}
        {d.newcomers.length
          ? `Pergeseran dimulai di minggu yang sama dengan masuknya ${who}.`
          : "Tidak ada pelaksana baru di sekitar tanggal itu."}
        {skipping
          ? ` ${d.skipped} kasus sejak tanggal itu tidak melalui langkah ini.`
          : ""}
      </Note>
      <div className='flex flex-wrap gap-2'>
        <ApplyButton
          kind='Pergeseran dari SOP'
          title={`Langkah "${d.activity}" ${skipping ? "mulai sering dilewati" : "lebih sering dijalankan"}`}
          evidence={question}
          change={`Tetapkan apakah langkah "${d.activity}" wajib untuk semua kasus, atau tuliskan pengecualiannya. Praktik sejak ${dateId(d.changeAt)}: ${pct(d.after)} kasus ${skipping ? "melewati" : "melalui"} langkah ini.`}
        />
      </div>
    </Card>
  )
}

function RulesCard({ a, log }: { a: Analysis; log: EventLog }) {
  const [sel, setSel] = useState(0)
  useEffect(() => setSel(0), [a])
  const r = a.rules[sel]
  return (
    <Card
      id='aturan'
      kicker='ATURAN NYATA VS SOP'
      title='Aturan yang selalu dipakai, tetapi belum tertulis'
      sub={
        a.decision
          ? `Ditambang dari keputusan "${a.decision}" pada ${a.cases} kasus.`
          : undefined
      }
    >
      {!r ? (
        <Note tone='info' icon={Info}>
          Belum ada aturan yang konsisten (≥95% pada ≥15 kasus) di log ini.
        </Note>
      ) : (
        <>
          {a.rules.length > 1 && (
            <div className='flex flex-wrap gap-1.5'>
              {a.rules.map((_, i) => (
                <button
                  key={i}
                  aria-pressed={i === sel}
                  onClick={() => setSel(i)}
                  className={`rounded-[9px] px-2.5 py-1.5 text-[12px] font-semibold ${i === sel ? "bg-graphite text-white" : "bg-paper-2 text-ink-2"}`}
                >
                  Aturan {i + 1}
                </button>
              ))}
            </div>
          )}
          <div className='space-y-2.5 rounded-[14px] bg-graphite p-4'>
            <p className='font-mono text-[10.5px] tracking-[0.12em] text-on-graphite-2'>
              DITEMUKAN DARI {r.support} KASUS
            </p>
            <p className='font-mono text-[14px] leading-relaxed text-white'>
              JIKA {r.conditions.map(describe).join(" DAN ")}
              <br />
              MAKA {a.decision?.toLowerCase()} = {r.outcome}
            </p>
            <div className='flex items-center gap-2.5'>
              <span className='h-1.5 flex-1 rounded-full bg-white/15'>
                <span
                  className='block h-1.5 rounded-full bg-[oklch(80%_0.15_160)]'
                  style={{ width: pct(r.confidence) }}
                />
              </span>
              <span className='text-[12px] font-bold text-[oklch(85%_0.13_160)]'>
                {pct(r.confidence)} konsisten
              </span>
            </div>
            <p className='text-[11.5px] text-on-graphite-2'>
              Diputus oleh:{" "}
              {Object.entries(r.deciders)
                .sort((x, y) => y[1] - x[1])
                .map(([p, n]) => `${p} (${n})`)
                .join(", ")}
            </p>
          </div>
          {log.sopText ? (
            <Note tone={r.inSop ? "ok" : "warn"} icon={BookOpen}>
              {r.inSop
                ? "SOP sudah menyebut kriteria ini."
                : "SOP tidak menyebut kriteria ini. Petugas baru tidak punya pegangan tertulis."}
            </Note>
          ) : (
            <Note tone='info' icon={BookOpen}>
              Log ini belum dikaitkan dengan teks SOP, jadi belum dicek apakah
              kriterianya tertulis.
            </Note>
          )}
          <div className='flex flex-wrap gap-2'>
            <ApplyButton
              kind='Aturan tersirat'
              title={`Kriteria "${r.conditions.map(describe).join(" dan ")} → ${r.outcome}" belum tertulis di SOP`}
              evidence={`${r.support} kasus pada keputusan "${a.decision}", ${pct(r.confidence)} konsisten.`}
              change={`Tambahkan kriteria "${r.conditions.map(describe).join(" dan ")} → ${r.outcome}" pada langkah "${a.decision}" sebagai kondisi gateway atau tabel keputusan.`}
            />
          </div>
        </>
      )}
    </Card>
  )
}

function ReasonsCard({ a, log }: { a: Analysis; log: EventLog }) {
  const noted = useMemo(
    () =>
      a.activities.filter((x) =>
        log.cases.some((c) =>
          c.events.some((e) => e.activity === x && e.note && e.outcome),
        ),
      ),
    [a, log],
  )
  const [act, setAct] = useState(a.reasonActivity ?? "")
  useEffect(() => setAct(a.reasonActivity ?? ""), [a.reasonActivity])
  const rs = useMemo(
    () => (act ? clusterReasons(log, act) : { total: 0, groups: [] }),
    [log, act],
  )
  const [open, setOpen] = useState<string | null>(null)
  return (
    <Card
      id='alasan'
      kicker='ALASAN DIKEMBALIKAN'
      title='Kenapa kasus dikembalikan atau ditolak'
      sub={`${rs.total} catatan dikelompokkan otomatis menurut kemiripan kata. Buka kelompok untuk melihat kasusnya.`}
    >
      {noted.length > 1 && (
        <label className='flex items-center gap-2 text-[12.5px] font-semibold text-ink-2'>
          Langkah
          <select
            value={act}
            onChange={(e) => setAct(e.target.value)}
            className='rounded-[9px] border border-rule-2 bg-surface px-2.5 py-1.5 text-[12.5px]'
          >
            {noted.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      )}
      {rs.groups.length === 0 ? (
        <Note tone='info' icon={Info}>
          Tidak ada catatan penolakan di log ini.
        </Note>
      ) : (
        <ul className='space-y-3'>
          {rs.groups.slice(0, 6).map((g) => (
            <li key={g.label} className='space-y-1.5'>
              <button
                onClick={() => setOpen((o) => (o === g.label ? null : g.label))}
                className='flex w-full items-center justify-between gap-3 text-left text-[12.5px]'
                aria-expanded={open === g.label}
              >
                <span className='min-w-0 truncate text-ink-2'>{g.label}</span>
                <span className='shrink-0 font-extrabold tabular-nums'>
                  {pct(g.share)}{" "}
                  <span className='font-normal text-muted'>· {g.count}</span>
                </span>
              </button>
              <span className='block h-2 rounded-full bg-paper-2'>
                <span
                  className='block h-2 rounded-full bg-accent'
                  style={{ width: pct(g.share) }}
                />
              </span>
              {open === g.label && <CaseList ids={g.cases} />}
            </li>
          ))}
        </ul>
      )}
      {rs.groups[0] && (
        <Note tone='ok' icon={Sparkles}>
          Cegah sejak awal: tambahkan pemeriksaan "{rs.groups[0].label}" di
          langkah pertama. Kelompok ini mencakup {rs.groups[0].count} dari{" "}
          {rs.total} catatan.
        </Note>
      )}
    </Card>
  )
}

function MemoryCard({ a, log }: { a: Analysis; log: EventLog }) {
  const groups = useMemo(() => {
    const m = new Map<string, Analysis["memory"]>()
    for (const x of a.memory)
      m.set(x.resource, [...(m.get(x.resource) ?? []), x])
    return [...m]
  }, [a])
  const people = a.consistency?.people ?? []
  const card = (resource: string, rules: Analysis["memory"]) => {
    const info = log.roster?.[resource]
    return `# Kartu serah terima pengetahuan: ${resource}${info?.role ? ` (${info.role})` : ""}\n\nKeputusan: ${a.decision}\nSumber: ${log.name}\n\n${rules
      .map(
        (r, i) =>
          `${i + 1}. JIKA ${r.conditions.map(describe).join(" DAN ")} MAKA ${r.outcome}. Dipakai pada ${r.support} kasus (${pct(r.confidence)}). Rekan memutus sama pada ${pct(r.othersRate)} dari ${r.othersSupport} kasus serupa.`,
      )
      .join(
        "\n",
      )}\n\nAturan ini belum tertulis di SOP. Putuskan apakah dibakukan atau dihentikan sebelum serah terima jabatan.\n`
  }
  return (
    <Card
      id='memori'
      kicker='MEMORI INSTITUSIONAL'
      title={
        groups.length
          ? groups
              .map(([p, r]) => `${r.length} aturan hanya dipakai ${p}`)
              .join(", ")
          : "Tidak ada aturan pribadi"
      }
      sub='Pengetahuan pemutus yang tidak dipakai rekan lain dan belum tertulis di SOP. Simpan sebelum pensiun atau mutasi.'
    >
      {groups.map(([p, rules]) => (
        <div key={p} className='space-y-2.5'>
          {log.roster?.[p]?.leaving && (
            <Note tone='warn' icon={CalendarClock}>
              {p}
              {log.roster[p].role
                ? ` (${log.roster[p].role})`
                : ""} pensiun{" "}
              {dateId(Date.parse(log.roster[p].leaving! + "T00:00:00Z"))}.
            </Note>
          )}
          {rules.map((r, i) => (
            <div
              key={i}
              className='flex items-center gap-3 rounded-[12px] bg-paper-2 px-3.5 py-3'
            >
              <Bookmark
                size={15}
                className='shrink-0 text-accent'
                aria-hidden='true'
              />
              <span className='min-w-0 flex-1 text-[13px] text-ink'>
                {r.conditions.map(describe).join(" dan ")} → {r.outcome}
                <span className='block text-[11.5px] text-muted'>
                  Rekan memutus sama pada {pct(r.othersRate)} kasus serupa
                </span>
              </span>
              <span className='shrink-0 font-mono text-[11px] text-muted'>
                {r.support} kasus
              </span>
            </div>
          ))}
          <ApplyButton
            kind='Memori institusional'
            title={`${rules.length} aturan hanya dipakai ${p}`}
            evidence={`Rekan lain tidak memakai aturan ini; pengetahuannya hilang bila ${p} pindah atau pensiun.`}
            change={card(p, rules).slice(0, 3800)}
          />
        </div>
      ))}
      {people.length > 0 && (
        <div className='space-y-2.5 border-t border-rule pt-4'>
          <p className='text-[13px] font-extrabold text-ink'>
            Konsistensi antar pemutus
          </p>
          {people.map((p) => {
            const flag = Math.abs(p.deviation) >= 0.15
            return (
              <div
                key={p.resource}
                className='flex items-center gap-3 text-[12.5px]'
              >
                <span className='w-24 shrink-0 truncate font-semibold text-ink'>
                  {p.resource}
                </span>
                <span className='h-2.5 flex-1 rounded-full bg-paper-2'>
                  <span
                    className={`block h-2.5 rounded-full ${flag ? "bg-warn" : "bg-accent"}`}
                    style={{ width: pct(p.rate) }}
                  />
                </span>
                <span className='w-12 shrink-0 text-right font-extrabold tabular-nums'>
                  {pct(p.rate)}
                </span>
                <span
                  className={`w-20 shrink-0 text-right text-[11.5px] ${flag ? "font-bold text-warn-ink" : "text-muted"}`}
                >
                  {p.deviation >= 0 ? "+" : ""}
                  {Math.round(p.deviation * 100)} poin
                </span>
              </div>
            )
          })}
          <Note tone='info' icon={Info}>
            Persentase "{a.consistency!.approveLabel}" dibanding rekan pada{" "}
            {Math.min(15, a.cases - 1)} kasus paling mirip. Untuk menyamakan kriteria, bukan menilai
            kinerja.
            {groups.some(([p]) =>
              people.some((x) => x.resource === p && x.deviation <= -0.15),
            ) && " Selisih terbesar dijelaskan oleh aturan pribadi di atas."}
          </Note>
        </div>
      )}
    </Card>
  )
}

function AdviceCard({ a, log }: { a: Analysis; log: EventLog }) {
  const pool = useMemo(
    () =>
      a.decision
        ? log.cases
            .filter((c) =>
              c.events.some((e) => e.activity === a.decision && e.outcome),
            )
            .slice(-40)
            .reverse()
        : [],
    [a, log],
  )
  const [pick, setPick] = useState(pool[0]?.id ?? "")
  const [choice, setChoice] = useState<"ikut" | "lain" | null>(null)
  useEffect(() => {
    setPick(pool[0]?.id ?? "")
    setChoice(null)
  }, [pool])
  const c = pool.find((x) => x.id === pick)
  const rec = useMemo(
    () => (c && a.decision ? recommend(log, a.decision, c.attrs, c.id) : null),
    [c, a.decision, log],
  )
  const fit =
    c &&
    a.rules.find((r) => r.conditions.every((cond) => matches(c.attrs, cond)))
  const label = (attrs: Record<string, AttrValue>) =>
    Object.values(attrs).slice(0, 2).join(" · ")
  return (
    <Card
      id='saran'
      kicker='SARAN SAAT MEMUTUS'
      title='Pratinjau saran di tugas AlurKerja'
      sub='Kasus serupa dan dampaknya tampil saat petugas memutus. Keputusan tetap di tangan petugas.'
    >
      {!c || !rec || !rec.neighbors ? (
        <Note tone='info' icon={Info}>
          Belum ada keputusan bercatatan di log ini.
        </Note>
      ) : (
        <>
          <label className='flex flex-wrap items-center gap-2 text-[12.5px] font-semibold text-ink-2'>
            Kasus
            <select
              value={pick}
              onChange={(e) => {
                setPick(e.target.value)
                setChoice(null)
              }}
              className='min-w-0 flex-1 rounded-[9px] border border-rule-2 bg-surface px-2.5 py-1.5 text-[12.5px]'
            >
              {pool.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.id}
                  {label(x.attrs) ? ` · ${label(x.attrs)}` : ""}
                </option>
              ))}
            </select>
          </label>
          <div className='space-y-3 rounded-[16px] border border-rule bg-surface p-4 shadow-soft'>
            <div className='flex items-center justify-between gap-2'>
              <span className='text-[13.5px] font-bold text-ink'>
                {a.decision}
              </span>
              <span className='font-mono text-[11px] text-muted'>{c.id}</span>
            </div>
            <div className='flex flex-wrap gap-1.5'>
              {Object.entries(c.attrs).map(([k, v]) => (
                <span
                  key={k}
                  className='rounded-[6px] bg-paper-2 px-2 py-1 text-[11px] text-ink-2'
                >
                  {k.replace(/_/g, " ")}: {String(v)}
                </span>
              ))}
            </div>
            <div className='space-y-1.5 rounded-[12px] bg-accent-soft p-3'>
              <p className='flex items-center justify-between gap-2 text-[13.5px] font-extrabold text-accent-strong'>
                Saran: {rec.outcome} <span>{pct(rec.confidence)}</span>
              </p>
              <p className='text-[12px] leading-relaxed text-ink-2'>
                {rec.neighbors} kasus paling mirip.{" "}
                {rec.options
                  .map(
                    (o) =>
                      `${o.outcome}: ${pct(o.share)} kasus, selesai ±${days(o.medianDays)}${o.reworkRate ? `, ${pct(o.reworkRate)} direvisi` : ""}`,
                  )
                  .join(" · ")}
                .
              </p>
            </div>
            {fit && (
              <p className='text-[11.5px] text-muted'>
                Sesuai aturan tersirat:{" "}
                {fit.conditions.map(describe).join(" dan ")} → {fit.outcome}
              </p>
            )}
            <div className='flex gap-2'>
              <button
                onClick={() => setChoice("ikut")}
                aria-pressed={choice === "ikut"}
                className='btn btn-accent flex-1 justify-center py-2.5 text-[12.5px] font-bold'
              >
                Ikuti saran
              </button>
              <button
                onClick={() => setChoice("lain")}
                aria-pressed={choice === "lain"}
                className='btn btn-line flex-1 justify-center py-2.5 text-[12.5px] font-bold'
              >
                Putuskan lain
              </button>
            </div>
            {choice && (
              <p
                role='status'
                className='text-[11.5px] leading-relaxed text-muted'
              >
                Ini pratinjau. Di tugas AlurKerja, pilihan "
                {choice === "ikut" ? "ikuti saran" : "putuskan lain"}" beserta
                alasannya dicatat untuk memperbaiki saran berikutnya.
              </p>
            )}
          </div>
          <p className='text-[11.5px] text-muted'>
            Kasus serupa: {rec.similar.join(", ")}
          </p>
        </>
      )}
    </Card>
  )
}

const mins = (m: number | null) =>
  m === null ? "—" : m < 1 ? `${Math.round(m * 60)} dtk` : m < 60 ? `${m.toFixed(1).replace(".", ",")} mnt` : `${(m / 60).toFixed(1).replace(".", ",")} jam`

function QueueCard({ a, log }: { a: Analysis; log: EventLog }) {
  const rows = a.activities.map((x) => a.queue.find((q) => q.activity === x)!).filter((q) => q && q.claimed)
  const max = Math.max(...rows.map((q) => (q.queueMin ?? 0) + (q.workMin ?? 0)), 1e-9)
  const top = [...rows].sort((x, y) => (y.queueMin ?? 0) - (x.queueMin ?? 0))[0]
  const share = top ? (top.queueMin ?? 0) / Math.max(1e-9, (top.queueMin ?? 0) + (top.workMin ?? 0)) : 0
  const direct = a.queue.reduce((n, q) => n + q.n - q.claimed, 0)
  return (
    <Card
      id='antre'
      kicker='ANTRE VS DIKERJAKAN'
      title={top ? `${top.activity}: ${pct(share)} waktunya habis untuk menunggu` : "Waktu antre per langkah"}
      sub={`Median per langkah dari jejak claim ${log.source === "alurkerja" ? "AlurKerja" : "event log"}: dibuat → di-claim (antre) → selesai (dikerjakan).${direct ? ` ${direct} tugas tanpa claim tidak dihitung.` : ""}`}
    >
      <div className='flex gap-4 text-[11.5px] font-semibold text-muted'>
        <span className='flex items-center gap-1.5'><span className='h-2.5 w-2.5 rounded-[3px] bg-warn' />Antre</span>
        <span className='flex items-center gap-1.5'><span className='h-2.5 w-2.5 rounded-[3px] bg-accent' />Dikerjakan</span>
      </div>
      <div className='space-y-2.5'>
        {rows.map((q) => {
          const hi = q === top
          return (
            <div key={q.activity} className='flex items-center gap-3 text-[12.5px]'>
              <span className={`w-24 shrink-0 truncate sm:w-40 ${hi ? "font-extrabold text-ink" : "font-semibold text-ink-2"}`} title={q.activity}>{q.activity}</span>
              <span className='flex h-3.5 flex-1 items-center gap-0.5'>
                <span className='h-3.5 rounded-[3px] bg-warn' style={{ width: `${((q.queueMin ?? 0) / max) * 100}%`, minWidth: 3 }} />
                <span className='h-3.5 rounded-[3px] bg-accent' style={{ width: `${((q.workMin ?? 0) / max) * 100}%`, minWidth: 3 }} />
              </span>
              <span className={`w-28 shrink-0 whitespace-nowrap text-right font-mono text-[10.5px] sm:w-36 sm:text-[11.5px] ${hi ? "font-bold text-warn-ink" : "text-muted"}`}>
                {mins(q.queueMin)} · {mins(q.workMin)}
              </span>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function FormalityCard({ a }: { a: Analysis }) {
  const rows = a.formal.slice(0, 4)
  const cand = rows.filter((f) => f.candidate)
  const fmtSec = (s: number) => (s < 60 ? `${s} dtk` : mins(s / 60))
  return (
    <Card
      id='formalitas'
      kicker='LANGKAH FORMALITAS'
      title={cand.length ? `${cand[0].activity} hampir selalu “${cand[0].outcome}” dan selesai ${fmtSec(cand[0].workSec)} setelah diambil` : "Belum ada langkah persetujuan yang sekadar formalitas"}
      sub='Kandidat penyederhanaan: ≥ 95% keputusan sama dan median kerja di bawah 1 menit pada ≥ 15 kasus. Keputusan tetap di pemilik proses.'
    >
      <div className='space-y-2'>
        {rows.map((f) => (
          <div key={f.activity} className={`flex items-center gap-3 rounded-[12px] px-3.5 py-2.5 ${f.candidate ? "bg-warn-soft" : "bg-paper-2"}`}>
            <span className='min-w-0 flex-1'>
              <span className='block truncate text-[13px] font-extrabold text-ink'>{f.activity}</span>
              <span className='font-mono text-[11px] text-ink-2'>
                {pct(f.share)} “{f.outcome}” · median kerja {fmtSec(f.workSec)} · {f.n} keputusan
              </span>
            </span>
            {f.candidate && <span className='shrink-0 rounded-full bg-warn px-2 py-1 font-mono text-[10px] font-bold text-white'>KANDIDAT</span>}
          </div>
        ))}
      </div>
      {cand.length > 0 && (
        <ApplyButton
          kind='Langkah formalitas'
          title={`Langkah "${cand[0].activity}" hampir selalu "${cand[0].outcome}"`}
          evidence={`${pct(cand[0].share)} keputusan "${cand[0].outcome}", median kerja ${fmtSec(cand[0].workSec)}, ${cand[0].n} kasus.`}
          change={`Gabungkan langkah "${cand[0].activity}" ke langkah sesudahnya atau jadikan otomatis dengan syarat yang jelas.`}
        />
      )}
    </Card>
  )
}


type Highlight = { card: CardId; anchor: string; kind: string; title: string; evidence: string; change: string }

// Ringkasan: temuan terkuat per kartu yang datanya cukup, diurutkan menurut lensa domain.
function highlights(a: Analysis, log: EventLog, order: CardId[]): Highlight[] {
  const out: Highlight[] = []
  for (const id of order) {
    if (id === "rules") {
      const r = a.rules.find((x) => !x.inSop) ?? a.rules[0]
      if (r) {
        const c = r.conditions.map(describe).join(" dan ")
        out.push({ card: id, anchor: "aturan", kind: "Aturan tersirat", title: `Petugas selalu memutus "${c} → ${r.outcome}", tetapi SOP tidak menuliskannya`, evidence: `${r.support} kasus pada "${a.decision}", ${pct(r.confidence)} konsisten.`, change: `Tambahkan kriteria "${c} → ${r.outcome}" pada langkah "${a.decision}" sebagai kondisi gateway atau tabel keputusan.` })
      }
    }
    if (id === "anomaly" && a.anomaly && a.anomaly.late > 0) {
      const x = a.anomaly
      out.push({ card: id, anchor: "anomali", kind: "Beban pemutus", title: `${x.resource} menanggung ${x.late} dari ${x.totalLate} keterlambatan`, evidence: `${pct(x.rate)} tugas ${x.resource} terlambat${x.cause ? `; ${pct(x.cause.exclusive)} tugas yang ${x.cause.label} jatuh ke ${x.resource}` : ""}.`, change: `Tambahkan anggota cadangan pada grup penerima tugas ${x.resource} atau atur rotasi penugasan${x.cause ? ` untuk tugas yang ${x.cause.label}` : ""}.` })
    }
    if (id === "drift" && a.drift) {
      const d = a.drift
      const skipping = d.after < d.before
      out.push({ card: id, anchor: "geser", kind: "Pergeseran dari SOP", title: `Sejak ${dateId(d.changeAt)}, "${d.activity}" ${skipping ? "mulai sering dilewati" : "lebih sering dijalankan"}`, evidence: `${pct(d.before)} → ${pct(d.after)} kasus melalui langkah ini.`, change: `Tetapkan apakah langkah "${d.activity}" wajib untuk semua kasus, atau tuliskan pengecualiannya.` })
    }
    if (id === "formality") {
      const f = a.formal.find((x) => x.candidate)
      if (f) out.push({ card: id, anchor: "formalitas", kind: "Langkah formalitas", title: `"${f.activity}" hampir selalu "${f.outcome}"`, evidence: `${pct(f.share)} dari ${f.n} keputusan, dikerjakan sangat singkat setelah diambil.`, change: `Gabungkan langkah "${f.activity}" ke langkah sesudahnya atau jadikan otomatis dengan syarat yang jelas.` })
    }
    if (id === "promise" && log.promise) {
      const w = servicePromise(log).find((r) => r.late)
      if (w) out.push({ card: id, anchor: "janji", kind: "Janji layanan", title: `Layanan "${w.value}" ${w.late} kali melewati standar ${w.standardDays} hari kerja`, evidence: `${w.late} dari ${w.n} kasus selesai lebih lama dari janji layanan (median ${w.medianDays} hari).`, change: `Tambahkan pengingat tenggat dan eskalasi untuk layanan "${w.value}" agar selesai dalam ${w.standardDays} hari kerja.` })
    }
    if (id === "queue") {
      const q = [...a.queue].filter((x) => x.claimed && x.queueMin).sort((x, y) => (y.queueMin ?? 0) - (x.queueMin ?? 0))[0]
      if (q && (q.queueMin ?? 0) > (q.workMin ?? 0)) out.push({ card: id, anchor: "antre", kind: "Waktu antre", title: `Berkas paling lama menunggu di "${q.activity}"`, evidence: `Median menunggu ${mins(q.queueMin)} sebelum diambil, dikerjakan ${mins(q.workMin)}.`, change: `Tetapkan batas waktu pengambilan tugas "${q.activity}" atau penugasan otomatis ke petugas yang tersedia.` })
    }
    if (id === "memory" && a.memory.length) {
      const m = a.memory[0]
      const n = a.memory.filter((x) => x.resource === m.resource).length
      out.push({ card: id, anchor: "memori", kind: "Memori institusional", title: `${n} aturan hanya dipakai ${m.resource}`, evidence: `Rekan lain memutus berbeda pada kasus serupa; pengetahuan ini hilang bila ${m.resource} pindah.`, change: `Tuliskan aturan yang dipakai ${m.resource} ke SOP: ${a.memory.filter((x) => x.resource === m.resource).map((x) => `${x.conditions.map(describe).join(" dan ")} → ${x.outcome}`).join("; ")}.` })
    }
  }
  return out.slice(0, 3)
}

function Summary({ a, items }: { a: Analysis; items: Highlight[] }) {
  return (
    <section className='panel mb-5 p-5' aria-label='Ringkasan'>
      <div className='flex flex-wrap items-baseline justify-between gap-2'>
        <h2 className='text-[18px] font-extrabold'>Ringkasan</h2>
        <p className='text-[12.5px] text-muted'>
          {a.cases} kasus · {dateId(a.from)} – {dateId(a.to)}
        </p>
      </div>
      {items.length ? (
        <ol className='mt-3 space-y-3'>
          {items.map((h, i) => (
            <li key={h.card} className='flex flex-col gap-3 rounded-[14px] border border-rule p-4 lg:flex-row lg:items-center'>
              <span className='flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[13px] font-extrabold text-accent-strong'>{i + 1}</span>
              <div className='min-w-0 flex-1'>
                <p className='text-[14px] font-bold text-ink'>{h.title}</p>
                <p className='mt-0.5 text-[12.5px] text-muted'>
                  {h.evidence}{" "}
                  <button onClick={() => document.getElementById(h.anchor)?.scrollIntoView({ behavior: "smooth", block: "start" })} className='font-semibold text-accent-strong hover:underline'>
                    Lihat bukti
                  </button>
                </p>
              </div>
              <div className='flex lg:w-[360px]'>
                <ApplyButton kind={h.kind} title={h.title} evidence={h.evidence} change={h.change} />
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className='mt-2 text-[13px] text-muted'>Belum ada pola yang cukup kuat untuk diusulkan sebagai revisi SOP. Analisis yang masih menunggu data tercantum di bawah.</p>
      )}
    </section>
  )
}

function PromiseCard({ log }: { log: EventLog }) {
  const rows = servicePromise(log)
  const spec = log.promise!
  const worst = rows.find((r) => r.late) ?? rows[0]
  const scale = Math.max(...rows.map((r) => Math.max(r.medianDays, r.standardDays)), 1) * 1.15
  const num = (x: number) => String(x).replace(".", ",")
  return (
    <Card
      id='janji'
      kicker='JANJI WAKTU LAYANAN'
      title={worst?.late ? `${worst.value.charAt(0).toUpperCase()}${worst.value.slice(1)} melewati janji ${num(worst.standardDays)} hari kerja pada ${worst.late} dari ${worst.n} kasus` : "Semua jenis layanan selesai dalam janji waktunya"}
      sub={`Median hari kerja dari permohonan masuk sampai selesai, dibanding standar di ${spec.source}. Hari libur, akhir pekan, dan jam istirahat tidak dihitung.`}
    >
      <div className='flex flex-wrap gap-4 text-[11.5px] font-semibold text-muted'>
        <span className='flex items-center gap-1.5'><span className='h-2 w-2.5 rounded-[2px] bg-accent' />Median realisasi</span>
        <span className='flex items-center gap-1.5'><span className='h-3.5 w-[3px] rounded-[2px] bg-ink' />Standar layanan</span>
        <span className='flex items-center gap-1.5'><span className='h-2 w-2.5 rounded-[2px] bg-bad' />Melewati standar</span>
      </div>
      <div className='space-y-3.5'>
        {rows.map((r) => {
          const over = r.medianDays > r.standardDays
          return (
            <div key={r.value} className='flex items-center gap-3 text-[12.5px]'>
              <span className='w-24 shrink-0 sm:w-36'>
                <span className='block truncate font-bold text-ink'>{r.value}</span>
                <span className='font-mono text-[11px] text-muted'>{r.n} kasus selesai</span>
              </span>
              <span className='relative h-6 flex-1'>
                <span className='absolute top-2 left-0 h-2 w-full rounded-full bg-paper-2' />
                <span className={`absolute top-2 left-0 h-2 rounded-full ${over ? "bg-bad" : "bg-accent"}`} style={{ width: `${(r.medianDays / scale) * 100}%` }} />
                <span className='absolute top-0 h-6 w-[3px] rounded-[2px] bg-ink' style={{ left: `${(r.standardDays / scale) * 100}%` }} />
              </span>
              <span className='w-28 shrink-0 text-right sm:w-36'>
                <span className={`block font-mono text-[12px] font-bold ${over ? "text-bad" : "text-ink"}`}>{num(r.medianDays)} / {num(r.standardDays)} hari</span>
                <span className={`text-[11px] ${r.late ? "text-bad" : "text-muted"}`}>{r.late ? `${r.late} dari ${r.n} terlambat` : "semua tepat"}</span>
              </span>
            </div>
          )
        })}
      </div>
      {worst?.late ? (
        <Note tone='warn' icon={TriangleAlert}>
          Kasus terlambat: {worst.lateCases.slice(0, 8).join(", ")}{worst.lateCases.length > 8 ? "…" : ""}. Jangka waktu penyelesaian adalah komponen wajib standar pelayanan (UU 25/2009 Pasal 21 huruf d); lihat <a href='#/kepatuhan' className='font-bold underline'>Kepatuhan & Regulasi</a>.
        </Note>
      ) : null}
    </Card>
  )
}

const CARD_NAME: Record<CardId, string> = {
  promise: "Janji waktu layanan",
  queue: "Antre vs dikerjakan",
  formality: "Langkah formalitas",
  anomaly: "Keterlambatan per petugas",
  backtest: "Uji aturan pada kasus nyata",
  drift: "Pergeseran porsi jalur",
  rules: "Aturan keputusan tersirat",
  reasons: "Alasan dikembalikan",
  memory: "Memori institusional & konsistensi pemutus",
  advice: "Saran saat memutus",
}

function Locked({ a, ids }: { a: Analysis; ids: CardId[] }) {
  if (!ids.length) return null
  return (
    <section aria-label='Belum bisa dianalisis' className='space-y-3'>
      <h2 className='flex items-baseline gap-2 text-[16px] font-extrabold'>
        Belum bisa dianalisis <span className='text-[12px] font-normal text-muted'>terisi sendiri saat syaratnya terpenuhi</span>
      </h2>
      <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
        {ids.map((id) => {
          const n = a.needs[id]
          return (
            <div key={id} className='flex flex-col gap-2 rounded-[16px] border border-rule bg-paper-2 p-4'>
              <span className='flex items-center gap-2 text-[12.5px] font-extrabold text-ink'>
                <Lock size={14} className='text-muted' aria-hidden='true' /> {CARD_NAME[id]}
              </span>
              <span className='text-[11.5px] leading-relaxed text-muted'>{n.hint}</span>
              <span className='h-1.5 rounded-full bg-rule'>
                <span className='block h-1.5 rounded-full bg-accent' style={{ width: `${Math.min(100, (n.have / n.need) * 100)}%` }} />
              </span>
              <span className='font-mono text-[10.5px] font-semibold text-ink-2'>
                {n.have} / {n.need} {n.unit}
              </span>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function AkStrip() {
  const ak = useAk()
  if (!ak.connected) return null
  const href = ak.status?.baseUrl && ak.status?.tenant ? `${ak.status.baseUrl}/${ak.status.tenant}/app` : undefined
  return (
    <section aria-label='Dari AlurKerja' className='panel flex flex-col gap-3 p-[22px] lg:flex-row lg:items-center'>
      <div className='min-w-0 flex-1 space-y-1'>
        <p className='font-mono text-[11px] tracking-[0.12em] text-accent'>DARI ALURKERJA</p>
        <p className='text-[13px] leading-relaxed text-ink-2'>
          Throughput, Net Flow, Rework Rate, tugas tanpa pemegang, dan kinerja per petugas sudah tersedia di AlurKerja (Analytics → Process Mining → Process Overview, dan KPI → Individual Performance). FlowForge tidak menggandakannya; halaman ini menjelaskan <b>kenapa</b> angka itu terjadi dan apa yang bisa diubah di SOP.
        </p>
      </div>
      {href && (
        <a href={href} target='_blank' rel='noreferrer' className='btn btn-line shrink-0'>
          <ExternalLink size={15} aria-hidden='true' /> Buka Process Overview
        </a>
      )}
    </section>
  )
}

export default function Intelligence() {
  const log = useInsightLog()
  const a = analysisOf(log)
  const ak = useAk()
  const lib = useSops(ak.connected)
  const base = log.name.split(" · ")[0].trim().toLowerCase()
  const sopId = lib.items.find((x) => (log.key && x.deployed?.processKey === log.key) || humanTitle(x.title).toLowerCase() === base)?.id ?? null
  const target: ApplyTarget = { sopId, sops: lib.items, source: `${log.name} · ${a.cases} kasus`, connected: ak.connected, real: log.source === "alurkerja" || log.source === "csv" }
  const [errors, setErrors] = useState<string[] | null>(null)
  const pick = a.domain
  const order = domainById(pick).focus
  const ready = order.filter((id) => a.needs[id].ok)
  const locked = order.filter((id) => !a.needs[id].ok)
  const card = (id: CardId) => {
    switch (id) {
      case "promise": return <PromiseCard log={log} />
      case "queue": return <QueueCard a={a} log={log} />
      case "formality": return <FormalityCard a={a} />
      case "anomaly": return <AnomalyCard a={a} log={log} />
      case "backtest": return <BacktestCard a={a} log={log} />
      case "drift": return <DriftCard a={a} log={log} />
      case "rules": return <RulesCard a={a} log={log} />
      case "reasons": return <ReasonsCard a={a} log={log} />
      case "memory": return <MemoryCard a={a} log={log} />
      case "advice": return <AdviceCard a={a} log={log} />
    }
  }
  useEffect(() => {
    const focus = new URLSearchParams(
      window.location.hash.split("?")[1] ?? "",
    ).get("fokus")
    if (focus)
      setTimeout(
        () =>
          document
            .getElementById(focus)
            ?.scrollIntoView({ behavior: "smooth", block: "start" }),
        60,
      )
  }, [])
  return (
    <AppShell active='intel'>
      <PageHeader
        title='Intelijen Keputusan'
        subtitle='Cara petugas benar-benar memutus, dibandingkan dengan SOP. Temuan yang kuat bisa langsung diterapkan sebagai usulan revisi di Antrean keputusan SOP.'
      />
      <ApplyCtx.Provider value={target}>
      <SourceBar log={log} onError={setErrors} />
      {errors && (
        <div
          role='alert'
          className='mb-5 space-y-1 rounded-[14px] bg-bad-soft px-4 py-3 text-[13px] text-bad-ink'
        >
          <p className='flex items-center gap-2 font-bold'>
            <TriangleAlert size={15} aria-hidden='true' /> Event log tidak bisa
            dibaca
          </p>
          {errors.map((e) => (
            <p key={e}>{e}</p>
          ))}
          <p className='text-[12px]'>
            Kolom wajib: case_id, activity, resource, start, end. Opsional:
            outcome, note, sla_jam, dan kolom atribut kasus lain.
          </p>
        </div>
      )}
      <Summary a={a} items={highlights(a, log, ready)} />
      <Kpis a={a} log={log} />
      <div className='space-y-5'>
        <div>
          <h2 className='text-[18px] font-extrabold'>Bukti per analisis</h2>
          <p className='text-[12.5px] text-muted'>
            Urutan disesuaikan dengan jenis proses ({domainById(pick).name}). Hanya analisis yang datanya cukup yang ditampilkan; semua angka bisa ditelusuri ke kasusnya.
          </p>
        </div>
        <div className='grid gap-5 xl:grid-cols-2'>
          {ready.map((id) => (
            <div key={id} className={`min-w-0 ${id === "anomaly" || id === "memory" || id === "promise" ? "xl:col-span-2" : ""}`}>
              {card(id)}
            </div>
          ))}
        </div>
        <Locked a={a} ids={locked} />
        <AkStrip />
      </div>
      </ApplyCtx.Provider>
    </AppShell>
  )
}

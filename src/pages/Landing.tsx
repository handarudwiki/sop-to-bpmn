import {
  Archive,
  ArrowRight,
  Bookmark,
  Bug,
  CircleCheck,
  Cog,
  FileCode,
  FileUp,
  FlaskConical,
  FolderKanban,
  GitBranch,
  History,
  KeyRound,
  Landmark,
  LayoutPanelTop,
  Lightbulb,
  ListChecks,
  Microscope,
  PlayCircle,
  Repeat,
  Rocket,
  Send,
  ShieldCheck,
  Table2,
  Timer,
  Users,
  Workflow,
} from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { describe } from '@shared/insight'
import { LogoMark } from '../components/Chrome'
import { sampleLog } from '../data/sampleLog'
import { useAk } from '../lib/ak'
import { analyze } from '../lib/insights'

const NAV = [
  ['#fitur', 'Fitur'],
  ['#cara-kerja', 'Cara kerja'],
  ['#intelijen', 'Intelijen Keputusan'],
  ['#integrasi', 'Integrasi'],
]

const STANDARDS: [typeof Cog, string][] = [
  [Cog, 'Camunda 7'],
  [Workflow, 'BPMN 2.0 + DI'],
  [Table2, 'DMN 1.3'],
  [Landmark, 'SOP AP · PermenPAN-RB 35/2012'],
  [KeyRound, 'OIDC + PKCE'],
]

const PROBLEMS: [typeof Timer, string, string][] = [
  [Timer, 'Konversi manual makan waktu', 'Tim lebih lama berdiskusi soal BPMN daripada membangun aplikasinya.'],
  [Bug, 'Lolos linter belum tentu jalan', 'Penerima tugas, form, dan referensi pesan sering baru ketahuan salah saat deploy.'],
  [Archive, 'Log menumpuk tanpa jadi pelajaran', 'Keputusan harian tidak pernah dievaluasi, jadi SOP tidak ikut membaik.'],
]

const GATES: [string, string, 'ok' | 'warn'][] = [
  ['Kontrak deploy', 'Lane cocok dengan jabatan di struktur organisasi', 'ok'],
  ['Logika alur', 'Semua jalur berakhir', 'ok'],
  ['Kendali', 'Pemisahan tugas · data pribadi', 'warn'],
  ['Kepatuhan', 'Langkah dipetakan ke pasal regulasi', 'ok'],
  ['Efisiensi SOP', 'Langkah ganda dan serah terima berlebih', 'ok'],
  ['Skenario uji', 'Setiap cabang punya jalur uji', 'ok'],
]

const SHIP = ['Ambil struktur organisasi untuk lane', 'Siapkan berkas di Drive', 'Unggah BPMN dan dokumentasi sumber', 'Uji baca balik dengan Reading Guide', 'Deploy ke TEST', 'Atur izin mulai dan kategori', 'Jalankan satu instance uji']

const STEPS: [typeof FileUp, string, string][] = [
  [FileUp, 'Unggah SOP', 'PDF, DOCX, atau teks. Dokumen berisi banyak prosedur dipisah otomatis.'],
  [ListChecks, 'Tinjau', 'Empat gerbang memeriksa kontrak, logika, kendali, dan skenario uji. Celah jadi pertanyaan.'],
  [Rocket, 'Kirim', 'BPMN di-deploy ke TEST, izin diatur, dan satu instance uji dijalankan.'],
  [Lightbulb, 'Belajar dari log', 'Keputusan harian dianalisis menjadi saran dan usulan revisi SOP.'],
]

const INTEL: [typeof GitBranch, string, string][] = [
  [GitBranch, 'Aturan nyata vs SOP', 'Kriteria yang selalu dipakai petugas tetapi belum tertulis, siap jadi tabel DMN.'],
  [Microscope, 'Akar masalah, bukan kambing hitam', 'Anomali beban dijelaskan sampai penyebab strukturnya, lalu perubahan BPMN diusulkan.'],
  [FlaskConical, 'Uji aturan pada kasus nyata', 'Aturan baru diputus ulang pada ratusan kasus lama dan dibandingkan dengan keputusan aslinya.'],
  [Bookmark, 'Memori institusional', 'Aturan yang hanya diketahui pejabat lama disimpan sebelum pensiun atau mutasi.'],
]

const WAYS: [typeof KeyRound, string, string, string][] = [
  [KeyRound, 'Masuk dengan akun AlurKerja', 'SSO OIDC + PKCE. Struktur organisasi dan jabatan langsung dipakai untuk lane dan penerima tugas.', 'Sudah diuji'],
  [Send, 'Kirim lewat API', 'Unggah ke Drive, uji baca balik Reading Guide, deploy TEST, atur izin mulai, dan jalankan instance uji.', '7/7 langkah diuji'],
  [LayoutPanelTop, 'Tampil di dalam AlurKerja', 'FlowForge terpasang sebagai External Page, atau dipaketkan sebagai addon ZIP untuk Addon Store.', 'External Page diuji'],
  [History, 'Membaca riwayat proses', 'Proses yang sudah berjalan menjadi bahan Intelijen Keputusan. Statistik instance memakai akses admin.', 'Daftar proses diuji'],
]

const PROOF: [string, string][] = [
  ['0', 'error linter BPMN pada SOP contoh'],
  ['7/7', 'langkah deploy berjalan otomatis'],
  ['46', 'prosedur terbaca dari satu dokumen'],
  ['100%', 'elemen tertelusur ke kalimat SOP'],
]

function Kicker({ children, dark }: { children: ReactNode; dark?: boolean }) {
  return <p className={`font-mono text-[11.5px] tracking-[0.16em] ${dark ? 'text-[#8F9BD0]' : 'text-accent'}`}>{children}</p>
}

function Shot({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  return <img src={src} alt={alt} loading="lazy" decoding="async" className={`block w-full object-cover object-left-top ${className}`} />
}

function IntelPreview() {
  const a = useMemo(() => analyze(sampleLog()), [])
  const rule = a.rules[0]
  const an = a.anomaly
  return (
    <div className="space-y-4">
      {rule && (
        <div className="rounded-[16px] border border-white/10 bg-white/[0.06] p-5 backdrop-blur">
          <p className="font-mono text-[10.5px] tracking-[0.12em] text-[#8F9BD0]">DITEMUKAN DARI {rule.support} KASUS</p>
          <p className="mt-2 font-mono text-[14px] leading-relaxed text-white">
            JIKA {rule.conditions.map(describe).join(' DAN ')}
            <br />
            MAKA {a.decision?.toLowerCase()} → {rule.outcome}
          </p>
          <div className="mt-3 flex items-center gap-3">
            <span className="h-1.5 flex-1 rounded-full bg-white/10">
              <span className="block h-1.5 rounded-full bg-[oklch(78%_0.14_160)]" style={{ width: `${Math.round(rule.confidence * 100)}%` }} />
            </span>
            <span className="font-mono text-[11.5px] text-[oklch(82%_0.12_160)]">{Math.round(rule.confidence * 100)}% konsisten</span>
          </div>
          {!rule.inSop && <p className="mt-2 text-[11.5px] text-white/60">Belum tertulis di SOP.</p>}
        </div>
      )}
      {an && (
        <div className="rounded-[16px] bg-surface p-5 text-ink shadow-[0_24px_60px_-28px_rgba(0,0,0,0.6)]">
          <p className="flex items-center justify-between gap-3 text-[13px] font-bold">
            <span className="flex items-center gap-2">
              <Users size={15} className="text-accent" aria-hidden="true" /> Anomali beban
            </span>
            <span className="font-mono text-[10.5px] font-medium text-muted">{a.cases} kasus</span>
          </p>
          <div className="mt-3 rounded-[12px] bg-accent-soft px-4 py-3">
            <p className="text-[14px] font-extrabold text-accent-strong">
              {an.resource} menanggung {an.late} dari {an.totalLate} keterlambatan
            </p>
            {an.cause && <p className="mt-1 text-[12.5px] text-ink-2">Pola: {an.cause.label}. Bukan soal orangnya, tetapi pembagian tugasnya.</p>}
          </div>
          <p className="mt-3 text-[11.5px] text-muted">Dihitung langsung dari event log contoh di browser ini.</p>
        </div>
      )}
    </div>
  )
}

export default function Landing() {
  const ak = useAk()
  const start = ak.connected ? '#/dashboard' : '#/masuk'

  return (
    <div className="min-h-screen bg-white text-ink">
      <header className="sticky top-0 z-30 border-b border-transparent bg-white/80 backdrop-blur-md">
        <nav className="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-4 py-4 sm:px-6" aria-label="Utama">
          <a href="#/" className="flex items-center gap-2.5" aria-label="FlowForge, beranda">
            <LogoMark size={36} />
            <span className="text-[19px] font-extrabold tracking-[-0.02em]">FlowForge</span>
          </a>
          <div className="hidden items-center gap-8 lg:flex">
            {NAV.map(([href, label]) => (
              <a key={href} href={href} className="text-[14px] font-medium text-ink-2 hover:text-ink">
                {label}
              </a>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <a href="#/workspace/sop-ap" className="btn btn-line hidden sm:inline-flex">
              Coba demo
            </a>
            <a href={start} className="btn bg-ink text-white hover:bg-graphite">
              {ak.connected ? 'Buka dashboard' : 'Masuk'} <ArrowRight size={15} aria-hidden="true" />
            </a>
          </div>
        </nav>
      </header>

      <main>
        <section className="relative overflow-hidden bg-[radial-gradient(60%_50%_at_85%_0%,oklch(93%_0.04_270),transparent),radial-gradient(40%_40%_at_10%_40%,oklch(95%_0.03_300),transparent)]">
          <div className="mx-auto flex max-w-[1200px] flex-col items-center px-4 pt-14 text-center sm:px-6 sm:pt-20">
            <span className="flex items-center gap-2 rounded-full border border-rule bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-ink-2">
              <span className="h-2 w-2 rounded-full bg-ok" aria-hidden="true" /> Dari dokumen SOP ke proses yang berjalan · dibantu AI
            </span>
            <h1 className="mt-6 max-w-[980px] text-[40px] leading-[1.04] font-extrabold tracking-[-0.045em] text-balance sm:text-[56px] lg:text-[68px]">SOP yang selama ini hanya dibaca, kini menjadi proses yang berjalan.</h1>
            <p className="mt-6 max-w-[720px] text-[16px] leading-relaxed text-ink-2 sm:text-[18px]">
              FlowForge membaca dokumen SOP, menyusun BPMN yang lolos linter dan deploy, lalu belajar dari log proses untuk menyarankan keputusan yang lebih konsisten.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <a href={start} className="btn btn-accent px-6 py-3.5 text-[15px]">
                Mulai sekarang <ArrowRight size={16} aria-hidden="true" />
              </a>
              <a href="#/workspace/sop-ap" className="btn btn-line px-6 py-3.5 text-[15px]">
                <PlayCircle size={17} className="text-accent" aria-hidden="true" /> Coba SOP contoh
              </a>
            </div>
            <ul className="mt-7 flex flex-wrap justify-center gap-x-6 gap-y-2 text-[13.5px] text-ink-2">
              {['0 error linter pada SOP contoh', 'Deploy TEST tanpa edit manual', '100% elemen tertelusur ke SOP'].map((t) => (
                <li key={t} className="flex items-center gap-2">
                  <CircleCheck size={16} className="text-ok" aria-hidden="true" /> {t}
                </li>
              ))}
            </ul>
            <div className="mt-12 w-full max-w-[1120px] overflow-hidden rounded-t-[20px] border border-b-0 border-rule bg-white shadow-[0_40px_80px_-40px_oklch(40%_0.1_270/0.45)]">
              <div className="flex items-center gap-2 border-b border-rule px-4 py-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#FF5F57]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#FEBC2E]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#28C840]" />
                <span className="mx-auto rounded-[6px] border border-rule px-3 py-0.5 font-mono text-[11px] text-muted">flowforge · dashboard</span>
              </div>
              <Shot src="/landing/dashboard.webp" alt="Dashboard FlowForge: SOP siap deploy, status gerbang, dan saran keputusan dari log" className="aspect-[1440/720]" />
            </div>
          </div>
        </section>

        <div className="border-y border-rule bg-white">
          <ul className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-center gap-x-8 gap-y-3 px-4 py-5 text-[13.5px] font-semibold text-ink-2 sm:px-6">
            <li className="font-normal text-muted">Mengikuti standar</li>
            {STANDARDS.map(([Icon, t]) => (
              <li key={t} className="flex items-center gap-2">
                <Icon size={16} className="text-muted" aria-hidden="true" /> {t}
              </li>
            ))}
          </ul>
        </div>

        <section className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 sm:py-24">
          <Kicker>MASALAHNYA</Kicker>
          <div className="mt-3 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-end">
            <h2 className="text-[32px] leading-[1.08] font-extrabold tracking-[-0.035em] sm:text-[44px]">Bukan menggambar BPMN, tetapi memastikan BPMN itu benar dan terus membaik.</h2>
            <p className="text-[16px] leading-relaxed text-ink-2">Seorang calon klien datang dengan 1.000 SOP. Menggambar ulang satu per satu tidak realistis, dan diagram yang terlihat rapi belum tentu bisa di-deploy.</p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {PROBLEMS.map(([Icon, t, d], i) => (
              <div key={t} className="rounded-[20px] bg-canvas p-7">
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-[12px] border border-rule bg-white">
                    <Icon size={19} className="text-accent" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-[12px] text-faint">0{i + 1}</span>
                </div>
                <h3 className="mt-6 text-[19px] font-extrabold tracking-[-0.01em]">{t}</h3>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-ink-2">{d}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="fitur" className="scroll-mt-16 bg-canvas py-20 sm:py-24">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
            <div className="text-center">
              <Kicker>SATU ALUR KERJA, EMPAT MENU</Kicker>
              <h2 className="mt-3 text-[32px] leading-[1.08] font-extrabold tracking-[-0.035em] sm:text-[44px]">Dari dokumen sampai keputusan yang lebih baik</h2>
              <p className="mx-auto mt-4 max-w-[680px] text-[16px] leading-relaxed text-ink-2">Setiap langkah bisa ditelusuri ke kalimat SOP sumbernya, jadi pemilik proses tahu persis dari mana sebuah elemen atau saran berasal.</p>
            </div>
            <div className="mt-12 grid gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
              <article className="flex flex-col overflow-hidden rounded-[24px] border border-rule bg-white">
                <div className="p-8 pb-6">
                  <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-accent-soft">
                    <FolderKanban size={19} className="text-accent" aria-hidden="true" />
                  </span>
                  <h3 className="mt-5 text-[22px] font-extrabold tracking-[-0.02em]">SOP Perusahaan</h3>
                  <p className="mt-2 max-w-[560px] text-[15px] leading-relaxed text-ink-2">Unggah satu PDF berisi puluhan prosedur. FlowForge memisahkannya, membaca tabel SOP AP, lalu memproses satu per satu.</p>
                </div>
                <div className="mx-8 mt-auto overflow-hidden rounded-t-[14px] border border-b-0 border-rule">
                  <Shot src="/landing/sop.webp" alt="Halaman SOP Perusahaan dengan antrean batch dan status gerbang tiap SOP" className="aspect-[16/7]" />
                </div>
              </article>
              <article className="rounded-[24px] border border-rule bg-white p-8">
                <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-accent-soft">
                  <ShieldCheck size={19} className="text-accent" aria-hidden="true" />
                </span>
                <h3 className="mt-5 text-[22px] font-extrabold tracking-[-0.02em]">Review dengan empat gerbang</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-2">Celah di SOP menjadi pertanyaan untuk pemilik proses, bukan tebakan AI.</p>
                <ul className="mt-5 space-y-2.5">
                  {GATES.map(([t, d, s]) => (
                    <li key={t} className="flex items-center gap-3 rounded-[14px] bg-canvas px-4 py-3">
                      <CircleCheck size={18} className={s === 'ok' ? 'text-ok' : 'text-warn'} aria-hidden="true" />
                      <span>
                        <span className="block text-[14px] font-bold">{t}</span>
                        <span className="block text-[12.5px] text-muted">{d}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            </div>
            <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.65fr)]">
              <article className="rounded-[24px] border border-rule bg-white p-8">
                <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-accent-soft">
                  <Send size={19} className="text-accent" aria-hidden="true" />
                </span>
                <h3 className="mt-5 text-[22px] font-extrabold tracking-[-0.02em]">Kirim dan deploy</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-2">Tujuh langkah yang biasanya dikerjakan manual berjalan dari satu tombol, lengkap dengan instance uji.</p>
                <ul className="mt-5 space-y-2.5">
                  {SHIP.map((t) => (
                    <li key={t} className="flex items-center gap-3 text-[14px] text-ink-2">
                      <CircleCheck size={17} className="shrink-0 text-ok" aria-hidden="true" /> {t}
                    </li>
                  ))}
                </ul>
              </article>
              <article className="flex flex-col overflow-hidden rounded-[24px] bg-[linear-gradient(160deg,oklch(27%_0.08_270),oklch(17%_0.04_270))] text-white">
                <div className="p-8 pb-6">
                  <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-white/10">
                    <Lightbulb size={19} aria-hidden="true" />
                  </span>
                  <h3 className="mt-5 text-[22px] font-extrabold tracking-[-0.02em] text-white">Intelijen Keputusan</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-white/75">Log proses diolah menjadi aturan tersirat, akar masalah, uji aturan pada kasus nyata, dan saran saat petugas memutus.</p>
                </div>
                <div className="mx-8 mt-auto overflow-hidden rounded-t-[14px]">
                  <Shot src="/landing/intel.webp" alt="Halaman Intelijen Keputusan dengan aturan tersirat dan anomali beban" className="aspect-[16/10]" />
                </div>
              </article>
            </div>
          </div>
        </section>

        <section id="cara-kerja" className="mx-auto max-w-[1200px] scroll-mt-16 px-4 py-20 sm:px-6 sm:py-24">
          <Kicker>CARA KERJA</Kicker>
          <div className="mt-3 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-end">
            <h2 className="text-[32px] leading-[1.08] font-extrabold tracking-[-0.035em] sm:text-[44px]">Empat langkah dalam satu siklus yang terus membaik</h2>
            <p className="text-[16px] leading-relaxed text-ink-2">AI menyusun rancangan. Validator, compiler, dan empat gerbang yang memastikan hasilnya benar sebelum dikirim.</p>
          </div>
          <ol className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([Icon, t, d], i) => {
              const last = i === STEPS.length - 1
              return (
                <li key={t} className={`rounded-[20px] border p-6 ${last ? 'border-accent-soft bg-accent-soft' : 'border-rule bg-white'}`}>
                  <div className="flex items-center justify-between">
                    <span className={`flex h-11 w-11 items-center justify-center rounded-[12px] ${last ? 'bg-accent text-white' : 'bg-accent-soft text-accent'}`}>
                      <Icon size={19} aria-hidden="true" />
                    </span>
                    <span className="font-mono text-[26px] text-rule-2">0{i + 1}</span>
                  </div>
                  <h3 className="mt-5 text-[18px] font-extrabold">{t}</h3>
                  <p className="mt-2 text-[14px] leading-relaxed text-ink-2">{d}</p>
                </li>
              )
            })}
          </ol>
          <p className="mt-6 inline-flex items-center gap-2.5 rounded-full bg-canvas px-4 py-2.5 text-[13.5px] font-semibold text-ink-2">
            <Repeat size={16} className="shrink-0 text-accent" aria-hidden="true" /> Usulan revisi dari langkah 04 kembali ke langkah 01, jadi SOP ikut membaik setiap siklus.
          </p>
        </section>

        <section id="intelijen" className="scroll-mt-16 bg-[radial-gradient(50%_60%_at_75%_20%,oklch(38%_0.12_268),transparent),linear-gradient(180deg,oklch(25%_0.08_270),oklch(15%_0.04_270))] py-20 text-white sm:py-24">
          <div className="mx-auto grid max-w-[1200px] gap-12 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-center">
            <div>
              <Kicker dark>INTELIJEN KEPUTUSAN</Kicker>
              <h2 className="mt-3 text-[32px] leading-[1.08] font-extrabold tracking-[-0.035em] text-white sm:text-[44px]">Setiap keputusan meninggalkan jejak. FlowForge mengubahnya jadi pengetahuan.</h2>
              <p className="mt-5 text-[16px] leading-relaxed text-white/75">Dashboard proses menunjukkan langkah mana yang lambat. FlowForge menjawab pertanyaan berikutnya: keputusan apa yang diambil, kenapa, dan apakah konsisten.</p>
              <ul className="mt-8 space-y-5">
                {INTEL.map(([Icon, t, d]) => (
                  <li key={t} className="flex gap-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] bg-white/10">
                      <Icon size={17} aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-[16px] font-bold">{t}</span>
                      <span className="mt-1 block text-[14px] leading-relaxed text-white/70">{d}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <a href="#/intelijen" className="btn mt-8 bg-white text-ink hover:bg-white/90">
                Buka Intelijen Keputusan <ArrowRight size={15} aria-hidden="true" />
              </a>
            </div>
            <IntelPreview />
          </div>
        </section>

        <section id="integrasi" className="scroll-mt-16 bg-canvas py-20 sm:py-24">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
            <div className="text-center">
              <Kicker>INTEGRASI</Kicker>
              <h2 className="mt-3 text-[32px] leading-[1.08] font-extrabold tracking-[-0.035em] sm:text-[44px]">Terhubung dengan AlurKerja dalam empat cara</h2>
              <p className="mx-auto mt-4 max-w-[680px] text-[16px] leading-relaxed text-ink-2">Semua lewat jalur resmi AlurKerja: login, API, dan halaman eksternal. Tidak ada perubahan kode di sisi AlurKerja.</p>
            </div>
            <ol className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {WAYS.map(([Icon, t, d, proof], i) => (
                <li key={t} className="flex flex-col rounded-[20px] border border-rule bg-white p-6">
                  <div className="flex items-center justify-between">
                    <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-accent-soft">
                      <Icon size={19} className="text-accent" aria-hidden="true" />
                    </span>
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink font-mono text-[12px] font-semibold text-white">{i + 1}</span>
                  </div>
                  <h3 className="mt-5 text-[18px] leading-snug font-extrabold">{t}</h3>
                  <p className="mt-2 mb-5 text-[14px] leading-relaxed text-ink-2">{d}</p>
                  <span className="mt-auto inline-flex w-fit items-center gap-1.5 rounded-full bg-ok-soft px-3 py-1 text-[12px] font-bold text-ok">
                    <CircleCheck size={13} aria-hidden="true" /> {proof}
                  </span>
                </li>
              ))}
            </ol>
            <p className="mt-6 flex items-start gap-3 rounded-[16px] border border-rule bg-white px-5 py-4 text-[14px] text-ink-2">
              <FileCode size={18} className="mt-px shrink-0 text-accent" aria-hidden="true" /> Belum memakai AlurKerja? Unduh BPMN 2.0 standar beserta paket bukti, lalu buka di modeler berbasis Camunda.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6" aria-label="Bukti">
          <dl className="grid grid-cols-2 gap-y-8 lg:grid-cols-4">
            {PROOF.map(([v, l], i) => (
              <div key={l} className={`px-6 ${i ? 'lg:border-l lg:border-rule' : ''} ${i % 2 ? 'border-l border-rule lg:border-l' : ''}`}>
                <dd className={`text-[44px] leading-none font-extrabold tracking-[-0.04em] sm:text-[56px] ${i === 0 ? 'text-accent' : ''}`}>{v}</dd>
                <dt className="mt-3 text-[14px] text-ink-2">{l}</dt>
              </div>
            ))}
          </dl>
          <div className="mt-16 flex flex-col gap-8 overflow-hidden rounded-[28px] bg-[radial-gradient(60%_80%_at_90%_10%,oklch(70%_0.12_290/0.5),transparent),linear-gradient(135deg,oklch(56%_0.2_266),oklch(40%_0.15_272))] px-8 py-12 text-white sm:px-14 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-[640px]">
              <h2 className="text-[30px] leading-[1.1] font-extrabold tracking-[-0.035em] text-white sm:text-[40px]">Mulai dari SOP yang sudah Anda punya.</h2>
              <p className="mt-4 text-[16px] leading-relaxed text-white/80">Unggah satu dokumen, lihat draf BPMN beserta pertanyaan konfirmasinya dalam hitungan menit.</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <a href={start} className="btn bg-white px-6 py-3.5 text-[15px] text-accent-strong hover:bg-white/90">
                Mulai sekarang <ArrowRight size={16} aria-hidden="true" />
              </a>
              <a href="#/workspace/sop-ap" className="btn border border-white/40 px-6 py-3.5 text-[15px] text-white hover:bg-white/10">
                Coba SOP contoh
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-rule">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="flex items-center gap-3 text-[13.5px] text-ink-2">
            <LogoMark size={32} /> FlowForge · Dokumen SOP menjadi proses yang berjalan dan terus membaik.
          </p>
          <p className="font-mono text-[11px] tracking-[0.12em] text-muted">ANGEL INNOVATION HACKATHON 2026 · TOPIK 1 & 2</p>
        </div>
      </footer>
    </div>
  )
}

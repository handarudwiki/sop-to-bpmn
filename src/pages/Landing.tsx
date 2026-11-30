import { motion } from 'motion/react'
import {
  ArrowRight,
  Braces,
  CircleCheck,
  FileText,
  FlaskConical,
  GitBranch,
  HelpCircle,
  LayoutGrid,
  ListChecks,
  Lock,
  Package,
  Route,
  Scale,
  ShieldCheck,
  Sparkles,
  Table2,
  Upload,
  UsersRound,
  Workflow,
} from 'lucide-react'
import BlurText from '../components/rb/BlurText'
import SpotlightCard from '../components/rb/SpotlightCard'
import HeroShowcase from '../components/HeroShowcase'
import TraceHero from '../components/TraceHero'

const ease = [0.16, 1, 0.3, 1] as const
const reveal = {
  initial: { opacity: 0, y: 14 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-60px' },
  transition: { duration: 0.7, ease },
}

const H2 = 'serif mt-4 text-[clamp(2.1rem,2.8vw+0.8rem,3.4rem)] leading-[1.06] tracking-[-0.03em]'

const PROOF = [
  { value: '0', label: 'error linter Studio pada SOP contoh' },
  { value: 'TEST', label: 'deploy berhasil tanpa edit manual di modeler' },
  { value: '100%', label: 'elemen tertelusur ke kalimat sumber' },
]

const GATES = [
  {
    icon: ShieldCheck,
    title: 'Kontrak AlurKerja',
    body: 'Penugasan per jabatan, form di setiap tugas, SLA dari kolom Waktu, dan messageRef yang diminta engine. Lolos linter belum tentu lolos deploy.',
    sample: 'candidateGroups="3" · slaDuration="PT15M"',
  },
  {
    icon: Route,
    title: 'Logika alur',
    body: 'Setiap jalur harus berakhir. Cabang yang tidak dijelaskan SOP menahan pengiriman sampai pemilik proses menjawab.',
    sample: '“tidak” → ?  ·  memblokir deploy',
  },
  {
    icon: UsersRound,
    title: 'Kendali',
    body: 'Pemisahan tugas mengacu SEOJK 35/2017, POJK 12/2024, dan PP 60/2008. Data pribadi di form dipetakan menurut UU 27/2022 Pasal 4.',
    sample: 'S09 · penilai sekaligus pemutus kredit',
  },
  {
    icon: FlaskConical,
    title: 'Skenario uji',
    body: 'Satu skenario per jalur, dengan data uji dan kalimat SOP sebagai acuan hasil. Melengkapi Generate Test Suite AlurKerja.',
    sample: 'J2 · revisi · berkas_lengkap = tidak',
  },
]

const PIPELINE = [
  { icon: FileText, title: 'Baca dokumen', body: 'Prosa atau tabel SOP AP dipecah jadi kalimat bernomor sebagai jangkar jejak.' },
  { icon: Workflow, title: 'Susun kerangka proses', body: 'Tabel SOP AP langsung jadi kerangka dari kolom Pelaksana; prosa dibaca AI. Hasilnya aktor, tugas, cabang, dan form.' },
  { icon: HelpCircle, title: 'Tanya, bukan tebak', body: 'Cabang tanpa akhir dan penyetuju yang tak disebut menjadi pertanyaan.' },
  { icon: GitBranch, title: 'Petakan jabatan', body: 'Aktor dicocokkan ke Struktur Organisasi, termasuk singkatan.' },
  { icon: ListChecks, title: 'Empat gerbang', body: 'Kontrak, logika, kendali, dan skenario uji diperiksa oleh kode, bukan ditebak model.' },
  { icon: Upload, title: 'BPMN + paket bukti', body: 'BPMN dalam format AlurKerja, matriks jejak, dan log keputusan bersidik jari.' },
]

export default function Landing() {
  return (
    <main className="-mt-[68px]">
      <section className="relative overflow-hidden pt-36 pb-24 sm:pt-44">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[760px] overflow-hidden" aria-hidden="true">
          <div className="aurora-blob aurora-a" />
          <div className="aurora-blob aurora-b" />
          <div className="aurora-blob aurora-c" />
        </div>
        <div className="bg-grid pointer-events-none absolute inset-x-0 top-0 h-[720px] opacity-70" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-x-0 top-[420px] h-[300px] bg-gradient-to-b from-transparent to-paper" aria-hidden="true" />

        <div className="relative mx-auto max-w-[1200px] px-4 text-center sm:px-6">
          <motion.a
            href="#gerbang"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease }}
            className="inline-flex items-center gap-2 rounded-full border border-rule bg-surface/80 py-1.5 pr-3 pl-1.5 text-[13px] text-ink-2 shadow-soft backdrop-blur-md hover:border-accent-line"
          >
            <span className="flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 text-[11.5px] font-medium text-accent-ink">
              <Sparkles size={12} aria-hidden="true" /> Topik 1
            </span>
            AI-Powered SOP to Executable Business Process
            <ArrowRight size={13} className="text-muted" aria-hidden="true" />
          </motion.a>

          <h1 className="serif mx-auto mt-8 max-w-[16ch] text-[clamp(2.7rem,5.4vw+0.6rem,5.4rem)] leading-[1.02] tracking-[-0.035em] text-ink">
            <BlurText text="SOP ditempa menjadi proses yang" animateBy="words" delay={60} trigger="load" className="justify-center" />
            <span className="relative inline-block text-accent">
              <BlurText text="siap dijalankan." animateBy="words" delay={60} trigger="load" className="justify-center" />
              <motion.svg viewBox="0 0 300 14" preserveAspectRatio="none" className="absolute -bottom-1 left-0 h-3 w-full overflow-visible" aria-hidden="true">
                <motion.path
                  d="M4 9 C 80 3, 200 3, 296 8"
                  fill="none"
                  className="stroke-accent-line"
                  strokeWidth="3"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.9, ease, delay: 0.9 }}
                />
              </motion.svg>
            </span>
          </h1>

          <motion.p
            className="mx-auto mt-7 max-w-[42rem] text-[17.5px] leading-relaxed text-ink-2"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease, delay: 0.55 }}
          >
            FlowForge membaca dokumen SOP, prosa maupun tabel SOP AP, lalu menyusun BPMN untuk AlurKerja. Setiap elemen menunjuk kalimat sumbernya, celah SOP menjadi
            pertanyaan, dan empat gerbang memeriksa hasilnya sebelum dikirim.
          </motion.p>

          <motion.div
            className="mt-9 flex flex-wrap items-center justify-center gap-3"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease, delay: 0.7 }}
          >
            <a href="#/portofolio" className="btn btn-primary px-5 py-3.5 text-[15px]">
              <LayoutGrid size={16} aria-hidden="true" /> Buka portofolio
            </a>
            <a href="#/workspace" className="btn btn-ghost px-5 py-3.5 text-[15px]">
              <Upload size={16} aria-hidden="true" /> Unggah SOP contoh
            </a>
          </motion.div>
          <motion.p
            className="mt-4 font-mono text-[11.5px] text-muted"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.7, ease, delay: 0.85 }}
          >
            Prototipe · dua SOP contoh · gerbang dihitung langsung di browser
          </motion.p>
        </div>

        <motion.div className="relative mt-16 px-4 sm:px-6" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, ease, delay: 0.5 }}>
          <HeroShowcase />
        </motion.div>
      </section>

      <section className="border-y border-rule bg-surface/60">
        <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center">
          <div>
            <p className="mono-label text-faint">Diuji di AlurKerja lokal · 30 Nov 2026</p>
            <dl className="mt-4 grid grid-cols-3 gap-6">
              {PROOF.map((p) => (
                <div key={p.label}>
                  <dd className="text-[30px] leading-none font-semibold tracking-[-0.02em] text-ink">{p.value}</dd>
                  <dt className="mt-2 text-[13px] leading-snug text-muted">{p.label}</dt>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <p className="mono-label text-faint">Dirancang untuk</p>
            <ul className="mt-4 flex flex-wrap gap-2 text-[13px] text-ink-2">
              {['AlurKerja Studio', 'Camunda 7', 'BPMN 2.0 + DI', 'SOP AP (PermenPAN-RB 35/2012)', 'Bahasa Indonesia'].map((t) => (
                <li key={t} className="rounded-full border border-rule bg-surface px-3 py-1.5">
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-4 py-28 sm:px-6">
        <motion.p {...reveal} className="mono-label text-muted">
          Masalah
        </motion.p>
        <div className="mt-4 grid grid-cols-1 items-end gap-12 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <motion.figure {...reveal} className="min-w-0">
            <p className="serif text-[clamp(2rem,2.8vw+0.8rem,3.3rem)] leading-[1.08] tracking-[-0.03em] text-ink">
              “2 minggu, 3 minggu … hanya untuk menyetujui bagaimana persisnya proses bisnis itu.”
            </p>
            <figcaption className="mt-6 flex items-center gap-3 text-[14px] text-muted">
              <span className="h-px w-10 bg-rule-2" aria-hidden="true" />
              Pembicara Javan, webinar Loan Origination System with BPMN 2.0, menit 53:22
            </figcaption>
            <p className="mt-8 max-w-[34rem] text-[16px] leading-relaxed text-ink-2">
              Masalahnya bukan menggambar BPMN, tetapi memastikan BPMN itu <span className="font-semibold text-ink">benar</span>: sesuai dokumen, bisa dijalankan, dan
              bisa dipertanggungjawabkan saat diaudit.
            </p>
          </motion.figure>
          <motion.ul {...reveal} transition={{ ...reveal.transition, delay: 0.1 }} className="card min-w-0 divide-y divide-rule">
            {[
              ['Analis membaca dokumen dan juknis satu per satu, lalu menggambar BPMN manual.', 'Webinar yang sama, menit 7:52'],
              ['“Apakah saya harus paham BPMN untuk bisa menggunakan AlurKerja?” Jawabannya: ya.', 'FAQ dokumentasi AlurKerja'],
              ['Ribuan SOP pemerintah sudah ditulis dalam format tabel SOP AP yang seragam.', 'PermenPAN-RB No. 35 Tahun 2012'],
            ].map(([t, src]) => (
              <li key={src} className="px-6 py-5">
                <p className="text-[15px] leading-relaxed text-ink">{t}</p>
                <p className="mt-1.5 font-mono text-[11.5px] text-muted">{src}</p>
              </li>
            ))}
          </motion.ul>
        </div>
      </section>

      <section id="gerbang" className="scroll-mt-24 border-t border-rule bg-surface/50">
        <div className="mx-auto max-w-[1200px] px-4 py-28 sm:px-6">
          <motion.div {...reveal} className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-end">
            <div>
              <p className="mono-label text-muted">Empat gerbang</p>
              <h2 className={H2}>Lolos linter belum tentu bisa dijalankan.</h2>
            </div>
            <p className="max-w-[34rem] text-[16px] leading-relaxed text-ink-2">
              Linter memeriksa struktur, tetapi engine tetap bisa menolak. FlowForge memeriksa draf pada empat lapis sebelum dikirim, dan setiap temuan menjadi keputusan
              manusia dengan sumber yang jelas.
            </p>
          </motion.div>

          <ol className="mt-14 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {GATES.map((g, i) => (
              <motion.li
                key={g.title}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.6, ease, delay: i * 0.08 }}
                className="card flex flex-col p-5"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-[11px] bg-accent-soft">
                    <g.icon size={19} className="text-accent-strong" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-[11px] text-faint">{String(i + 1).padStart(2, '0')}</span>
                </div>
                <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.01em] text-ink">{g.title}</h3>
                <p className="mt-2 flex-1 text-[13.5px] leading-relaxed text-ink-2">{g.body}</p>
                <p className="mt-4 rounded-[8px] bg-paper px-2.5 py-2 font-mono text-[11px] text-ink-2">{g.sample}</p>
              </motion.li>
            ))}
          </ol>

          <motion.div {...reveal} className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            <div className="card flex flex-col justify-center p-6">
              <p className="serif text-[clamp(1.6rem,1.6vw+0.9rem,2.2rem)] leading-[1.12] tracking-[-0.02em] text-ink">AI menandai, Anda memutuskan.</p>
              <p className="mt-3 text-[14.5px] leading-relaxed text-ink-2">
                Temuan tidak pernah diterapkan diam-diam. Setiap pilihan, termasuk menerima risiko dengan alasan tertulis, masuk log keputusan bersidik jari di paket
                bukti.
              </p>
            </div>
            <div className="rounded-[var(--radius-card)] border border-warn/70 bg-surface p-5 shadow-soft">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-warn-soft">
                  <UsersRound size={13} className="text-warn-ink" aria-hidden="true" />
                </span>
                <span className="rounded-[4px] bg-warn-soft px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-warn-ink">PEMISAHAN TUGAS · S09</span>
                <span className="rounded-[4px] bg-paper-2 px-1.5 py-0.5 font-mono text-[10.5px] text-muted">ATURAN PASTI</span>
              </div>
              <p className="mt-2.5 text-[15.5px] font-semibold text-ink">Penilai kredit sekaligus pemutus kredit</p>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-2">Lane Analis Kredit menilai dan menyetujui pengajuan yang sama.</p>
              <p className="mt-2.5 flex items-start gap-2 text-[12px] text-muted">
                <Scale size={13} className="mt-0.5 shrink-0" aria-hidden="true" /> SEOJK 35/2017 · 3.b Four-Eyes Principle · POJK 12/2024 Lampiran I
              </p>
              <div className="mt-3 grid grid-cols-1 gap-1.5 text-[12.5px] sm:grid-cols-3">
                <span className="rounded-[9px] border border-accent bg-accent-soft px-2.5 py-2 font-medium text-accent-strong">Pisahkan ke Kepala Cabang</span>
                <span className="rounded-[9px] border border-rule-2 px-2.5 py-2 text-ink-2">Bukan konflik</span>
                <span className="rounded-[9px] border border-rule-2 px-2.5 py-2 text-ink-2">Terima + kontrol kompensasi</span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <section id="cara-kerja" className="relative scroll-mt-24 overflow-hidden bg-graphite text-on-graphite">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            background:
              'radial-gradient(50% 60% at 15% 0%, oklch(46% 0.2 270 / 0.45), transparent 70%), radial-gradient(40% 50% at 90% 100%, oklch(55% 0.16 300 / 0.3), transparent 70%)',
          }}
          aria-hidden="true"
        />
        <div className="relative mx-auto max-w-[1200px] px-4 py-28 sm:px-6">
          <motion.div {...reveal} className="max-w-[44rem]">
            <p className="mono-label text-on-graphite-2">Cara kerja</p>
            <h2 className={`${H2} text-on-graphite`}>Model mengisi struktur. Kode yang memeriksa dan menulis XML.</h2>
            <p className="mt-5 max-w-[36rem] text-[16px] leading-relaxed text-on-graphite-2">
              Model bahasa hanya mengisi representasi perantara yang terstruktur. Gerbang, tata letak diagram, dan BPMN XML ditulis oleh kode, sehingga hasilnya konsisten
              dari dokumen ke dokumen.
            </p>
          </motion.div>

          <div className="relative mt-16">
            <div
              className="absolute top-[22px] right-[8%] left-[8%] hidden h-px lg:block"
              style={{ background: 'linear-gradient(90deg, transparent, oklch(78% 0.1 268 / 0.7), transparent)' }}
              aria-hidden="true"
            />
            <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
              {PIPELINE.map((s, i) => (
                <motion.li
                  key={s.title}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-40px' }}
                  transition={{ duration: 0.6, ease, delay: i * 0.08 }}
                  className="relative flex flex-col"
                >
                  <div className="relative z-10 flex h-11 w-11 items-center justify-center rounded-full border border-graphite-rule bg-graphite-2 shadow-[0_0_0_6px_oklch(18.5%_0.03_270)]">
                    <s.icon size={18} className="text-accent-line" aria-hidden="true" />
                  </div>
                  <div className="mt-5 flex-1 rounded-[14px] border border-graphite-rule bg-graphite-2/70 p-5 backdrop-blur-sm">
                    <span className="font-mono text-[11px] text-on-graphite-2">{String(i + 1).padStart(2, '0')}</span>
                    <h3 className="mt-2 text-[16px] font-semibold text-on-graphite">{s.title}</h3>
                    <p className="mt-2 text-[13.5px] leading-relaxed text-on-graphite-2">{s.body}</p>
                  </div>
                </motion.li>
              ))}
            </ol>
          </div>
          <p className="mt-8 font-mono text-[12px] text-on-graphite-2">07 · Pemilik proses memutuskan setiap temuan, lalu proses dikirim ke Studio AlurKerja bersama paket buktinya.</p>
        </div>
      </section>

      <section id="pembeda" className="mx-auto max-w-[1200px] scroll-mt-24 px-4 py-28 sm:px-6">
        <motion.div {...reveal} className="max-w-[46rem]">
          <p className="mono-label text-muted">Pembeda</p>
          <h2 className={H2}>Dibuat untuk portofolio SOP yang harus bisa diaudit.</h2>
        </motion.div>

        <div className="mt-14 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Tile
            className="lg:col-span-2"
            title="Setiap elemen punya sumber"
            body="Klik task, kalimat SOP asalnya menyala. Jejak ini ikut tersimpan di dokumentasi BPMN, jadi terbawa ke dokumen SOP resmi AlurKerja."
          >
            <div className="mt-6 rounded-[14px] border border-rule bg-paper p-4">
              <TraceHero bare />
            </div>
          </Tile>

          <Tile title="Bertanya, bukan menebak" body="Celah di SOP tidak diisi model. Jabatan penyetuju yang tak disebut ditanyakan, lalu diagram diperbarui.">
            <div className="mt-6 rounded-[14px] border border-rule bg-paper p-4">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-warn-soft px-2 py-0.5 font-mono text-[10.5px] font-semibold text-warn-ink">P1</span>
                <span className="font-mono text-[10.5px] text-muted">dari S3</span>
              </div>
              <p className="mt-2 text-[13.5px] leading-snug font-medium text-ink">Setelah pengajuan dikembalikan, apakah nasabah dapat mengajukan ulang?</p>
              <div className="mt-3 space-y-2 text-[12.5px]">
                <div className="rounded-[10px] border border-accent bg-accent-soft px-3 py-2 font-medium text-accent-strong">Ya, dokumen perbaikan diperiksa ulang</div>
                <div className="rounded-[10px] border border-rule-2 bg-surface px-3 py-2 text-ink-2">Tidak, pengajuan ditutup</div>
              </div>
            </div>
          </Tile>

          <Tile icon={Table2} title="Paham tabel SOP AP" body="Kolom Pelaksana jadi lane, Kelengkapan jadi field form, Waktu jadi SLA.">
            <div className="mt-6 space-y-2 text-[12.5px]">
              {[
                ['Memverifikasi berkas', 'Kasubbag Umum', '30 menit'],
                ['Menyusun konsep surat', 'Petugas Loket', '1 jam'],
                ['Menandatangani surat', 'Kepala Dinas', '1 hari'],
              ].map(([k, p, w]) => (
                <div key={k} className="flex items-center justify-between gap-2 rounded-[10px] border border-rule bg-paper px-3 py-2">
                  <span className="truncate text-ink">{k}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] text-accent-strong">{p}</span>
                    <span className="font-mono text-[10.5px] text-muted">{w}</span>
                  </span>
                </div>
              ))}
            </div>
          </Tile>

          <Tile icon={GitBranch} title="Pemetaan jabatan" body="Singkatan dan istilah berbeda tetap tertangkap, sehingga pencocokan lane di Studio langsung berhasil.">
            <div className="mt-6 space-y-2 text-[12.5px]">
              {[
                ['Kasubbag Umum', 'Kepala Subbagian Umum', '97%', false],
                ['Analis', 'Analis Kredit', '94%', false],
                ['Petugas', 'Customer Service Officer', '78% · cek', true],
              ].map(([a, b, sc, low]) => (
                <div key={a as string} className="flex items-center gap-2 rounded-[10px] border border-rule bg-paper px-3 py-2">
                  <span className="text-ink">{a}</span>
                  <ArrowRight size={12} className="shrink-0 text-faint" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-ink-2">{b}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10.5px] ${low ? 'bg-warn-soft text-warn-ink' : 'bg-accent-soft text-accent-strong'}`}>{sc}</span>
                </div>
              ))}
            </div>
          </Tile>

          <Tile icon={Braces} title="Kontrak AlurKerja yang terbukti" body="Format yang lolos linter dan deploy di AlurKerja lokal: penugasan per jabatan, form, SLA, dan jejak sumber.">
            <pre className="mt-6 overflow-x-auto rounded-[12px] bg-graphite p-4 font-mono text-[11px] leading-[1.7] text-on-graphite-2 scroll-thin">
              <span className="text-accent-line">&lt;bpmn:userTask</span> name=<span className="text-on-graphite">"Periksa Kelengkapan"</span>
              {'\n  '}camunda:candidateGroups=<span className="text-on-graphite">"3"</span>
              {'\n  '}alurkerja:form=<span className="text-on-graphite">"[…]"</span>
              {'\n  '}alurkerja:slaDuration=<span className="text-on-graphite">"PT15M"</span>
              {'\n  '}dokumentasi:dokumentasi=<span className="text-on-graphite">"Sumber: S2 …"</span>
              <span className="text-accent-line">&gt;</span>
            </pre>
          </Tile>

          <Tile
            className="lg:col-span-2"
            icon={LayoutGrid}
            title="Satu portofolio, bukan satu diagram"
            body="Status gerbang semua SOP terlihat sekaligus. Saat peraturan berubah, jejak aturan → elemen → kalimat menunjukkan SOP mana yang perlu ditinjau."
          >
            <div className="mt-6 overflow-hidden rounded-[12px] border border-rule text-[12.5px]">
              {[
                ['Pengajuan Kredit', ['bad', 'ok', 'warn', 'ok'], 'PEMISAHAN TUGAS', false],
                ['Pencairan Anggaran (LS)', ['ok', 'ok', 'warn', 'ok'], 'PPK × PPSPM', false],
                ['Evaluasi Pemerintah Digital', ['ok', 'ok', 'ok', 'ok'], 'PermenPANRB 59/2020 → dicabut 8/2026', true],
              ].map(([name, gates, note, hit]) => (
                <div key={name as string} className={`flex items-center gap-3 border-b border-rule px-3 py-2.5 last:border-b-0 ${hit ? 'bg-warn-soft/70' : 'bg-surface'}`}>
                  <span className="min-w-0 flex-1 truncate font-medium text-ink">{name}</span>
                  <span className="flex gap-1">
                    {(gates as string[]).map((g, k) => (
                      <span key={k} className={`h-2.5 w-2.5 rounded-full ${g === 'ok' ? 'bg-ok' : g === 'warn' ? 'bg-warn' : 'bg-bad'}`} />
                    ))}
                  </span>
                  <span className={`hidden shrink-0 rounded-[4px] px-1.5 py-0.5 font-mono text-[10px] sm:inline ${hit ? 'bg-accent-soft text-accent-strong' : 'bg-warn-soft text-warn-ink'}`}>
                    {note}
                  </span>
                </div>
              ))}
            </div>
          </Tile>

          <Tile icon={Package} title="Paket bukti per SOP" body="Matriks jejak, log keputusan bersidik jari SHA-256, draf RoPA, dan isi awal Tabel 7 monitoring SOP AP.">
            <div className="mt-6 space-y-1.5 font-mono text-[11px]">
              {[
                ['v3', 'Keputusan S09: pisahkan', 'a3f9 … 0c21'],
                ['v2', 'Jawaban P3', '71b2 … 09ad'],
                ['v1', 'Draf dari dokumen SOP', '5e10 … 7f42'],
              ].map(([v, e, h], k) => (
                <div key={v} className={`flex items-center gap-2 rounded-[8px] border border-rule px-2.5 py-2 ${k === 0 ? 'bg-paper' : ''}`}>
                  <span className={`rounded-[4px] px-1 ${k === 0 ? 'bg-graphite text-on-graphite' : 'bg-paper-2 text-muted'}`}>{v}</span>
                  <span className="min-w-0 flex-1 truncate font-sans text-[12px] text-ink">{e}</span>
                  <span className="text-muted">{h}</span>
                </div>
              ))}
            </div>
          </Tile>
        </div>
      </section>

      <section id="alurkerja" className="scroll-mt-24 border-t border-rule bg-surface/50">
        <div className="mx-auto max-w-[1200px] px-4 py-28 sm:px-6">
          <motion.div {...reveal} className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end">
            <div>
              <p className="mono-label text-muted">Posisi</p>
              <h2 className={H2}>Melengkapi AlurKerja, tidak menggantikannya.</h2>
            </div>
            <div className="max-w-[34rem] space-y-4 text-[16px] leading-relaxed text-ink-2">
              <p>
                AI Assistant di Studio membantu admin menyusun dan memperbaiki SOP secara interaktif. FlowForge dirancang untuk pekerjaan yang berbeda: memigrasikan banyak
                dokumen SOP sekaligus, dengan jejak ke kalimat sumber dan gerbang yang sejalan dengan Cek Siap Deploy.
              </p>
              <p className="border-l-2 border-accent-line pl-4 font-medium text-ink">
                AlurKerja mencatat apa yang terjadi saat proses berjalan. FlowForge mencatat mengapa prosesnya dirancang begitu.
              </p>
            </div>
          </motion.div>

          <motion.ol {...reveal} className="mt-14 flex flex-col gap-3 lg:flex-row lg:items-stretch">
            {[
              { k: 'Dokumen SOP', v: '.docx · .pdf · tabel SOP AP' },
              { k: 'FlowForge', v: 'draf · gerbang · paket bukti', us: true },
              { k: 'Studio', v: 'Drive · Cek Siap Deploy' },
              { k: 'Deploy', v: 'TEST → LIVE' },
              { k: 'Aplikasi', v: 'Tasklist · riwayat tugas' },
            ].map((s, i, arr) => (
              <li key={s.k} className="flex min-w-0 flex-1 items-center gap-3">
                {s.us ? (
                  <div className="relative flex-1 rounded-[16px] bg-gradient-to-br from-glow-indigo via-accent to-glow-lilac p-px shadow-lift">
                    <div className="h-full rounded-[15px] bg-surface px-4 py-4">
                      <p className="flex items-center gap-1.5 text-[15px] font-semibold text-accent-strong">
                        <Sparkles size={14} aria-hidden="true" /> {s.k}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-muted">{s.v}</p>
                    </div>
                  </div>
                ) : (
                  <div className="card flex-1 px-4 py-4">
                    <p className="text-[15px] font-semibold text-ink">{s.k}</p>
                    <p className="mt-1 font-mono text-[11px] text-muted">{s.v}</p>
                  </div>
                )}
                {i < arr.length - 1 && <ArrowRight size={15} className="hidden shrink-0 text-faint lg:block" aria-hidden="true" />}
              </li>
            ))}
          </motion.ol>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-4 py-24 sm:px-6">
        <motion.div {...reveal} className="relative overflow-hidden rounded-[28px] border border-rule bg-surface px-6 py-16 text-center shadow-lift sm:px-12">
          <div className="glow-top pointer-events-none absolute inset-0" aria-hidden="true" />
          <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
          <div className="relative">
            <h2 className={`${H2} mx-auto max-w-[20ch]`}>Lihat gerbangnya bekerja pada dua SOP contoh.</h2>
            <p className="mx-auto mt-4 max-w-[36rem] text-[16px] text-ink-2">
              SOP kredit (prosa) dan SOP AP pemerintah. Jawab pertanyaan, putuskan temuan kendali, lalu unduh paket buktinya.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <a href="#/portofolio" className="btn btn-primary px-6 py-3.5 text-[15px]">
                <LayoutGrid size={16} aria-hidden="true" /> Buka portofolio
              </a>
              <a href="#/workspace" className="btn btn-ghost px-6 py-3.5 text-[15px]">
                <Upload size={16} aria-hidden="true" /> Unggah SOP contoh
              </a>
            </div>
            <ul className="mx-auto mt-8 flex max-w-[40rem] flex-wrap justify-center gap-x-5 gap-y-2 text-[12.5px] text-muted">
              {[
                [CircleCheck, 'Kontrak AlurKerja'],
                [Route, 'Logika alur'],
                [Lock, 'Kendali dan data pribadi'],
                [FlaskConical, 'Skenario uji'],
              ].map(([Icon, t]) => {
                const I = Icon as typeof CircleCheck
                return (
                  <li key={t as string} className="flex items-center gap-1.5">
                    <I size={13} className="text-accent" aria-hidden="true" /> {t as string}
                  </li>
                )
              })}
            </ul>
          </div>
        </motion.div>
      </section>
    </main>
  )
}

function Tile({
  title,
  body,
  icon: Icon,
  className = '',
  children,
}: {
  title: string
  body: string
  icon?: typeof Table2
  className?: string
  children?: React.ReactNode
}) {
  return (
    <motion.div {...reveal} className={`min-w-0 ${className}`}>
      <SpotlightCard theme="light" spotlightColor="var(--color-glow-indigo)" intensity={0.14} className="!rounded-[20px] h-full border border-rule !bg-surface !p-6 shadow-soft">
        {Icon && <Icon size={20} className="text-accent" aria-hidden="true" />}
        <h3 className={`${Icon ? 'mt-4' : ''} text-[19px] font-semibold tracking-[-0.02em]`}>{title}</h3>
        <p className="mt-2 max-w-[34rem] text-[14.5px] leading-relaxed text-ink-2">{body}</p>
        {children}
      </SpotlightCard>
    </motion.div>
  )
}

import type { EventLog, LogCase, LogEvent } from '../../shared/insight'

const SOP = `SOP Penerbitan Izin Reklame
1 | Menerima permohonan izin reklame dan memeriksa kelengkapan berkas | Petugas Front Office
2 | Melakukan survei lokasi pemasangan reklame | Tim Teknis
3 | Menilai kesesuaian lokasi; jika tidak sesuai, permohonan ditolak dengan surat penolakan | Kepala Bidang Perizinan
4 | Menghitung retribusi dan menerbitkan SKRD | Petugas Back Office
5 | Membayar retribusi | Pemohon
6 | Memaraf draf izin | Kasubbag Umum
7 | Menandatangani izin reklame | Kepala Dinas
8 | Menyerahkan izin kepada pemohon | Petugas Front Office`

const QUEUE: Record<string, number> = { 'Paraf Kasubbag': 0.9, 'Tanda tangani izin': 0.8, 'Survei lokasi': 0.55, 'Nilai kesesuaian lokasi': 0.35, 'Terima & periksa berkas': 0.2 }

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const H = 3600_000
const MIN = 60_000

export function sampleLog(): EventLog {
  const r = rng(20261130)
  const pick = <T,>(xs: [T, number][]) => {
    let x = r() * xs.reduce((a, [, w]) => a + w, 0)
    for (const [v, w] of xs) if ((x -= w) <= 0) return v
    return xs[0][0]
  }
  const between = (a: number, b: number) => a + r() * (b - a)
  const cases: LogCase[] = []
  const reasons: [string, number][] = [
    ['Scan KTP tidak terbaca', 0.22],
    ['Scan KTP buram, mohon unggah ulang', 0.12],
    ['Sketsa lokasi tidak sesuai titik pemasangan', 0.22],
    ['Bukti kepemilikan lahan kurang', 0.18],
    ['Ukuran desain melebihi izin yang diajukan', 0.14],
    ['Formulir belum ditandatangani pemohon', 0.07],
    ['Nomor telepon pemohon tidak aktif', 0.05],
  ]
  let fo = 0
  let n = 0
  const teknis = ['Dimas', 'Sari', 'Yoga', 'Rina']
  for (let d = Date.UTC(2026, 8, 1); d < Date.UTC(2026, 10, 28); d += 24 * H) {
    const wd = new Date(d).getUTCDay()
    if (wd === 0 || wd === 6) continue
    const count = 3 + Math.floor(r() * 4)
    for (let k = 0; k < count; k++) {
      const id = `REK-${String(2000 + ++n)}`
      const friday = wd === 5 && r() < 0.6
      let t = d + (friday ? between(15, 16.5) : between(8, 15)) * H
      const jenis = pick<string>([['spanduk', 30], ['baliho', 20], ['billboard', 18], ['neon box', 17], ['umbul-umbul', 15]])
      const luas = Math.round({ spanduk: between(2, 8), baliho: between(6, 18), billboard: between(12, 48), 'neon box': between(1, 6), 'umbul-umbul': between(1, 3) }[jenis]! * 10) / 10
      const lokasi = pick<string>([['Jl. Gajah Mada', 12], ['Jl. Majapahit', 25], ['Jl. Benteng Pancasila', 22], ['Jl. Empunala', 21], ['Jl. Brawijaya', 20]])
      const atas = r() < 0.3 ? 'ya' : 'tidak'
      const imb = atas === 'ya' ? (r() < 0.55 ? 'ya' : 'tidak') : 'tidak berlaku'
      const attrs = { jenis, luas, lokasi, atas_bangunan: atas, imb, insidentil: r() < 0.55 ? 'ya' : 'tidak', pemohon_berulang: r() < 0.3 ? 'ya' : 'tidak' }
      const events: LogEvent[] = []
      const ev = (activity: string, resource: string, dur: number, outcome?: string, note?: string, gap = 0) => {
        const start = t + gap
        events.push({ caseId: id, activity, resource, start, end: start + dur, claimed: start + Math.round(dur * (QUEUE[activity] ?? 0.4)), outcome, note })
        t = start + dur
      }
      const front = fo++ % 2 ? 'Ayu' : 'Bima'
      if (r() < 0.2) {
        ev('Terima & periksa berkas', front, between(10, 25) * MIN, 'kembali', pick(reasons))
        ev('Terima & periksa berkas', front, between(10, 25) * MIN, 'lengkap', undefined, between(20, 70) * H)
      } else ev('Terima & periksa berkas', front, between(10, 25) * MIN, 'lengkap')
      const at = new Date(t)
      const weekend = at.getUTCDay() === 5 && at.getUTCHours() >= 15
      const surveyor = weekend ? 'Rina' : r() < 0.04 ? pick<string>([['Fajar', 1], ['Nina', 1], ['Tono', 1]]) : teknis[Math.floor(r() * teknis.length)]
      ev('Survei lokasi', surveyor, (weekend ? (r() < 0.85 ? between(66, 90) : between(40, 47)) : r() < 0.02 ? between(49, 60) : between(10, 44)) * H, undefined, undefined, between(0.2, 2) * H)
      const kabid = pick<string>([['Hendra', 45], ['Wulan', 35], ['Agus', 20]])
      const big = jenis === 'billboard' && luas > 24
      const hendraOnly = kabid === 'Hendra' && (lokasi === 'Jl. Gajah Mada' || (atas === 'ya' && imb === 'tidak'))
      const reject = big ? r() < 0.98 : hendraOnly || r() < (kabid === 'Agus' ? 0.32 : 0.05)
      const why = big ? 'Ukuran billboard melebihi batas koridor' : hendraOnly ? (lokasi === 'Jl. Gajah Mada' ? 'Lokasi di koridor cagar budaya' : 'Reklame di atas bangunan tanpa IMB') : 'Lokasi tidak sesuai rencana titik reklame'
      ev('Nilai kesesuaian lokasi', kabid, between(2, 20) * H, reject ? 'tolak' : 'sesuai', reject ? why : undefined, between(0.5, 6) * H)
      if (reject) {
        ev('Kirim surat penolakan', front, between(15, 40) * MIN, undefined, undefined, between(1, 8) * H)
      } else {
        ev('Hitung retribusi & terbitkan SKRD', 'Putri', between(20, 50) * MIN, undefined, undefined, between(0.5, 4) * H)
        ev('Bayar retribusi', 'Pemohon', between(2, 20) * H, undefined, undefined, between(4, 60) * H)
        const arrived = events[0].start
        const lina = arrived >= Date.UTC(2026, 8, 14)
        if (!(lina ? r() < 0.32 : r() < 0.02)) ev('Paraf Kasubbag', lina ? 'Lina' : 'Joko', between(2, 20) * H, 'lanjut', undefined, between(0.5, 4) * H)
        const sign = r() < 0.07 ? 'revisi' : 'setuju'
        ev('Tanda tangani izin', 'Bambang', between(12, 60) * H, sign, sign === 'revisi' ? 'Nama pemohon di draf izin keliru' : undefined, between(0.5, 6) * H)
        if (sign === 'revisi') ev('Tanda tangani izin', 'Bambang', between(4, 20) * H, 'setuju', undefined, between(4, 24) * H)
        ev('Serahkan izin', front, between(10, 25) * MIN, undefined, undefined, between(1, 20) * H)
      }
      cases.push({ id, attrs, events, start: events[0].start, end: events.at(-1)!.end })
    }
  }
  return {
    name: 'Contoh event log · Penerbitan Izin Reklame (Sep–Nov 2026)',
    source: 'contoh',
    cases,
    sla: { 'Terima & periksa berkas': 0.5, 'Survei lokasi': 48, 'Nilai kesesuaian lokasi': 24, 'Hitung retribusi & terbitkan SKRD': 1, 'Paraf Kasubbag': 24, 'Tanda tangani izin': 72 },
    caseSlaHours: 168,
    promise: { attr: 'jenis', days: { spanduk: 3, 'umbul-umbul': 3, 'neon box': 5, baliho: 5, billboard: 7 }, source: 'standar pelayanan izin reklame (contoh)' },
    roster: {
      Hendra: { role: 'Kepala Bidang Perizinan', leaving: '2027-02-01' },
      Lina: { role: 'Kasubbag Umum', since: '2026-09-14' },
      Joko: { role: 'Kasubbag Umum (dimutasi 14 Sep)' },
      Rina: { role: 'Tim Teknis' },
    },
    sopText: SOP,
  }
}

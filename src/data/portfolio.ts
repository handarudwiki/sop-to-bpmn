// PROTOTIPE: selain dua baris demo, data contoh. Status peraturan `fakta` dicek di JDIH BPK 30 Nov 2026.

export type GateState = 'ok' | 'warn' | 'bad' | 'na'

export interface PortfolioRow {
  id: string
  unit: string
  name: string
  gates: [GateState, GateState, GateState, GateState]
  questions: number
  findings: string[]
  basis: string[]
  rules: string[]
  status: 'Siap' | 'Draf'
  live?: string
}

export const PORTFOLIO_SAMPLE: PortfolioRow[] = [
  { id: 'c1', unit: 'DPMPTSP', name: 'Izin Praktik Dokter', gates: ['ok', 'ok', 'warn', 'ok'], questions: 0, findings: ['DATA KESEHATAN'], basis: ['Permenkes 2052/2011'], rules: ['permenkes2052', 'permenpan35'], status: 'Draf' },
  { id: 'c2', unit: 'DPMPTSP', name: 'Izin Praktik Bidan', gates: ['ok', 'ok', 'warn', 'ok'], questions: 1, findings: ['DATA KESEHATAN'], basis: ['Permenkes 2052/2011'], rules: ['permenkes2052', 'permenpan35'], status: 'Draf' },
  { id: 'c3', unit: 'DPMPTSP', name: 'Izin Praktik Perawat', gates: ['ok', 'ok', 'ok', 'ok'], questions: 0, findings: [], basis: ['Permenkes 2052/2011'], rules: ['permenkes2052', 'permenpan35'], status: 'Siap' },
  { id: 'c4', unit: 'DPMPTSP', name: 'Izin Reklame', gates: ['ok', 'bad', 'ok', 'na'], questions: 2, findings: [], basis: ['Perda contoh'], rules: ['permenpan35'], status: 'Draf' },
  { id: 'c5', unit: 'Disdukcapil', name: 'Penerbitan Kartu Keluarga', gates: ['ok', 'ok', 'warn', 'ok'], questions: 0, findings: ['NIK · KK', 'DATA ANAK'], basis: ['UU 24/2013'], rules: ['permenpan35'], status: 'Draf' },
  { id: 'c6', unit: 'Disdukcapil', name: 'Pelayanan KTP-el', gates: ['ok', 'bad', 'warn', 'na'], questions: 3, findings: ['SATU OPERATOR'], basis: ['UU 24/2013'], rules: ['permenpan35'], status: 'Draf' },
  { id: 'c7', unit: 'Keuangan', name: 'Pencairan Anggaran (LS)', gates: ['ok', 'ok', 'warn', 'ok'], questions: 0, findings: ['PPK × PPSPM'], basis: ['PMK 62/2023'], rules: ['pmk62', 'permenpan35'], status: 'Draf' },
  { id: 'c8', unit: 'Keuangan', name: 'Uang Persediaan (GUP/UP)', gates: ['ok', 'ok', 'ok', 'ok'], questions: 0, findings: [], basis: ['PMK 62/2023'], rules: ['pmk62', 'permenpan35'], status: 'Siap' },
  { id: 'c9', unit: 'Keuangan', name: 'LS Perjalanan Dinas', gates: ['ok', 'bad', 'warn', 'na'], questions: 1, findings: ['MAKER-CHECKER'], basis: ['PMK 62/2023'], rules: ['pmk62', 'permenpan35'], status: 'Draf' },
  { id: 'c10', unit: 'Pengadaan', name: 'Penyerahan Hasil Pemilihan ke PPK', gates: ['ok', 'ok', 'ok', 'ok'], questions: 0, findings: [], basis: ['Perpres 16/2018'], rules: ['perpres16', 'permenpan35'], status: 'Siap' },
  { id: 'c11', unit: 'Ortala', name: 'Evaluasi Pemerintah Digital', gates: ['ok', 'ok', 'ok', 'ok'], questions: 0, findings: [], basis: ['PermenPANRB 59/2020'], rules: ['permenpan59', 'permenpan35'], status: 'Siap' },
  { id: 'c12', unit: 'Kepegawaian', name: 'Kenaikan Pangkat', gates: ['ok', 'ok', 'warn', 'ok'], questions: 0, findings: ['DATA KEPEGAWAIAN'], basis: ['Perwali contoh'], rules: ['permenpan35'], status: 'Draf' },
]

export interface ImpactRule {
  id: string
  code: string
  label: string
  detail: string
  fact: boolean
  touches: string[]
}

export const IMPACT_RULES: ImpactRule[] = [
  { id: 'permenpan59', code: 'PermenPANRB 59/2020', label: 'PermenPANRB 59/2020 → dicabut 8/2026', detail: 'Berlaku 5 Jun 2026: evaluasi SPBE diganti Indeks Pemerintah Digital', fact: true, touches: ['Kolom Dasar Hukum', 'Indikator evaluasi'] },
  { id: 'perpres16', code: 'Perpres 16/2018', label: 'Perpres 16/2018 → diubah 12/2021 dan 46/2025', detail: 'Pengadaan barang/jasa pemerintah', fact: true, touches: ['Kolom Dasar Hukum', 'Peran pengadaan', 'Batas nilai'] },
  { id: 'pmk62', code: 'PMK 62/2023', label: 'PMK 62/2023 → diubah 107/2024 dan 41/2026', detail: 'Tata cara pembayaran APBN; cek pergeseran Ps. 187 dan 192', fact: true, touches: ['Kolom Dasar Hukum', 'Aturan rangkap jabatan'] },
  { id: 'permenkes2052', code: 'Permenkes 2052/2011', label: 'Permenkes 2052/2011 → diganti (simulasi)', detail: 'Izin praktik tenaga kesehatan', fact: false, touches: ['Kolom Dasar Hukum', 'Syarat berkas (field form)', 'Waktu layanan (SLA)'] },
  { id: 'seojk35', code: 'SEOJK 35/2017', label: 'SEOJK 35/2017 3.b → diperketat (simulasi)', detail: 'Pemisahan fungsi bank umum', fact: false, touches: ['Temuan pemisahan tugas', 'Jabatan pemutus'] },
]

export function cites(text: string, code: string): boolean {
  const m = code.match(/^\D*?(\d+)\b.*?\b((?:19|20)\d{2})$/)
  if (!m) return text.toLowerCase().includes(code.toLowerCase())
  return new RegExp(`(?<!\\d)${m[1]}(?!\\d)[^\\d\\n]{0,12}(?:[A-Z.\\d/]{0,12}[^\\d\\n]{0,4})?${m[2]}(?!\\d)`, 'i').test(text)
}

// Status peraturan `fact: true` dicek di JDIH BPK 30 Nov 2026; `fact: false` hanya contoh dan tidak dipakai untuk dampak.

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

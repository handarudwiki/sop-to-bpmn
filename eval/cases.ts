export interface EvalCase {
  id: string
  fileName: string
  text: string
  actors: string[]
  laneByRef?: Record<string, string>
  minGateways: number
  gaps: string[][]
}

export const CASES: EvalCase[] = [
  {
    id: 'kredit',
    fileName: 'sop-pengajuan-kredit.txt',
    text: `SOP Pengajuan Kredit
1. Petugas menerima pengajuan kredit.
2. Petugas memeriksa kelengkapan dokumen.
3. Jika dokumen tidak lengkap, pengajuan dikembalikan kepada nasabah.
4. Jika lengkap, analis melakukan penilaian kredit.
5. Pengajuan yang memenuhi syarat diteruskan untuk persetujuan.`,
    actors: ['petugas', 'analis'],
    minGateways: 2,
    gaps: [
      ['setuju', 'persetujuan', 'penyetuju', 'memutus', 'pemutus', 'kewenangan'],
      ['tidak memenuhi', 'ditolak', 'tolak', 'tidak lolos'],
      ['ulang', 'kembali', 'perbaik', 'lengkapi', 'melengkapi'],
    ],
  },
  {
    id: 'sop-ap',
    fileName: 'sop-ap-surat-keterangan.txt',
    text: `SOP Penerbitan Surat Keterangan
No | Kegiatan | Pelaksana | Kelengkapan | Waktu | Output
1 | Menerima berkas permohonan dan memeriksa kelengkapan | Petugas Loket | Formulir permohonan, fotokopi KTP | 15 menit | Berkas permohonan
2 | Memverifikasi berkas; jika tidak lengkap, berkas dikembalikan kepada pemohon | Kasubbag Umum | Berkas permohonan | 30 menit | Berkas terverifikasi
3 | Menyusun konsep surat keterangan | Petugas Loket | Berkas terverifikasi | 1 jam | Konsep surat
4 | Memaraf konsep surat | Kasubbag Umum | Konsep surat | 30 menit | Konsep diparaf
5 | Menandatangani surat; jika belum sesuai, dikembalikan untuk diperbaiki | Kepala Dinas | Konsep diparaf | 1 hari | Surat ditandatangani
6 | Menyerahkan surat keterangan kepada pemohon | Petugas Loket | Surat ditandatangani | 15 menit | Surat keterangan`,
    actors: ['petugas loket', 'kasubbag umum', 'kepala dinas'],
    laneByRef: { R1: 'petugas loket', R2: 'kasubbag umum', R3: 'petugas loket', R4: 'kasubbag umum', R5: 'kepala dinas', R6: 'petugas loket' },
    minGateways: 2,
    gaps: [['ulang', 'kembali', 'melengkapi', 'lengkapi', 'perbaik']],
  },
  {
    id: 'cuti',
    fileName: 'sop-cuti-tahunan.txt',
    text: `SOP Pengajuan Cuti Tahunan
1. Pegawai mengisi formulir cuti di aplikasi dan melampirkan surat pendukung bila diperlukan.
2. Atasan langsung memeriksa pengajuan cuti dalam 2 hari kerja.
3. Jika atasan tidak setuju, pengajuan dikembalikan kepada pegawai dengan alasan penolakan.
4. Jika setuju, bagian kepegawaian memeriksa sisa hak cuti pegawai.
5. Bila sisa cuti mencukupi, kepegawaian menerbitkan surat izin cuti.
6. Surat izin cuti dikirim kepada pegawai dan atasan langsung.`,
    actors: ['atasan', 'kepegawaian'],
    minGateways: 2,
    gaps: [
      ['tidak mencukupi', 'kurang', 'habis', 'tidak cukup'],
      ['ulang', 'kembali', 'revisi', 'perbaik'],
    ],
  },
  {
    id: 'ruang',
    fileName: 'sop-peminjaman-ruang-rapat.txt',
    text: `SOP Peminjaman Ruang Rapat
1. Pemohon mengajukan peminjaman ruang rapat melalui formulir.
2. Permohonan diperiksa.
3. Jika ruang tersedia, peminjaman dicatat dan pemohon diberi tahu.
4. Kunci ruang diserahkan pada hari pelaksanaan.`,
    actors: [],
    minGateways: 1,
    gaps: [
      ['pemeriksa', 'yang memeriksa', 'penanggung jawab', 'pelaksana'],
      ['tidak tersedia', 'penuh', 'bentrok', 'ditolak', 'tolak'],
      ['kunci', 'menyerahkan', 'penyerah'],
    ],
  },
  {
    id: 'pengadaan',
    fileName: 'sop-pengadaan-langsung.txt',
    text: `SOP Pengadaan Langsung Barang
1. Pejabat Pengadaan menyusun HPS dan mengundang penyedia.
2. Penyedia mengirimkan penawaran harga beserta dokumen kualifikasi.
3. Pejabat Pengadaan mengevaluasi penawaran serta melakukan klarifikasi dan negosiasi harga.
4. Jika penawaran tidak memenuhi syarat, Pejabat Pengadaan mengundang penyedia lain.
5. Jika memenuhi syarat, PPK menerbitkan Surat Perintah Kerja (SPK).
6. Penyedia menyerahkan barang, lalu Tim Pemeriksa memeriksa barang dan menandatangani berita acara pemeriksaan.
7. PPK memproses pembayaran setelah berita acara serah terima ditandatangani.`,
    actors: ['pejabat pengadaan', 'ppk', 'pemeriksa'],
    minGateways: 1,
    gaps: [
      ['tidak sesuai', 'cacat', 'rusak', 'dikembalikan ke penyedia', 'ganti'],
      ['tidak ada penyedia', 'gagal', 'berapa kali', 'batas'],
    ],
  },
  {
    id: 'reklame',
    fileName: 'sop-ap-izin-reklame.txt',
    text: `SOP Penerbitan Izin Reklame
No | Kegiatan | Pelaksana | Kelengkapan | Waktu | Output
1 | Menerima permohonan izin reklame dan memeriksa kelengkapan berkas | Petugas Front Office | Formulir, KTP, desain reklame, foto lokasi | 15 menit | Berkas permohonan
2 | Melakukan survei lokasi pemasangan reklame | Tim Teknis | Berkas permohonan | 2 hari | Laporan survei
3 | Menilai kesesuaian lokasi; jika tidak sesuai, permohonan ditolak dengan surat penolakan | Kepala Bidang Perizinan | Laporan survei | 1 hari | Rekomendasi
4 | Menghitung retribusi dan menerbitkan SKRD | Petugas Back Office | Rekomendasi | 30 menit | SKRD
5 | Membayar retribusi | Pemohon | SKRD | 3 hari | Bukti bayar
6 | Menandatangani izin reklame | Kepala Dinas | Bukti bayar, draf izin | 1 hari | Izin reklame
7 | Menyerahkan izin kepada pemohon | Petugas Front Office | Izin reklame | 15 menit | Izin diterima`,
    actors: ['front office', 'tim teknis', 'kepala bidang', 'back office', 'kepala dinas'],
    laneByRef: { R1: 'front office', R2: 'tim teknis', R3: 'kepala bidang', R4: 'back office', R6: 'kepala dinas', R7: 'front office' },
    minGateways: 1,
    gaps: [
      ['tidak membayar', 'belum membayar', 'tidak dibayar', 'batas waktu', 'kedaluwarsa', 'lewat'],
      ['tidak lengkap', 'kembali', 'lengkapi', 'melengkapi'],
    ],
  },
]

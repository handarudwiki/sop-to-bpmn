// Rule pack kendali. Setiap aturan merujuk pasal; teks sumber ada di testdata/regulasi/.
// Status: DRAF, belum ditinjau ahli hukum. Regulasi memakai kata "mengurangi" risiko, bukan "mencegah".

export interface Basis {
  reg: string
  pasal: string
  url: string
}

export const BASIS = {
  spipFungsi: { reg: 'PP 60/2008 (SPIP)', pasal: 'Ps. 18(3) f–g pemisahan fungsi dan otorisasi', url: 'https://peraturan.bpk.go.id/Details/4876/pp-no-60-tahun-2008' },
  spipSatuOrang: { reg: 'PP 60/2008 (SPIP)', pasal: 'Ps. 36(2) transaksi tidak dikendalikan satu orang', url: 'https://peraturan.bpk.go.id/Details/4876/pp-no-60-tahun-2008' },
  seojk35: { reg: 'SEOJK 35/2017', pasal: '3.b Pemisahan Fungsi (Four-Eyes Principle)', url: 'https://ojk.go.id/id/regulasi/Pages/SEOJK-tentang-Pedoman-Standar-Sistem-Pengendalian-Intern-bagi-Bank-Umum.aspx' },
  pojk12: { reg: 'POJK 12/2024', pasal: 'Lampiran I: four eyes principle di proses bisnis utama', url: 'https://ojk.go.id/id/regulasi/Pages/Penerapan-Strategi-Anti-Fraud-Bagi-Lembaga-Jasa-Keuangan.aspx' },
  pmk62: { reg: 'PMK 62/2023', pasal: 'Ps. 187(4) dan 192(4): larangan rangkap PPK, PPSPM, Bendahara', url: 'https://peraturan.bpk.go.id/Details/254789/pmk-no-62-tahun-2023' },
} satisfies Record<string, Basis>

/** Kelas fungsi tugas. INI inisiasi, OTR otorisasi, CAT pencatatan, KUS kustodi/pembayaran, VER verifikasi/penilaian,
 *  MDV master vendor, MDP master pegawai, PBJ pengadaan, TRM penerimaan barang. */
export type FnClass = 'INI' | 'OTR' | 'CAT' | 'KUS' | 'VER' | 'MDV' | 'MDP' | 'PBJ' | 'TRM'

/** Urutan penting: kelas yang lebih spesifik dicek lebih dulu. */
export const FN_LEXICON: [FnClass, RegExp][] = [
  ['MDV', /\b(daftar\w*|ubah|tambah\w*|aktifkan|registrasi)\b.*\b(vendor|rekanan|penyedia)\b/],
  ['MDP', /\b(tambah\w*|ubah)\b.*\b(pegawai|gaji|tunjangan)\b/],
  ['TRM', /\b(terima|periksa)\b.*\b(barang|hasil pekerjaan)\b|\bbast\b/],
  ['PBJ', /\b(terbitkan|buat)\b.*\b(po|spk|pesanan)\b|\bpilih penyedia\b/],
  ['KUS', /\b(bayar\w*|pembayaran|transfer|cairkan|pencairan|setor\w*)\b/],
  ['CAT', /\b(catat|pencatatan|bukukan|pembukuan|jurnal\w*|posting)\b/],
  ['OTR', /\b(setujui|persetujuan|menyetujui|sahkan|pengesahan|tandatangani|otorisasi|putuskan|paraf)\b/],
  ['VER', /\b(verifikasi|periksa|pemeriksaan|penilaian|nilai|menilai|analisis|uji|teliti|cocokkan|rekonsiliasi)\b/],
  ['INI', /\b(ajukan|pengajuan|buat|susun|siapkan|usulkan|permohonan)\b/],
]

/** Kata kerja pembuka yang hanya meneruskan, bukan menjalankan fungsi. */
export const FORWARD = new Set(['teruskan', 'kirim', 'serahkan', 'kembalikan', 'beritahu', 'sampaikan'])

/** Kata yang tidak menunjukkan objek (kata kerja, kata tugas). Sisanya dianggap objek transaksi. */
export const NON_OBJECT = new Set([
  'lakukan', 'beri', 'berikan', 'buat', 'susun', 'siapkan', 'ajukan', 'usulkan', 'terima', 'periksa', 'verifikasi', 'nilai', 'penilaian',
  'analisis', 'uji', 'teliti', 'cocokkan', 'setujui', 'persetujuan', 'sahkan', 'pengesahan', 'tandatangani', 'otorisasi', 'putuskan',
  'paraf', 'bayar', 'pembayaran', 'catat', 'pencatatan', 'bukukan', 'dan', 'atau', 'untuk', 'ke', 'dari', 'yang', 'atas', 'konsep',
  'pengajuan', 'permohonan', 'kelengkapan', 'dokumen', 'berkas', 'baru',
])

export interface ConflictRule {
  id: string
  a: FnClass
  b: FnClass
  /** Objek bersama wajib cocok pola ini (opsional). */
  objek?: RegExp
  title: string
  why: string
  basis: Basis[]
}

export const SOD_RULES: ConflictRule[] = [
  { id: 'S09', a: 'VER', b: 'OTR', objek: /kredit|pembiayaan|pinjaman/, title: 'Penilai kredit sekaligus pemutus kredit', why: 'Satu jabatan menilai dan memutus pengajuan yang sama.', basis: [BASIS.seojk35, BASIS.pojk12] },
  { id: 'S04', a: 'INI', b: 'OTR', title: 'Pengaju sekaligus penyetuju', why: 'Satu jabatan membuat dan menyetujui objek yang sama.', basis: [BASIS.pojk12, BASIS.spipSatuOrang] },
  { id: 'S05', a: 'OTR', b: 'KUS', title: 'Penyetuju pengeluaran sekaligus pembayar', why: 'Satu jabatan menyetujui dan merealisasikan pengeluaran.', basis: [BASIS.seojk35, BASIS.spipFungsi] },
  { id: 'S06', a: 'VER', b: 'KUS', title: 'Pemeriksa tagihan sekaligus pembayar', why: 'Satu jabatan memeriksa tagihan dan membayarnya.', basis: [BASIS.seojk35, BASIS.spipFungsi] },
  { id: 'S01', a: 'MDV', b: 'KUS', title: 'Pengelola data vendor sekaligus pembayar', why: 'Satu jabatan bisa membuat vendor lalu membayarnya.', basis: [BASIS.spipFungsi] },
  { id: 'S03', a: 'PBJ', b: 'TRM', title: 'Pemesan sekaligus penerima barang', why: 'Satu jabatan memesan dan menyatakan barang diterima.', basis: [BASIS.spipFungsi] },
  { id: 'S07', a: 'MDP', b: 'KUS', title: 'Pengelola data pegawai sekaligus pembayar gaji', why: 'Satu jabatan bisa menambah pegawai lalu membayarnya.', basis: [BASIS.spipFungsi] },
  { id: 'S10', a: 'CAT', b: 'OTR', title: 'Pencatat sekaligus penyetuju pencatatan', why: 'Satu jabatan mencatat dan mengesahkan catatannya sendiri.', basis: [BASIS.seojk35] },
]

/** Jabatan yang lazim menjadi pemutus bila fungsi harus dipisah. */
export const APPROVER_ROLE = /kepala|komite|manajer|pimpinan|direktur|kasubbag|kabid|sekretaris/i

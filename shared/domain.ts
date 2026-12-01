export type CardId = 'promise' | 'queue' | 'formality' | 'anomaly' | 'backtest' | 'drift' | 'rules' | 'reasons' | 'memory' | 'advice'

export interface DomainPack {
  id: string
  name: string
  icon: string
  signals: RegExp
  focus: CardId[]
  concern: string
  regs: string[]
}

export const DOMAINS: DomainPack[] = [
  {
    id: 'publik',
    name: 'Layanan publik',
    icon: 'building-2',
    signals: /pelayanan publik|25\/2009|permenpan|surat keterangan|dukcapil|kependudukan|ktp|kartu keluarga|perizinan|dpmptsp|izin|reklame/gi,
    focus: ['promise', 'queue', 'reasons', 'formality', 'rules', 'anomaly', 'backtest', 'drift', 'advice', 'memory'],
    concern: 'kepastian waktu layanan dan perlakuan yang sama bagi warga',
    regs: ['UU 25/2009 Ps. 21 huruf d', 'PermenPANRB 15/2014', 'UU 30/2014 Ps. 53'],
  },
  {
    id: 'pengadaan',
    name: 'Pengadaan',
    icon: 'package',
    signals: /pengadaan|16\/2018|lkpp|penyedia|pemilihan|tender|pejabat pengadaan|pokja|kontrak/gi,
    focus: ['rules', 'backtest', 'formality', 'advice', 'promise', 'queue', 'reasons', 'anomaly', 'drift', 'memory'],
    concern: 'batas nilai, pemisahan peran, dan alasan penolakan penyedia',
    regs: ['Perpres 16/2018 jo. 46/2025 Ps. 38(3)'],
  },
  {
    id: 'keuangan',
    name: 'Keuangan',
    icon: 'wallet',
    signals: /apbn|apbd|pmk|pembayaran|pencairan|anggaran|spm|sp2d|ppspm|bendahara|belanja/gi,
    focus: ['formality', 'promise', 'queue', 'rules', 'advice', 'reasons', 'anomaly', 'backtest', 'drift', 'memory'],
    concern: 'pemisahan PPK dan PPSPM serta lama pencairan',
    regs: ['PMK 62/2023 jo. 41/2026 Ps. 187(5)', 'PMK 62/2023 Ps. 225'],
  },
  {
    id: 'kesehatan',
    name: 'Kesehatan',
    icon: 'stethoscope',
    signals: /permenkes|rekam medis|pasien|puskesmas|rumah sakit|klinik|rujukan|tenaga kesehatan/gi,
    focus: ['queue', 'promise', 'anomaly', 'formality', 'reasons', 'drift', 'rules', 'backtest', 'advice', 'memory'],
    concern: 'waktu tunggu pasien dan langkah wajib rekam medis',
    regs: ['Permenkes 24/2022', 'Permenkes 30/2022'],
  },
  {
    id: 'sdm',
    name: 'Internal · SDM',
    icon: 'users',
    signals: /kepegawaian|pangkat|cuti|asn|bkn|tunjangan|dosen|pegawai|beasiswa|jabatan fungsional/gi,
    focus: ['formality', 'advice', 'memory', 'queue', 'promise', 'rules', 'reasons', 'backtest', 'anomaly', 'drift'],
    concern: 'persetujuan berjenjang yang konsisten dan kandidat otomasi',
    regs: [],
  },
  {
    id: 'bank',
    name: 'Perbankan',
    icon: 'landmark',
    signals: /ojk|pojk|seojk|kredit|perbankan|plafon|agunan|debitur|slik|komite kredit/gi,
    focus: ['advice', 'rules', 'backtest', 'memory', 'formality', 'promise', 'queue', 'reasons', 'anomaly', 'drift'],
    concern: 'konsistensi keputusan kredit dan batas wewenang',
    regs: ['POJK 42/POJK.03/2017', 'SEOJK 35/SEOJK.03/2017'],
  },
  {
    id: 'software',
    name: 'Software house',
    icon: 'code',
    signals: /change request|rilis|release|deploy|\bqa\b|code review|bug|sprint|27001|cab\b/gi,
    focus: ['queue', 'reasons', 'formality', 'promise', 'anomaly', 'drift', 'rules', 'backtest', 'advice', 'memory'],
    concern: 'waktu siklus, bolak-balik QA, dan persetujuan rilis',
    regs: ['UU 27/2022 Ps. 46', 'ISO/IEC 27001:2022 A.8.32'],
  },
]

export const domainById = (id: string) => DOMAINS.find((d) => d.id === id) ?? DOMAINS[0]

export function detectDomain(text: string): { pack: DomainPack; hits: string[] } {
  let best = { pack: DOMAINS[0], hits: [] as string[] }
  for (const pack of DOMAINS) {
    const hits = [...new Set((text.match(pack.signals) ?? []).map((h) => h.toLowerCase()))]
    if (hits.length > best.hits.length) best = { pack, hits }
  }
  return best
}

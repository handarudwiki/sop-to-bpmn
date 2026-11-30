// Naskah narasi per adegan. Dibangun dari data asli pipeline supaya suara selalu cocok dengan yang tampil di layar.
// Dipakai oleh scripts/tts.mts (suara) dan oleh video (subtitle).
import demoJson from './data/demo.json'
import type { Demo } from './data'

const demo = demoJson as unknown as Demo

const ORDINAL = ['nol', 'pertama', 'kedua', 'ketiga', 'keempat', 'kelima']
const NUM = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh']
const num = (n: number) => NUM[n] ?? String(n)
const list = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')}, dan ${xs.at(-1)}`)

const mapped = demo.actors.filter((a) => !a.external && a.orgRole && a.orgRole !== a.name)
const external = demo.actors.filter((a) => a.external).map((a) => a.name)
const doneErrors = demo.done.lint.filter((i) => i.severity === 'error').length
const findings = demo.inspector.findings
// Narasi mengutamakan temuan detektor sistem (kalimatnya baku); judul dari agent ditampilkan di layar.
const spoken = [...findings].sort((a, b) => Number(a.origin === 'ai') - Number(b.origin === 'ai'))
/** Huruf kecil di awal kalimat, kecuali singkatan seperti SOP atau BPMN. */
const lower = (s: string) => (/^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1))

export const NARRATION: { id: string; text: string }[] = [
  {
    id: 'intro',
    text: 'Setiap bank, BUMN, dan instansi pemerintah punya ratusan SOP. Tapi SOP hanyalah dokumen. Untuk menjalankannya di AlurKerja, seseorang harus menggambar ulang setiap langkahnya sebagai diagram BPMN, secara manual. FlowForge mengubah dokumen SOP menjadi draf BPMN yang siap diimpor ke AlurKerja Studio.',
  },
  {
    id: 'document',
    text: `Kita mulai dari SOP pengajuan kredit dalam format Word. FlowForge memecahnya menjadi ${num(demo.segments.length)} kalimat bernomor, S1 sampai S${demo.segments.length}. Nomor ini penting: setiap elemen diagram nanti bisa ditelusuri kembali ke kalimat sumbernya.`,
  },
  {
    id: 'pipeline',
    text: `Gemini membaca SOP dan menulis struktur alurnya: aktor, langkah, percabangan, dan kondisi. Gemini tidak menulis XML. Validator memeriksa hasilnya dan meminta perbaikan bila ada yang salah. Di contoh ini, alur lolos validator pada percobaan ${ORDINAL[demo.attempts] ?? `ke ${demo.attempts}`}. Setelah itu, kode, bukan AI, menyusun BPMN lengkap dengan koordinat diagram.`,
  },
  {
    id: 'diagram',
    text: `Inilah hasilnya. Setiap aktor di SOP menjadi lane, dan namanya sudah dipetakan ke jabatan di struktur organisasi: ${list(mapped.map((a) => `${a.name} menjadi ${a.orgRole}`))}. ${external.length ? `${list(external)}, sebagai pihak eksternal, menjadi pool tersendiri yang terhubung lewat message flow. ` : ''}Setiap elemen juga menunjuk ke kalimat SOP yang menjadi dasarnya.`,
  },
  {
    id: 'questions',
    text: `Yang penting, FlowForge tidak mengarang. Ada ${num(demo.questions.length)} hal yang tidak dijelaskan SOP ini, misalnya ${lower(demo.questions[0]?.text.replace(/\?$/, '') ?? 'siapa yang menyetujui')}. Celah seperti ini dikembalikan sebagai pertanyaan pilihan ganda. Begitu analis memilih jawaban, diagram langsung dikompilasi ulang, tanpa memanggil AI lagi.`,
  },
  {
    id: 'linter',
    text: `Setiap diagram diperiksa BPMN Linter dengan lima puluh satu aturan dari bpmn.id, aturan yang sama dengan BPMN Studio AlurKerja. Selama pertanyaan belum dijawab, linter menandai jalan buntu di titik pertanyaan. ${doneErrors ? `Setelah dijawab, masih ada ${num(doneErrors)} error yang perlu diperbaiki.` : 'Setelah dijawab, diagram ini lolos tanpa satu pun error.'} Kesalahan tertangkap sebelum ekspor, bukan saat deploy.`,
  },
  {
    id: 'forms',
    text: 'Setiap user task mendapat form dengan format yang sama persis dengan buatan Studio. Data dari langkah sebelumnya tampil sebagai read-only, dan field keputusan memakai nama variabel yang sama dengan kondisi gateway. Jadi pilihan di form langsung menentukan cabang yang diambil proses.',
  },
  {
    id: 'inspector',
    text: `Sebelum didigitalkan, SOP juga diaudit. Inspector mencari langkah yang redundan, tidak efisien, ambigu, atau berlubang. Detektor sistem menghitung polanya, lalu Inspector Agent meninjau setiap temuan dan membuang yang sebenarnya kontrol wajib. ${findings.length ? `Di SOP ini ada ${num(findings.length)} temuan, antara lain: ${list(spoken.slice(0, 2).map((f) => lower(f.title)))}.` : 'SOP ini tidak memiliki temuan.'}`,
  },
  {
    id: 'outro',
    text: 'Hasil akhirnya satu file BPMN yang tinggal diunggah ke AlurKerja Studio, lalu dideploy. Dari dokumen SOP ke proses digital yang lebih ramping, dalam hitungan menit. FlowForge.',
  },
]

/** Ejaan untuk suara Bahasa Indonesia: singkatan dan istilah Inggris dibaca seperti penutur Indonesia. */
const SAY: [RegExp, string][] = [
  [/FlowForge/g, 'Flou Forj'],
  [/AlurKerja/g, 'Alur Kerja'],
  [/\bSOP\b/g, 'es o pe'],
  [/\bBPMN\b/g, 'be pe em en'],
  [/\bBUMN\b/g, 'be u em en'],
  [/\bXML\b/g, 'eks em el'],
  [/\bAI\b/g, 'a i'],
  [/bpmn\.id/g, 'be pe em en titik i de'],
  [/\bS(\d+)\b/g, 'es $1'],
  [/Gemini/g, 'Jemini'],
  [/\bWord\b/g, 'Werd'],
  [/\bStudio\b/g, 'Stiudio'],
  [/\bLinter\b/gi, 'linter'],
  [/\bInspector Agent\b/g, 'Inspektor Ejen'],
  [/\bInspector\b/g, 'Inspektor'],
  [/\buser task\b/g, 'yuser task'],
  [/\bread-only\b/g, 'rid onli'],
  [/\bmessage flow\b/g, 'mesej flou'],
  [/\bgateway\b/g, 'geitwei'],
  [/\blane\b/g, 'lein'],
  [/\bpool\b/g, 'pul'],
  [/\bdeploy\b/g, 'diploi'],
  [/dideploy/g, 'didiploi'],
  [/\bform\b/g, 'form'],
  [/\bfield\b/g, 'fild'],
  [/Customer Service Officer/g, 'Kastomer Servis Ofiser'],
  [/\bCustomer Service\b/g, 'Kastomer Servis'],
  [/\bTeller\b/g, 'Teler'],
  [/\bdraf\b/g, 'draf'],
  [/\bSLA\b/g, 'es el a'],
]

export const toSpeech = (text: string) => SAY.reduce((t, [re, s]) => t.replace(re, s), text)

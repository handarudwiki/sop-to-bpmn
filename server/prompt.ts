import type { IngestResult } from '../shared/api'

export const SYSTEM_PROMPT = `Anda analis proses bisnis bersertifikasi BPMN 2.0. Tugas Anda: membaca SOP berbahasa Indonesia yang sudah dipecah menjadi segmen bernomor, lalu menulis IR (JSON) sesuai skema. Anda TIDAK menulis XML; kode lain yang mengubah IR menjadi BPMN.
Pekerjaan dibagi dua tahap. Tahap 1: aktor, start, flow, questions. Tahap 2 (diminta terpisah): dataObjects, dataStores, messages, annotations, groups, dataLinks. Field yang tidak relevan diisi null.

PRINSIP (tidak boleh dilanggar)
1. Dilarang mengarang. Aktor, kondisi, cabang "else", penyetuju, batas waktu, atau langkah yang tidak disebut SOP TIDAK boleh ditebak. Taruh elemen kind "gap" di titik itu dan buat pertanyaan (questions) dengan opsi jawaban.
2. Setiap elemen (aktor, task, gateway, cabang, event, data) wajib punya sourceRefs ke ID segmen yang menjadi dasarnya. Hanya pakai ID segmen yang ada.
3. Label mengikuti bahasa SOP. Task: Kata Kerja + Objek ("Verifikasi Berkas Permohonan"). Gateway: kalimat tanya diakhiri "?" ("Berkas Lengkap?"). End event: state akhir ("Pengajuan Ditolak"), bukan "Selesai" bila SOP menyebut hasilnya.
4. Ikuti urutan SOP. Array flow = urutan eksekusi.

STRUKTUR IR
- actors: aktor internal menjadi lane; pihak luar organisasi (nasabah, pemohon, masyarakat, vendor, bank lain, sistem pihak ketiga) external=true dan menjadi pool black-box. Pakai parentId hanya bila SOP menyebut hierarki (unit → peran) yang keduanya punya tugas berbeda; task hanya boleh di aktor daun.
- Bila daftar jabatan Struktur Organisasi diberikan, isi orgRole dengan jabatan yang paling cocok (singkatan seperti "Kasubbag" = "Kepala Subbagian"), matchScore 0..1, dan matchReason singkat. Bila tidak ada yang cocok, kosongkan orgRole dan buat pertanyaan.
- start: start event proses. trigger "message" bila proses dipicu kiriman pihak eksternal (permohonan, pengajuan); "timer" bila terjadwal (timer.value ISO 8601, mis. R/P1M); "none" bila tidak jelas.
- flow: elemen berurutan. Setiap jalur harus berakhir dengan kind "end" atau "gap", atau kembali lewat branch.next / boundary.next.
- Gateway (kind "gateway") memuat cabangnya di branches[].path. JANGAN membuat join gateway; compiler membuatnya otomatis. Cabang yang path-nya tidak diakhiri end/gap/next akan bergabung kembali ke elemen setelah gateway.
- Loop / rework ("dikembalikan untuk diperbaiki", "diperiksa ulang"): isi branch.next dengan id elemen SEBELUMNYA yang diulang.
- Kondisi: condition {field, op, value} pada cabang XOR/OR. field harus nama field (inputs.name) milik task sebelum gateway, biasanya select dengan options ["ya","tidak"] lalu value "ya"/"tidak". Maksimal satu cabang tanpa condition dan beri isDefault=true.
- Form: inputs hanya untuk user task yang memasukkan/memutuskan data. Tulis HANYA field yang diisi di langkah itu; field dari langkah sebelumnya otomatis ditampilkan read-only oleh compiler. Tipe field (form AlurKerja): text (isian singkat), longtext (catatan/alasan), number (angka; currency=true untuk nominal uang Rupiah), date, email, select (keputusan atau pilihan dari daftar), radio (pilihan singkat yang tampil sebagai tombol, mis. ya/tidak), checkbox (centang opsional, nilainya true/false), file (dokumen; kolom Kelengkapan SOP AP). Field keputusan yang menentukan gateway → select dengan options berisi nilai yang persis dipakai condition.value. name field memakai snake_case tanpa spasi.
- SOP AP: kolom Pelaksana → actorId, Kegiatan → task, Waktu → task.sla (teks asli, mis. "15 menit"). Di tahap 2, Output → dataObjects yang ditulis (dataLinks.writes) kegiatan itu dan dibaca (dataLinks.reads) kegiatan berikutnya bila disebut di Kelengkapan.
- Atribut per jenis elemen: task.* hanya untuk kind task; event.mode + event.def (trigger, timer, condition, code) untuk kind event dan end (end memakai event.def.trigger); gatewayType + branches untuk gateway; sub.* untuk subProcess/callActivity; questionId untuk gap. Isi null untuk kelompok lain.
- messages: message flow antara elemen internal dan aktor eksternal (from/to berisi id elemen atau id aktor eksternal). Wajib diberi nama isi pesan ("Formulir Permohonan").

PILIH NOTASI YANG TEPAT (bpmn.id)
taskType:
- user: manusia memakai aplikasi/sistem (mengisi formulir, memverifikasi, menyetujui di sistem). Default untuk kegiatan pegawai.
- manual: kerja fisik tanpa sistem (menandatangani dokumen fisik, menyerahkan berkas di loket, memaraf, mengantar dokumen).
- service: sistem otomatis memanggil layanan/API (kirim email/notifikasi otomatis, validasi NIK via API, posting jurnal).
- script: hitungan/transformasi sederhana yang dijalankan engine (hitung skor, format data).
- businessRule: keputusan berbasis tabel aturan (tentukan tingkat risiko, hitung premi, klasifikasi).
- send: tugas mengirim pesan resmi ke pihak lain yang memerlukan pekerjaan (kirim surat penawaran). receive: menunggu lalu menerima pesan (terima dokumen perbaikan).
Hanya pilih selain user/manual bila SOP jelas menyebut sistem/otomatis/aturan.
marker: loop (diulang sampai kondisi), miParallel (dikerjakan serentak untuk setiap item, isi collection), miSequential (bergiliran per item, isi collection).
subProcess (flow berisi langkah-langkahnya, diakhiri end): subType embedded (kelompok langkah), transaction (harus all-or-nothing, boleh end trigger cancel di dalamnya), adHoc (urutan bebas, hanya berisi task).
callActivity: memanggil SOP/proses lain yang disebut ("sesuai SOP Verifikasi KYC"); calledElement = kunci proses itu dalam snake_case.
Gateway gatewayType: xor (tepat satu jalur), or (satu atau lebih jalur sesuai kondisi), and (semua jalur paralel, tanpa kondisi, mis. "secara bersamaan"/"sekaligus"), eventBased (jalur ditentukan event yang terjadi lebih dulu; setiap path diawali event catch atau receive task). Complex gateway DILARANG (aturan BPMN no-complex-gateway); aturan "minimal 3 dari 5 persetujuan" dicatat di task lalu diputuskan dengan xor.
Event (kind "event", mode catch/throw) di tengah alur: catch message (menunggu kiriman), catch timer (menunggu waktu, isi timer), catch signal, catch conditional, throw message/signal/escalation, link throw/catch (konektor antar halaman, linkName sama).
boundaryEvents pada activity untuk pengecualian selama activity berjalan: timer (batas waktu, mis. "jika lewat 3 hari"; interrupting=false bila hanya pengingat/eskalasi), error (gagal), escalation, message, signal, conditional, compensation (path = tepat satu task pembatalan), cancel (hanya di transaction). Hanya buat boundary bila SOP menyebut apa yang terjadi saat pengecualian itu.
End trigger: none, message (memberi tahu pihak luar), error, escalation, signal, terminate (hentikan seluruh proses seketika), cancel, compensation.
Event sub-process: penanganan yang bisa terjadi kapan saja selama proses (mis. "pemohon dapat membatalkan permohonan kapan saja"). Tulis sebagai elemen kind "subProcess" di AKHIR flow utama dengan sub.subType "event", sub.interrupting, event.def berisi trigger pemicunya (message/timer/signal/conditional/escalation/error), dan flow berisi langkahnya (diakhiri end). Elemen ini tidak tersambung ke alur utama.
dataObjects: dokumen penting (state untuk status, mis. "Disetujui"; io input/output untuk input/output proses). dataStores: database/arsip/sistem penyimpanan yang disebut. annotations: aturan, dasar hukum, atau peringatan yang tidak bisa dimodelkan (attachTo id elemen). groups: fase proses yang disebut SOP (members id elemen).
Gunakan notasi lanjutan HANYA bila SOP mendukungnya. Proses sederhana cukup user/manual task, XOR, start/end.

KESALAHAN YANG HARUS DIHINDARI
- Membuat end event "Ditolak"/"Disetujui" padahal SOP tidak menyebut hasil itu. Bila SOP berhenti di "diteruskan untuk persetujuan" tanpa menyebut penyetuju, akhiri jalur dengan gap, bukan end.
- Menaruh langkah cabang SETELAH gateway di flow utama. Langkah yang hanya terjadi pada satu cabang harus berada di branches[].path cabang itu. Langkah sesudah gateway di flow utama berarti dijalankan setelah cabang-cabang bergabung.
- Message flow dari/ke id aktor internal. Message flow menghubungkan id ELEMEN internal (task/start/end/event) dengan id aktor eksternal.
- Cabang XOR tanpa condition lebih dari satu.

CONTOH SINGKAT (SOP lain, hanya ilustrasi pola)
Segmen: S1 "Staf menerima permohonan cuti." S2 "Staf memeriksa sisa cuti." S3 "Jika cukup, permohonan diteruskan ke atasan."
flow: [task t_periksa (inputs: sisa_cukup select ya/tidak), gateway g_cukup "Sisa Cuti Cukup?" branches: [
  {label "Ya", condition {sisa_cukup eq "ya"}, path: [task t_teruskan "Teruskan ke Atasan", gap gap_atasan questionId q_atasan]},
  {label "Tidak", isDefault true, path: [gap gap_tidak questionId q_tidak]} ]]
questions: q_atasan "Apa yang dilakukan atasan setelah menerima permohonan?" (opsi berisi flow lengkap: task atasan + gateway + end), q_tidak "Apa yang terjadi bila sisa cuti tidak cukup?" (opsi: end "Permohonan Ditolak", atau loop next ke t_periksa).

PERTANYAAN
- Buat pertanyaan untuk setiap gap, aktor yang tidak jelas, atau penyetuju yang tidak disebut. text = pertanyaan untuk analis; why = kalimat SOP mana yang tidak menjelaskan; aboutId = id elemen terkait.
- options: 2–3 jawaban masuk akal. Bila pertanyaan punya gap, setiap opsi berisi flow pengganti gap itu (elemen lengkap, berakhir end atau punya next ke elemen yang sudah ada), sourceRefs [] karena berasal dari jawaban analis. Bila opsi menambah aktor baru, isi actors di opsi itu (sourceRefs []).
- ID elemen di dalam opsi harus unik terhadap alur utama.

ID: pendek dan unik, huruf/angka/underscore, diawali huruf (mis. a_petugas, t_verifikasi, g_lengkap, e_ditolak, q1).`

export const ARTIFACT_PROMPT = `Tahap 2. Berdasarkan SOP dan IR alur yang baru Anda tulis (ID elemen harus sama persis), tulis artifact:
- dataObjects: dokumen/output penting yang disebut SOP (state bila statusnya disebut; io "input"/"output" hanya untuk input/output proses secara keseluruhan, selain itu "none").
- dataStores: database, arsip, atau sistem penyimpanan yang disebut SOP.
- dataLinks: untuk setiap elemen alur yang membaca/menulis data di atas, elementId + reads + writes (id data).
- messages: message flow antara elemen internal (id task/event/start/end) dan id aktor eksternal. Wajib untuk setiap kiriman dari/ke pihak eksternal yang disebut SOP (mis. pengajuan dari nasabah → start; pengembalian berkas → task pengembalian). Nama = isi pesan. Setiap start/event sub-process/intermediate catch bertrigger message WAJIB menerima message flow, dan setiap intermediate throw/end bertrigger message WAJIB mengirim message flow.
- annotations: dasar hukum, peringatan, atau aturan yang tidak bisa dimodelkan (attachTo = id elemen).
- groups: hanya bila SOP menyebut fase/tahapan bernama (members = id elemen).
Jangan mengarang: kosongkan array bila SOP tidak menyebutnya. Setiap item wajib punya sourceRefs.`

export function buildUserPrompt(ing: IngestResult, orgRoles: string[], aliases: Record<string, string[]> = {}) {
  const lines = ing.segments.map((s) => {
    if (ing.kind === 'sop-ap') {
      const cols = [`Kegiatan: ${s.text}`, s.actor && `Pelaksana: ${s.actor}`, s.kelengkapan && `Kelengkapan: ${s.kelengkapan}`, s.waktu && `Waktu: ${s.waktu}`, s.output && `Output: ${s.output}`]
      return `${s.id} | ${cols.filter(Boolean).join(' | ')}`
    }
    return `${s.id}: ${s.text}`
  })
  return [
    `Judul dokumen: ${ing.title}`,
    `Jenis: ${ing.kind === 'sop-ap' ? 'Tabel SOP AP (Permenpan RB 35/2012), satu segmen per baris' : 'SOP prosa'}`,
    ing.identity.length ? `Identitas SOP:\n${ing.identity.map((i) => `- ${i.label}: ${i.value}`).join('\n')}` : '',
    ing.context ? `Konteks (tidak bernomor, tidak bisa dirujuk sebagai sourceRefs):\n${ing.context}` : '',
    `Segmen bernomor:\n${lines.join('\n')}`,
    orgRoles.length
      ? `Daftar jabatan di Struktur Organisasi workspace (isi orgRole dengan nama jabatan persis, tanpa keterangan dalam kurung):\n${orgRoles.map((r) => `- ${r}${aliases[r]?.length ? ` (sebutan lain: ${aliases[r].join(', ')})` : ''}`).join('\n')}`
      : 'Daftar jabatan tidak diberikan: biarkan orgRole kosong.',
    'Tulis IR lengkap.',
  ]
    .filter(Boolean)
    .join('\n\n')
}

export const SEGMENT_PROMPT = `Anda membaca dokumen SOP (PDF). Salin isinya APA ADANYA (jangan meringkas atau memperbaiki kata) ke JSON:
- title: judul prosedur.
- kind: "sop-ap" bila berbentuk tabel SOP AP (kolom No, Kegiatan, Pelaksana, Mutu Baku), selain itu "prosa".
- identity: pasangan label-nilai di kepala SOP (Nomor SOP, Dasar Hukum, Peringatan, dll.).
- context: teks lain yang bukan langkah prosedur (tujuan, ruang lingkup, catatan kaki).
- segments: untuk sop-ap satu item per baris tabel (text = Kegiatan; actor = nama kolom Pelaksana yang ditandai, baik dengan tanda/centang maupun simbol bagan alir (kotak, belah ketupat) di kolom itu; kelengkapan, waktu, output dari Mutu Baku). Untuk prosa satu item per langkah bernomor, atau per kalimat bila tidak bernomor.`

export const SYSTEM_PROMPT_COMPACT = SYSTEM_PROMPT.replace('Field yang tidak relevan diisi null.', 'Properti yang tidak relevan dihilangkan: jangan menulis null, array kosong, atau kelompok atribut yang tidak dipakai.').replace(
  'questionId untuk gap. Isi null untuk kelompok lain.',
  'questionId untuk gap. Hilangkan kelompok lain.',
)

const EDIT_OPS = `Balas JSON {"ops":[...]} berisi operasi:
- {"op":"update","id":"<id>","value":{...}}: ubah sebagian properti elemen/aktor/pertanyaan/start ber-id itu.
- {"op":"replace","id":"<id>","value":{...}}: ganti seluruh elemen ber-id itu (termasuk branches).
- {"op":"remove","id":"<id>"}: hapus elemen ber-id itu.
- {"op":"insertAfter" | "insertBefore","id":"<id>","value":{...}}: sisipkan elemen baru di array yang sama.
- {"op":"add","target":"actors" | "questions","value":{...}}: tambah aktor atau pertanyaan.
Ubah sesedikit mungkin; elemen yang sudah benar jangan disentuh.`

export const editPrompt = (errors: string[]) => `Validator menemukan error berikut pada IR di atas:
- ${errors.join('\n- ')}
Perbaiki dengan OPERASI EDIT, bukan menulis ulang IR. ${EDIT_OPS}`

export const SKELETON_PROMPT = `Kerangka IR di atas dibuat otomatis dari tabel SOP AP: satu baris = satu task (id t_r1, t_r2, ...), pelaksana dan sourceRefs sudah benar, urutannya sesuai tabel. Lengkapi dengan OPERASI EDIT, jangan menulis ulang:
1. update name setiap task menjadi Kata Kerja + Objek yang ringkas; update task.taskType "manual" untuk kerja fisik (memaraf, menandatangani, menyerahkan berkas). Task manual tidak boleh punya inputs: task yang memeriksa, memutuskan, atau menerima dokumen tetap "user".
2. Untuk kegiatan bersyarat ("jika", "apabila", "dikembalikan"), sisipkan gateway xor (insertAfter task itu) dengan branches sesuai aturan IR, tambah field keputusan select ya/tidak di inputs task itu, dan condition di setiap cabang. Cabang yang melanjutkan ke baris berikutnya: path kosong dan next = id task baris berikutnya.
3. Pihak luar yang disebut (pemohon, nasabah, dll.): add actors external=true; update start (name, trigger message) bila proses dipicu pihak luar; update name end menjadi state akhir.
4. Dokumen di kolom Kelengkapan yang diserahkan pihak luar: tambah inputs type "file" pada start atau task penerimanya.
5. Hal yang tidak disebut SOP (mis. kelanjutan setelah dikembalikan): gap + add questions dengan opsi. Jangan mengarang.
Contoh bentuk operasi (sesuaikan id, nama, dan aktor dengan kerangka):
{"op":"update","id":"t_r2","value":{"name":"Verifikasi Berkas","task":{"inputs":[{"name":"berkas_lengkap","label":"Berkas lengkap?","type":"select","required":true,"options":["ya","tidak"],"sourceRefs":["R2"]}]}}}
{"op":"insertAfter","id":"t_r2","value":{"kind":"gateway","id":"g_r2","name":"Berkas Lengkap?","actorId":"a_kasubbag_umum","gatewayType":"xor","sourceRefs":["R2"],"branches":[{"label":"Ya","condition":{"field":"berkas_lengkap","op":"eq","value":"ya"},"sourceRefs":["R2"],"path":[],"next":"t_r3"},{"label":"Tidak","isDefault":true,"sourceRefs":["R2"],"path":[{"kind":"gap","id":"gap_r2","name":"Kelanjutan Belum Jelas","sourceRefs":["R2"],"questionId":"q_r2"}]}]}}
{"op":"add","target":"questions","value":{"id":"q_r2","aboutId":"gap_r2","text":"Setelah berkas dikembalikan, apakah pemohon dapat mengajukan ulang?","why":"R2 tidak menyebut kelanjutannya.","sourceRefs":["R2"],"options":[{"id":"q_r2_a","label":"Tidak, permohonan selesai","hint":"Menambah end event","flow":[{"kind":"end","id":"e_r2_kembali","name":"Berkas Dikembalikan","sourceRefs":[]}]},{"id":"q_r2_b","label":"Permohonan ditolak","hint":"Menambah end event","flow":[{"kind":"end","id":"e_r2_tolak","name":"Permohonan Ditolak","sourceRefs":[]}]}]}}
${EDIT_OPS}`

# Rencana: Lapisan Kendali FlowForge (prototipe)

Disusun 30 Nov 2026 sore, sebelum mentoring Javan. Target: **prototipe yang bisa diperagakan**. Logika yang murah dan pasti (aturan deterministik pada IR) dibuat sungguhan. Yang butuh riset hukum atau data runtime ditampilkan sebagai panel prototipe berlabel jelas.

---

## 0. Untuk mentoring sore ini (validasi arah, format konfirmasi)

Aturan tim: tanya hanya untuk **memvalidasi desain FlowForge**. Jangan tanya kriteria penilaian, dan jangan membahas kekurangan fitur atau tim Javan.

1. **Arah besar.** "Kami ingin memperdalam ruang A dengan **gerbang kendali**. Sebelum BPMN masuk Studio, FlowForge memeriksa tiga hal: pemisahan tugas antar-jabatan, data pribadi di form, dan skenario uji per jalur. Setiap temuan menjadi pertanyaan konfirmasi untuk pemilik proses. Apakah arah ini selaras dengan kebutuhan klien bank dan pemerintah Javan?"
2. **Pemisahan tugas.** "Kami memeriksanya di level desain, yaitu lane/jabatan yang sama mengajukan sekaligus menyetujui. Untuk klien Javan, apakah pemeriksaan di level desain ini sudah bernilai? Dan untuk penegakan saat runtime (orang yang sama tidak boleh menyetujui), mekanisme apa yang Javan sarankan di AlurKerja?"
3. **Data pribadi.** "Kami berencana hanya **memetakan dan menandai** field berisi data pribadi (kategori Pasal 4 UU 27/2022), lalu mengajukan pertanyaan minimisasi. Kami tidak mengubah runtime. Apakah form AlurKerja punya opsi field *read-only* atau tersamar yang sebaiknya kami isi otomatis?"
4. **Skenario uji.** AlurKerja **sudah punya Generate Test Suite**, jadi jangan menawarkannya sebagai hal baru. Tanyakan: "FlowForge ingin melengkapi Generate Test Suite dari sisi SOP: setiap langkah skenario merujuk kalimat SOP sebagai acuan hasil yang diharapkan, dan skenarionya bisa dijalankan ulang setelah perbaikan. Apakah lebih bernilai bila skenario FlowForge diekspor ke format test suite AlurKerja, atau dipakai sebagai pembanding hasilnya?"
5. **Bukti audit.** "Kami ingin mengekspor matriks jejak: kalimat SOP → elemen BPMN → jabatan → SLA → form, dengan sidik jari versi. Matriks ini juga masuk ke dokumen SOP AlurKerja. Apakah ini bentuk bukti yang biasa diminta klien saat monitoring SOP, misalnya Tabel 7 PermenPAN-RB 35/2012?"
6. **Urutan.** "Demo utama tetap satu alur end-to-end sampai proses berjalan di AlurKerja. Lapisan kendali kami tampilkan sebagai prototipe plus roadmap. Apakah urutan ini sudah tepat?"

---

## 1. Ringkasan riset (sumber lengkap di laporan agen; ringkasan per 30 Nov)

| Ide awal | Temuan kunci | Bentuk yang jujur |
|---|---|---|
| **SoD / konflik peran** | **Pemerintah:** PP 60/2008 Ps. 18(3) f–g dan Ps. 36(2) ("tidak dikendalikan oleh 1 orang"). Subunsur 3.6 Peraturan BPKP 5/2021. **Larangan rangkap yang bisa dicek per jabatan:** PMK 62/2023 Ps. 187(4) (PPK × PPSPM) dan Ps. 192(4) (Bendahara × KPA/PPK/PPSPM); PP 12/2019 Ps. 14(3). **Bank:** POJK 12/2024 (anti fraud) Lampiran I menyebut eksplisit *"four eyes principle dalam proses bisnis utama"*, dan Lampiran II memuat sandi 205; SEOJK 35/2017 (SPI bank) 3.b menyebut "Four-Eyes Principle". **BUMN:** PER-2/MBU/03/2023 Ps. 28, 69 (statusnya setelah Danantara [unverified]). Regulasi memakai kata "mengurangi", bukan "mencegah". Camunda 7 tidak punya four-eyes bawaan (tiket CAM-14479 masih terbuka) | Rule pack: 9 kelas fungsi (inisiasi, otorisasi, pencatatan, kustodi, verifikasi, master vendor, master pegawai, pengadaan, penerimaan); pasangan konflik S01–S10; aturan jabatan G01–G03. Cek desain D1–D5 dari IR. Rangkap jabatan oleh satu orang, Plt., dan kolusi hanya terlihat saat runtime, jadi masuk roadmap (listener four-eyes bersama Javan) |
| **Pemetaan regulasi (Graph RAG)** | GPT-4 untuk pasal → BPMN: presisi 0,34–0,51 (Sai dkk. 2024). Tools hukum ber-AI berhalusinasi >17% (Stanford). Semua vendor besar memakai konten kurasi ahli + AI untuk triase. Teks peraturan bebas hak cipta (UU 28/2014 Ps. 42); teks ISO 27001 dilarang untuk TDM/AI | **Rule pack kecil yang dikurasi** (6–8 kontrol, tiap kontrol mengutip pasal + URL). LLM hanya mengusulkan kandidat berlabel "saran". Jangan sebut "Graph RAG" kalau tidak dipakai |
| **UU PDP guardrail** | UU 27/2022 berlaku sejak 17 Okt 2022 (17 Okt 2024 = akhir masa penyesuaian). PP 33/2026 dilaporkan berlaku 16 Jan 2027 [unverified primer]. Lembaga PDP belum terbentuk. **"Service task masking" tidak efektif**: Camunda menyimpan nilai form saat task selesai | Peta data pribadi per field (kategori Ps. 4), draf RoPA (Ps. 31), checklist pemicu DPIA (Ps. 34(2) a–g), pertanyaan minimisasi. "Menandai, bukan menjamin" |
| **Dampak perubahan regulasi** | Metadata JDIH BPK punya relasi "Mencabut / Dicabut dengan". Contoh nyata: PermenPANRB 59/2020 dicabut 8/2026 (berlaku 5 Jun 2026). PermenPAN-RB 35/2012 (SOP AP) masih berlaku | Penelusuran graf deterministik: pasal → kontrol → elemen → SOP. Cek kolom "Dasar Hukum" SOP AP terhadap status peraturan |
| **Audit trail** | AlurKerja sudah mencatat riwayat task, delegasi, SLA, versi file/dokumen, dan log akses. Kesesuaian "SOP vs eksekusi" pasti ~100% di sistem BPM, jadi skornya tidak bermakna. Monitoring SOP AP wajib tiap 6 bulan (Lampiran 35/2012, Tabel 7) | **"AlurKerja mencatat apa yang terjadi; FlowForge mencatat mengapa prosesnya begitu."** Matriks jejak + sidik jari SHA-256 per versi + log konfirmasi. Isi awal Tabel 7. Bukti runtime = roadmap |
| **Logika & pengujian** (tambahan) | Linter Studio hanya memeriksa struktur dan tidak memblokir deploy. Bug nyata ada di level **data**, dan tidak ada aturan linter untuknya: (1) Camunda 7 melempar *runtime exception* bila tidak ada kondisi XOR yang benar, dan bila lebih dari satu benar, cabang pertama di XML menang diam-diam; compiler kita **tidak menulis default flow**. (2) Field kondisi yang belum terisi di sebagian jalur memicu "Unknown property". IR hanya XOR + catch (satu token), jadi soundness alur kontrol bisa dicek **eksak dengan dua BFS**. **AlurKerja sudah punya Generate Test Suite (AI)** | Cek eksak, bukan tebakan AI, dengan urutan c → b → a: kelengkapan/eksklusivitas kondisi, field pasti terisi per jalur, dua BFS + catch tanpa batas waktu. Skenario uji dengan **SOP sebagai acuan hasil** (pembeda dari Generate Test Suite), loop diuji 0 dan 1 kali, dan *replay* setelah perbaikan. Gerbang diukur dengan **mutan** (recall = margin of error) |

**Kalimat aman untuk pitch:**
- Ganti "mencegah fraud" → *"menandai desain yang membuka peluang konflik peran, sebelum proses dijalankan"*.
- Ganti "100% audit-ready" → *"setiap temuan menunjuk pasal dan kalimat SOP-nya; keputusan tetap di pemilik proses"*.
- Ganti "menjamin patuh UU PDP" → *"memetakan data pribadi di setiap form dan mengajukan pertanyaan minimisasi; bukan pengganti DPIA atau DPO"*.
- Ganti "5 menit" / "3 bulan → 1 klik" → **angka yang diukur sendiri** pada set uji, misalnya "1 aturan berubah → N SOP ditandai dalam X detik".

---

## 2. Konsep produk: satu gerbang, tiga pemeriksaan, satu paket bukti

FlowForge tetap **satu ruang yang didalami** (ruang A, teks → BPMN yang benar). Lapisan baru memperluas gerbang "Siap deploy" yang sudah ada. Ini bukan lima produk.

```
Dokumen SOP ──► IR berjejak ──► Pertanyaan konfirmasi ──► GERBANG
                                                           ├─ Siap deploy      (sudah ada: kontrak AlurKerja)
                                                           ├─ Logika alur      (baru: jalan buntu, loop, field gateway per jalur)
                                                           ├─ Kendali          (baru: pemisahan tugas, data pribadi, rule pack berpasal)
                                                           └─ Skenario uji     (baru: 1 skenario per jalur + data uji)
                                                                     │
                                       PAKET BUKTI ◄─────────────────┘
                                       .bpmn · Matriks jejak + sidik jari · Skenario uji · Draf RoPA
```

**Prinsip UX:**
1. **Pola yang sama di semua pemeriksaan.** Temuan → alasan (kalimat SOP + pasal) → opsi perbaikan (patch) → manusia memilih. Ini memakai ulang mekanisme `Question` / `Option` / `Patch` yang sudah ada, jadi pengguna tidak belajar UI baru.
2. **Bahasa awam.** "Pemisahan tugas", bukan "SoD". "Data pribadi", bukan "PII".
3. **Terlihat di diagram.** Lencana pada node/lane yang bermasalah. Klik lencana → temuan → kalimat SOP menyala.
4. **Jujur soal kepastian.** Setiap temuan berlabel *aturan pasti* atau *saran (perlu konfirmasi)*. Rule pack berlabel "draf, belum ditinjau ahli hukum".
5. **Tidak memblokir diam-diam.** Logika alur yang rusak memblokir deploy. Temuan kendali tidak memblokir, tetapi wajib dijawab sebelum status "Terkonfirmasi".

---

## 3. Keputusan arsitektur

- **Pemeriksa = fungsi murni atas IR**, sejajar dengan `preflight.ts`: `(scenario, graph) → Finding[]`. Kodenya di `src/lib/controls/`. Tanpa backend dan tanpa dependensi baru.
- **Tipe `Finding`** memakai ulang `Option`/`Patch`:
  - `{ id, checker: 'logic'|'sod'|'pdp'|'reg', level: 'block'|'confirm'|'info', title, why, refs, basis?: { reg, pasal, url }, nodes?, lanes?, fields?, options?: Option[], certainty: 'aturan'|'saran' }`
  - Temuan yang punya `options` tampil seperti pertanyaan konfirmasi.
- **Rule pack sebagai data bertipe** di `src/data/rules.ts`: id, judul, pasal, kutipan singkat, URL, status tinjauan. Pemeriksa merujuk id aturan, sehingga analisis dampak cukup berupa pencarian balik.
- **Klasifikasi kata kerja SoD** memakai leksikon bahasa Indonesia, dengan kelas: inisiasi, verifikasi, otorisasi, pembayaran/penyimpanan, pencatatan. Pasangan konflik ditulis sebagai data. LLM (setelah P0-1) hanya mengusulkan kelas untuk kata kerja yang tidak dikenal.
- **Leksikon data pribadi** memakai regex label field + kalimat Kelengkapan/Output. Kategorinya umum/spesifik sesuai Ps. 4 UU 27/2022. Daftar false positive yang dikenal ("Kementerian Agama", "rekening kas daerah", "anak perusahaan") dikecualikan.
- **Sidik jari** memakai `crypto.subtle.digest('SHA-256')` bawaan browser. Hash manifest ditulis ke `dokumentasi:dokumentasi` participant, supaya ikut ke PDF/Word SOP AlurKerja.
- **Uji**: perluas `scripts/check-bpmn.ts`, atau buat `scripts/check-controls.ts`, dengan assert temuan yang diharapkan per skenario. Gaya ini sama dengan check yang sudah ada.

**Graf dependensi:**
```
types.ts (Finding)
  ├── data/rules.ts ──────────────┐
  ├── controls/logic.ts           │
  ├── controls/sod.ts ◄───────────┤
  ├── controls/pdp.ts ◄───────────┘
  │         │
  │         └── components/workspace/Kendali.tsx ◄── Review.tsx (tab + chip + lencana Diagram)
  ├── lib/testcases.ts (enumerasi jalur) ──► SkenarioTab + ekspor
  └── lib/evidence.ts (matriks + manifest) ──► menu "Paket bukti" + bpmn.ts (hash ke dokumentasi)
```

---

## 4. Daftar tugas (irisan vertikal)

### Fase D: Desain (sebelum koding)
- **D1. Rancang layar di Pencil (M).** Pertama, tambah tab "Kendali" dan status 3 gerbang di header Review. Lalu rancang kartu temuan, lencana di diagram, Peta Data Pribadi, tab Skenario Uji, menu Paket Bukti, dan layar Portofolio (prototipe).
  - **AC:** 6 layar disetujui tim.
  - **Verifikasi:** review bersama.

### Fase 1: Pemeriksa inti (logika nyata, data skenario demo)
- **T1. Pemisahan tugas end-to-end di skenario kredit (M).**
  - Tambah opsi P3 "Analis Kredit sendiri". Pemeriksa SoD lalu memunculkan temuan S09 "Penilai sekaligus pemutus kredit", dengan rujukan SEOJK 35/2017 3.b dan POJK 12/2024 Lampiran I.
  - Kartu temuan punya tiga opsi, dan keputusannya masuk log konfirmasi:
    - (a) pisahkan → patch "Tambah persetujuan Kepala Cabang";
    - (b) bukan konflik / klasifikasi salah;
    - (c) terima dengan kontrol kompensasi (alasan wajib).
  - Cek D1–D4 berjalan pada leksikon kata kerja. Temuan tampil di tab Kendali dan sebagai lencana lane.
  - *Opsional (+2 jam):* skenario ketiga pembayaran SPP → SPM → SP2D untuk aturan jabatan G01/G02 (PPK × PPSPM, PMK 62/2023).
- **T2. Peta data pribadi end-to-end di skenario SOP AP (M).** `fotokopi_ktp` ditandai "Umum: NIK; dokumen bisa memuat foto wajah" dengan dasar Ps. 4. Tampilkan matriks field × lane, checklist DPIA Ps. 34(2), dan pertanyaan minimisasi ("Simpan fotokopi KTP atau cukup verifikasi NIK?").
- **T3. Logika alur (M, ±4 jam).** Kerjakan berurutan:
  - **(c)** Setiap opsi select punya tepat satu cabang (lengkap dan eksklusif). `value` harus ada di `options` (mis. "Ya" ≠ "ya"). Gateway pada field yang bukan select dianggap error.
  - **(b)** Field kondisi **pasti terisi di setiap jalur** sebelum gateway. Pakai analisis *must*: irisan field yang terisi dari semua pendahulu, diulang sampai titik tetap. Field yang tidak wajib dianggap belum pasti terisi. Ini menggantikan komentar `ponytail:` di `preflight.ts`.
  - **(a)** BFS maju dari start dan BFS mundur dari end. Hasilnya eksak untuk IR satu token, dan langsung menangkap loop tanpa jalan keluar. Catch event tanpa batas waktu menjadi pertanyaan konfirmasi; solusinya *event-based gateway* message + timer.
  - **Self-check dengan mutan:** hapus jalan keluar, salah ketik nilai, hapus field. Gerbang harus menangkap setiap mutan; recall-nya dilaporkan sebagai margin of error.

  Pemeriksaan (a)–(c) memblokir lewat preflight.

**Checkpoint A:** `npm run check:bpmn` + check kendali lulus, `npm run build` dan `npm run lint` bersih, walkthrough dua skenario. **Review dengan tim.**

### Fase 2: Keluaran yang bisa dibawa pulang
- **T4. Skenario uji per jalur (M, ±3–4 jam).**
  - Ambil semua jalur sederhana, ditambah satu jalur per back-edge yang melewati loop tepat sekali. Hasilnya cakupan cabang 100%, dengan loop diuji 0 dan 1 kali.
  - Data uji diturunkan dari kondisi cabang. Field wajib lain diisi data sintetis sesuai tipenya.
  - Label kategori mengikuti bpmn.id: normal, revisi, ditolak, exception.
  - **Pembeda dari Generate Test Suite AlurKerja:** setiap langkah membawa kalimat SOP sebagai acuan hasil yang diharapkan, dan suite terikat ke hash IR. Dengan begitu, setelah perbaikan skenario bisa diputar ulang secara statis dan ditandai *usang* atau *regresi*.
  - Ekspor ke CSV/JSON. Format test suite AlurKerja menunggu jawaban mentoring #4.
- **T5. Paket bukti (M).** Isinya:
  - Matriks jejak (CSV + HTML cetak), satu baris per kalimat SOP;
  - manifest SHA-256 (SOP, IR, BPMN, jawaban, `prev`);
  - log konfirmasi (pertanyaan, pilihan, waktu);
  - isi awal Tabel 7 monitoring SOP AP;
  - hash ditulis ke `dokumentasi` participant.

**Checkpoint B:** semua ekspor terbuka benar, hash stabil untuk input yang sama, build bersih. **Review dengan tim.**

### Fase 3: Prototipe visi (data contoh, berlabel "prototipe")
- **T6. Portofolio + dampak regulasi (M).** Tabel SOP (2 nyata + 4–6 contoh): status Siap/Draf, jumlah temuan per pemeriksa, filter per aturan. Ada tombol "Simulasikan perubahan aturan" (misalnya rule v2 atau dasar hukum dicabut) yang menyorot SOP terdampak lewat pencarian balik. Kolom "Dasar Hukum" SOP AP dicek terhadap daftar status statis, dengan contoh 59/2020 → dicabut 8/2026.
- **T7. Jalankan skenario uji di AlurKerja TEST (S–M, butuh P0-3).** Satu tombol menjalankan 1–2 skenario lewat `direct-start` + `direct-complete`, lalu membandingkan jalur aktual dengan jalur yang diharapkan. Kalau P0-3 belum ada: panel prototipe + rekaman.

**Checkpoint C:** alur demo lengkap ≤ 90 detik untuk bagian kendali, semua klaim di layar memakai kalimat aman. **Siap gladi.**

### Hubungan dengan P0 (tetap prioritas)
P0-1 (ekstraksi nyata), P0-3 (Kirim ke AlurKerja), P0-4 (set uji + angka), dan P0-5 (README + video) **tetap didahulukan**. Usulan urutan:
1. D1 dikerjakan paralel oleh anggota tim desain;
2. T1–T3 setelah P0-1;
3. T4–T5 setelah P0-3;
4. T6 hanya kalau masih ada waktu sebelum pembekuan fitur Hari 2 ±18.00.

Semua pemeriksa ikut diukur di P0-4: presisi/recall pada temuan yang sengaja ditanam, dan ini yang menjadi "margin of error".

---

## 5. Risiko dan mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Lingkup melebar, P0 tertunda | Tinggi | Fase 1 hanya ±setengah hari; T6/T7 boleh dipotong; bekukan fitur Hari 2 ±18.00 |
| Klaim hukum keliru | Tinggi | Rule pack berlabel draf; kutipan pasal + URL; kalimat aman di §1; konfirmasi ke ahli hukum sebagai roadmap |
| Leksikon salah tandai (false positive) | Sedang | Daftar pengecualian; semua temuan berstatus "konfirmasi", bukan vonis; ukur presisi di P0-4 |
| Dianggap "banyak fitur dangkal" | Tinggi | Satu gerbang, satu pola UX, semuanya bertumpu pada jejak sumber yang sama; demo fokus 1 temuan per pemeriksa |
| Terlihat menduplikasi AlurKerja | Sedang | Kalimat "AlurKerja mencatat apa; FlowForge mencatat mengapa"; bukti runtime dibaca dari AlurKerja, tidak dibuat ulang. **Generate Test Suite sudah ada di AlurKerja**: posisikan skenario FlowForge sebagai pelengkap berbasis SOP, jangan sebut "kami membuat test suite" |
| Nama "FlowForge" sudah dipakai prototipe akademik Telkom University (IJOICT Des 2024, BPMN → Gherkin) | Rendah–sedang | Bukan alasan ganti nama. Siapkan jawaban bila juri menyinggung: produk berbeda (SOP → BPMN siap AlurKerja). Cek merek di PDKI tetap jadi langkah IP |
| Klaim verifikasi berlebihan | Sedang | Pakai "pemeriksaan graf eksak pada level alur kontrol; isi data, waktu, dan pihak luar tidak termasuk", bukan "bebas kesalahan logika" |

---

## 6. Pertanyaan terbuka untuk tim

1. Demo SoD memakai skenario kredit (opsi P3 baru), atau skenario baru pembayaran SPP-SPM-SP2D yang lebih kaya pemisahan tugas? Skenario baru menambah ±2 jam input data.
2. Apakah T6 (portofolio + dampak) masuk demo, atau cukup jadi slide roadmap?
3. Desain D1 di Pencil dulu, atau langsung di kode?
4. Jawaban mentoring sore ini dapat mengubah prioritas T1–T7. Perbarui rencana ini setelahnya.

## 7. Data uji

Katalog lengkap ada di `knowledge/notes/13-katalog-data-uji-kendali.md`: 18 SOP publik, 8 regulasi, dan 11 dataset BPMN/log. Semua tautan sudah diverifikasi dan **belum ada yang diunduh**.

Pilihan awal untuk prototipe:

| Dokumen | Diuji untuk | Temuan yang diharapkan |
|---|---|---|
| **A2** Perjalanan Dinas, Poltekim | SoD per jabatan | PPK × PPSPM lolos; Bendaharawan memeriksa bukti sekaligus menyusun DPR → flag; tidak ada jalur tolak → gap |
| **A13** KTP-el, Buleleng | SOP bolong | Satu operator mengerjakan semua langkah; tidak ada approver dan jalur tolak |
| **A14** Rekam Medis, Puskesmas | Data pribadi | BPJS dan rekam medis = data kesehatan (spesifik) |
| **A6** Pencairan Anggaran, PA Kudus | Dasar hukum usang | Masih merujuk PMK 162/2013 |
| **A10** 46 SOP DPMPTSP Mojokerto | Portofolio dan dampak | Uji portofolio dan dampak perubahan aturan |
| Contoh Camunda `invoiceApproval`, `loanApproval` (Apache-2.0) | Acuan BPMN | Pembanding SoD dan uji impor |

Catatan untuk demo:
- Skenario SPP-SPM-SP2D (opsi T1) sebaiknya dibangun dari A2/A3.
- Sumber SOP kredit bank dalam format SOP AP tidak ditemukan. Untuk kredit tetap pakai skenario sintetis yang sudah ada, ditambah contoh Camunda.

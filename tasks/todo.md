# Todo: Lapisan Kendali (prototipe)

Rencana lengkap: `tasks/plan.md`. P0 (ekstraksi nyata, Kirim ke AlurKerja, set uji, README+video) tetap didahulukan.

## Hari ini (30 Nov)
- [ ] Mentoring: ajukan 6 pertanyaan validasi (plan §0); catat jawaban di `knowledge/notes/00-mentoring-javan.md`
- [ ] Perbarui `tasks/plan.md` sesuai jawaban mentoring

## Fase D: Desain
- [x] **D1** Layar di Pencil. Hasilnya 5 layar "App · 01–05" di dokumen deck (y=13300), font IBM Plex. **Menunggu review tim.**
  - Saat implementasi: ganti Geist/Instrument Serif → IBM Plex Sans/Mono di `src/index.css`.
  - Cakupan awal D1:
  - header 3 gerbang
  - tab Kendali
  - kartu temuan
  - lencana diagram
  - Peta Data Pribadi
  - Skenario Uji
  - Paket Bukti
  - Portofolio
  - AC: disetujui tim

## Fase 1: Pemeriksa inti
- [x] **T1** Pemisahan tugas (skenario kredit) + UI baru
  - Selesai 30 Nov: rule pack `data/rules.ts`, `lib/controls/` (classify, checkSod, withDecisions), opsi P3 "Analis Kredit sendiri", tata letak 3 kolom, header gerbang (Kontrak, Kendali), antrean keputusan dengan alasan wajib, node bertemuan disorot di diagram, font IBM Plex.
  - Uji: `npm run check:controls`.
  - Belum: cek D4/D5 dan aturan jabatan G01–G03 (butuh skenario SPP-SPM-SP2D).
  - Opsi P3 "Analis Kredit sendiri" → temuan S09 (SEOJK 35/2017 3.b; POJK 12/2024 Lamp. I) → 3 opsi: pisahkan (patch Kepala Cabang) / bukan konflik / terima + kontrol kompensasi (alasan wajib).
  - Rule pack: 9 kelas fungsi, S01–S10, G01–G03; cek D1–D4.
  - Opsional: skenario SPP-SPM-SP2D (G01 PPK × PPSPM).
  - Verifikasi: check script assert ada/hilang; build; klik manual.
  - File: `lib/controls/{types,sod}.ts`, `data/rules.ts`, `data/scenarios.ts`, `components/workspace/Kendali.tsx`, `Review.tsx`
- [ ] **T2** Data pribadi (skenario SOP AP)
  - `fotokopi_ktp` → kategori Ps. 4 + kalimat sumber; matriks field × lane; checklist DPIA Ps. 34(2); pertanyaan minimisasi.
  - Verifikasi: check script (field dan kategori yang diharapkan, tanpa false positive "Kementerian Agama"); build.
  - File: `lib/controls/pdp.ts`, `Kendali.tsx`
- [ ] **T3** Logika alur (urutan c → b → a)
  - (c) kondisi lengkap dan eksklusif, nilai ada di opsi; (b) field pasti terisi per jalur (analisis *must*); (a) dua BFS + catch tanpa batas waktu → pertanyaan.
  - Verifikasi: mutan (hapus jalan keluar, salah ketik nilai, hapus field) semua tertangkap; skenario demo tetap 0 error.
  - File: `lib/controls/logic.ts`, `lib/preflight.ts`
- [ ] **Checkpoint A**
  - check + build + lint bersih
  - walkthrough 2 skenario
  - review tim

## Permintaan 30 Nov (setelah desain)
- [ ] **L1** Landing page
  - Sesuaikan data dan klaim dengan arah terbaru: gerbang kendali, portofolio, "AlurKerja mencatat apa, FlowForge mencatat mengapa", kalimat aman.
  - Rapikan tampilan dengan font IBM Plex.
- [ ] **U1** App bar workspace: tombol Paket bukti / Kirim ke AlurKerja sesuai desain App · 01 (Kirim menunggu P0-3)
- [ ] Lint: error lama `useExampleFile` di InputStep (nama fungsi terbaca sebagai hook). File berisi perubahan tim yang belum di-commit, jadi belum disentuh.

## Fase 2: Keluaran
- [ ] **T4** Skenario uji per jalur (pelengkap Generate Test Suite AlurKerja, bukan pengganti)
  - Jalur sederhana + 1 per back-edge; data uji dari kondisi; tiap langkah merujuk kalimat SOP; terikat hash IR untuk replay; ekspor CSV/JSON.
  - Verifikasi: jumlah jalur kredit = hitungan manual.
  - File: `lib/testcases.ts`, tab Skenario
- [ ] **T5** Paket bukti
  - Matriks jejak CSV/HTML, manifest SHA-256 + `prev`, log konfirmasi, isi awal Tabel 7; hash ke `dokumentasi` participant.
  - Verifikasi: hash stabil; `npm run check:bpmn` tetap lulus.
  - File: `lib/evidence.ts`, `lib/bpmn.ts`, `Review.tsx`
- [ ] **Checkpoint B**
  - ekspor benar, build bersih
  - review tim

## Fase 3: Prototipe visi
- [ ] **T6** Portofolio + dampak regulasi
  - Data contoh berlabel "prototipe"; simulasi perubahan aturan → SOP terdampak; cek Dasar Hukum (59/2020 → dicabut 8/2026).
- [ ] **T7** Jalankan skenario uji di AlurKerja TEST
  - Butuh P0-3; jika belum ada, buat panel prototipe + rekaman.
- [ ] **Checkpoint C**
  - bagian kendali ≤ 90 detik di demo
  - semua klaim memakai kalimat aman (plan §1)

## Menunggu riset (akan memperbarui rencana)
- [x] Detail SoD: rule pack pasangan konflik (masuk plan §1 dan T1)
- [x] Data uji: katalog di `knowledge/notes/13-katalog-data-uji-kendali.md` (plan §7)
- [x] Unduh data uji ke `flowforge/testdata/` (izin 30 Nov). Rinciannya ada di `testdata/README.md`.
- [ ] A02/A03 (sertifikat server kedaluwarsa): unduh manual lewat browser, atau pakai A01/A05/A06 sebagai pengganti
- [x] Verifikasi logika & pengujian (masuk plan §1, T3, T4, risiko)

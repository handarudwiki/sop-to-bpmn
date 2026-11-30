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

## Status prototipe (30 Nov malam, belum di-commit atas permintaan tim)
- [x] UI sesuai desain App · 01–05:
  - 4 gerbang;
  - antrean keputusan (SoD + data pribadi);
  - tab Form & data pribadi, Skenario uji, Jejak;
  - laci Paket bukti (SHA-256 berantai);
  - halaman Portofolio + simulasi perubahan aturan;
  - deep link `#/workspace/<id>`.
- [x] Landing page diperbarui:
  - CTA ke Portofolio;
  - seksi Empat gerbang;
  - pita bukti uji lokal;
  - posisi vs AI Assistant tanpa kritik;
  - cuplikan kontrak yang terbukti.
- [x] **P0-3 integrasi nyata ke AlurKerja (30 Nov malam, diuji end-to-end):**
  - backend di server dev Vite (`server/ak.ts`, `server/plugin.ts`, rute `/api/ak/*`, hanya localhost + header anti-CSRF);
  - login OIDC + PKCE lewat client publik Keycloak `alurkerja-cli` (tanpa password/secret di FlowForge; sesi di memori);
  - TLS diverifikasi dengan bundel CA lokal (`AK_CA_FILE` di `.env.local`);
  - org chart nyata menggantikan `DEMO_ORG` saat terhubung;
  - "Kirim ke AlurKerja": berkas `*-flowforge.bpmn` di Drive (kirim ulang = versi berkas baru) → unggah XML → Reading Guide (16 kalimat, 0 temuan) → deploy TEST.
  - Terverifikasi di Camunda: `Process_sop_ap` v4 dan v5 (deployment `drive-5`); Studio "No problems found".
  - Belum: Settings berkas (kategori App, Allow Start TEST), mulai instance uji (form start berisi unggahan wajib), LIVE tetap manual.
  - Temuan untuk compiler: Reading Guide membaca "Petugas Pelayanan pada Penerbitan Surat Keterangan". Pool masih bernama proses; workshop Javan meminta pool = instansi (catatan 14a §3.7).
- [x] **Merge `origin/prototype` (backend tim) + login hanya AlurKerja (30 Nov malam, belum di-commit, MERGE_HEAD masih terbuka):**
  - UI kita dipertahankan (Portofolio, Workspace 3 langkah, 4 gerbang, antrean keputusan, Paket bukti, Kirim ke AlurKerja, Intelijen).
  - Backend tim dipakai: ingest docx/pdf/teks, ekstraksi Gemini (NDJSON), compiler IR → Graph, linter, Kepatuhan, Inspeksi SOP, RACI.
  - Login email/password, register, anggota, halaman Perusahaan, dan editor org dihapus. Login = OIDC + PKCE Keycloak AlurKerja (`server/auth.ts`); org = org chart AlurKerja (juga atasan langsung untuk RACI).
  - Compiler XML pindah ke `shared/bpmn.ts` (dipakai browser + server): notasi lengkap tim + kontrak AlurKerja kita (candidateGroups, orgselect, candidateStarter, dokumentasi, slaDuration, start none + pesan ke pool).
  - Contoh kurasi tetap instan tanpa server (mode demo/tunnel publik); unggahan sendiri → ekstraksi nyata (butuh masuk dengan AlurKerja).
  - Keamanan: semua rute berautentikasi hanya localhost (tunnel publik 403), POST wajib `X-FlowForge: 1`, Origin asing 403; proxy Vite `changeOrigin: false`.
  - Tanpa `DATABASE_URL`, Kepatuhan memakai regulasi eksternal bawaan; unggah regulasi internal butuh Postgres.
  - Lolos: tsc, check:bpmn/controls/notation/lint/inspector/compliance, oxlint, build. Belum diuji: alur setelah login (ekstraksi nyata, Kepatuhan, Inspeksi) karena butuh login pengguna.
- [x] **FlowForge di dalam AlurKerja (External Page + MFE):**
  - `public/addon/remoteEntry.js` tulisan tangan (scope `flowforge`, modul `flowforge_page`), React dari shared scope host, merender iframe FlowForge (mode tertanam: tanpa beranda/footer).
  - Tombol "Pasang di AlurKerja" → `POST /api/ak/install` → buat/perbarui External Page slug `flowforge` → muncul di menu app `/{tenant}/app/external-page/flowforge`.
  - Teruji dengan host tiruan React 18. Belum diuji di AlurKerja asli (payload create External Page dan SSO di dalam iframe).
  - Berikutnya: paket addon ZIP (`index.json` + `views/remoteEntry.js` + action REST ke server FlowForge) untuk Addon Store.
- [ ] **Logika menunggu riset bersama:**
  - klasifikasi data pribadi (sekarang leksikon);
  - pemeriksa logika alur lengkap (sekarang hanya jalur yang belum berakhir);
  - eksekusi skenario di AlurKerja TEST;
  - pemrosesan batch portofolio (sekarang baris contoh);
  - analisis dampak sungguhan.

## Penyelesaian P0–P2 (30 Nov malam – 1 Des), setiap langkah diuji
Hasil uji dicatat per butir: POSITIF / NEGATIF / BELUM DIUJI (alasan).
- [x] P0-1 Benchmark: v3 (kerangka tabel + edit JSON + skema ringkas) LEBIH BURUK dari v1 (prosa lolos validator 0/2 vs 2/2; SOP AP gateway cukup 0/1 vs 2/2) → v1 tetap default. NEGATIF untuk varian cepat.
- [ ] P0-2 Alur UI penuh dengan login: BELUM DIUJI (belum login). Tanpa login: render Portofolio/batch tanpa error, check:auth (IdP tiruan) POSITIF.
- [ ] P0-3 "Pasang di AlurKerja": BELUM DIUJI (butuh login).
- [~] P0-4 PDF SOP AP: contoh bersih POSITIF; A15 rumit jatuh ke AI POSITIF; tabel Perwali Mojokerto (A10) belum terbaca tanpa AI (gerbang menolak, jadi tidak ada lane salah) SEBAGIAN.
- [x] P0-5 Commit merge lokal (push menunggu konfirmasi) + catatan untuk tim
- [~] P0-6 README diperbarui POSITIF; video demo BELUM diperbarui (v2 30 Nov 15:54, sebelum login AlurKerja dan batch).
- [x] P1-7 Deteksi prosedur: A04 14 prosedur, A10 46 tabel "Uraian Prosedur" (check:pdf) POSITIF; satu prosedur A10 (hlm 106) ujung ke ujung: 12/12 pelaksana, 10 tugas, 3 gateway, 6 lane benar, 1 pertanyaan; 578 dtk; sisa 1 error validator + 1 error linter. POSITIF dengan catatan.
- [x] P1-8 Pemeriksa logika alur: check:controls (mutan) POSITIF
- [x] P1-9 Pool = nama organisasi: check:bpmn POSITIF
- [ ] P1-10 Settings berkas + instance uji: BELUM DIUJI (butuh login)
- [~] P1-11 Addon ZIP: build POSITIF; unggah ke AlurKerja BELUM DIUJI (butuh login)
- [x] P1-12 ticket-network: LLM :8081 dan TEI :8090 terjangkau dari jaringan alurkerja-net POSITIF
- [x] P2-13 Sesi per pengguna: check:auth POSITIF
- [x] P2-14 Postgres regulasi internal: peraturan direksi uji → 4 ketentuan (jenis tepat) dalam 14 dtk, tersimpan, terdaftar, terhapus. POSITIF
- [~] P2-15 Batch: antrean check:batch POSITIF, UI tanpa login POSITIF, batch nyata BELUM (login); Intelijen dari riwayat AlurKerja BELUM (login); data pribadi 41/41 POSITIF (set yang sama dipakai untuk menyetel)
- [x] P2-16 Set evaluasi 3 → 6 kasus POSITIF; kasus baru: ruang lolos (celah 1/3), pengadaan & reklame belum lolos validator NEGATIF. mergeRedeclared menghapus ID duplikat di cabang (reklame lint 6 → 3); ID duplikat di alur jawaban dan gateway satu cabang masih terbuka.
- [x] P2-17 Rekomendasi model MoE di README + istilah landing disederhanakan POSITIF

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

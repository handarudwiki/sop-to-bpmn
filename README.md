# FlowForge: SOP → BPMN untuk AlurKerja

Mengubah dokumen SOP berbahasa Indonesia (prosa, `.docx`, `.pdf`, tabel SOP AP) menjadi draf BPMN 2.0 yang bisa diimpor ke AlurKerja Studio. LLM (API OpenAI-compatible) menulis IR (JSON); validator dan compiler di server yang menulis BPMN XML. Latar belakang produk ada di `overview.md`.

## Menjalankan

```bash
npm install            # juga menjalankan prisma generate
cp .env.example .env.local   # isi AK_* (AlurKerja) dan OPENAI_* (LLM)
npm run dev            # Vite (5181) + API Express (8787), /api di-proxy oleh Vite
# pustaka SOP dan regulasi internal: isi DATABASE_URL, createdb flowforge_app, npm run db:deploy
```

Produksi: `npm run build && npm start`. Express menyajikan `dist/` dan `/api` dari port yang sama.

| Variabel | Default | Keterangan |
|---|---|---|
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | Endpoint OpenAI-compatible (llama.cpp server, Ollama, vLLM, gateway AI), tanpa `/chat/completions` |
| `OPENAI_API_KEY` | kosong | Bearer key; boleh kosong untuk server lokal tanpa key |
| `OPENAI_MODEL` | `gpt-4o-mini` | Nama model di server tersebut |
| `OPENAI_TIMEOUT_MS` | `600000` | Batas waktu per panggilan; model lokal besar butuh waktu lebih lama |
| `PORT` | `8787` | Port API |
| `AK_BASE_URL` | wajib untuk login | AlurKerja self-host, mis. `https://alurkerja.local:8100` |
| `AK_TENANT_SLUG` | `flowforge-demo` | Workspace AlurKerja yang dipakai FlowForge |
| `AK_REALM` · `AK_OIDC_CLIENT` | `alurkerja` · `alurkerja-cli` | Realm Keycloak dan client publik (redirect `http://localhost:*`, PKCE) |
| `AK_REDIRECT_URI` | `http://localhost:5181/api/ak/callback` | Harus cocok dengan port Vite |
| `AK_CA_FILE` | kosong | Bundel CA lokal agar TLS ke AlurKerja tetap diverifikasi |
| `DATABASE_URL` | wajib untuk pustaka | PostgreSQL untuk SOP Perusahaan (tabel `SopDocument`) dan regulasi internal |
| `AK_SESSION` | per pengguna | `shared` = satu sesi AlurKerja untuk semua klien localhost (skrip e2e, demo satu mesin) |
| `TEI_BASE_URL` · `PDP_MIN_SIM` | kosong · `0.86` | Server embedding (Hugging Face TEI) untuk klasifikasi data pribadi di luar kamus; tanpa ini hanya kamus |

`.env.local` selalu menang atas variabel shell (`server/env.ts`), supaya `DATABASE_URL` atau kunci milik proyek lain di shell tidak terpakai.

## Pipeline

```
[ingest] → [LLM tahap 1: aktor, alur, pertanyaan] → [validator] ─gagal→ perbaiki (maks. 3x)
        → [LLM tahap 2: data object/store, message flow, anotasi, group] → [validator]
        → [compiler: IR → Graph + join otomatis + layout] → [BPMN XML + DI]
```

**Perbaikan tanpa LLM.** Sebelum divalidasi, elemen yang ditulis ulang di cabang lain (id, jenis, dan nama sama) dijadikan lompatan `next` ke elemen aslinya (`mergeRedeclared` di `server/validate.ts`). Pola ini muncul berulang di set evaluasi dan sebelumnya menghabiskan semua percobaan perbaikan.

**Ingest PDF.** Tabel SOP AP dibaca dulu dari posisi teks dan simbol bagan (`server/pdfTable.ts`, tanpa LLM): kolom Pelaksana menjadi lane, Mutu Baku menjadi form/SLA. Gerbang mutu menolak hasil yang meragukan (nomor tidak berurutan, durasi tidak berformat, judul kolom bocor ke baris, atau kalimat diawali jabatan lain dari pelaksana yang terbaca), lalu dokumen dibaca AI per baris. Lebih baik lambat daripada lane yang salah.

**Dokumen panjang.** `POST /api/ingest/sections` mencari prosedur di PDF: tabel "Uraian Prosedur", kolom "Nama SOP", atau judul "Prosedur …". Contoh: 46 SOP di Perwali Mojokerto 89/2022, 14 prosedur di layanan belanja pegawai ITS. Pengguna memilih satu prosedur (`pages` = `a-b`), atau memproses banyak sekaligus dari halaman SOP Perusahaan.

**Benchmark pipeline** (`eval/bench.mts`, model `bonsai-27b`, 30 Nov 2026). Varian cepat (`PIPELINE_V2/V3`: kerangka dari tabel SOP AP + edit JSON, skema ringkas, artifact ditunda) diuji terhadap v1:

| Kasus | v1 | v3 |
|---|---|---|
| Prosa (kredit) | 231 dtk, lolos validator 2/2 | 287 dtk, lolos 0/2 (satu run gagal total) |
| SOP AP (surat keterangan) | 252 dtk, gateway cukup 2/2 | 208 dtk, gateway cukup 0/1 |

v1 tetap dipakai (`PIPELINE = PIPELINE_V1`). Varian cepat menurunkan validitas (prosa) dan kelengkapan cabang (SOP AP). Percepatan yang tidak mengorbankan kualitas datang dari pembacaan tabel tanpa LLM, pemotongan per prosedur, dan model yang lebih cepat (lihat "Model LLM"). Bandingkan dua hasil dengan `npx tsx eval/compare.mts <a.json> <b.json>`.

**Set evaluasi** (`eval/cases.ts`) berisi 6 kasus. Pada v1, tiga kasus awal lolos validator di semua run (6/6). Tiga kasus baru membuka kelemahan yang belum selesai:
- **Ruang rapat** (SOP tidak lengkap): lolos validator, tetapi hanya 1 dari 3 celah yang ditanyakan.
- **Pengadaan:** ID duplikat di alur jawaban pertanyaan. IR belum punya `next` untuk opsi jawaban.
- **Izin reklame:** gateway dengan satu cabang.

Setelah `mergeRedeclared`, ID duplikat di cabang gateway hilang (reklame: error linter 6 → 3).

Semua endpoint kecuali `/api/health` dan `/api/ak/status|login|callback` wajib sudah **masuk dengan AlurKerja** dan hanya dilayani dari localhost (tunnel publik ditolak).

| Endpoint | Fungsi |
|---|---|
| `GET /api/ak/status` · `GET /api/ak/login` · `GET /api/ak/callback` | Status sesi; login OIDC + PKCE ke Keycloak AlurKerja (tanpa password di FlowForge) |
| `POST /api/ak/logout` · `org` · `file` · `upload` · `check` · `deploy` · `start` | Wajib header `X-FlowForge: 1`. Org chart AlurKerja, berkas Drive, unggah XML, Reading Guide, deploy TEST, mulai instance uji |
| `POST /api/ak/settings` · `process-log` · `profile` · `install` · `publish-addon` | Izin mulai + kategori aplikasi (environment TEST); snapshot event log nyata per proses (`report/instances` + `report/instance/history/{id}` termasuk jejak claim + `tasklist/teams`), disegarkan server tiap 5 menit dan bisa dipaksa dengan `{force: true}`; profil proses oleh LLM lokal (domain, peran variabel, janji layanan) dari label variabel, contoh nilai yang disamarkan, dan company profile; pasang FlowForge sebagai External Page, unggah addon ZIP |
| `POST /api/ingest/sections` | `multipart file` (.pdf) → `{pages, sections: [{title, from, to, count}]}`; kosong bila hanya ada satu prosedur |
| `POST /api/ingest` | `multipart file` (.docx/.pdf/.txt) + `pages` opsional (`a-b`), atau `{text}` → segmen bernomor `S1..` (prosa) / `R1..` (baris SOP AP). `.docx` diurai mammoth; tabel SOP AP di `.pdf` dibaca dari tata letak, selain itu teks unpdf disalin LLM per baris. |
| `POST /api/extract` | `{ingest, orgRoles}` → stream NDJSON progres per tahap, diakhiri `{type:"result", extraction}` |
| `POST /api/artifacts` | Melengkapi data object, message flow, dan anotasi bila ekstraksi memakai artifact tertunda (`artifactsPending`) |
| `POST /api/pdp` | `{labels}` → kategori data pribadi per label field (UU 27/2022 Pasal 4): kamus, lalu kNN embedding bila `TEI_BASE_URL` diisi |
| `POST /api/compile` | `{extraction, answers}` → `{graph, xml, warnings}`. Deterministik, tanpa LLM; dipanggil ulang tiap kali analis menjawab pertanyaan. |
| `GET /api/regulations` | Pustaka regulasi: eksternal bawaan + internal unggahan (ringkasan) |
| `GET /api/regulations/:id` | Satu regulasi lengkap dengan pasal/ketentuannya |
| `POST /api/regulations` | `multipart file` (.docx/.pdf/.txt) atau `{text}` → regulasi internal milik perusahaan pengguna. LLM memecahnya menjadi ketentuan (kewajiban/larangan/batas). |
| `DELETE /api/regulations/:id` | Hapus regulasi internal: admin, atau anggota yang mengunggahnya (eksternal bawaan tidak bisa dihapus) |
| `POST /api/compliance` | `{extraction, answers, regulationIds}` → stream NDJSON per tahap, diakhiri `{type:"result", report}` |
| `POST /api/inspect` | `{extraction, answers}` → stream NDJSON per tahap, diakhiri `{type:"result", report}` (SOP Gap & Redundancy Inspector) |
| `GET /api/health` | Status kunci dan model aktif |

Kode: `server/` (Express, login AlurKerja, klien LLM OpenAI-compatible, validator, compiler IR → Graph, kepatuhan), `prisma/` (schema + migrasi), `shared/` (tipe, IR + zod, layout, dan `bpmn.ts` Graph → XML dialek AlurKerja yang dipakai browser maupun server), `src/` (UI React).

## Login lewat AlurKerja

FlowForge tidak punya akun sendiri. Tombol **Masuk dengan AlurKerja** menjalankan OIDC Authorization Code + PKCE ke Keycloak AlurKerja (client publik `alurkerja-cli`), jadi FlowForge tidak pernah melihat password. Perusahaan = workspace AlurKerja (`AK_TENANT_SLUG`), struktur organisasi = org chart AlurKerja (dipakai pemetaan lane, RACI, dan penerima tugas). Token disimpan di memori server, tidak di browser. Browser hanya memegang cookie `ff_ak` (HttpOnly) berisi id sesi acak, jadi dua pengguna di mesin berbeda punya sesi AlurKerja masing-masing (`AK_SESSION=shared` mengembalikan mode satu sesi). Semua rute berautentikasi hanya melayani localhost dan menolak Origin asing.

## Pasang di AlurKerja

Tombol **Pasang di AlurKerja** membuat External Page `flowforge` di AlurKerja yang menampilkan FlowForge di dalam iframe (`public/addon/remoteEntry.js`, scope `flowforge`, modul `flowforge_page`). Di dalam iframe, FlowForge langsung membuka Dashboard. `npm run addon:build` membungkus halaman yang sama menjadi `dist-addon/flowforge-addon.zip` (`addon/index.json`) untuk menu Addons; rute `publish-addon` mengunggah dan mengaktifkannya.

## Halaman

Rute hash (`src/App.tsx`): `#/` landing, `#/masuk` login, `#/dashboard`, `#/sop` (SOP Perusahaan), `#/workspace[/<id>]` (unggah, ekstraksi, review), `#/intelijen`, `#/kepatuhan`. Tanpa login, Dashboard, SOP Perusahaan, dan Kepatuhan memakai dua SOP contoh.

- **SOP Perusahaan.** Setiap ekstraksi nyata disimpan ke `SopDocument` (ekstraksi, jawaban, keputusan kendali, ringkasan gerbang, info deploy) lewat `GET/POST/PATCH/DELETE /api/sops`. Review menyimpan jawaban dan keputusan otomatis (debounce 600 ms), jadi `#/workspace/<id>` membuka kembali kondisi terakhir. Status: draf, perlu keputusan, siap kirim, terdeploy. **Proses banyak prosedur sekaligus** menerima satu PDF, menampilkan daftar prosedurnya, lalu memproses yang dipilih satu per satu (ingest → ekstraksi → artifact → compile; LLM hanya punya satu slot); setiap hasil langsung tersimpan ke pustaka. Antrean berjalan di tab ini, jadi tab harus tetap terbuka sampai selesai.
- **Dashboard.** Ringkasan pustaka: SOP siap deploy, pertanyaan terbuka, temuan kendali, proses di AlurKerja, status gerbang, konversi per bulan, dan tiga saran keputusan teratas dari log.
- **Intelijen Keputusan adaptif.** Halaman menyusun diri per proses: lensa domain (7 paket di `shared/domain.ts`: layanan publik, pengadaan, keuangan, kesehatan, internal/SDM, perbankan, software house) dideteksi dari Dasar Hukum, nama proses, dan nama langkah, lalu dipetakan ulang oleh LLM lokal dan dikonfirmasi pemilik proses. Lensa menentukan urutan kartu; kartu yang datanya belum cukup pindah ke "Belum bisa dianalisis" dengan progres syaratnya. Kartu baru: antre vs dikerjakan (dari jejak claim, tugas tanpa claim tidak dihitung), langkah formalitas (≥ 95% keputusan sama dan median kerja < 1 menit pada ≥ 15 kasus), dan janji waktu layanan per jenis dalam hari kerja (`src/lib/promise.ts`). Angka yang sudah ada di AlurKerja (Process Overview, Individual Performance) tidak digandakan; halaman menautkannya.
- **Ringkasan dan Terapkan ke SOP.** Halaman dibuka dengan Ringkasan: maksimal 3 temuan terkuat (urut lensa domain) dalam kalimat biasa. Setiap temuan, di ringkasan maupun di kartu buktinya, punya satu aksi **Terapkan ke SOP**: usulan disimpan di dokumen SOP (`SopDocument.proposals`) dan Review SOP itu terbuka dengan kartu **INTELIJEN** di Antrean keputusan (setujui revisi, atau tolak dengan alasan; tercatat di jejak). SOP tujuan dikenali dari process key yang terdeploy atau judulnya; bila tidak dikenali, reviewer memilih SOP. Sumber data dipilih dari satu dropdown **Proses**: data nyata AlurKerja, data contoh, atau unggahan CSV dari sistem lain; lensa domain dideteksi otomatis. Terapkan ke SOP hanya tersedia untuk data nyata (AlurKerja atau CSV), karena temuan dari data contoh hanya ilustrasi.
- **Sumber data Intelijen.** Saat masuk dengan AlurKerja, sumbernya riwayat instance nyata dari layanan `report` AlurKerja (LIVE dan TEST, 300 instance terbaru per environment): user task yang selesai menjadi event, variabel yang diisi di tugas menjadi keputusan (`ya`/`tidak`) atau catatan (`catatan_*`, `alasan_*`), variabel form awal yang berupa pilihan singkat menjadi atribut kasus. Tanpa login, atau bila dipilih, dipakai event log CSV atau log contoh deterministik (292 kasus Izin Reklame). Semua diolah di browser oleh `shared/insight.ts`: anomali beban dengan akar masalah struktural, uji aturan pada kasus nyata (backtest), drift kepatuhan SOP, aturan tersirat → DMN 1.3, alasan penolakan, memori institusional, konsistensi antar pemutus, dan saran saat memutus (kNN berbobot information gain).
- **Kepatuhan & Regulasi.** Pustaka regulasi (eksternal bawaan + unggahan internal yang dipecah LLM menjadi ketentuan), temuan kendali terbuka di semua SOP, dan perubahan dasar hukum: SOP yang kolom Dasar Hukum-nya merujuk peraturan yang diubah/dicabut (status dicek di JDIH BPK, 30 Nov 2026), masing-masing dengan aksi Terapkan ke SOP (usulan masuk Antrean keputusan SOP itu).

## Model LLM

Pada `bonsai-27b` (dense 27B), prefill ±420 tok/dtk dan decode ±35 tok/dtk. Satu SOP menghasilkan 6–9 ribu token keluaran, jadi waktu habis di decode. Rekomendasi: model MoE dengan parameter aktif kecil, misalnya Qwen3-30B-A3B (±3B aktif) atau gpt-oss-20b (±3,6B aktif). Di GPU yang sama, model seperti ini umumnya decode beberapa kali lebih cepat daripada model dense 27B. Sebelum dipakai, jalankan `npx tsx eval/bench.mts --variant v1` dengan `OPENAI_MODEL` baru dan bandingkan dengan `eval/compare.mts`. Ganti model hanya bila tidak ada metrik kualitas yang turun.

Regulasi internal (opsional, butuh `DATABASE_URL`) disimpan per workspace dengan `companyId` yang diturunkan dari workspace AlurKerja.

## Struktur organisasi dan RACI

Struktur organisasi diambil langsung dari **Organization Structure** di AlurKerja (organisasi bertipe My Organization): setiap node jabatan menjadi satu jabatan, dan induk node menjadi atasan langsung. Tidak ada salinan yang diedit terpisah di FlowForge, jadi pemetaan lane sama dengan "Match lanes by name" di Studio.

Struktur ini dipakai di dua tempat:
- **Ekstraksi SOP**: aktor dipetakan ke jabatan resmi (termasuk singkatannya), lalu `orgRole` disamakan dengan judul jabatan.
- **Tab RACI** (`shared/raci.ts`, deterministik, tanpa LLM): R = lane pelaksana. A = pelaksana sendiri bila aktivitasnya keputusan/persetujuan, penyetuju berikutnya di alur, atau atasan langsung R menurut struktur. C = lane yang menulis data yang dibaca aktivitas itu dan pihak luar yang mengirim pesan. I = lane penerima serah terima berikutnya dan pihak luar yang menerima pesan. Matriks bisa diekspor ke CSV, dan ditandai bila ada aktivitas tanpa A atau jabatan yang tidak ada di struktur.

## Mode demo: putar ulang ekstraksi

LLM lokal butuh ±13 menit per SOP, jadi untuk demo lima file di `demo/files/` bisa diputar ulang dari hasil ekstraksi aslinya (bonsai-27b, tersimpan di pustaka SOP) dalam 1,5 menit: tahapan, rincian, error validator, dan hasil sama dengan ekstraksi asli. Selalu aktif untuk lima berkas itu (dicocokkan dengan hash berkas); berkas lain tetap diproses LLM. Ekspor ulang: `npx tsx --tsconfig tsconfig.app.json scripts/demo-replay.ts <nama>=<idSop>:<berkas>`. Uji: `check:replay`.

## Jabatan AlurKerja di Antrean keputusan

Lane yang namanya tidak ada di Struktur Organisasi AlurKerja menahan pengiriman (tugasnya tidak punya penerima). Setiap lane seperti itu muncul di Antrean keputusan sebagai **KONTRAK ALURKERJA · JABATAN**, dengan pilihan jabatan di Struktur Organisasi; jabatan yang paling mirip dengan pelaksana di SOP ditandai disarankan (`src/lib/controls/jabatan.ts`). Pilihan reviewer mengganti jabatan lane di BPMN yang dikirim, tercatat di jejak, dan lane ditandai "DIPETAKAN REVIEWER" di diagram. Uji: `check:controls`.

Autosave Review: satu PATCH dalam satu waktu; isi yang ditolak server (4xx) tidak dikirim ulang sampai ada perubahan, gangguan sementara (jaringan, 5xx, 401) dicoba ulang dengan jeda 5/10/20/40 detik. Tab yang tidak mengubah jawaban/keputusan hanya memperbarui ringkasan, jadi tidak menimpa perubahan dari tab lain.

## Governance & Compliance Guardrail

Gerbang **Kepatuhan** di halaman Review berjalan otomatis setelah ekstraksi (saat terhubung ke AlurKerja): setiap elemen diagram dipetakan ke pasal regulasi dan risiko kepatuhan ditandai. Temuannya masuk **Antrean keputusan** bersama temuan kendali. Keparahan tinggi/sedang menahan pengiriman sampai diputuskan (revisi SOP, tidak berlaku, atau terima risiko; dua yang terakhir wajib beralasan dan tercatat di jejak), keparahan rendah cukup dikonfirmasi.

- **Regulasi eksternal** sudah tersedia bawaan (`server/catalog.ts`), tidak perlu diunggah: UU 8/2010 (TPPU), POJK 8/2023 (APU-PPT), POJK 18/POJK.03/2016 (manajemen risiko bank), POJK 22/2023 (pelindungan konsumen), UU 27/2022 (PDP), ISO/IEC 27001:2022 Annex A, UU 25/2009 (pelayanan publik), PermenPAN-RB 35/2012, Perpres 95/2018 (SPBE). Isinya ringkasan, bukan kutipan resmi. Rujukan pasal hanya ditulis bila nomornya pasti; selain itu dipakai nama pokok ketentuan.
- **Regulasi internal** (kebijakan, pedoman, peraturan direksi) diunggah dari halaman **Kepatuhan & Regulasi** (`#/kepatuhan`), hanya terlihat oleh anggota perusahaan itu, dan dipakai ulang untuk SOP lain.
- Regulasi eksternal yang diperiksa dipilih otomatis dari sektor perusahaan dan isi SOP; semua regulasi internal selalu ikut.

```
[Graph] → [knowledge graph: elemen ↔ konsep ↔ pasal] → [retrieval: konsep elemen + tetangga 1 hop + BM25]
        → [Compliance Agent: pemetaan + temuan + saran revisi] → [Audit Agent: konfirmasi/koreksi/tolak + temuan terlewat]
        → [rekonsiliasi: buang rujukan ke elemen/pasal yang tidak ada]
```

Fakta struktural (kandidat konflik pemisahan tugas, elemen yang memproses data pribadi, jalur penolakan tanpa pemberitahuan, GAP yang belum dijawab) dihitung dari diagram, lalu diberikan ke agent sebagai bahan yang harus diverifikasi. Elemen yang terkena temuan ditandai di diagram. Pemeriksaan diulang otomatis 4 detik setelah jawaban pertanyaan berubah. Bila layanan AI tidak bisa dihubungi, gerbang menampilkan "Belum diperiksa · klik untuk ulang" dan tidak menahan pengiriman. Selama berjalan, gerbang menampilkan tahap aktif dan lamanya (mis. "Audit Agent · 1:20").

Hasil Kepatuhan dan Efisiensi disimpan di server (`.cache/audit/`, kunci: isi SOP + jawaban + regulasi + model), jadi membuka ulang SOP tidak memanggil AI lagi, dan beberapa tab yang memeriksa SOP yang sama berbagi satu pemeriksaan. Pemeriksaan tetap berjalan sampai selesai walau halaman ditutup. Hasil Efisiensi yang dibuat tanpa tinjauan AI tidak disimpan. Sebelum memanggil AI, server mengecek koneksi (maks. 4 detik); bila server AI mati, fitur langsung gagal dengan pesan yang jelas, tidak menunggu batas 10 menit.

## SOP Gap & Redundancy Inspector

Gerbang **Efisiensi SOP** di halaman Review mengaudit SOP sebelum didigitalkan, supaya proses yang buruk tidak ikut diotomatisasi. Gerbang ini berjalan otomatis bersama Kepatuhan, dan setiap temuan masuk Antrean keputusan sebagai saran yang tidak menahan pengiriman: sederhanakan sesuai saran, atau pertahankan dengan alasan yang tercatat di jejak. Temuan dibagi empat jenis: **redundan**, **tidak efisien**, **ambigu**, dan **celah**.

```
Graph + kalimat SOP → [Metrik proses] → [Detektor pola (kode)] → [Inspector Agent: konfirmasi/koreksi/tolak + temuan terlewat] → [Rekonsiliasi + potensi pemangkasan]
```

- **Detektor deterministik** (`server/inspector.ts`, bisa diuji tanpa LLM): verifikasi ganda atas objek yang sama, data diinput ulang, persetujuan berlapis, serah terima bolak-balik antar-manusia, loop kerja ulang, kerja manual/fisik (cetak, salin, stempel), istilah kabur di kalimat SOP ("segera", "pihak terkait", "jika perlu", "dll"), langkah tanpa SLA, dan penolakan tanpa pemberitahuan.
- **Inspector Agent** (LLM) meninjau setiap kandidat secara skeptis. Kontrol wajib (four-eyes, batas kewenangan, CDD) ditolak sebagai temuan atau dikoreksi menjadi penyederhanaan, bukan penghapusan. Agent boleh menambah maksimal 6 temuan, dan semuanya wajib merujuk elemen atau kalimat SOP yang ada. Pertanyaan yang sudah diajukan ke analis tidak diulang.
- **Potensi pemangkasan** (langkah, serah terima antar-lane, menit SLA; 1 hari kerja = 8 jam) dihitung kode dari elemen yang disarankan dihapus, bukan ditulis model. Bila LLM gagal, hasil detektor tetap masuk antrean dengan tanda "Belum ditinjau AI".

## Notasi BPMN yang didukung

Mengikuti kategori di [bpmn.id/docs/referensi/notasi](https://bpmn.id/docs/referensi/notasi).

- **Activity:** user, manual, service, script, business rule, send, receive task; sub-process (embedded, event, transaction, ad-hoc); call activity. Marker loop, multi-instance paralel/berurutan, compensation.
- **Event:** start, end, intermediate catch/throw, boundary interrupting/non-interrupting. Trigger none, message, timer, error, signal, conditional, compensation, escalation, cancel, terminate, link, multiple, parallel multiple. Kombinasi posisi × trigger divalidasi sesuai matriks BPMN 2.0.
- **Gateway:** exclusive, inclusive, parallel, event-based, complex. Join dibuat otomatis oleh compiler; cabang XOR/OR tanpa kondisi menjadi default flow.
- **Pool & lane:** lane per jabatan, nested lane, black-box pool untuk pihak eksternal.
- **Flow:** sequence (normal, conditional, default), message flow, association, data input/output association.
- **Artifact:** data object (state, input/output, collection), data store, text annotation, group.

Catatan ekspor: hanya user task yang diberi `alurkerja:form`, assignee, dan task listener. Format form mengikuti yang dibuat Studio (skill `alurkerja-form` dan `contract.bpmn` di repo alurkerja-id): tipe field text, textarea, number (separator Rupiah), date (`dd/MM/yyyy`), email, select, radio, checkbox, dan file upload; field dari langkah sebelumnya ditampilkan ulang sebagai read-only (`disabled` + `logic`); kondisi gateway ditulis `${field=="nilai"}` dan nilainya wajib salah satu key opsi field. `npm run check:notation` memeriksa setiap field terhadap format itu. Service/send task diekspor sebagai external task (`camunda:topic`), script task dengan skrip placeholder, business rule task dengan `camunda:decisionRef`. Notasi yang tidak dieksekusi Camunda 7 (complex gateway, ad-hoc, event multiple, loop standar) tetap diekspor dan ditandai di panel "catatan sebelum deploy".

## Pengecekan

```bash
npm run check:bpmn       # compiler → XML dialek AlurKerja: kontrak, pool = nama organisasi, message start
npm run check:controls   # pemisahan tugas, data pribadi, dan pemeriksa logika alur (mutan wajib tertangkap)
npm run check:pdf        # tabel SOP AP dari tata letak PDF; PDF rumit wajib jatuh ke jalur AI; deteksi prosedur
npm run check:auth       # OIDC + PKCE dan sesi per pengguna terhadap Keycloak/AlurKerja tiruan (HTTPS lokal)
npm run check:batch      # antrean batch: berurutan, satu permintaan per waktu, gagal tidak menghentikan antrean, hasil tersimpan
npm run check:sops       # API pustaka SOP di Postgres: buat, ubah, status, hapus, id tidak valid
npm run check:library    # ringkasan gerbang SOP dan pencocokan rujukan dasar hukum
npm run check:insight    # mesin Intelijen Keputusan menemukan semua pola yang ditanam di log contoh
npm run check:gateway    # gateway bercabang tunggal: tanpa kondisi di XML (Camunda ENGINE-09005) + peringatan linter
npm run check:eval       # interval Wilson dan koreksi lane untuk laporan evaluasi
npm run check:notation   # fixture tanpa LLM yang memakai semua notasi → validator → XML → bpmn-moddle
npm run check:compliance # tanpa LLM: integritas katalog regulasi + knowledge graph + retrieval pada skenario contoh
npm run check:inspector  # tanpa LLM: SOP berantakan wajib memicu 9 pola, SOP bersih tanpa temuan palsu
npm run check:lint       # 51 aturan bpmn.id/rules: contoh salah terdeteksi, contoh benar lolos
npm run check:e2e -- public/examples/sop-pengajuan-kredit.docx "Customer Service Officer,Analis Kredit"
                         # ingest → LLM → compile → bpmn-moddle (butuh server jalan, LLM, dan AK_SESSION=shared
                         # setelah masuk dengan AlurKerja di browser).
npx tsx eval/bench.mts --variant v1 --runs 2   # 6 kasus: waktu, token, validator, linter, lane, gateway, celah → eval/results/
npx tsx eval/pdp-eval.mts                      # klasifikasi data pribadi: 41 label berlabel tangan
npm run eval:e2e -- --instances 3                # SOP di pustaka → Kirim 7 langkah ke AlurKerja TEST → instance uji; ringkasan IK95% → eval/results/e2e-deploy-*.md
npx tsx --tsconfig tsconfig.app.json eval/insight-eval.mts   # Intelijen: recall pola tertanam, alarm palsu pada log acak, tidak mengklaim pada data kecil
npx tsx --tsconfig tsconfig.app.json eval/domain-eval.mts    # akurasi lensa domain atas SOP di pustaka
```

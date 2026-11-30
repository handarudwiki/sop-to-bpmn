# FlowForge: SOP → BPMN untuk AlurKerja

Mengubah dokumen SOP berbahasa Indonesia (prosa, `.docx`, `.pdf`, tabel SOP AP) menjadi draf BPMN 2.0 yang bisa diimpor ke AlurKerja Studio. Gemini menulis IR (JSON); validator dan compiler di server yang menulis BPMN XML. Latar belakang produk ada di `overview.md`.

## Menjalankan

```bash
npm install            # juga menjalankan prisma generate
cp .env.example .env   # isi GEMINI_API_KEY dan DATABASE_URL
createdb flowforge_app # database PostgreSQL kosong
npm run db:deploy      # terapkan migrasi Prisma (pengembangan: npm run db:migrate)
npm run dev            # Vite (5173) + API Express (8787), /api di-proxy oleh Vite
```

Produksi: `npm run build && npm start`. Express menyajikan `dist/` dan `/api` dari port yang sama.

| Variabel | Default | Keterangan |
|---|---|---|
| `GEMINI_API_KEY` | wajib | Kunci dari Google AI Studio |
| `GEMINI_MODEL` | `gemini-3.5-flash` | Model utama |
| `GEMINI_FALLBACK_MODELS` | `gemini-3.5-flash-lite` | Dipakai berurutan bila kuota harian model utama habis (429) |
| `PORT` | `8787` | Port API |
| `DATABASE_URL` | wajib | PostgreSQL untuk akun, perusahaan, regulasi internal, struktur organisasi |
| `ALLOW_SIGNUP` | `true` | `false` menutup pendaftaran perusahaan baru (anggota tetap ditambahkan admin) |

## Pipeline

```
[ingest] → [Gemini tahap 1: aktor, alur, pertanyaan] → [validator] ─gagal→ perbaiki (maks. 3x)
        → [Gemini tahap 2: data object/store, message flow, anotasi, group] → [validator]
        → [compiler: IR → Graph + join otomatis + layout] → [BPMN XML + DI]
```

Semua endpoint kecuali `/api/health`, `/api/auth/register`, `/api/auth/login`, dan `/api/auth/logout` wajib login (cookie sesi).

| Endpoint | Fungsi |
|---|---|
| `POST /api/auth/register` | `{companyName, sector, name, email, password}` → buat perusahaan + admin pertama, langsung masuk |
| `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me` | Sesi login |
| `PATCH /api/company` | Admin: ubah nama/sektor perusahaan |
| `GET/POST /api/company/members` · `DELETE /api/company/members/:id` | Daftar anggota; admin menambah (dengan password awal) dan menghapus |
| `GET /api/org` · `PUT /api/org` | Struktur organisasi perusahaan; menyimpan hanya untuk admin |
| `POST /api/org/extract` | Admin: `multipart file` (.docx/.pdf/.txt/.csv/gambar bagan) → draf jabatan dari Gemini, tidak disimpan |
| `POST /api/ingest` | `multipart file` (.docx/.pdf/.txt) atau `{text}` → segmen bernomor `S1..` (prosa) / `R1..` (baris SOP AP). `.docx` diurai mammoth; `.pdf` dibaca Gemini. |
| `POST /api/extract` | `{ingest, orgRoles}` → stream NDJSON progres per tahap, diakhiri `{type:"result", extraction}` |
| `POST /api/compile` | `{extraction, answers}` → `{graph, xml, warnings}`. Deterministik, tanpa LLM; dipanggil ulang tiap kali analis menjawab pertanyaan. |
| `GET /api/regulations` | Pustaka regulasi: eksternal bawaan + internal unggahan (ringkasan) |
| `GET /api/regulations/:id` | Satu regulasi lengkap dengan pasal/ketentuannya |
| `POST /api/regulations` | `multipart file` (.docx/.pdf/.txt) atau `{text}` → regulasi internal milik perusahaan pengguna. Gemini memecahnya menjadi ketentuan (kewajiban/larangan/batas). |
| `DELETE /api/regulations/:id` | Hapus regulasi internal: admin, atau anggota yang mengunggahnya (eksternal bawaan tidak bisa dihapus) |
| `POST /api/compliance` | `{extraction, answers, regulationIds}` → stream NDJSON per tahap, diakhiri `{type:"result", report}` |
| `POST /api/inspect` | `{extraction, answers}` → stream NDJSON per tahap, diakhiri `{type:"result", report}` (SOP Gap & Redundancy Inspector) |
| `GET /api/health` | Status kunci dan model aktif |

Kode: `server/` (Express, login, Gemini, validator, compiler, XML, kepatuhan, struktur organisasi), `prisma/` (schema + migrasi), `shared/` (tipe, IR + zod, layout yang dipakai SVG maupun BPMN DI), `src/` (UI React).

## Login dan data per perusahaan

Setiap perusahaan (tenant) punya workspace sendiri. Akun yang mendaftarkan perusahaan menjadi admin dan bisa menambahkan anggota. Regulasi internal dan struktur organisasi disimpan di PostgreSQL (Prisma 7, `prisma/schema.prisma`) dengan `companyId`. Server selalu mengambil `companyId` dari sesi, bukan dari permintaan klien, jadi satu perusahaan tidak bisa membaca atau menghapus data perusahaan lain walau tahu ID-nya.

- Password di-hash scrypt (salt acak per pengguna). Token sesi 256-bit ada di cookie `HttpOnly; SameSite=Lax` (ditambah `Secure` di balik HTTPS). Database hanya menyimpan SHA-256 token. Sesi berlaku 30 hari dan terhapus saat keluar.
- Login gagal dibatasi 5 kali per 15 menit untuk setiap pasangan email dan IP (di memori proses).

## Struktur organisasi dan RACI

Admin mengisi struktur organisasi di halaman **Perusahaan**: jabatan, unit, atasan langsung, dan sebutan lain di SOP (mis. "Kacab"). Struktur bisa dibuat manual atau diekstraksi Gemini dari dokumen/bagan, lalu ditinjau sebelum disimpan. Validator menolak jabatan ganda, atasan yang tidak ada, dan rantai atasan melingkar.

Struktur ini dipakai di dua tempat:
- **Ekstraksi SOP**: aktor dipetakan ke jabatan resmi (termasuk singkatannya), lalu `orgRole` disamakan dengan judul jabatan.
- **Tab RACI** (`shared/raci.ts`, deterministik, tanpa LLM): R = lane pelaksana. A = pelaksana sendiri bila aktivitasnya keputusan/persetujuan, penyetuju berikutnya di alur, atau atasan langsung R menurut struktur. C = lane yang menulis data yang dibaca aktivitas itu dan pihak luar yang mengirim pesan. I = lane penerima serah terima berikutnya dan pihak luar yang menerima pesan. Matriks bisa diekspor ke CSV, dan ditandai bila ada aktivitas tanpa A atau jabatan yang tidak ada di struktur.

## Governance & Compliance Guardrail

Tab **Kepatuhan** di halaman Review memetakan setiap elemen diagram ke pasal regulasi dan menandai risiko kepatuhan.

- **Regulasi eksternal** sudah tersedia bawaan (`server/catalog.ts`), tidak perlu diunggah: UU 8/2010 (TPPU), POJK 8/2023 (APU-PPT), POJK 18/POJK.03/2016 (manajemen risiko bank), POJK 22/2023 (pelindungan konsumen), UU 27/2022 (PDP), ISO/IEC 27001:2022 Annex A, UU 25/2009 (pelayanan publik), PermenPAN-RB 35/2012, Perpres 95/2018 (SPBE). Isinya ringkasan, bukan kutipan resmi. Rujukan pasal hanya ditulis bila nomornya pasti; selain itu dipakai nama pokok ketentuan.
- **Regulasi internal** (kebijakan, pedoman, peraturan direksi) diunggah dari tab yang sama, hanya terlihat oleh anggota perusahaan itu, dan bisa dipakai ulang untuk SOP lain.
- Pilihan awal regulasi eksternal mengikuti sektor perusahaan dan isi SOP. Pengguna bisa mengubahnya.

```
[Graph] → [knowledge graph: elemen ↔ konsep ↔ pasal] → [retrieval: konsep elemen + tetangga 1 hop + BM25]
        → [Compliance Agent: pemetaan + temuan + saran revisi] → [Audit Agent: konfirmasi/koreksi/tolak + temuan terlewat]
        → [rekonsiliasi: buang rujukan ke elemen/pasal yang tidak ada]
```

Fakta struktural (kandidat konflik pemisahan tugas, elemen yang memproses data pribadi, jalur penolakan tanpa pemberitahuan, GAP yang belum dijawab) dihitung dari diagram, lalu diberikan ke agent sebagai bahan yang harus diverifikasi. Temuan muncul sebagai tanda `!` di diagram. Hasil pemeriksaan ditandai usang bila jawaban pertanyaan berubah setelahnya.

## SOP Gap & Redundancy Inspector

Tab **Inspeksi** di halaman Review mengaudit SOP sebelum didigitalkan, supaya proses yang buruk tidak ikut diotomatisasi. Temuan dibagi empat jenis: **redundan**, **tidak efisien**, **ambigu**, dan **celah**.

```
Graph + kalimat SOP → [Metrik proses] → [Detektor pola (kode)] → [Inspector Agent: konfirmasi/koreksi/tolak + temuan terlewat] → [Rekonsiliasi + potensi pemangkasan]
```

- **Detektor deterministik** (`server/inspector.ts`, bisa diuji tanpa LLM): verifikasi ganda atas objek yang sama, data diinput ulang, persetujuan berlapis, serah terima bolak-balik antar-manusia, loop kerja ulang, kerja manual/fisik (cetak, salin, stempel), istilah kabur di kalimat SOP ("segera", "pihak terkait", "jika perlu", "dll"), langkah tanpa SLA, dan penolakan tanpa pemberitahuan.
- **Inspector Agent** (Gemini) meninjau setiap kandidat secara skeptis. Kontrol wajib (four-eyes, batas kewenangan, CDD) ditolak sebagai temuan atau dikoreksi menjadi penyederhanaan, bukan penghapusan. Agent boleh menambah maksimal 6 temuan, dan semuanya wajib merujuk elemen atau kalimat SOP yang ada. Pertanyaan yang sudah diajukan ke analis tidak diulang.
- **Potensi pemangkasan** (langkah, serah terima antar-lane, menit SLA; 1 hari kerja = 8 jam) dihitung kode dari elemen yang disarankan dihapus, bukan ditulis model. Bila Gemini gagal, hasil detektor tetap tampil sebagai "belum ditinjau".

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
npm run check:notation   # fixture tanpa LLM yang memakai semua notasi → validator → XML → bpmn-moddle
npm run check:compliance # tanpa LLM: integritas katalog regulasi + knowledge graph + retrieval pada skenario contoh
npm run check:inspector  # tanpa LLM: SOP berantakan wajib memicu 9 pola, SOP bersih tanpa temuan palsu
npm run check:lint       # 51 aturan bpmn.id/rules: contoh salah terdeteksi, contoh benar lolos
npm run check:e2e -- public/examples/sop-pengajuan-kredit.docx "Customer Service Officer,Analis Kredit"
                         # ingest → Gemini → compile → bpmn-moddle (butuh server jalan dan kuota Gemini).
                         # Login dengan E2E_EMAIL/E2E_PASSWORD; tanpa itu skrip mendaftarkan perusahaan uji baru.
```

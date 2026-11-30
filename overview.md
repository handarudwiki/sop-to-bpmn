# Overview Produk: SOP → BPMN untuk AlurKerja

> Pegangan untuk developer. Baca sebelum menulis kode. Kalau sebuah fitur tidak bisa ditelusuri ke dokumen ini, diskusikan dulu dengan tim sebelum dibangun.
>
> Topik hackathon: **AI-Powered SOP to Executable Business Process** (ANGEL Innovation Hackathon 2026, problem owner PT Javan Cipta Solusi).

---

## 1. Produk dalam satu kalimat

Mengubah **dokumen SOP berbahasa Indonesia** menjadi **draf BPMN yang siap diimpor ke AlurKerja**. Draf itu sudah memuat lane per jabatan, percabangan dengan kondisi, loop perbaikan, dan form. **Setiap elemen bisa ditelusuri ke kalimat sumbernya**, dan **informasi yang tidak ada di SOP dikembalikan sebagai pertanyaan, bukan dikarang**.

## 2. Kenapa produk ini ada

- **AlurKerja** (produk Javan) adalah platform BPM di atas **Camunda 7**. Aplikasi bisnis lahir dari diagram BPMN yang di-deploy. Tampilan aplikasinya selalu sama (My Tasks, Requests, form), jadi **kualitas aplikasi sepenuhnya ditentukan oleh isi BPMN-nya**.
- BPMN dibuat di Studio, umumnya **manual** (drag-and-drop) oleh orang yang paham BPMN. FAQ resmi AlurKerja: *"Apakah saya harus paham BPMN? **Ya.**"*
- Studio **sudah punya generator AI**: **NORA** dan **Create SOP from Wizard**. Pengguna mengetik nama dan **deskripsi singkat**, lalu AI membuat diagram BPMN. Studio sendiri menulis: *"This description is the only material NORA uses."* Detailnya di §15.
- Di webinar LOS Javan, analis disebut membaca dokumen dan juknis satu per satu, lalu *"2 minggu, 3 minggu … hanya untuk menyetujui bagaimana persisnya proses bisnis itu"* (menit 53:22). Pekerjaan berat itu ada di **dokumen**, bukan di deskripsi singkat.
- **Kita mengisi bagian yang belum terlihat di NORA:** **dokumen SOP utuh** (prosa panjang, `.docx`/`.pdf`, tabel SOP AP) diubah menjadi draf yang **bisa ditelusuri ke sumbernya**, **menandai celah sebagai pertanyaan**, dan **lebih siap dijalankan** (lane terpetakan, form, kondisi).

## 3. Posisi terhadap AlurKerja

```
          ┌───────────────────── produk kita ─────────────────────┐
Dokumen ─►│ ekstraksi ─► draf + pertanyaan ─► review analis ─► .bpmn │
  SOP     └───────────────────────────────────────────────┬───────┘
                                                          ▼
     Drive: "Upload BPMN or DMN file" ─► AlurKerja Studio ─► Deploy (Camunda 7) ─► Aplikasi
                                              │
                                              ├─ NORA / Wizard: deskripsi singkat → BPMN   (SUDAH ADA)
                                              └─ Documentation → AI Generate: BPMN → narasi (SUDAH ADA)
```

Kita adalah **pintu masuk untuk dokumen SOP** sebelum Studio. Kita tidak menggantikan apa pun yang sudah ada di AlurKerja, termasuk NORA.

## 4. Yang TIDAK kita bangun

Ini sumber kesalahan arah di versi repo sebelumnya. Semua fitur di bawah ini **sudah dimiliki AlurKerja**:

| Jangan bangun | Sudah ada di AlurKerja |
|---|---|
| Workflow engine, inbox tugas, instance, runtime form | Camunda 7 + App (My Tasks, Requests) |
| Editor BPMN lengkap | Studio BPMN Editor (bpmn-js) |
| Simulasi / token simulation | Studio → Simulation |
| Generate test case dari BPMN | Studio → Generate Test Suite |
| BPMN → narasi SOP | Documentation → Generate with AI |
| Chatbot untuk menjalankan proses | MCP Connection |
| Process mining / analytics | Process Discovery, KPI, Metric |
| Generator BPMN dari deskripsi singkat yang diketik pengguna | NORA, Create SOP from Wizard |

UI kita adalah **layar review dan validasi** dengan kemampuan edit secukupnya, bukan editor BPMN pengganti Studio.

Setiap fitur baru harus **memperjelas pembeda kita dari NORA** (§15), bukan mengulang NORA.

## 5. Pengguna dan skenario utama

**Pengguna:** business/system analyst (dari Javan atau klien) yang ditugasi mendigitalkan SOP.

1. Analis menempel atau mengunggah SOP, baik berbentuk prosa maupun tabel SOP AP.
2. (Opsional) Analis memilih daftar jabatan dari Struktur Organisasi workspace.
3. Sistem menampilkan diagram, teks SOP bernomor, dan **daftar pertanyaan**.
4. Klik elemen diagram → kalimat sumbernya ter-highlight. Klik kalimat → elemen terkait ter-highlight.
5. Analis menjawab pertanyaan atau mengoreksi, lalu draf diperbarui.
6. Analis mengekspor `.bpmn`, mengimpornya ke AlurKerja Studio, lalu men-deploy.

## 6. Prinsip produk (tidak boleh dilanggar)

1. **AI membuat draf, manusia memutuskan.** Tidak ada deploy tanpa review manusia. Ini selaras dengan sikap Javan: *"AI itu alat … akuntabilitas tetap di manusia"* (webinar LOS, menit 1:39:53).
2. **Dilarang mengarang.** Aktor, kondisi, cabang "else", atau penyetuju yang tidak disebut di SOP masuk ke `questions`, bukan ditebak.
3. **Setiap elemen punya sumber.** Task, gateway, cabang, dan aktor wajib membawa `sourceRefs` ke nomor kalimat.
4. **LLM menulis IR, kode yang menulis XML.** LLM tidak pernah menghasilkan BPMN XML secara langsung.
5. **Output harus jalan di AlurKerja.** Keberhasilan diukur dari file yang bisa dibuka dan di-deploy, bukan dari diagram yang terlihat bagus.
6. **Bahasa Indonesia dulu.** Label mengikuti bahasa SOP dan konvensi penamaan AlurKerja (lihat §9.3).

## 7. Input yang didukung

### A. Prosa

Ditulis bebas atau bernomor, seperti contoh SOP kredit di `README.md`. Umum di bank dan perusahaan swasta.

### B. SOP AP (Permenpan RB No. 35/2012)

Format wajib untuk kementerian, lembaga, dan pemda. Bentuknya tabel dengan kolom No, Kegiatan, **Pelaksana** (satu kolom per jabatan), **Mutu Baku** (Kelengkapan, Waktu, Output), dan Keterangan. Simbol yang dipakai hanya terminator, proses, keputusan, panah, dan off-page connector. Strukturnya hampir langsung bisa dipetakan:

| SOP AP | BPMN / AlurKerja |
|---|---|
| Kolom Pelaksana | Lane, dicocokkan ke jabatan di Struktur Organisasi |
| Kegiatan (kata kerja aktif + objek) | User task |
| Belah ketupat Ya/Tidak | Exclusive gateway, termasuk loop "dikembalikan untuk diperbaiki" |
| Mutu Baku: Kelengkapan | Field form (sering berupa upload dokumen) |
| Mutu Baku: Waktu | SLA / timer |
| Mutu Baku: Output | Data object / variabel proses |
| Keterkaitan | Call activity ke SOP lain |
| Peringatan ("jika/apabila-maka", batas waktu) | Kondisi / aturan (DMN di Fase 3) + timer |

**Format file:**
- **Fase 1:** teks yang ditempel.
- **Fase 2:** `.docx` dan `.pdf` dengan parser sungguhan. Jangan membaca PDF sebagai teks utf8 (kesalahan di ProcessAce).

## 8. Arsitektur pipeline

```
[1 Ingest] ─► [2 Extract (LLM)] ─► [3 Validate (kode)] ──gagal──► kembali ke 2 (maks 3x)
                                          │ lolos
                                          ▼
                              [4 Petakan aktor → jabatan]
                                          ▼
              [5 Compile (kode): IR → BPMN XML AlurKerja + layout DI]
                                          ▼
                    [6 Review UI] ──edit sebagai operasi──► kembali ke 3
                                          ▼
                                   [7 Export .bpmn]
```

| Tahap | Input → Output | Catatan |
|---|---|---|
| 1. Ingest | teks/file → `Segment[]` (`S1`, `S2`, …) | Penomoran harus stabil karena menjadi fondasi traceability. Baris tabel SOP AP menjadi satu segmen per baris. |
| 2. Extract | segmen → `ProcessDraft` (IR, §9.1) | Gemini dengan structured output (`responseSchema`). Fase 1 cukup satu panggilan. Fase 2 dua tahap: fakta per kalimat, lalu dirakit (pola Neuberger dkk. 2024). |
| 3. Validate | IR → daftar error | Zod + aturan struktural (§9.2). Error dikirim **apa adanya** ke LLM untuk diperbaiki, maksimal 3 kali. Berhenti kalau set error yang sama muncul 2 kali berturut-turut. |
| 4. Petakan aktor | `actors[]` + daftar jabatan → `orgRoleId` | Kalau tidak ada yang cocok, buat pertanyaan. Nilai tambah kita: fitur "Check SOP Lanes" AlurKerja hanya mencocokkan nama persis ("HR" ≠ "People & Culture"). Format penyimpanannya di XML dijelaskan di §9.3. |
| 5. Compile | IR → XML + DI | Deterministik. Hierarki diubah menjadi graf, join gateway dibuat otomatis, lalu layout ditambahkan. Kontraknya di §9.3. |
| 6. Review | interaksi analis | Edit dilakukan sebagai **operasi** (add / update / remove / move / redirect), bukan generate ulang, supaya ID dan `sourceRefs` tidak hilang. Alurnya preview → apply. |
| 7. Export | `.bpmn` + daftar pertanyaan terbuka | Pengguna mengunggah file lewat Studio → Drive → **New → Upload BPMN or DMN file**. Kirim langsung ke AlurKerja (API/addon/MCP) baru di Fase 3, menunggu arahan Javan. |

## 9. Kontrak data

### 9.1 Intermediate Representation (IR), draf awal

```ts
type ProcessDraft = {
  name: string
  actors: { id: string; name: string; external?: boolean; orgRoleId?: string; sourceRefs: string[] }[]
  flow: FlowElement[]          // urutan array = urutan eksekusi (blok terstruktur)
  questions: Question[]
}

type FlowElement =
  | { kind: "task"; id: string; name: string; actorId: string
      taskType: "user" | "service" | "manual"
      inputs?: DataItem[]; sla?: string; sourceRefs: string[] }
  | { kind: "xor"; id: string; question: string; actorId: string; sourceRefs: string[]
      branches: {
        label: string               // "Ya", "Tidak", "Nominal > 50 juta"
        condition?: Condition       // kosong jika SOP tidak menyebut kondisi terukur → buat Question
        path: FlowElement[]
        next?: string               // ID elemen SEBELUMNYA = loop/rework
        endName?: string            // nama state akhir, mis. "Pengajuan Ditolak"
        sourceRefs: string[]
      }[] }
  | { kind: "and"; id: string; branches: FlowElement[][]; sourceRefs: string[] }

type Condition = { field: string; op: "eq" | "ne" | "gt" | "ge" | "lt" | "le"; value: string | number | boolean }
type DataItem  = { name: string; type: "file" | "text" | "number" | "date" | "boolean" | "select"
                   required: boolean; options?: string[]; sourceRefs: string[] }
type Question  = { id: string; aboutId?: string; text: string; sourceRefs: string[]; options?: string[] }
```

Alasan desain:
- **Hierarkis** (gateway memuat cabang-cabangnya) menjamin setiap split punya join secara konstruksi. Split tanpa join adalah kelemahan LLM yang terdokumentasi di BEF4LLM 2026. Format JSON seperti ini juga terbukti lebih andal daripada XML: di paper BPMN Assistant, JSON gagal 2 kali vs 11 kali untuk XML.
- Field **`next`** untuk loop mengikuti pola bpmn-assistant.
- **End event harus diberi nama sesuai state akhir.** Jangan gabungkan semua end event menjadi satu (kesalahan flowmind).
- **`condition` di IR, `${…}` di XML.** IR menyimpan kondisi terstruktur. Ekspresi `${nominal > 50000000}` baru dibuat oleh compiler.

### 9.2 Aturan validasi (minimum)

- ID unik. Setiap `actorId`, `next`, dan `aboutId` merujuk ke ID yang benar-benar ada.
- Setiap task, gateway, cabang, dan aktor punya minimal satu `sourceRefs` yang valid. Elemen tanpa sumber wajib punya `Question` yang merujuknya.
- **XOR:** minimal 2 cabang, setiap cabang punya `label`, dan paling banyak satu cabang tanpa `condition` (cabang default).
- **AND:** minimal 2 cabang, dan cabangnya tidak boleh punya kondisi.
- Setiap jalur berakhir di end event atau `next`. Tidak boleh ada jalan buntu.
- *(Fase 2)* `condition.field` harus ada di `inputs` milik task sebelum gateway itu (aturan EDGE_E009 di flowmind).
- *(Fase 2)* Penamaan: task berformat **Kata Kerja + Objek**, gateway berupa **kalimat tanya**, dan end event berupa **state akhir** (mengikuti skill `bpmn-naming-conventions` AlurKerja).

### 9.3 Kontrak output BPMN untuk AlurKerja

Diverifikasi 18 Oktober 2026 dari tiga sumber:
- template resmi `hibah-ekraf-template.bpmn` di repo [alurkerja-id/skills](https://github.com/alurkerja-id/skills/blob/main/alurkerja-form/references/hibah-ekraf-template.bpmn), yang ditandai "sudah terbukti berjalan";
- file `public/contract.bpmn` di repo [alurkerja-id/app-v2](https://github.com/alurkerja-id/app-v2);
- definisi namespace (moddle descriptor) di bundle JavaScript Studio (`app.alurkerja.com/studio`).

Kedua repo itu publik tapi **tidak berlisensi**, jadi cukup dirujuk dan jangan disalin ke repo ini.

**Namespace di `<bpmn:definitions>`** (selain bpmn, bpmndi, dc, di, xsi):

| Prefix | URI | Dipakai untuk |
|---|---|---|
| `camunda` | `http://camunda.org/schema/1.0/bpmn` | assignee, candidateGroups, listener |
| `alurkerja` | `http://alurkerja.id/schema/bpmn` | atribut `alurkerja:form`. **Tanpa namespace ini deploy gagal.** |
| `userAssignment` | `https://alurkerja.com/userAssignment` | tipe penugasan di user task |
| `orgselect` | `https://orgselect.com` | role pada lane |
| `candidateStarter` | `http://alurkerja/schema/candidateStarter` | organisasi pada proses/pool |

**Proses, lane, dan pool:**
- Tulis `<bpmn:process isExecutable="true">`. Atribut `historyTimeToLive` tidak ada di kedua file referensi yang terbukti jalan, jadi tidak wajib.
- **Aktor internal menjadi lane** dalam satu `laneSet`. **Pihak eksternal** (misalnya Nasabah) menjadi pool terpisah dengan message flow.
- **Lane → role:** `orgselect:organizationRoleId="<ID node Struktur Organisasi>"`. ID-nya berupa angka, bukan nama.
- **Selama kita belum punya akses ke ID role** (Fase 1–2): samakan `name` lane dengan nama jabatan dan kosongkan `organizationRoleId`. Fitur **Check SOP Lanes** di Studio akan memetakan lane ke role berdasarkan nama (pencocokan persis, mengabaikan huruf besar/kecil dan spasi ganda).
- **Proses/pool → organisasi:** `candidateStarter:organizationId="<ID organisasi>"` (opsional).

**Penugasan user task** (atribut `userAssignment:*`, nilainya ditulis di atribut `camunda:*`):

| Atribut tipe | Nilai yang valid | Nilai ditulis di |
|---|---|---|
| `userAssignment:assigneeType` | `select_from_members`, `select_from_fields`, `create_using_expression` | `camunda:assignee` |
| `userAssignment:candidateUsersType` | sama seperti di atas | `camunda:candidateUsers` |
| `userAssignment:candidateGroupsType` | `select_from_groups`, `create_using_expression` | `camunda:candidateGroups`, berisi **ID role** dipisah koma |

- Default yang dipakai template resmi: `camunda:assignee="${initiator}"` + `userAssignment:assigneeType="create_using_expression"`.
- Untuk task milik jabatan tertentu: `camunda:candidateGroups="<ID role>"` + `userAssignment:candidateGroupsType="select_from_groups"`. Ini butuh ID role.
- Menurut skill `alurkerja-form`, setiap user task **wajib** memasang empat `camunda:taskListener delegateExpression="${globalTaskListener}"` untuk event `create`, `assignment`, `update`, dan `complete`.

**Form:**
- Ditulis sebagai atribut `alurkerja:form` langsung di tag start event atau user task, **bukan** di dalam `extensionElements`.
- Isinya JSON dengan `"` di-encode menjadi `&#34;` (bukan `&quot;`).
- Strukturnya `MAIN_DIV` → `FORM_MAIN` → `DIV` → field.
- Tipe field: `INPUT_TEXT`, `INPUT_TEXTAREA`, `INPUT_NUMBER`, `INPUT_DATE`, `INPUT_EMAIL`, `INPUT_SELECT`, `INPUT_RADIO`, `INPUT_CHECKBOX`, `INPUT_FILE_UPLOAD`, `REMOTE_SELECT`.
- Field read-only memakai `"disabled": true`. Field yang tampil bersyarat memakai `"logic": {"expression": "…"}`.
- **Nama field = nama variabel di kondisi gateway.** Contohnya field `proposal` dipakai oleh `${proposal=="revisi"}`. Field dengan `name` yang sama otomatis membawa nilainya antar tahap.
- Spesifikasi lengkapnya ada di skill [`alurkerja-form`](https://github.com/alurkerja-id/skills/blob/main/alurkerja-form/SKILL.md).

**Alur dan tampilan:**
- **Kondisi:** `<bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${…}</bpmn:conditionExpression>`.
- **Nama sequence flow** yang keluar dari gateway diisi outcome-nya ("Ya" / "Tidak" / "Nominal > 50 juta").
- **BPMN DI (koordinat) wajib ada**, supaya file bisa dibuka di Studio dan bpmn.io.
- **Traceability** disimpan di `<bpmn:documentation>` setiap elemen, misalnya `Sumber: S3, S4 — "<kutipan>"`. Ini tag standar BPMN, jadi ikut terbawa ke AlurKerja tanpa namespace tambahan.

**Cara masuk ke AlurKerja:**
1. Unggah lewat Studio → Drive → **New → Upload BPMN or DMN file** (hanya menerima `.bpmn`/`.dmn`). Alternatifnya, buka tab **Edit XML** di editor, pilih semua, tempel XML baru, lalu Save.
2. Klik **Deploy** ke **Testing** (bisa oleh siapa saja) atau **Live** (hanya role Owner).
3. Studio punya editor DMN dan menerima upload `.dmn`, jadi output DMN di Fase 3 bisa langsung dipakai.

Validasi akhir tetap **deploy test** di tenant AlurKerja.

## 10. Rencana bertahap

| Fase | Target waktu | Lingkup | Selesai bila |
|---|---|---|---|
| **1. Prototype Alpha** | Pendaftaran | Teks tempel → IR (lane, XOR, loop, label kondisi, `sourceRefs`, `questions`) → validator + retry → BPMN + DI → viewer bpmn-js dengan highlight sumber → ekspor `.bpmn`. Jalankan SOP yang sama di **NORA** (akun trial) sebagai pembanding. | SOP kredit di `README.md` menghasilkan lane Petugas dan Analis, pihak Nasabah, 2 gateway, dan **minimal 3 pertanyaan** (lihat di bawah tabel). File ekspor bisa dibuka di bpmn.io. Ada catatan perbandingan hasil kita vs NORA. |
| **2. Readiness Review** | Nov 2026 | `.docx`/`.pdf` + tabel SOP AP; kontrak §9.3 penuh (`alurkerja:form` dari Kelengkapan, SLA dari Waktu); kondisi executable + cek field; pemetaan aktor → jabatan; edit sebagai operasi; set uji + skrip evaluasi | Target metrik Fase 2 di §11 tercapai |
| **3. Demo Day** | Des 2026 | DMN untuk aturan bertingkat (Business Rule Task); deteksi ambiguitas dengan ekstraksi berulang (N=3, bandingkan hasilnya; teknik Matei dkk. 2026); deploy test ke Camunda 7 / tenant AlurKerja; integrasi (addon/MCP/API) sesuai arahan Javan | Minimal satu SOP nyata berhasil di-deploy dan dijalankan di AlurKerja |

Tiga pertanyaan minimum untuk SOP kredit di Fase 1, karena SOP-nya memang tidak menjelaskan hal-hal ini:

1. Setelah dikembalikan, apakah nasabah bisa mengajukan ulang, atau prosesnya selesai?
2. Apa yang terjadi kalau pengajuan tidak memenuhi syarat?
3. Siapa yang memberi persetujuan?

## 11. Evaluasi kualitas

Set uji disimpan di `eval/sops/` (belum dibuat). Setiap SOP disertai `expected.json` berisi aktor, jumlah task, gateway, loop, dan pertanyaan yang wajib muncul. Komposisinya:
- contoh SOP kredit di `README.md`;
- 3–5 SOP AP pemerintah (publik);
- 3–5 SOP prosa (bank/HR);
- 2 SOP yang **sengaja dibuat tidak lengkap**.

| Metrik | Fase 1 | Fase 2 |
|---|---|---|
| Lolos validator (setelah retry) | 100% untuk contoh README | ≥ 90% set uji |
| Elemen dengan `sourceRefs` valid | 100% | 100% |
| Aktor/lane sesuai `expected.json` | contoh README benar | ≥ 80% |
| Celah yang sengaja ditanam dan tertangkap sebagai pertanyaan | — | ≥ 70% |
| Berhasil di-deploy di Camunda 7 | — | Fase 3 |

**Model:** mulai dengan Gemini yang sudah dipakai, lalu ukur hasilnya. Di benchmark ProMoAI (model 2024), Gemini kelas Flash lebih lemah daripada Pro (0,73 vs 0,87). Kalau tingkat lolos validator rendah, coba model Pro untuk tahap Extract.

Benchmark publik yang ada (PET, MaD, dan lainnya) berbahasa Inggris dan sebagian sintetis. **Set uji SOP Indonesia ini sekaligus menjadi kontribusi kita sendiri.**

## 12. Nasib kode yang ada sekarang

| Bagian | Status | Alasan |
|---|---|---|
| `lib/gemini-sop.ts` | **Tulis ulang** | Skema datar `{name, description, isDecision}` tidak bisa menampung aktor, loop, kondisi, maupun sumber |
| `generateBpmnFromSop` di `app/actions.ts` | **Ganti** dengan compiler IR → XML | Builder linear, gateway selalu Approved/Rejected, tidak ada DI |
| `app/generator/page.tsx` | **Pertahankan halamannya**, ganti renderer `BpmnDiagram` buatan sendiri dengan bpmn-js | Renderer sendiri tidak bisa highlight maupun edit |
| `lib/workflow-engine.ts`, `lib/bpmn-parser.ts`, `prisma/schema.prisma`, `app/inbox`, `app/tasks`, `app/instances`, `app/workflows`, `components/DynamicTaskForm.tsx`, `components/StartInstanceButton.tsx` | **Dibekukan.** Jangan dikembangkan. Hapus setelah alur baru berjalan (keputusan tim) | Menduplikasi fitur AlurKerja (§4) |
| `test.json` | Hapus | Tidak terkait (isinya respons API job title) |

Fase 1 **tidak butuh database**. Pipeline-nya stateless: input SOP, output draf.

## 13. Dependensi dan lisensi

**Rencana dependensi** (belum terpasang):
- `bpmn-js`: viewer dan modeler. Lisensinya bpmn.io license, yang **mewajibkan watermark bpmn.io tetap terlihat**.
- `bpmn-auto-layout` (MIT): layout DI. **Lakukan spike dulu**, karena dukungan lane belum pasti. Cadangannya layout berlapis per lane yang kita tulis sendiri.
- `zod` (MIT): validasi IR di batas data dari LLM.
- Parser `.docx`/`.pdf`: dipilih di Fase 2.

**Kode boleh ditiru (MIT, copyright wajib dicantumkan):**
- [bpmn-assistant](https://github.com/jtlicardo/bpmn-assistant)
- [flowmind](https://github.com/Moonlight168/flowmind)

**Hanya boleh diambil idenya (kode dan teks prompt jangan disalin):**
- [ProMoAI](https://github.com/fit-process-mining/ProMoAI) (AGPL-3.0): menyalin kodenya mewajibkan seluruh produk ikut dibuka.
- [ProcessAce](https://github.com/jgleiser/ProcessAce) (Sustainable Use License): **bukan open source**, dan melarang dipakai sebagai inti produk komersial.

**Data dan referensi lain:**
- **Dataset PET:** lisensinya bertentangan (CC BY-NC-SA 4.0 di arXiv vs MIT di Hugging Face). Jangan dipakai untuk produk sebelum dipastikan.
- **Repo `alurkerja-id`** (app-v2, skills, sdk): publik tanpa lisensi, jadi hanya dirujuk.

## 14. Referensi: apa yang diambil dari mana

| Sumber | Yang kita ambil |
|---|---|
| bpmn-assistant ([paper](https://arxiv.org/html/2509.24592v2)) | IR bersarang + `next` untuk loop; daftar aturan validator; operasi edit; cara memakai `bpmn-auto-layout` |
| flowmind | Kondisi terstruktur `{field, op, value}`; aturan form (hanya untuk task yang memasukkan data); prompt "tanya, jangan tebak"; pipeline validator + berhenti kalau error berulang; alur edit preview → apply |
| ProMoAI ([paper](https://arxiv.org/html/2412.00023v1)), ide saja | Mode ketat tanpa mengarang; few-shot disertai "kesalahan yang harus dihindari" |
| ProcessAce, ide saja | Bahasa output mengikuti bahasa input |
| [Neuberger dkk. 2024](https://arxiv.org/pdf/2407.18540) | Ekstraksi per kalimat (F1 relasi 0,89 di PET) sebagai dasar traceability |
| [Matei dkk. 2026](https://arxiv.org/abs/2604.10884) | Deteksi ambiguitas lewat generate berulang lalu dibandingkan |
| [BEF4LLM 2026](https://arxiv.org/html/2601.21787v1) | Kelemahan LLM (split tanpa join) diterjemahkan menjadi aturan validator |
| [Camunda BPMN Copilot](https://docs.camunda.io/docs/components/early-access/alpha/bpmn-copilot/) | Pembanding: hanya Camunda 8, tanpa pool/lane. Celah ini kita isi |
| AlurKerja: [docs](https://docs.alurkerja.com/), [skills](https://github.com/alurkerja-id/skills), [YouTube](https://www.youtube.com/@alurkerja/videos) | Kontrak output, konvensi penamaan, Check SOP Lanes, cara kerja Studio |
| [Permenpan RB 35/2012](https://www.kemhan.go.id/itjen/wp-content/uploads/2017/03/bn649-2012lamp.pdf) | Format SOP AP |

## 15. Fakta platform AlurKerja (diverifikasi 18 Oktober 2026)

| Topik | Fakta | Sumber |
|---|---|---|
| **Fitur AI yang sudah ada** | **NORA** ("Create SOP with NORA"): nama + deskripsi teks → diagram BPMN yang langsung disimpan di Drive (sekitar 30–60 detik). **Create SOP from Wizard**: pengguna mengisi nama, deskripsi, daftar role, dan role pemulai; AI menuliskan teks alur, lalu sistem membuat BPMN. **Documentation → AI Generate** (IND/EN): BPMN → narasi SOP. **Generate Test**. **AI Usage / AI Quota** per tenant. Gateway AI "Merapi" dengan fallback OpenAI. | Bundle Studio; [release 2026.10.1.1](https://alurkerja.com/blog/alurkerja-released-20261011); [video Documentation](https://www.youtube.com/watch?v=SSgb70eqi6c) |
| **Batas NORA yang terlihat** | Input hanya satu kotak teks; tidak ada upload dokumen (*"This description is the only material NORA uses"*). Hasilnya langsung disimpan sebagai file. Layar hasil hanya menampilkan nama SOP dan waktu generate; UI tidak menampilkan jejak sumber maupun daftar pertanyaan. Perilaku backend tidak terlihat, dan **kualitas diagramnya belum kita uji**. | Bundle Studio (UI saja) |
| **Import BPMN** | Drive → New → Upload BPMN or DMN file (`.bpmn`/`.dmn`), atau tab Edit XML lalu tempel | Bundle Studio; skill `alurkerja-form` |
| **Deploy** | Environment Testing atau Live. Live hanya bisa oleh role Owner. Perubahan baru berlaku setelah deploy ulang. | [docs: Deploy](https://docs.alurkerja.com/v2/studio/bpmn-editor/002-bpmn-deploy) |
| **Penugasan** | Assignee, Candidate Users, atau Candidate Groups, masing-masing dipilih dari daftar atau ditulis sebagai expression. Format XML-nya di §9.3. | [docs: Assignment](https://docs.alurkerja.com/v2/studio/bpmn-editor/001-bpmn-assignment); bundle Studio |
| **Struktur Organisasi** | Organisasi → pohon role → anggota. Pool dipetakan ke organisasi (Candidate Starters), lane ke role (Organization Mapping). Bisa disinkronkan dari Odoo (flag, mati di SaaS). Ada API **internal** yang tidak terdokumentasi dan butuh login: `GET /api/v1/compro/org-chart/tenant/{tenantId}/tree`. | [docs: Organization Structure](https://docs.alurkerja.com/v2/studio/organization-structure); bundle Studio |
| **Spesifikasi form** | Didokumentasikan di skill `alurkerja-form` (repo resmi `alurkerja-id`). Tidak ada JSON Schema formal. | [skill alurkerja-form](https://github.com/alurkerja-id/skills/blob/main/alurkerja-form/SKILL.md) |
| **Engine** | Fork Camunda 7 (Apache-2.0). Template referensi dibuat untuk Camunda Platform 7.23. `historyTimeToLive` tidak wajib. | [Camunda 7 Fork](https://alurkerja.com/camunda-7-fork); template |
| **MCP** | MCP Connection dipakai untuk menjalankan proses (`list_workspaces`, `start_process`, `list_my_tasks`, `get_task_form`, `complete_task`, …). Phase 2 menambah master data, histori, dan KPI. **Tidak ditemukan** tool untuk membuat atau men-deploy BPMN. | [video MCP](https://www.youtube.com/watch?v=pQ45kug4Nck); skill `alurkerja-testing`; release 2026.10.1.1 |
| **Akses uji** | Trial gratis 7 hari. Ada Test Mode untuk proses yang di-deploy ke Testing. | [FAQ](https://github.com/javanlabs/alurkerja-docs/blob/main/content/docs/faq.mdx); docs Deploy |

**Implikasi:** kita bukan satu-satunya generator BPMN di AlurKerja. Nilai kita harus terlihat jelas dibanding NORA:
1. **Dokumen utuh** sebagai input: prosa panjang, `.docx`/`.pdf`, dan tabel SOP AP.
2. **Jejak ke kalimat sumber.**
3. **Pertanyaan** untuk informasi yang tidak ada di SOP, bukan tebakan.
4. **Lebih siap dijalankan:** lane dipetakan ke role, form dari kolom Kelengkapan, kondisi gateway executable.

Karena itu Fase 1 wajib menyertakan perbandingan langsung dengan NORA memakai SOP yang sama.

## 16. Pertanyaan terbuka untuk Javan

> Ditunda sampai tahap coaching / Problem Owner Clinic setelah lolos seleksi proposal. Sebelum itu, jangan dikirim ke Javan.

1. **Posisi terhadap NORA:** bagaimana Javan ingin produk kita diposisikan? Sebagai pelengkap NORA (input dokumen + review), sebagai fitur di dalam NORA, atau sebagai produk terpisah? Apakah ada rencana NORA menerima dokumen?
2. **Akses integrasi:** bolehkah kami memakai API internal (Struktur Organisasi, upload ke Drive, deploy) dengan Auth Token workspace? Atau jalur resmi mana yang diinginkan: addon (tag `module`), MCP, atau REST?
3. **Tenant pengembangan:** trial 7 hari tidak cukup sampai Demo Day (Desember 2026). Bisakah kami mendapat tenant jangka panjang untuk deploy test?
4. **Lisensi materi referensi:** repo `alurkerja-id` (template BPMN, skill, `contract.bpmn`) tidak berlisensi. Bolehkah file-file itu dipakai sebagai fixture uji di repo kami?
5. **Contoh SOP nyata:** bisakah kami mendapat SOP klien (sudah dianonimkan) untuk set uji?

## 17. Glosarium

- **SOP**: dokumen langkah kerja standar. **SOP AP**: format SOP pemerintah menurut Permenpan RB 35/2012.
- **BPMN**: standar diagram alur proses. **DMN**: standar tabel aturan keputusan.
- **Lane / Pool**: jalur per aktor / per pihak (organisasi).
- **Gateway**: titik percabangan. XOR berarti pilih satu cabang, AND berarti semua cabang berjalan paralel.
- **IR (Intermediate Representation)**: JSON perantara yang dihasilkan LLM sebelum diubah menjadi XML.
- **DI (Diagram Interchange)**: bagian XML BPMN yang menyimpan koordinat gambar.
- **`sourceRefs`**: daftar nomor kalimat SOP (`S1`, `S2`, …) yang menjadi sumber sebuah elemen.
- **Candidate group**: grup atau jabatan yang berhak mengambil sebuah task.
- **`alurkerja:form`**: atribut XML tempat AlurKerja menyimpan definisi form.
- **NORA**: fitur AI di Studio AlurKerja yang membuat diagram BPMN dari nama + deskripsi singkat.
- **`orgselect:organizationRoleId`**: atribut lane yang menyimpan ID role dari Struktur Organisasi.

---

*Perbarui dokumen ini setiap kali ada keputusan yang mengubah lingkup, kontrak data, atau prinsip produk.*

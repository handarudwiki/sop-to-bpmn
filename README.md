# FlowForge: SOP → BPMN untuk AlurKerja

Mengubah dokumen SOP berbahasa Indonesia (prosa, `.docx`, `.pdf`, tabel SOP AP) menjadi draf BPMN 2.0 yang bisa diimpor ke AlurKerja Studio. Gemini menulis IR (JSON); validator dan compiler di server yang menulis BPMN XML. Latar belakang produk ada di `overview.md`.

## Menjalankan

```bash
npm install
cp .env.example .env   # atau buat .env berisi GEMINI_API_KEY=...
npm run dev            # Vite (5173) + API Express (8787), /api di-proxy oleh Vite
```

Produksi: `npm run build && npm start`. Express menyajikan `dist/` dan `/api` dari port yang sama.

| Variabel | Default | Keterangan |
|---|---|---|
| `GEMINI_API_KEY` | wajib | Kunci dari Google AI Studio |
| `GEMINI_MODEL` | `gemini-3.5-flash` | Model utama |
| `GEMINI_FALLBACK_MODELS` | `gemini-3.5-flash-lite` | Dipakai berurutan bila kuota harian model utama habis (429) |
| `PORT` | `8787` | Port API |

## Pipeline

```
[ingest] → [Gemini tahap 1: aktor, alur, pertanyaan] → [validator] ─gagal→ perbaiki (maks. 3x)
        → [Gemini tahap 2: data object/store, message flow, anotasi, group] → [validator]
        → [compiler: IR → Graph + join otomatis + layout] → [BPMN XML + DI]
```

| Endpoint | Fungsi |
|---|---|
| `POST /api/ingest` | `multipart file` (.docx/.pdf/.txt) atau `{text}` → segmen bernomor `S1..` (prosa) / `R1..` (baris SOP AP). `.docx` diurai mammoth; `.pdf` dibaca Gemini. |
| `POST /api/extract` | `{ingest, orgRoles}` → stream NDJSON progres per tahap, diakhiri `{type:"result", extraction}` |
| `POST /api/compile` | `{extraction, answers}` → `{graph, xml, warnings}`. Deterministik, tanpa LLM; dipanggil ulang tiap kali analis menjawab pertanyaan. |
| `GET /api/regulations` | Pustaka regulasi: eksternal bawaan + internal unggahan (ringkasan) |
| `GET /api/regulations/:id` | Satu regulasi lengkap dengan pasal/ketentuannya |
| `POST /api/regulations` | `multipart file` (.docx/.pdf/.txt) atau `{text}` → regulasi internal. Gemini memecahnya menjadi ketentuan (kewajiban/larangan/batas), disimpan di `data/regulations/`. |
| `DELETE /api/regulations/:id` | Hapus regulasi internal (eksternal bawaan tidak bisa dihapus) |
| `POST /api/compliance` | `{extraction, answers, regulationIds}` → stream NDJSON per tahap, diakhiri `{type:"result", report}` |
| `GET /api/health` | Status kunci dan model aktif |

Kode: `server/` (Express, Gemini, validator, compiler, XML, kepatuhan), `shared/` (tipe, IR + zod, layout yang dipakai SVG maupun BPMN DI), `src/` (UI React).

## Governance & Compliance Guardrail

Tab **Kepatuhan** di halaman Review memetakan setiap elemen diagram ke pasal regulasi dan menandai risiko kepatuhan.

- **Regulasi eksternal** sudah tersedia bawaan (`server/catalog.ts`), tidak perlu diunggah: UU 8/2010 (TPPU), POJK 8/2023 (APU-PPT), POJK 18/POJK.03/2016 (manajemen risiko bank), POJK 22/2023 (pelindungan konsumen), UU 27/2022 (PDP), ISO/IEC 27001:2022 Annex A, UU 25/2009 (pelayanan publik), PermenPAN-RB 35/2012, Perpres 95/2018 (SPBE). Isinya ringkasan, bukan kutipan resmi. Rujukan pasal hanya ditulis bila nomornya pasti; selain itu dipakai nama pokok ketentuan.
- **Regulasi internal** (kebijakan, pedoman, peraturan direksi) diunggah perusahaan dari tab yang sama dan bisa dipakai ulang untuk SOP lain.
- Pilihan awal regulasi eksternal ditebak dari isi SOP (perbankan/pemerintah). Pengguna bisa mengubahnya.

```
[Graph] → [knowledge graph: elemen ↔ konsep ↔ pasal] → [retrieval: konsep elemen + tetangga 1 hop + BM25]
        → [Compliance Agent: pemetaan + temuan + saran revisi] → [Audit Agent: konfirmasi/koreksi/tolak + temuan terlewat]
        → [rekonsiliasi: buang rujukan ke elemen/pasal yang tidak ada]
```

Fakta struktural (kandidat konflik pemisahan tugas, elemen yang memproses data pribadi, jalur penolakan tanpa pemberitahuan, GAP yang belum dijawab) dihitung dari diagram, lalu diberikan ke agent sebagai bahan yang harus diverifikasi. Temuan muncul sebagai tanda `!` di diagram. Hasil pemeriksaan ditandai usang bila jawaban pertanyaan berubah setelahnya.

## Notasi BPMN yang didukung

Mengikuti kategori di [bpmn.id/docs/referensi/notasi](https://bpmn.id/docs/referensi/notasi).

- **Activity:** user, manual, service, script, business rule, send, receive task; sub-process (embedded, event, transaction, ad-hoc); call activity. Marker loop, multi-instance paralel/berurutan, compensation.
- **Event:** start, end, intermediate catch/throw, boundary interrupting/non-interrupting. Trigger none, message, timer, error, signal, conditional, compensation, escalation, cancel, terminate, link, multiple, parallel multiple. Kombinasi posisi × trigger divalidasi sesuai matriks BPMN 2.0.
- **Gateway:** exclusive, inclusive, parallel, event-based, complex. Join dibuat otomatis oleh compiler; cabang XOR/OR tanpa kondisi menjadi default flow.
- **Pool & lane:** lane per jabatan, nested lane, black-box pool untuk pihak eksternal.
- **Flow:** sequence (normal, conditional, default), message flow, association, data input/output association.
- **Artifact:** data object (state, input/output, collection), data store, text annotation, group.

Catatan ekspor: hanya user task yang diberi `alurkerja:form`, assignee, dan task listener. Service/send task diekspor sebagai external task (`camunda:topic`), script task dengan skrip placeholder, business rule task dengan `camunda:decisionRef`. Notasi yang tidak dieksekusi Camunda 7 (complex gateway, ad-hoc, event multiple, loop standar) tetap diekspor dan ditandai di panel "catatan sebelum deploy".

## Pengecekan

```bash
npm run check:notation   # fixture tanpa LLM yang memakai semua notasi → validator → XML → bpmn-moddle
npm run check:compliance # tanpa LLM: integritas katalog regulasi + knowledge graph + retrieval pada skenario contoh
npm run check:e2e -- public/examples/sop-pengajuan-kredit.docx "Customer Service Officer,Analis Kredit"
                         # ingest → Gemini → compile → bpmn-moddle (butuh server jalan dan kuota Gemini)
```

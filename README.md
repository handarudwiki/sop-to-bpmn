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
| `GET /api/health` | Status kunci dan model aktif |

Kode: `server/` (Express, Gemini, validator, compiler, XML), `shared/` (tipe, IR + zod, layout yang dipakai SVG maupun BPMN DI), `src/` (UI React).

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
npm run check:e2e -- public/examples/sop-pengajuan-kredit.docx "Customer Service Officer,Analis Kredit"
                         # ingest → Gemini → compile → bpmn-moddle (butuh server jalan dan kuota Gemini)
```

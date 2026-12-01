# Uji pasangan SOP ↔ BPMN rujukan · 1 Desember 2026

SOP AP dari jurnal yang juga memuat BPMN buatan penulis untuk prosedur yang sama. BPMN rujukan disalin dari gambar Bizagi ke struktur (`eval/pairs/*.gold.json`); SOP dimasukkan ke FlowForge sebagai teks (`eval/pairs/*.txt`) lewat jalur yang sama dengan menu Tempel teks. Model: `cx/gpt-6-luna` lewat gateway, pembaca dokumen AI-first.

| Ukuran | Sepinggan · Surat Keterangan Bertempat Tinggal | Dispustakar Balikpapan · Pengusulan Karis/Karsu |
|---|---|---|
| Sumber | Cahyanti dkk., JTKSI 5(3) 2022, CC BY-SA 4.0 | Pratama & Putra, Jurnal Format 10(1) 2021, CC BY-SA 4.0 |
| Langkah SOP tercakup | 8/8 (5 tugas + 3 langkah pemohon sebagai pesan/event) | 6/6 (2 baris SOP masing-masing = 2 tugas rujukan) |
| Pelaksana (lane) tepat | 5/5 | 6/6 |
| Alur antar-langkah (F1) | 1,00 | 0,92 (presisi 1,00 · recall 0,86) |
| Keputusan + putaran balik | 1/1 | 1/2 (keputusan kedua terlewat) |
| SLA dari kolom Waktu | 5/5 | 6/6 |
| Data object | 1/1 | 2/2 |
| Error BPMN Linter | 0 | 0 |
| Pertanyaan konfirmasi | 2 (jabatan AlurKerja) | 1 (siapa penyetuju, kembali ke mana; dijawab opsi pertama) |
| Waktu proses | 105 dtk | 121 dtk |

Aturan penilaian (`eval/pairs/score2.py`): tugas dicocokkan satu-satu menurut kemiripan kata (kata kerja ditimbang); langkah pelaksana yang tidak punya lane di BPMN FlowForge (pihak eksternal) dihitung tercakup bila muncul sebagai event/pesan; satu tugas FlowForge boleh mencakup dua tugas rujukan bila pelaksananya sama (SOP AP menulis "Menyiapkan dan menelaah" dalam satu baris). Tugas tambahan tetap dilaporkan.

Catatan jujur:
- Dua pasangan, jadi ini bukti kualitatif yang kuat, bukan angka populasi.
- Di Sepinggan, pemohon dimodelkan sebagai pool eksternal dengan alur pesan (pemohon bukan pengguna AlurKerja); BPMN rujukan menaruh pemohon sebagai lane berisi tugas. Versi ketat (hanya tugas) memberi F1 aktivitas 0,77.
- Di Dispustakar keputusan baris 3 hanya tertulis di bagan SOP; FlowForge tidak memodelkannya, dan menambah tugas "Memutuskan persetujuan" dari jawaban pertanyaan konfirmasi.
- Pasangan akademik berbahasa Inggris (Friedrich Model3-5) gagal: jawaban AI tidak terbaca.

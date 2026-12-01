# Ringkasan evaluasi FlowForge · 1 Desember 2026

Semua persentase disertai interval kepercayaan 95% (IK95%, metode Wilson) karena sampelnya kecil. Angka diambil dari skrip yang bisa diulang di `eval/`.

## 1. SOP → BPMN → AlurKerja (uji E2E pada SOP nyata)

| Ukuran | Hasil |
|---|---|
| Ekstraksi LLM berhasil pada percobaan pertama | 4/8 (50%, IK95% 22%–78%) |
| Ekstraksi berhasil setelah perbaikan batas token (percobaan ulang) | 5/8 (62%, IK95% 31%–86%) |
| Waktu ekstraksi (LLM lokal bonsai-27b, 1 slot) | median 13.5 menit/SOP |
| Langkah SOP muncul di BPMN (cakupan) | 92/92 (100%, IK95% 96%–100%) |
| Elemen BPMN punya kalimat sumber (anti-halusinasi) | 176/177 (99%, IK95% 97%–100%) |
| BPMN tanpa error BPMN Linter | 4/7 (57%, IK95% 25%–84%) |
| Semua lane cocok jabatan AlurKerja tanpa koreksi | 1/7 (14%, IK95% 3%–51%) |
| Deploy ke AlurKerja TEST berhasil (setelah jawaban jabatan) | 7/7 (100%, IK95% 65%–100%) |
| Instance uji berjalan di AlurKerja | 7/7 (100%, IK95% 65%–100%) |

Sumber: `eval/results/e2e-deploy-2026-12-01-01-46.json` dan log ekstraksi. Kegagalan ekstraksi: 2 kali keluaran LLM terpotong di 8.192 token (sudah diperbaiki), 2 kali koneksi ke server LLM terputus (ETIMEDOUT/ECONNRESET lewat VPN; infrastruktur, bukan produk).

## 2. Uji terhadap kunci jawaban (benchmark 30 Nov, 6 kasus, 11 run)

| Ukuran | Hasil |
|---|---|
| Lolos validator struktur | 7/11 (64%, IK95% 35%–85%) |
| Aktor SOP ditemukan | rata-rata 91% |
| Gateway sesuai kunci | 10/11 (91%, IK95% 62%–98%) |
| Celah SOP yang ditanyakan (pertanyaan konfirmasi) | rata-rata 56% — titik lemah |

## 3. Intelijen Keputusan

| Ukuran | Hasil |
|---|---|
| Pola tertanam ditemukan (recall) | 7/7 (100%, IK95% 65%–100%) |
| Alarm palsu anomali beban pada log acak | 0/20 (0%, IK95% 0%–16%) |
| Alarm palsu aturan tersirat pada log acak | 0/20 (0%, IK95% 0%–16%) |
| Alarm palsu aturan pribadi pada log acak | 0/20 (0%, IK95% 0%–16%) |
| Klaim saat data di bawah syarat (4, 10, 14 kasus) | 0 klaim |
| Deteksi lensa domain benar | 7/7 (100%, IK95% 65%–100%) |
| Peran variabel dari profil LLM (Penerbitan Surat Keterangan) | 13/13 benar (1 proses; IK95% 77%–100%) |

## 4. Bug yang ditemukan uji E2E dan sudah diperbaiki (dengan tes reproduksi)

1. Exclusive gateway bercabang tunggal masih membawa kondisi → Camunda menolak deploy (ENGINE-09005). Kondisi tidak lagi ditulis; aturan linter `xor-gateway-single-branch` memperingatkan cabang keputusan yang hilang. Tes: `npm run check:gateway`.
2. Diagram menggambar asosiasi data ke event yang elemen semantiknya tidak ditulis → ENGINE-09005. Edge diagram kini hanya untuk asosiasi yang ditulis. Tes: `npm run check:gateway`.
3. Keluaran LLM terpotong di 8.192 token ("Jawaban AI tidak bisa dibaca"). Batas dinaikkan ke 16.384 dan pesan "terpotong" dibedakan memakai `finish_reason`.
4. Judul SOP tersimpan dalam bentuk ID (`snake_case`). Tes: `npm run check:library`.

## 5. Keterbatasan yang jujur

- Ukuran kualitas SOP → BPMN di bagian 1 memakai jejak sumber (cakupan dan elemen bersumber), bukan BPMN rujukan buatan tangan. Set emas BPMN baru ada untuk 6 kasus benchmark (bagian 2).
- Struktur organisasi workspace demo hanya punya 3 jabatan, jadi lane SOP lintas domain perlu dipetakan (pertanyaan jabatan). Di uji ini jawaban jabatan diisi oleh skrip, meniru satu tindakan reviewer.
- Data AlurKerja nyata baru 4 kasus selesai; analisis yang butuh volume diuji dengan log contoh berpola tertanam dan log acak.

# Data uji FlowForge

Diunduh 30 Nov 2026 dari sumber publik. Katalog dan alasan pemilihan ada di `knowledge/notes/13-katalog-data-uji-kendali.md`. Rencana penggunaannya ada di `tasks/plan.md` §7.

**Isi folder ini tidak masuk git** (lihat `.gitignore`). Yang dilacak hanya README ini dan `SHA256SUMS`. Alasannya:
- lisensi beberapa dataset non-komersial;
- dokumen SOP memuat nama/NIP pejabat (samarkan saat demo);
- ukurannya besar.

Untuk mengunduh ulang, pakai tautan di katalog. Cek integritas dengan `shasum -a 256 -c SHA256SUMS`.

## Struktur

| Folder | Isi | Lisensi / status |
|---|---|---|
| `sop/A01`–`A19` (minus A02, A03) | 17 dokumen SOP publik Indonesia: keuangan, pengadaan, adminduk, kesehatan, kepegawaian. A10 = 46 SOP, A11 = ±90 SOP, A19 = hasil OCR berderau | Dokumen publik pemerintah/kampus |
| `regulasi/` | 24 peraturan + 1 lampiran + 1 putusan MK, sumber rule pack: PP 60/2008, UU 27/2022 + Putusan MK 151/2024, PMK 62/2023 + perubahan 107/2024 & 41/2026, Perpres PBJ 16/2018/12/2021/46/2025, PermenPAN-RB 35/2012 + lampiran, 59/2020 (dicabut) & 8/2026, POJK 11/2022, 12/2024, 17/2023, 22/2023, SEOJK 35/2017, PP 71/2019, PP 12/2019, UU 24/2013, UU 28/2014, Permenkes 24/2022, PerBPKP 5/2021, PER-2/MBU/03/2023, Peraturan BPK 1/2026 | Peraturan tidak dilindungi hak cipta (UU 28/2014 Ps. 42) |
| `bpmn/camunda-invoice` | `invoice.v1/v2.bpmn`, `reviewInvoice.bpmn`, DMN | Apache-2.0 |
| `bpmn/pet` | PET dataset (45 teks beranotasi, parquet) | MIT |
| `bpmn/mangler-klievtsova-2023` | 24 teks × 8–11 BPMN + skor pakar | CC BY 4.0 |
| `bpmn/omg-bpmn-by-example` | OMG BPMN 2.0 by Example (PDF + ZIP) | Ketentuan OMG |
| `bpmn/sap-sam` | SAP-SAM, ±1 juta model, zip 4,76 GB (MD5 cocok dengan Zenodo 7012043; belum diekstrak) | **Non-komersial, tanpa karya turunan.** Jangan redistribusi |
| `repo/` | Shallow clone (`--depth 1`) **tanpa data Git LFS**: camunda-bpm-examples, Flow-Bench, PAGED, SAP multimodal (Apache-2.0); bpmn-for-research (**akademik saja**); bpmn-js-examples. Commit di bawah | Lihat LICENSE tiap repo |
| `log/bpic-2012`, `bpic-2017` | Log pengajuan pinjaman (MD5 cocok dengan 4TU) | 4TU Terms of Use |
| `log/bpic-2019-purchase-to-pay` | P2P, 728 MB, 627 user | CC BY 4.0 |
| `log/bpic-2020-domestic-declarations` | Penggantian biaya perjalanan, `org:role` per peran (MD5 cocok) | **CC BY-NC 4.0** |
| `log/road-traffic-fine` | Denda lalu lintas | 4TU Terms of Use |

## Commit repo (30 Nov 2026)

| Folder | Commit |
|---|---|
| `repo/bpmn-io-bpmn-js-examples` | `576d2eb249967e06639a276b7bf7f356602464fe` |
| `repo/camunda-bpmn-for-research` | `1416f6f2104ae597eafa3097946140ebc2136a53` |
| `repo/camunda-camunda-bpm-examples` | `6c7f4c4adb4beb9a2f5d4c5e49fc1ddfc6dab3fc` |
| `repo/IBM-Flow-Bench` | `2e4c1e3a128d27b905ab98baa7b13fe4433c9ce7` |
| `repo/SAP-archive-multimodal-generative-ai-for-bpm` | `b527e022cc770d38ab01a901df83d2cc0f270677` |
| `repo/SCUNLP-PAGED` | `c0cf4e8552afc6aa0e6ef00e5de01beac0100a05` |

**Jangan clone SAP multimodal dengan Git LFS.** Data LFS-nya (pickle SAP-SAM) ±49 GB dan pada 30 Nov sempat membuat disk penuh. Pakai `GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 …`; data modelnya sudah ada di `bpmn/sap-sam`.

## Belum berhasil diunduh

- **A02** LS Perjalanan Dinas dan **A03** GUP/UP (Politeknik Imigrasi, `esopi-bpsdm.kemenkumham.go.id`): sertifikat TLS server **sudah kedaluwarsa**, sehingga unduhan otomatis ditolak. Pilihannya: unduh manual lewat browser (akan muncul peringatan sertifikat), atau pakai A01/A05/A06 sebagai pengganti untuk uji PPK × PPSPM × Bendahara.
- Tautan yang sudah gagal saat katalog disusun (Nganjuk, Poltekkes Solo, Kemenkumham Banten, MaD, Friedrich 2011, BEF4LLM, SE BI 2012) tidak dicoba.

## Catatan pemakaian

- Nama dan NIP pejabat di SOP **disamarkan** sebelum tampil di demo atau slide.
- SAP-SAM, bpmn-for-research, dan BPIC 2020 hanya untuk evaluasi riset. Jangan dikemas ke produk atau di-commit.

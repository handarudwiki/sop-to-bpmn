# Video demo FlowForge (Remotion)

Video demo ±3,5 menit berbahasa Indonesia dengan narasi suara dan subtitle. Semua yang tampil (diagram, pertanyaan, hasil BPMN Linter, form, temuan Inspector) adalah **keluaran asli pipeline** pada `public/examples/sop-pengajuan-kredit.docx`, bukan mock.

```
video/
  scripts/prepare-data.mts  # jalankan pipeline asli → src/data/demo.json (+ draft.json)
  scripts/tts.mts           # narasi → public/audio/*.wav + src/data/voice.json (durasi)
  src/narration.ts          # naskah per adegan, dibangun dari data asli
  src/scenes.tsx            # 9 adegan; durasi tiap adegan mengikuti panjang narasinya
  src/Diagram.tsx           # menggambar diagram dari layout asli (shared/layout.ts)
```

## Membuat ulang

```bash
cd video
npm install
npm run data      # pakai draf IR tersimpan; tanpa --reuse (lihat script) Gemini dipanggil ulang
npm run voice     # suara macOS `say`, otomatis memilih suara Indonesia terbaik yang terpasang
npm run studio    # pratinjau di browser
npm run render    # → out/flowforge-demo.mp4 (1920×1080, 30 fps, H.264) — macOS 15+ / Linux / Windows
npm run render:mac  # macOS < 15: frame JPEG (tanpa audio) → narasi digabung → encode dengan AVFoundation
```

Catatan:
- **Suara.** Key Gemini proyek ini tidak punya kuota model audio, jadi narasi memakai TTS macOS. Untuk suara yang lebih natural, unduh *Damayanti (Enhanced/Premium)* di System Settings → Accessibility → Spoken Content → Manage Voices, lalu `npm run voice` dan `npm run render` lagi. Kecepatan bisa diatur dengan `VOICE_RATE=170 npm run voice`.
- **Ejaan.** Istilah Inggris dan singkatan (SOP, BPMN, FlowForge, gateway, …) diberi ejaan khusus untuk suara Indonesia di `toSpeech()` pada `src/narration.ts`; subtitle tetap menampilkan teks aslinya.
- **macOS < 15.** Chrome headless dan FFmpeg/ffprobe bawaan Remotion dibangun untuk macOS 15, jadi gagal di versi lama. `remotion.config.ts` otomatis memakai Google Chrome yang terpasang; `npm run render:mac` merender frame tanpa audio (`--props={"silent":true}`), menggabungkan narasi sesuai timeline (`scripts/mix-audio.mts`), lalu meng-encode H.264 + AAC dengan AVFoundation bawaan macOS (`scripts/encode.swift`), tanpa binary pihak ketiga.

// Menggabungkan narasi per adegan menjadi satu track WAV sesuai timeline video (dipakai saat encoding tanpa FFmpeg Remotion).
// Offset tiap adegan sama dengan TIMELINE di src/Demo.tsx: LEAD 0,5 s sebelum suara, TAIL 0,9 s sesudahnya.
// Pakai (dari folder video/): npx tsx scripts/mix-audio.mts
import { readFileSync, writeFileSync } from 'node:fs'
import { NARRATION } from '../src/narration.ts'

const FPS = 30
const LEAD = Math.round(0.5 * FPS)
const TAIL = Math.round(0.9 * FPS)
const voice = JSON.parse(readFileSync('src/data/voice.json', 'utf8')) as { durations: Record<string, number> }

/** Ambil sampel PCM 16-bit mono dari WAV (chunk "data"). */
function readPcm(path: string) {
  const buf = readFileSync(path)
  let off = 12
  let rate = 44100
  while (off < buf.length) {
    const id = buf.toString('ascii', off, off + 4)
    const size = buf.readUInt32LE(off + 4)
    if (id === 'fmt ') {
      const channels = buf.readUInt16LE(off + 10)
      rate = buf.readUInt32LE(off + 12)
      const bits = buf.readUInt16LE(off + 22)
      if (channels !== 1 || bits !== 16) throw new Error(`${path}: harus mono 16-bit (dapat ${channels} kanal, ${bits}-bit)`)
    }
    if (id === 'data') return { rate, pcm: new Int16Array(buf.buffer.slice(buf.byteOffset + off + 8, buf.byteOffset + off + 8 + size)) }
    off += 8 + size + (size % 2)
  }
  throw new Error(`${path}: chunk data tidak ditemukan`)
}

let frames = 0
const parts: { at: number; pcm: Int16Array }[] = []
let rate = 44100
for (const n of NARRATION) {
  const sec = voice.durations[n.id]
  if (sec === undefined) throw new Error(`Durasi narasi "${n.id}" belum ada; jalankan npm run voice`)
  const { rate: r, pcm } = readPcm(`public/audio/${n.id}.wav`)
  rate = r
  parts.push({ at: Math.round(((frames + LEAD) / FPS) * r), pcm })
  frames += LEAD + Math.ceil(sec * FPS) + TAIL
}
const total = Math.ceil((frames / FPS) * rate)
const out = new Int16Array(total)
for (const p of parts) out.set(p.pcm.subarray(0, Math.max(0, total - p.at)), p.at)

const header = Buffer.alloc(44)
header.write('RIFF', 0)
header.writeUInt32LE(36 + out.byteLength, 4)
header.write('WAVE', 8)
header.write('fmt ', 12)
header.writeUInt32LE(16, 16)
header.writeUInt16LE(1, 20)
header.writeUInt16LE(1, 22)
header.writeUInt32LE(rate, 24)
header.writeUInt32LE(rate * 2, 28)
header.writeUInt16LE(2, 32)
header.writeUInt16LE(16, 34)
header.write('data', 36)
header.writeUInt32LE(out.byteLength, 40)
writeFileSync('out/narration.wav', Buffer.concat([header, Buffer.from(out.buffer)]))
writeFileSync('out/total-frames.txt', String(frames))
console.log(`out/narration.wav · ${(frames / FPS).toFixed(1)} s · ${frames} frame`)

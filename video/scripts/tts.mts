// Membuat narasi suara per adegan dengan TTS bawaan macOS (`say`), lalu mencatat durasinya untuk timing video.
// Suara Indonesia terbaik yang terpasang dipilih otomatis (Premium > Enhanced > Damayanti biasa).
// Untuk suara yang lebih natural: System Settings → Accessibility → Spoken Content → System voice → Manage Voices →
// Indonesian → unduh "Damayanti (Enhanced)" atau "(Premium)", lalu jalankan ulang `npm run voice`.
// Pakai (dari folder video/): npm run voice
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { NARRATION, toSpeech } from '../src/narration.ts'

const RATE = Number(process.env.VOICE_RATE ?? 182) // kata per menit
const voices = execFileSync('say', ['-v', '?'], { encoding: 'utf8' })
  .split('\n')
  .map((l) => /^(.+?)\s{2,}(\w\w_\w\w)\s/.exec(l))
  .filter((m): m is RegExpExecArray => !!m && m[2] === 'id_ID')
  .map((m) => m[1].trim())
const rank = (v: string) => (/premium/i.test(v) ? 0 : /enhanced/i.test(v) ? 1 : 2)
const voice = process.env.VOICE ?? voices.sort((a, b) => rank(a) - rank(b))[0]
if (!voice) throw new Error('Tidak ada suara Bahasa Indonesia (id_ID) yang terpasang di macOS.')
console.log(`Suara: ${voice} · ${RATE} kata/menit`)

mkdirSync('public/audio', { recursive: true })
const durations: Record<string, number> = {}
for (const scene of NARRATION) {
  const aiff = `public/audio/${scene.id}.aiff`
  const wav = `public/audio/${scene.id}.wav`
  execFileSync('say', ['-v', voice, '-r', String(RATE), '-o', aiff, toSpeech(scene.text)])
  execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@44100', '-c', '1', aiff, wav])
  execFileSync('rm', [aiff])
  const info = execFileSync('afinfo', [wav], { encoding: 'utf8' })
  const sec = Number(/estimated duration: ([\d.]+)/.exec(info)?.[1] ?? 0)
  durations[scene.id] = Math.round(sec * 100) / 100
  console.log(`  ${scene.id.padEnd(10)} ${sec.toFixed(1)} s`)
}
writeFileSync('src/data/voice.json', JSON.stringify({ voice, rate: RATE, durations }, null, 1))
console.log(`Total narasi ${Object.values(durations).reduce((a, b) => a + b, 0).toFixed(1)} s → src/data/voice.json`)

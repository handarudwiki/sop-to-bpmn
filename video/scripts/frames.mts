// Mencetak frame tengah tiap adegan (untuk render still saat memeriksa visual).
import { readFileSync } from 'node:fs'
import { NARRATION } from '../src/narration.ts'
const voice = JSON.parse(readFileSync('src/data/voice.json', 'utf8'))
let from = 0
for (const n of NARRATION) {
  const sec = voice.durations[n.id] ?? Math.max(6, n.text.split(/\s+/).length / 2.4)
  const dur = 15 + Math.ceil(sec * 30) + 27
  console.log(n.id, from, dur, 'tengah', from + Math.round(dur * 0.75))
  from += dur
}
console.log('total', from, 'frame =', (from / 30).toFixed(1), 's')

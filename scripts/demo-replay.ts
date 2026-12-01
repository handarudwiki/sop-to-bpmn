// Ekspor hasil ekstraksi asli dari pustaka SOP ke demo/replay/ (dipakai bila DEMO_REPLAY=1).
// Pakai: npx tsx scripts/demo-replay.ts <nama>=<idSopPrefix>:<berkas asli> ...
import '../server/env'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { prisma } from '../server/db'
import { humanTitle } from '../src/lib/sops'
import type { Extraction } from '../shared/api'

const docs = await prisma().sopDocument.findMany({ select: { id: true, extraction: true } })
for (const arg of process.argv.slice(2)) {
  const [name, rest] = arg.split('=')
  const [prefix, file] = rest.split(':')
  const doc = docs.find((d) => d.id.startsWith(prefix))
  if (!doc) throw new Error(`SOP ${prefix} tidak ada di pustaka`)
  const x = doc.extraction as unknown as Extraction
  const fileName = basename(file)
  const extraction = { ...x, fileName, processName: humanTitle(x.processName) }
  const ingest = { fileName, kind: x.kind, kindLabel: x.kindLabel, title: x.title, identity: x.identity, context: x.context ?? '', segments: x.segments, log: x.log.filter((l) => l.stage === 'Membaca dokumen') }
  const sha256 = [createHash('sha256').update(readFileSync(file)).digest('hex')]
  writeFileSync(`demo/replay/${name}.json`, JSON.stringify({ name, sha256, ingest, extraction }, null, 1))
  console.log(`${name}: ${extraction.processName} · ${x.segments.length} segmen · ${x.fileName}`)
}
await prisma().$disconnect()

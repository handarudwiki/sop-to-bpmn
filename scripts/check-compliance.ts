// Uji tanpa LLM untuk Compliance Guardrail: integritas katalog regulasi eksternal + Graph RAG (knowledge graph,
// fakta struktural, retrieval) pada skenario contoh, termasuk regulasi internal fiktif.
// Pakai: npx tsx scripts/check-compliance.ts
import { CONCEPTS, type Regulation } from '../shared/compliance'
import { EXTERNAL_REGULATIONS } from '../server/catalog'
import { buildProcessKg, retrieve, structuralHints } from '../server/compliance'
import { scenarios } from '../src/data/scenarios'

let failed = 0
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? '  ok ' : '  GAGAL'} ${msg}`)
  if (!ok) failed++
}

console.log('Katalog regulasi eksternal')
const regIds = EXTERNAL_REGULATIONS.map((r) => r.id)
check(new Set(regIds).size === regIds.length, `${regIds.length} regulasi, ID unik`)
for (const r of EXTERNAL_REGULATIONS) {
  const ids = r.clauses.map((c) => c.id)
  const badTags = r.clauses.flatMap((c) => c.tags.filter((t) => !(CONCEPTS as readonly string[]).includes(t)))
  check(r.clauses.length > 0 && new Set(ids).size === ids.length && !badTags.length && r.clauses.every((c) => c.tags.length && c.text && c.ref), `${r.code}: ${r.clauses.length} pasal valid`)
}

// Regulasi internal fiktif, bentuknya sama dengan hasil ingest dokumen unggahan.
const internal: Regulation = {
  id: 'int-uji',
  source: 'internal',
  code: 'PD-KRD-01',
  title: 'Pedoman Perkreditan Internal (uji)',
  issuer: 'Direksi',
  sectors: ['perbankan'],
  clauses: [
    { id: 'p5', ref: 'Pasal 5', title: 'Larangan analis memutus', text: 'Analis kredit dilarang memberikan persetujuan atas pengajuan kredit yang dianalisisnya sendiri.', kind: 'larangan', tags: ['pemisahan_tugas', 'persetujuan', 'kredit'] },
    { id: 'p9', ref: 'Pasal 9', title: 'Pemberitahuan penolakan', text: 'Pengajuan kredit yang ditolak wajib diberitahukan secara tertulis kepada nasabah paling lambat 3 hari kerja.', kind: 'batas', tags: ['penolakan', 'komunikasi_eksternal', 'waktu_layanan'] },
    { id: 'p12', ref: 'Pasal 12', title: 'Cuti tahunan', text: 'Pegawai berhak atas cuti tahunan 12 hari kerja.', kind: 'kewajiban', tags: ['waktu_layanan'] },
  ],
}

const expect: Record<string, string[]> = {
  kredit: ['int-uji:p5', 'pojk-18-2016:spi', 'pojk-8-2023:cdd'],
  'sop-ap': ['uu-25-2009:p21', 'permenpan-35-2012:mutu'],
}

for (const sc of scenarios) {
  console.log(`\nSkenario ${sc.id}: ${sc.processName}`)
  const kg = buildProcessKg(sc.graph, sc.segments)
  const hints = structuralHints(kg)
  const { candidates, nodeLinks } = retrieve(kg, [...EXTERNAL_REGULATIONS, internal])
  check(kg.nodes.length > 0, `knowledge graph: ${kg.nodes.length} elemen, ${kg.edges.length} flow`)
  check(candidates.length > 0 && candidates.length <= 48, `${candidates.length} pasal kandidat`)
  const got = new Set(candidates.map((c) => `${c.reg.id}:${c.clause.id}`))
  for (const e of expect[sc.id] ?? []) check(got.has(e), `kandidat memuat ${e}`)
  check(candidates.some((c) => c.reg.source === 'internal'), 'regulasi internal ikut terambil')
  const keys = new Set(candidates.map((c) => c.key))
  check([...nodeLinks.values()].every((l) => l.every((k) => keys.has(k))), 'tautan elemen → pasal hanya ke kandidat')
  for (const h of hints) console.log(`    fakta: ${h}`)
  for (const c of candidates.slice(0, 8)) console.log(`    ${c.key} ${c.score.toFixed(2)} ${c.reg.code} ${c.clause.ref} — ${c.clause.title}`)
}

console.log(failed ? `\n${failed} pengecekan gagal` : '\nSemua pengecekan lolos')
process.exit(failed ? 1 : 0)

// Governance & Compliance Guardrail.
// 1. Knowledge graph: elemen BPMN (node + sequence/data/message flow) dan pasal regulasi dihubungkan lewat konsep (shared/compliance CONCEPTS).
// 2. Graph RAG: untuk setiap elemen, pasal dinilai dari konsep elemen itu + konsep tetangganya (1 hop) + kemiripan leksikal (BM25).
// 3. Compliance Agent memetakan elemen → pasal kandidat dan menandai risiko; Audit Agent (konteks terpisah) memeriksa ulang setiap temuan.
// 4. Rekonsiliasi deterministik: buang rujukan ke elemen/pasal yang tidak ada, terapkan putusan Audit Agent.
import type { Content } from '@google/genai'
import { z } from 'zod'
import {
  answersKey,
  CONCEPTS,
  FINDING_CATEGORIES,
  type Clause,
  type ClauseHit,
  type ComplianceFinding,
  type ComplianceReport,
  type Concept,
  type MappingStatus,
  type NodeMapping,
  type Regulation,
  type Severity,
} from '../shared/compliance'
import type { Answers } from '../shared/api'
import { isActivity, isGateway, type Graph, type PNode, type Segment } from '../shared/types'
import { currentModel, generateJson, type Progress } from './gemini'
import { summarize } from './regulations'

// ── Leksikon konsep ──

const CONCEPT_RE: Record<Concept, RegExp> = {
  identifikasi_nasabah: /\bktp\b|\bnik\b|identitas|\bkyc\b|\bcdd\b|kenal\w* nasabah|\bnpwp\b|data (calon )?nasabah|calon nasabah|pemohon baru|rekening baru|buka rekening|pembukaan rekening/,
  data_pribadi: /\bktp\b|\bnik\b|data pribadi|alamat|nomor (telepon|hp|ponsel)|rekening|tanggal lahir|medis|biometri|foto|kartu keluarga|\bkk\b|slip gaji|penghasilan/,
  transaksi_keuangan: /transaksi|transfer|pembayaran|\bbayar|setor|tarik tunai|\btunai|pencairan|mencairkan|\bdana\b|remitansi|nominal|rp ?\d/,
  kredit: /kredit|pinjaman|pembiayaan|agunan|jaminan|plafon|angsuran|debitur/,
  persetujuan: /setuj|approv|otorisasi|mengesahkan|pengesahan|tanda ?tangan|menandatangan|paraf|memutus|keputusan|wewenang|kewenangan/,
  verifikasi: /verifikasi|memeriksa|\bperiksa|pemeriksaan|validasi|\bcek\b|mencocokkan|pencocokan|analisis|menganalisis|penilaian|menilai|survei|screening|penyaringan/,
  pemisahan_tugas: /pemisahan (fungsi|tugas)|segregation|dual control|four.eyes|maker.checker/,
  pelaporan: /\blapor|laporan|ppatk|pelaporan|\bojk\b/,
  pencatatan_arsip: /arsip|menyimpan|penyimpanan|database|basis data|dokumentasi|\bcatat|pencatatan|register|\blog\b|rekam/,
  akses_sistem: /sistem|aplikasi|login|akses|password|kata sandi|user ?id|core banking|portal/,
  pengaduan: /keluhan|pengaduan|komplain|aduan/,
  layanan_publik: /pemohon|masyarakat|loket|pelayanan|layanan publik|surat keterangan|perizinan|warga|penduduk/,
  waktu_layanan: /\b\d+\s*(menit|jam|hari)|hari kerja|batas waktu|\bsla\b|tenggat|paling lambat/,
  penolakan: /tolak|penolakan|dikembalikan|pengembalian|tidak memenuhi|tidak lengkap|tidak sesuai/,
  pihak_ketiga: /vendor|rekanan|pihak ketiga|penyedia|mitra|outsourc|bank lain/,
  komunikasi_eksternal: /\bkirim|mengirim|email|pemberitahuan|notifikasi|menyampaikan|informasikan|memberitahu|menyerahkan/,
}

const APPROVE_RE = /setuj|otorisasi|mengesahkan|sahkan|menandatangan|tanda ?tangan|paraf|memutus|putusan|approv/
const EXECUTE_RE = /\binput|entri|membuat|\bbuat|menyusun|\bsusun|mengajukan|\bajukan|mencatat|memproses|\bproses|membayar|\bbayar|transfer|mencairkan|\bcair|menerbitkan|registrasi|mendaftar/
const PII_RE = /\bktp\b|\bnik\b|data pribadi|rekening|tanggal lahir|kartu keluarga|slip gaji|nomor (telepon|hp)|npwp/

// ── Tokenisasi & BM25 ──

const STOP = new Set(
  'yang dan di ke dari untuk dengan atau pada dalam oleh ini itu akan telah sudah bila jika apabila sebagai serta tidak ada setiap para wajib dapat harus paling sesuai atas bagi kepada terhadap secara antara lain tersebut adalah merupakan maka agar saat sebelum sesudah setelah juga hanya masing'.split(
    ' ',
  ),
)

function stem(w: string): string {
  let s = w.replace(/(lah|kah|nya|pun)$/, '')
  if (s.length > 6) s = s.replace(/(kan|an)$/, '')
  else if (s.length > 5) s = s.replace(/i$/, '')
  if (s.length < 6) return s
  if (/^meny[aiueo]/.test(s) || /^peny[aiueo]/.test(s)) return `s${s.slice(4)}`
  if (/^mem[aiueo]/.test(s) || /^pem[aiueo]/.test(s)) return `p${s.slice(3)}`
  if (/^men[aiueo]/.test(s) || /^pen[aiueo]/.test(s)) return `t${s.slice(3)}`
  return s.replace(/^(meng|peng|mem|men|pem|pen|me|di|ter|ber|per)/, '')
}

export const tokens = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map(stem)

class Bm25 {
  private df = new Map<string, number>()
  private docs: Map<string, number>[] = []
  private avg = 1
  constructor(texts: string[]) {
    let total = 0
    for (const t of texts) {
      const tf = new Map<string, number>()
      const tk = tokens(t)
      total += tk.length
      for (const w of tk) tf.set(w, (tf.get(w) ?? 0) + 1)
      for (const w of tf.keys()) this.df.set(w, (this.df.get(w) ?? 0) + 1)
      this.docs.push(tf)
    }
    this.avg = Math.max(1, total / Math.max(1, texts.length))
  }
  score(query: string[], i: number) {
    const tf = this.docs[i]
    const len = [...tf.values()].reduce((a, b) => a + b, 0)
    const N = this.docs.length
    let s = 0
    for (const q of new Set(query)) {
      const f = tf.get(q)
      if (!f) continue
      const idf = Math.log(1 + (N - (this.df.get(q) ?? 0) + 0.5) / ((this.df.get(q) ?? 0) + 0.5))
      s += (idf * f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (len / this.avg)))
    }
    return s
  }
}

// ── Knowledge graph proses ──

interface PNodeCtx {
  key: string // N1, N2, … (dipakai di prompt)
  node: PNode
  lane: string // id lane efektif
  text: string // konteks teks untuk retrieval
  concepts: Map<Concept, number>
}

interface ProcessKg {
  nodes: PNodeCtx[]
  byId: Map<string, PNodeCtx>
  edges: { from: string; to: string; label?: string }[]
  graph: Graph
}

function flatten(g: Graph, lane?: string, out: { node: PNode; lane: string }[] = [], edges: Graph['edges'] = [], assocs: NonNullable<Graph['assocs']> = []) {
  const laneOf = new Map(g.nodes.map((n) => [n.id, n.lane]))
  for (const n of g.nodes) {
    const l = lane ?? (n.attachedTo ? (laneOf.get(n.attachedTo) ?? n.lane) : n.lane)
    out.push({ node: n, lane: l })
    if (n.children) flatten(n.children, l, out, edges, assocs)
  }
  edges.push(...g.edges)
  assocs.push(...(g.assocs ?? []))
  return { out, edges, assocs }
}

const KIND_TEXT = (n: PNode): string => {
  if (n.kind === 'task') return `${n.taskType ?? 'user'} task`
  if (isGateway(n.kind)) return `gateway ${n.kind}${n.label ? '' : ' (gabungan)'}`
  if (n.kind === 'placeholder') return 'GAP (belum dijawab analis)'
  if (n.kind === 'boundary') return `boundary ${n.trigger ?? ''} event`
  if (n.kind === 'start' || n.kind === 'end' || n.kind === 'catch' || n.kind === 'throw') return `${n.kind} event${n.trigger && n.trigger !== 'none' ? ` ${n.trigger}` : ''}`
  return n.kind
}

export function buildProcessKg(graph: Graph, segments: Segment[]): ProcessKg {
  const { out, edges, assocs } = flatten(graph)
  const seg = new Map(segments.map((s) => [s.id, s]))
  const label = new Map(out.map((x) => [x.node.id, x.node.label]))
  const laneName = new Map(graph.lanes.map((l) => [l.id, l.role || l.name]))
  const kept = out.filter((x) => x.node.kind !== 'annotation')
  const nodes: PNodeCtx[] = kept.map((x, i) => {
    const n = x.node
    const data = assocs.filter((a) => a.from === n.id || a.to === n.id).map((a) => label.get(a.from === n.id ? a.to : a.from) ?? '')
    const msgs = graph.msgs.filter((m) => m.from === n.id || m.to === n.id).map((m) => m.label)
    const src = n.refs.map((r) => {
      const s = seg.get(r)
      return s ? [s.text, s.actor, s.kelengkapan, s.output].filter(Boolean).join(' ') : ''
    })
    const text = [n.label, laneName.get(x.lane), ...(n.form ?? []).map((f) => f.label), ...data, ...msgs, ...src, n.sla].filter(Boolean).join(' · ')
    const low = text.toLowerCase()
    const concepts = new Map<Concept, number>()
    for (const c of CONCEPTS) if (CONCEPT_RE[c].test(low)) concepts.set(c, 1)
    if (n.sla || n.timer) concepts.set('waktu_layanan', 1)
    if (msgs.length) concepts.set('komunikasi_eksternal', 1)
    return { key: `N${i + 1}`, node: n, lane: x.lane, text, concepts }
  })
  const byId = new Map(nodes.map((n) => [n.node.id, n]))
  // Propagasi 1 hop lewat sequence flow: gateway "Disetujui?" mewarisi konsep task sebelum/sesudahnya.
  const inherited = new Map<string, Map<Concept, number>>()
  for (const e of edges) {
    for (const [a, b] of [
      [e.from, e.to],
      [e.to, e.from],
    ]) {
      const src = byId.get(a)
      if (!src || !byId.has(b)) continue
      const m = inherited.get(b) ?? new Map<Concept, number>()
      for (const c of src.concepts.keys()) m.set(c, Math.max(m.get(c) ?? 0, 0.5))
      inherited.set(b, m)
    }
  }
  for (const [id, m] of inherited) {
    const n = byId.get(id)!
    for (const [c, w] of m) if (!n.concepts.has(c)) n.concepts.set(c, w)
  }
  return { nodes, byId, edges: edges.map((e) => ({ from: e.from, to: e.to, label: e.label })), graph }
}

// ── Fakta struktural (dihitung, bukan ditebak LLM) ──

export function structuralHints(kg: ProcessKg): string[] {
  const hints: string[] = []
  const laneName = new Map(kg.graph.lanes.map((l) => [l.id, l.role || l.name]))
  const acts = kg.nodes.filter((n) => isActivity(n.node.kind))
  const byLane = new Map<string, PNodeCtx[]>()
  for (const a of acts) byLane.set(a.lane, [...(byLane.get(a.lane) ?? []), a])
  for (const [lane, list] of byLane) {
    const approve = list.filter((a) => APPROVE_RE.test(a.node.label.toLowerCase()))
    const exec = list.filter((a) => !approve.includes(a) && EXECUTE_RE.test(a.node.label.toLowerCase()))
    if (approve.length && exec.length) {
      hints.push(
        `Kandidat konflik pemisahan tugas: lane "${laneName.get(lane) ?? lane}" mengerjakan ${exec.map((a) => `${a.key} "${a.node.label}"`).join(', ')} dan juga ${approve.map((a) => `${a.key} "${a.node.label}"`).join(', ')}.`,
      )
      for (const a of [...approve, ...exec]) a.concepts.set('pemisahan_tugas', 1)
    }
  }
  const decisions = kg.nodes.filter((n) => isGateway(n.node.kind) && n.node.label)
  if (decisions.length && !acts.some((a) => APPROVE_RE.test(a.node.label.toLowerCase())))
    hints.push(`Ada ${decisions.length} gateway keputusan, tetapi tidak ada aktivitas persetujuan/otorisasi eksplisit di alur.`)
  const pii = kg.nodes.filter((n) => PII_RE.test(n.text.toLowerCase()))
  if (pii.length) hints.push(`Elemen yang memproses data pribadi: ${pii.map((n) => `${n.key} "${n.node.label}"`).join(', ')}.`)
  const rejects = kg.nodes.filter((n) => n.node.kind === 'end' && /tolak|kembali|batal/i.test(n.node.label))
  const notified = new Set(kg.graph.msgs.flatMap((m) => [m.from, m.to]))
  const silent = rejects.filter((n) => !notified.has(n.node.id))
  if (silent.length) hints.push(`Jalur penolakan tanpa message flow ke pihak eksternal: ${silent.map((n) => `${n.key} "${n.node.label}"`).join(', ')}.`)
  const gaps = kg.nodes.filter((n) => n.node.kind === 'placeholder')
  if (gaps.length) hints.push(`${gaps.length} titik GAP belum dijawab analis (${gaps.map((n) => n.key).join(', ')}); temuan di sekitarnya bersifat sementara.`)
  return hints
}

// ── Retrieval (Graph RAG) ──

interface Candidate {
  key: string // K1, K2, …
  reg: Regulation
  clause: Clause
  score: number
}

const PER_NODE = 4
const PER_REG = 3
const MAX_CANDIDATES = 48

export function retrieve(kg: ProcessKg, regs: Regulation[]) {
  const all = regs.flatMap((reg) => reg.clauses.map((clause) => ({ reg, clause })))
  const bm = new Bm25(all.map(({ reg, clause }) => `${clause.title} ${clause.text} ${clause.tags.join(' ').replace(/_/g, ' ')} ${reg.title}`))
  const best = new Map<number, number>() // index pasal → skor tertinggi
  const perNode = new Map<string, number[]>()
  for (const n of kg.nodes) {
    if (n.node.kind === 'placeholder' || (isGateway(n.node.kind) && !n.node.label)) continue
    const q = tokens(n.text)
    const scored = all
      .map(({ clause }, i) => {
        const concept = clause.tags.reduce((s, t) => s + (n.concepts.get(t) ?? 0), 0)
        return { i, s: 2 * concept + Math.min(3, bm.score(q, i)) }
      })
      .filter((x) => x.s >= 1.5)
      .sort((a, b) => b.s - a.s)
      .slice(0, PER_NODE)
    perNode.set(n.node.id, scored.map((x) => x.i))
    for (const x of scored) best.set(x.i, Math.max(best.get(x.i) ?? 0, x.s))
  }
  // Setiap regulasi yang dipilih pengguna mendapat jatah minimal supaya regulasi internal tidak tenggelam.
  const chosen = new Map<number, number>()
  for (const reg of regs) {
    const idx = all.map((x, i) => (x.reg === reg ? i : -1)).filter((i) => i >= 0 && best.has(i))
    idx
      .sort((a, b) => best.get(b)! - best.get(a)!)
      .slice(0, PER_REG)
      .forEach((i) => chosen.set(i, best.get(i)!))
  }
  for (const [i, s] of [...best].sort((a, b) => b[1] - a[1])) {
    if (chosen.size >= MAX_CANDIDATES) break
    chosen.set(i, s)
  }
  const candidates: Candidate[] = [...chosen]
    .sort((a, b) => b[1] - a[1])
    .map(([i, score], k) => ({ key: `K${k + 1}`, reg: all[i].reg, clause: all[i].clause, score }))
  const keyOf = new Map([...chosen.keys()].map((i) => [i, candidates.find((c) => c.clause === all[i].clause)!.key]))
  const nodeLinks = new Map<string, string[]>()
  for (const [id, idx] of perNode) nodeLinks.set(id, idx.map((i) => keyOf.get(i)).filter((k): k is string => !!k))
  return { candidates, nodeLinks }
}

// ── Prompt ──

function describeProcess(kg: ProcessKg, nodeLinks: Map<string, string[]>, processName: string) {
  const laneName = new Map(kg.graph.lanes.map((l) => [l.id, l.role || l.name]))
  const poolName = new Map(kg.graph.pools.map((p) => [p.id, p.name]))
  const key = (id: string) => kg.byId.get(id)?.key ?? poolName.get(id) ?? id
  const lines = kg.nodes.map((n) => {
    const x = n.node
    const parts = [`${n.key} | ${KIND_TEXT(x)} | "${x.label || '(tanpa nama)'}"`, `lane: ${laneName.get(n.lane) ?? n.lane}`]
    if (x.refs.length) parts.push(`sumber: ${x.refs.join(',')}`)
    if (x.by) parts.push('dari jawaban analis')
    if (x.form?.length) parts.push(`form: ${x.form.map((f) => `${f.label}${f.required ? '*' : ''}`).join(', ')}`)
    if (x.sla) parts.push(`SLA ${x.sla}`)
    if (x.timer) parts.push(`timer ${x.timer.type} ${x.timer.value}`)
    if (x.attachedTo) parts.push(`menempel pada ${key(x.attachedTo)}`)
    const links = nodeLinks.get(x.id)
    if (links?.length) parts.push(`pasal kandidat: ${links.join(',')}`)
    return parts.join(' | ')
  })
  const flows = kg.edges.filter((e) => kg.byId.has(e.from) && kg.byId.has(e.to)).map((e) => `${key(e.from)} →${e.label ? `[${e.label}]` : ''} ${key(e.to)}`)
  const assocs = (kg.graph.assocs ?? []).map((a) => `${key(a.from)} ··${a.kind}·· ${key(a.to)}`)
  const msgs = kg.graph.msgs.map((m) => `${key(m.from)} ⇢ ${key(m.to)}: "${m.label}"`)
  return [
    `Proses: ${processName}`,
    `Lane (jabatan): ${kg.graph.lanes.map((l) => `"${l.role || l.name}"${l.role && l.role !== l.name ? ` (aktor SOP: ${l.name})` : ''}`).join(', ') || '-'}`,
    `Pihak eksternal (pool): ${kg.graph.pools.map((p) => `"${p.name}"`).join(', ') || '-'}`,
    `Elemen:\n${lines.join('\n')}`,
    `Sequence flow:\n${flows.join('\n') || '-'}`,
    assocs.length ? `Asosiasi data:\n${assocs.join('\n')}` : '',
    msgs.length ? `Message flow:\n${msgs.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

const describeClauses = (cs: Candidate[]) =>
  cs.map((c) => `${c.key} | ${c.reg.source} · ${c.reg.code} ${c.clause.ref} — ${c.clause.title} [${c.clause.kind}]: ${c.clause.text}`).join('\n')

const describeSegments = (segs: Segment[]) => segs.map((s) => `${s.id}: ${s.text}${s.actor ? ` (pelaksana: ${s.actor})` : ''}`).join('\n')

const COMPLIANCE_PROMPT = `Anda Compliance Agent untuk bank, BUMN, dan instansi pemerintah Indonesia. Anda menerima alur BPMN hasil ekstraksi SOP (elemen berkode N1..), kalimat SOP sumber (S1../R1..), dan pasal kandidat (K1..) hasil retrieval dari regulasi EKSTERNAL (undang-undang, POJK, ISO, dll.) dan regulasi INTERNAL perusahaan.
Tugas:
1. mappings: untuk setiap elemen yang memang diatur pasal kandidat, tulis node (kode N), clauses, status, dan note singkat (apa yang diatur pasal itu pada elemen ini dan apakah sudah dipenuhi). clauses hanya berisi pasal yang LANGSUNG mengatur aktivitas elemen itu, biasanya 1–2. "pasal kandidat" di baris elemen hanyalah hasil pencarian, bukan jawaban: jangan disalin semua. Pasal umum (mis. komponen standar pelayanan) cukup dipetakan ke elemen yang paling terkait, bukan ke setiap elemen. status: "patuh" (alur sudah memenuhi), "perhatian" (belum jelas atau sebagian), "melanggar" (alur bertentangan dengan pasal). Elemen yang tidak diatur pasal mana pun tidak perlu ditulis.
2. findings: risiko kepatuhan yang konkret. Setiap temuan WAJIB merujuk minimal satu elemen (nodes) dan minimal satu pasal (clauses). Isi:
   - severity: "tinggi" = melanggar larangan atau kewajiban yang bersanksi (mis. pelaporan PPATK, CDD, pemisahan fungsi transaksi keuangan, kerahasiaan data pribadi); "sedang" = kontrol wajib tidak ada atau tidak jelas di alur; "rendah" = dokumentasi/mutu baku kurang lengkap.
   - category: otorisasi, pemisahan_tugas, kontrol_hilang, data_pribadi, pelaporan, batas_waktu, dokumentasi, lainnya.
   - title singkat; issue: apa yang salah di alur, sebut elemen dan pasalnya; suggestion: revisi alur yang konkret (langkah apa ditambah/diubah, di lane mana, sebelum/sesudah elemen apa, gateway apa).
   - sourceRefs: ID kalimat SOP yang menjadi dasar temuan (boleh kosong bila temuan berasal dari ketiadaan langkah).
Aturan:
- Hanya nilai terhadap pasal kandidat yang diberikan. Jangan mengutip pasal lain atau mengarang isi pasal.
- Ketiadaan langkah hanya menjadi temuan bila pasal mewajibkan langkah itu dalam lingkup proses ini (mis. proses pembukaan rekening wajib ada CDD; proses surat keterangan tidak perlu pelaporan PPATK).
- Bila regulasi internal lebih ketat dari eksternal, pakai yang lebih ketat dan sebut keduanya.
- "Fakta struktural" dihitung sistem dari diagram; verifikasi dulu sebelum dijadikan temuan.
- Elemen GAP belum dijawab analis: jangan menilai isinya, cukup catat bila jawabannya menentukan kepatuhan.
- Jangan mengulang temuan yang sama untuk banyak elemen; gabungkan dalam satu temuan dengan beberapa nodes.
- Kode N/K hanya untuk field nodes, clauses, dan node. Di teks (title, issue, suggestion, note) sebut nama elemen dan nomor pasal, bukan kodenya.`

const AUDIT_PROMPT = `Anda Audit Agent (auditor internal independen). Compliance Agent sudah menulis temuan kepatuhan (F1..) atas alur BPMN (elemen N1..) terhadap pasal regulasi (K1..). Periksa SETIAP temuan secara skeptis:
- "ditolak" bila pasal yang dirujuk sebenarnya tidak mewajibkan hal itu, elemen yang dirujuk tidak menunjukkan masalah tersebut, masalah itu sudah ditangani di bagian lain alur, atau temuan berada di luar lingkup proses.
- "diubah" bila temuan benar tetapi severity atau suggestion perlu dikoreksi (isi severity dan suggestion baru).
- "dikonfirmasi" bila temuan benar apa adanya (suggestion null).
note: alasan audit dalam 1–2 kalimat, sebut nama elemen dan nomor pasalnya (bukan kode N/K/F).
missed: maksimal 3 temuan penting yang terlewat Compliance Agent, hanya bila jelas didukung pasal kandidat. Kosongkan bila tidak ada.
Jangan mengutip pasal di luar daftar K.`

const obj = (o: Record<string, unknown>) => ({ type: 'object', properties: o, required: Object.keys(o) })
const strs = { type: 'array', items: { type: 'string' } }
const sev = { type: 'string', enum: ['tinggi', 'sedang', 'rendah'] }
const findingProps = {
  nodes: strs,
  clauses: strs,
  severity: sev,
  category: { type: 'string', enum: [...FINDING_CATEGORIES] },
  title: { type: 'string' },
  issue: { type: 'string' },
  suggestion: { type: 'string' },
  sourceRefs: strs,
}
const complianceJsonSchema = obj({
  mappings: { type: 'array', items: obj({ node: { type: 'string' }, clauses: strs, status: { type: 'string', enum: ['patuh', 'perhatian', 'melanggar'] }, note: { type: 'string' } }) },
  findings: { type: 'array', items: obj(findingProps) },
})
const auditJsonSchema = obj({
  reviews: {
    type: 'array',
    items: obj({ finding: { type: 'string' }, verdict: { type: 'string', enum: ['dikonfirmasi', 'diubah', 'ditolak'] }, severity: sev, suggestion: { type: ['string', 'null'] }, note: { type: 'string' } }),
  },
  missed: { type: 'array', items: obj({ ...findingProps, note: { type: 'string' } }) },
})

const SevZ = z.enum(['tinggi', 'sedang', 'rendah'])
const FindingZ = z.object({
  nodes: z.array(z.string()),
  clauses: z.array(z.string()),
  severity: SevZ,
  category: z.enum(FINDING_CATEGORIES),
  title: z.string(),
  issue: z.string(),
  suggestion: z.string(),
  sourceRefs: z.array(z.string()),
})
const ComplianceZ = z.object({
  mappings: z.array(z.object({ node: z.string(), clauses: z.array(z.string()), status: z.enum(['patuh', 'perhatian', 'melanggar']), note: z.string() })),
  findings: z.array(FindingZ),
})
const AuditZ = z.object({
  reviews: z.array(z.object({ finding: z.string(), verdict: z.enum(['dikonfirmasi', 'diubah', 'ditolak']), severity: SevZ, suggestion: z.string().nullable(), note: z.string() })),
  missed: z.array(FindingZ.extend({ note: z.string() })),
})

async function ask<T>(schema: z.ZodType<T>, contents: Content[], system: string, json: object, signal?: AbortSignal, who = 'Agent'): Promise<T> {
  const { json: out } = await generateJson(contents, system, json, signal)
  const parsed = schema.safeParse(out)
  if (!parsed.success) throw new Error(`${who} mengembalikan JSON yang tidak sesuai skema.`)
  return parsed.data
}

// ── Orkestrasi ──

const RANK: Record<Severity, number> = { tinggi: 0, sedang: 1, rendah: 2 }

export async function checkCompliance(
  input: { graph: Graph; processName: string; segments: Segment[]; answers: Answers; regulations: Regulation[] },
  progress: Progress,
  signal?: AbortSignal,
): Promise<ComplianceReport> {
  const { graph, processName, segments, regulations } = input
  const log: ComplianceReport['log'] = []
  const step = (stage: string, detail: string) => {
    log.push({ stage, detail })
    progress(stage, 'done', detail)
  }

  progress('Knowledge graph', 'running')
  const kg = buildProcessKg(graph, segments)
  const hints = structuralHints(kg)
  const ext = regulations.filter((r) => r.source === 'eksternal')
  const int = regulations.filter((r) => r.source === 'internal')
  step(
    'Knowledge graph',
    `${kg.nodes.length} elemen · ${kg.edges.length} sequence flow · ${ext.reduce((s, r) => s + r.clauses.length, 0)} pasal eksternal · ${int.reduce((s, r) => s + r.clauses.length, 0)} ketentuan internal`,
  )

  progress('Retrieval pasal', 'running')
  const { candidates, nodeLinks } = retrieve(kg, regulations)
  const linked = [...nodeLinks.values()].filter((l) => l.length).length
  step('Retrieval pasal', `${candidates.length} pasal kandidat untuk ${linked} elemen${hints.length ? ` · ${hints.length} fakta struktural` : ''}`)
  if (!candidates.length) {
    return {
      answersKey: answersKey(input.answers),
      checkedAt: new Date().toISOString(),
      regulations: regulations.map(summarize),
      candidates: 0,
      mappings: [],
      findings: [],
      rejected: [],
      model: currentModel(),
      log: [...log, { stage: 'Compliance Agent', detail: 'Dilewati: tidak ada pasal yang relevan dengan elemen proses ini' }],
    }
  }

  const context = [
    describeProcess(kg, nodeLinks, processName),
    `Kalimat SOP sumber:\n${describeSegments(segments)}`,
    `Pasal kandidat:\n${describeClauses(candidates)}`,
    hints.length ? `Fakta struktural (dihitung sistem):\n- ${hints.join('\n- ')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')

  progress('Compliance Agent', 'running', `Gemini (${currentModel()}) memetakan elemen ke ${candidates.length} pasal`)
  const comp = await ask(ComplianceZ, [{ role: 'user', parts: [{ text: `${context}\n\nTulis mappings dan findings.` }] }], COMPLIANCE_PROMPT, complianceJsonSchema, signal, 'Compliance Agent')
  step('Compliance Agent', `${comp.mappings.length} elemen dipetakan · ${comp.findings.length} temuan awal`)

  progress('Audit Agent', 'running', `Memeriksa ulang ${comp.findings.length} temuan`)
  const fKeys = comp.findings.map((f, i) => ({ key: `F${i + 1}`, ...f }))
  const audit = fKeys.length || hints.length
    ? await ask(
        AuditZ,
        [{ role: 'user', parts: [{ text: `${context}\n\nTemuan Compliance Agent:\n${JSON.stringify(fKeys, null, 1)}\n\nTulis reviews untuk setiap temuan dan missed.` }] }],
        AUDIT_PROMPT,
        auditJsonSchema,
        signal,
        'Audit Agent',
      )
    : { reviews: [], missed: [] }
  const verdict = new Map(audit.reviews.map((r) => [r.finding, r]))
  const rejectedByAudit = audit.reviews.filter((r) => r.verdict === 'ditolak').length
  step('Audit Agent', `${fKeys.length - rejectedByAudit} dikonfirmasi/dikoreksi · ${rejectedByAudit} ditolak · ${audit.missed.length} temuan tambahan`)

  // Rekonsiliasi: kode N/K → ID asli; temuan tanpa elemen atau pasal yang valid dibuang.
  const nodeByKey = new Map(kg.nodes.map((n) => [n.key, n]))
  const candByKey = new Map(candidates.map((c) => [c.key, c]))
  const segIds = new Set(segments.map((s) => s.id))
  const hit = (k: string): ClauseHit | undefined => {
    const c = candByKey.get(k.trim())
    return c && { regulationId: c.reg.id, clauseId: c.clause.id, source: c.reg.source, code: c.reg.code, ref: c.clause.ref, title: c.clause.title, text: c.clause.text }
  }
  // Agent kadang tetap menulis kode di teks: ganti dengan nama elemen / nomor pasal / ID temuan final.
  const finalId = new Map<string, string>()
  const human = (t: string) =>
    t.replace(/\b([NKF])(\d+)\b/g, (m, p: string) => {
      if (p === 'N') return nodeByKey.has(m) ? `"${nodeByKey.get(m)!.node.label || nodeByKey.get(m)!.node.id}"` : m
      if (p === 'K') return candByKey.has(m) ? `${candByKey.get(m)!.reg.code} ${candByKey.get(m)!.clause.ref}` : m
      return finalId.get(m) ?? 'temuan ini'
    })
  const rejected: ComplianceReport['rejected'] = []
  const findings: ComplianceFinding[] = []
  const add = (
    f: z.infer<typeof FindingZ>,
    origin: ComplianceFinding['origin'],
    auditInfo: ComplianceFinding['audit'],
    override?: { severity: Severity; suggestion: string | null },
    key?: string,
  ) => {
    const nodes = [...new Set(f.nodes.map((k) => nodeByKey.get(k.trim())).filter((n): n is PNodeCtx => !!n))]
    const clauses = [...new Map(f.clauses.map(hit).filter((h): h is ClauseHit => !!h).map((h) => [`${h.regulationId}:${h.clauseId}`, h])).values()]
    if (!nodes.length || !clauses.length) {
      rejected.push({ title: f.title, reason: 'Validator: merujuk elemen atau pasal yang tidak ada di daftar.' })
      return
    }
    const refs = f.sourceRefs.filter((r) => segIds.has(r))
    if (key) finalId.set(key, `@${findings.length}`)
    findings.push({
      id: `F${findings.length + 1}`,
      severity: override?.severity ?? f.severity,
      category: f.category,
      title: f.title,
      issue: f.issue,
      nodeIds: nodes.map((n) => n.node.id),
      clauses,
      suggestion: override?.suggestion || f.suggestion,
      refs: refs.length ? refs : [...new Set(nodes.flatMap((n) => n.node.refs))],
      origin,
      audit: auditInfo,
    })
  }
  for (const f of fKeys) {
    const r = verdict.get(f.key)
    if (r?.verdict === 'ditolak') {
      rejected.push({ title: f.title, reason: `Audit Agent: ${r.note}` })
      continue
    }
    add(
      f,
      'compliance',
      r ? { verdict: r.verdict === 'diubah' ? 'diubah' : 'dikonfirmasi', note: r.note } : { verdict: 'dikonfirmasi', note: 'Tidak ditinjau Audit Agent.' },
      r?.verdict === 'diubah' ? { severity: r.severity, suggestion: r.suggestion } : undefined,
      f.key,
    )
  }
  for (const m of audit.missed) add(m, 'audit', { verdict: 'dikonfirmasi', note: m.note })
  // Urutkan menurut severity, beri ID final, lalu rapikan teks (kode F lama → ID final).
  const tmp = new Map(findings.map((f, i) => [f, `@${i}`]))
  findings.sort((a, b) => RANK[a.severity] - RANK[b.severity])
  findings.forEach((f, i) => {
    const old = tmp.get(f)!
    for (const [k, v] of finalId) if (v === old) finalId.set(k, `F${i + 1}`)
    f.id = `F${i + 1}`
  })
  for (const f of findings) {
    f.title = human(f.title)
    f.issue = human(f.issue)
    f.suggestion = human(f.suggestion)
    f.audit.note = human(f.audit.note)
  }
  for (const r of rejected) r.reason = human(r.reason)

  // Status elemen: pemetaan agent, dinaikkan oleh temuan yang lolos audit.
  const worst = new Map<string, MappingStatus>()
  for (const f of findings) for (const id of f.nodeIds) worst.set(id, f.severity === 'tinggi' || worst.get(id) === 'melanggar' ? 'melanggar' : 'perhatian')
  const mappings: NodeMapping[] = []
  for (const m of comp.mappings) {
    const n = nodeByKey.get(m.node.trim())
    const clauses = m.clauses.map(hit).filter((h): h is ClauseHit => !!h)
    if (!n || !clauses.length || mappings.some((x) => x.nodeId === n.node.id)) continue
    const w = worst.get(n.node.id)
    // "Melanggar" hanya bila ada temuan tinggi yang lolos audit; penilaian agent tanpa temuan paling tinggi "perhatian".
    const status: MappingStatus = w ?? (m.status === 'patuh' ? 'patuh' : 'perhatian')
    mappings.push({ nodeId: n.node.id, status, clauses, note: human(m.note) })
  }
  for (const [id, status] of worst) {
    if (mappings.some((m) => m.nodeId === id)) continue
    const fs = findings.filter((f) => f.nodeIds.includes(id))
    mappings.push({ nodeId: id, status, clauses: [...new Map(fs.flatMap((f) => f.clauses).map((h) => [`${h.regulationId}:${h.clauseId}`, h])).values()], note: fs.map((f) => f.title).join('; ') })
  }
  const order = new Map(kg.nodes.map((n, i) => [n.node.id, i]))
  mappings.sort((a, b) => (order.get(a.nodeId) ?? 0) - (order.get(b.nodeId) ?? 0))
  const high = findings.filter((f) => f.severity === 'tinggi').length
  step('Rekonsiliasi', `${findings.length} temuan final${high ? ` (${high} tinggi)` : ''} · ${rejected.length} dibuang · ${mappings.length} elemen terpetakan`)

  return {
    answersKey: answersKey(input.answers),
    checkedAt: new Date().toISOString(),
    regulations: regulations.map(summarize),
    candidates: candidates.length,
    mappings,
    findings,
    rejected,
    model: currentModel(),
    log,
  }
}

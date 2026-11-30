// SOP Gap & Redundancy Inspector.
// 1. Metrik proses dan detektor pola dihitung kode dari diagram + kalimat SOP (deterministik, bisa diuji tanpa LLM).
// 2. Inspector Agent (Gemini) meninjau setiap kandidat: konfirmasi, koreksi, atau tolak; lalu menambah temuan yang terlewat.
// 3. Rekonsiliasi: rujukan ke elemen/kalimat yang tidak ada dibuang; potensi pemangkasan dihitung ulang oleh kode.
import type { Content } from '@google/genai'
import { z } from 'zod'
import type { Answers } from '../shared/api'
import {
  INSPECT_KINDS,
  INSPECT_PATTERNS,
  type Impact,
  type InspectFinding,
  type InspectKind,
  type InspectPattern,
  type InspectReport,
  type ProcessMetrics,
  type Saving,
} from '../shared/inspector'
import { answersKey } from '../shared/compliance'
import { isApproval } from '../shared/raci'
import { isActivity, isGateway, type Graph, type PNode, type Segment } from '../shared/types'
import { flatten, tokens } from './compliance'
import { currentModel, generateJson, type Progress } from './gemini'

// ── Leksikon ──

const VERIFY_RE = /verifikasi|\bperiksa|memeriksa|pemeriksaan|validasi|\bcek\b|mengecek|pengecekan|mencocokkan|pencocokan|meneliti|penelitian berkas|review|meninjau/
const MANUAL_RE = /\bcetak|mencetak|fotokopi|foto ?copy|menyalin|\bsalin|input ulang|ketik ulang|entri ulang|rekap manual|\bscan\b|memindai|\bpindai|mengantar|antar (berkas|dokumen|surat)|stempel|\bcap\b|tanda ?tangan basah|legalisir|arsip fisik|buku register|buku agenda/
const NOTIFY_RE = /kirim|mengirim|beritahu|memberitahu|pemberitahuan|informasi|menginformasikan|notifikasi|sampaikan|menyampaikan|hubungi|menghubungi/
const REJECT_RE = /tolak|ditolak|penolakan|batal|dibatalkan|dikembalikan|pengembalian|gagal|tidak (memenuhi|lolos|disetujui)/
const VERB_STEMS = new Set(
  tokens(
    'verifikasi periksa memeriksa pemeriksaan validasi cek mengecek pengecekan mencocokkan pencocokan meneliti review meninjau setujui menyetujui persetujuan input entri membuat buat proses memproses terima menerima kirim mengirim ulang kembali data berkas dokumen',
  ),
)

/** Frasa kabur di SOP: membuat langkah tidak bisa dieksekusi atau diukur. Dampak "sedang" untuk waktu & pelaksana. */
const VAGUE: { re: RegExp; impact: Impact; about: string }[] = [
  { re: /\b(segera|secepatnya|sesegera mungkin|secepat mungkin|dalam waktu singkat|tepat waktu|sesuai jadwal)\b/g, impact: 'sedang', about: 'batas waktu' },
  { re: /\b(pihak terkait|pihak yang berwenang|pejabat (yang )?berwenang|yang bersangkutan|unit terkait|bagian terkait|petugas terkait)\b/g, impact: 'sedang', about: 'pelaksana' },
  { re: /\b(jika perlu|bila perlu|apabila perlu|jika diperlukan|bila diperlukan|apabila diperlukan|bila dianggap perlu|jika dianggap perlu|sewaktu-waktu)\b/g, impact: 'sedang', about: 'kondisi' },
  { re: /\b(sesuai ketentuan( yang berlaku)?|sesuai prosedur( yang berlaku)?|sebagaimana mestinya|secukupnya|sewajarnya|seperlunya)\b/g, impact: 'rendah', about: 'kriteria' },
  { re: /\b(dan lain-lain|dan sebagainya|dll|dsb|dst)\b\.?/g, impact: 'rendah', about: 'kelengkapan' },
]

// ── SLA ──

const UNIT: Record<string, number> = { menit: 1, jam: 60, hari: 480, minggu: 2400, bulan: 9600 }
/** "15 menit" → 15; "1 hari kerja" → 480; "2 x 24 jam" → 2880. Hari dihitung sebagai hari kerja 8 jam. */
export function parseSla(s?: string): number | null {
  if (!s) return null
  const t = s.toLowerCase().replace(',', '.')
  const mult = /(\d+)\s*[x×]\s*24\s*jam/.exec(t)
  if (mult) return Number(mult[1]) * 24 * 60
  const m = /(\d+(?:\.\d+)?)\s*(menit|jam|hari|minggu|bulan)/.exec(t)
  return m ? Number(m[1]) * UNIT[m[2]] : null
}

// ── Model proses ──

interface NCtx {
  key: string // N1, N2, … (dipakai di prompt)
  node: PNode
  lane: string
}

export interface ProcessModel {
  graph: Graph
  nodes: NCtx[]
  byId: Map<string, NCtx>
  succ: Map<string, string[]>
  pred: Map<string, string[]>
  laneName: Map<string, string>
}

export function buildModel(graph: Graph): ProcessModel {
  const { out, edges } = flatten(graph)
  const kept = out.filter((x) => !['annotation', 'dataObject', 'dataStore'].includes(x.node.kind))
  const nodes = kept.map((x, i) => ({ key: `N${i + 1}`, node: x.node, lane: x.lane }))
  const byId = new Map(nodes.map((n) => [n.node.id, n]))
  const succ = new Map<string, string[]>()
  const pred = new Map<string, string[]>()
  const link = (a: string, b: string) => {
    if (!byId.has(a) || !byId.has(b)) return
    succ.set(a, [...(succ.get(a) ?? []), b])
    pred.set(b, [...(pred.get(b) ?? []), a])
  }
  for (const e of edges) link(e.from, e.to)
  for (const n of nodes) if (n.node.attachedTo) link(n.node.attachedTo, n.node.id)
  const laneName = new Map(graph.lanes.map((l) => [l.id, l.role || l.name]))
  return { graph, nodes, byId, succ, pred, laneName }
}

const reachCache = new WeakMap<ProcessModel, Map<string, Set<string>>>()
function reach(m: ProcessModel, from: string): Set<string> {
  let c = reachCache.get(m)
  if (!c) reachCache.set(m, (c = new Map()))
  const hit = c.get(from)
  if (hit) return hit
  const seen = new Set<string>()
  const q = [...(m.succ.get(from) ?? [])]
  while (q.length) {
    const x = q.shift()!
    if (seen.has(x)) continue
    seen.add(x)
    q.push(...(m.succ.get(x) ?? []))
  }
  c.set(from, seen)
  return seen
}
const sameLoop = (m: ProcessModel, a: string, b: string) => reach(m, a).has(b) && reach(m, b).has(a)

const isAct = (n: NCtx) => isActivity(n.node.kind)
const isHuman = (n: NCtx) => n.node.kind === 'task' && ['user', 'manual'].includes(n.node.taskType ?? 'user')

/** Aktivitas berikutnya, menembus gateway/event (bukan aktivitas). */
function nextActs(m: ProcessModel, id: string, dir: 'succ' | 'pred' = 'succ'): string[] {
  const map = dir === 'succ' ? m.succ : m.pred
  const out = new Set<string>()
  const seen = new Set<string>([id])
  const q = [...(map.get(id) ?? [])]
  while (q.length) {
    const x = q.shift()!
    if (seen.has(x)) continue
    seen.add(x)
    const n = m.byId.get(x)
    if (!n) continue
    if (isAct(n)) out.add(x)
    else q.push(...(map.get(x) ?? []))
  }
  return [...out]
}

const lbl = (m: ProcessModel, id: string) => `"${m.byId.get(id)?.node.label || id}"`
const laneOf = (m: ProcessModel, id: string) => m.laneName.get(m.byId.get(id)?.lane ?? '') ?? m.byId.get(id)?.lane ?? ''

export function computeMetrics(m: ProcessModel): ProcessMetrics {
  const acts = m.nodes.filter(isAct)
  const human = m.nodes.filter(isHuman)
  let handoffs = 0
  for (const a of acts) for (const b of nextActs(m, a.node.id)) if (m.byId.get(b)!.lane !== a.lane) handoffs++
  const reworkLoops = backEdges(m).length
  const sla = acts.map((a) => parseSla(a.node.sla)).filter((x): x is number => x !== null)
  return {
    activities: acts.length,
    userTasks: m.nodes.filter((n) => n.node.kind === 'task' && (n.node.taskType ?? 'user') === 'user').length,
    handoffs,
    approvals: acts.filter((a) => isApproval(a.node.label)).length,
    verifications: acts.filter((a) => VERIFY_RE.test(a.node.label.toLowerCase())).length,
    reworkLoops,
    slaMinutes: sla.reduce((s, x) => s + x, 0),
    slaCoverage: human.length ? Math.round((100 * human.filter((h) => parseSla(h.node.sla) !== null).length) / human.length) : 0,
    openQuestions: m.nodes.filter((n) => n.node.kind === 'placeholder').length,
  }
}

/**
 * Loop perbaikan: sequence flow yang kembali ke langkah sebelumnya (target menjangkau sumbernya lagi).
 * Compiler bisa menarik flow balik dari gateway langsung atau dari task terakhir di cabang, jadi semua node dicek.
 * Satu loop per target; `gateway` = keputusan di dalam siklus yang memicu pengulangan.
 */
function backEdges(m: ProcessModel) {
  const out = new Map<string, { gateway: string; target: string; nodes: string[] }>()
  for (const n of m.nodes)
    for (const t of m.succ.get(n.node.id) ?? []) {
      const tn = m.byId.get(t)!
      if (out.has(t) || !reach(m, t).has(n.node.id) || tn.node.col > n.node.col) continue
      const cycle = [t, ...[...reach(m, t)].filter((x) => x === n.node.id || reach(m, x).has(n.node.id))]
      const uniq = [...new Set(cycle)]
      const gateway = uniq.find((x) => isGateway(m.byId.get(x)!.node.kind) && m.byId.get(x)!.node.label) ?? n.node.id
      out.set(t, { gateway, target: t, nodes: uniq })
    }
  return [...out.values()]
}

/** Pemangkasan bila elemen `removable` dihapus/digabung: langkah, serah terima antar-lane, dan SLA-nya. */
export function computeSaving(m: ProcessModel, removable: string[]): Saving {
  let handoffs = 0
  let minutes = 0
  let anySla = false
  for (const r of removable) {
    const lane = m.byId.get(r)?.lane
    const p = nextActs(m, r, 'pred')[0]
    const s = nextActs(m, r)[0]
    const lp = p ? m.byId.get(p)!.lane : lane
    const ls = s ? m.byId.get(s)!.lane : lane
    const before = Number(lp !== lane) + Number(lane !== ls)
    const after = Number(lp !== ls)
    handoffs += Math.max(0, before - after)
    const sla = parseSla(m.byId.get(r)?.node.sla)
    if (sla !== null) {
      anySla = true
      minutes += sla
    }
  }
  return { steps: removable.length, handoffs, minutes: anySla ? minutes : null }
}

// ── Detektor ──

export interface Candidate {
  key: string // C1, C2, …
  kind: InspectKind
  pattern: InspectPattern
  impact: Impact
  title: string
  issue: string
  suggestion: string
  nodeIds: string[]
  removableIds: string[]
  refs: string[]
  quote?: string
  saving?: Saving
}

const objectTokens = (label: string) => new Set(tokens(label).filter((t) => !VERB_STEMS.has(t)))
const jaccard = (a: Set<string>, b: Set<string>) => {
  if (!a.size || !b.size) return 0
  let i = 0
  for (const x of a) if (b.has(x)) i++
  return i / (a.size + b.size - i)
}

export function detect(m: ProcessModel, segments: Segment[]): Candidate[] {
  const out: Omit<Candidate, 'key'>[] = []
  const acts = m.nodes.filter(isAct)
  const refsOf = (ids: string[]) => [...new Set(ids.flatMap((id) => m.byId.get(id)?.node.refs ?? []))]

  // 1. Verifikasi ganda: dua pemeriksaan atas objek yang sama di jalur yang sama (bukan pengulangan loop).
  const verifs = acts.filter((a) => VERIFY_RE.test(a.node.label.toLowerCase()))
  for (const a of verifs)
    for (const b of verifs) {
      if (a === b || !reach(m, a.node.id).has(b.node.id) || sameLoop(m, a.node.id, b.node.id)) continue
      if (jaccard(objectTokens(a.node.label), objectTokens(b.node.label)) < 0.5) continue
      const ids = [a.node.id, b.node.id]
      out.push({
        kind: 'redundan',
        pattern: 'verifikasi_ganda',
        impact: 'sedang',
        title: `${a.node.label} diperiksa ulang di ${b.node.label}`,
        issue: `${lbl(m, a.node.id)} (${laneOf(m, a.node.id)}) dan ${lbl(m, b.node.id)} (${laneOf(m, b.node.id)}) memeriksa objek yang sama di jalur yang sama.`,
        suggestion: `Satukan pemeriksaan di satu langkah dengan checklist yang sama, atau bagi cakupannya dengan jelas (mis. kelengkapan vs. kebenaran isi) bila keduanya memang diperlukan untuk pemisahan tugas.`,
        nodeIds: ids,
        removableIds: [b.node.id],
        refs: refsOf(ids),
      })
    }

  // 2. Data diinput ulang: field yang sama diisi (editable) di lebih dari satu langkah yang bukan pengulangan loop.
  const byField = new Map<string, { id: string; label: string }[]>()
  for (const n of m.nodes)
    for (const f of n.node.form ?? []) if (!f.readonly) byField.set(f.name, [...(byField.get(f.name) ?? []), { id: n.node.id, label: f.label }])
  for (const [name, list] of byField) {
    const ids = [...new Set(list.map((x) => x.id))]
    if (ids.length < 2) continue
    const independent = ids.filter((a, i) => ids.some((b, j) => i !== j && !sameLoop(m, a, b)))
    if (independent.length < 2) continue
    out.push({
      kind: 'redundan',
      pattern: 'input_ganda',
      impact: 'rendah',
      title: `Data "${list[0].label}" diisi lebih dari sekali`,
      issue: `Field ${name} diisi di ${independent.map((id) => lbl(m, id)).join(', ')}. Pengisian ulang menambah waktu dan risiko data tidak konsisten.`,
      suggestion: `Isi sekali di langkah pertama; langkah berikutnya cukup menampilkan nilainya (read-only) atau mengoreksi bila memang perlu.`,
      nodeIds: independent,
      removableIds: [],
      refs: refsOf(independent),
    })
  }

  // 3. Persetujuan berlapis: persetujuan langsung disusul persetujuan lain, atau ≥3 persetujuan dalam satu proses.
  const approvals = acts.filter((a) => isApproval(a.node.label))
  const paired = new Set<string>()
  for (const a of approvals)
    for (const b of nextActs(m, a.node.id)) {
      if (!approvals.some((x) => x.node.id === b) || sameLoop(m, a.node.id, b)) continue
      paired.add(a.node.id).add(b)
      out.push({
        kind: 'tidak_efisien',
        pattern: 'persetujuan_berlapis',
        impact: 'sedang',
        title: `Persetujuan berurutan: ${a.node.label} lalu ${m.byId.get(b)!.node.label}`,
        issue: `${lbl(m, a.node.id)} (${laneOf(m, a.node.id)}) langsung disusul ${lbl(m, b)} (${laneOf(m, b)}) tanpa pekerjaan di antaranya.`,
        suggestion: `Tetapkan batas kewenangan (mis. berdasarkan nominal) sehingga hanya satu pejabat yang menyetujui per kasus, atau jalankan keduanya paralel bila sama-sama wajib.`,
        nodeIds: [a.node.id, b],
        removableIds: [b],
        refs: refsOf([a.node.id, b]),
      })
    }
  if (approvals.length >= 3 && paired.size < approvals.length)
    out.push({
      kind: 'tidak_efisien',
      pattern: 'persetujuan_berlapis',
      impact: 'rendah',
      title: `${approvals.length} lapis persetujuan dalam satu proses`,
      issue: `Proses memuat ${approvals.length} langkah persetujuan: ${approvals.map((a) => lbl(m, a.node.id)).join(', ')}.`,
      suggestion: `Tinjau matriks kewenangan: persetujuan yang tidak mengubah keputusan bisa diganti pemberitahuan (Informed) atau didelegasikan.`,
      nodeIds: approvals.map((a) => a.node.id),
      removableIds: [],
      refs: refsOf(approvals.map((a) => a.node.id)),
    })

  // 4. Serah terima bolak-balik antar-manusia: A (lane X) → B (lane Y) → C (lane X). Satu temuan per pasangan lane.
  //    Perpindahan ke langkah otomatis (service/script/dll.) tidak dihitung karena tidak menimbulkan antrean.
  const pings = new Map<string, Set<string>>()
  const human = (id: string) => isHuman(m.byId.get(id)!)
  for (const a of acts.filter(isHuman))
    for (const b of nextActs(m, a.node.id).filter(human)) {
      const bn = m.byId.get(b)!
      if (bn.lane === a.lane) continue
      for (const c of nextActs(m, b).filter(human)) {
        const cn = m.byId.get(c)!
        if (cn.lane !== a.lane || c === a.node.id || sameLoop(m, a.node.id, c)) continue
        const pair = [a.lane, bn.lane].sort().join('|')
        const set = pings.get(pair) ?? new Set<string>()
        for (const x of [a.node.id, b, c]) set.add(x)
        pings.set(pair, set)
      }
    }
  for (const [pair, set] of pings) {
    const ids = m.nodes.map((n) => n.node.id).filter((x) => set.has(x))
    const [l1, l2] = pair.split('|').map((l) => m.laneName.get(l) ?? l)
    const returns = ids.length - 1
    out.push({
      kind: 'tidak_efisien',
      pattern: 'serah_terima_bolak_balik',
      impact: 'rendah',
      title: `Pekerjaan bolak-balik ${l1} ↔ ${l2}`,
      issue: `Alur berpindah ${l1} → ${l2} → kembali lagi melalui ${ids.map((x) => lbl(m, x)).join(' → ')}. Setiap serah terima menambah antrean.`,
      suggestion: `Kumpulkan pekerjaan ${l1} sebelum diserahkan ke ${l2} (atau sebaliknya), atau pindahkan langkah perantara ke lane yang sama bila kewenangannya memungkinkan.`,
      nodeIds: ids,
      removableIds: [],
      refs: refsOf(ids),
      saving: { steps: 0, handoffs: Math.min(2, returns), minutes: null },
    })
  }

  // 5. Rework: gateway mengembalikan alur ke langkah sebelumnya.
  for (const { gateway, target, nodes } of backEdges(m)) {
    const loopActs = nodes.filter((x) => isAct(m.byId.get(x)!))
    const per = loopActs.map((x) => parseSla(m.byId.get(x)?.node.sla)).filter((x): x is number => x !== null)
    out.push({
      kind: 'tidak_efisien',
      pattern: 'rework',
      impact: 'sedang',
      title: `Kerja ulang lewat ${m.byId.get(gateway)!.node.label || 'gateway'}`,
      issue: `Cabang ${lbl(m, gateway)} mengembalikan alur ke ${lbl(m, target)}; ${loopActs.length} aktivitas diulang setiap kali${per.length ? ` (±${per.reduce((s, x) => s + x, 0)} menit per pengulangan)` : ''}.`,
      suggestion: `Cegah penyebab pengembalian di awal: jadikan kelengkapan sebagai field wajib di form pengajuan, beri checklist yang sama ke pemohon, dan batasi jumlah pengulangan.`,
      nodeIds: [gateway, ...loopActs],
      removableIds: [],
      refs: refsOf([gateway]),
    })
  }

  // 6. Kerja manual/fisik yang bisa didigitalkan.
  const manual = acts.filter((a) => MANUAL_RE.test(a.node.label.toLowerCase()) || (a.node.taskType === 'manual' && MANUAL_RE.test(a.node.refs.map((r) => segments.find((s) => s.id === r)?.text ?? '').join(' ').toLowerCase())))
  if (manual.length)
    out.push({
      kind: 'tidak_efisien',
      pattern: 'kerja_manual',
      impact: 'rendah',
      title: `${manual.length} langkah manual/fisik bisa didigitalkan`,
      issue: `${manual.map((a) => lbl(m, a.node.id)).join(', ')} masih berupa kerja fisik (cetak, salin, stempel, antar berkas, atau tanda tangan basah).`,
      suggestion: `Ganti dengan unggah dokumen di form, tanda tangan elektronik, dan arsip otomatis; langkah salin data bisa menjadi service task.`,
      nodeIds: manual.map((a) => a.node.id),
      removableIds: [],
      refs: refsOf(manual.map((a) => a.node.id)),
    })

  // 7. Istilah kabur di kalimat SOP.
  for (const s of segments) {
    const text = [s.text, s.waktu, s.kelengkapan].filter(Boolean).join(' ').toLowerCase()
    const hits = VAGUE.flatMap((v) => [...text.matchAll(v.re)].map((x) => ({ phrase: x[0].replace(/\.$/, ''), ...v })))
    if (!hits.length) continue
    const phrases = [...new Set(hits.map((h) => h.phrase))]
    const abouts = [...new Set(hits.map((h) => h.about))]
    const ids = m.nodes.filter((n) => n.node.refs.includes(s.id)).map((n) => n.node.id)
    out.push({
      kind: 'ambigu',
      pattern: 'istilah_kabur',
      impact: hits.some((h) => h.impact === 'sedang') ? 'sedang' : 'rendah',
      title: `${s.id}: ${abouts.join(' & ')} tidak terukur`,
      issue: `Kalimat ${s.id} memakai ${phrases.map((p) => `"${p}"`).join(', ')}, sehingga ${abouts.join(' dan ')} tidak bisa dieksekusi atau diaudit secara konsisten.`,
      suggestion: `Ganti dengan ukuran yang pasti: ${abouts.map((a) => ({ 'batas waktu': 'angka batas waktu (mis. 1 hari kerja)', pelaksana: 'jabatan pelaksana yang spesifik', kondisi: 'kriteria kapan langkah dijalankan', kriteria: 'rujukan ketentuan atau kriteria yang spesifik', kelengkapan: 'daftar dokumen yang lengkap' })[a]).join('; ')}.`,
      nodeIds: ids,
      removableIds: [],
      refs: [s.id],
      quote: phrases.join(', '),
    })
  }

  // 8. Langkah manusia tanpa batas waktu.
  const humans = m.nodes.filter(isHuman)
  const noSla = humans.filter((h) => parseSla(h.node.sla) === null)
  if (humans.length && noSla.length) {
    const partial = noSla.length < humans.length
    out.push({
      kind: 'celah',
      pattern: 'tanpa_batas_waktu',
      impact: partial ? 'rendah' : 'sedang',
      title: partial ? `${noSla.length} dari ${humans.length} langkah tanpa batas waktu` : 'SOP tidak mencantumkan batas waktu',
      issue: partial
        ? `${noSla.slice(0, 6).map((h) => lbl(m, h.node.id)).join(', ')}${noSla.length > 6 ? ', …' : ''} tidak punya SLA, padahal langkah lain punya. Antrean di langkah ini tidak terpantau.`
        : `Tidak ada satu pun langkah yang punya batas waktu, sehingga lamanya proses dan bottleneck tidak bisa diukur.`,
      suggestion: `Tetapkan SLA per langkah (mis. "1 hari kerja") dan pasang timer boundary event untuk eskalasi bila terlewati.`,
      nodeIds: noSla.slice(0, 12).map((h) => h.node.id),
      removableIds: [],
      refs: refsOf(noSla.map((h) => h.node.id)).slice(0, 6),
    })
  }

  // 9. Jalur penolakan tanpa pemberitahuan ke pemohon/pihak luar.
  const msgEnds = new Set(m.graph.msgs.flatMap((x) => [x.from, x.to]))
  for (const n of m.nodes) {
    if (n.node.kind !== 'end' || !REJECT_RE.test(n.node.label.toLowerCase())) continue
    if (n.node.trigger === 'message' || msgEnds.has(n.node.id)) continue
    const before = new Set<string>()
    const q: [string, number][] = (m.pred.get(n.node.id) ?? []).map((x) => [x, 1])
    while (q.length) {
      const [x, d] = q.shift()!
      if (before.has(x) || d > 3) continue
      before.add(x)
      q.push(...(m.pred.get(x) ?? []).map((y): [string, number] => [y, d + 1]))
    }
    // Hanya hasil keputusan: jalan mundur pertama harus bertemu gateway pencabang XOR/OR, bukan boundary event
    // (jalur pengecualian teknis) atau start event sub-process (pembatalan oleh pemohon sendiri).
    if (!decidedByGateway(m, n.node.id)) continue
    const notified = [...before].some((x) => {
      const p = m.byId.get(x)!.node
      return msgEnds.has(x) || p.taskType === 'send' || (isActivity(p.kind) && NOTIFY_RE.test(p.label.toLowerCase()))
    })
    if (notified) continue
    out.push({
      kind: 'celah',
      pattern: 'penolakan_tanpa_pemberitahuan',
      impact: 'sedang',
      title: `Penolakan "${n.node.label}" tidak diberitahukan`,
      issue: `Alur berakhir di ${lbl(m, n.node.id)} tanpa langkah yang memberi tahu pemohon atau pihak terkait, sehingga mereka tidak tahu hasil dan alasannya.`,
      suggestion: `Tambahkan send task "Kirim Pemberitahuan Penolakan" berisi alasan penolakan sebelum end event, atau ubah end event menjadi message end ke pihak eksternal.`,
      nodeIds: [n.node.id],
      removableIds: [],
      refs: refsOf([n.node.id]),
    })
  }

  return out.map((c, i) => ({ ...c, key: `C${i + 1}` }))
}

function decidedByGateway(m: ProcessModel, endId: string): boolean {
  const seen = new Set<string>()
  const q = [...(m.pred.get(endId) ?? [])]
  while (q.length) {
    const x = q.shift()!
    if (seen.has(x)) continue
    seen.add(x)
    const n = m.byId.get(x)!.node
    if (n.kind === 'boundary' || n.kind === 'start') continue
    if ((n.kind === 'xor' || n.kind === 'or') && (m.succ.get(x)?.length ?? 0) > 1) return true
    if (seen.size < 8) q.push(...(m.pred.get(x) ?? []))
  }
  return false
}

// ── Inspector Agent ──

const KIND_TEXT = (n: PNode): string => {
  if (n.kind === 'task') return `${n.taskType ?? 'user'} task`
  if (isGateway(n.kind)) return `gateway ${n.kind}`
  if (n.kind === 'placeholder') return 'GAP (pertanyaan terbuka)'
  return `${n.kind}${n.trigger && n.trigger !== 'none' ? ` ${n.trigger}` : ''}`
}

function describe(m: ProcessModel, processName: string, segments: Segment[], metrics: ProcessMetrics, openQuestions: string[], candidates: Candidate[]) {
  const key = (id: string) => m.byId.get(id)?.key ?? m.graph.pools.find((p) => p.id === id)?.name ?? id
  const lines = m.nodes.map((n) => {
    const x = n.node
    const parts = [`${n.key} | ${KIND_TEXT(x)} | "${x.label || '(tanpa nama)'}"`, `lane: ${laneOf(m, x.id)}`]
    if (x.refs.length) parts.push(`sumber: ${x.refs.join(',')}`)
    if (x.form?.length) parts.push(`form: ${x.form.filter((f) => !f.readonly).map((f) => f.name).join(', ') || '-'}`)
    if (x.sla) parts.push(`SLA ${x.sla}`)
    if (x.attachedTo) parts.push(`menempel pada ${key(x.attachedTo)}`)
    return parts.join(' | ')
  })
  const flows = m.nodes.flatMap((n) => (m.succ.get(n.node.id) ?? []).map((t) => `${n.key} → ${key(t)}`))
  const msgs = m.graph.msgs.map((x) => `${key(x.from)} ⇢ ${key(x.to)}: "${x.label}"`)
  const cands = candidates.map(
    (c) =>
      `${c.key} | ${c.kind}/${c.pattern} | dampak ${c.impact} | ${c.title} | ${c.issue} | elemen: ${c.nodeIds.map(key).join(',') || '-'} | bisa dihapus: ${c.removableIds.map(key).join(',') || '-'} | sumber: ${c.refs.join(',') || '-'}`,
  )
  return [
    `Proses: ${processName}`,
    `Metrik: ${metrics.activities} aktivitas, ${metrics.handoffs} serah terima antar-lane, ${metrics.approvals} persetujuan, ${metrics.verifications} verifikasi, ${metrics.reworkLoops} loop perbaikan, SLA tercatat ${metrics.slaCoverage}% langkah manusia.`,
    `Elemen:\n${lines.join('\n')}`,
    `Sequence flow:\n${flows.join('\n') || '-'}`,
    msgs.length ? `Message flow:\n${msgs.join('\n')}` : '',
    `Kalimat SOP:\n${segments.map((s) => `${s.id}: ${s.text}${s.actor ? ` (pelaksana: ${s.actor})` : ''}${s.waktu ? ` (waktu: ${s.waktu})` : ''}`).join('\n')}`,
    openQuestions.length ? `Pertanyaan yang SUDAH diajukan ke analis (jangan diulang sebagai temuan):\n- ${openQuestions.join('\n- ')}` : '',
    `Kandidat temuan dari detektor sistem:\n${cands.join('\n') || '-'}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

const INSPECTOR_PROMPT = `Anda Process Excellence Analyst (Lean / Six Sigma) untuk bank, BUMN, dan instansi pemerintah Indonesia. Tugas Anda mengaudit SOP sebelum didigitalkan, supaya perusahaan tidak mendigitalkan proses yang buruk.
Anda menerima alur BPMN hasil ekstraksi SOP (elemen N1..), kalimat SOP (S1../R1..), metrik, dan kandidat temuan (C1..) dari detektor sistem.
1. reviews: tinjau SETIAP kandidat C secara skeptis.
   - "ditolak" bila bukan masalah nyata. Contoh: dua verifikasi oleh peran berbeda yang memang diwajibkan untuk pemisahan tugas/four-eyes; persetujuan berlapis yang diwajibkan batas kewenangan; loop perbaikan yang tak terhindarkan; istilah yang sebenarnya sudah jelas dari konteks kalimat.
   - "diubah" bila benar tetapi dampak, elemen yang bisa dihapus (removable), atau saran perlu dikoreksi.
   - "dikonfirmasi" bila benar apa adanya (suggestion null, removable boleh disalin dari kandidat).
   note: alasan 1–2 kalimat.
2. added: maksimal 6 temuan PENTING yang terlewat detektor, hanya bila jelas terlihat di alur atau kalimat SOP. kind:
   - redundan: langkah/dokumen/data yang tumpang tindih atau dikerjakan dua kali;
   - tidak_efisien: langkah tanpa nilai tambah, antrean, kerja fisik, urutan yang bisa diparalelkan;
   - ambigu: kalimat SOP yang bisa ditafsirkan berbeda (wajib isi quote dengan frasa persis dari kalimat SOP);
   - celah: kontrol atau informasi yang hilang sehingga proses tidak bisa dijalankan atau diukur.
   Setiap temuan WAJIB merujuk minimal satu elemen (nodes) atau satu kalimat (sourceRefs).
Aturan:
- removable: elemen (kode N) yang bisa dihapus atau digabung bila saran dijalankan. Kosongkan bila saran tidak menghapus langkah. Sistem menghitung penghematan dari sini, jadi jangan menulis angka penghematan sendiri.
- Jangan menyarankan menghapus kontrol yang diwajibkan regulasi (CDD, pemisahan fungsi, otorisasi sesuai kewenangan); sarankan menyederhanakan, menggabungkan, memparalelkan, atau mendigitalkan.
- Elemen GAP dan pertanyaan yang sudah diajukan jangan dijadikan temuan lagi.
- impact: "tinggi" = memboroskan banyak waktu/biaya atau membuat proses tidak bisa dijalankan; "sedang" = pemborosan atau ambiguitas yang nyata; "rendah" = perbaikan kecil.
- Saran harus konkret: langkah apa diubah/dihapus/digabung, di lane mana, sebelum/sesudah elemen apa.
- Kode N/C hanya di field nodes, removable, dan candidate. Di teks (title, issue, suggestion, note) sebut nama elemen.`

const obj = (o: Record<string, unknown>) => ({ type: 'object', properties: o, required: Object.keys(o) })
const strs = { type: 'array', items: { type: 'string' } }
const impact = { type: 'string', enum: ['tinggi', 'sedang', 'rendah'] }
const inspectorJsonSchema = obj({
  reviews: {
    type: 'array',
    items: obj({ candidate: { type: 'string' }, verdict: { type: 'string', enum: ['dikonfirmasi', 'diubah', 'ditolak'] }, impact, removable: strs, suggestion: { type: ['string', 'null'] }, note: { type: 'string' } }),
  },
  added: {
    type: 'array',
    items: obj({
      kind: { type: 'string', enum: [...INSPECT_KINDS] },
      pattern: { type: 'string', enum: [...INSPECT_PATTERNS] },
      impact,
      title: { type: 'string' },
      issue: { type: 'string' },
      suggestion: { type: 'string' },
      nodes: strs,
      removable: strs,
      sourceRefs: strs,
      quote: { type: ['string', 'null'] },
    }),
  },
})
const ImpactZ = z.enum(['tinggi', 'sedang', 'rendah'])
const InspectorZ = z.object({
  reviews: z.array(z.object({ candidate: z.string(), verdict: z.enum(['dikonfirmasi', 'diubah', 'ditolak']), impact: ImpactZ, removable: z.array(z.string()), suggestion: z.string().nullable(), note: z.string() })),
  added: z.array(
    z.object({
      kind: z.enum(INSPECT_KINDS),
      pattern: z.enum(INSPECT_PATTERNS),
      impact: ImpactZ,
      title: z.string(),
      issue: z.string(),
      suggestion: z.string(),
      nodes: z.array(z.string()),
      removable: z.array(z.string()),
      sourceRefs: z.array(z.string()),
      quote: z.string().nullable(),
    }),
  ),
})

// ── Orkestrasi ──

const RANK: Record<Impact, number> = { tinggi: 0, sedang: 1, rendah: 2 }
const KIND_RANK: Record<InspectKind, number> = { redundan: 0, tidak_efisien: 1, ambigu: 2, celah: 3 }

export async function inspectProcess(
  input: { graph: Graph; processName: string; segments: Segment[]; answers: Answers; questions: { id: string; text: string }[] },
  progress: Progress,
  signal?: AbortSignal,
): Promise<InspectReport> {
  const { graph, processName, segments } = input
  const log: InspectReport['log'] = []
  const step = (stage: string, detail: string) => {
    log.push({ stage, detail })
    progress(stage, 'done', detail)
  }

  progress('Metrik proses', 'running')
  const m = buildModel(graph)
  const metrics = computeMetrics(m)
  step('Metrik proses', `${metrics.activities} aktivitas · ${metrics.handoffs} serah terima · ${metrics.approvals} persetujuan · ${metrics.reworkLoops} loop perbaikan`)

  progress('Detektor pola', 'running')
  const candidates = detect(m, segments)
  step('Detektor pola', `${candidates.length} kandidat (${INSPECT_KINDS.map((k) => `${candidates.filter((c) => c.kind === k).length} ${k.replace('_', ' ')}`).join(', ')})`)

  const open = input.questions.filter((q) => !input.answers[q.id]).map((q) => q.text)
  const nodeByKey = new Map(m.nodes.map((n) => [n.key, n.node.id]))
  const candByKey = new Map(candidates.map((c) => [c.key, c]))
  const segIds = new Set(segments.map((s) => s.id))
  const ids = (codes: string[]) => [...new Set(codes.map((k) => nodeByKey.get(k.trim())).filter((x): x is string => !!x))]
  const human = (t: string) =>
    t.replace(/\b([NC])(\d+)\b/g, (k, p: string) => (p === 'N' ? (nodeByKey.has(k) ? lbl(m, nodeByKey.get(k)!) : k) : candByKey.has(k) ? `"${candByKey.get(k)!.title}"` : k))

  const findings: InspectFinding[] = []
  const rejected: InspectReport['rejected'] = []
  const push = (f: Omit<InspectFinding, 'id' | 'saving'> & { saving?: Saving }) => {
    if (!f.nodeIds.length && !f.refs.length) return void rejected.push({ title: f.title, reason: 'Validator: tidak merujuk elemen maupun kalimat SOP yang ada.' })
    findings.push({ ...f, id: '', saving: f.saving ?? computeSaving(m, f.removableIds) })
  }
  const fromCandidate = (c: Candidate, review: InspectFinding['review'], over?: { impact: Impact; removable: string[]; suggestion: string | null }) =>
    push({
      kind: c.kind,
      pattern: c.pattern,
      impact: over?.impact ?? c.impact,
      title: c.title,
      issue: c.issue,
      suggestion: over?.suggestion || c.suggestion,
      nodeIds: c.nodeIds,
      removableIds: over ? over.removable : c.removableIds,
      refs: c.refs,
      quote: c.quote,
      saving: over ? undefined : c.saving,
      origin: 'sistem',
      review,
    })

  progress('Inspector Agent', 'running', `Gemini (${currentModel()}) meninjau ${candidates.length} kandidat`)
  try {
    const contents: Content[] = [{ role: 'user', parts: [{ text: `${describe(m, processName, segments, metrics, open, candidates)}\n\nTulis reviews untuk setiap kandidat dan added.` }] }]
    const { json } = await generateJson(contents, INSPECTOR_PROMPT, inspectorJsonSchema, signal)
    const parsed = InspectorZ.safeParse(json)
    if (!parsed.success) throw new Error('Inspector Agent mengembalikan JSON yang tidak sesuai skema.')
    const out = parsed.data
    const reviews = new Map(out.reviews.map((r) => [r.candidate.trim(), r]))
    let dropped = 0
    for (const c of candidates) {
      const r = reviews.get(c.key)
      if (r?.verdict === 'ditolak') {
        dropped++
        rejected.push({ title: c.title, reason: `Inspector Agent: ${human(r.note)}` })
        continue
      }
      if (!r) fromCandidate(c, { verdict: 'belum_ditinjau', note: 'Tidak ditinjau Inspector Agent.' })
      else if (r.verdict === 'diubah') fromCandidate(c, { verdict: 'diubah', note: human(r.note) }, { impact: r.impact, removable: ids(r.removable), suggestion: r.suggestion && human(r.suggestion) })
      else fromCandidate(c, { verdict: 'dikonfirmasi', note: human(r.note) })
    }
    for (const a of out.added)
      push({
        kind: a.kind,
        pattern: a.pattern,
        impact: a.impact,
        title: human(a.title),
        issue: human(a.issue),
        suggestion: human(a.suggestion),
        nodeIds: ids(a.nodes),
        removableIds: ids(a.removable),
        refs: a.sourceRefs.filter((r) => segIds.has(r)),
        quote: a.quote ?? undefined,
        origin: 'ai',
        review: { verdict: 'dikonfirmasi', note: 'Ditambahkan Inspector Agent.' },
      })
    step('Inspector Agent', `${candidates.length - dropped} kandidat dikonfirmasi/dikoreksi · ${dropped} ditolak · ${out.added.length} temuan tambahan`)
  } catch (e) {
    if (signal?.aborted) throw e
    // Tanpa agent, hasil detektor tetap berguna: tampilkan sebagai belum ditinjau.
    const msg = e instanceof Error ? e.message : String(e)
    for (const c of candidates) fromCandidate(c, { verdict: 'belum_ditinjau', note: 'Inspector Agent gagal; temuan dari detektor sistem belum ditinjau.' })
    log.push({ stage: 'Inspector Agent', detail: `Gagal: ${msg}` })
    progress('Inspector Agent', 'error', `Gagal: ${msg}. Menampilkan hasil detektor.`)
  }

  progress('Rekonsiliasi', 'running')
  findings.sort((a, b) => RANK[a.impact] - RANK[b.impact] || KIND_RANK[a.kind] - KIND_RANK[b.kind])
  findings.forEach((f, i) => (f.id = `I${i + 1}`))
  const removable = [...new Set(findings.flatMap((f) => f.removableIds))]
  const potential = computeSaving(m, removable)
  potential.handoffs += findings.filter((f) => !f.removableIds.length).reduce((s, f) => s + f.saving.handoffs, 0)
  step('Rekonsiliasi', `${findings.length} temuan · potensi pangkas ${potential.steps} langkah, ${potential.handoffs} serah terima · ${rejected.length} dibuang`)

  return { answersKey: answersKey(input.answers), checkedAt: new Date().toISOString(), metrics, findings, potential, rejected, model: currentModel(), log }
}

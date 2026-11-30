import { getDocumentProxy } from 'unpdf'
import type { PageRange, PdfSegments } from './llm'

interface Item {
  s: string
  x: number
  y: number
  w: number
}
interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}
interface Layout {
  noX: number
  actX: number
  actors: { name: string; cx: number }[]
  actorLeft: number
  actorRight: number
  cols: { key: 'kelengkapan' | 'waktu' | 'output'; c: number }[]
  ketX: number
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim()
const mid = (i: Item) => i.x + i.w / 2
// pdf.js OPS.endPath: path untuk clip sel tabel, bukan simbol yang digambar.
const OPS_END_PATH = 28
const PATH_ARGS = [2, 2, 6, 4, 0]
const isSymbol = (d?: ArrayLike<number>) => {
  for (let i = 0; d && i < d.length; i += 1 + (PATH_ARGS[d[i]] ?? Infinity)) if (d[i] >= 2 && d[i] <= 4) return true
  return false
}
const IDENTITY = /^(nomor sop|no\.? sop|tanggal pembuatan|tanggal revisi|tanggal efektif|disahkan oleh|dasar hukum|kualifikasi pelaksana|keterkaitan|peralatan|peralatan\/perlengkapan|peringatan|pencatatan|pencatatan dan pendataan)$/i

const mul = (a: number[], b: number[]) => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
]

async function pageContent(page: any): Promise<{ items: Item[]; shapes: Box[]; rules: Box[] }> {
  const tc = await page.getTextContent()
  const items: Item[] = tc.items
    .filter((i: any) => i.str?.trim())
    .map((i: any) => ({ s: norm(i.str), x: i.transform[4], y: i.transform[5], w: i.width }))
  const ops = await page.getOperatorList()
  const shapes: Box[] = []
  const rules: Box[] = []
  let ctm = [1, 0, 0, 1, 0, 0]
  const stack: number[][] = []
  for (let k = 0; k < ops.fnArray.length; k++) {
    const fn = ops.fnArray[k]
    const args = ops.argsArray[k]
    if (fn === 10) stack.push(ctm)
    else if (fn === 11) ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0]
    else if (fn === 12) ctm = mul(ctm, args)
    else if (fn === 91 && args?.[2]?.length === 4) {
      const [a, b, c, d] = args[2]
      const pts = [
        [a, b],
        [c, d],
        [a, d],
        [c, b],
      ].map(([x, y]) => [ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]])
      const box = { x0: Math.min(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), x1: Math.max(...pts.map((p) => p[0])), y1: Math.max(...pts.map((p) => p[1])) }
      const w = box.x1 - box.x0
      const h = box.y1 - box.y0
      if (w >= 6 && h >= 6 && w < 120 && h < 80 && args[0] !== OPS_END_PATH && isSymbol(args[1]?.[0])) shapes.push(box)
      else if (h < 2 && w > 60) rules.push(box)
    }
  }
  return { items, shapes, rules }
}

function findLayout(items: Item[]): { layout: Layout; headY: number } | null {
  const pel = items.find((i) => /^pelaksana$/i.test(i.s))
  const mutu = items.find((i) => /^mutu baku$/i.test(i.s) && pel && Math.abs(i.y - pel.y) < 25)
  if (!pel || !mutu) return null
  const below = (i: Item) => i.y < pel.y - 2 && i.y > pel.y - 45
  const near = (i: Item) => Math.abs(i.y - pel.y) < 30
  const no = items.find((i) => /^no\.?$/i.test(i.s) && near(i))
  const act = items.find((i) => /^(kegiatan|aktivitas|uraian kegiatan)$/i.test(i.s) && near(i))
  const col = (re: RegExp) => items.find((i) => below(i) && re.test(i.s))
  const kel = col(/^kelengkapan$/i)
  const wkt = col(/^waktu$/i)
  const outp = col(/^output$/i)
  if (!act || !kel) return null
  const actorItems = items.filter((i) => below(i) && Math.abs(i.y - kel.y) < 12 && i.x > act.x + 40 && i.x < kel.x - 5).sort((a, b) => a.x - b.x || b.y - a.y)
  const actors: { parts: Item[]; x0: number; x1: number }[] = []
  for (const i of actorItems) {
    const last = actors.at(-1)
    if (last && i.x - last.x0 < 18) {
      last.parts.push(i)
      last.x1 = Math.max(last.x1, i.x + i.w)
    } else actors.push({ parts: [i], x0: i.x, x1: i.x + i.w })
  }
  const ket = items.find((i) => /^(ket\.?|keterangan)$/i.test(i.s) && near(i) && i.x > mutu.x)
  if (!no || !act || actors.length < 1 || !kel || !wkt || !outp) return null
  return {
    headY: Math.min(...actorItems.map((i) => i.y), pel.y),
    layout: {
      noX: no.x,
      actX: act.x,
      actors: actors.map((a) => ({ name: textOf(a.parts), cx: (a.x0 + a.x1) / 2 })),
      actorLeft: actors[0].x0 - 10,
      actorRight: Math.min(kel.x - 5, ((actors.at(-1)!.x0 + actors.at(-1)!.x1) / 2 + mid(kel)) / 2),
      cols: [
        { key: 'kelengkapan', c: mid(kel) },
        { key: 'waktu', c: mid(wkt) },
        { key: 'output', c: mid(outp) },
      ],
      ketX: ket?.x ?? Infinity,
    },
  }
}

const textOf = (xs: Item[]) =>
  norm(
    xs
      .sort((a, b) => b.y - a.y || a.x - b.x)
      .map((i) => i.s)
      .join(' '),
  )

/** null bila PDF tidak berisi tabel SOP AP yang bisa dibaca dari posisi; pemanggil memakai pembacaan AI. */
export async function parseSopApPdf(data: Buffer, range?: PageRange): Promise<PdfSegments | null> {
  const pdf = await getDocumentProxy(new Uint8Array(data))
  const segments: PdfSegments['segments'] = []
  const identity: PdfSegments['identity'] = []
  let title = ''
  let layout: Layout | null = null
  const numbers: number[] = []
  for (let p = range?.[0] ?? 1; p <= Math.min(range?.[1] ?? pdf.numPages, pdf.numPages); p++) {
    const { items, shapes, rules } = await pageContent(await pdf.getPage(p))
    const found = findLayout(items)
    if (found) layout = found.layout
    if (!layout) continue
    const top = found ? found.headY - 2 : Infinity
    if (found && !title) {
      const above = items.filter((i) => i.y > found.headY + 30)
      for (const i of above) {
        if (!IDENTITY.test(i.s)) continue
        const value = textOf(above.filter((v) => Math.abs(v.y - i.y) < 3 && v.x > i.x + 20 && v.x < i.x + 380))
        if (value) identity.push({ label: i.s, value })
      }
      const labelled = new Set(identity.flatMap((x) => [x.label, x.value]))
      title = above.filter((i) => !labelled.has(i.s) && !IDENTITY.test(i.s)).sort((a, b) => a.y - b.y)[0]?.s ?? ''
    }
    const L = layout
    const nums = items
      .filter((i) => /^\d{1,3}\.?$/.test(i.s) && Math.abs(i.x - L.noX) < 18 && i.y < top)
      .sort((a, b) => b.y - a.y)
    numbers.push(...nums.map((n) => parseInt(n.s, 10)))
    const lines = [...new Set(rules.filter((r) => r.x0 <= L.actX && r.x1 >= L.actX && r.y1 < top).map((r) => Math.round(r.y0)))]
    const band = (y: number) => [Math.max(-Infinity, ...lines.filter((l) => l < y)), Math.min(Infinity, ...lines.filter((l) => l > y))]
    const ruled = nums.length > 1 && new Set(nums.map((n) => band(n.y).join())).size === nums.length
    nums.forEach((n, k) => {
      const [lo, hi] = ruled ? band(n.y) : [k + 1 < nums.length ? nums[k + 1].y + 14 : -Infinity, n.y + 14]
      const inRow = (y: number) => y <= hi && y > lo
      const row = items.filter((i) => inRow(i.y) && i !== n)
      const text = textOf(row.filter((i) => i.x >= Math.min(L.actX - 6, L.noX + 10) && i.x < L.actorLeft))
      const marks = [
        ...shapes
          .filter((b) => inRow((b.y0 + b.y1) / 2) && b.x0 >= L.actorLeft - 5 && b.x1 <= L.actorRight + 5)
          .sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0))
          .map((b) => (b.x0 + b.x1) / 2),
        ...row.filter((i) => mid(i) >= L.actorLeft && mid(i) < L.actorRight).map(mid),
      ]
      const actor = marks.length ? L.actors.reduce((best, a) => (Math.abs(a.cx - marks[0]) < Math.abs(best.cx - marks[0]) ? a : best)).name : undefined
      const mutu = row.filter((i) => mid(i) >= L.actorRight && i.x < L.ketX - 6)
      const colOf = (i: Item) => L.cols.reduce((b, c) => (Math.abs(c.c - mid(i)) < Math.abs(b.c - mid(i)) ? c : b)).key
      const colText = (key: Layout['cols'][number]['key']) => textOf(mutu.filter((i) => colOf(i) === key)) || undefined
      if (text) segments.push({ text, actor, kelengkapan: colText('kelengkapan'), waktu: colText('waktu'), output: colText('output') })
    })
  }
  // Gerbang mutu: tabel yang terbaca kacau lebih buruk daripada pembacaan AI.
  const actorNames = new Set(layout?.actors.map((a) => a.name) ?? [])
  const durations = segments.filter((x) => x.waktu && /^\d+([.,]\d+)?(\s*[x×-]\s*\d+)?\s*(menit|jam|hari|minggu|bulan)(\s+kerja)?\.?$/i.test(x.waktu)).length
  const headerLeak = segments.some((x) => [x.text, x.kelengkapan, x.waktu, x.output].some((v) => v && /^(no\.?|kegiatan|aktivitas|uraian kegiatan|pelaksana|mutu baku|persyaratan|kelengkapan|waktu|output)\b/i.test(v)))
  const names = [...actorNames].map((n) => n.toLowerCase())
  const conflicts = segments.filter((x) => names.some((n) => x.text.toLowerCase().startsWith(`${n} `) && n !== x.actor?.toLowerCase())).length
  const ok =
    segments.length >= 2 &&
    conflicts === 0 &&
    !headerLeak &&
    numbers.every((n, i) => n === i + 1) &&
    [...actorNames].every((n) => n.split(' ').length <= 4 && !/\d/.test(n)) &&
    segments.filter((x) => x.actor).length >= segments.length * 0.8 &&
    durations >= segments.length * 0.6
  if (!ok) return null
  return { title: title || 'SOP', kind: 'sop-ap', identity, context: '', segments }
}

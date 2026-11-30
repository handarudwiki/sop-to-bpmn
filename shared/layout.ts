import { isGateway, type Assoc, type Graph, type Group, type Lane, type PEdge, type PNode, type Pool } from './types'

// Geometri ini dipakai bersama oleh SVG dan BPMN DI, jadi ubah di satu tempat saja.
export const L = {
  pad: 16,
  poolStrip: 30,
  laneHead: 128,
  nestStrip: 28, // strip nama lane induk (nested lane)
  colW: 152,
  rowH: 120,
  rowOffset: 8, // ruang untuk jalur loop di atas node
  extPoolH: 54,
  poolGap: 30,
}

export function halfSize(n: Pick<PNode, 'kind'>): [number, number] {
  switch (n.kind) {
    case 'task':
    case 'subProcess':
    case 'callActivity':
      return [66, 31]
    case 'xor':
    case 'or':
    case 'and':
    case 'eventBased':
    case 'complex':
      return [23, 23]
    case 'dataObject':
      return [18, 24]
    case 'dataStore':
      return [25, 22]
    case 'annotation':
      return [64, 24]
    case 'placeholder':
      return [60, 27]
    default:
      return [17, 17] // event
  }
}

export type Pt = [number, number]

export interface NodeBox {
  node: PNode
  cx: number
  cy: number
  hw: number
  hh: number
}

export interface LaneBox {
  lane: Lane
  x: number
  y: number
  w: number
  h: number
  depth: number
  leaf: boolean
}

export interface PoolBox {
  pool: Pool
  x: number
  y: number
  w: number
  h: number
}

export interface EdgeGeo {
  edge: PEdge
  pts: Pt[]
  labelAt?: Pt
  labelAnchor: 'start' | 'middle'
}

export interface MsgGeo {
  id: string
  label: string
  pts: Pt[]
  labelAt: Pt
}

export interface AssocGeo {
  assoc: Assoc
  pts: Pt[]
}

export interface GroupGeo {
  group: Group
  x: number
  y: number
  w: number
  h: number
}

export interface Layout {
  width: number
  height: number
  contentX: number
  main: { x: number; y: number; w: number; h: number }
  lanes: LaneBox[]
  pools: PoolBox[]
  nodes: Map<string, NodeBox>
  edges: EdgeGeo[]
  msgs: MsgGeo[]
  assocs: AssocGeo[]
  groups: GroupGeo[]
}

/** Urutkan lane sebagai pohon (induk diikuti anak-anaknya). */
function laneTree(lanes: Lane[]) {
  const ids = new Set(lanes.map((l) => l.id))
  const kids = new Map<string, Lane[]>()
  const roots: Lane[] = []
  for (const l of lanes) {
    if (l.parent && ids.has(l.parent)) kids.set(l.parent, [...(kids.get(l.parent) ?? []), l])
    else roots.push(l)
  }
  return { roots, kids }
}

export function layoutGraph(g: Graph): Layout {
  const { roots, kids } = laneTree(g.lanes)
  const depthOf = (l: Lane, d = 0): number => Math.max(d, ...(kids.get(l.id) ?? []).map((k) => depthOf(k, d + 1)))
  const maxDepth = Math.max(0, ...roots.map((r) => depthOf(r)))
  const gridNodes = g.nodes.filter((n) => n.kind !== 'boundary')
  const maxCol = Math.max(0, ...gridNodes.map((n) => n.col))
  const laneX = L.pad + L.poolStrip
  const contentX = laneX + maxDepth * L.nestStrip + L.laneHead
  const width = contentX + (maxCol + 1) * L.colW + L.pad
  const right = width - L.pad

  const top = g.pools.filter((p) => p.position === 'top')
  const bottom = g.pools.filter((p) => p.position === 'bottom')
  let y = L.pad
  const pools: PoolBox[] = []
  for (const pool of top) {
    pools.push({ pool, x: L.pad, y, w: width - 2 * L.pad, h: L.extPoolH })
    y += L.extPoolH + L.poolGap
  }
  const mainY = y
  const lanes: LaneBox[] = []
  const place = (lane: Lane, depth: number) => {
    const x = laneX + depth * L.nestStrip
    const children = kids.get(lane.id) ?? []
    if (!children.length) {
      const mine = gridNodes.filter((n) => n.lane === lane.id)
      const lastRow = Math.max(0, ...mine.map((n) => n.row ?? 0))
      // Label data object/store menjulur ke bawah; beri ruang ekstra bila ada di baris terakhir.
      const tail = mine.some((n) => (n.row ?? 0) === lastRow && (n.kind === 'dataObject' || n.kind === 'dataStore')) ? 30 : 0
      const box = { lane, x, y, w: right - x, h: (lastRow + 1) * L.rowH + tail, depth, leaf: true }
      y += box.h
      lanes.push(box)
      return
    }
    const box: LaneBox = { lane, x, y, w: right - x, h: 0, depth, leaf: false }
    lanes.push(box)
    const y0 = y
    for (const c of children) place(c, depth + 1)
    box.h = y - y0
  }
  for (const r of roots) place(r, 0)
  if (!lanes.length) y += L.rowH
  const main = { x: L.pad, y: mainY, w: width - 2 * L.pad, h: y - mainY }
  for (const pool of bottom) {
    y += L.poolGap
    pools.push({ pool, x: L.pad, y, w: width - 2 * L.pad, h: L.extPoolH })
    y += L.extPoolH
  }
  const height = y + L.pad
  const laneOf = new Map(lanes.map((b) => [b.lane.id, b]))

  const nodes = new Map<string, NodeBox>()
  for (const node of gridNodes) {
    const lb = laneOf.get(node.lane)
    if (!lb) continue
    const [hw, hh] = halfSize(node)
    nodes.set(node.id, {
      node,
      cx: contentX + node.col * L.colW + L.colW / 2,
      cy: lb.y + (node.row ?? 0) * L.rowH + L.rowH / 2 + L.rowOffset,
      hw,
      hh,
    })
  }
  // Boundary event menempel di tepi bawah activity induknya.
  const perHost = new Map<string, number>()
  for (const node of g.nodes.filter((n) => n.kind === 'boundary')) {
    const host = node.attachedTo ? nodes.get(node.attachedTo) : undefined
    if (!host) continue
    const i = perHost.get(host.node.id) ?? 0
    perHost.set(host.node.id, i + 1)
    const [hw, hh] = halfSize(node)
    nodes.set(node.id, { node, cx: host.cx + host.hw - 22 - i * 36, cy: host.cy + host.hh, hw, hh })
  }

  const edges: EdgeGeo[] = []
  const boxes = [...nodes.values()]
  for (const edge of g.edges) {
    const a = nodes.get(edge.from)
    const b = nodes.get(edge.to)
    if (!a || !b) continue
    edges.push(edgeGeo(edge, a, b, laneOf, boxes))
  }

  const poolOf = new Map(pools.map((p) => [p.pool.id, p]))
  const msgs: MsgGeo[] = []
  for (const m of g.msgs) {
    const fromPool = poolOf.get(m.from)
    const toPool = poolOf.get(m.to)
    const nb = nodes.get(fromPool ? m.to : m.from)
    const pb = fromPool ?? toPool
    if (!nb || !pb) continue
    const poolEdgeY = pb.pool.position === 'top' ? pb.y + pb.h : pb.y
    const nodeEdgeY = pb.pool.position === 'top' ? nb.cy - nb.hh : nb.cy + nb.hh
    // Geser sedikit bila beberapa message flow menempel ke node yang sama.
    const same = msgs.filter((x) => x.pts.some((p) => Math.abs(p[1] - nodeEdgeY) < 0.5 && Math.abs(p[0] - nb.cx) < nb.hw)).length
    const x = nb.cx + (same ? (same % 2 ? 1 : -1) * Math.min(nb.hw - 8, 14 * Math.ceil(same / 2)) : 0)
    const pts: Pt[] = fromPool
      ? [
          [x, poolEdgeY],
          [x, nodeEdgeY],
        ]
      : [
          [x, nodeEdgeY],
          [x, poolEdgeY],
        ]
    const midY = pb.pool.position === 'top' ? poolEdgeY + 16 : poolEdgeY - 10
    msgs.push({ id: m.id, label: m.label, pts, labelAt: [x + 8, midY] })
  }

  const assocs: AssocGeo[] = []
  for (const as of g.assocs ?? []) {
    const a = nodes.get(as.from)
    const b = nodes.get(as.to)
    if (!a || !b) continue
    assocs.push({ assoc: as, pts: [clip(a, [b.cx, b.cy]), clip(b, [a.cx, a.cy])] })
  }

  const groups: GroupGeo[] = []
  for (const gr of g.groups ?? []) {
    const ms = gr.members.map((id) => nodes.get(id)).filter((x): x is NodeBox => !!x)
    if (!ms.length) continue
    const x1 = Math.min(...ms.map((m) => m.cx - m.hw)) - 18
    const x2 = Math.max(...ms.map((m) => m.cx + m.hw)) + 18
    const y1 = Math.min(...ms.map((m) => m.cy - m.hh)) - 30
    const y2 = Math.max(...ms.map((m) => m.cy + m.hh)) + 22
    groups.push({ group: gr, x: x1, y: y1, w: x2 - x1, h: y2 - y1 })
  }

  return { width, height, contentX, main, lanes, pools, nodes, edges, msgs, assocs, groups }
}

/** Titik potong garis dari pusat kotak menuju `to` dengan tepi kotak. */
function clip(b: NodeBox, to: Pt): Pt {
  const dx = to[0] - b.cx
  const dy = to[1] - b.cy
  if (!dx && !dy) return [b.cx, b.cy]
  const s = Math.min(dx ? b.hw / Math.abs(dx) : Infinity, dy ? b.hh / Math.abs(dy) : Infinity)
  return [b.cx + dx * s, b.cy + dy * s]
}

function edgeGeo(edge: PEdge, a: NodeBox, b: NodeBox, laneOf: Map<string, LaneBox>, boxes: NodeBox[]): EdgeGeo {
  const la = laneOf.get(a.node.lane) ?? laneOf.get(boxes.find((x) => x.node.id === a.node.attachedTo)?.node.lane ?? '')
  const lb = laneOf.get(b.node.lane)
  let route = edge.route
  // Jalur balik (loop) otomatis lewat atas/bawah lane supaya tidak menabrak node.
  if (!route && b.cx < a.cx - 1) route = (a.node.row ?? 0) > 0 || (b.node.row ?? 0) > 0 || a.node.kind === 'boundary' ? 'below' : 'above'
  if (route && la && lb) {
    const above = route === 'above'
    const railY = above ? Math.min(la.y, lb.y) + 9 : Math.max(la.y + la.h, lb.y + lb.h) - 11
    const ay = above ? a.cy - a.hh : a.cy + a.hh
    const by = above ? b.cy - b.hh : b.cy + b.hh
    return {
      edge,
      pts: [
        [a.cx, ay],
        [a.cx, railY],
        [b.cx, railY],
        [b.cx, by],
      ],
      labelAt: [(a.cx + b.cx) / 2, railY - 4],
      labelAnchor: 'middle',
    }
  }
  if (a.node.kind === 'boundary') {
    const exitY = a.cy + a.hh
    if (b.cy > exitY) {
      return {
        edge,
        pts: [
          [a.cx, exitY],
          [a.cx, b.cy],
          [b.cx - b.hw, b.cy],
        ],
        labelAt: [a.cx + 8, exitY + 15],
        labelAnchor: 'start',
      }
    }
  }
  if (Math.abs(a.cy - b.cy) < 1) {
    const blocked = boxes.some(
      (o) => o !== a && o !== b && o.node.kind !== 'boundary' && Math.abs(o.cy - a.cy) < o.hh && o.cx > a.cx + 1 && o.cx < b.cx - 1,
    )
    if (blocked) {
      const railY = a.cy + L.rowH / 2
      return {
        edge,
        pts: [
          [a.cx, a.cy + a.hh],
          [a.cx, railY],
          [b.cx, railY],
          [b.cx, b.cy + b.hh],
        ],
        labelAt: [a.cx + 8, a.cy + a.hh + 15],
        labelAnchor: 'start',
      }
    }
    return {
      edge,
      pts: [
        [a.cx + a.hw, a.cy],
        [b.cx - b.hw, b.cy],
      ],
      labelAt: [a.cx + a.hw + 8, a.cy - 7],
      labelAnchor: 'start',
    }
  }
  if (isGateway(a.node.kind) && !edge.elbow) {
    const down = b.cy > a.cy
    const exitY = down ? a.cy + a.hh : a.cy - a.hh
    return {
      edge,
      pts: [
        [a.cx, exitY],
        [a.cx, b.cy],
        [b.cx - b.hw, b.cy],
      ],
      labelAt: [a.cx + 8, down ? exitY + 15 : exitY - 7],
      labelAnchor: 'start',
    }
  }
  if (isGateway(b.node.kind) && !edge.elbow) {
    // Masuk ke join dari sudut atas/bawah belah ketupat.
    const fromBelow = a.cy > b.cy
    return {
      edge,
      pts: [
        [a.cx + a.hw, a.cy],
        [b.cx, a.cy],
        [b.cx, fromBelow ? b.cy + b.hh : b.cy - b.hh],
      ],
      labelAt: [a.cx + a.hw + 8, a.cy - 7],
      labelAnchor: 'start',
    }
  }
  const midX = (a.cx + a.hw + (b.cx - b.hw)) / 2
  return {
    edge,
    pts: [
      [a.cx + a.hw, a.cy],
      [midX, a.cy],
      [midX, b.cy],
      [b.cx - b.hw, b.cy],
    ],
    labelAt: [a.cx + a.hw + 8, a.cy - 7],
    labelAnchor: 'start',
  }
}

export function roundedPath(pts: Pt[], r = 8): string {
  if (pts.length < 2) return ''
  let d = `M ${pts[0][0]} ${pts[0][1]}`
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1]
    const [x, y] = pts[i]
    const [nx, ny] = pts[i + 1]
    const d1 = Math.hypot(x - px, y - py)
    const d2 = Math.hypot(nx - x, ny - y)
    if (!d1 || !d2) continue
    const rr = Math.min(r, d1 / 2, d2 / 2)
    const ax = x - ((x - px) / d1) * rr
    const ay = y - ((y - py) / d1) * rr
    const bx = x + ((nx - x) / d2) * rr
    const by = y + ((ny - y) / d2) * rr
    d += ` L ${ax} ${ay} Q ${x} ${y} ${bx} ${by}`
  }
  const last = pts[pts.length - 1]
  return `${d} L ${last[0]} ${last[1]}`
}

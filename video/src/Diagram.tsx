// Menggambar diagram BPMN dari layout asli (shared/layout.ts) yang disimpan di demo.json.
// `reveal` 0→1 memunculkan node dari kiri ke kanan; edge tergambar setelah kedua ujungnya tampil.
import { useMemo } from 'react'
import { C, FONT } from './theme'
import type { DemoLayout, LayoutNode } from './data'

const wrap = (text: string, max: number) => {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max && cur) {
      lines.push(cur)
      cur = w
    } else cur = (cur + ' ' + w).trim()
  }
  if (cur) lines.push(cur)
  return lines.slice(0, 4)
}

const polyLen = (pts: [number, number][]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0)

export interface DiagramProps {
  layout: DemoLayout
  processName: string
  width: number
  height: number
  reveal?: number
  /** Node yang disorot (garis aksen + cahaya). */
  highlight?: string[]
  /** Warna sorotan per node (mis. hijau untuk elemen baru, merah untuk temuan). */
  tint?: Record<string, string>
  /** Redupkan node lain saat ada sorotan. */
  dimOthers?: boolean
  /** Tampilkan nama aktor SOP di bawah jabatan lane. */
  showActorNames?: boolean
}

export function Diagram({ layout, processName, width, height, reveal = 1, highlight = [], tint = {}, dimOthers = false, showActorNames = true }: DiagramProps) {
  const scale = Math.min(width / layout.width, height / layout.height)
  const order = useMemo(() => [...layout.nodes].sort((a, b) => a.cx - b.cx || a.cy - b.cy).map((n) => n.node.id), [layout])
  const shown = (id: string) => {
    const i = order.indexOf(id)
    return i < 0 ? 1 : Math.max(0, Math.min(1, reveal * (order.length + 2) - i))
  }
  const hl = new Set(highlight)
  const dim = (id: string) => (dimOthers && hl.size && !hl.has(id) ? 0.28 : 1)

  return (
    <svg width={layout.width * scale} height={layout.height * scale} viewBox={`0 0 ${layout.width} ${layout.height}`} style={{ overflow: 'visible' }}>
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" fill={C.ink2} />
        </marker>
        <marker id="arrowOpen" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
          <path d="M1 1L9 5L1 9z" fill={C.surface} stroke={C.muted} strokeWidth={1.2} />
        </marker>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
      </defs>

      {/* Pool eksternal */}
      {layout.pools.map((p) => (
        <g key={p.pool.id} opacity={Math.min(1, reveal * 3)}>
          <rect x={p.x} y={p.y} width={p.w} height={p.h} rx={6} fill={C.paper2} stroke={C.rule2} strokeWidth={1.4} />
          <text x={p.x + p.w / 2} y={p.y + p.h / 2 + 6} textAnchor="middle" fontFamily={FONT.sans} fontWeight={600} fontSize={17} fill={C.ink2}>
            {p.pool.name}
          </text>
        </g>
      ))}

      {/* Pool utama + lane */}
      <g opacity={Math.min(1, reveal * 3)}>
        <rect x={layout.main.x} y={layout.main.y} width={layout.main.w} height={layout.main.h} rx={6} fill={C.surface} stroke={C.rule2} strokeWidth={1.4} />
        <rect x={layout.main.x} y={layout.main.y} width={30} height={layout.main.h} rx={6} fill={C.paper2} stroke={C.rule2} strokeWidth={1.4} />
        <text
          transform={`translate(${layout.main.x + 20} ${layout.main.y + layout.main.h / 2}) rotate(-90)`}
          textAnchor="middle"
          fontFamily={FONT.sans}
          fontWeight={600}
          fontSize={14}
          fill={C.ink2}
        >
          {processName}
        </text>
        {layout.lanes.map((l) => {
          const role = l.lane.role || l.lane.name
          const mapped = showActorNames && l.lane.role && l.lane.role !== l.lane.name
          return (
            <g key={l.lane.id}>
              <rect x={l.x} y={l.y} width={l.w} height={l.h} fill="none" stroke={C.rule2} strokeWidth={1.2} />
              {l.leaf && (
                <>
                  <line x1={l.x + 128} y1={l.y} x2={l.x + 128} y2={l.y + l.h} stroke={C.rule} strokeWidth={1.2} />
                  {wrap(role, 16).map((line, i) => (
                    <text key={i} x={l.x + 14} y={l.y + l.h / 2 - (mapped ? 14 : 4) + i * 18} fontFamily={FONT.sans} fontWeight={600} fontSize={15} fill={C.ink}>
                      {line}
                    </text>
                  ))}
                  {mapped && (
                    <text x={l.x + 14} y={l.y + l.h / 2 + 14 + (wrap(role, 16).length - 1) * 18} fontFamily={FONT.mono} fontSize={11.5} fill={C.accentStrong}>
                      SOP: {l.lane.name}
                    </text>
                  )}
                </>
              )}
            </g>
          )
        })}
      </g>

      {/* Sequence flow */}
      {layout.edges.map((e) => {
        const p = Math.min(shown(e.edge.from), shown(e.edge.to))
        if (p <= 0) return null
        const len = polyLen(e.pts)
        const d = e.pts.map((pt, i) => `${i ? 'L' : 'M'}${pt[0]} ${pt[1]}`).join(' ')
        return (
          <g key={e.edge.id} opacity={Math.min(dim(e.edge.from), dim(e.edge.to)) === 1 ? 1 : 0.28}>
            <path d={d} fill="none" stroke={C.ink2} strokeWidth={1.6} strokeDasharray={len} strokeDashoffset={len * (1 - p)} markerEnd={p > 0.95 ? 'url(#arrow)' : undefined} />
            {e.edge.isDefault && p > 0.5 && <line x1={e.pts[0][0] + 6} y1={e.pts[0][1] - 5} x2={e.pts[0][0] + 12} y2={e.pts[0][1] + 5} stroke={C.ink2} strokeWidth={1.6} />}
            {e.edge.label && e.labelAt && (
              <text x={e.labelAt[0]} y={e.labelAt[1]} textAnchor={e.labelAnchor} fontFamily={FONT.sans} fontSize={12.5} fill={C.ink2} opacity={p}>
                {e.edge.label}
              </text>
            )}
          </g>
        )
      })}

      {/* Message flow */}
      {layout.msgs.map((m) => {
        const p = Math.max(0, Math.min(1, reveal * 1.4 - 0.4))
        const d = m.pts.map((pt, i) => `${i ? 'L' : 'M'}${pt[0]} ${pt[1]}`).join(' ')
        return (
          <g key={m.id} opacity={p}>
            <path d={d} fill="none" stroke={C.muted} strokeWidth={1.4} strokeDasharray="6 5" markerEnd="url(#arrowOpen)" />
            <circle cx={m.pts[0][0]} cy={m.pts[0][1]} r={4} fill={C.surface} stroke={C.muted} strokeWidth={1.3} />
            <text x={m.labelAt[0] + 8} y={m.labelAt[1]} fontFamily={FONT.sans} fontSize={12} fill={C.muted}>
              {m.label}
            </text>
          </g>
        )
      })}

      {/* Asosiasi data */}
      {layout.assocs.map((a) => (
        <path
          key={a.assoc.id}
          d={a.pts.map((pt, i) => `${i ? 'L' : 'M'}${pt[0]} ${pt[1]}`).join(' ')}
          fill="none"
          stroke={C.faint}
          strokeWidth={1.2}
          strokeDasharray="3 4"
          opacity={Math.min(shown(a.assoc.from), shown(a.assoc.to))}
        />
      ))}

      {/* Node */}
      {layout.nodes.map((b) => {
        const p = shown(b.node.id)
        if (p <= 0) return null
        const on = hl.has(b.node.id)
        const color = tint[b.node.id] ?? C.accent
        return (
          <g key={b.node.id} opacity={p * dim(b.node.id)} transform={`translate(${b.cx} ${b.cy}) scale(${0.85 + 0.15 * p})`}>
            {on && <Shape b={b} glow color={color} />}
            <Shape b={b} color={on ? color : undefined} />
          </g>
        )
      })}
    </svg>
  )
}

function Shape({ b, glow = false, color }: { b: LayoutNode; glow?: boolean; color?: string }) {
  const n = b.node
  const stroke = color ?? C.ink2
  const sw = glow ? 10 : color ? 3 : 1.6
  const g = glow ? { filter: 'url(#glow)', opacity: 0.55 } : {}
  const label = (y: number, max: number, size = 12.5) =>
    !glow &&
    wrap(n.label, max).map((line, i, all) => (
      <text key={i} x={0} y={y + (i - (all.length - 1) / 2) * (size + 2) + size / 3} textAnchor="middle" fontFamily={FONT.sans} fontSize={size} fill={C.ink}>
        {line}
      </text>
    ))
  switch (n.kind) {
    case 'task':
    case 'subProcess':
    case 'callActivity':
      return (
        <g {...g}>
          <rect x={-b.hw} y={-b.hh} width={b.hw * 2} height={b.hh * 2} rx={10} fill={glow ? stroke : C.surface} stroke={stroke} strokeWidth={sw} />
          {!glow && n.taskType === 'user' && <UserIcon x={-b.hw + 7} y={-b.hh + 6} />}
          {!glow && n.taskType === 'send' && <Envelope x={-b.hw + 7} y={-b.hh + 6} filled />}
          {label(5, 19)}
        </g>
      )
    case 'xor':
    case 'or':
    case 'and':
    case 'eventBased':
    case 'complex':
      return (
        <g {...g}>
          <path d={`M0 ${-b.hh}L${b.hw} 0L0 ${b.hh}L${-b.hw} 0Z`} fill={glow ? stroke : C.surface} stroke={stroke} strokeWidth={sw} />
          {!glow && n.kind === 'xor' && <path d="M-7 -7L7 7M7 -7L-7 7" stroke={C.ink2} strokeWidth={2.6} strokeLinecap="round" />}
          {!glow && n.kind === 'and' && <path d="M0 -9V9M-9 0H9" stroke={C.ink2} strokeWidth={2.6} strokeLinecap="round" />}
          {!glow && n.kind === 'or' && <circle r={8} fill="none" stroke={C.ink2} strokeWidth={2.4} />}
          {!glow &&
            wrap(n.label, 18).map((line, i) => (
              <text key={i} x={0} y={-b.hh - 10 - (wrap(n.label, 18).length - 1 - i) * 15} textAnchor="middle" fontFamily={FONT.sans} fontSize={12.5} fill={C.ink}>
                {line}
              </text>
            ))}
        </g>
      )
    case 'placeholder':
      return (
        <g {...g}>
          <rect x={-b.hw} y={-b.hh} width={b.hw * 2} height={b.hh * 2} rx={10} fill={glow ? C.warn : C.warnSoft} stroke={color ?? C.warn} strokeWidth={glow ? 10 : 2} strokeDasharray={glow ? undefined : '6 4'} />
          {!glow && (
            <text x={0} y={-b.hh + 18} textAnchor="middle" fontFamily={FONT.mono} fontSize={12} fontWeight={600} fill={C.warnInk}>
              ? PERTANYAAN
            </text>
          )}
          {!glow &&
            wrap(n.label, 22)
              .slice(0, 2)
              .map((line, i) => (
                <text key={i} x={0} y={4 + i * 14} textAnchor="middle" fontFamily={FONT.sans} fontSize={11.5} fill={C.warnInk}>
                  {line}
                </text>
              ))}
        </g>
      )
    case 'dataObject':
      return (
        <g {...g}>
          <path d={`M${-b.hw} ${-b.hh}H${b.hw - 8}L${b.hw} ${-b.hh + 8}V${b.hh}H${-b.hw}Z`} fill={glow ? stroke : C.surface} stroke={stroke} strokeWidth={glow ? 8 : 1.4} />
          {!glow &&
            wrap(n.label, 16).map((line, i) => (
              <text key={i} x={0} y={b.hh + 16 + i * 14} textAnchor="middle" fontFamily={FONT.sans} fontSize={11.5} fill={C.muted}>
                {line}
              </text>
            ))}
        </g>
      )
    default: {
      // event
      const end = n.kind === 'end'
      const r = b.hw
      return (
        <g {...g}>
          <circle r={r} fill={glow ? stroke : C.surface} stroke={color ?? (end ? C.ink : C.ink2)} strokeWidth={glow ? 10 : end ? 3.6 : 1.8} />
          {!glow && n.trigger === 'message' && <Envelope x={-8} y={-6} filled={end} />}
          {!glow &&
            wrap(n.label, 18).map((line, i) => (
              <text key={i} x={0} y={r + 16 + i * 14} textAnchor="middle" fontFamily={FONT.sans} fontSize={12} fill={C.ink2}>
                {line}
              </text>
            ))}
        </g>
      )
    }
  }
}

function Envelope({ x, y, filled = false }: { x: number; y: number; filled?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={16} height={12} rx={1.5} fill={filled ? C.ink2 : C.surface} stroke={C.ink2} strokeWidth={1.3} />
      <path d="M1 1.5L8 7L15 1.5" fill="none" stroke={filled ? C.surface : C.ink2} strokeWidth={1.3} />
    </g>
  )
}

function UserIcon({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(0.75)`} fill="none" stroke={C.muted} strokeWidth={1.5}>
      <circle cx={6} cy={4} r={3.4} />
      <path d="M0 13c0-3.6 2.7-5.6 6-5.6s6 2 6 5.6" />
    </g>
  )
}

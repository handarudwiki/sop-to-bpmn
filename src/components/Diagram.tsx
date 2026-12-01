import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef } from 'react'
import { L, roundedPath, type Layout, type NodeBox } from '@shared/layout'
import { isGateway, type EventTrigger, type Graph, type PNode, type Ref, type TaskType } from '@shared/types'
import { kindLabel } from '../lib/notation'

interface Props {
  graph: Graph
  layout: Layout
  processName: string
  activeRefs: Set<Ref>
  selectedNode: string | null
  onSelectNode: (id: string | null) => void
  onSelectQuestion?: (qid: string) => void
  /** Status kepatuhan per elemen (hanya yang bermasalah). */
  flags?: Map<string, 'melanggar' | 'perhatian'>
  zoom: number
  /** Node dengan temuan kendali yang belum diputuskan. */
  flagged?: Set<string>
}

const ease = [0.16, 1, 0.3, 1] as const

const laneTag = (lane: { by?: string; score: number }, unmapped: boolean, low: boolean) =>
  lane.by
    ? lane.by.startsWith('q')
      ? `DARI ${lane.by.toUpperCase().replace('Q', 'P')}`
      : lane.by === 'jabatan'
        ? 'DIPETAKAN REVIEWER'
        : 'DARI KENDALI'
    : unmapped
      ? 'BELUM DIPETAKAN'
      : low
        ? `${Math.round(lane.score * 100)}% · CEK`
        : `${Math.round(lane.score * 100)}% COCOK`
type Side = 'above' | 'below' | 'left'

function wrap(text: string, max = 18): string[] {
  const lines: string[] = []
  let cur = ''
  for (const w of text.split(' ')) {
    if ((cur + ' ' + w).trim().length > max && cur) {
      lines.push(cur)
      cur = w
    } else cur = (cur + ' ' + w).trim()
  }
  if (cur) lines.push(cur)
  return lines.slice(0, 4)
}

export default function Diagram({ graph, layout, processName, activeRefs, selectedNode, onSelectNode, onSelectQuestion, flags, zoom, flagged }: Props) {
  const highlighting = activeRefs.size > 0 || selectedNode !== null
  const isLit = (refs: Ref[] = [], id?: string) => (id && id === selectedNode) || refs.some((r) => activeRefs.has(r))
  const labelSide = useMemo(() => {
    const side = new Map<string, Side>()
    for (const nb of layout.nodes.values()) {
      const id = nb.node.id
      const touches = (cond: (y: number) => boolean) =>
        layout.edges.some((e) => (e.edge.from === id && cond(e.pts[0][1])) || (e.edge.to === id && cond(e.pts[e.pts.length - 1][1])))
      const bottom = touches((y) => y > nb.cy + 1) || graph.nodes.some((b) => b.attachedTo === id)
      const top = touches((y) => y < nb.cy - 1)
      side.set(id, !bottom ? 'below' : !top ? 'above' : 'left')
    }
    return side
  }, [layout, graph])
  const kindOf = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n.kind])), [graph])
  const x0 = L.pad + L.poolStrip
  return (
    <svg
      width={layout.width * zoom}
      height={layout.height * zoom}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      className="block select-none"
      role="img"
      aria-label={`Diagram BPMN ${processName}`}
      onClick={() => onSelectNode(null)}
    >
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" className="fill-ink-2" />
        </marker>
        <marker id="arrow-accent" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" className="fill-accent" />
        </marker>
        <marker id="arrow-warn" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" className="fill-warn" />
        </marker>
        <marker id="arrow-open" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M1 1 L9 5 L1 9" fill="none" className="stroke-muted" strokeWidth="1.3" />
        </marker>
        <marker id="msg-end" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
          <path d="M1 1 L9 5 L1 9 z" className="fill-surface stroke-muted" strokeWidth="1.2" />
        </marker>
        <marker id="msg-start" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7">
          <circle cx="5" cy="5" r="3.6" className="fill-surface stroke-muted" strokeWidth="1.2" />
        </marker>
      </defs>

      {layout.pools.map((pb) => (
        <g key={pb.pool.id}>
          <rect x={pb.x} y={pb.y} width={pb.w} height={pb.h} rx={8} className="fill-paper-2 stroke-rule-2" strokeWidth={1} />
          <text x={pb.x + pb.w / 2} y={pb.y + pb.h / 2 + 5} textAnchor="middle" className="fill-ink font-display text-[14px] font-semibold">
            {pb.pool.name}
            <tspan className="fill-muted font-mono text-[10.5px] font-normal" dx={10}>
              PIHAK EKSTERNAL
            </tspan>
          </text>
        </g>
      ))}

      <rect x={layout.main.x} y={layout.main.y} width={layout.main.w} height={layout.main.h} rx={8} className="fill-surface stroke-rule-2" strokeWidth={1} />
      <text
        transform={`translate(${layout.main.x + L.poolStrip / 2 + 4} ${layout.main.y + layout.main.h / 2}) rotate(-90)`}
        textAnchor="middle"
        className="fill-ink-2 font-mono text-[10.5px] uppercase tracking-[0.06em]"
      >
        {processName}
      </text>
      <line x1={x0} y1={layout.main.y} x2={x0} y2={layout.main.y + layout.main.h} className="stroke-rule-2" />

      <AnimatePresence initial={false}>
        {layout.lanes.map((lb) => {
          const unmapped = lb.lane.score < 0
          const low = !unmapped && lb.lane.score < 0.8
          const headX = lb.x
          return (
            <motion.g key={lb.lane.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease }}>
              {lb.lane.by && <rect x={lb.x} y={lb.y} width={lb.w} height={lb.h} className="fill-accent-soft" opacity={0.45} />}
              {lb.y > layout.main.y + 0.5 && <line x1={lb.x} y1={lb.y} x2={lb.x + lb.w} y2={lb.y} className="stroke-rule-2" />}
              {!lb.leaf ? (
                <>
                  <line x1={lb.x + L.nestStrip} y1={lb.y} x2={lb.x + L.nestStrip} y2={lb.y + lb.h} className="stroke-rule" />
                  <text
                    transform={`translate(${lb.x + L.nestStrip / 2 + 4} ${lb.y + lb.h / 2}) rotate(-90)`}
                    textAnchor="middle"
                    className="fill-ink font-display text-[12px] font-semibold"
                  >
                    {lb.lane.name}
                  </text>
                </>
              ) : (
                <>
                  <line x1={layout.contentX} y1={lb.y} x2={layout.contentX} y2={lb.y + lb.h} className="stroke-rule" />
                  {(() => {
                    const name = wrap(lb.lane.name, 15).slice(0, 2)
                    const dy = (name.length - 1) * 16
                    return (
                      <>
                        <text className="fill-ink font-display text-[14px] font-semibold">
                          {name.map((l, i) => (
                            <tspan key={i} x={headX + 14} y={lb.y + 30 + i * 16}>
                              {i === 1 && wrap(lb.lane.name, 15).length > 2 ? l.slice(0, 13) + '…' : l}
                            </tspan>
                          ))}
                        </text>
                        <text x={headX + 14} y={lb.y + 48 + dy} className="fill-muted font-mono text-[10px]">
                          → {lb.lane.role.length > 19 ? lb.lane.role.slice(0, 18) + '…' : lb.lane.role}
                        </text>
                      </>
                    )
                  })()}
                  <g transform={`translate(${headX + 14} ${lb.y + 58 + (wrap(lb.lane.name, 15).length > 1 ? 16 : 0)})`}>
                    <rect width={laneTag(lb.lane, unmapped, low).length * 5.9 + 12} height={17} rx={4} className={unmapped || low ? 'fill-warn-soft' : lb.lane.by ? 'fill-ok-soft' : 'fill-accent-soft'} />
                    <text x={6} y={12} className={`font-mono text-[9.5px] ${unmapped || low ? 'fill-warn-ink' : lb.lane.by ? 'fill-ok' : 'fill-accent-strong'}`}>
                      {laneTag(lb.lane, unmapped, low)}
                    </text>
                  </g>
                </>
              )}
            </motion.g>
          )
        })}
      </AnimatePresence>

      {layout.groups.map((gg) => (
        <g key={gg.group.id} opacity={highlighting && !isLit(gg.group.refs) ? 0.35 : 1}>
          <rect x={gg.x} y={gg.y} width={gg.w} height={gg.h} rx={10} fill="none" className="stroke-ink-2" strokeWidth={1.2} strokeDasharray="8 3 2 3" />
          <text x={gg.x + 8} y={gg.y + 13} className="fill-ink-2 font-mono text-[10px] font-semibold uppercase">
            {gg.group.label}
          </text>
        </g>
      ))}

      {layout.assocs.map((ag) => (
        <path
          key={ag.assoc.id}
          d={roundedPath(ag.pts)}
          fill="none"
          className="stroke-muted"
          strokeWidth={1.1}
          strokeDasharray="2 3"
          opacity={highlighting ? 0.3 : 1}
          markerEnd={ag.assoc.kind === 'association' ? undefined : 'url(#arrow-open)'}
        />
      ))}

      <AnimatePresence>
        {layout.edges.map((eg) => {
          const toPh = kindOf.get(eg.edge.to) === 'placeholder'
          const lit = isLit(eg.edge.refs, undefined) || eg.edge.from === selectedNode || eg.edge.to === selectedNode
          const dim = highlighting && !lit
          const isNew = !!eg.edge.by
          const d = roundedPath(eg.pts)
          const [p0, p1] = eg.pts
          const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1
          const ux = (p1[0] - p0[0]) / len
          const uy = (p1[1] - p0[1]) / len
          const sx = p0[0] + ux * 9
          const sy = p0[1] + uy * 9
          return (
            <motion.g key={eg.edge.id + d} initial={{ opacity: 0 }} animate={{ opacity: dim ? 0.22 : 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
              <motion.path
                d={d}
                fill="none"
                className={toPh ? 'stroke-warn' : isNew || lit ? 'stroke-accent' : 'stroke-ink-2'}
                strokeWidth={lit ? 1.8 : 1.3}
                strokeDasharray={toPh ? '5 4' : undefined}
                markerEnd={toPh ? 'url(#arrow-warn)' : isNew || lit ? 'url(#arrow-accent)' : 'url(#arrow)'}
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.6, ease, delay: isNew ? 0.15 : 0 }}
              />
              {eg.edge.isDefault && (
                <line x1={sx - uy * 5 - ux * 3} y1={sy + ux * 5 - uy * 3} x2={sx + uy * 5 + ux * 3} y2={sy - ux * 5 + uy * 3} className="stroke-ink-2" strokeWidth={1.4} />
              )}
              {eg.edge.label && eg.labelAt && (
                <text
                  x={eg.labelAt[0]}
                  y={eg.labelAt[1]}
                  textAnchor={eg.labelAnchor}
                  className="fill-ink-2 stroke-surface font-mono text-[10.5px] font-medium [paint-order:stroke]"
                  strokeWidth={4}
                >
                  {eg.edge.label.length > 24 ? eg.edge.label.slice(0, 23) + '…' : eg.edge.label}
                </text>
              )}
            </motion.g>
          )
        })}
      </AnimatePresence>

      {layout.msgs.map((mg) => (
        <g key={mg.id} opacity={highlighting ? 0.25 : 1}>
          <path d={roundedPath(mg.pts)} fill="none" className="stroke-muted" strokeWidth={1.1} strokeDasharray="5 4" markerStart="url(#msg-start)" markerEnd="url(#msg-end)" />
          <text x={mg.labelAt[0]} y={mg.labelAt[1]} className="fill-muted stroke-surface font-mono text-[10px] [paint-order:stroke]" strokeWidth={4}>
            {mg.label}
          </text>
        </g>
      ))}

      <AnimatePresence>
        {[...layout.nodes.values()]
          .sort((a, b) => Number(a.node.kind === 'boundary') - Number(b.node.kind === 'boundary'))
          .map((nb, i) => (
            <NodeShape
              key={nb.node.id}
              nb={nb}
              index={i}
              lit={isLit(nb.node.refs, nb.node.id)}
              dim={highlighting && !isLit(nb.node.refs, nb.node.id)}
              selected={selectedNode === nb.node.id}
              side={labelSide.get(nb.node.id) ?? 'below'}
              flag={flags?.get(nb.node.id) ?? (flagged?.has(nb.node.id) ? 'perhatian' : undefined)}
              onClick={() => {
                if (nb.node.kind === 'placeholder' && nb.node.question) onSelectQuestion?.(nb.node.question)
                onSelectNode(nb.node.id)
              }}
            />
          ))}
      </AnimatePresence>
    </svg>
  )
}

function RefChips({ refs, by, x, y, alignEnd }: { refs: Ref[]; by?: string; x: number; y: number; alignEnd?: boolean }) {
  const items = by ? ['jawaban ✓'] : refs.slice(0, 3)
  const total = items.reduce((w, r) => w + r.length * 6.6 + 13, -3)
  let cx = alignEnd ? x - total : x
  return (
    <g>
      {items.map((r) => {
        const w = r.length * 6.6 + 10
        const el = (
          <g key={r} transform={`translate(${cx} ${y})`}>
            <rect width={w} height={15} rx={3.5} className={by ? 'fill-ok-soft' : 'fill-accent-soft'} />
            <text x={5} y={11} className={`font-mono text-[9.5px] font-semibold ${by ? 'fill-ok' : 'fill-accent-strong'}`}>
              {r}
            </text>
          </g>
        )
        cx += w + 3
        return el
      })}
    </g>
  )
}

/** Ikon tipe task di sudut kiri atas (mengikuti simbol BPMN 2.0). */
function TaskIcon({ type, cls }: { type: TaskType; cls: string }) {
  const p = { className: cls, strokeWidth: 1.2, fill: 'none', strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }
  switch (type) {
    case 'user':
      return (
        <g {...p}>
          <circle cx={0} cy={-3.5} r={3} />
          <path d="M -6 6 C -6 0.5 6 0.5 6 6 Z" />
        </g>
      )
    case 'manual':
      return <path {...p} d="M -6 1 L -6 -1 C -6 -2 -5 -2.5 -4 -2 L 3 -2 C 4.5 -2 4.5 0 3 0 L -1 0 M -1 0 L 5 0 C 6.5 0 6.5 2 5 2 L 0 2 M 0 2 L 4.5 2 C 6 2 6 4 4.5 4 L 0 4 M 0 4 L 3.5 4 C 5 4 5 6 3.5 6 L -3 6 C -5 6 -6 4.5 -6 3 Z" />
    case 'service':
      return (
        <g {...p}>
          <circle r={2.4} />
          <path d="M 0 -6.5 L 1.2 -4.4 L 3.6 -5.4 L 3.6 -3 L 6 -2.2 L 4.6 0 L 6 2.2 L 3.6 3 L 3.6 5.4 L 1.2 4.4 L 0 6.5 L -1.2 4.4 L -3.6 5.4 L -3.6 3 L -6 2.2 L -4.6 0 L -6 -2.2 L -3.6 -3 L -3.6 -5.4 L -1.2 -4.4 Z" />
        </g>
      )
    case 'script':
      return <path {...p} d="M -4 -6 L 5 -6 C 3 -3 7 -1 4 1 C 2 3 6 4 4 6 L -5 6 C -3 3 -7 1 -4 -1 C -2 -3 -6 -4 -4 -6 Z M -2.5 -3 L 3 -3 M -3 0 L 2.5 0 M -2.5 3 L 3 3" />
    case 'businessRule':
      return (
        <g {...p}>
          <rect x={-6.5} y={-5} width={13} height={10} />
          <path d="M -6.5 -2 L 6.5 -2 M -6.5 1.5 L 6.5 1.5 M -2.5 -2 L -2.5 5" />
          <rect x={-6.5} y={-5} width={13} height={3} className={cls.replace('stroke-', 'fill-')} />
        </g>
      )
    case 'send':
      return (
        <g>
          <rect x={-6.5} y={-4.5} width={13} height={9} className={cls.replace('stroke-', 'fill-')} />
          <path d="M -6.5 -4.5 L 0 0.5 L 6.5 -4.5" fill="none" className="stroke-surface" strokeWidth={1.2} />
        </g>
      )
    case 'receive':
      return (
        <g {...p}>
          <rect x={-6.5} y={-4.5} width={13} height={9} />
          <path d="M -6.5 -4.5 L 0 0.5 L 6.5 -4.5" />
        </g>
      )
  }
}

/** Simbol trigger di dalam lingkaran event. `filled` = throwing (end/throw). */
function EventIcon({ trigger, filled, cls }: { trigger: EventTrigger; filled: boolean; cls: string }) {
  const fillCls = filled ? cls.replace('stroke-', 'fill-') : 'fill-surface'
  const p = { className: `${cls} ${fillCls}`, strokeWidth: 1.2, strokeLinejoin: 'round' as const }
  switch (trigger) {
    case 'message':
      return (
        <g>
          <rect x={-7} y={-5} width={14} height={10} rx={1} {...p} />
          <path d="M -7 -5 L 0 1 L 7 -5" fill="none" className={filled ? 'stroke-surface' : cls} strokeWidth={1.2} />
        </g>
      )
    case 'timer':
      return (
        <g className={cls} fill="none" strokeWidth={1.2}>
          <circle r={8} className={`${cls} fill-surface`} />
          <path d="M 0 -5.5 L 0 0 L 3.5 2" strokeLinecap="round" />
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => {
            const a = (i * Math.PI) / 6
            return <line key={i} x1={Math.sin(a) * 6.6} y1={-Math.cos(a) * 6.6} x2={Math.sin(a) * 8} y2={-Math.cos(a) * 8} strokeWidth={0.8} />
          })}
        </g>
      )
    case 'error':
      return <path {...p} d="M -6 6 L -3 -6 L 1 1 L 3 -4 L 6 6 L 2 -1 L 0 4 Z" />
    case 'signal':
      return <path {...p} d="M 0 -7 L 7 5 L -7 5 Z" />
    case 'conditional':
      return (
        <g className={cls} fill="none" strokeWidth={1.1}>
          <rect x={-5} y={-6.5} width={10} height={13} className={`${cls} fill-surface`} />
          <path d="M -3 -3.5 L 3 -3.5 M -3 -0.5 L 3 -0.5 M -3 2.5 L 3 2.5" />
        </g>
      )
    case 'compensation':
      return <path {...p} d="M 0 -5 L -7 0 L 0 5 Z M 7 -5 L 0 0 L 7 5 Z" />
    case 'escalation':
      return <path {...p} d="M 0 -7 L 5.5 6 L 0 1.5 L -5.5 6 Z" />
    case 'cancel':
      return <path {...p} d="M -5 -7 L 0 -2 L 5 -7 L 7 -5 L 2 0 L 7 5 L 5 7 L 0 2 L -5 7 L -7 5 L -2 0 L -7 -5 Z" />
    case 'terminate':
      return <circle r={8} className={cls.replace('stroke-', 'fill-')} />
    case 'link':
      return <path {...p} d="M -7 -2.5 L 1 -2.5 L 1 -6 L 7 0 L 1 6 L 1 2.5 L -7 2.5 Z" />
    case 'multiple':
      return <path {...p} d="M 0 -7 L 6.7 -2.2 L 4.1 5.7 L -4.1 5.7 L -6.7 -2.2 Z" />
    case 'parallelMultiple':
      return <path className={`${cls} fill-surface`} strokeWidth={1.2} d="M -2 -7 L 2 -7 L 2 -2 L 7 -2 L 7 2 L 2 2 L 2 7 L -2 7 L -2 2 L -7 2 L -7 -2 L -2 -2 Z" />
    default:
      return null
  }
}

function ActivityMarkers({ n, y, cls }: { n: PNode; y: number; cls: string }) {
  const marks: React.ReactNode[] = []
  const p = { className: cls, strokeWidth: 1.3, fill: 'none', strokeLinecap: 'round' as const }
  if (n.marker === 'loop') marks.push(<path key="loop" {...p} d="M 3.5 3 A 5 5 0 1 0 -1 4.8 M 3.5 3 L 5.5 0.5 M 3.5 3 L 0.5 2.5" />)
  if (n.marker === 'miParallel') marks.push(<path key="mip" {...p} d="M -4 -5 L -4 5 M 0 -5 L 0 5 M 4 -5 L 4 5" strokeWidth={1.8} />)
  if (n.marker === 'miSequential') marks.push(<path key="mis" {...p} d="M -5 -4 L 5 -4 M -5 0 L 5 0 M -5 4 L 5 4" strokeWidth={1.8} />)
  if (n.compensation) marks.push(<path key="comp" className={cls} strokeWidth={1.1} fill="none" d="M 0 -4 L -6 0 L 0 4 Z M 6 -4 L 0 0 L 6 4 Z" />)
  if (n.kind === 'subProcess' && n.subType === 'adHoc') marks.push(<path key="adhoc" {...p} d="M -5 1 C -3 -3 -1 -3 0 0 C 1 3 3 3 5 -1" />)
  if (n.kind === 'subProcess' && n.subType !== 'event')
    marks.push(
      <g key="plus">
        <rect x={-6} y={-6} width={12} height={12} rx={1} className={`${cls} fill-surface`} strokeWidth={1.1} />
        <path d="M -3.5 0 L 3.5 0 M 0 -3.5 L 0 3.5" className={cls} strokeWidth={1.3} />
      </g>,
    )
  const w = 15
  return (
    <g>
      {marks.map((m, i) => (
        <g key={i} transform={`translate(${(i - (marks.length - 1) / 2) * w} ${y})`}>
          {m}
        </g>
      ))}
    </g>
  )
}

function NodeShape({
  nb,
  index,
  lit,
  dim,
  selected,
  side,
  flag,
  onClick,
}: {
  nb: NodeBox
  index: number
  lit: boolean
  dim: boolean
  selected: boolean
  side: Side
  flag?: 'melanggar' | 'perhatian'
  onClick: () => void
}) {
  const n = nb.node
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
  }, [])
  const on = lit || selected
  const stroke = on ? 'stroke-accent' : flag === 'melanggar' ? 'stroke-bad' : flag ? 'stroke-warn' : 'stroke-ink-2'
  const sw = on || flag ? 2 : 1.3
  const isNew = !!n.by
  const fill = on ? 'fill-accent-soft' : flag === 'melanggar' ? 'fill-bad-soft' : flag ? 'fill-warn-soft' : 'fill-surface'

  let body: React.ReactNode
  if (n.kind === 'task' || n.kind === 'subProcess' || n.kind === 'callActivity') {
    const lines = wrap(n.label)
    const event = n.kind === 'subProcess' && n.subType === 'event'
    const trans = n.kind === 'subProcess' && n.subType === 'transaction'
    const hasMarker = !!n.marker || n.compensation || n.kind === 'subProcess'
    const textShift = hasMarker ? -5 : 0
    body = (
      <>
        <rect
          x={-nb.hw}
          y={-nb.hh}
          width={nb.hw * 2}
          height={nb.hh * 2}
          rx={9}
          className={`${fill} ${n.kind === 'callActivity' ? (on ? 'stroke-accent' : 'stroke-ink') : stroke}`}
          strokeWidth={n.kind === 'callActivity' ? 3.4 : sw}
          strokeDasharray={event ? '4 3' : undefined}
        />
        {trans && <rect x={-nb.hw + 3} y={-nb.hh + 3} width={nb.hw * 2 - 6} height={nb.hh * 2 - 6} rx={7} fill="none" className={stroke} strokeWidth={1} />}
        {n.kind === 'task' && (
          <g transform={`translate(${-nb.hw + 11} ${-nb.hh + 11})`}>
            <TaskIcon type={n.taskType ?? 'user'} cls={stroke} />
          </g>
        )}
        {event && n.children?.nodes[0]?.trigger && (
          <g transform={`translate(${-nb.hw + 12} ${-nb.hh + 12}) scale(0.62)`}>
            <circle r={17} className={`fill-surface ${stroke}`} strokeWidth={1.6} strokeDasharray={n.children.nodes[0].interrupting === false ? '4 3' : undefined} />
            <EventIcon trigger={n.children.nodes[0].trigger} filled={false} cls={stroke} />
          </g>
        )}
        <text textAnchor="middle" className="fill-ink text-[12.5px] font-medium">
          {lines.map((l, i) => (
            <tspan key={i} x={n.kind === 'task' && lines.length === 1 ? 4 : 0} y={(i - (lines.length - 1) / 2) * 15 + 4.5 + textShift}>
              {l}
            </tspan>
          ))}
        </text>
        <ActivityMarkers n={n} y={nb.hh - 9} cls={stroke} />
        <RefChips refs={n.refs} by={n.by} x={-nb.hw + 2} y={-nb.hh - 18} />
        {n.sla && (
          <text x={nb.hw - 2} y={nb.hh + 14} textAnchor="end" className="fill-muted font-mono text-[9.5px]">
            ⏱ {n.sla}
          </text>
        )}
        {n.form?.length ? (
          <text x={-nb.hw + 2} y={nb.hh + 14} className="fill-muted font-mono text-[9.5px]">
            ▤ {n.form.length} field
          </text>
        ) : null}
      </>
    )
  } else if (isGateway(n.kind)) {
    const lx = side === 'left' ? -8 : 0
    const ly = side === 'below' ? nb.hh + 16 : side === 'above' ? -nb.hh - 9 : -nb.hh - 11
    const m = { className: stroke, strokeWidth: 2.2, strokeLinecap: 'round' as const, fill: 'none' }
    const marker =
      n.kind === 'xor' ? (
        <path {...m} d="M -7 -7 L 7 7 M 7 -7 L -7 7" />
      ) : n.kind === 'or' ? (
        <circle {...m} r={8} strokeWidth={2.4} />
      ) : n.kind === 'and' ? (
        <path {...m} d="M 0 -9 L 0 9 M -9 0 L 9 0" strokeWidth={2.6} />
      ) : n.kind === 'complex' ? (
        <path {...m} d="M 0 -9 L 0 9 M -9 0 L 9 0 M -6.4 -6.4 L 6.4 6.4 M 6.4 -6.4 L -6.4 6.4" strokeWidth={2.2} />
      ) : (
        <g className={stroke} fill="none" strokeWidth={1.1}>
          <circle r={9} />
          <circle r={7} />
          <path d="M 0 -4.6 L 4.4 -1.4 L 2.7 3.7 L -2.7 3.7 L -4.4 -1.4 Z" />
        </g>
      )
    body = (
      <>
        <rect x={-16} y={-16} width={32} height={32} rx={3} transform="rotate(45)" className={`${fill} ${stroke}`} strokeWidth={sw} />
        {marker}
        {n.label && (
          <text x={lx} y={ly} textAnchor={side === 'left' ? 'end' : 'middle'} className="fill-ink stroke-surface text-[12px] font-semibold [paint-order:stroke]" strokeWidth={4}>
            {n.label}
          </text>
        )}
        {side === 'left' ? <RefChips refs={n.refs} by={n.by} x={nb.hw + 4} y={nb.hh - 11} /> : <RefChips refs={n.refs} by={n.by} x={-nb.hw - 6} y={-nb.hh - 6} alignEnd />}
      </>
    )
  } else if (n.kind === 'placeholder') {
    body = (
      <>
        <motion.rect
          x={-nb.hw - 5}
          y={-nb.hh - 5}
          width={nb.hw * 2 + 10}
          height={nb.hh * 2 + 10}
          rx={12}
          fill="none"
          className="stroke-warn"
          strokeWidth={1}
          animate={{ opacity: [0.15, 0.7, 0.15] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
        />
        <rect x={-nb.hw} y={-nb.hh} width={nb.hw * 2} height={nb.hh * 2} rx={9} className="fill-warn-soft stroke-warn" strokeWidth={1.4} strokeDasharray="5 4" />
        <text x={-nb.hw + 12} y={6} className="fill-warn-ink font-display text-[18px] font-bold">
          ?
        </text>
        <text x={-nb.hw + 30} y={1} className="fill-warn-ink text-[12px] font-semibold">
          {n.label.length > 14 ? n.label.slice(0, 13) + '…' : n.label}
        </text>
        <text x={-nb.hw + 30} y={15} className="fill-warn-ink font-mono text-[9.5px]">
          PERLU JAWABAN
        </text>
      </>
    )
  } else if (n.kind === 'dataObject') {
    const w = nb.hw
    const h = nb.hh
    body = (
      <>
        <path d={`M ${-w} ${-h} L ${w - 9} ${-h} L ${w} ${-h + 9} L ${w} ${h} L ${-w} ${h} Z M ${w - 9} ${-h} L ${w - 9} ${-h + 9} L ${w} ${-h + 9}`} className={`${fill} ${stroke}`} strokeWidth={sw} strokeLinejoin="round" />
        {n.dataIo && (
          <path
            d="M -5 -2 L 0 -2 L 0 -5 L 5 0 L 0 5 L 0 2 L -5 2 Z"
            transform={`translate(${-w + 8} ${-h + 9})`}
            className={n.dataIo === 'output' ? stroke.replace('stroke-', 'fill-') : `fill-surface ${stroke}`}
            strokeWidth={1}
          />
        )}
        {n.isCollection && <path d="M -4 -4 L -4 4 M 0 -4 L 0 4 M 4 -4 L 4 4" transform={`translate(0 ${h - 7})`} className={stroke} strokeWidth={1.4} />}
        <text textAnchor="middle" y={h + 13} className="fill-ink-2 stroke-surface text-[10.5px] font-medium [paint-order:stroke]" strokeWidth={4}>
          {wrap(n.label, 20).map((l, i) => (
            <tspan key={i} x={0} dy={i ? 12 : 0}>
              {l}
            </tspan>
          ))}
        </text>
        {n.dataState && (
          <text textAnchor="middle" y={h + 13 + wrap(n.label, 20).length * 12} className="fill-muted font-mono text-[9.5px]">
            [{n.dataState}]
          </text>
        )}
      </>
    )
  } else if (n.kind === 'dataStore') {
    const w = nb.hw
    const h = nb.hh
    body = (
      <>
        <path d={`M ${-w} ${-h + 6} L ${-w} ${h - 6} A ${w} 6 0 0 0 ${w} ${h - 6} L ${w} ${-h + 6}`} className={`${fill} ${stroke}`} strokeWidth={sw} />
        <ellipse cx={0} cy={-h + 6} rx={w} ry={6} className={`${fill} ${stroke}`} strokeWidth={sw} />
        <path d={`M ${-w} ${-h + 11} A ${w} 6 0 0 0 ${w} ${-h + 11} M ${-w} ${-h + 16} A ${w} 6 0 0 0 ${w} ${-h + 16}`} fill="none" className={stroke} strokeWidth={1} />
        <text textAnchor="middle" y={h + 13} className="fill-ink-2 stroke-surface text-[10.5px] font-medium [paint-order:stroke]" strokeWidth={4}>
          {wrap(n.label, 20).map((l, i) => (
            <tspan key={i} x={0} dy={i ? 12 : 0}>
              {l}
            </tspan>
          ))}
        </text>
      </>
    )
  } else if (n.kind === 'annotation') {
    const lines = wrap(n.label, 24).slice(0, 3)
    body = (
      <>
        <rect x={-nb.hw} y={-nb.hh} width={nb.hw * 2} height={nb.hh * 2} fill="transparent" />
        <path d={`M ${-nb.hw + 12} ${-nb.hh} L ${-nb.hw} ${-nb.hh} L ${-nb.hw} ${nb.hh} L ${-nb.hw + 12} ${nb.hh}`} fill="none" className={stroke} strokeWidth={sw} />
        <text className="fill-ink-2 text-[10.5px]">
          {lines.map((l, i) => (
            <tspan key={i} x={-nb.hw + 7} y={(i - (lines.length - 1) / 2) * 12.5 + 4}>
              {l}
            </tspan>
          ))}
        </text>
      </>
    )
  } else {
    // Event: start, end, catch, throw, boundary
    if (side === 'left') side = 'above'
    const below = side === 'below' && n.kind !== 'boundary'
    const ly = below ? nb.hh + 16 : -nb.hh - 9
    const lines = wrap(n.label, 16)
    const dashed = (n.kind === 'boundary' || n.kind === 'start') && n.interrupting === false
    const throwing = n.kind === 'end' || n.kind === 'throw'
    const double = n.kind === 'catch' || n.kind === 'throw' || n.kind === 'boundary'
    const lx = n.kind === 'boundary' ? nb.hw + 4 : 0
    body = (
      <>
        <circle r={17} className={`${fill} ${n.kind === 'end' ? (on ? 'stroke-accent' : 'stroke-ink') : stroke}`} strokeWidth={n.kind === 'end' ? 3.4 : sw} strokeDasharray={dashed ? '4 3' : undefined} />
        {double && <circle r={13.5} fill="none" className={stroke} strokeWidth={1.2} strokeDasharray={dashed ? '4 3' : undefined} />}
        {n.trigger && n.trigger !== 'none' && (
          <g transform={n.kind === 'end' || n.trigger === 'timer' ? 'scale(0.95)' : undefined}>
            <EventIcon trigger={n.trigger} filled={throwing} cls={n.kind === 'end' ? (on ? 'stroke-accent' : 'stroke-ink') : stroke} />
          </g>
        )}
        <text
          textAnchor={n.kind === 'boundary' ? 'start' : 'middle'}
          className="fill-ink-2 stroke-surface text-[11px] font-medium [paint-order:stroke]"
          strokeWidth={4}
        >
          {lines.map((l, i) =>
            n.kind === 'boundary' ? (
              <tspan key={i} x={lx} y={nb.hh + 2 + i * 13}>
                {l}
              </tspan>
            ) : (
              <tspan key={i} x={0} y={below ? ly + i * 13 : ly - (lines.length - 1 - i) * 13}>
                {l}
              </tspan>
            ),
          )}
        </text>
        {n.kind !== 'boundary' && <RefChips refs={n.refs} by={n.by} x={nb.hw + 4} y={below ? -nb.hh - 4 : nb.hh - 11} />}
      </>
    )
  }

  return (
    <motion.g
      initial={{ opacity: 0, x: nb.cx, y: nb.cy + 8, scale: 0.92 }}
      animate={{ opacity: dim ? 0.28 : 1, x: nb.cx, y: nb.cy, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ duration: mounted.current ? 0.3 : 0.5, ease, delay: mounted.current ? 0 : isNew ? 0.1 : Math.min(index * 0.04, 0.5) }}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className="cursor-pointer"
      role="button"
      aria-label={`${kindLabel(n)}: ${n.label}${flag ? ` (kepatuhan: ${flag === 'melanggar' ? 'melanggar' : 'perlu perhatian'})` : ''}`}
    >
      {isNew && <motion.circle r={46} className="fill-accent" initial={{ opacity: 0.25, scale: 0.4 }} animate={{ opacity: 0, scale: 1.6 }} transition={{ duration: 1.1, ease }} />}
      {body}
      {flag && (
        <g transform={`translate(${nb.hw - 2} ${-nb.hh + 2})`}>
          <circle r={8.5} className={`${flag === 'melanggar' ? 'fill-bad' : 'fill-warn'} stroke-surface`} strokeWidth={2} />
          <text y={3.8} textAnchor="middle" className="fill-surface font-mono text-[11px] font-bold">
            !
          </text>
        </g>
      )}
    </motion.g>
  )
}

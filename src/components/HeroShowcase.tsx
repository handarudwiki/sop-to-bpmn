import { motion, useScroll, useTransform } from 'motion/react'
import { CheckCircle2, CircleCheck, Lock, Package, Scale, ShieldAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import Diagram from './Diagram'
import { DEMO_ORG } from '../data/alurkerja'
import { scenarios } from '../data/scenarios'
import { runControls } from '../lib/controls'
import { buildGraph } from '../lib/graph'
import { layoutGraph } from '@shared/layout'
import { preflight } from '../lib/preflight'
import { branchCoverage, testPaths } from '../lib/testcases'

const s = scenarios.find((x) => x.id === 'sop-ap')!
const graph = buildGraph(s, Object.fromEntries(s.questions.map((q) => [q.id, q.options[0].id])))
const layout = layoutGraph(graph)
const findings = runControls(s, graph)
const flagged = new Set(findings.flatMap((f) => f.nodes))
const contractErrors = preflight(s, graph, DEMO_ORG).filter((i) => i.level === 'error').length
const paths = testPaths(graph)
const coverage = branchCoverage(graph, paths)
const pdp = findings.find((f) => f.checker === 'pdp')
const noop = () => {}

const GATES = [
  { label: 'Kontrak AlurKerja', detail: contractErrors ? `${contractErrors} masalah` : 'Lolos', ok: !contractErrors },
  { label: 'Logika alur', detail: 'Semua jalur berakhir', ok: true },
  { label: 'Kendali', detail: findings.length ? `${findings.length} perlu keputusan` : 'Tidak ada temuan', ok: !findings.length },
  { label: 'Skenario uji', detail: `${paths.length} jalur · ${coverage}%`, ok: true },
]

export default function HeroShowcase() {
  const wrap = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(0)
  const [zoom, setZoom] = useState(0.6)

  const { scrollYProgress } = useScroll({ target: wrap, offset: ['start end', 'start 0.35'] })
  const rotateX = useTransform(scrollYProgress, [0, 1], [14, 0])
  const scale = useTransform(scrollYProgress, [0, 1], [0.95, 1])

  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % s.segments.length), 2600)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setZoom(Math.max(0.5, Math.min(0.7, el.clientWidth / layout.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const seg = s.segments[i]
  const active = useMemo(() => new Set([seg.id]), [seg.id])
  const derived = graph.nodes.filter((n) => n.refs.includes(seg.id))

  return (
    <div ref={wrap} className="relative mx-auto max-w-[1180px] [perspective:1800px]">
      <motion.div style={{ rotateX, scale, transformOrigin: 'center top' }} className="relative">
        <div className="overflow-hidden rounded-[22px] border border-rule bg-surface text-left shadow-float">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-3">
            <div className="flex items-center gap-3">
              <span className="text-[14px] font-semibold text-ink">{s.processName}</span>
              <span className="mono-label hidden rounded-full bg-paper-2 px-2.5 py-1 text-muted sm:inline">tabel SOP AP</span>
            </div>
            <span className="flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-[12px] font-medium text-accent-ink">
              <Package size={13} aria-hidden="true" /> Paket bukti
            </span>
          </div>

          <ol className="hidden flex-wrap items-center gap-2 border-b border-rule bg-paper/60 px-5 py-2.5 md:flex" aria-label="Gerbang">
            {GATES.map((g) => (
              <li key={g.label} className="flex items-center gap-2 rounded-[10px] border border-rule bg-surface py-1.5 pr-3 pl-1.5">
                <span className={`flex h-6 w-6 items-center justify-center rounded-full ${g.ok ? 'bg-ok-soft' : 'bg-warn-soft'}`}>
                  {g.ok ? <CircleCheck size={13} className="text-ok" aria-hidden="true" /> : <ShieldAlert size={13} className="text-warn-ink" aria-hidden="true" />}
                </span>
                <span className="text-[12px] leading-tight">
                  <span className="block font-semibold text-ink">{g.label}</span>
                  <span className={g.ok ? 'text-ok' : 'text-warn-ink'}>{g.detail}</span>
                </span>
              </li>
            ))}
          </ol>

          <div className="grid grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)]">
            <ol className="hidden space-y-1 border-r border-rule bg-paper p-3 md:block">
              {s.segments.map((x, k) => (
                <li
                  key={x.id}
                  className={`rounded-[10px] border px-3 py-2 transition-colors duration-300 ${k === i ? 'border-accent-line bg-accent-soft' : 'border-transparent'}`}
                >
                  <span className={`font-mono text-[10.5px] font-semibold ${k === i ? 'text-accent-strong' : 'text-faint'}`}>{x.id}</span>
                  <span className={`mt-0.5 block text-[12px] leading-snug ${k === i ? 'text-ink' : 'text-muted'}`}>{x.text}</span>
                </li>
              ))}
            </ol>
            <div ref={box} className="relative flex items-center overflow-hidden bg-paper [mask-image:linear-gradient(to_right,black_78%,transparent)]" aria-hidden="true">
              <Diagram graph={graph} layout={layout} processName={s.processName} activeRefs={active} selectedNode={null} onSelectNode={noop} zoom={zoom} flagged={flagged} />
            </div>
          </div>
        </div>

        <div className="float-slow pointer-events-none absolute right-6 -bottom-7 hidden rounded-[14px] border border-rule bg-surface/95 px-4 py-3 shadow-lift backdrop-blur-md sm:block md:right-16">
          <p className="mono-label text-muted">jejak sumber</p>
          <p className="mt-1 text-[13px] text-ink">
            <span className="font-mono font-semibold text-accent-strong">{seg.id}</span> → {derived.length} elemen BPMN
          </p>
        </div>

        {pdp && (
          <div className="float-slower absolute top-[30%] -right-6 hidden w-[290px] rounded-[16px] border border-warn/70 bg-surface/95 p-4 text-left shadow-float backdrop-blur-md lg:block">
            <div className="flex items-center gap-1.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-warn-soft">
                <Lock size={12} className="text-warn-ink" aria-hidden="true" />
              </span>
              <span className="rounded-[4px] bg-warn-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-warn-ink">DATA PRIBADI · MINIMISASI</span>
            </div>
            <p className="mt-2 text-[13.5px] leading-snug font-semibold text-ink">{pdp.title}</p>
            <p className="mt-1.5 flex items-start gap-1.5 text-[11.5px] leading-snug text-muted">
              <Scale size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
              {pdp.basis[0].reg} · {pdp.basis[0].pasal}
            </p>
            <div className="mt-3 space-y-1.5 text-[12px]">
              <span className="flex items-center justify-between rounded-[9px] border border-accent bg-accent-soft px-2.5 py-1.5 font-medium text-accent-strong">
                {pdp.options[0].label}
                <span className="rounded-[4px] bg-ok-soft px-1 font-mono text-[9.5px] text-ok">DISARANKAN</span>
              </span>
              <span className="block rounded-[9px] border border-rule-2 px-2.5 py-1.5 text-ink-2">{pdp.options[1].label}</span>
            </div>
          </div>
        )}

        <div className="float-slower absolute -bottom-5 left-6 hidden items-center gap-2 rounded-full border border-rule bg-surface/95 px-4 py-2 text-[12.5px] text-ink shadow-lift backdrop-blur-md md:left-[20%] md:flex">
          <CheckCircle2 size={15} className="text-ok" aria-hidden="true" />
          Lolos linter Studio · deploy TEST berhasil (uji lokal)
        </div>
      </motion.div>
    </div>
  )
}

// Pakai: npx tsx eval/bench.mts --variant v1|v2|v3 [--runs 2] [--cases kredit,sop-ap,cuti]
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const FF = path.resolve(import.meta.dirname, '..')
process.chdir(FF)
process.loadEnvFile('.env.local') // sebelum server/llm.ts dimuat: konfigurasinya dibaca saat modul dimuat

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`)
  return i > 0 ? process.argv[i + 1] : d
}
const variant = arg('variant', 'v1')
const runs = Number(arg('runs', '2'))

const { CASES } = await import('./cases.ts')
const { ingestText } = await import('../server/ingest.ts')
const llm = await import('../server/llm.ts')
const { compileDraft } = await import('../server/compile.ts')
const { toBpmnXml } = await import('../shared/bpmn.ts')
const { lintXml } = await import('../server/lint/index.ts')

const wanted = arg('cases', CASES.map((c) => c.id).join(',')).split(',')
const cases = CASES.filter((c) => wanted.includes(c.id))
const opts = (llm as Record<string, unknown>)[`PIPELINE_${variant.toUpperCase()}`]
if (variant !== 'v1' && !opts) throw new Error(`Preset PIPELINE_${variant.toUpperCase()} belum ada di server/llm.ts`)

type El = { kind: string; id: string; actorId?: string; sourceRefs?: string[]; flow?: El[]; branches?: { path?: El[] }[]; boundaryEvents?: { path?: El[] }[] }
const walk = (els: El[] = [], out: El[] = []) => {
  for (const e of els) {
    out.push(e)
    walk(e.flow, out)
    e.branches?.forEach((b) => walk(b.path, out))
    e.boundaryEvents?.forEach((b) => walk(b.path, out))
  }
  return out
}
const lc = (s?: string) => (s ?? '').toLowerCase().replace(/\s+/g, ' ').trim()

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
mkdirSync('eval/results', { recursive: true })
const file = `eval/results/${variant}-${stamp}.json`
const results: Record<string, unknown>[] = []

for (const c of cases) {
  for (let run = 1; run <= runs; run++) {
    Object.assign(llm.llmStats, { calls: 0, promptTokens: 0, completionTokens: 0, ms: 0, outputs: [] })
    const ing = ingestText(c.text, c.fileName)
    const t0 = Date.now()
    const r: Record<string, unknown> = { variant, case: c.id, run, model: llm.currentModel() }
    try {
      const noop = () => {}
      const out = await (llm.extractDraft as Function)(ing, [], noop, undefined, {}, opts)
      r.tDiagram = (Date.now() - t0) / 1000
      let draft = out.draft
      let errors: string[] = out.errors
      if (out.artifactsPending && (llm as Record<string, unknown>).extractArtifacts) {
        const art = await (llm as any).extractArtifacts(ing, [], out, noop, undefined, {}, opts)
        draft = art.draft
        errors = art.errors
      }
      r.tTotal = (Date.now() - t0) / 1000
      const els = walk([draft.start, ...draft.flow] as El[])
      const actors = new Map<string, { name: string; orgRole?: string; external?: boolean }>(draft.actors.map((a: any) => [a.id, a]))
      const internal = draft.actors.filter((a: any) => !a.external).map((a: any) => lc(`${a.name} ${a.orgRole ?? ''}`))
      const tasks = els.filter((e) => ['task', 'subProcess', 'callActivity'].includes(e.kind))
      let laneHits = 0
      let laneTotal = 0
      if (c.laneByRef)
        for (const t of tasks) {
          const ref = t.sourceRefs?.find((x) => c.laneByRef![x])
          if (!ref) continue
          laneTotal++
          const a = actors.get(t.actorId ?? '')
          if (a && lc(`${a.name} ${a.orgRole ?? ''}`).includes(c.laneByRef[ref])) laneHits++
        }
      const qText = lc(draft.questions.map((q: any) => `${q.text} ${q.why} ${(q.options ?? []).map((o: any) => `${o.label} ${o.hint}`).join(' ')}`).join(' '))
      const { graph } = compileDraft(draft, {}, [])
      const flow = graph.nodes.filter((n: any) => n.kind !== 'placeholder')
      const xml = toBpmnXml({ id: c.id, processName: draft.name, segments: ing.segments, questions: draft.questions }, graph)
      const lint = await lintXml(xml)
      Object.assign(r, {
        ok: true,
        attempts: out.attempts,
        valid: errors.length === 0,
        errors: errors.slice(0, 5),
        lintErrors: lint.filter((i: any) => i.severity === 'error').length,
        tracePct: Math.round((100 * flow.filter((n: any) => n.refs?.length || n.by).length) / Math.max(1, flow.length)),
        laneAccPct: laneTotal ? Math.round((100 * laneHits) / laneTotal) : null,
        actorsFoundPct: c.actors.length ? Math.round((100 * c.actors.filter((k) => internal.some((n: string) => n.includes(k))).length) / c.actors.length) : null,
        tasks: tasks.length,
        gateways: els.filter((e) => e.kind === 'gateway').length,
        gatewaysOk: els.filter((e) => e.kind === 'gateway').length >= c.minGateways,
        questions: draft.questions.length,
        gapsCaughtPct: Math.round((100 * c.gaps.filter((g) => g.some((k) => qText.includes(k))).length) / c.gaps.length),
        dataObjects: draft.dataObjects?.length ?? 0,
        messages: draft.messages?.length ?? 0,
      })
    } catch (e) {
      Object.assign(r, { ok: false, error: e instanceof Error ? e.message : String(e), tTotal: (Date.now() - t0) / 1000 })
    }
    Object.assign(r, {
      calls: llm.llmStats.calls,
      promptTokens: llm.llmStats.promptTokens,
      completionTokens: llm.llmStats.completionTokens,
      llmSeconds: Math.round(llm.llmStats.ms / 100) / 10,
      outputChars: llm.llmStats.outputs.map((o) => o.length),
      nullCount: llm.llmStats.outputs.reduce((n, o) => n + (o.match(/null/g)?.length ?? 0), 0),
    })
    results.push(r)
    writeFileSync(file, JSON.stringify({ variant, runs, results, outputs: undefined }, null, 1))
    console.log(`[${variant}] ${c.id} #${run}: ${r.ok ? `${r.tTotal}s · ${r.calls} panggilan · ${r.completionTokens} tok · valid ${r.valid} · lint ${r.lintErrors} · trace ${r.tracePct}% · lane ${r.laneAccPct ?? '-'}% · aktor ${r.actorsFoundPct}% · gw ${r.gateways} · gap ${r.gapsCaughtPct}%` : `GAGAL ${r.error}`}`)
  }
}

const mean = (xs: number[]) => (xs.length ? Math.round((10 * xs.reduce((a, b) => a + b, 0)) / xs.length) / 10 : null)
console.log(`\nRingkasan ${variant} (${runs} run per kasus) → ${file}`)
for (const c of cases) {
  const rs = results.filter((r) => r.case === c.id && r.ok)
  const pick = (k: string) => rs.map((r) => Number(r[k] ?? NaN)).filter((x) => !Number.isNaN(x))
  console.log(
    `${c.id.padEnd(7)} ok ${rs.length}/${runs} · waktu ${mean(pick('tTotal'))}s (diagram ${mean(pick('tDiagram'))}s) · token keluar ${mean(pick('completionTokens'))} · valid ${rs.filter((r) => r.valid).length}/${rs.length} · lint ${mean(pick('lintErrors'))} · trace ${mean(pick('tracePct'))}% · lane ${mean(pick('laneAccPct')) ?? '-'}% · aktor ${mean(pick('actorsFoundPct'))}% · gateway ok ${rs.filter((r) => r.gatewaysOk).length}/${rs.length} · celah ${mean(pick('gapsCaughtPct'))}%`,
  )
}

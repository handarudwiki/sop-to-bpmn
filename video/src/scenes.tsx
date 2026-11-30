// Adegan video demo. Setiap adegan menerima `dur` (frame) dari durasi narasinya, jadi animasi mengikuti suara.
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion'
import { LINT_RULES } from '../../shared/lint'
import draftJson from './data/draft.json'
import { demo, type DemoNode, type Finding } from './data'
import { Diagram } from './Diagram'
import { C, FONT, SHADOW } from './theme'
import { Backdrop, Badge, Card, Check, Fade, Kicker, Rise, Spinner, Title, useProgress } from './ui'

type SceneProps = { dur: number }
const PAD = 96

const byQuestion = (q: string) => demo.done.graph.nodes.filter((n) => n.by === q).map((n) => n.id)
const placeholders = demo.open.graph.nodes.filter((n) => n.kind === 'placeholder').map((n) => n.id)
const doneErrors = demo.done.lint.filter((i) => i.severity === 'error')
const openIssues = demo.open.lint

// ── 0. Pembuka ──

export function Intro({ dur }: SceneProps) {
  const reveal = useProgress(Math.round(dur * 0.25), Math.round(dur * 0.55))
  return (
    <AbsoluteFill>
      <Backdrop dark />
      <AbsoluteFill style={{ padding: PAD, justifyContent: 'center' }}>
        <Kicker n="FlowForge" label="SOP → BPMN untuk AlurKerja" dark />
        <div style={{ height: 28 }} />
        <Title dark size={104} at={6}>
          Dari dokumen SOP
          <br />
          ke proses digital.
        </Title>
        <Rise at={18}>
          <p style={{ fontFamily: FONT.sans, fontSize: 34, color: C.onGraphite2, maxWidth: 1000, lineHeight: 1.4, marginTop: 34 }}>
            Draf BPMN yang siap diimpor ke AlurKerja Studio: lane per jabatan, form, kondisi gateway, dan jejak ke kalimat sumber.
          </p>
        </Rise>
      </AbsoluteFill>
      <div style={{ position: 'absolute', right: 70, bottom: 120, opacity: reveal, transform: `translateY(${(1 - reveal) * 30}px)` }}>
        <Card style={{ padding: 20, background: C.surface, boxShadow: SHADOW.float }}>
          <Diagram layout={demo.done.layout} processName={demo.processName} width={820} height={330} reveal={reveal} showActorNames={false} />
        </Card>
      </div>
    </AbsoluteFill>
  )
}

// ── 1. Dokumen SOP ──

export function Document({ dur }: SceneProps) {
  const step = Math.max(10, Math.round((dur * 0.6) / demo.segments.length))
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill style={{ padding: PAD, flexDirection: 'row', gap: 80, alignItems: 'center' }}>
        <div style={{ width: 640 }}>
          <Kicker n="01" label="Dokumen SOP" />
          <div style={{ height: 22 }} />
          <Title>SOP apa adanya, tanpa perlu ditulis ulang.</Title>
          <Rise at={14}>
            <p style={{ fontFamily: FONT.sans, fontSize: 28, lineHeight: 1.45, color: C.ink2, marginTop: 30 }}>
              Word, PDF, tabel SOP AP, atau teks tempel. Setiap kalimat diberi nomor supaya setiap elemen diagram bisa ditelusuri ke sumbernya.
            </p>
          </Rise>
        </div>
        <Rise at={6} style={{ flex: 1 }}>
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '20px 28px', borderBottom: `1.5px solid ${C.rule}`, background: C.paper2 }}>
              <DocIcon />
              <span style={{ fontFamily: FONT.mono, fontSize: 22, color: C.ink }}>{demo.fileName}</span>
              <span style={{ marginLeft: 'auto' }}>
                <Badge tone="muted">{demo.segments.length} kalimat</Badge>
              </span>
            </div>
            <div style={{ padding: '26px 30px', display: 'flex', flexDirection: 'column', gap: 18 }}>
              {demo.segments.map((s, i) => (
                <Rise key={s.id} at={16 + i * step} dist={14}>
                  <div style={{ display: 'flex', gap: 18, alignItems: 'baseline' }}>
                    <Badge>{s.id}</Badge>
                    <span style={{ fontFamily: FONT.sans, fontSize: 30, lineHeight: 1.35, color: C.ink }}>{s.text}</span>
                  </div>
                </Rise>
              ))}
            </div>
          </Card>
        </Rise>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

function DocIcon() {
  return (
    <svg width={30} height={36} viewBox="0 0 30 36">
      <path d="M2 2H20L28 10V34H2Z" fill={C.surface} stroke={C.accent} strokeWidth={2} />
      <path d="M20 2V10H28" fill="none" stroke={C.accent} strokeWidth={2} />
      <path d="M8 18H22M8 24H22M8 30H16" stroke={C.accentLine} strokeWidth={2} />
    </svg>
  )
}

// ── 2. Ekstraksi & validasi ──

const PIPE = () => {
  const ex = demo.stages.find((s) => s.stage === 'Ekstraksi proses')
  const art = demo.stages.find((s) => s.stage === 'Data & artifact')
  const roles = demo.actors.filter((a) => !a.external && a.orgRole && a.orgRole !== a.name)
  return [
    { t: 'Membaca dokumen', d: `${demo.segments.length} kalimat bernomor S1–S${demo.segments.length}` },
    { t: 'Ekstraksi proses · Gemini', d: 'IR JSON: aktor, alur, kondisi, pertanyaan' },
    { t: 'Validasi struktur', d: ex ? `${ex.detail} · lolos validator` : 'lolos validator' },
    { t: 'Data & artifact', d: art?.detail ?? 'data object & message flow' },
    { t: 'Pemetaan jabatan', d: roles.map((a) => `${a.name} → ${a.orgRole}`).join(' · ') || 'nama aktor = jabatan' },
    { t: 'Kompilasi BPMN', d: 'BPMN 2.0 + DI + namespace AlurKerja (kode, bukan LLM)' },
    { t: 'BPMN Linter', d: `${LINT_RULES.filter((r) => r.active).length} aturan aktif bpmn.id/rules` },
  ]
}

export function Pipeline({ dur }: SceneProps) {
  const f = useCurrentFrame()
  const stages = PIPE()
  const step = Math.round((dur * 0.72) / stages.length)
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill style={{ padding: PAD, flexDirection: 'row', gap: 70 }}>
        <div style={{ flex: 1.15 }}>
          <Kicker n="02" label="Ekstraksi & validasi" />
          <div style={{ height: 22 }} />
          <Title size={68}>AI menulis struktur. Kode menulis BPMN.</Title>
          <div style={{ marginTop: 46, display: 'flex', flexDirection: 'column', gap: 22 }}>
            {stages.map((s, i) => {
              const start = 10 + i * step
              const done = f > start + step * 0.8
              return (
                <Fade key={s.t} at={start - 4} dur={8}>
                  <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
                    {done ? <Check at={Math.round(start + step * 0.8)} /> : f > start ? <Spinner /> : <span style={{ width: 30, height: 30, borderRadius: 15, border: `2px solid ${C.rule2}` }} />}
                    <div>
                      <div style={{ fontFamily: FONT.sans, fontSize: 30, fontWeight: 600, color: C.ink }}>{s.t}</div>
                      <div style={{ fontFamily: FONT.mono, fontSize: 19, color: C.muted, marginTop: 3 }}>{s.d}</div>
                    </div>
                  </div>
                </Fade>
              )
            })}
          </div>
        </div>
        <Rise at={Math.round(step * 1.5)} style={{ flex: 1, alignSelf: 'center' }}>
          <div style={{ background: C.graphite, borderRadius: 22, padding: '30px 34px', boxShadow: SHADOW.float }}>
            <div style={{ fontFamily: FONT.mono, fontSize: 18, color: C.onGraphite2, marginBottom: 16 }}>IR (ditulis Gemini) → divalidasi kode</div>
            <pre style={{ margin: 0, fontFamily: FONT.mono, fontSize: 21, lineHeight: 1.55, color: C.onGraphite, whiteSpace: 'pre-wrap' }}>
              {irSnippet()}
            </pre>
          </div>
        </Rise>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

/** Potongan gateway pertama dari IR asli keluaran Gemini (draft.json), diringkas untuk layar. */
function irSnippet() {
  type El = { kind: string; name?: string; gatewayType?: string; flow?: El[]; branches?: { label: string; condition?: unknown; isDefault?: boolean | null; next?: string | null; path?: El[]; sourceRefs: string[] }[] }
  const walk = (els: El[]): El[] => els.flatMap((e) => [e, ...walk(e.flow ?? []), ...(e.branches ?? []).flatMap((b) => walk(b.path ?? []))])
  const gw = walk((draftJson as unknown as { draft: { flow: El[] } }).draft.flow).find((e) => e.kind === 'gateway')
  if (!gw) return ''
  const branch = (b: NonNullable<El['branches']>[number]) => {
    const c = b.condition as { field: string; op: string; value: unknown } | undefined
    return [
      `    { "label": "${b.label}",`,
      c ? `      "condition": { "field": "${c.field}",\n        "op": "${c.op}", "value": ${JSON.stringify(c.value)} },` : '      "isDefault": true,',
      b.next ? `      "next": "${b.next}",` : `      "path": [ …${b.path?.length ?? 0} langkah ],`,
      `      "sourceRefs": ${JSON.stringify(b.sourceRefs)} }`,
    ].join('\n')
  }
  return ['{', '  "kind": "gateway",', `  "name": "${gw.name}",`, `  "gatewayType": "${gw.gatewayType}",`, '  "branches": [', (gw.branches ?? []).map(branch).join(',\n'), '  ]', '}'].join('\n')
}

// ── 3. Diagram + traceability ──

export function DiagramScene({ dur }: SceneProps) {
  const reveal = useProgress(8, Math.round(dur * 0.4))
  const trace = demo.done.graph.nodes.find((n) => n.kind === 'task' && n.refs.length && !n.by) as DemoNode | undefined
  const traceAt = Math.round(dur * 0.62)
  const tp = useProgress(traceAt, 14)
  const seg = trace && demo.segments.find((s) => s.id === trace.refs[0])
  const mapped = demo.actors.filter((a) => !a.external && a.orgRole && a.orgRole !== a.name)
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill style={{ padding: `${PAD - 20}px ${PAD}px` }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <div>
            <Kicker n="03" label="Diagram BPMN" />
            <div style={{ height: 18 }} />
            <Title size={64}>Lane per jabatan, pihak luar sebagai pool.</Title>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-end' }}>
            {mapped.map((a, i) => (
              <Rise key={a.id} at={Math.round(dur * 0.3) + i * 8}>
                <Badge>
                  {a.name} → {a.orgRole}
                </Badge>
              </Rise>
            ))}
            {trace && seg && (
              <div style={{ opacity: tp, transform: `translateY(${(1 - tp) * 12}px)`, background: C.graphite, color: C.onGraphite, borderRadius: 14, padding: '10px 16px', boxShadow: SHADOW.lift, display: 'flex', gap: 12, alignItems: 'center' }}>
                <span style={{ fontFamily: FONT.mono, fontSize: 16, color: C.onGraphite2 }}>"{trace.label}" ←</span>
                <Badge>{seg.id}</Badge>
                <span style={{ fontFamily: FONT.sans, fontSize: 20 }}>{seg.text}</span>
              </div>
            )}
          </div>
        </div>
        <Card style={{ marginTop: 34, padding: 26, flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Diagram layout={demo.done.layout} processName={demo.processName} width={1660} height={640} reveal={reveal} highlight={tp > 0 && trace ? [trace.id] : []} />
        </Card>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

// ── 4. Pertanyaan, bukan karangan ──

export function Questions({ dur }: SceneProps) {
  const f = useCurrentFrame()
  const switchAt = Math.round(dur * 0.66)
  const answerAt = (i: number) => Math.round(dur * (0.42 + i * 0.1))
  const swap = interpolate(f, [switchAt, switchAt + 16], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const added = demo.questions.flatMap((q) => byQuestion(q.id))
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill style={{ padding: `${PAD - 20}px ${PAD}px`, flexDirection: 'row', gap: 50 }}>
        <div style={{ width: 620, display: 'flex', flexDirection: 'column' }}>
          <Kicker n="04" label="Celah jadi pertanyaan" />
          <div style={{ height: 18 }} />
          <Title size={62}>Yang tidak ada di SOP tidak dikarang.</Title>
          <div style={{ marginTop: 34, display: 'flex', flexDirection: 'column', gap: 20 }}>
            {demo.questions.map((q, qi) => (
              <Rise key={q.id} at={Math.round(dur * 0.16) + qi * 14}>
                <Card style={{ padding: '20px 24px' }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
                    <Badge tone="warn">Pertanyaan {qi + 1}</Badge>
                    <span style={{ fontFamily: FONT.mono, fontSize: 16, color: C.muted }}>dasar: {q.refs.join(', ')}</span>
                  </div>
                  <div style={{ fontFamily: FONT.sans, fontSize: 23, fontWeight: 600, lineHeight: 1.3, color: C.ink }}>{q.text}</div>
                  <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {q.options.map((o) => {
                      const chosen = demo.answered[q.id] === o.id
                      const on = chosen && f > answerAt(qi)
                      return (
                        <div key={o.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '8px 12px', borderRadius: 10, border: `1.5px solid ${on ? C.accent : C.rule}`, background: on ? C.accentSoft : C.surface }}>
                          <span style={{ width: 18, height: 18, borderRadius: 9, border: `2px solid ${on ? C.accent : C.rule2}`, background: on ? C.accent : 'transparent', flexShrink: 0 }} />
                          <span style={{ fontFamily: FONT.sans, fontSize: 20, color: C.ink }}>{o.label}</span>
                        </div>
                      )
                    })}
                  </div>
                </Card>
              </Rise>
            ))}
          </div>
        </div>
        <Card style={{ flex: 1, padding: 22, position: 'relative', alignSelf: 'center', height: 760, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ position: 'absolute', opacity: 1 - swap }}>
            <Diagram layout={demo.open.layout} processName={demo.processName} width={1040} height={700} highlight={placeholders} tint={Object.fromEntries(placeholders.map((p) => [p, C.warn]))} showActorNames={false} />
          </div>
          <div style={{ position: 'absolute', opacity: swap }}>
            <Diagram layout={demo.done.layout} processName={demo.processName} width={1040} height={700} highlight={added} tint={Object.fromEntries(added.map((p) => [p, C.ok]))} showActorNames={false} />
          </div>
          <div style={{ position: 'absolute', top: 18, right: 22 }}>
            {swap < 0.5 ? <Badge tone="warn">{placeholders.length} titik belum dijelaskan SOP</Badge> : <Badge tone="ok">dikompilasi ulang · {added.length} elemen dari jawaban</Badge>}
          </div>
        </Card>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

// ── 5. BPMN Linter ──

export function Linter({ dur }: SceneProps) {
  const f = useCurrentFrame()
  const active = LINT_RULES.filter((r) => r.active)
  const scroll = interpolate(f, [0, dur], [0, -1700])
  const verdictAt = Math.round(dur * 0.55)
  const vp = useProgress(verdictAt, 16)
  const warns = demo.done.lint.filter((i) => i.severity === 'warn')
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill style={{ padding: PAD, flexDirection: 'row', gap: 70 }}>
        <div style={{ flex: 1 }}>
          <Kicker n="05" label="BPMN Linter" />
          <div style={{ height: 22 }} />
          <Title size={68}>Dicek dengan aturan yang sama seperti Studio.</Title>
          <Rise at={14}>
            <div style={{ display: 'flex', gap: 26, marginTop: 40, alignItems: 'baseline' }}>
              <span style={{ fontFamily: FONT.serif, fontSize: 170, lineHeight: 0.9, color: C.accentStrong }}>{LINT_RULES.length}</span>
              <span style={{ fontFamily: FONT.sans, fontSize: 30, color: C.ink2, lineHeight: 1.35 }}>
                aturan dari bpmn.id/rules
                <br />
                <span style={{ color: C.muted, fontSize: 24 }}>
                  26 bawaan bpmnlint · 25 plugin AlurKerja · {active.length} aktif
                </span>
              </span>
            </div>
          </Rise>
          <div style={{ marginTop: 40, opacity: vp, transform: `translateY(${(1 - vp) * 20}px)`, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Card style={{ padding: '18px 24px', display: 'flex', gap: 16, alignItems: 'center', background: C.warnSoft, border: `1.5px solid ${C.warn}` }}>
              <Badge tone="warn">Sebelum dijawab</Badge>
              <span style={{ fontFamily: FONT.sans, fontSize: 24, color: C.warnInk }}>{openIssues.length} temuan: jalan buntu di titik pertanyaan</span>
            </Card>
            <Card style={{ padding: '18px 24px', display: 'flex', gap: 16, alignItems: 'center', background: doneErrors.length ? C.badSoft : C.okSoft, border: `1.5px solid ${doneErrors.length ? C.bad : C.ok}` }}>
              <Check at={verdictAt + 8} color={doneErrors.length ? C.bad : C.ok} />
              <span style={{ fontFamily: FONT.sans, fontSize: 26, fontWeight: 600, color: C.ink }}>
                {doneErrors.length ? `${doneErrors.length} error setelah dijawab` : 'Setelah dijawab: 0 error'}
                {warns.length > 0 && <span style={{ fontWeight: 400, color: C.muted }}> · {warns.length} saran</span>}
              </span>
            </Card>
          </div>
        </div>
        <div style={{ width: 640, position: 'relative', overflow: 'hidden', borderRadius: 22, background: C.graphite, boxShadow: SHADOW.float }}>
          <div style={{ transform: `translateY(${scroll}px)`, padding: '26px 30px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[...LINT_RULES, ...LINT_RULES].map((r, i) => {
              const hit = demo.done.lint.some((x) => x.rule === r.id)
              return (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 14, opacity: r.active ? 1 : 0.4 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 5, background: !r.active ? C.onGraphite2 : hit ? C.warn : C.ok, flexShrink: 0 }} />
                  <span style={{ fontFamily: FONT.mono, fontSize: 20, color: C.onGraphite }}>{r.id}</span>
                  <span style={{ marginLeft: 'auto', fontFamily: FONT.mono, fontSize: 15, color: r.severity === 'error' ? 'oklch(75% 0.12 25)' : 'oklch(80% 0.1 80)' }}>
                    {r.active ? r.severity : 'off'}
                  </span>
                </div>
              )
            })}
          </div>
          <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(${C.graphite}, transparent 14%, transparent 86%, ${C.graphite})` }} />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

// ── 6. Form AlurKerja ──

const condFields = new Set(demo.done.graph.edges.filter((e) => e.cond).map((e) => e.cond!.field))
const formTask =
  demo.done.graph.nodes.find((n) => n.kind === 'task' && n.form?.some((x) => !x.readonly && condFields.has(x.name)) && n.form?.some((x) => x.readonly)) ??
  demo.done.graph.nodes.find((n) => n.form?.length)
const decisionField = formTask?.form?.find((x) => !x.readonly && condFields.has(x.name))

function xmlSnippets() {
  const conds = [...demo.xml.matchAll(/<bpmn:conditionExpression[^>]*>([^<]*)<\/bpmn:conditionExpression>/g)].map((m) => m[1])
  const cond = conds.find((c) => decisionField && c.startsWith(`\${${decisionField.name}`)) ?? conds[0] ?? ''
  const ut = new RegExp(`<bpmn:userTask id="${formTask?.id}"[^>]*>`).exec(demo.xml)?.[0] ?? ''
  const attrs = ut
    .replace(/alurkerja:form="([^"]{0,70})[^"]*"/, 'alurkerja:form="$1…"')
    .replace(/^<bpmn:userTask /, '')
    .replace(/>$/, '')
    .split(/ (?=[a-zA-Z:]+=")/)
  return { cond, attrs }
}

export function Forms({ dur }: SceneProps) {
  const { cond, attrs } = xmlSnippets()
  const all = formTask?.form ?? []
  const ro = all.filter((x) => x.readonly)
  const fields = [...ro.slice(0, 3), ...all.filter((x) => !x.readonly)]
  const hidden = ro.length - Math.min(3, ro.length)
  const condValue = /=="([^"]*)"/.exec(xmlSnippets().cond)?.[1]
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill style={{ padding: PAD, flexDirection: 'row', gap: 60 }}>
        <div style={{ width: 760 }}>
          <Kicker n="06" label="Form AlurKerja" />
          <div style={{ height: 22 }} />
          <Title size={64}>Form dengan format yang sama dengan Studio.</Title>
          <Rise at={10} style={{ marginTop: 34 }}>
            <Card style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '18px 26px', borderBottom: `1.5px solid ${C.rule}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontFamily: FONT.sans, fontSize: 26, fontWeight: 600, color: C.ink }}>{formTask?.label}</span>
                <span style={{ fontFamily: FONT.mono, fontSize: 17, color: C.muted }}>user task</span>
              </div>
              <div style={{ padding: '20px 26px', display: 'flex', flexDirection: 'column', gap: 18 }}>
                {fields.map((fl, i) => (
                  <Rise key={fl.name} at={Math.round(dur * 0.18) + i * 10} dist={12}>
                    <div style={{ opacity: fl.readonly ? 0.72 : 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
                        <span style={{ fontFamily: FONT.sans, fontSize: 22, fontWeight: 500, color: C.ink, display: 'flex', gap: 8, alignItems: 'center' }}>
                          {fl.readonly && <Lock />}
                          {fl.label}
                          {fl.required && !fl.readonly && <span style={{ color: C.accent }}>*</span>}
                        </span>
                        <span style={{ fontFamily: FONT.mono, fontSize: 15, color: C.faint }}>{fl.readonly ? 'read-only · dari langkah sebelumnya' : fl.type}</span>
                      </div>
                      {fl.options?.length ? (
                        <div style={{ display: 'flex', gap: 10 }}>
                          {fl.options.map((o, k) => (
                            <span key={o} style={{ padding: '8px 16px', borderRadius: 10, border: `1.5px solid ${pick(fl, o, k, condValue) ? C.accent : C.rule2}`, background: pick(fl, o, k, condValue) ? C.accentSoft : C.surface, fontFamily: FONT.sans, fontSize: 19, color: C.ink2 }}>
                              {o.replace(/_/g, ' ')}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div style={{ height: 44, borderRadius: 10, border: `1.5px solid ${C.rule2}`, background: C.surface }} />
                      )}
                      <div style={{ fontFamily: FONT.mono, fontSize: 15, color: fl === decisionField ? C.accentStrong : C.muted, marginTop: 6 }}>
                        name: {fl.name}
                        {fl === decisionField && ' · dipakai kondisi gateway'}
                      </div>
                    </div>
                  </Rise>
                ))}
                {hidden > 0 && <div style={{ fontFamily: FONT.mono, fontSize: 16, color: C.muted }}>+{hidden} field read-only lainnya</div>}
              </div>
            </Card>
          </Rise>
        </div>
        <Rise at={Math.round(dur * 0.45)} style={{ flex: 1, alignSelf: 'center' }}>
          <div style={{ background: C.graphite, borderRadius: 22, padding: '30px 34px', boxShadow: SHADOW.float, fontFamily: FONT.mono, fontSize: 20, lineHeight: 1.6, color: C.onGraphite }}>
            <div style={{ color: C.onGraphite2, marginBottom: 14 }}>pengajuan-kredit.bpmn</div>
            <div>
              <span style={{ color: 'oklch(78% 0.12 268)' }}>&lt;bpmn:userTask</span>
            </div>
            {attrs.slice(0, 6).map((a) => (
              <div key={a} style={{ paddingLeft: 28, wordBreak: 'break-all' }}>
                <span style={{ color: a.startsWith('alurkerja') || a.startsWith('userAssignment') ? 'oklch(82% 0.13 160)' : C.onGraphite }}>{a}</span>
              </div>
            ))}
            <div style={{ color: 'oklch(78% 0.12 268)' }}>&gt;</div>
            <div style={{ height: 22 }} />
            <div style={{ color: C.onGraphite2 }}>&lt;!-- kondisi gateway = nama field form --&gt;</div>
            <div>
              <span style={{ color: 'oklch(78% 0.12 268)' }}>&lt;bpmn:conditionExpression&gt;</span>
              <span style={{ color: 'oklch(85% 0.12 80)' }}>{cond}</span>
            </div>
          </div>
        </Rise>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

/** Opsi yang tampil terpilih: nilai kondisi untuk field keputusan, opsi pertama untuk field lain. */
function pick(fl: NonNullable<DemoNode['form']>[number], o: string, k: number, condValue?: string) {
  return !fl.readonly && (fl === decisionField ? o === condValue : k === 0)
}

function Lock() {
  return (
    <svg width={18} height={20} viewBox="0 0 18 20">
      <rect x={2} y={9} width={14} height={10} rx={2} fill={C.muted} />
      <path d="M5 9V6a4 4 0 0 1 8 0v3" fill="none" stroke={C.muted} strokeWidth={2} />
    </svg>
  )
}

// ── 7. Inspector ──

const KIND: Record<Finding['kind'], { label: string; tone: 'accent' | 'warn' | 'muted' | 'bad' }> = {
  redundan: { label: 'Redundan', tone: 'accent' },
  tidak_efisien: { label: 'Tidak efisien', tone: 'warn' },
  ambigu: { label: 'Ambigu', tone: 'muted' },
  celah: { label: 'Celah', tone: 'bad' },
}

export function Inspector({ dur }: SceneProps) {
  const r = demo.inspector
  const m = r.metrics
  const tiles = [
    ['Aktivitas', m.activities],
    ['Serah terima', m.handoffs],
    ['Persetujuan', m.approvals],
    ['Loop perbaikan', m.reworkLoops],
    ['SLA tercatat', `${m.slaCoverage}%`],
  ] as const
  const findings = r.findings.slice(0, 4)
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill style={{ padding: `${PAD - 10}px ${PAD}px` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 40 }}>
          <div>
            <Kicker n="07" label="Gap & Redundancy Inspector" />
            <div style={{ height: 18 }} />
            <Title size={62}>Jangan mendigitalkan proses yang buruk.</Title>
          </div>
          <Rise at={12}>
            <div style={{ display: 'flex', gap: 34 }}>
              {tiles.map(([k, v]) => (
                <div key={k}>
                  <div style={{ fontFamily: FONT.mono, fontSize: 16, letterSpacing: 1, textTransform: 'uppercase', color: C.muted }}>{k}</div>
                  <div style={{ fontFamily: FONT.serif, fontSize: 58, lineHeight: 1, color: k === 'SLA tercatat' && m.slaCoverage < 100 ? C.warnInk : C.ink }}>{v}</div>
                </div>
              ))}
            </div>
          </Rise>
        </div>
        <div style={{ marginTop: 40, display: 'grid', gridTemplateColumns: findings.length > 2 ? '1fr 1fr' : '1fr', gap: 22 }}>
          {findings.map((fd, i) => (
            <Rise key={fd.id} at={Math.round(dur * 0.25) + i * Math.round(dur * 0.12)}>
              <Card style={{ padding: '22px 26px', height: '100%', boxSizing: 'border-box' }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Badge tone={KIND[fd.kind].tone}>{KIND[fd.kind].label}</Badge>
                  <Badge tone={fd.impact === 'tinggi' ? 'bad' : fd.impact === 'sedang' ? 'warn' : 'muted'}>dampak {fd.impact}</Badge>
                  <span style={{ fontFamily: FONT.mono, fontSize: 15, color: C.muted }}>{fd.origin === 'ai' ? 'ditemukan Inspector Agent' : 'detektor sistem · dikonfirmasi agent'}</span>
                </div>
                <div style={{ fontFamily: FONT.sans, fontSize: 27, fontWeight: 600, lineHeight: 1.25, color: C.ink, marginTop: 14 }}>{fd.title}</div>
                <div style={{ marginTop: 14, padding: '12px 16px', borderRadius: 12, background: C.accentSoft, border: `1.5px solid ${C.accentLine}` }}>
                  <div style={{ fontFamily: FONT.mono, fontSize: 14, color: C.accentStrong, letterSpacing: 1 }}>SARAN</div>
                  <div style={{ fontFamily: FONT.sans, fontSize: 20, lineHeight: 1.4, color: C.ink, marginTop: 4 }}>{clip(fd.suggestion, 190)}</div>
                </div>
              </Card>
            </Rise>
          ))}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}…` : s)

// ── 8. Penutup ──

export function Outro({ dur }: SceneProps) {
  const steps = ['Ekspor .bpmn', 'Upload di AlurKerja Studio', 'Deploy ke Testing / Live']
  const step = Math.round((dur * 0.4) / steps.length)
  return (
    <AbsoluteFill>
      <Backdrop dark />
      <AbsoluteFill style={{ padding: PAD, justifyContent: 'center' }}>
        <div style={{ display: 'flex', gap: 26, alignItems: 'center', marginBottom: 80 }}>
          {steps.map((s, i) => (
            <Rise key={s} at={8 + i * step} style={{ display: 'flex', alignItems: 'center', gap: 26 }}>
              <div style={{ display: 'flex', gap: 14, alignItems: 'center', background: C.graphite2, border: `1.5px solid oklch(31% 0.035 270)`, borderRadius: 16, padding: '18px 26px' }}>
                <Check at={14 + i * step} />
                <span style={{ fontFamily: FONT.sans, fontSize: 30, color: C.onGraphite }}>{s}</span>
              </div>
              {i < steps.length - 1 && <span style={{ fontFamily: FONT.sans, fontSize: 34, color: C.onGraphite2 }}>→</span>}
            </Rise>
          ))}
        </div>
        <Title dark size={150} at={Math.round(dur * 0.45)}>
          FlowForge
        </Title>
        <Rise at={Math.round(dur * 0.55)}>
          <p style={{ fontFamily: FONT.sans, fontSize: 36, color: C.onGraphite2, marginTop: 20 }}>Dari dokumen SOP ke proses digital yang lebih ramping, dalam hitungan menit.</p>
        </Rise>
        <Fade at={Math.round(dur * 0.65)}>
          <p style={{ fontFamily: FONT.mono, fontSize: 19, color: 'oklch(60% 0.02 266)', marginTop: 60 }}>
            Seluruh diagram, temuan linter, form, dan temuan Inspector di video ini adalah keluaran asli pipeline pada {demo.fileName}.
          </p>
        </Fade>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

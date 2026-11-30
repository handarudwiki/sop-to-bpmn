import type { ComponentType } from 'react'
import { AbsoluteFill, Audio, getInputProps, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion'
import { voice } from './data'
import { NARRATION } from './narration'
import { DiagramScene, Document, Forms, Inspector, Intro, Linter, Outro, Pipeline, Questions } from './scenes'
import { C, FONT, FPS } from './theme'

const SCENES: Record<string, ComponentType<{ dur: number }>> = {
  intro: Intro,
  document: Document,
  pipeline: Pipeline,
  diagram: DiagramScene,
  questions: Questions,
  linter: Linter,
  forms: Forms,
  inspector: Inspector,
  outro: Outro,
}

/** Jeda sebelum suara mulai dan sesudah suara selesai di setiap adegan. */
const LEAD = Math.round(0.5 * FPS)
const TAIL = Math.round(0.9 * FPS)

export const TIMELINE = (() => {
  let from = 0
  return NARRATION.map((n) => {
    const sec = voice.durations[n.id] ?? Math.max(6, n.text.split(/\s+/).length / 2.4)
    const dur = LEAD + Math.ceil(sec * FPS) + TAIL
    const item = { ...n, from, dur, speech: Math.ceil(sec * FPS) }
    from += dur
    return item
  })
})()

export const TOTAL_FRAMES = TIMELINE.reduce((s, x) => s + x.dur, 0)

/** `--props='{"silent":true}'`: render frame tanpa audio (audio digabung terpisah oleh scripts/encode.swift). */
const SILENT = (getInputProps() as { silent?: boolean }).silent === true

export function Demo() {
  return (
    <AbsoluteFill style={{ background: C.paper }}>
      {TIMELINE.map((t) => {
        const Scene = SCENES[t.id]
        return (
          <Sequence key={t.id} from={t.from} durationInFrames={t.dur} name={t.id}>
            <SceneFrame dur={t.dur}>
              <Scene dur={t.dur} />
            </SceneFrame>
            {!SILENT && voice.durations[t.id] !== undefined && (
              <Sequence from={LEAD} name={`suara ${t.id}`}>
                <Audio src={staticFile(`audio/${t.id}.wav`)} />
              </Sequence>
            )}
            <Subtitles text={t.text} start={LEAD} speech={t.speech} />
          </Sequence>
        )
      })}
    </AbsoluteFill>
  )
}

/** Fade masuk/keluar singkat di setiap adegan. */
function SceneFrame({ dur, children }: { dur: number; children: React.ReactNode }) {
  const f = useCurrentFrame()
  const opacity = interpolate(f, [0, 10, dur - 8, dur], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>
}

/** Subtitle per kalimat; waktu tiap kalimat sebanding dengan panjang teksnya. */
function Subtitles({ text, start, speech }: { text: string; start: number; speech: number }) {
  const f = useCurrentFrame() - start
  if (f < 0 || f > speech + 10) return null
  const sentences = text.match(/[^.!?:]+[.!?:]+(\s|$)|[^.!?:]+$/g)?.map((s) => s.trim()) ?? [text]
  const total = sentences.reduce((s, x) => s + x.length, 0)
  let acc = 0
  let current = sentences[sentences.length - 1]
  for (const s of sentences) {
    acc += s.length
    if (f <= (acc / total) * speech) {
      current = s
      break
    }
  }
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 34, pointerEvents: 'none' }}>
      <div
        style={{
          maxWidth: 1500,
          background: 'oklch(18.5% 0.03 270 / 0.86)',
          color: C.onGraphite,
          fontFamily: FONT.sans,
          fontSize: 30,
          lineHeight: 1.35,
          padding: '12px 26px',
          borderRadius: 14,
          textAlign: 'center',
        }}
      >
        {current}
      </div>
    </AbsoluteFill>
  )
}

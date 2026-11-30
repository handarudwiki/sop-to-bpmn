// Primitif animasi dan UI yang dipakai semua adegan. Semua gerak berbasis frame (deterministik saat render).
import type { CSSProperties, ReactNode } from 'react'
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { C, FONT, SHADOW } from './theme'

const EASE = Easing.bezier(0.16, 1, 0.3, 1)

/** 0 → 1 mulai `start` frame selama `dur` frame, dengan ease-out seperti UI aplikasi. */
export function useProgress(start: number, dur = 18) {
  const f = useCurrentFrame()
  return interpolate(f, [start, start + dur], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: EASE })
}

export function useSpring(start: number, damping = 18) {
  const f = useCurrentFrame()
  const { fps } = useVideoConfig()
  return spring({ frame: f - start, fps, config: { damping, mass: 0.7 } })
}

/** Muncul dari bawah sambil memudar. */
export function Rise({ at = 0, dist = 24, dur = 20, children, style }: { at?: number; dist?: number; dur?: number; children: ReactNode; style?: CSSProperties }) {
  const p = useProgress(at, dur)
  return <div style={{ opacity: p, transform: `translateY(${(1 - p) * dist}px)`, ...style }}>{children}</div>
}

export function Fade({ at = 0, dur = 15, children, style }: { at?: number; dur?: number; children: ReactNode; style?: CSSProperties }) {
  const p = useProgress(at, dur)
  return <div style={{ opacity: p, ...style }}>{children}</div>
}

/** Latar kertas dengan cahaya lembut, sama dengan hero aplikasi. */
export function Backdrop({ dark = false }: { dark?: boolean }) {
  const f = useCurrentFrame()
  const drift = Math.sin(f / 90) * 40
  return (
    <AbsoluteFill style={{ background: dark ? C.graphite : C.paper, overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          width: 1100,
          height: 1100,
          left: -300 + drift,
          top: -520,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${dark ? 'oklch(40% 0.12 280 / 0.45)' : C.glowLilac} 0%, transparent 65%)`,
          opacity: dark ? 0.7 : 0.35,
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: 1000,
          height: 1000,
          right: -260 - drift,
          bottom: -560,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${dark ? 'oklch(45% 0.1 230 / 0.4)' : C.glowSky} 0%, transparent 65%)`,
          opacity: dark ? 0.6 : 0.4,
        }}
      />
    </AbsoluteFill>
  )
}

/** Label kecil monospace di atas judul adegan, mis. "02 · Ekstraksi". */
export function Kicker({ n, label, at = 0, dark = false }: { n: string; label: string; at?: number; dark?: boolean }) {
  return (
    <Rise at={at}>
      <div style={{ fontFamily: FONT.mono, fontSize: 22, letterSpacing: 3, textTransform: 'uppercase', color: dark ? C.onGraphite2 : C.accentStrong }}>
        {n} · {label}
      </div>
    </Rise>
  )
}

export function Title({ children, at = 4, size = 76, dark = false, style }: { children: ReactNode; at?: number; size?: number; dark?: boolean; style?: CSSProperties }) {
  return (
    <Rise at={at} dist={30}>
      <h1 style={{ margin: 0, fontFamily: FONT.serif, fontWeight: 400, fontSize: size, lineHeight: 1.02, letterSpacing: -0.5, color: dark ? C.onGraphite : C.ink, ...style }}>{children}</h1>
    </Rise>
  )
}

export function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div style={{ background: C.surface, border: `1.5px solid ${C.rule}`, borderRadius: 22, boxShadow: SHADOW.lift, ...style }}>{children}</div>
}

export function Badge({ children, tone = 'accent', style }: { children: ReactNode; tone?: 'accent' | 'ok' | 'warn' | 'bad' | 'muted'; style?: CSSProperties }) {
  const t = {
    accent: [C.accentSoft, C.accentStrong],
    ok: [C.okSoft, C.ok],
    warn: [C.warnSoft, C.warnInk],
    bad: [C.badSoft, C.badInk],
    muted: [C.paper2, C.ink2],
  }[tone]
  return (
    <span style={{ display: 'inline-block', background: t[0], color: t[1], fontFamily: FONT.mono, fontSize: 18, fontWeight: 600, padding: '5px 12px', borderRadius: 8, ...style }}>{children}</span>
  )
}

/** Tanda centang yang tergambar (untuk daftar tahap). */
export function Check({ at, size = 30, color = C.ok }: { at: number; size?: number; color?: string }) {
  const p = useProgress(at, 14)
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ flexShrink: 0 }}>
      <circle cx={12} cy={12} r={11} fill={color} opacity={p} />
      <path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="white" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={16} strokeDashoffset={16 * (1 - p)} />
    </svg>
  )
}

export function Spinner({ size = 30 }: { size?: number }) {
  const f = useCurrentFrame()
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ transform: `rotate(${f * 12}deg)`, flexShrink: 0 }}>
      <circle cx={12} cy={12} r={9} fill="none" stroke={C.rule2} strokeWidth={2.5} />
      <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke={C.accent} strokeWidth={2.5} strokeLinecap="round" />
    </svg>
  )
}

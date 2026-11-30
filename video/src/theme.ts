// Token visual disalin dari src/index.css aplikasi supaya video terlihat seperti produknya.
import { loadFont as loadGeist } from '@remotion/google-fonts/Geist'
import { loadFont as loadGeistMono } from '@remotion/google-fonts/GeistMono'
import { loadFont as loadSerif } from '@remotion/google-fonts/InstrumentSerif'

const geist = loadGeist('normal', { weights: ['400', '500', '600'], subsets: ['latin'] })
const mono = loadGeistMono('normal', { weights: ['400', '500', '600'], subsets: ['latin'] })
const serif = loadSerif('normal', { weights: ['400'], subsets: ['latin'] })

export const FONT = {
  sans: `${geist.fontFamily}, system-ui, sans-serif`,
  mono: `${mono.fontFamily}, ui-monospace, monospace`,
  serif: `${serif.fontFamily}, Georgia, serif`,
}

export const C = {
  paper: 'oklch(98.9% 0.003 265)',
  paper2: 'oklch(96.9% 0.006 265)',
  surface: 'oklch(99.8% 0.002 265)',
  ink: 'oklch(21% 0.03 268)',
  ink2: 'oklch(36% 0.025 266)',
  muted: 'oklch(53% 0.02 266)',
  faint: 'oklch(70% 0.014 266)',
  rule: 'oklch(92.6% 0.006 265)',
  rule2: 'oklch(87% 0.01 265)',
  accent: 'oklch(54% 0.2 268)',
  accentStrong: 'oklch(46% 0.2 270)',
  accentSoft: 'oklch(95.6% 0.026 268)',
  accentLine: 'oklch(78% 0.1 268)',
  graphite: 'oklch(18.5% 0.03 270)',
  graphite2: 'oklch(23% 0.035 270)',
  onGraphite: 'oklch(95.5% 0.008 265)',
  onGraphite2: 'oklch(74% 0.02 266)',
  warn: 'oklch(70% 0.14 65)',
  warnInk: 'oklch(47% 0.11 55)',
  warnSoft: 'oklch(97% 0.03 80)',
  ok: 'oklch(57% 0.13 160)',
  okSoft: 'oklch(96.5% 0.03 160)',
  bad: 'oklch(58% 0.19 25)',
  badInk: 'oklch(45% 0.16 25)',
  badSoft: 'oklch(96.5% 0.025 25)',
  glowLilac: 'oklch(82% 0.11 300)',
  glowSky: 'oklch(87% 0.08 225)',
}

export const SHADOW = {
  soft: '0 1px 2px oklch(21% 0.03 268 / 0.04), 0 6px 16px -6px oklch(21% 0.03 268 / 0.07)',
  lift: '0 1px 2px oklch(21% 0.03 268 / 0.05), 0 16px 40px -16px oklch(25% 0.08 268 / 0.2)',
  float: '0 2px 6px oklch(21% 0.03 268 / 0.05), 0 40px 80px -28px oklch(30% 0.12 268 / 0.32)',
}

export const FPS = 30
export const W = 1920
export const H = 1080

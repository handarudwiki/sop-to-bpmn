export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (!n) return [0, 1]
  const p = k / n
  const d = 1 + (z * z) / n
  const c = (p + (z * z) / (2 * n)) / d
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d
  return [Math.max(0, c - h), Math.min(1, c + h)]
}

export const rate = (k: number, n: number) => {
  const [lo, hi] = wilson(k, n)
  const pct = (x: number) => `${Math.round(x * 100)}%`
  return `${k}/${n} (${pct(n ? k / n : 0)}, IK95% ${pct(lo)}–${pct(hi)})`
}

export { suggestRole as fallbackRole } from '../src/lib/controls/jabatan'

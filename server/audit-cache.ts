import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

type Status = 'running' | 'done' | 'error'
type Progress = (stage: string, status: Status, detail?: string) => void
interface Job {
  done: Promise<unknown>
  stages: Map<string, { status: Status; detail?: string }>
  listeners: Set<Progress>
  abort: AbortController
}

const jobs = new Map<string, Job>()

export const cacheKey = (...parts: string[]) => createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 40)

// Satu pemeriksaan untuk semua tab yang meminta isi yang sama; dibatalkan bila tidak ada lagi yang menunggu (LLM hanya satu slot).
export async function sharedRun<T>(
  dir: string,
  key: string,
  run: (p: Progress, signal: AbortSignal) => Promise<T>,
  keep: (r: T) => boolean,
  onStage: Progress,
  client?: AbortSignal,
): Promise<T> {
  const file = path.join(dir, `${key}.json`)
  if (!jobs.has(key) && existsSync(file)) {
    try {
      return JSON.parse(await readFile(file, 'utf8')) as T
    } catch {
      /* berkas rusak: hitung ulang */
    }
  }
  let job = jobs.get(key)
  if (!job) {
    const j: Job = { done: Promise.resolve(), stages: new Map(), listeners: new Set(), abort: new AbortController() }
    j.done = run((stage, status, detail) => {
      j.stages.set(stage, { status, detail })
      for (const l of j.listeners) l(stage, status, detail)
    }, j.abort.signal)
      .then(async (r) => {
        if (keep(r)) await mkdir(dir, { recursive: true }).then(() => writeFile(file, JSON.stringify(r)))
        return r
      })
      .finally(() => jobs.get(key) === j && jobs.delete(key))
    j.done.catch(() => {})
    jobs.set(key, j)
    job = j
  }
  const j = job
  for (const [stage, s] of j.stages) onStage(stage, s.status, s.detail)
  j.listeners.add(onStage)
  const leave = () => {
    j.listeners.delete(onStage)
    if (!j.listeners.size) {
      j.abort.abort()
      if (jobs.get(key) === j) jobs.delete(key)
    }
  }
  try {
    if (!client) return (await j.done) as T
    if (client.aborted) throw new Error('Dibatalkan oleh klien.')
    return (await Promise.race([
      j.done,
      new Promise<never>((_, reject) => client.addEventListener('abort', () => reject(new Error('Dibatalkan oleh klien.')), { once: true })),
    ])) as T
  } finally {
    leave()
  }
}

import { useSyncExternalStore } from 'react'
import type { Scenario } from '@shared/types'
import type { RealRun } from '../components/workspace/ProcessingStep'
import { compile, completeArtifacts, extract, ingestFile, type PdfSection } from './api'

export interface BatchItem {
  id: string
  title: string
  fileName: string
  range: string
  status: 'antre' | 'proses' | 'selesai' | 'gagal'
  error?: string
  seconds?: number
  run?: RealRun
}

let items: BatchItem[] = []
const jobs = new Map<string, { file: File; orgRoles: string[] }>()
const listeners = new Set<() => void>()
const update = (next: BatchItem[]) => {
  items = next
  listeners.forEach((l) => l())
}

export const batchItems = () => items

export const useBatch = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), batchItems)

export const batchRun = (id: string) => items.find((i) => i.id === id)?.run

let running = false
let seq = 0

export async function runBatch(file: File, sections: PdfSection[], orgRoles: string[]) {
  const added = sections.map((s): BatchItem => ({ id: `batch-${++seq}`, title: s.title, fileName: file.name, range: `${s.from}-${s.to}`, status: 'antre' }))
  for (const a of added) jobs.set(a.id, { file, orgRoles })
  update([...items, ...added])
  if (running) return
  running = true
  try {
    for (let next = items.find((x) => x.status === 'antre'); next; next = items.find((x) => x.status === 'antre')) {
      const { id, range } = next
      const job = jobs.get(id)!
      const set = (patch: Partial<BatchItem>) => update(items.map((x) => (x.id === id ? { ...x, ...patch } : x)))
      const t0 = Date.now()
      const seconds = () => Math.round((Date.now() - t0) / 1000)
      set({ status: 'proses' })
      try {
        let x = await extract(await ingestFile(job.file, undefined, range), job.orgRoles, () => {})
        if (x.artifactsPending) {
          const r = await completeArtifacts(x)
          x = { ...x, draft: r.draft, errors: r.errors, artifactsPending: false }
        }
        const { graph } = await compile(x, {})
        const scenario: Scenario = { ...x, summary: `${x.segments.length} segmen · ${x.model}`, graph }
        set({ status: 'selesai', run: { scenario, extraction: x }, seconds: seconds() })
      } catch (e) {
        set({ status: 'gagal', error: e instanceof Error ? e.message : String(e), seconds: seconds() })
      }
      jobs.delete(id)
    }
  } finally {
    running = false
  }
}

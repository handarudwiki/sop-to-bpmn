// Kontrak HTTP antara frontend dan backend (/api/*).
import type { ProcessDraft } from './ir'
import type { LintIssue } from './lint'
import type { DocKind, Graph, Question, Segment } from './types'

export interface IngestResult {
  fileName: string
  kind: DocKind
  kindLabel: string
  title: string
  identity: { label: string; value: string }[]
  /** Teks dokumen yang tidak dinomori (judul, tujuan, catatan). Dipakai sebagai konteks, tidak bisa dirujuk. */
  context: string
  segments: Segment[]
  log: { stage: string; detail: string }[]
}

export interface ExtractRequest {
  ingest: IngestResult
  orgRoles: string[]
}

export interface Extraction {
  id: string
  title: string
  processName: string
  fileName: string
  kind: DocKind
  kindLabel: string
  identity: { label: string; value: string }[]
  segments: Segment[]
  orgRoles: string[]
  draft: ProcessDraft
  questions: Question[]
  model: string
  attempts: number
  /** Error validasi yang masih tersisa setelah batas retry. Kosong berarti lolos. */
  errors: string[]
  log: { stage: string; detail: string }[]
  context?: string
  flow?: { wire: unknown; text: string }
  artifactsPending?: boolean
}

export type ExtractEvent =
  | { type: 'stage'; stage: string; status: 'running' | 'done' | 'error'; detail?: string }
  | { type: 'result'; extraction: Extraction }
  | { type: 'error'; message: string }

export type Answers = Record<string, string> // questionId -> optionId

export interface CompileRequest {
  extraction: Pick<Extraction, 'id' | 'processName' | 'segments' | 'draft' | 'orgRoles'>
  answers: Answers
}

export interface CompileResult {
  graph: Graph
  xml: string
  warnings: string[]
  /** Temuan BPMN Linter (aturan bpmn.id/rules) atas XML hasil kompilasi. */
  lint: LintIssue[]
}

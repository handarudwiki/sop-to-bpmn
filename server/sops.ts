import { z } from 'zod'
import type { Me } from '../shared/auth'
import { statusOf, type SopDoc, type SopListItem } from '../shared/sop'
import { prisma } from './db'

const Gate = z.enum(['ok', 'warn', 'bad', 'na'])
export const SummarySchema = z.object({
  gates: z.array(Gate).min(4).max(6),
  gateNotes: z.array(z.string().max(200)).min(4).max(6),
  questions: z.number().int().min(0),
  openQuestions: z.number().int().min(0),
  findings: z.array(z.object({ title: z.string().max(300), rule: z.string().max(120), checker: z.string().max(40) })).max(100),
  pending: z.number().int().min(0),
  stats: z.object({ actors: z.number(), tasks: z.number(), gateways: z.number(), fields: z.number(), tracedPct: z.number() }),
  basis: z.array(z.string().max(300)).max(30),
})
const ExtractionSchema = z
  .object({ id: z.string().max(120), processName: z.string().max(300), fileName: z.string().max(300), kind: z.string().max(20), segments: z.array(z.unknown()).max(400), draft: z.unknown() })
  .passthrough()
const Answers = z.record(z.string().max(120), z.string().max(120))
const Decisions = z.record(z.string().max(500), z.object({ option: z.string().max(120), reason: z.string().max(2000).optional(), at: z.string().max(40) }))
const Proposal = z.object({ id: z.string().max(80), kind: z.string().max(80), title: z.string().max(300), evidence: z.string().max(2000), change: z.string().max(4000), source: z.string().max(300), at: z.string().max(40) })
const Deployed = z.object({ processKey: z.string().max(200), driveId: z.number(), env: z.enum(['TEST', 'LIVE']), at: z.string().max(40) })

export const CreateSopSchema = z.object({ extraction: ExtractionSchema, source: z.string().max(200).default(''), summary: SummarySchema })
export const UpdateSopSchema = z.object({ answers: Answers.optional(), decisions: Decisions.optional(), summary: SummarySchema.optional(), deployed: Deployed.nullable().optional(), proposals: z.array(Proposal).max(50).optional() })

type Row = { id: string; title: string; fileName: string; source: string; kind: string; status: string; summary: unknown; deployed: unknown; createdAt: Date; updatedAt: Date }
const item = (r: Row): SopListItem => ({
  id: r.id,
  title: r.title,
  fileName: r.fileName,
  source: r.source,
  kind: r.kind,
  status: r.status as SopListItem['status'],
  summary: r.summary as SopListItem['summary'],
  deployed: (r.deployed ?? null) as SopListItem['deployed'],
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
})
const isUuid = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
const LIST = { id: true, title: true, fileName: true, source: true, kind: true, status: true, summary: true, deployed: true, createdAt: true, updatedAt: true } as const

export async function listSops(companyId: string): Promise<SopListItem[]> {
  const rows = await prisma().sopDocument.findMany({ where: { companyId }, select: LIST, orderBy: { updatedAt: 'desc' }, take: 500 })
  return rows.map(item)
}

export async function getSop(companyId: string, id: string): Promise<SopDoc | null> {
  if (!isUuid(id)) return null
  const r = await prisma().sopDocument.findFirst({ where: { id, companyId } })
  if (!r) return null
  return { ...item(r), extraction: r.extraction as unknown as SopDoc['extraction'], answers: r.answers as SopDoc['answers'], decisions: r.decisions as SopDoc['decisions'], proposals: (r.proposals ?? []) as unknown as SopDoc['proposals'] }
}

export async function createSop(me: Me, input: z.infer<typeof CreateSopSchema>): Promise<SopListItem> {
  const x = input.extraction
  const r = await prisma().sopDocument.create({
    data: {
      companyId: me.company.id,
      createdBy: me.user.id,
      title: x.processName,
      fileName: x.fileName,
      source: input.source,
      kind: x.kind,
      status: statusOf(input.summary, null),
      extraction: x as object,
      summary: input.summary,
    },
    select: LIST,
  })
  return item(r)
}

export async function updateSop(companyId: string, id: string, patch: z.infer<typeof UpdateSopSchema>): Promise<SopListItem | null> {
  if (!isUuid(id)) return null
  const cur = await prisma().sopDocument.findFirst({ where: { id, companyId }, select: { summary: true, deployed: true } })
  if (!cur) return null
  const summary = patch.summary ?? (cur.summary as z.infer<typeof SummarySchema>)
  const deployed = patch.deployed === undefined ? ((cur.deployed ?? null) as z.infer<typeof Deployed> | null) : patch.deployed
  const r = await prisma().sopDocument.update({
    where: { id },
    data: {
      ...(patch.answers ? { answers: patch.answers } : {}),
      ...(patch.decisions ? { decisions: patch.decisions } : {}),
      ...(patch.summary ? { summary: patch.summary } : {}),
      ...(patch.deployed !== undefined ? { deployed: patch.deployed ?? undefined } : {}),
      ...(patch.proposals ? { proposals: patch.proposals } : {}),
      status: statusOf(summary, deployed),
    },
    select: LIST,
  })
  return item(r)
}

export async function deleteSop(companyId: string, id: string): Promise<boolean> {
  if (!isUuid(id)) return false
  const r = await prisma().sopDocument.deleteMany({ where: { id, companyId } })
  return r.count > 0
}

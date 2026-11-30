// Login berbasis sesi: password di-hash scrypt, token sesi acak di cookie HttpOnly (DB hanya menyimpan SHA-256-nya).
// Setiap pengguna milik satu perusahaan; data internal selalu difilter dengan companyId dari sesi, bukan dari klien.
import express, { type NextFunction, type Request, type Response } from 'express'
import { createHash, randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { z } from 'zod'
import { PASSWORD_MIN, type Me, type Member } from '../shared/auth'
import { prisma } from './db'

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>

declare global {
  namespace Express {
    interface Request {
      auth?: Me
    }
  }
}

const COOKIE = 'ff_session'
const SESSION_DAYS = 30

// ── Password ──

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await scrypt(pw, salt, 64)
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`
}

async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [algo, salt, key] = stored.split('$')
  if (algo !== 'scrypt' || !salt || !key) return false
  const expected = Buffer.from(key, 'base64')
  const actual = await scrypt(pw, Buffer.from(salt, 'base64'), expected.length)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

// Hash tiruan: waktu respons login sama walau email tidak terdaftar.
let dummyHash: Promise<string> | null = null

// ── Sesi ──

const sha = (t: string) => createHash('sha256').update(t).digest('hex')

function cookieOf(req: Request): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === COOKIE) return decodeURIComponent(v.join('='))
  }
}

function setCookie(req: Request, res: Response, token: string, maxAgeSec: number) {
  const secure = req.secure || req.get('x-forwarded-proto') === 'https'
  res.append('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`)
}

async function startSession(req: Request, res: Response, userId: string) {
  const token = randomBytes(32).toString('base64url')
  const db = prisma()
  await db.session.create({ data: { tokenHash: sha(token), userId, expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000) } })
  await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } })
  setCookie(req, res, token, SESSION_DAYS * 86_400)
}

const toMe = (u: { id: string; name: string; email: string; role: Me['user']['role']; company: { id: string; name: string; sector: Me['company']['sector'] } }): Me => ({
  user: { id: u.id, name: u.name, email: u.email, role: u.role },
  company: { id: u.company.id, name: u.company.name, sector: u.company.sector },
})

const userSelect = { id: true, name: true, email: true, role: true, company: { select: { id: true, name: true, sector: true } } } as const

async function loadMe(req: Request): Promise<Me | undefined> {
  const token = cookieOf(req)
  if (!token) return
  const s = await prisma().session.findUnique({ where: { tokenHash: sha(token) }, select: { expiresAt: true, user: { select: userSelect } } })
  if (!s || s.expiresAt < new Date()) return
  return toMe(s.user)
}

/** Middleware: tolak permintaan tanpa sesi yang valid. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const me = await loadMe(req)
    if (!me) return void res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' })
    req.auth = me
    next()
  } catch (e) {
    next(e)
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.auth?.user.role !== 'admin') return void res.status(403).json({ error: 'Hanya admin perusahaan yang dapat melakukan ini.' })
  next()
}

// ── Pembatas percobaan login (per email + IP, di memori proses) ──

const failures = new Map<string, { n: number; until: number }>()
const LIMIT = 5
const WINDOW = 15 * 60_000
const limited = (key: string) => {
  const f = failures.get(key)
  return !!f && f.until > Date.now() && f.n >= LIMIT
}
function fail(key: string) {
  const f = failures.get(key)
  failures.set(key, { n: f && f.until > Date.now() ? f.n + 1 : 1, until: Date.now() + WINDOW })
}

// ── Rute ──

const email = z.string().trim().toLowerCase().email('Email tidak valid').max(200)
const password = z.string().min(PASSWORD_MIN, `Password minimal ${PASSWORD_MIN} karakter`).max(200)
const personName = z.string().trim().min(1, 'Nama wajib diisi').max(120)
const sector = z.enum(['perbankan', 'pemerintah', 'umum'])

const RegisterSchema = z.object({ companyName: z.string().trim().min(2, 'Nama perusahaan wajib diisi').max(160), sector, name: personName, email, password })
const LoginSchema = z.object({ email, password: z.string().min(1).max(200) })
const MemberSchema = z.object({ name: personName, email, password, role: z.enum(['admin', 'member']).default('member') })
const CompanySchema = z.object({ name: z.string().trim().min(2, 'Nama perusahaan wajib diisi').max(160), sector })

const isUniqueViolation = (e: unknown) => (e as { code?: string }).code === 'P2002'

export const authRouter = express.Router()

authRouter.post('/api/auth/register', async (req, res, next) => {
  try {
    if (process.env.ALLOW_SIGNUP === 'false') return res.status(403).json({ error: 'Pendaftaran perusahaan baru ditutup.' })
    const p = RegisterSchema.safeParse(req.body)
    if (!p.success) return res.status(400).json({ error: p.error.issues[0].message })
    const b = p.data
    const passwordHash = await hashPassword(b.password)
    let user
    try {
      user = await prisma().user.create({
        data: { email: b.email, name: b.name, passwordHash, role: 'admin', company: { create: { name: b.companyName, sector: b.sector } } },
        select: userSelect,
      })
    } catch (e) {
      if (isUniqueViolation(e)) return res.status(409).json({ error: 'Email sudah terdaftar. Silakan masuk.' })
      throw e
    }
    await startSession(req, res, user.id)
    res.status(201).json(toMe(user))
  } catch (e) {
    next(e)
  }
})

authRouter.post('/api/auth/login', async (req, res, next) => {
  try {
    const p = LoginSchema.safeParse(req.body)
    if (!p.success) return res.status(400).json({ error: 'Email atau password tidak valid.' })
    const key = `${p.data.email}|${req.ip}`
    if (limited(key)) return res.status(429).json({ error: 'Terlalu banyak percobaan gagal. Coba lagi dalam 15 menit.' })
    const row = await prisma().user.findUnique({ where: { email: p.data.email }, select: { ...userSelect, passwordHash: true } })
    dummyHash ??= hashPassword(randomUUID())
    const ok = await verifyPassword(p.data.password, row?.passwordHash ?? (await dummyHash))
    if (!row || !ok) {
      fail(key)
      return res.status(401).json({ error: 'Email atau password salah.' })
    }
    failures.delete(key)
    await startSession(req, res, row.id)
    res.json(toMe(row))
  } catch (e) {
    next(e)
  }
})

authRouter.post('/api/auth/logout', async (req, res, next) => {
  try {
    const token = cookieOf(req)
    if (token) await prisma().session.deleteMany({ where: { tokenHash: sha(token) } })
    setCookie(req, res, '', 0)
    res.status(204).end()
  } catch (e) {
    next(e)
  }
})

authRouter.get('/api/auth/me', requireAuth, (req, res) => {
  res.json(req.auth)
})

authRouter.patch('/api/company', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const p = CompanySchema.safeParse(req.body)
    if (!p.success) return res.status(400).json({ error: p.error.issues[0].message })
    const c = await prisma().company.update({ where: { id: req.auth!.company.id }, data: p.data, select: { id: true, name: true, sector: true } })
    res.json(c)
  } catch (e) {
    next(e)
  }
})

authRouter.get('/api/company/members', requireAuth, async (req, res, next) => {
  try {
    const rows = await prisma().user.findMany({
      where: { companyId: req.auth!.company.id },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, email: true, role: true, createdAt: true },
    })
    res.json({ members: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }) satisfies Member) })
  } catch (e) {
    next(e)
  }
})

// Admin menambahkan anggota dengan password awal; anggota langsung bisa masuk.
authRouter.post('/api/company/members', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const p = MemberSchema.safeParse(req.body)
    if (!p.success) return res.status(400).json({ error: p.error.issues[0].message })
    try {
      const u = await prisma().user.create({
        data: { companyId: req.auth!.company.id, email: p.data.email, name: p.data.name, role: p.data.role, passwordHash: await hashPassword(p.data.password) },
        select: { id: true, name: true, email: true, role: true, createdAt: true },
      })
      res.status(201).json({ ...u, createdAt: u.createdAt.toISOString() } satisfies Member)
    } catch (e) {
      if (isUniqueViolation(e)) return res.status(409).json({ error: 'Email sudah dipakai akun lain.' })
      throw e
    }
  } catch (e) {
    next(e)
  }
})

authRouter.delete('/api/company/members/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const me = req.auth!
    const id = z.string().uuid().safeParse(req.params.id)
    if (!id.success) return res.status(404).json({ error: 'Anggota tidak ditemukan.' })
    if (id.data === me.user.id) return res.status(400).json({ error: 'Tidak bisa menghapus akun sendiri.' })
    // deleteMany + companyId: admin tidak bisa menghapus pengguna perusahaan lain walau tahu ID-nya.
    const r = await prisma().user.deleteMany({ where: { id: id.data, companyId: me.company.id } })
    if (!r.count) return res.status(404).json({ error: 'Anggota tidak ditemukan.' })
    res.status(204).end()
  } catch (e) {
    next(e)
  }
})

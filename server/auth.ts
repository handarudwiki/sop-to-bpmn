import express, { type NextFunction, type Request, type Response } from 'express'
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Me } from '../shared/auth'
import type { OrgPosition } from '../shared/org'
import { AkError, configureProcess, deploy, handleCallback, installPage, processProfile, publishAddon, REFRESH_MS, refreshAllSnapshots, snapshot, loginUrl, logout, org, readingGuide, sessionScope, sessionUser, startInstance, status, uploadXml, upsertFile, type AkConfig } from './ak'
import { prisma } from './db'

declare global {
  namespace Express {
    interface Request {
      auth?: Me
    }
  }
}

const env = process.env
export const akConfig: AkConfig | null = env.AK_BASE_URL
  ? {
      baseUrl: env.AK_BASE_URL.replace(/\/$/, ''),
      realm: env.AK_REALM || 'alurkerja',
      clientId: env.AK_OIDC_CLIENT || 'alurkerja-cli',
      tenantSlug: env.AK_TENANT_SLUG || 'flowforge-demo',
      redirectUri: env.AK_REDIRECT_URI || 'http://localhost:5181/api/ak/callback',
      caFile: env.AK_CA_FILE || undefined,
    }
  : null

// Rute berautentikasi hanya untuk localhost. AK_SESSION=shared: satu sesi untuk semua klien lokal (demo satu laptop).
const SHARED = process.env.AK_SESSION === 'shared'
const COOKIE = 'ff_ak'
const sidOf = (req: Request) =>
  SHARED
    ? 'shared'
    : (req.headers.cookie
        ?.split(';')
        .map((c) => c.trim().split('='))
        .find(([k]) => k === COOKIE)?.[1] ?? 'anon')
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/
function guard(req: Request) {
  if (!LOCAL_HOST.test(req.headers.host ?? '')) throw new AkError('Integrasi AlurKerja hanya tersedia dari http://localhost:5181.', 403)
  const origin = req.headers.origin
  if (req.method !== 'GET' && origin && !LOCAL_ORIGIN.test(origin)) throw new AkError('Origin ditolak.', 403)
}

const uuidOf = (s: string) => {
  const x = createHash('sha256').update(s).digest('hex')
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-5${x.slice(13, 16)}-a${x.slice(17, 20)}-${x.slice(20, 32)}`
}

function currentMe(cfg: AkConfig): Me | null {
  const u = sessionUser()
  if (!u) return null
  return {
    user: { id: u.sub, name: u.name || u.username || 'Pengguna AlurKerja', email: u.email ?? '', role: 'admin' },
    company: { id: uuidOf(`${cfg.baseUrl}|${cfg.tenantSlug}`), name: cfg.tenantSlug, sector: (env.FF_SECTOR as Me['company']['sector']) || 'umum' },
  }
}

export async function ensureDbIdentity(me: Me) {
  const db = prisma()
  await db.company.upsert({ where: { id: me.company.id }, create: { id: me.company.id, name: me.company.name, sector: me.company.sector }, update: {} })
  const email = (me.user.email || `${me.user.id}@alurkerja.local`).toLowerCase()
  await db.user.upsert({
    where: { id: me.user.id },
    create: { id: me.user.id, companyId: me.company.id, email, name: me.user.name, passwordHash: '!alurkerja-sso', role: 'admin' },
    update: { name: me.user.name },
  })
}

export async function akPositions(): Promise<OrgPosition[]> {
  if (!akConfig || !sessionUser()) return []
  const o = await org(akConfig)
  return o.roles.map((r) => ({ id: `ak-${r.id}`, title: r.name, unit: o.organizationName, reportsTo: r.parentId === null ? null : `ak-${r.parentId}`, aliases: [] }))
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  sessionScope.run(sidOf(req), () => {
    try {
      guard(req)
      const me = akConfig && currentMe(akConfig)
      if (!me) return void res.status(401).json({ error: 'Masuk dengan AlurKerja terlebih dahulu.' })
      req.auth = me
      next()
    } catch (e) {
      next(e)
    }
  })
}

export const authRouter = express.Router()

authRouter.use('/api/ak', (req, res) => sessionScope.run(sidOf(req), () => akRoute(req, res)))

if (akConfig) setInterval(() => refreshAllSnapshots(akConfig), REFRESH_MS).unref()

async function akRoute(req: Request, res: Response) {
  const route = req.path.replace(/^\//, '')
  try {
    guard(req)
    const cfg = akConfig
    if (!cfg) {
      if (route === 'status') return void res.json({ configured: false, connected: false })
      throw new AkError('Integrasi belum dikonfigurasi (AK_BASE_URL di flowforge/.env.local).', 503)
    }
    res.setHeader('Cache-Control', 'no-store')
    if (req.method === 'GET' && route === 'status') return void res.json(status(cfg))
    if (req.method === 'GET' && route === 'login') {
      const ret = String(req.query.return ?? '/')
      return res.redirect(302, loginUrl(cfg, ret.startsWith('/') && !ret.startsWith('//') ? ret : '/'))
    }
    if (req.method === 'GET' && route === 'callback') {
      const err = req.query.error
      if (err) throw new AkError(`Login dibatalkan: ${req.query.error_description ?? err}`, 401)
      const id = SHARED ? 'shared' : randomBytes(24).toString('base64url')
      const to = await sessionScope.run(id, () => handleCallback(cfg, String(req.query.code ?? ''), String(req.query.state ?? '')))
      if (!SHARED) res.setHeader('Set-Cookie', `${COOKIE}=${id}; Path=/; HttpOnly; SameSite=None; Secure; Max-Age=${12 * 3600}`)
      return res.redirect(302, to)
    }
    if (req.method !== 'POST' || req.headers['x-flowforge'] !== '1') throw new AkError('Permintaan tidak dikenal.', 405)
    const b = req.body ?? {}
    switch (route) {
      case 'logout':
        logout()
        if (!SHARED) res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=None; Secure; Max-Age=0`)
        return void res.json({ ok: true })
      case 'org':
        return void res.json(await org(cfg))
      case 'file':
        return void res.json(await upsertFile(cfg, String(b.name)))
      case 'upload':
        return void res.json(await uploadXml(cfg, Number(b.id), String(b.name), String(b.xml), String(b.note ?? 'Dikirim dari FlowForge')))
      case 'check':
        return void res.json(await readingGuide(cfg, String(b.xml)))
      case 'deploy':
        return void res.json(await deploy(cfg, String(b.xml), String(b.name), Number(b.driveId)))
      case 'start':
        return void res.json(await startInstance(cfg, String(b.processKey), b.variables ?? {}))
      case 'settings':
        return void res.json(await configureProcess(cfg, Number(b.driveId), String(b.processId), String(b.name), String(b.description ?? ''), b.starterGroup ? Number(b.starterGroup) : undefined))
      case 'profile':
        return void res.json(await processProfile(cfg, String(b.key), String(b.env ?? 'LIVE'), String(b.name ?? ''), Array.isArray(b.activities) ? b.activities.map(String).slice(0, 40) : [], b.force === true))
      case 'process-log': {
        const snap = await snapshot(cfg, b.force === true)
        return void res.json({ at: snap.at, nextAt: snap.at + REFRESH_MS, logs: snap.logs })
      }
      case 'install':
        // Host aman dipakai: guard() sudah membatasinya ke localhost.
        return void res.json(await installPage(cfg, `http://${req.headers.host}`, b.viewUrl ? String(b.viewUrl) : undefined))
      case 'publish-addon': {
        execFileSync(process.execPath, ['scripts/build-addon.mjs', `http://${req.headers.host}`], { stdio: 'ignore' })
        return void res.json(await publishAddon(cfg, readFileSync('dist-addon/flowforge-addon.zip')))
      }
      default:
        throw new AkError('Rute tidak dikenal.', 404)
    }
  } catch (e) {
    const err = e instanceof AkError ? e : new AkError(e instanceof Error ? e.message : String(e), 502)
    if (route === 'callback') return res.redirect(302, `/#/masuk?akError=${encodeURIComponent(err.message)}`)
    res.status(err.status).json({ error: err.message, detail: err.detail })
  }
}

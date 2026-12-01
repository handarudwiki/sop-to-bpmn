import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Agent, request } from 'node:https'
import { rootCertificates } from 'node:tls'
import { akEventLog, type EventLog, type WorkCalendar } from '../shared/insight'
import { DOMAINS } from '../shared/domain'
import { generateJson } from './llm'
import { z } from 'zod'

export interface AkConfig {
  baseUrl: string // https://alurkerja.local:8100
  realm: string // alurkerja
  clientId: string // alurkerja-cli
  tenantSlug: string // flowforge-demo
  redirectUri: string // http://localhost:5181/api/ak/callback
  caFile?: string // bundel CA lokal agar TLS tetap diverifikasi
}

export class AkError extends Error {
  status: number
  detail?: unknown
  constructor(message: string, status = 500, detail?: unknown) {
    super(message)
    this.status = status
    this.detail = detail
  }
}

interface Session {
  access: string
  refresh: string
  accessExp: number
  refreshExp: number
  user: { sub: string; name?: string; username?: string; email?: string }
  tenant?: { slug: string; id: number }
}

const sessions = new Map<string, Session>()
const pending = new Map<string, { verifier: string; returnTo: string; at: number }>()
export const sessionScope = new AsyncLocalStorage<string>()
const sid = () => sessionScope.getStore() ?? 'shared'
const current = () => {
  const s = sessions.get(sid())
  return s && Date.now() < s.refreshExp ? s : null
}

let agent: Agent | null = null
const httpsAgent = (cfg: AkConfig) =>
  (agent ??= new Agent({ keepAlive: true, ca: cfg.caFile ? [...rootCertificates, readFileSync(cfg.caFile, 'utf8')] : undefined }))

interface Res {
  status: number
  json: any
  text: string
}

function call(cfg: AkConfig, url: string, opts: { method?: string; headers?: Record<string, string>; body?: string | Buffer } = {}): Promise<Res> {
  return new Promise((resolve, reject) => {
    // macOS: lookup .local tanpa family menunggu AAAA via mDNS ±5 detik per socket baru.
    const req = request(url, { method: opts.method ?? 'GET', headers: opts.headers, agent: httpsAgent(cfg), timeout: 60000, family: 4 }, (res) => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', (c) => (text += c))
      res.on('end', () => {
        let json: any = null
        try {
          json = text ? JSON.parse(text) : null
        } catch {
          /* bukan JSON */
        }
        resolve({ status: res.statusCode ?? 0, json, text })
      })
    })
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', reject)
    if (opts.body) req.write(opts.body)
    req.end()
  })
}

const b64url = (b: Buffer) => b.toString('base64url')
const oidc = (cfg: AkConfig, path: string) => `${cfg.baseUrl}/sso/realms/${cfg.realm}/protocol/openid-connect/${path}`
const jwtPayload = (t: string) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString('utf8'))

export function loginUrl(cfg: AkConfig, returnTo: string): string {
  const now = Date.now()
  for (const [k, v] of pending) if (now - v.at > 10 * 60_000) pending.delete(k)
  const verifier = b64url(randomBytes(32))
  const state = b64url(randomBytes(16))
  pending.set(state, { verifier, returnTo, at: now })
  const q = new URLSearchParams({
    client_id: cfg.clientId,
    response_type: 'code',
    scope: 'openid profile email',
    redirect_uri: cfg.redirectUri,
    code_challenge: b64url(createHash('sha256').update(verifier).digest()),
    code_challenge_method: 'S256',
    state,
  })
  return `${oidc(cfg, 'auth')}?${q}`
}

function store(tok: any) {
  const now = Date.now()
  const p = jwtPayload(tok.access_token)
  for (const [k, v] of sessions) if (now > v.refreshExp) sessions.delete(k)
  sessions.set(sid(), {
    ...sessions.get(sid()),
    access: tok.access_token,
    refresh: tok.refresh_token,
    accessExp: now + (tok.expires_in ?? 60) * 1000,
    refreshExp: now + (tok.refresh_expires_in ?? 1800) * 1000,
    user: { sub: String(p.sub), name: p.name, username: p.preferred_username, email: p.email },
  })
}

async function tokenRequest(cfg: AkConfig, form: Record<string, string>) {
  const r = await call(cfg, oidc(cfg, 'token'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cfg.clientId, ...form }).toString(),
  })
  if (r.status !== 200 || !r.json?.access_token) throw new AkError(`Keycloak menolak permintaan token (${r.status}): ${r.json?.error_description ?? r.json?.error ?? 'tanpa keterangan'}`, 401)
  store(r.json)
}

export async function handleCallback(cfg: AkConfig, code: string, state: string): Promise<string> {
  const p = pending.get(state)
  if (!p) throw new AkError('Sesi login kedaluwarsa atau tidak dikenal. Ulangi login.', 400)
  pending.delete(state)
  await tokenRequest(cfg, { grant_type: 'authorization_code', code, redirect_uri: cfg.redirectUri, code_verifier: p.verifier })
  return p.returnTo
}

async function accessToken(cfg: AkConfig, force = false): Promise<string> {
  const s = current()
  if (!s) throw new AkError('Belum terhubung ke AlurKerja. Klik "Masuk dengan AlurKerja".', 401)
  if (!force && Date.now() < s.accessExp - 30_000) return s.access
  if (Date.now() > s.refreshExp - 5_000) {
    sessions.delete(sid())
    throw new AkError('Sesi AlurKerja berakhir. Masuk lagi.', 401)
  }
  await tokenRequest(cfg, { grant_type: 'refresh_token', refresh_token: s.refresh })
  return current()!.access
}

export function status(cfg: AkConfig) {
  const s = current()
  return {
    configured: true,
    connected: !!s,
    user: s ? { name: s.user.name, username: s.user.username } : null,
    tenant: cfg.tenantSlug,
    baseUrl: cfg.baseUrl,
  }
}

export const sessionUser = () => current()?.user ?? null

export function logout() {
  sessions.delete(sid())
}

export async function ak(cfg: AkConfig, path: string, opts: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<any> {
  const send = async (token: string) =>
    call(cfg, `${cfg.baseUrl}${path}`, {
      method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
      headers: {
        Authorization: `Bearer ${token}`,
        'X-ACTIVE-TENANT': cfg.tenantSlug,
        Accept: 'application/json',
        ...(opts.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...opts.headers,
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    })
  let r = await send(await accessToken(cfg))
  if (r.status === 401) r = await send(await accessToken(cfg, true))
  if (r.status >= 400) {
    const msg = r.json?.message ?? r.json?.error ?? r.text.slice(0, 200)
    throw new AkError(`AlurKerja ${r.status} pada ${opts.method ?? (opts.body === undefined ? 'GET' : 'POST')} ${path.split('?')[0]}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`, r.status >= 500 ? 502 : r.status, r.json ?? r.text.slice(0, 500))
  }
  return r.json
}

const unwrap = (j: any) => (j && typeof j === 'object' && 'data' in j ? j.data : j)
const list = (j: any): any[] => {
  const d = unwrap(j)
  if (Array.isArray(d)) return d
  for (const k of ['items', 'data', 'rows', 'results', 'content', 'list']) if (Array.isArray(d?.[k])) return d[k]
  return []
}

export async function tenantId(cfg: AkConfig): Promise<number> {
  const cached = current()?.tenant
  if (cached?.slug === cfg.tenantSlug) return cached.id
  const rows = list(await ak(cfg, '/api/v1/tenant/tenants'))
  const t = rows.find((x) => x.slug === cfg.tenantSlug || x.tenant_slug === cfg.tenantSlug)
  if (!t) throw new AkError(`Workspace "${cfg.tenantSlug}" tidak ditemukan untuk akun ini.`, 404)
  const tenant = { slug: cfg.tenantSlug, id: Number(t.id ?? t.tenant_id) }
  const s = current()
  if (s) s.tenant = tenant
  return tenant.id
}

export interface OrgResult {
  organizationId: number
  organizationName: string
  roles: { id: number; name: string; parentId: number | null }[]
}

export async function org(cfg: AkConfig): Promise<OrgResult> {
  const tid = await tenantId(cfg)
  const orgs = list(await ak(cfg, `/api/v1/compro/organizations/tenant/${tid}`))
  if (!orgs.length) throw new AkError('Workspace belum punya struktur organisasi.', 404)
  const mine = orgs.find((o) => /my/i.test(String(o.organization_type ?? o.type ?? o.tag ?? '')) || o.is_my_organization === true) ?? orgs[0]
  const tree = unwrap(await ak(cfg, `/api/v1/compro/org-chart/tenant/${tid}/tree?organization_id=${mine.id}`))
  const roles: OrgResult['roles'] = []
  const walk = (n: any, parentId: number | null) => {
    if (!n || typeof n !== 'object') return
    if (Array.isArray(n)) return n.forEach((x) => walk(x, parentId))
    const name = n.name ?? n.title ?? n.position_name ?? n.label
    const id = n.id !== undefined && name ? Number(n.id) : null
    if (id !== null) roles.push({ id, name: String(name), parentId })
    walk(n.children, id ?? parentId)
  }
  walk(tree, null)
  return { organizationId: Number(mine.id), organizationName: String(mine.name ?? mine.organization_name ?? ''), roles }
}

const baseName = (s: string) => s.replace(/\.bpmn$/i, '').trim().toLowerCase()

export async function upsertFile(cfg: AkConfig, name: string): Promise<{ id: number; created: boolean }> {
  const tid = await tenantId(cfg)
  const q = new URLSearchParams({ search: name.replace(/\.bpmn$/i, ''), page: '1', limit: '50' })
  const found = list(await ak(cfg, `/api/v1/probis/drive/${tid}/file?${q}`)).find((f) => baseName(String(f.name ?? f.filename ?? '')) === baseName(name))
  if (found) return { id: Number(found.id), created: false }
  const made = unwrap(await ak(cfg, `/api/v1/probis/drive/${tid}`, { body: { name, parent_id: null, drive_type: 'file', file_type: 'bpmn' } }))
  const id = Number(made?.id ?? made?.drive?.id)
  if (!id) throw new AkError('Berkas dibuat, tetapi id tidak dikembalikan AlurKerja.', 502, made)
  return { id, created: true }
}

export async function uploadXml(cfg: AkConfig, id: number, name: string, xml: string, note: string) {
  const tid = await tenantId(cfg)
  await ak(cfg, `/api/v1/probis/drive/${tid}/update/file/${id}`, { body: { name, file_content: xml, note, change_reason: note } })
  const d = unwrap(await ak(cfg, `/api/v1/probis/drive/${tid}/file/${id}`))
  const slug = String(d?.slug ?? '')
  return { id, slug, name: String(d?.name ?? name), studioUrl: slug ? `${cfg.baseUrl}/studio/${cfg.tenantSlug}/drive/modeler/bpmn/${slug}?tab=design` : null }
}

export async function readingGuide(cfg: AkConfig, xml: string) {
  // Reading Guide menolak id tenant angka ("tenant 1 not found"); pakai slug.
  const r = unwrap(await ak(cfg, '/api/v1/probis/reading-guide/read', { body: { xml, language: 'id' } }))
  const entries = Array.isArray(r?.entries) ? r.entries : []
  const findings = Array.isArray(r?.findings) ? r.findings : []
  return { sentences: entries.length, findings: findings.length, sample: entries.slice(0, 3) }
}

export async function deploy(cfg: AkConfig, xml: string, name: string, driveId: number, environment: 'TEST' | 'LIVE' = 'TEST') {
  if (environment !== 'TEST') throw new AkError('FlowForge hanya deploy ke TEST. LIVE diterbitkan Owner dari Studio.', 400)
  const r = await ak(cfg, '/api/v1/tasklist/process/deploy', { body: { xml, name, environment, driveId }, headers: { 'x-act-env': environment } })
  return { environment, response: unwrap(r) }
}

export async function startInstance(cfg: AkConfig, processKey: string, variables: Record<string, unknown>) {
  const tid = await tenantId(cfg)
  const r = await ak(cfg, `/api/v1/tasklist/${encodeURIComponent(processKey)}/direct-start?tenantId=${tid}`, { body: variables, headers: { 'x-act-env': 'TEST' } })
  return unwrap(r)
}

export async function publishAddon(cfg: AkConfig, zip: Buffer, key = 'flowforge') {
  const boundary = `----flowforge${randomBytes(8).toString('hex')}`
  const part = (name: string, value: string | Buffer, file?: string) =>
    Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"${file ? `; filename="${file}"\r\nContent-Type: application/zip` : ''}\r\n\r\n`),
      Buffer.isBuffer(value) ? value : Buffer.from(value),
      Buffer.from('\r\n'),
    ])
  const body = Buffer.concat([part('addonkey', key), part('zipfile', zip, `${key}-addon.zip`), Buffer.from(`--${boundary}--\r\n`)])
  const auth = { Authorization: `Bearer ${await accessToken(cfg)}`, 'X-ACTIVE-TENANT': cfg.tenantSlug, Accept: 'application/json' }
  const r = await call(cfg, `${cfg.baseUrl}/api/v1/integration/addons`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': `multipart/form-data; boundary=${boundary}`, 'Content-Length': String(body.length) },
    body,
  })
  if (r.status >= 400 && r.status !== 409) throw new AkError(`Publikasi addon ditolak AlurKerja (${r.status}): ${r.json?.message ?? r.json?.error ?? r.text.slice(0, 200)}`, r.status >= 500 ? 502 : r.status, r.json)
  await ak(cfg, `/api/v1/integration/addons/${key}/enable`, { method: 'POST', body: {} }).catch(() => null)
  const viewUrl = `${cfg.baseUrl}/api/v1/integration/addons/${key}/views/remoteEntry.js`
  const view = await call(cfg, viewUrl, { headers: auth })
  return { published: r.status === 409 ? 'sudah ada' : 'baru', viewUrl, viewStatus: view.status, servesFlowForge: view.text.includes("window.flowforge") }
}

export async function installPage(cfg: AkConfig, origin: string, viewUrl?: string) {
  const tid = await tenantId(cfg)
  const base = `/api/v1/integration/external-page/${tid}`
  const field = {
    ui_type: 'EXTERNAL_MICRO_FRONTEND_FORM',
    label: { en: 'FlowForge', id: 'FlowForge' },
    name: 'flowforge_page',
    url: viewUrl ?? `${origin}/addon/remoteEntry.js`,
    component_scope: 'flowforge',
    component_name: 'flowforge_page',
    height: '',
    width: '100%',
    disabled: false,
    logic: { expression: '' },
    constraints: { required: false, required_if: { expression: '' } },
    additional_mfe_config: {},
  }
  const div = (children: unknown[]) => ({ ui_type: 'DIV', className: 'flex flex-col', element_actions: { delete: false }, children })
  const content = JSON.stringify([
    {
      ui_type: 'MAIN_DIV',
      className: '!p-2',
      element_actions: { delete: false },
      children: [{ title: 'FlowForge', description: '', ui_type: 'FORM_MAIN', className: 'w-full', element_actions: { delete: false }, children: [div([field])] }],
    },
  ])
  const body = {
    title: 'FlowForge: SOP ke BPMN',
    slug: 'flowforge',
    path: '/flowforge',
    content,
    is_active: true,
    metadata: { description: 'Dokumen SOP menjadi BPMN siap deploy, dengan jejak sumber dan gerbang kendali.', tags: ['flowforge'] },
    permissions: { view: [], edit: [], delete: [], public: false },
  }
  const found = unwrap(await ak(cfg, `${base}/detail/flowforge`).catch((e) => (e instanceof AkError && e.status === 404 ? null : Promise.reject(e))))
  const page = unwrap(found ? await ak(cfg, `${base}/${found.id}`, { method: 'PUT', body }) : await ak(cfg, base, { body }))
  return {
    id: Number(page?.id ?? found?.id),
    created: !found,
    studioUrl: `${cfg.baseUrl}/studio/${cfg.tenantSlug}/external-page/flowforge`,
    appUrl: `${cfg.baseUrl}/${cfg.tenantSlug}/app/external-page/flowforge`,
  }
}

export async function configureProcess(cfg: AkConfig, driveId: number, processId: string, processName: string, description: string, starterGroup?: number) {
  const cats = list(await ak(cfg, '/api/v1/probis/app-categories/'))
  const cat = cats.find((c) => String(c.name).toLowerCase() === 'flowforge') ?? unwrap(await ak(cfg, '/api/v1/probis/app-categories/', { body: { name: 'FlowForge' } }))
  const categoryId = Number(cat?.id ?? cat?.data?.id)
  await ak(cfg, `/api/v1/probis/bpmn-personalization/${driveId}`, {
    body: {
      permission: starterGroup ? 'restricted' : 'all_users',
      candidate_users: '',
      candidate_groups: starterGroup ? String(starterGroup) : '',
      process_id: processId,
      process_name: processName,
      process_description: description,
      allow_start: true,
      public_start: false,
      cancellable: true,
      environment: 'TEST',
      app_category_id: Number.isFinite(categoryId) ? categoryId : null,
    },
  })
  return { categoryId: Number.isFinite(categoryId) ? categoryId : null }
}

const ENVS = ['LIVE', 'TEST'] as const

// ponytail: 300 instance terbaru per environment; tambah paging di UI bila workspace jauh lebih besar.
async function instances(cfg: AkConfig, env: string, max = 300): Promise<any[]> {
  const out: any[] = []
  for (let page = 0; out.length < max; page++) {
    const j = unwrap(await ak(cfg, `/api/v1/report/instances?page=${page}&limit=100&show_variable=true`, { headers: { 'x-act-env': env } }))
    const rows = list(j)
    out.push(...rows)
    if (rows.length < 100 || out.length >= Number(j?.total ?? 0)) break
  }
  return out.slice(0, max)
}

async function mapLimit<T, R>(xs: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(xs.length)
  let i = 0
  await Promise.all(
    Array.from({ length: Math.min(n, xs.length) }, async () => {
      while (i < xs.length) {
        const k = i++
        out[k] = await f(xs[k])
      }
    }),
  )
  return out
}

async function serviceStandard(cfg: AkConfig): Promise<{ table: string; items: { name: string; days: number }[] } | null> {
  const tid = await tenantId(cfg)
  for (const t of list(await ak(cfg, `/api/v1/probis/masterdata/${tid}?page=0&page_size=100`))) {
    const col = ((t.columns ?? []) as { slug?: string; name?: string }[]).find((c) => /waktu|hari|sla|durasi/i.test(String(c.slug ?? c.name ?? '')))
    if (!col?.slug) continue
    const recs = list(await ak(cfg, `/api/v1/probis/masterdata/${tid}/${encodeURIComponent(String(t.slug))}/records?paginated=true&page=0&size=100`))
    const items = recs.map((r) => ({ name: String(r.name ?? ''), days: Number(r[col.slug!]) })).filter((x) => x.name && x.days > 0)
    if (items.length) return { table: String(t.name ?? t.slug), items }
  }
  return null
}

export function matchStandard(items: { name: string }[], text: string): string | undefined {
  const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2)
  const common = items.map((i) => new Set(words(i.name))).reduce((a, b) => new Set([...a].filter((w) => b.has(w))))
  const t = ` ${text.toLowerCase()} `
  let best: { name: string; at: number } | undefined
  for (const i of items) {
    const own = words(i.name).filter((w) => !common.has(w))
    if (!own.length || !own.every((w) => t.includes(` ${w}`))) continue
    const at = Math.min(...own.map((w) => t.indexOf(` ${w}`)))
    if (!best || at < best.at) best = { name: i.name, at }
  }
  return best?.name
}

async function workCalendar(cfg: AkConfig): Promise<WorkCalendar | undefined> {
  const cals = list(await ak(cfg, '/api/v1/probis/sla/calendars'))
  const c = cals.find((x) => x.is_default) ?? cals[0]
  if (!c) return undefined
  const holidays: string[] = []
  for (const h of (c.holidays ?? []) as { date_from?: string; date_to?: string }[]) {
    const from = Date.parse(String(h.date_from ?? '').slice(0, 10))
    const to = Date.parse(String(h.date_to ?? h.date_from ?? '').slice(0, 10))
    for (let d = from; Number.isFinite(d) && d <= to; d += 864e5) holidays.push(new Date(d).toISOString().slice(0, 10))
  }
  return {
    days: String(c.working_days ?? '1,2,3,4,5').split(',').map(Number).filter((n) => n >= 0 && n <= 6),
    start: Number(c.start_minute ?? 480),
    end: Number(c.end_minute ?? 1020),
    breakStart: Number(c.break_start_minute ?? 720),
    breakEnd: Number(c.break_end_minute ?? 780),
    holidays,
  }
}

export const REFRESH_MS = 5 * 60_000
interface Snapshot {
  at: number
  logs: EventLog[]
}
const snapshots = new Map<string, Snapshot>()
const refreshing = new Map<string, Promise<Snapshot>>()

export function snapshot(cfg: AkConfig, force = false): Promise<Snapshot> {
  const key = sid()
  if (!current()) {
    snapshots.delete(key)
    return Promise.reject(new AkError('Belum terhubung ke AlurKerja. Klik "Masuk dengan AlurKerja".', 401))
  }
  const have = snapshots.get(key)
  if (!force && have && Date.now() - have.at < REFRESH_MS) return Promise.resolve(have)
  let run = refreshing.get(key)
  if (!run) {
    run = processLog(cfg)
      .then((logs) => {
        const s = { at: Date.now(), logs }
        snapshots.set(key, s)
        return s
      })
      .finally(() => refreshing.delete(key))
    refreshing.set(key, run)
  }
  return run
}

export function refreshAllSnapshots(cfg: AkConfig) {
  for (const key of [...snapshots.keys()]) {
    if (!sessions.has(key)) {
      snapshots.delete(key)
      continue
    }
    void sessionScope.run(key, () => snapshot(cfg, true)).catch(() => {})
  }
}

export async function processLog(cfg: AkConfig): Promise<EventLog[]> {
  const [teams, ...perEnv] = await Promise.all([
    ak(cfg, '/api/v1/tasklist/teams'),
    ...ENVS.map(async (env) => {
      const inst = await instances(cfg, env)
      const rows = await mapLimit(inst, 8, async (i) => ({
        ...i,
        history: list(await ak(cfg, `/api/v1/report/instance/history/${encodeURIComponent(String(i.proc_inst_id))}`, { headers: { 'x-act-env': env } })),
      }))
      return { env, rows }
    }),
  ])
  const people = Object.fromEntries(list(teams).map((p) => [String(p.email), String(p.name)]))
  const [standard, calendar] = await Promise.all([serviceStandard(cfg).catch(() => null), workCalendar(cfg).catch(() => undefined)])
  const logs: EventLog[] = []
  for (const { env, rows } of perEnv) {
    const byProcess = new Map<string, typeof rows>()
    for (const r of rows) byProcess.set(String(r.proc_def_key), [...(byProcess.get(String(r.proc_def_key)) ?? []), r])
    for (const group of byProcess.values()) {
      const log = akEventLog(`${group[0].process_name ?? group[0].proc_def_key} · AlurKerja ${env}`, group, people)
      if (!log.cases.length) continue
      const out: EventLog = { ...log, key: String(group[0].proc_def_key), env, calendar }
      if (standard) {
        const kind = new Map(group.map((r) => [String(r.proc_inst_id), matchStandard(standard.items, Object.values((r.variables ?? {}) as Record<string, { value?: unknown }>).map((v) => String(v?.value ?? '')).join(' '))]))
        let hit = 0
        for (const c of out.cases) {
          const k = kind.get(c.id)
          if (!k) continue
          c.attrs.jenis_layanan = k
          hit++
        }
        if (hit) out.promise = { attr: 'jenis_layanan', days: Object.fromEntries(standard.items.map((i) => [i.name, i.days])), source: `master data ${standard.table}` }
      }
      logs.push(out)
    }
  }
  return logs.sort((a, b) => b.cases.length - a.cases.length)
}

const ROLES = ['keputusan', 'alasan', 'catatan', 'atribut', 'identitas', 'berkas', 'sistem'] as const
const Profile = z.object({
  domain: z.enum(DOMAINS.map((d) => d.id) as [string, ...string[]]),
  reason: z.string(),
  promise: z.string(),
  variables: z.array(z.object({ name: z.string(), role: z.enum(ROLES), meaning: z.string() })).max(40),
})
export type ProcessProfile = z.infer<typeof Profile> & { at: number }
const profiles = new Map<string, ProcessProfile>()
const MASK = /(^|_)(nama|name|email|nik|telp|phone|hp|alamat)(_|$)/i

export async function processProfile(cfg: AkConfig, key: string, env: string, name: string, activities: string[], force = false): Promise<ProcessProfile> {
  const id = `${sid()}|${env}|${key}`
  const hit = profiles.get(id)
  if (hit && !force) return hit
  const tid = await tenantId(cfg)
  const [labels, inst, company] = await Promise.all([
    ak(cfg, `/api/v1/report/${tid}/process-variables/${encodeURIComponent(key)}`).then(list).catch(() => []),
    instances(cfg, env, 100),
    ak(cfg, `/api/v1/compro/company-profile/${tid}`).then(unwrap).catch(() => null),
  ])
  const samples = new Map<string, Set<string>>()
  for (const i of inst.filter((x) => String(x.proc_def_key) === key).slice(0, 20))
    for (const [k, v] of Object.entries((i.variables ?? {}) as Record<string, { value?: unknown }>)) {
      const set = samples.get(k) ?? new Set<string>()
      const val = typeof v?.value === 'string' || typeof v?.value === 'number' ? String(v.value) : ''
      if (set.size < 3 && val) set.add(MASK.test(k) ? '<disamarkan>' : val.startsWith('{') ? '<berkas>' : val.slice(0, 60))
      samples.set(k, set)
    }
  const label = new Map(labels.map((l: any) => [String(l.key), String(l.label ?? '')]))
  const input = {
    proses: name,
    langkah: activities,
    variabel: [...samples].map(([k, v]) => ({ nama: k, label: label.get(k) ?? '', contoh: [...v] })),
    organisasi: company ? { informasi: String(company.information ?? '').slice(0, 400), tujuan: String(company.purpose ?? '').slice(0, 300) } : null,
    pilihan_domain: DOMAINS.map((d) => ({ id: d.id, nama: d.name, perhatian: d.concern })),
  }
  const system =
    'Anda analis proses bisnis. Dari data proses AlurKerja berikut, pilih satu domain dari pilihan_domain, jelaskan alasannya dalam satu kalimat berbahasa Indonesia, tulis ukuran keberhasilan (janji layanan) proses ini dalam satu kalimat, dan beri peran setiap variabel: keputusan (hasil keputusan petugas, nilai pendek seperti ya/tidak), alasan (alasan penolakan atau pengembalian), catatan (catatan bebas petugas), atribut (ciri kasus yang membedakan kasus satu dengan lainnya), identitas (data pribadi), berkas (lampiran), sistem (variabel teknis). Jangan mengarang variabel yang tidak ada. Jawab hanya JSON.'
  const schema = {
    type: 'object',
    properties: {
      domain: { type: 'string', enum: DOMAINS.map((d) => d.id) },
      reason: { type: 'string' },
      promise: { type: 'string' },
      variables: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, role: { type: 'string', enum: [...ROLES] }, meaning: { type: 'string' } }, required: ['name', 'role', 'meaning'] } },
    },
    required: ['domain', 'reason', 'promise', 'variables'],
  }
  const r = await generateJson([{ role: 'user', parts: [{ text: JSON.stringify(input) }] }], system, schema, AbortSignal.timeout(120_000), 2048)
  const parsed = Profile.safeParse(r.json)
  if (!parsed.success) throw new AkError('Jawaban LLM tidak sesuai format profil.', 502, parsed.error.issues.slice(0, 3))
  const known = new Set(samples.keys())
  const out = { ...parsed.data, variables: parsed.data.variables.filter((v) => known.has(v.name)), at: Date.now() }
  profiles.set(id, out)
  return out
}

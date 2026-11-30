import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Agent, request } from 'node:https'
import { rootCertificates } from 'node:tls'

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
    const req = request(url, { method: opts.method ?? 'GET', headers: opts.headers, agent: httpsAgent(cfg), timeout: 60000 }, (res) => {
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
  const found = list(await ak(cfg, `${base}?search=flowforge&page=1&page_size=50`)).find((p) => p.slug === 'flowforge')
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

export async function processInsights(cfg: AkConfig) {
  const procs = list(await ak(cfg, '/api/v1/migration/deployments/processes?page=1&size=50'))
  const pick = (o: any, ...keys: string[]) => keys.map((k) => o?.[k]).find((v) => v !== undefined && v !== null)
  const out = []
  for (const p of procs.slice(0, 20)) {
    const id = String(pick(p, 'id', 'process_definition_id', 'processDefinitionId') ?? '')
    if (!id) continue
    const q = `/api/v1/migration/deployments/process-definition/${encodeURIComponent(id)}`
    const active = list(await ak(cfg, `${q}/instances?page=1&size=100`).catch(() => []))
    const ended = list(await ak(cfg, `${q}/ended-instances?page=1&size=100`).catch(() => []))
    const secs = ended
      .map((e) => (Date.parse(pick(e, 'end_time', 'endTime')) - Date.parse(pick(e, 'start_time', 'startTime'))) / 1000)
      .filter((x) => Number.isFinite(x) && x >= 0)
    out.push({
      key: String(pick(p, 'key', 'process_definition_key', 'processDefinitionKey') ?? ''),
      name: String(pick(p, 'name', 'process_name') ?? ''),
      version: pick(p, 'version') ?? null,
      active: active.length,
      ended: ended.length,
      avgSeconds: secs.length ? Math.round(secs.reduce((a, b) => a + b, 0) / secs.length) : null,
      sample: { process: Object.keys(p).slice(0, 12), instance: Object.keys(active[0] ?? ended[0] ?? {}).slice(0, 12) },
    })
  }
  return out
}

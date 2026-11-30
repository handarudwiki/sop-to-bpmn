import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer as createHttps } from 'node:https'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'

const dir = mkdtempSync(path.join(tmpdir(), 'ff-auth-'))
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${dir}/key.pem`, '-out', `${dir}/cert.pem`, '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'], { stdio: 'ignore' })
const users: Record<string, object> = { alice: { sub: 'a-1', name: 'Alice', preferred_username: 'alice' }, bob: { sub: 'b-2', name: 'Bob', preferred_username: 'bob' } }
const token = (u: string) => ({ access_token: `h.${Buffer.from(JSON.stringify(users[u])).toString('base64url')}.s`, refresh_token: u, expires_in: 300, refresh_expires_in: 1800 })
const idp = createHttps({ key: readFileSync(`${dir}/key.pem`), cert: readFileSync(`${dir}/cert.pem`) }, (req, res) => {
  let body = ''
  req.on('data', (c) => (body += c))
  req.on('end', () => {
    res.setHeader('Content-Type', 'application/json')
    if (req.url?.endsWith('/openid-connect/token')) {
      const f = new URLSearchParams(body)
      return res.end(JSON.stringify(token(f.get('code') ?? f.get('refresh_token') ?? '')))
    }
    if (req.url?.startsWith('/api/v1/tenant/tenants')) return res.end(JSON.stringify({ data: [{ id: 1, slug: 'flowforge-demo' }] }))
    res.statusCode = 404
    res.end('{}')
  })
})
await new Promise<void>((r) => idp.listen(0, r))
const idpPort = (idp.address() as { port: number }).port

type Reply = { status: number; headers: Record<string, string | string[] | undefined>; body: string }
const call = (port: number, method: string, url: string, headers: Record<string, string> = {}, body?: string) =>
  new Promise<Reply>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path: url, headers: { Host: `localhost:${port}`, ...headers } }, (res) => {
      let b = ''
      res.on('data', (c) => (b += c))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: b }))
    })
    req.on('error', reject)
    req.end(body)
  })

async function boot(mode: 'per-user' | 'shared', port: number) {
  const env = `${dir}/env-${mode}`
  writeFileSync(env, [`AK_BASE_URL=https://localhost:${idpPort}`, `AK_CA_FILE=${dir}/cert.pem`, 'AK_TENANT_SLUG=flowforge-demo', `AK_REDIRECT_URI=http://localhost:${port}/api/ak/callback`, `AK_SESSION=${mode}`].join('\n'))
  const child = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env: { ...process.env, FF_ENV_FILE: env, PORT: String(port) }, stdio: 'ignore' })
  for (let i = 0; i < 60; i++) {
    const ok = await call(port, 'GET', '/api/health').then((r) => r.status === 200, () => false)
    if (ok) return child
    await new Promise((r) => setTimeout(r, 250))
  }
  child.kill()
  throw new Error('server uji tidak menyala')
}

async function login(port: number, user: string) {
  const r1 = await call(port, 'GET', '/api/ak/login?return=%2F%23%2Fworkspace')
  assert.equal(r1.status, 302)
  const state = new URL(String(r1.headers.location)).searchParams.get('state')!
  const r2 = await call(port, 'GET', `/api/ak/callback?code=${user}&state=${state}`)
  assert.equal(r2.status, 302)
  assert.equal(r2.headers.location, '/#/workspace')
  const set = ([] as string[]).concat(r2.headers['set-cookie'] ?? [])
  return set.find((c) => c.startsWith('ff_ak='))?.split(';')[0]
}
const status = async (port: number, cookie?: string) => JSON.parse((await call(port, 'GET', '/api/ak/status', cookie ? { Cookie: cookie } : {})).body)
const post = (port: number, url: string, cookie?: string) =>
  call(port, 'POST', url, { 'Content-Type': 'application/json', 'X-FlowForge': '1', ...(cookie ? { Cookie: cookie } : {}) }, '{}')

const p1 = 18791
const app = await boot('per-user', p1)
try {
  const a = await login(p1, 'alice')
  const b = await login(p1, 'bob')
  assert.ok(a && b && a !== b, 'setiap login mendapat cookie sesi sendiri')
  assert.equal((await status(p1, a)).user.name, 'Alice')
  assert.equal((await status(p1, b)).user.name, 'Bob')
  assert.equal((await status(p1)).connected, false, 'tanpa cookie tidak ikut sesi orang lain')
  assert.equal((await post(p1, '/api/compile', b)).status, 400, 'Bob lolos auth (lalu ditolak validasi)')
  assert.equal((await post(p1, '/api/compile')).status, 401)
  assert.equal((await post(p1, '/api/ak/logout', a)).status, 200)
  assert.equal((await status(p1, a)).connected, false, 'logout Alice')
  assert.equal((await status(p1, b)).connected, true, 'Bob tetap masuk setelah Alice keluar')
  assert.equal((await post(p1, '/api/compile', a)).status, 401)
  assert.equal((await call(p1, 'GET', '/api/ak/status', { Host: 'flowforge.kodr.tech' })).status, 403, 'tunnel publik ditolak')
  assert.equal((await call(p1, 'POST', '/api/compile', { Cookie: b, Origin: 'https://evil.example', 'Content-Type': 'application/json' }, '{}')).status, 403, 'Origin asing ditolak')
} finally {
  app.kill()
}

const p2 = 18792
const shared = await boot('shared', p2)
try {
  assert.equal(await login(p2, 'alice'), undefined, 'mode shared tidak memakai cookie')
  assert.equal((await status(p2)).user.name, 'Alice')
} finally {
  shared.kill()
  idp.close()
}
console.log('check-auth: ok')

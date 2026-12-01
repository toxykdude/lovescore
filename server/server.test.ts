// The self-hosted server, tested in-process on a free port with a temp data dir:
// the shared repository contract (the same one the local backend passes),
// realtime delivery, photos, auth, rate limiting and static serving.
import { WebSocket } from 'ws'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { HttpRepository } from '../src/lib/repo/http.ts'
import { memoryStore } from '../src/lib/queue.ts'
import { runRepoContract } from '../src/lib/repo/contract.ts'
import { createApp, startServer, type RunningServer } from './index.ts'

let server: RunningServer
let dataDir: string
const session = () => memoryStore() // one isolated browser per repository

beforeAll(async () => {
  dataDir = mkdtempSync(join(tmpdir(), 'lovescore-test-'))
  server = await startServer({ port: 0, host: '127.0.0.1', dataDir, distDir: null })
})
afterAll(async () => {
  await server.close()
  rmSync(dataDir, { recursive: true, force: true })
})

runRepoContract(
  async () => ({
    mode: 'http',
    a: new HttpRepository(server.url, session()),
    b: new HttpRepository(server.url, session()),
    c: new HttpRepository(server.url, session()),
  }),
  { freshAccounts: true },
)

describe('self-hosted server', () => {
  const api = (method: string, path: string, body?: unknown, token?: string) =>
    fetch(`${server.url}${path}`, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })

  it('answers the health probe the client uses to detect it', async () => {
    const res = await api('GET', '/api/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, app: 'lovescore' })
  })

  it('rejects requests without a valid member token', async () => {
    expect((await api('GET', '/api/room')).status).toBe(401)
    expect((await api('GET', '/api/room', undefined, 'forged')).status).toBe(401)
    expect((await api('POST', '/api/entries', { actor_id: 'x', target_id: 'y', points: 5 })).status).toBe(401)
  })

  it('seeds presets in the requested language', async () => {
    const res = await api('POST', '/api/rooms', { displayName: 'Ana', locale: 'es' })
    const body = (await res.json()) as { room: { categories: { name: string }[] } }
    expect(body.room.categories.map((c) => c.name)).toContain('Abrazo')
  })

  it('pushes changes to connected members over the WebSocket', async () => {
    const a = new HttpRepository(server.url, session())
    const b = new HttpRepository(server.url, session())
    const couple = (await a.createRoom('Alex')).ok ? await a.loadRoom() : null
    expect(couple).not.toBeNull()
    const code = couple!.couple.invite_code
    await b.joinRoom(code, 'Sam')
    const tokenA = (await a.getSession())!.token
    const ws = new WebSocket(server.url.replace('http:', 'ws:') + '/ws')
    const changes: unknown[] = []
    await new Promise<void>((resolve, reject) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(String(raw)) as { type: string }
        if (msg.type === 'ready') resolve()
        if (msg.type === 'change') changes.push(msg)
      })
      ws.on('error', reject)
        ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', token: tokenA })))
    })
    const roomA = (await a.loadRoom())!
    await b.addEntry({ actor_id: roomA.players[1]!.id, target_id: roomA.players[0]!.id, category_id: null, category_label: '☕ Test', points: 5 })
    await new Promise((r) => setTimeout(r, 150))
    ws.close()
    expect(changes.length).toBeGreaterThan(0)
  })

  it('stores and serves photos only to members', async () => {
    const a = new HttpRepository(server.url, session())
    const b = new HttpRepository(server.url, session())
    const outsider = new HttpRepository(server.url, session())
    await a.createRoom('Alex')
    await b.joinRoom((await a.loadRoom())!.couple.invite_code, 'Sam')
    const room = (await a.loadRoom())! // both members now
    const added = await a.addEntry({ actor_id: room.players[0]!.id, target_id: room.players[1]!.id, category_id: null, category_label: null, points: 1 })
    expect(added.ok).toBe(true)
    if (!added.ok) return
    const uploaded = await a.uploadPhoto(added.value.id, new Blob([new Uint8Array([255, 216, 255, 1, 2, 3])], { type: 'image/jpeg' }))
    expect(uploaded.ok && uploaded.value.startsWith('api:')).toBe(true)
    expect(await b.photoUrl(uploaded.ok ? uploaded.value : null)).toBeTruthy()
    expect(await outsider.photoUrl(uploaded.ok ? uploaded.value : null)).toBeNull()
    const direct = await fetch(`${server.url}/api/photos/${added.value.id}`)
    expect(direct.status).toBe(401)
  })

  it('serves the web build with an SPA fallback and blocks path traversal', async () => {
    const dist = join(mkdtempSync(join(tmpdir(), 'lovescore-dist-')), 'dist')
    mkdirSync(join(dist, 'assets'), { recursive: true })
    writeFileSync(join(dist, 'index.html'), '<!doctype html><div id="root"></div>')
    writeFileSync(join(dist, 'assets', 'app.js'), 'console.log(1)')
    const web = await startServer({ port: 0, host: '127.0.0.1', dataDir: join(dist, '..', 'data'), distDir: dist })
    try {
      const home = await fetch(`${web.url}/`)
      expect(home.status).toBe(200)
      expect(home.headers.get('content-type')).toContain('text/html')
      expect(home.headers.get('content-security-policy')).toContain("default-src 'self'")
      expect((await fetch(`${web.url}/assets/app.js`)).headers.get('cache-control')).toContain('immutable')
      const deep = await fetch(`${web.url}/feed`, { headers: { accept: 'text/html' } })
      expect(await deep.text()).toContain('<div id="root">')
      expect((await fetch(`${web.url}/..%2F..%2Fpackage.json`)).status).toBe(404)
    } finally {
      await web.close()
      rmSync(join(dist, '..'), { recursive: true, force: true })
    }
  })

  it('handles malformed JSON and oversized bodies gracefully', async () => {
    const a = new HttpRepository(server.url, session())
    await a.createRoom('Alex')
    const token = (await a.getSession())!.token
    const bad = await fetch(`${server.url}/api/entries`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: '{nope' })
    expect(bad.status).toBe(400)
    expect((await bad.json()).error).toContain('INVALID_JSON')
    const big = await fetch(`${server.url}/api/photos/x`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: 'a'.repeat(2 * 1024 * 1024 + 1) })
    expect(big.status).toBe(413)
  })

// Runs last: it blocks joins from this IP for the rest of the suite.
  it('rate-limits join attempts', async () => {
    let last = 200
    for (let i = 0; i < 31; i++) last = (await api('POST', '/api/rooms/join', { code: 'ZZZZZZ', displayName: 'X' })).status
    expect(last).toBe(429)
  })

  it('exposes an in-process app object', () => {
    expect(typeof createApp).toBe('function')
  })
})

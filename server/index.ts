// LoveScore self-hosted server: one Node process that serves the web build,
// the JSON API and a WebSocket for realtime sync, backed by SQLite.
//
//   npm start                      # serves dist/ + API on http://localhost:3000
//   PORT=8080 DATA_DIR=/data npm start
//
// Rooms are protected by secret member tokens (no accounts): whoever creates a
// room or joins with the invite code holds a token; nothing else is accepted.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { WebSocketServer, type WebSocket } from 'ws'
import { Hub } from './hub.ts'
import { ApiError, Store, type Session } from './store.ts'
import { corsHeaders, clientIp, readBody, readJson, RateLimiter, serveStatic, sendError, sendJson } from './http.ts'
import { loadConfig } from './config.ts'
import type { CategoryInput, EntryPatch, NewEntryInput, ProfilePatch, RewardInput, Status } from '../src/lib/types.ts'

export interface AppOptions {
  dataDir: string
  distDir: string | null
  allowedOrigins: string[]
  store?: Store
  version?: string
}

interface Ctx {
  req: IncomingMessage
  res: ServerResponse
  params: Record<string, string>
  body: Record<string, unknown>
  session: Session
  store: Store
  hub: Hub
  changed: () => void
}

type Handler = (ctx: Ctx) => unknown | Promise<unknown>

const str = (v: unknown, name: string): string => {
  if (typeof v !== 'string') throw new ApiError(400, 'INVALID_JSON', `${name} is required`)
  return v
}
const num = (v: unknown, name: string): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new ApiError(400, 'INVALID_JSON', `${name} must be a number`)
  return v
}
const bool = (v: unknown, name: string): boolean => {
  if (typeof v !== 'boolean') throw new ApiError(400, 'INVALID_JSON', `${name} must be a boolean`)
  return v
}
const optStr = (v: unknown): string | null => (typeof v === 'string' ? v : null)

export function readVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as { name?: string; version?: string }
    return pkg.name === 'lovescore' && pkg.version ? pkg.version : 'dev'
  } catch {
    return 'dev'
  }
}

/** Builds the request handler and WebSocket server (no listening here, so tests can mount it). */
export function createApp(options: AppOptions) {
  const store = options.store ?? new Store(options.dataDir)
  const hub = new Hub()
  const joinLimiter = new RateLimiter(30, 10 * 60_000) // 30 join attempts per IP per 10 minutes
  const createLimiter = new RateLimiter(30, 10 * 60_000)
  const version = options.version ?? readVersion()

  const routes: Array<{ method: string; pattern: RegExp; keys: string[]; handler: Handler; public?: boolean; raw?: boolean }> = []
  const route = (method: string, path: string, handler: Handler, isPublic = false, raw = false) => {
    const keys: string[] = []
    const pattern = new RegExp(`^${path.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)'))}$`)
    routes.push({ method, pattern, keys, handler, public: isPublic, raw })
  }

  // Public
  route('GET', '/api/health', ({ res }) => sendJson(res, 200, { ok: true, app: 'lovescore', version }), true)
  route(
    'POST',
    '/api/rooms',
    (ctx) => {
      if (!createLimiter.allow(clientIp(ctx.req))) throw new ApiError(429, 'RATE_LIMITED', 'too many rooms created, wait a bit')
      const { token, playerId, couple } = ctx.store.createRoom(str(ctx.body.displayName, 'displayName'), optStr(ctx.body.locale) ?? 'en')
      sendJson(ctx.res, 201, { token, playerId, room: ctx.store.getRoom(couple.id) })
    },
    true,
  )
  route(
    'POST',
    '/api/rooms/join',
    (ctx) => {
      if (!joinLimiter.allow(clientIp(ctx.req))) throw new ApiError(429, 'RATE_LIMITED', 'too many attempts, wait a bit')
      const { token, playerId, couple } = ctx.store.joinRoom(str(ctx.body.code, 'code'), str(ctx.body.displayName, 'displayName'))
      ctx.hub.broadcast(couple.id, { type: 'change' }) // the partner learns someone joined
      sendJson(ctx.res, 200, { token, playerId, room: ctx.store.getRoom(couple.id) })
    },
    true,
  )

  // Room
  route('GET', '/api/room', ({ res, session, store }) => sendJson(res, 200, store.getRoom(session.coupleId)))
  const mutate = <T,>(run: (ctx: Ctx) => T, status = 200) => (ctx: Ctx) => {
    const result = run(ctx)
    ctx.changed()
    sendJson(ctx.res, status, result ?? { ok: true })
  }
  route('PATCH', '/api/profile', mutate((ctx) => void ctx.store.updateProfile(ctx.session, profilePatch(ctx.body))))
  route('GET', '/api/audit', ({ res, session, store }) => sendJson(res, 200, store.loadAudit(session.coupleId)))

  // Entries
  route('POST', '/api/entries', mutate((ctx) => ctx.store.addEntry(ctx.session, entryInput(ctx.body)), 201))
  route('PATCH', '/api/entries/:id', mutate((ctx) => ctx.store.updateEntry(ctx.session, ctx.params.id!, entryPatch(ctx.body))))
  route('POST', '/api/entries/:id/status', mutate((ctx) => ctx.store.setStatus(ctx.session, ctx.params.id!, status(ctx.body.status), optStr(ctx.body.comment) ?? undefined)))
  route('DELETE', '/api/entries/:id', mutate((ctx) => void ctx.store.deleteEntry(ctx.session, ctx.params.id!)))

  // Categories & rewards
  route('POST', '/api/categories', mutate((ctx) => ctx.store.saveCategory(ctx.session, categoryInput(ctx.body)), 201))
  route('PATCH', '/api/categories/:id', mutate((ctx) => ctx.store.saveCategory(ctx.session, { ...categoryInput(ctx.body), id: ctx.params.id })))
  route('DELETE', '/api/categories/:id', mutate((ctx) => void ctx.store.deleteCategory(ctx.session, ctx.params.id!)))
  route('POST', '/api/rewards', mutate((ctx) => ctx.store.saveReward(ctx.session, rewardInput(ctx.body)), 201))
  route('PATCH', '/api/rewards/:id', mutate((ctx) => ctx.store.saveReward(ctx.session, { ...rewardInput(ctx.body), id: ctx.params.id })))
  route('DELETE', '/api/rewards/:id', mutate((ctx) => void ctx.store.deleteReward(ctx.session, ctx.params.id!)))
  route('POST', '/api/rewards/:id/claim', mutate((ctx) => void ctx.store.claimReward(ctx.session, ctx.params.id!)))
  route('POST', '/api/rewards/:id/unclaim', mutate((ctx) => void ctx.store.unclaimReward(ctx.session, ctx.params.id!)))

  // Relationship health
  route('POST', '/api/couple/frozen', mutate((ctx) => void ctx.store.setFrozen(ctx.session, bool(ctx.body.frozen, 'frozen'))))
  route('POST', '/api/couple/reset-season', mutate((ctx) => void ctx.store.resetSeason(ctx.session)))

  // Demo data
  route('POST', '/api/demo', mutate((ctx) => void ctx.store.loadDemo(ctx.session, optStr(ctx.body.locale) ?? 'en')))
  route('DELETE', '/api/demo', mutate((ctx) => ({ removed: ctx.store.removeDemo(ctx.session) })))

  // Photos (raw JPEG body)
  route('POST', '/api/photos/:entryId', async (ctx) => {
    const data = await readBody(ctx.req, 2 * 1024 * 1024)
    if (data.length === 0) throw new ApiError(400, 'INVALID_IMAGE', 'empty upload')
    const path = ctx.store.savePhoto(ctx.session.coupleId, ctx.params.entryId!, data)
    sendJson(ctx.res, 201, { path })
  }, false, true)
  route('GET', '/api/photos/:entryId', (ctx) => {
    const data = ctx.store.readPhoto(ctx.session.coupleId, ctx.params.entryId!)
    if (!data) throw new ApiError(404, 'NOT_FOUND', 'photo not found')
    ctx.res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': data.length, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' })
    ctx.res.end(data)
  })

  // ---- realtime -------------------------------------------------------------
  type AuthedSocket = WebSocket & { session?: Session }
  const wss = new WebSocketServer({ noServer: true })
  wss.on('connection', (ws: AuthedSocket) => {
    let authed = false
    const timeout = setTimeout(() => !authed && ws.close(4000, 'authentication timeout'), 10_000)
    ws.on('message', (raw) => {
      let msg: Record<string, unknown>
      try {
        msg = JSON.parse(String(raw))
      } catch {
        return
      }
      if (!authed) {
        if (msg.type !== 'auth' || typeof msg.token !== 'string') return ws.close(4001)
        authed = true
        clearTimeout(timeout)
        const session = store.authenticate(msg.token)
        if (!session) {
          ws.send(JSON.stringify({ type: 'error', error: 'UNAUTHENTICATED: invalid token' }))
          ws.close(4001)
          return
        }
        ws.session = session
        hub.add(session.coupleId, ws)
        ws.send(JSON.stringify({ type: 'ready' }))
        return
      }
      if (msg.type === 'ping') ws.send(JSON.stringify({ type: 'pong' }))
    })
    ws.on('close', () => {
      clearTimeout(timeout)
      if (ws.session) hub.remove(ws.session.coupleId, ws)
    })
  })

  // ---- HTTP -----------------------------------------------------------------
  const handler = async (req: IncomingMessage, res: ServerResponse) => {
    const cors = corsHeaders(req.headers.origin, options.allowedOrigins)
    try {
      if (req.method === 'OPTIONS' && Object.keys(cors).length) {
        res.writeHead(204, cors)
        return res.end()
      }
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (url.pathname === '/ws') return sendJson(res, 426, { error: 'UPGRADE_REQUIRED: use the WebSocket endpoint' }, cors)
      if (!url.pathname.startsWith('/api/')) {
        if (options.distDir && req.method === 'GET' && serveStatic(req, res, url.pathname, options.distDir)) return
        return sendJson(res, 404, { error: 'NOT_FOUND: nothing here. Set DIST_DIR to serve the web app.' }, cors)
      }
      const match = routes.find((r) => r.method === req.method && r.pattern.test(url.pathname))
      if (!match) return sendJson(res, 404, { error: 'NOT_FOUND: unknown endpoint' }, cors)
      const m = match.pattern.exec(url.pathname)!
      const params: Record<string, string> = {}
      match.keys.forEach((k, i) => (params[k] = m[i + 1]!))
      const body = req.method === 'GET' || req.method === 'DELETE' || match.raw ? {} : await readJson(req)
      let session: Session | null = null
      if (!match.public) {
        const header = req.headers.authorization ?? ''
        const token = header.startsWith('Bearer ') ? header.slice(7) : ''
        session = store.authenticate(token)
        if (!session) return sendJson(res, 401, { error: 'UNAUTHENTICATED: sign in first' }, cors)
      }
      const changed = () => session && hub.broadcast(session.coupleId, { type: 'change' })
      await match.handler({ req, res, params, body, session: session!, store, hub, changed })
    } catch (err) {
      sendError(res, err)
    }
  }

  return {
    handler,
    handleUpgrade: (req: IncomingMessage, socket: import('node:stream').Duplex, head: Buffer) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (url.pathname !== '/ws') return socket.destroy()
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
    },
    store,
    hub,
    close: () => {
      for (const ws of wss.clients) ws.terminate()
      wss.close()
      store.close()
    },
  }
}

export interface RunningServer {
  url: string
  port: number
  store: Store
  close: () => Promise<void>
}

/** Starts a listening server. `port: 0` picks a free port (used by tests). */
export function startServer(opts: { port?: number; host?: string; dataDir: string; distDir?: string | null; allowedOrigins?: string[] }): Promise<RunningServer> {
  const app = createApp({ dataDir: opts.dataDir, distDir: opts.distDir === undefined ? join(process.cwd(), 'dist') : opts.distDir, allowedOrigins: opts.allowedOrigins ?? [] })
  const server: Server = createServer(app.handler)
  server.on('upgrade', (req, socket, head) => app.handleUpgrade(req, socket, head))
  const port = opts.port ?? 3000
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, opts.host ?? '0.0.0.0', () => {
      const address = server.address()
      const actual = typeof address === 'object' && address ? address.port : port
      resolve({
        url: `http://127.0.0.1:${actual}`,
        port: actual,
        store: app.store,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done())
            app.close()
          }),
      })
    })
  })
}

// ---- body → domain input ----------------------------------------------------
function profilePatch(b: Record<string, unknown>): ProfilePatch {
  return { display_name: str(b.display_name, 'display_name'), color: str(b.color, 'color'), avatar: str(b.avatar, 'avatar') }
}
function entryInput(b: Record<string, unknown>): NewEntryInput & { id?: string } {
  return {
    id: optStr(b.id) ?? undefined,
    actor_id: str(b.actor_id, 'actor_id'),
    target_id: str(b.target_id, 'target_id'),
    category_id: optStr(b.category_id),
    category_label: optStr(b.category_label),
    points: num(b.points, 'points'),
    note: optStr(b.note),
    created_at: optStr(b.created_at) ?? undefined,
  }
}
function entryPatch(b: Record<string, unknown>): EntryPatch {
  const patch: EntryPatch = {}
  if ('points' in b) patch.points = num(b.points, 'points')
  if ('note' in b) patch.note = optStr(b.note)
  if ('category_id' in b) patch.category_id = optStr(b.category_id)
  if ('category_label' in b) patch.category_label = optStr(b.category_label)
  if ('photo_url' in b) patch.photo_url = optStr(b.photo_url)
  return patch
}
function categoryInput(b: Record<string, unknown>): CategoryInput {
  return { id: optStr(b.id) ?? undefined, name: str(b.name, 'name'), emoji: str(b.emoji, 'emoji'), default_points: num(b.default_points, 'default_points'), type: 'good', sort: num(b.sort, 'sort') }
}
function rewardInput(b: Record<string, unknown>): RewardInput {
  return { id: optStr(b.id) ?? undefined, threshold: num(b.threshold, 'threshold'), title: str(b.title, 'title'), emoji: str(b.emoji, 'emoji'), sort: num(b.sort, 'sort') }
}
function status(v: unknown): Status {
  if (v !== 'active' && v !== 'disputed' && v !== 'forgiven') throw new ApiError(400, 'INVALID_STATUS', 'unknown status')
  return v
}

// Run when executed directly (`node dist-server/server/index.js`).
if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const config = loadConfig()
  startServer({ port: config.port, host: config.host, dataDir: config.dataDir, distDir: config.distDir, allowedOrigins: config.allowedOrigins })
    .then((s) => {
      console.log(`LoveScore ${readVersion()} listening on http://${config.host}:${s.port} (data: ${config.dataDir}${config.distDir ? `, web: ${config.distDir}` : ', API only'})`)
      const shutdown = () => void s.close().then(() => process.exit(0))
      process.on('SIGINT', shutdown)
      process.on('SIGTERM', shutdown)
    })
    .catch((err) => {
      console.error('Failed to start', err)
      process.exit(1)
    })
}

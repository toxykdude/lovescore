// Minimal HTTP helpers: JSON bodies with a size limit, JSON responses, static
// file serving for the web build, security headers and a tiny rate limiter.
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, resolve, sep } from 'node:path'
import { ApiError } from './store.ts'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
}

export function sendJson(res: import('node:http').ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}) {
  const data = JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(data), 'Cache-Control': 'no-store', ...extra })
  res.end(data)
}

export function sendError(res: import('node:http').ServerResponse, err: unknown) {
  if (err instanceof ApiError) return sendJson(res, err.status, { error: err.message }, err.status === 413 ? { Connection: 'close' } : {})
  console.error('lovescore: unhandled error', err)
  return sendJson(res, 500, { error: 'INTERNAL: something went wrong on the server' })
}

/** Reads a request body up to `limit` bytes; rejects with 413 beyond that. */
export function readBody(req: import('node:http').IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolvePromise, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) {
        // Stop reading; the handler answers 413 and the connection is closed after.
        req.pause()
        reject(new ApiError(413, 'TOO_LARGE', 'request body too large'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolvePromise(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

export async function readJson(req: import('node:http').IncomingMessage, limit = 64 * 1024): Promise<Record<string, unknown>> {
  const body = await readBody(req, limit)
  if (body.length === 0) return {}
  try {
    const parsed: unknown = JSON.parse(body.toString('utf8'))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
    return parsed as Record<string, unknown>
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'request body must be a JSON object')
  }
}

const BASE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  // The app only loads same-origin code; connect-src allows websockets and the optional Supabase backend.
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' ws: wss: https:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
}

export function corsHeaders(origin: string | undefined, allowed: string[]): Record<string, string> {
  if (origin && (allowed.includes(origin) || allowed.includes('*'))) {
    return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS', 'Access-Control-Max-Age': '86400' }
  }
  return {}
}

/** Serves the web build from `distDir` with an index.html fallback. Returns false when nothing was served. */
export function serveStatic(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, pathname: string, distDir: string): boolean {
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return false
  }
  const root = resolve(distDir)
  let file = resolve(join(root, `.${decoded}`))
  if (file !== root && !file.startsWith(root + sep)) return false // path traversal
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
  if (!existsSync(file)) {
    // SPA fallback (hash routing rarely needs it, direct hits to /feed etc. do)
    if (!req.url?.startsWith('/api/') && acceptsHtml(req)) file = join(root, 'index.html')
    else return false
  }
  const ext = extname(file).toLowerCase()
  const immutable = file.includes(`${sep}assets${sep}`) || file.includes(`${sep}fonts${sep}`) || file.endsWith('.webmanifest')
  const headers: Record<string, string> = {
    ...BASE_HEADERS,
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'Cache-Control': file.endsWith('sw.js') ? 'public, max-age=0, must-revalidate' : immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
  }
  res.writeHead(200, headers)
  createReadStream(file).pipe(res)
  return true
}

function acceptsHtml(req: import('node:http').IncomingMessage): boolean {
  return (req.headers.accept ?? '').includes('text/html')
}

/** Fixed-window rate limiter per key (e.g. IP) kept in memory. */
export class RateLimiter {
  private hits = new Map<string, number[]>()
  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Returns true when allowed; records the attempt. */
  allow(key: string): boolean {
    const since = Date.now() - this.windowMs
    const recent = (this.hits.get(key) ?? []).filter((t) => t > since)
    if (recent.length >= this.limit) {
      this.hits.set(key, recent)
      return false
    }
    recent.push(Date.now())
    this.hits.set(key, recent)
    if (this.hits.size > 10_000) this.prune()
    return true
  }

  private prune() {
    const since = Date.now() - this.windowMs
    for (const [key, times] of this.hits) if (!times.some((t) => t > since)) this.hits.delete(key)
  }
}

export function clientIp(req: import('node:http').IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded.length > 0) return forwarded.split(',')[0]!.trim()
  return req.socket.remoteAddress ?? 'unknown'
}

// Server configuration from environment variables. Everything has a sensible
// default so `npm start` works with zero configuration.
import { resolve } from 'node:path'

export interface ServerConfig {
  port: number
  host: string
  /** SQLite database and photos live here. Mount a volume here in containers. */
  dataDir: string
  /** Web build to serve on the same origin. Set to an empty string to run the API alone. */
  distDir: string | null
  /** Extra origins allowed to call the API (when the web app is hosted elsewhere). */
  allowedOrigins: string[]
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const dist = env.DIST_DIR ?? resolve(process.cwd(), 'dist')
  return {
    port: Number(env.PORT) || 3000,
    host: env.HOST || '0.0.0.0',
    dataDir: resolve(env.DATA_DIR ?? resolve(process.cwd(), 'data')),
    distDir: dist === '' ? null : resolve(dist),
    allowedOrigins: (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  }
}

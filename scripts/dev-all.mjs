// Development with the real self-hosted backend: compiles the server on change,
// runs it on :3000 and starts Vite (which proxies /api and /ws to it).
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'

const node = process.execPath
mkdirSync('data-dev', { recursive: true })
const procs = [
  spawn(node, ['node_modules/typescript/bin/tsc', '-p', 'server/tsconfig.json', '--watch', '--preserveWatchOutput'], { stdio: 'inherit' }),
  spawn(node, ['--disable-warning=ExperimentalWarning', '--watch', 'dist-server/server/index.js'], { stdio: 'inherit', env: { ...process.env, PORT: '3000', DATA_DIR: 'data-dev' } }),
  spawn(node, ['node_modules/vite/bin/vite.js'], { stdio: 'inherit' }),
]
const shutdown = () => {
  for (const p of procs) p.kill('SIGTERM')
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
for (const p of procs) p.on('exit', shutdown)

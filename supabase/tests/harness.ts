// SQL test harness: runs the real migrations against an embedded Postgres
// (PGlite) by default, or a real Postgres when DATABASE_URL is set.
// Every statement in a test runs as the `authenticated` role with a forged JWT
// claim, which is exactly how Supabase exposes Postgres over its API.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const here = dirname(fileURLToPath(import.meta.url))
const migrations = ['0001_schema.sql', '0002_guardrails.sql', '0003_storage.sql', '0004_realtime.sql', '0005_audit_fix.sql', '0006_realtime_deletes.sql', '0007_room_events.sql']

export const sql = (name: string) => readFileSync(join(here, name), 'utf8')
export const migrationSql = () => migrations.map((m) => readFileSync(join(here, '..', 'migrations', m), 'utf8'))

/** Three fake auth users: a couple (A, B) and an outsider (C). */
export const U = {
  a: '00000000-0000-0000-0000-0000000000a1',
  b: '00000000-0000-0000-0000-0000000000b2',
  c: '00000000-0000-0000-0000-0000000000c3',
}

export interface SqlDriver {
  exec(query: string): Promise<void>
  rows<T = Record<string, unknown>>(query: string, params?: unknown[]): Promise<T[]>
  /** Run `fn` in one transaction, as `userId` (or as anon when null). */
  as<T>(userId: string | null, fn: (tx: SqlDriver) => Promise<T>): Promise<T>
  /** Wipe every couple-owned table between tests (runs as the superuser). */
  reset(): Promise<void>
  close(): Promise<void>
}

const TABLES = ['room_events', 'audit_log', 'entries', 'rewards', 'categories', 'users', 'couples', 'storage.objects', 'storage.buckets', 'auth.users']

type Runner = {
  // Multi-statement scripts (migrations). Simple protocol, no parameters.
  script(text: string): Promise<void>
  // One statement with optional parameters. Extended protocol.
  run(text: string, params?: unknown[]): Promise<{ rows: unknown[] }>
}

function wrap(conn: Runner, inTx: (fn: (r: Runner) => Promise<unknown>) => Promise<unknown>): SqlDriver {
  const driver: SqlDriver = {
    async exec(query) {
      await conn.script(query)
    },
    async rows<T>(query: string, params?: unknown[]) {
      return (await conn.run(query, params)).rows as T[]
    },
    async as<T2>(userId: string | null, fn: (tx: SqlDriver) => Promise<T2>) {
      return (await inTx(async (tx) => {
        await tx.script(userId === null ? 'set local role anon' : 'set local role authenticated')
        if (userId !== null) {
          await tx.run("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: 'authenticated' })])
        }
        const scoped: SqlDriver = {
          exec: async (q) => void (await tx.script(q)),
          rows: async <T>(q: string, p?: unknown[]) => (await tx.run(q, p)).rows as T[],
          as: () => Promise.reject(new Error('nested as() is not supported')),
          reset: () => Promise.reject(new Error('reset() runs outside as()')),
          close: () => Promise.resolve(),
        }
        return fn(scoped)
      })) as T2
    },
    async reset() {
      await conn.script(`truncate table ${TABLES.map((t) => (t.includes('.') ? t : 'public.' + t)).join(', ')} restart identity cascade`)
      await conn.run(
        `insert into auth.users(id, email) values ($1,'a@t.io'),($2,'b@t.io'),($3,'c@t.io')
         on conflict (id) do nothing`,
        [U.a, U.b, U.c],
      )
    },
    async close() {},
  }
  return driver
}

export async function createTestDb(): Promise<SqlDriver & { flavor: string }> {
  const url = process.env.DATABASE_URL
  if (url) {
    const { default: pg } = await import('pg')
    const client = new pg.Client({ connectionString: url })
    await client.connect()
    const conn: Runner = {
      async script(text) {
        await client.query(text)
      },
      async run(text, params) {
        return (await client.query(text, params ?? [])) as { rows: unknown[] }
      },
    }
    const driver = wrap(conn, async (fn) => {
      await client.query('begin')
      try {
        const result = await fn(conn)
        await client.query('commit')
        return result
      } catch (e) {
        await client.query('rollback')
        throw e
      }
    })
    return Object.assign(driver, { flavor: 'postgres' })
  }
  const db = new PGlite()
  const conn: Runner = {
    script: async (text) => {
      await db.exec(text)
    },
    run: (text, params) => db.query(text, params ?? []),
  }
  const driver = wrap(conn, (fn) =>
    db.transaction((tx) =>
      fn({
        script: async (t) => {
          await tx.exec(t)
        },
        run: (t, p) => tx.query(t, p ?? []),
      }),
    ),
  )
  return Object.assign(driver, { flavor: 'pglite' })
}

export async function migratedTestDb() {
  const db = await createTestDb()
  // Start from a clean slate every run (matters for a persistent Postgres).
  await db.exec('drop schema if exists public cascade; drop schema if exists auth cascade; drop schema if exists storage cascade; create schema if not exists public;')
  await db.exec(sql('bootstrap.sql'))
  for (const m of migrationSql()) await db.exec(m)
  return db
}

/** Pair A (creates) and B (joins) and return the invite code. */
export async function pairCouple(db: SqlDriver, nameA = 'Alex', nameB = 'Sam') {
  const couple = await db.as(U.a, (tx) =>
    tx.rows<{ id: string; code: string }>('with c as (select create_couple($1) as c) select (c).id as id, (c).invite_code as code from c', [nameA]),
  )
  const created = couple[0]!
  await db.as(U.b, (tx) => tx.rows('select join_couple($1, $2)', [created.code, nameB]))
  return created
}

/** Insert one entry as `logger`; returns the inserted row. */
export async function logEntry(
  db: SqlDriver,
  logger: string,
  e: { couple: string; actor: string; target: string; points: number; note?: string; created_at?: string; category?: string | null },
) {
  const rows = await db.as(logger, (tx) =>
    tx.rows(
      `insert into entries(couple_id, actor_id, target_id, category_id, points, note, created_at)
       values ($1,$2,$3,$4,$5,$6,coalesce($7, now())) returning *`,
      [e.couple, e.actor, e.target, e.category ?? null, e.points, e.note ?? null, e.created_at ?? null],
    ),
  )
  return rows[0]!
}

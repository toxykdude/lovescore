import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { U, logEntry, migratedTestDb, pairCouple } from './harness'
import type { SqlDriver } from './harness'

interface EntryRow {
  id: string
  category_id: string | null
  points: number
  status: string
  dispute_note: string | null
  logged_by: string
  category_label: string | null
  updated_at: string | Date
}

interface AuditRow {
  table_name: string
  action: string
  by_user: string
  detail: { old: { status: string } | null; new: { status: string; dispute_note?: string } | null }
}

const totalsOf = async (db: SqlDriver) =>
  db.as(U.a, (tx) =>
    tx.rows<{ actor_id: string; total: number }>(
      "select actor_id, coalesce(sum(points), 0)::int as total from entries where status = 'active' group by actor_id order by actor_id",
    ),
  )
const sum = (rows: { actor_id: string; total: number }[], id: string) => rows.find((r) => r.actor_id === id)?.total ?? 0

// Relationship-health guardrails and the dispute / forgive flow, at the database level.
describe('guardrails and dispute/forgive flow', () => {
  let db: SqlDriver & { flavor: string }
  let couple: { id: string; code: string }
  const bad = { couple: '', actor: U.a, target: U.b, points: -4 }

  beforeAll(async () => {
    db = await migratedTestDb()
  })
  afterAll(async () => {
    await db.close()
  })
  beforeEach(async () => {
    await db.reset()
    couple = await pairCouple(db)
    bad.couple = couple.id
  })

  it('records the real logger, never a spoofed one', async () => {
    const rows = await db.as(U.a, (tx) =>
      tx.rows('insert into entries(couple_id, actor_id, target_id, logged_by, points) values ($1,$2,$3,$4,5) returning logged_by', [couple.id, U.a, U.b, U.b]),
    )
    expect(rows[0]!.logged_by).toBe(U.a)
  })

  it('keeps totals correct through dispute → accept → forgive', async () => {
    const e = await logEntry(db, U.a, bad)
    expect(sum(await totalsOf(db), U.a)).toBe(-4)

    // Only the affected partner (B) may change the status, and a dispute needs a comment.
    await expect(db.as(U.a, (tx) => tx.rows("update entries set status = 'disputed' where id = $1", [e.id]))).rejects.toThrow('ONLY_TARGET')
    await expect(db.as(U.b, (tx) => tx.rows("update entries set status = 'disputed' where id = $1", [e.id]))).rejects.toThrow('DISPUTE_NEEDS_NOTE')
    await db.as(U.b, (tx) => tx.rows("update entries set status = 'disputed', dispute_note = 'I was on a work call' where id = $1", [e.id]))
    expect(sum(await totalsOf(db), U.a)).toBe(0) // paused

    // Accept: back to active, the comment is cleared (it stays in the audit log).
    await db.as(U.b, (tx) => tx.rows("update entries set status = 'active' where id = $1", [e.id]))
    let row = (await db.as(U.a, (tx) => tx.rows<EntryRow>('select * from entries where id = $1', [e.id])))[0]!
    expect(row.status).toBe('active')
    expect(row.dispute_note).toBeNull()
    expect(sum(await totalsOf(db), U.a)).toBe(-4)

    // Forgive: voids the negative points for good.
    await db.as(U.b, (tx) => tx.rows("update entries set status = 'forgiven' where id = $1", [e.id]))
    row = (await db.as(U.a, (tx) => tx.rows<EntryRow>('select * from entries where id = $1', [e.id])))[0]!
    expect(row.status).toBe('forgiven')
    expect(sum(await totalsOf(db), U.a)).toBe(0)
  })

  it('only lets negative entries be forgiven', async () => {
    const good = await logEntry(db, U.a, { ...bad, points: 5 })
    await expect(db.as(U.b, (tx) => tx.rows("update entries set status = 'forgiven' where id = $1", [good.id]))).rejects.toThrow('FORGIVE_NEGATIVE_ONLY')
  })

  it('only the logger edits content, and cannot flip the sign', async () => {
    const e = await logEntry(db, U.a, bad)
    await expect(db.as(U.b, (tx) => tx.rows('update entries set points = -1 where id = $1', [e.id]))).rejects.toThrow('ONLY_LOGGER')
    await expect(db.as(U.a, (tx) => tx.rows('update entries set points = 4 where id = $1', [e.id]))).rejects.toThrow('SIGN_LOCKED')
    await db.as(U.a, (tx) => tx.rows("update entries set points = -2, note = 'it was minor' where id = $1", [e.id]))
    expect(sum(await totalsOf(db), U.a)).toBe(-2)
  })

  it('makes who-did-what immutable', async () => {
    const e = await logEntry(db, U.a, bad)
    await expect(db.as(U.a, (tx) => tx.rows('update entries set actor_id = $2 where id = $1', [e.id, U.b]))).rejects.toThrow('IMMUTABLE')
    await expect(db.as(U.a, (tx) => tx.rows('update entries set logged_by = $2 where id = $1', [e.id, U.b]))).rejects.toThrow('IMMUTABLE')
  })

  it('lets only the logger delete, and totals follow', async () => {
    const e1 = await logEntry(db, U.a, { ...bad, points: 5 })
    const e2 = await logEntry(db, U.b, { ...bad, actor: U.b, target: U.a, points: 3 })
    expect(await db.as(U.b, (tx) => tx.rows('delete from entries where id = $1 returning id', [e1.id]))).toHaveLength(0) // not the logger
    expect(await db.as(U.a, (tx) => tx.rows('delete from entries where id = $1 returning id', [e1.id]))).toHaveLength(1)
    const t = await totalsOf(db)
    expect(sum(t, U.a)).toBe(0)
    expect(sum(t, U.b)).toBe(3)
    expect(await db.as(U.b, (tx) => tx.rows('delete from entries where id = $1 returning id', [e2.id]))).toHaveLength(1)
    expect(await totalsOf(db)).toEqual([])
  })

  it('caps bad points per person per day (forgiven entries free up room)', async () => {
    for (let i = 0; i < 3; i++) await logEntry(db, U.a, { ...bad, points: -5 })
    await expect(logEntry(db, U.a, { ...bad, points: -1 })).rejects.toThrow('DAILY_CAP')
    // The other person has their own budget; good deeds are never capped.
    await logEntry(db, U.b, { ...bad, actor: U.b, target: U.a, points: -5 })
    await logEntry(db, U.a, { ...bad, points: 20 })
    // Forgiving one entry gives 5 points of room back.
    const first = await db.as(U.a, (tx) => tx.rows<EntryRow>('select id from entries order by created_at limit 1'))
    await db.as(U.b, (tx) => tx.rows("update entries set status = 'forgiven' where id = $1", [first[0]!.id]))
    await logEntry(db, U.a, { ...bad, points: -5 })
    await expect(logEntry(db, U.a, { ...bad, points: -1 })).rejects.toThrow('DAILY_CAP')
  })

  it('lets either partner call a peace treaty that freezes new entries', async () => {
    await db.as(U.b, (tx) => tx.rows('select set_frozen(true)'))
    const c = (await db.as(U.a, (tx) => tx.rows<{ frozen: boolean; frozen_by: string }>('select frozen, frozen_by from couples')))[0]!
    expect(c.frozen).toBe(true)
    expect(c.frozen_by).toBe(U.b)
    await expect(logEntry(db, U.a, bad)).rejects.toThrow('PEACE_TREATY')
    await expect(logEntry(db, U.b, bad)).rejects.toThrow('PEACE_TREATY')
  })

  it('still allows forgive / accept during a peace treaty', async () => {
    const e = await logEntry(db, U.a, bad)
    await db.as(U.a, (tx) => tx.rows('select set_frozen(true)'))
    await db.as(U.b, (tx) => tx.rows("update entries set status = 'forgiven' where id = $1", [e.id]))
    expect(sum(await totalsOf(db), U.a)).toBe(0)
    await db.as(U.b, (tx) => tx.rows('select set_frozen(false)'))
    await logEntry(db, U.a, { ...bad, points: 1 })
  })

  it('resetting the season moves the start line and un-claims rewards', async () => {
    await logEntry(db, U.a, { ...bad, points: 5 })
    await db.as(U.b, (tx) => tx.rows("update rewards set claimed_by = $1, claimed_at = now() where threshold = 100 returning id", [U.b]))
    await db.as(U.a, (tx) => tx.rows('select set_frozen(true)'))
    const before = (await db.as(U.a, (tx) => tx.rows<{ season_start: string }>('select season_start from couples')))[0]!.season_start
    await db.as(U.b, (tx) => tx.rows('select reset_season()'))
    const c = (await db.as(U.a, (tx) => tx.rows<{ season_start: string; frozen: boolean }>('select season_start, frozen from couples')))[0]!
    expect(new Date(c.season_start).getTime()).toBeGreaterThanOrEqual(new Date(before).getTime())
    expect(c.frozen).toBe(false)
    const claimed = await db.as(U.a, (tx) => tx.rows('select id from rewards where claimed_by is not null'))
    expect(claimed).toHaveLength(0)
    // History stays.
    expect(await db.as(U.a, (tx) => tx.rows('select id from entries'))).toHaveLength(1)
  })

  it('writes an append-only audit trail that both partners can read', async () => {
    const e = await logEntry(db, U.a, bad)
    await db.as(U.b, (tx) => tx.rows("update entries set status = 'disputed', dispute_note = 'nope' where id = $1", [e.id]))
    await db.as(U.b, (tx) => tx.rows("update entries set status = 'forgiven' where id = $1", [e.id]))
    await db.as(U.a, (tx) => tx.rows('delete from entries where id = $1', [e.id]))
    const log = await db.as(U.b, (tx) =>
      tx.rows<AuditRow>('select table_name, action, by_user, detail from audit_log where record_id = $1 order by id', [e.id]),
    )
    expect(log.map((l) => `${l.table_name}:${l.action}:${l.by_user}`)).toEqual([
      `entries:insert:${U.a}`,
      `entries:update:${U.b}`,
      `entries:update:${U.b}`,
      `entries:delete:${U.a}`,
    ])
    expect(log[1]!.detail.new!.dispute_note).toBe('nope') // the dispute comment survives acceptance
    expect(log[2]!.detail.old!.status).toBe('disputed')
    expect(log[3]!.detail.new).toBeNull()
    // Nobody can rewrite history, not even a member.
    await expect(db.as(U.a, (tx) => tx.rows("insert into audit_log(couple_id, table_name, action) values ($1,'entries','insert')", [couple.id]))).rejects.toThrow()
    await expect(db.as(U.a, (tx) => tx.rows("update audit_log set action = 'delete'"))).rejects.toThrow()
    await expect(db.as(U.a, (tx) => tx.rows('delete from audit_log'))).rejects.toThrow()
  })

  it('keeps history readable when a category is deleted', async () => {
    const cat = (await db.as(U.a, (tx) => tx.rows<{ id: string }>("select id from categories where name = 'Hug'")))[0]!
    const e = await logEntry(db, U.a, { ...bad, points: 2, category: cat.id })
    const row = (await db.as(U.b, (tx) => tx.rows<EntryRow>('select * from entries where id = $1', [e.id])))[0]!
    expect(row.category_label).toBe('🤗 Hug')
    await db.as(U.b, (tx) => tx.rows('delete from categories where id = $1', [cat.id]))
    const after = (await db.as(U.a, (tx) => tx.rows<EntryRow>('select * from entries where id = $1', [e.id])))[0]!
    expect(after.category_id).toBeNull()
    expect(after.category_label).toBe('🤗 Hug')
    expect(sum(await totalsOf(db), U.a)).toBe(2)
  })

  it('validates points, status and notes', async () => {
    await expect(logEntry(db, U.a, { ...bad, points: 0 })).rejects.toThrow()
    await expect(logEntry(db, U.a, { ...bad, points: 51 })).rejects.toThrow()
    await expect(logEntry(db, U.a, { ...bad, note: 'x'.repeat(281) })).rejects.toThrow()
    await expect(
      db.as(U.a, (tx) => tx.rows("insert into entries(couple_id, actor_id, target_id, points, status) values ($1,$2,$3,5,'forgiven')", [couple.id, U.a, U.b])),
    ).rejects.toThrow()
  })

  it('lets members edit their own profile only', async () => {
    await db.as(U.a, (tx) => tx.rows("update users set display_name = '  Alexandra  ', color = '#ABCDEF' where id = $1", [U.a]))
    const me = (await db.as(U.b, (tx) => tx.rows<{ display_name: string; color: string }>('select display_name, color from users where id = $1', [U.a])))[0]!
    expect(me).toEqual({ display_name: 'Alexandra', color: '#abcdef' })
    expect((await db.as(U.a, (tx) => tx.rows("update users set display_name = 'Hacked' where id = $1", [U.b]))).length).toBe(0)
    await expect(db.as(U.a, (tx) => tx.rows('update users set couple_id = null where id = $1', [U.a]))).rejects.toThrow()
  })

  it('protects the room identity (no client update/delete on couples)', async () => {
    // The grant only allows SELECT on couples, so the database itself rejects
    // any attempt to rewrite or remove a room; RLS has no update/delete policy either.
    const attempt = (sql: string) =>
      db
        .as(U.a, (tx) => tx.rows(sql))
        .then((rows) => rows.length)
        .catch(() => 0)
    expect(await attempt("update couples set invite_code = 'HACKED' returning id")).toBe(0)
    expect(await attempt('delete from couples returning id')).toBe(0)
    const code = (await db.as(U.a, (tx) => tx.rows<{ invite_code: string }>('select invite_code from couples')))[0]!.invite_code
    expect(code).toBe(couple.code)
  })

  it('seeds demo history that respects the daily cap, and can remove it', async () => {
    await expect(db.as(U.c, (tx) => tx.rows('select seed_demo()'))).rejects.toThrow('NEEDS_PARTNER')
    await db.as(U.a, (tx) => tx.rows('select seed_demo()'))
    const rows = await db.as(U.b, (tx) => tx.rows<{ points: number; note: string | null; created_at: string | Date }>('select points, note, created_at from entries'))
    expect(rows).toHaveLength(45)
    expect(rows.every((r) => r.note === '🌱 demo entry')).toBe(true)
    const recent = rows.filter((r) => Date.now() - new Date(r.created_at).getTime() < 7 * 3600_000)
    expect(recent).toHaveLength(3)
    expect(recent.every((r) => r.points > 0)).toBe(true)
    // Real logging still respects the cap after seeding.
    await logEntry(db, U.a, { ...bad, points: -3 })
    const removed = await db.as(U.b, (tx) => tx.rows<{ remove_demo: number }>('select remove_demo()'))
    expect(removed[0]!.remove_demo).toBe(45)
    expect(await db.as(U.a, (tx) => tx.rows('select id from entries'))).toHaveLength(1)
  })

  it('seeds presets and rewards in the room language', async () => {
    await db.reset()
    await db.as(U.a, (tx) => tx.rows("select create_couple('Alex', 'es')"))
    const cats = await db.as(U.a, (tx) => tx.rows<{ name: string }>('select name from categories order by sort, type'))
    expect(cats.map((c) => c.name)).toContain('Abrazo')
    expect(cats.map((c) => c.name)).not.toContain('Hug')
    const rewards = await db.as(U.a, (tx) => tx.rows<{ title: string }>('select title from rewards order by threshold'))
    expect(rewards[0]!.title).toBe('Quien pierda planea la próxima cita')
  })

  it('can delete a room together with its audit trail', async () => {
    const log = await db.as(U.a, (tx) => tx.rows<{ id: number }>('select id from audit_log'))
    expect(log.length).toBeGreaterThan(0)
    // Clients hold no DELETE grant on couples: the database itself refuses (and with it the whole trail cascade).
    await expect(db.as(U.a, (tx) => tx.rows('delete from couples returning id'))).rejects.toThrow()
    expect((await db.rows('delete from couples returning id')).length).toBe(1) // the owner can
    expect(await db.rows('select id from audit_log')).toEqual([])
    expect(await db.rows('select id from categories')).toEqual([])
  })

  it('notifies the room through room_events only (content tables stay out of the publication)', async () => {
    await db.as(U.b, (tx) => tx.rows<{ n: number }>('select count(*)::int as n from room_events')) // beforeEach already paired the couple
    await logEntry(db, U.a, { couple: couple.id, actor: U.a, target: U.b, points: 3 })
    await db.as(U.a, (tx) => tx.rows("update entries set points = 4 where couple_id = $1", [couple.id]))
    await db.as(U.a, (tx) => tx.rows('delete from entries'))
    const kinds = await db.as(U.b, (tx) => tx.rows<{ kind: string }>('select kind from room_events order by at'))
    expect(kinds.map((k) => k.kind)).toEqual(expect.arrayContaining(['entries:insert', 'entries:update', 'entries:delete']))
    // Only members see their room's pings; outsiders see nothing.
    expect(await db.as(U.c, (tx) => tx.rows('select id from room_events'))).toEqual([])
    const tables = await db.rows<{ tablename: string }>("select tablename from pg_publication_tables where pubname='supabase_realtime'")
    expect(tables.map((t) => t.tablename)).toEqual(['room_events'])
    expect((await db.rows<{ relreplident: string }>("select relreplident from pg_class where oid = 'public.entries'::regclass"))[0]!.relreplident).toBe('d')
    // Deleting the room takes its pings with it (no FK violation from the notify trigger).
    expect((await db.rows('delete from couples returning id')).length).toBe(1)
    expect(await db.rows('select id from room_events')).toEqual([])
  })

  it('publishes only the notification table', async () => {
    const tables = await db.rows<{ tablename: string }>(
      "select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by tablename",
    )
    expect(tables.map((t) => t.tablename)).toEqual(['room_events'])
  })
})

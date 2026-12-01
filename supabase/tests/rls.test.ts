import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { U, logEntry, migratedTestDb, pairCouple } from './harness'
import type { SqlDriver } from './harness'

// "A third user can never access the couple's data" — enforced by RLS, not by the UI.
describe('row-level security', () => {
  let db: SqlDriver & { flavor: string }
  let couple: { id: string; code: string }

  beforeAll(async () => {
    db = await migratedTestDb()
  })
  afterAll(async () => {
    await db.close()
  })
  beforeEach(async () => {
    await db.reset()
    couple = await pairCouple(db)
  })

  it('runs against a real Postgres engine', () => {
    expect(['pglite', 'postgres']).toContain(db.flavor)
  })

  it('lets both members read every table of their room', async () => {
    for (const member of [U.a, U.b]) {
      const counts = await db.as(member, async (tx) => ({
        couples: (await tx.rows('select id from couples')).length,
        users: (await tx.rows('select id from users')).length,
        categories: (await tx.rows('select id from categories')).length,
        entries: (await tx.rows('select id from entries')).length,
        rewards: (await tx.rows('select id from rewards')).length,
        audit: (await tx.rows('select id from audit_log')).length,
      }))
      expect(counts).toEqual({ couples: 1, users: 2, categories: 12, entries: 0, rewards: 3, audit: 18 })
    }
  })

  it('hides every table from an outsider', async () => {
    await logEntry(db, U.a, { couple: couple.id, actor: U.a, target: U.b, points: 5 })
    const counts = await db.as(U.c, async (tx) => ({
      couples: (await tx.rows('select id from couples')).length,
      users: (await tx.rows('select id from users')).length,
      categories: (await tx.rows('select id from categories')).length,
      entries: (await tx.rows('select id from entries')).length,
      rewards: (await tx.rows('select id from rewards')).length,
      audit: (await tx.rows('select id from audit_log')).length,
    }))
    expect(counts).toEqual({ couples: 0, users: 0, categories: 0, entries: 0, rewards: 0, audit: 0 })
  })

  it('rejects writes from an outsider', async () => {
    const entry = await logEntry(db, U.a, { couple: couple.id, actor: U.a, target: U.b, points: 5 })
    await expect(
      db.as(U.c, (tx) =>
        tx.rows('insert into entries(couple_id, actor_id, target_id, points) values ($1,$2,$3,50) returning id', [couple.id, U.a, U.b]),
      ),
    ).rejects.toThrow()
    await expect(db.as(U.c, (tx) => tx.rows('insert into categories(couple_id,name,default_points,type) values ($1,\'x\',1,\'good\')', [couple.id]))).rejects.toThrow()
    await expect(db.as(U.c, (tx) => tx.rows('insert into rewards(couple_id,threshold,title) values ($1,1,\'x\')', [couple.id]))).rejects.toThrow()
    await expect(db.as(U.c, (tx) => tx.rows('insert into users(id,couple_id,display_name) values ($1,$2,\'intruder\')', [U.c, couple.id]))).rejects.toThrow()
    // Updates/deletes simply match zero rows under RLS.
    expect((await db.as(U.c, (tx) => tx.rows('update entries set points = 999'))).length).toBe(0)
    expect((await db.as(U.c, (tx) => tx.rows('delete from entries'))).length).toBe(0)
    const still = await db.as(U.a, (tx) => tx.rows<{ points: number }>('select points from entries where id = $1', [entry.id]))
    expect(still).toEqual([{ points: 5 }])
  })

  it('gives anonymous callers nothing', async () => {
    // Plain Postgres denies anon at the grant level; Supabase grants and lets RLS
    // filter. Either way the result is the same: no rows.
    const count = async (sql: string) => {
      try {
        return (await db.as(null, (tx) => tx.rows(sql))).length
      } catch {
        return 0
      }
    }
    expect(await count('select id from couples')).toBe(0)
    expect(await count('select id from entries')).toBe(0)
    await expect(db.as(null, (tx) => tx.rows("select create_couple('anon')"))).rejects.toThrow()
  })

  it('locks a room to exactly two people', async () => {
    await expect(db.as(U.c, (tx) => tx.rows('select join_couple($1, $2)', [couple.code, 'C']))).rejects.toThrow('ROOM_FULL')
    await expect(db.as(U.c, (tx) => tx.rows('select join_couple($1, $2)', ['ZZZZZZ', 'C']))).rejects.toThrow('INVALID_CODE')
    await expect(db.as(U.a, (tx) => tx.rows("select create_couple('again')"))).rejects.toThrow('ALREADY_PAIRED')
    await expect(db.as(U.b, (tx) => tx.rows('select join_couple($1, $2)', [couple.code, 'again']))).rejects.toThrow('ALREADY_PAIRED')
    const members = await db.as(U.a, (tx) => tx.rows('select id from users'))
    expect(members).toHaveLength(2)
  })

  it('accepts the invite code in any case, but only as 6 unambiguous characters', async () => {
    await db.reset()
    const made = await db.as(U.a, (tx) => tx.rows<{ code: string }>('with c as (select create_couple($1) as c) select (c).invite_code as code from c', ['A']))
    const code = made[0]!.code
    expect(code).toMatch(/^[A-Z2-9]{6}$/)
    await db.as(U.b, (tx) => tx.rows('select join_couple($1, $2)', [`  ${code.toLowerCase()} `, 'B']))
    const members = await db.as(U.a, (tx) => tx.rows('select id from users'))
    expect(members).toHaveLength(2)
  })

  it('scopes photo storage to the couple', async () => {
    const outsiderRoom = await db.as(U.c, (tx) => tx.rows<{ id: string }>('with c as (select create_couple($1) as c) select (c).id as id from c', ['C']))
    const cId = outsiderRoom[0]!.id
    await db.exec("insert into storage.buckets(id, name) values ('photos','photos')")
    const put = (user: string, coupleId: string, entryId: string) =>
      db.as(user, (tx) =>
        tx.rows('insert into storage.objects(bucket_id, name, owner) values ($1,$2,$3) returning id', ['photos', `${coupleId}/${entryId}.jpg`, user]),
      )
    // Members can upload into their own folder and see each other's photos.
    await put(U.a, couple.id, '11111111-1111-1111-1111-111111111111')
    await put(U.b, couple.id, '22222222-2222-2222-2222-222222222222')
    expect(await db.as(U.b, (tx) => tx.rows('select name from storage.objects'))).toHaveLength(2)
    // The outsider cannot read them, nor upload into the couple's folder.
    expect(await db.as(U.c, (tx) => tx.rows('select name from storage.objects'))).toHaveLength(0)
    await expect(put(U.c, couple.id, '33333333-3333-3333-3333-333333333333')).rejects.toThrow()
    // Members cannot reach into someone else's folder either.
    await expect(put(U.a, cId, '44444444-4444-4444-4444-444444444444')).rejects.toThrow()
  })
})

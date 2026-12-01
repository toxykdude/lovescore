import { describe, expect, it } from 'vitest'
import { csvCell, toCsv, exportJson } from './export'
import type { Entry } from './types'

const players = [{ id: 'a', display_name: 'Ana' }, { id: 'b', display_name: 'Ben' }]
const mk = (points: number, note: string | null, at: string): Entry => ({
  id: at, couple_id: 'c', actor_id: 'a', target_id: 'b', logged_by: 'a', category_id: null, category_label: '☕ Made coffee',
  points, note, photo_url: null, status: 'active', dispute_note: null, created_at: at, updated_at: at,
})

describe('csvCell', () => {
  it('passes plain values through', () => expect(csvCell('hello')).toBe('hello'))
  it('quotes commas, quotes and newlines and doubles embedded quotes', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"')
  })
  it('treats nullish as empty', () => {
    expect(csvCell(null)).toBe('')
    expect(csvCell(undefined)).toBe('')
  })
})

describe('toCsv', () => {
  it('has a header row and chronological rows with names instead of ids', () => {
    const csv = toCsv([mk(5, null, '2026-03-10T10:00:00Z'), mk(-2, 'late, sorry', '2026-03-09T10:00:00Z')], players)
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe('date,actor,target,category,points,status,note,logged_by,dispute_note')
    expect(lines[1]).toContain('2026-03-09')
    expect(lines[1]).toContain('Ana,Ben')
    expect(lines[1]).toContain('"late, sorry"')
    expect(lines[2]).toContain('2026-03-10')
  })
})

describe('exportJson', () => {
  it('wraps the export with metadata', () => {
    const json = JSON.parse(exportJson([mk(1, null, '2026-03-10T10:00:00Z')], players.map((p) => ({ ...p, couple_id: 'c', color: '#fff', avatar: '🙂' })), { id: 'c', season_start: '2026-01-01' }))
    expect(json.app).toBe('lovescore')
    expect(json.entries).toHaveLength(1)
  })
})

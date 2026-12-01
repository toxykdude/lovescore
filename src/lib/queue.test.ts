import { describe, expect, it } from 'vitest'
import { WriteQueue, isNetworkError, memoryStore } from './queue'

describe('WriteQueue', () => {
  it('persists items in the store and reads them back', () => {
    const store = memoryStore()
    const q = new WriteQueue<{ id: string; v: number }>('k', store)
    q.push({ id: '1', v: 1 })
    expect(new WriteQueue<{ id: string; v: number }>('k', store).list()).toEqual([{ id: '1', v: 1 }])
  })
  it('is idempotent per id and supports remove/clear', () => {
    const q = new WriteQueue<{ id: string; v: number }>('k', memoryStore())
    q.push({ id: '1', v: 1 })
    q.push({ id: '1', v: 2 })
    expect(q.list()).toEqual([{ id: '1', v: 2 }])
    q.push({ id: '2', v: 2 })
    q.remove('1')
    expect(q.list()).toEqual([{ id: '2', v: 2 }])
    q.clear()
    expect(q.list()).toEqual([])
  })
  it('notifies listeners on change and unsubscribes', () => {
    const q = new WriteQueue<{ id: string }>('k', memoryStore())
    let n = 0
    const off = q.onChange(() => n++)
    q.push({ id: '1' })
    off()
    q.push({ id: '2' })
    expect(n).toBe(1)
  })
  it('survives corrupted storage', () => {
    const store = memoryStore()
    store.setItem('k', '{not json')
    expect(new WriteQueue<{ id: string }>('k', store).list()).toEqual([])
  })
})

describe('isNetworkError', () => {
  it('recognises fetch failures', () => {
    expect(isNetworkError(new TypeError('Failed to fetch'))).toBe(true)
    expect(isNetworkError(new Error('Load failed'))).toBe(true)
    expect(isNetworkError(new Error('DAILY_CAP: too many'))).toBe(false)
  })
})

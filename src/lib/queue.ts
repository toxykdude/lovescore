// Offline write queue. Persisted in a tiny key-value store (localStorage in the
// app, an in-memory stub in tests) so queued writes survive a reload.

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const memoryStore = (): KeyValueStore => {
  const m = new Map<string, string>()
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  }
}

export class WriteQueue<T extends { id: string }> {
  private listeners = new Set<() => void>()

  constructor(
    private readonly key: string,
    private readonly store: KeyValueStore,
  ) {}

  list(): T[] {
    try {
      const parsed: unknown = JSON.parse(this.store.getItem(this.key) ?? '[]')
      return Array.isArray(parsed) ? (parsed as T[]) : []
    } catch {
      return []
    }
  }

  has(id: string): boolean {
    return this.list().some((i) => i.id === id)
  }

  push(item: T): void {
    this.save([...this.list().filter((i) => i.id !== item.id), item])
  }

  remove(id: string): void {
    this.save(this.list().filter((i) => i.id !== id))
  }

  clear(): void {
    this.save([])
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  private save(items: T[]): void {
    if (items.length === 0) this.store.removeItem(this.key)
    else this.store.setItem(this.key, JSON.stringify(items))
    this.listeners.forEach((l) => l())
  }
}

/** True when the browser is offline or the error looks like a network failure
 *  (works for Error instances and plain PostgREST error objects alike). */
export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  const msg = typeof err === 'string' ? err : err && typeof err === 'object' && typeof (err as { message?: unknown }).message === 'string' ? (err as { message: string }).message : String(err ?? '')
  return /fetch|network|offline|timeout|Load failed/i.test(msg)
}

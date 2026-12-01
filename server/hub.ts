// Realtime hub: every connected browser of a couple gets a "change" ping after
// any mutation; clients then reload the room (simple and robust).
import type { WebSocket } from 'ws'

export class Hub {
  private rooms = new Map<string, Set<WebSocket>>()

  add(coupleId: string, ws: WebSocket) {
    const set = this.rooms.get(coupleId) ?? new Set<WebSocket>()
    set.add(ws)
    this.rooms.set(coupleId, set)
  }

  remove(coupleId: string, ws: WebSocket) {
    const set = this.rooms.get(coupleId)
    if (!set) return
    set.delete(ws)
    if (set.size === 0) this.rooms.delete(coupleId)
  }

  broadcast(coupleId: string, message: Record<string, unknown>) {
    const data = JSON.stringify(message)
    for (const ws of this.rooms.get(coupleId) ?? []) if (ws.readyState === ws.OPEN) ws.send(data)
  }

  get size(): number {
    let n = 0
    for (const set of this.rooms.values()) n += set.size
    return n
  }
}

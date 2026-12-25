import { DurableObject } from 'cloudflare:workers'
import { randomHex } from '../src/online/protocol.ts'
import { HEARTBEAT, accept, isOpen, lastHeard } from './sockets.ts'

/** Someone who has been silent for longer has probably left without saying so. */
const SILENT_MS = 12_000

/** Everybody who is looking for an opponent. There is one lobby for the whole site. */
export class Lobby extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(HEARTBEAT)
  }

  override async fetch() {
    const response = accept(this.ctx)
    const pair = this.ctx
      .getWebSockets()
      .filter((socket) => isOpen(socket) && !isMatched(socket) && Date.now() - lastHeard(this.ctx, socket) < SILENT_MS)
      .slice(0, 2)
    if (pair.length === 2) {
      // Marked before anything is awaited, so that nobody can be matched twice.
      for (const socket of pair) socket.serializeAttachment({ at: Date.now(), matched: true })
      const room = randomHex(12)
      await this.env.ROOMS.getByName(room).create(true)
      for (const socket of pair) {
        socket.send(JSON.stringify({ type: 'matched', room }))
        socket.close(1000, 'Matched')
      }
    }
    return response
  }

  /** Nobody has anything to say here. */
  override webSocketMessage() {}
}

const isMatched = (socket: WebSocket) => (socket.deserializeAttachment() as { matched?: boolean }).matched === true

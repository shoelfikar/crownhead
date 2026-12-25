import { randomHex } from '../src/online/protocol.ts'
import type { RoomState } from '../src/online/protocol.ts'

/** A player without a browser, to say things that the real page never would. */
export class Client {
  readonly states: RoomState[] = []
  readonly closed: Promise<number>
  readonly token: string | null
  private readonly socket: WebSocket
  private waiting: (() => void)[] = []
  /** Answers the server's heartbeat. Turn it off to act like a phone that lost its network. */
  alive = true

  constructor(origin: string, room: string, token: string | null = randomHex(16)) {
    this.token = token
    this.socket = new WebSocket(`${origin.replace('http', 'ws')}/api/rooms/${room}`)
    this.closed = new Promise((resolve) => this.socket.addEventListener('close', ({ code }) => resolve(code)))
    this.socket.addEventListener('open', () => {
      if (token) this.send({ type: 'join', token })
    })
    this.socket.addEventListener('message', ({ data }) => {
      const message = data === 'pong' ? { type: 'pong' } : JSON.parse(data)
      if (message.type === 'ping' && this.alive) this.socket.send('ping')
      if (message.type === 'state') this.states.push(message)
      for (const wake of this.waiting.splice(0)) wake()
    })
  }

  get state() {
    return this.states.at(-1)
  }

  send(message: unknown) {
    const text = typeof message === 'string' ? message : JSON.stringify(message)
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(text)
    else this.socket.addEventListener('open', () => this.socket.send(text))
  }

  move(move: string) {
    this.send({ type: 'move', round: this.state!.round, turn: this.state!.moves.length, move })
  }

  /** Resolves with the first state from now on, or the current one, that fits. */
  async until(fits: (state: RoomState) => boolean, ms = 5000): Promise<RoomState> {
    const end = Date.now() + ms
    while (!this.state || !fits(this.state)) {
      if (Date.now() > end) throw new Error(`Timed out at ${JSON.stringify(this.state)}`)
      await new Promise<void>((resolve) => {
        this.waiting.push(resolve)
        setTimeout(resolve, 200)
      })
    }
    return this.state
  }

  leave() {
    this.socket.close()
  }
}

/**
 * Makes the local server take each player for someone on another network, because one address may
 * open only so many rooms. Cloudflare itself does not let a visitor choose this header.
 */
export const otherAddress = () => ({ 'CF-Connecting-IP': `test-${randomHex(8)}` })

export async function createRoom(origin: string, query = ''): Promise<string> {
  const response = await fetch(`${origin}/api/rooms${query}`, { method: 'POST', headers: otherAddress() })
  return ((await response.json()) as { room: string }).room
}

/** Two players who have met: the first is white. */
export async function pair(origin: string, room?: string) {
  const id = room ?? (await createRoom(origin))
  const players = [new Client(origin, id), new Client(origin, id)]
  for (const player of players) await player.until(({ opponent }) => opponent === 'here')
  const [white, black] = players.sort((a, b) => b.state!.side - a.state!.side) as [Client, Client]
  return { room: id, white, black }
}

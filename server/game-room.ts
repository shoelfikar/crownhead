import { DurableObject } from 'cloudflare:workers'
import { createComputer } from '../src/ai/levels.ts'
import { CLOSED, parseClientMessage } from '../src/online/protocol.ts'
import { BLACK, WHITE } from '../src/rules/board.ts'
import type { Side } from '../src/rules/board.ts'
import * as rooms from './room.ts'
import type { Room } from './room.ts'
import { HEARTBEAT, accept, isOpen, lastHeard } from './sockets.ts'

/** After this long without a heartbeat the browser is asked for one. Background tabs send them rarely. */
const SILENT_MS = 20_000
const ANSWER_MS = 5_000

type Attached = { readonly at: number; readonly token?: string }
const tokenOf = (socket: WebSocket) => (socket.deserializeAttachment() as Attached).token

/** One online game. This object is the only one that decides what is on the board. */
export class GameRoom extends DurableObject<Env> {
  private readonly computer = createComputer('medium')
  /** What is stored now, to avoid writing the same thing again. */
  private stored = ''

  /** A setting given on the command line arrives as text. */
  private readonly deleteAfter = Number(this.env.DELETE_AFTER_MS)

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(HEARTBEAT)
  }

  async create(timed: boolean) {
    const now = Date.now()
    await this.ctx.storage.put('room', rooms.createRoom(now, timed ? Number(this.env.TURN_MS) : null))
    await this.ctx.storage.setAlarm(now + this.deleteAfter)
  }

  override fetch() {
    return accept(this.ctx)
  }

  override async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer) {
    const message = parseClientMessage(raw)
    if (!message) return socket.close(CLOSED.invalid, 'Invalid message')
    const room = await this.load()
    if (!room) return socket.close(CLOSED.missing, 'No such room')
    const now = Date.now()

    if (message.type === 'join') {
      if (rooms.join(room, message.token, now, Math.random) === null) return socket.close(CLOSED.full, 'Room is full')
      for (const older of this.socketsOf(message.token)) {
        if (older !== socket) older.close(CLOSED.replaced, 'Opened somewhere else')
      }
      socket.serializeAttachment({ at: now, token: message.token } satisfies Attached)
      return this.changed(room, now)
    }

    const side = rooms.sideOf(room, tokenOf(socket) ?? '')
    if (side === null) return socket.close(CLOSED.invalid, 'Join first')
    // The alarm may come a little later than a message that was sent too late.
    const late = rooms.playIfLate(room, now, Math.random)
    const done =
      message.type === 'move'
        ? rooms.move(room, side, message, now)
        : message.type === 'resign'
          ? rooms.resign(room, side, message.round)
          : rooms.playAgain(room, side, message.round, now)
    if (done || late) await this.changed(room, now)
    // Show what the board really looks like to a browser that got it wrong.
    else this.send(socket, room, side, now)
  }

  override async webSocketClose(socket: WebSocket) {
    const room = await this.load()
    if (room && this.release(room, socket, Date.now())) await this.changed(room, Date.now())
  }

  override webSocketError(socket: WebSocket) {
    return this.webSocketClose(socket)
  }

  override async alarm() {
    const room = await this.load()
    if (!room) return
    const now = Date.now()
    for (const socket of this.ctx.getWebSockets().filter(isOpen)) {
      const silence = now - lastHeard(this.ctx, socket)
      if (silence >= SILENT_MS + ANSWER_MS) {
        this.release(room, socket, now - silence)
        socket.close(CLOSED.silent, 'No answer')
      } else if (silence >= SILENT_MS) {
        socket.send('{"type":"ping"}')
      }
    }
    // Sockets do not survive a restart of the server, and nobody is told that they are gone.
    for (const side of [WHITE, BLACK] as const) {
      const token = side === WHITE ? room.seats.white?.token : room.seats.black?.token
      if (token && this.socketsOf(token).length === 0) rooms.leave(room, side, now)
    }
    const empty = rooms.emptySince(room)
    if (empty !== null && now - empty >= this.deleteAfter) {
      await this.ctx.storage.deleteAll()
      await this.ctx.storage.deleteAlarm()
      return
    }
    await this.changed(room, now)
  }

  private async load() {
    const room = await this.ctx.storage.get<Room>('room')
    this.stored = JSON.stringify(room)
    return room
  }

  private socketsOf(token: string) {
    return this.ctx.getWebSockets().filter((socket) => isOpen(socket) && tokenOf(socket) === token)
  }

  /** Notes that a player is gone, unless another socket of theirs is still open. */
  private release(room: Room, socket: WebSocket, since: number): boolean {
    const token = tokenOf(socket)
    const side = token ? rooms.sideOf(room, token) : null
    if (side === null || this.socketsOf(token!).some((open) => open !== socket)) return false
    rooms.leave(room, side, since)
    return true
  }

  /** Stores the room, tells everyone, and plans the next look at it. */
  private async changed(room: Room, now: number) {
    rooms.playIfLate(room, now, Math.random)
    rooms.helpIfNeeded(room, now, this.computer)
    if (JSON.stringify(room) !== this.stored) await this.ctx.storage.put('room', room)
    for (const socket of this.ctx.getWebSockets().filter(isOpen)) {
      const side = rooms.sideOf(room, tokenOf(socket) ?? '')
      if (side !== null) this.send(socket, room, side, now)
    }
    const next = this.nextLook(room, now)
    const planned = await this.ctx.storage.getAlarm()
    // An alarm that comes too early costs nothing: it looks and plans again.
    if (planned === null || next < planned) await this.ctx.storage.setAlarm(next)
  }

  private nextLook(room: Room, now: number): number {
    const empty = rooms.emptySince(room)
    if (empty !== null) return empty + this.deleteAfter
    if (!rooms.isRunning(room)) return now + this.deleteAfter
    const replacements = ([WHITE, BLACK] as const).flatMap((side) => rooms.replacedAt(room, side) ?? []).filter((time) => time > now)
    const late = rooms.lateAt(room) ?? Infinity
    const heartbeats = this.ctx
      .getWebSockets()
      .filter(isOpen)
      .map((socket) => lastHeard(this.ctx, socket) + SILENT_MS)
      .map((time) => (time > now ? time : now + ANSWER_MS))
    return Math.min(late, ...replacements, ...heartbeats, now + this.deleteAfter)
  }

  private send(socket: WebSocket, room: Room, side: Side, now: number) {
    socket.send(JSON.stringify(rooms.stateFor(room, side, now)))
  }
}

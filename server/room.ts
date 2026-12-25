import type { OpponentStatus, RoomState } from '../src/online/protocol.ts'
import { BLACK, WHITE } from '../src/rules/board.ts'
import type { Side } from '../src/rules/board.ts'
import { outcome, playMove } from '../src/rules/game.ts'
import type { Ending, Game } from '../src/rules/game.ts'
import { findMove, moveText, replay } from '../src/rules/record.ts'
import { legalPaths } from '../src/rules/moves.ts'
import type { Move } from '../src/rules/moves.ts'

/** How long a player may be gone before the computer plays for them. */
export const REPLACED_AFTER_MS = 15_000
/** A move made in the last second still has to travel to the server. */
export const GRACE_MS = 1_000

type Seat = { readonly token: string; awaySince: number | null }

/** Everything about a room, in a form that can be stored. */
export type Room = {
  createdAt: number
  /** Whether both have been here together. Someone who shares a link is often in another app at first. */
  started: boolean
  round: number
  seats: { white: Seat | null; black: Seat | null }
  moves: string[]
  ending: Ending | null
  helped: Side[]
  again: Side[]
  /** How long a turn may take. Rooms made before there was a timer lack these three, and have no limit. */
  timer?: number | null
  /** When the turn is over, or null while the clock stands still. */
  turnEnds?: number | null
  /** Which move was the latest that was played at random because time ran out. */
  late?: number | null
}

const SIDES = [WHITE, BLACK] as const
const key = (side: Side) => (side === WHITE ? 'white' : 'black')
const other = (side: Side) => -side as Side
const seatOf = (room: Room, side: Side) => room.seats[key(side)]

export const createRoom = (now: number, timer: number | null = null): Room => ({
  createdAt: now, started: false, round: 0, seats: { white: null, black: null }, moves: [], ending: null, helped: [], again: [],
  timer, turnEnds: null, late: null,
})

export const sideOf = (room: Room, token: string): Side | null =>
  SIDES.find((side) => seatOf(room, side)?.token === token) ?? null

/** Gives a returning player their own seat, and a new one a free seat. Returns null when it is full. */
export function join(room: Room, token: string, now: number, random: () => number): Side | null {
  const side = sit(room, token, now, random)
  room.started ||= SIDES.every((each) => isHere(room, each))
  // The rules may have changed since the last move, and by now call this game a draw.
  if (isRunning(room)) room.ending = outcome(gameOf(room))
  // The clock starts when both are here for the first time, and again after nobody was.
  room.turnEnds ??= turnEnd(room, now)
  return side
}

function sit(room: Room, token: string, now: number, random: () => number): Side | null {
  const own = sideOf(room, token)
  if (own !== null) {
    const opponent = seatOf(room, other(own))
    // The game was paused while both were gone. Whoever returns second gets the full time to do so.
    if (seatOf(room, own)!.awaySince !== null && opponent && opponent.awaySince !== null) opponent.awaySince = now
    seatOf(room, own)!.awaySince = null
    return own
  }
  const free = SIDES.filter((side) => seatOf(room, side) === null)
  if (free.length === 0) return null
  const side = free[Math.floor(random() * free.length)]!
  room.seats[key(side)] = { token, awaySince: null }
  return side
}

export function leave(room: Room, side: Side, now: number) {
  seatOf(room, side)!.awaySince ??= now
  if (!isHere(room, other(side))) room.turnEnds = null
}

const isHere = (room: Room, side: Side) => seatOf(room, side)?.awaySince === null
export const isRunning = (room: Room) => room.started && room.ending === null
const turnEnd = (room: Room, now: number) => (room.timer && isRunning(room) ? now + room.timer : null)
export const turnOf = (room: Room) => (room.moves.length % 2 === 0 ? WHITE : BLACK)

/** When the computer may start to play for a player, or null while there is no reason to. */
export function replacedAt(room: Room, side: Side): number | null {
  const since = seatOf(room, side)?.awaySince ?? null
  return isRunning(room) && since !== null && isHere(room, other(side)) ? since + REPLACED_AFTER_MS : null
}

export function isReplaced(room: Room, side: Side, now: number) {
  const time = replacedAt(room, side)
  return time !== null && now >= time
}

const gameOf = (room: Room): Game => replay(room.moves)!.game

/** When a move is played at random for the player whose turn it is, or null while there is no reason to. */
export const lateAt = (room: Room) => (isRunning(room) && room.turnEnds ? room.turnEnds + GRACE_MS : null)

/** Plays any legal move if time has run out. The computer goes first for a player it already replaces. */
export function playIfLate(room: Room, now: number, random: () => number): boolean {
  const time = lateAt(room)
  if (time === null || now < time || isReplaced(room, turnOf(room), now)) return false
  const game = gameOf(room)
  const paths = legalPaths(game.position)
  room.late = room.moves.length
  playOn(room, game, paths[Math.floor(random() * paths.length)]!, now)
  return true
}

function playOn(room: Room, game: Game, move: Move, now: number) {
  room.moves.push(moveText(move))
  room.ending = outcome(playMove(game, move))
  room.turnEnds = turnEnd(room, now)
}

/** Returns false, and changes nothing, unless it is a legal move for the turn the player saw. */
export function move(room: Room, side: Side, message: { round: number; turn: number; move: string }, now: number): boolean {
  const current = message.round === room.round && message.turn === room.moves.length
  if (!current || !isRunning(room) || turnOf(room) !== side) return false
  const game = gameOf(room)
  const found = findMove(game, message.move)
  if (!found) return false
  playOn(room, game, found, now)
  return true
}

/** Lets the computer move if the player whose turn it is has been gone for too long. */
export function helpIfNeeded(room: Room, now: number, computer: (game: Game) => Move): boolean {
  const side = turnOf(room)
  if (!isReplaced(room, side, now)) return false
  const game = gameOf(room)
  playOn(room, game, computer(game), now)
  if (!room.helped.includes(side)) room.helped.push(side)
  return true
}

export function resign(room: Room, side: Side, round: number): boolean {
  if (round !== room.round || !isRunning(room)) return false
  room.ending = { winner: other(side), reason: 'resigned' }
  return true
}

/** Starts another game with the colors swapped once both players ask for it. */
export function playAgain(room: Room, side: Side, round: number, now: number): boolean {
  if (round !== room.round || room.ending === null || room.again.includes(side)) return false
  room.again.push(side)
  if (room.again.length === 2) {
    const { white, black } = room.seats
    Object.assign(room, { round: room.round + 1, seats: { white: black, black: white }, moves: [], ending: null, helped: [], again: [], late: null })
    room.turnEnds = turnEnd(room, now)
  }
  return true
}

/** Since when nobody has been in the room, or null while somebody is. */
export function emptySince(room: Room): number | null {
  const seats = SIDES.flatMap((side) => seatOf(room, side) ?? [])
  if (seats.some(({ awaySince }) => awaySince === null)) return null
  return Math.max(room.createdAt, ...seats.map(({ awaySince }) => awaySince!))
}

export function stateFor(room: Room, side: Side, now: number): RoomState {
  const { round, moves, ending, helped, again, timer = null, late = null } = room
  const left = isRunning(room) && room.turnEnds ? Math.max(0, room.turnEnds - now) : null
  let opponent: OpponentStatus = 'here'
  if (!seatOf(room, other(side))) opponent = 'expected'
  else if (!room.started) opponent = 'coming'
  else if (!isHere(room, other(side))) opponent = isReplaced(room, other(side), now) ? 'replaced' : 'away'
  return { type: 'state', round, side, moves, ending, opponent, timer, left, late, helped, again }
}

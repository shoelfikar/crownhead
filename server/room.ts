import type { OpponentStatus, RoomState } from '../src/online/protocol.ts'
import { BLACK, WHITE } from '../src/rules/board.ts'
import type { Side } from '../src/rules/board.ts'
import { outcome, playMove } from '../src/rules/game.ts'
import type { Ending, Game } from '../src/rules/game.ts'
import { findMove, moveText, replay } from '../src/rules/record.ts'
import type { Move } from '../src/rules/moves.ts'

/** How long a player may be gone before the computer plays for them. */
export const REPLACED_AFTER_MS = 15_000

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
}

const SIDES = [WHITE, BLACK] as const
const key = (side: Side) => (side === WHITE ? 'white' : 'black')
const other = (side: Side) => -side as Side
const seatOf = (room: Room, side: Side) => room.seats[key(side)]

export const createRoom = (now: number): Room => ({
  createdAt: now, started: false, round: 0, seats: { white: null, black: null }, moves: [], ending: null, helped: [], again: [],
})

export const sideOf = (room: Room, token: string): Side | null =>
  SIDES.find((side) => seatOf(room, side)?.token === token) ?? null

/** Gives a returning player their own seat, and a new one a free seat. Returns null when it is full. */
export function join(room: Room, token: string, now: number, random: () => number): Side | null {
  const side = sit(room, token, now, random)
  room.started ||= SIDES.every((each) => isHere(room, each))
  // The rules may have changed since the last move, and by now call this game a draw.
  if (isRunning(room)) room.ending = outcome(gameOf(room))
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
}

const isHere = (room: Room, side: Side) => seatOf(room, side)?.awaySince === null
export const isRunning = (room: Room) => room.started && room.ending === null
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

function playOn(room: Room, game: Game, move: Move) {
  room.moves.push(moveText(move))
  room.ending = outcome(playMove(game, move))
}

/** Returns false, and changes nothing, unless it is a legal move for the turn the player saw. */
export function move(room: Room, side: Side, message: { round: number; turn: number; move: string }): boolean {
  const current = message.round === room.round && message.turn === room.moves.length
  if (!current || !isRunning(room) || turnOf(room) !== side) return false
  const game = gameOf(room)
  const found = findMove(game, message.move)
  if (!found) return false
  playOn(room, game, found)
  return true
}

/** Lets the computer move if the player whose turn it is has been gone for too long. */
export function helpIfNeeded(room: Room, now: number, computer: (game: Game) => Move): boolean {
  const side = turnOf(room)
  if (!isReplaced(room, side, now)) return false
  const game = gameOf(room)
  playOn(room, game, computer(game))
  if (!room.helped.includes(side)) room.helped.push(side)
  return true
}

export function resign(room: Room, side: Side, round: number): boolean {
  if (round !== room.round || !isRunning(room)) return false
  room.ending = { winner: other(side), reason: 'resigned' }
  return true
}

/** Starts another game with the colors swapped once both players ask for it. */
export function playAgain(room: Room, side: Side, round: number): boolean {
  if (round !== room.round || room.ending === null || room.again.includes(side)) return false
  room.again.push(side)
  if (room.again.length === 2) {
    const { white, black } = room.seats
    Object.assign(room, { round: room.round + 1, seats: { white: black, black: white }, moves: [], ending: null, helped: [], again: [] })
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
  const { round, moves, ending, helped, again } = room
  let opponent: OpponentStatus = 'here'
  if (!seatOf(room, other(side))) opponent = 'expected'
  else if (!room.started) opponent = 'coming'
  else if (!isHere(room, other(side))) opponent = isReplaced(room, other(side), now) ? 'replaced' : 'away'
  return { type: 'state', round, side, moves, ending, opponent, helped, again }
}

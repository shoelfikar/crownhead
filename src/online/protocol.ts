import type { Side } from '../rules/board.ts'
import type { Ending } from '../rules/game.ts'

/**
 * What a player's browser may send. `round` and `turn` say what the player was looking at, so a
 * message that arrives late or twice changes nothing.
 */
export type ClientMessage =
  | { readonly type: 'join'; readonly token: string }
  | { readonly type: 'move'; readonly round: number; readonly turn: number; readonly move: string }
  | { readonly type: 'resign'; readonly round: number }
  | { readonly type: 'again'; readonly round: number }

export type OpponentStatus =
  /** Nobody has opened the link yet. */
  | 'expected'
  /** They have a seat, but the two of you have not been here together yet. The game has not begun. */
  | 'coming'
  | 'here'
  /** Gone for a moment. The computer has not stepped in yet. */
  | 'away'
  /** Gone for so long that the computer plays for them. */
  | 'replaced'

/** Everything a player needs to draw the game. The server sends all of it after every change. */
export type RoomState = {
  readonly type: 'state'
  /** Counts the games played in this room. */
  readonly round: number
  readonly side: Side
  readonly moves: readonly string[]
  readonly ending: Ending | null
  readonly opponent: OpponentStatus
  /** How many milliseconds a turn may take, or null without a limit. */
  readonly timer: number | null
  /** How many of them are left. Not a time of day, because the clock of a phone can be wrong. */
  readonly left: number | null
  /** Which move, counted from 0, was the latest that was played at random because time ran out. */
  readonly late: number | null
  /** The sides for which the computer made a move in this game. */
  readonly helped: readonly Side[]
  /** The sides that want to play again. */
  readonly again: readonly Side[]
}

/** Codes from 4000 on are free for a site's own use. After all but `silent`, connecting again would not help. */
export const CLOSED = { invalid: 4000, full: 4001, missing: 4002, replaced: 4003, silent: 4004 } as const

/** Far more than the longest capture needs. */
const LONGEST_MESSAGE = 300

export const isToken = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value)
export const isRoomId = (value: string) => /^[0-9a-f]{24}$/.test(value)

/** 128 bits for a token, 96 for a room: far too many to guess. */
export const randomHex = (bytes: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, '0')).join('')

/** Returns null for anything a real browser of this site would not send. */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > LONGEST_MESSAGE) return null
  let data: Partial<Record<string, unknown>> | null
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  const { type, token, round, turn, move } = data ?? {}
  if (type === 'join') return isToken(token) ? { type, token: token as string } : null
  if (!isCount(round)) return null
  if (type === 'resign' || type === 'again') return { type, round }
  if (type === 'move' && isCount(turn) && typeof move === 'string') return { type, round, turn, move }
  return null
}

const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0

import type { Level } from '../ai/levels.ts'
import { BLACK, WHITE } from '../rules/board.ts'
import type { Side } from '../rules/board.ts'
import type { Game } from '../rules/game.ts'
import type { Move } from '../rules/moves.ts'
import { moveText, replay } from '../rules/record.ts'

/** How long a turn lasts against the computer, when there is a timer. */
export const TURN_MS = 30_000

export type Setup = { readonly level: Level; readonly side: Side; readonly timer?: boolean }
/** `left` is what is left of the player's turn, in milliseconds. */
export type Match = { readonly setup: Setup; readonly game: Game; readonly moves: readonly Move[]; readonly left?: number }

const KEY = 'checkers-match'
const LEVELS: readonly unknown[] = ['easy', 'medium', 'hard'] satisfies Level[]

export const formatMatch = ({ setup, moves, left }: Match) => JSON.stringify({ ...setup, left, moves: moves.map(moveText) })

/** Replays every move by the rules. Returns null when the text is damaged. */
export function parseMatch(text: string): Match | null {
  let data: Partial<Record<string, unknown>> | null
  try {
    data = JSON.parse(text)
  } catch {
    return null
  }
  const { level, side, timer, left, moves: names } = data ?? {}
  if (!LEVELS.includes(level) || (side !== WHITE && side !== BLACK) || !Array.isArray(names)) return null
  const played = replay(names)
  if (!played) return null
  const setup = { level: level as Level, side: side as Side }
  if (timer !== true) return { setup, ...played }
  return { setup: { ...setup, timer }, left: Math.min(Math.max(Number(left) || 0, 0), TURN_MS), ...played }
}

// Storage can be full or forbidden. Then the game still works, it just is not remembered.
export function saveMatch(match: Match) {
  try {
    localStorage.setItem(KEY, formatMatch(match))
  } catch {}
}

export function loadMatch(): Match | null {
  try {
    return parseMatch(localStorage.getItem(KEY) ?? '')
  } catch {
    return null
  }
}

export function forgetMatch() {
  try {
    localStorage.removeItem(KEY)
  } catch {}
}

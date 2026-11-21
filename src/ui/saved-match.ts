import type { Level } from '../ai/levels.ts'
import { BLACK, WHITE } from '../rules/board.ts'
import type { Side } from '../rules/board.ts'
import { newGame, outcome, playMove } from '../rules/game.ts'
import type { Game } from '../rules/game.ts'
import { legalPaths } from '../rules/moves.ts'
import type { Move } from '../rules/moves.ts'
import { squareName } from '../rules/notation.ts'

export type Setup = { readonly level: Level; readonly side: Side }
export type Match = { readonly setup: Setup; readonly game: Game; readonly moves: readonly Move[] }

const KEY = 'checkers-match'
const LEVELS: readonly unknown[] = ['easy', 'medium', 'hard'] satisfies Level[]

const moveText = ({ from, path }: Move) => [from, ...path].map(squareName).join('-')

export const formatMatch = ({ setup, moves }: Match) => JSON.stringify({ ...setup, moves: moves.map(moveText) })

/** Replays every move by the rules. Returns null when the text is damaged or the game is over. */
export function parseMatch(text: string): Match | null {
  let data: Partial<Record<string, unknown>> | null
  try {
    data = JSON.parse(text)
  } catch {
    return null
  }
  const { level, side, moves: names } = data ?? {}
  if (!LEVELS.includes(level) || (side !== WHITE && side !== BLACK) || !Array.isArray(names)) return null
  let game = newGame()
  const moves: Move[] = []
  for (const name of names) {
    const move = legalPaths(game.position).find((candidate) => moveText(candidate) === name)
    if (!move) return null
    game = playMove(game, move)
    if (outcome(game)) return null
    moves.push(move)
  }
  return { setup: { level: level as Level, side: side as Side }, game, moves }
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

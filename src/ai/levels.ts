import { startPosition } from '../rules/board.ts'
import type { Game } from '../rules/game.ts'
import { legalMoves } from '../rules/moves.ts'
import type { Move } from '../rules/moves.ts'
import { formatPosition } from '../rules/notation.ts'
import { createSearch } from './search.ts'

export type Level = 'easy' | 'medium' | 'hard'

/** Leaves room for messages and slow timers within the one second a player may wait. */
const HARD_TIME_MS = 900
const MEDIUM_DEPTH = 3
const EASY_DEPTH = 1
/** How often Easy plays any legal move without thinking. */
const EASY_SLIPS = 0.25

/** Keep one computer per game: it reuses what it learned on earlier moves. */
export function createComputer(
  level: Level,
  random: () => number = Math.random,
  hardTimeMs = HARD_TIME_MS,
): (game: Game) => Move {
  const search = createSearch()
  const start = formatPosition(startPosition())
  return (game) => {
    // No first move is a mistake, so vary it at every level to keep games from repeating.
    const opening = game.recent.at(-1) === start
    if (opening || (level === 'easy' && random() < EASY_SLIPS)) {
      const moves = legalMoves(game.position)
      return moves[Math.floor(random() * moves.length)]!
    }
    if (level === 'hard') return search(game, { timeMs: hardTimeMs }).move
    if (level === 'medium') return search(game, { depth: MEDIUM_DEPTH }).move
    return search(game, { depth: EASY_DEPTH }).move
  }
}

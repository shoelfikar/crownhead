import type { Position, Side } from './board.ts'
import { startPosition } from './board.ts'
import { applyMove, isKing, legalMoves } from './moves.ts'
import type { Move } from './moves.ts'
import { formatPosition } from './notation.ts'

const REPETITIONS = 3
const QUIET_MOVES_PER_SIDE = 40

export type Game = {
  readonly position: Position
  /**
   * Every position since a man last moved or a piece was captured, ending with the current one.
   * Nothing earlier can come back, so this covers both draw rules.
   */
  readonly recent: readonly string[]
}

export type Outcome =
  | { readonly winner: Side; readonly reason: 'no-moves' }
  | { readonly winner: null; readonly reason: 'repetition' | 'forty-moves' }

/** An outcome by the rules, or a player giving up. */
export type Ending = Outcome | { readonly winner: Side; readonly reason: 'resigned' }

export function newGame(position: Position = startPosition()): Game {
  return { position, recent: [formatPosition(position)] }
}

/** Plays a move taken from `legalMoves`. It does not check that the move is legal. */
export function playMove(game: Game, move: Move): Game {
  const reversible = isKing(game.position.board[move.from]!) && move.captured.length === 0
  const position = applyMove(game.position, move)
  return { position, recent: [...(reversible ? game.recent : []), formatPosition(position)] }
}

/** Returns null while the game goes on. */
export function outcome({ position, recent }: Game): Outcome | null {
  if (legalMoves(position).length === 0) {
    return { winner: -position.turn as Side, reason: 'no-moves' }
  }
  const current = recent.at(-1)
  if (recent.filter((earlier) => earlier === current).length >= REPETITIONS) {
    return { winner: null, reason: 'repetition' }
  }
  if (recent.length > QUIET_MOVES_PER_SIDE * 2) return { winner: null, reason: 'forty-moves' }
  return null
}

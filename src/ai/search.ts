import type { Position } from '../rules/board.ts'
import type { Game } from '../rules/game.ts'
import { applyMove, isKing, legalMoves } from '../rules/moves.ts'
import type { Move } from '../rules/moves.ts'
import { parsePosition } from '../rules/notation.ts'
import { evaluate } from './evaluate.ts'
import { hashPosition } from './hash.ts'

/** A win now. A win found deeper in the search scores one less per move, so quick wins come first. */
export const WIN = 1_000_000
const QUIET_PLIES = 80
const NODES_PER_CLOCK_CHECK = 512

export type Limits = { readonly timeMs?: number; readonly depth?: number }
export type SearchResult = {
  readonly move: Move
  /** For the side to move, in hundredths of a man. */
  readonly score: number
  readonly depth: number
}

class OutOfTime extends Error {}

export function createSearch() {
  return function search(game: Game, { timeMs = Infinity, depth: maxDepth = 64 }: Limits): SearchResult {
    const deadline = performance.now() + timeMs
    let nodes = 0
    // Hashes of the game so far and of the line being searched, to see repetitions.
    const line = game.recent.map((text) => hashPosition(parsePosition(text)))

    /** `quiet` is how many of the last positions could still come back. */
    function negamax(position: Position, depth: number, alpha: number, beta: number, ply: number, quiet: number): number {
      if (++nodes % NODES_PER_CLOCK_CHECK === 0 && performance.now() > deadline) throw new OutOfTime()
      const hash = hashPosition(position)
      for (let back = 2; back <= quiet; back += 2) {
        if (line[line.length - back] === hash) return 0
      }
      const moves = legalMoves(position)
      if (moves.length === 0) return ply - WIN
      if (quiet >= QUIET_PLIES) return 0
      // Never judge a position in the middle of an exchange: a pending capture has to be played out.
      if (depth <= 0 && moves[0]!.captured.length === 0) return evaluate(position)

      line.push(hash)
      let best = -Infinity
      for (const move of moves) {
        const score = -negamax(applyMove(position, move), depth - 1, -beta, -alpha, ply + 1, quietAfter(position, move, quiet))
        if (score > best) best = score
        if (score > alpha) alpha = score
        if (alpha >= beta) break
      }
      line.pop()
      return best
    }

    const { position } = game
    const moves = legalMoves(position)
    let result: SearchResult = { move: moves[0]!, score: 0, depth: 0 }
    if (moves.length === 1) return result
    try {
      for (let depth = 1; depth <= maxDepth; depth++) {
        let best = { move: moves[0]!, score: -Infinity, depth }
        for (const move of moves) {
          const quiet = quietAfter(position, move, game.recent.length - 1)
          const score = -negamax(applyMove(position, move), depth - 1, -Infinity, -best.score, 1, quiet)
          if (score > best.score) best = { move, score, depth }
        }
        result = best
        if (Math.abs(best.score) > WIN - 1000) break
        // The best move so far first: it cuts off most of the next, deeper pass.
        moves.sort((a, b) => Number(b === best.move) - Number(a === best.move))
      }
    } catch (error) {
      if (!(error instanceof OutOfTime)) throw error
    }
    return result
  }
}

const quietAfter = (position: Position, move: Move, quiet: number) =>
  isKing(position.board[move.from]!) && move.captured.length === 0 ? quiet + 1 : 0

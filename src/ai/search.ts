import { WHITE, rowOf } from '../rules/board.ts'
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
/** Scores beyond this are wins or losses at a known distance. */
const DECIDED = WIN - 1000

const TABLE_SIZE = 2 ** 18
const EXACT = 0
const AT_LEAST = 1
const AT_MOST = 2

export type Limits = { readonly timeMs?: number; readonly depth?: number }
export type SearchResult = {
  readonly move: Move
  /** For the side to move, in hundredths of a man. */
  readonly score: number
  readonly depth: number
}

class OutOfTime extends Error {}

/** Remembers positions between calls, so reuse one search for a whole game. */
export function createSearch() {
  // The transposition table: what earlier searches learned about a position, by its hash.
  const tableHash = new Float64Array(TABLE_SIZE)
  const tableScore = new Int32Array(TABLE_SIZE)
  const tableDepth = new Int8Array(TABLE_SIZE)
  const tableBound = new Uint8Array(TABLE_SIZE)
  const tableMove = new Uint8Array(TABLE_SIZE)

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
      const slot = hash % TABLE_SIZE
      const known = tableHash[slot] === hash
      if (known && tableDepth[slot]! >= depth) {
        const stored = tableScore[slot]!
        // Wins are stored by their distance from this position, not from the root.
        const score = stored > DECIDED ? stored - ply : stored < -DECIDED ? stored + ply : stored
        const bound = tableBound[slot]!
        if (bound === EXACT || (bound === AT_LEAST ? score >= beta : score <= alpha)) return score
      }
      const moves = legalMoves(position)
      if (moves.length === 0) return ply - WIN
      if (quiet >= QUIET_PLIES) return 0
      // Never judge a position in the middle of an exchange: a pending capture has to be played out.
      if (depth <= 0 && moves[0]!.captured.length === 0) return evaluate(position)

      line.push(hash)
      const order = orderMoves(position, moves, known ? tableMove[slot]! : -1)
      const floor = alpha
      let best = -Infinity
      let bestIndex = 0
      for (const index of order) {
        const move = moves[index]!
        const score = -negamax(applyMove(position, move), depth - 1, -beta, -alpha, ply + 1, quietAfter(position, move, quiet))
        if (score > best) {
          best = score
          bestIndex = index
        }
        if (score > alpha) alpha = score
        if (alpha >= beta) break
      }
      line.pop()
      tableHash[slot] = hash
      tableScore[slot] = best > DECIDED ? best + ply : best < -DECIDED ? best - ply : best
      tableDepth[slot] = Math.max(depth, 0)
      tableBound[slot] = best >= beta ? AT_LEAST : best <= floor ? AT_MOST : EXACT
      tableMove[slot] = bestIndex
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
        if (Math.abs(best.score) > DECIDED) break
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

/** Likely best moves first, because a good first move lets the search skip most of the others. */
function orderMoves({ board, turn }: Position, moves: readonly Move[], known: number): number[] {
  const promise = moves.map(({ from, to, captured }, index) => {
    if (index === known) return 1000
    const crowns = !isKing(board[from]!) && rowOf(to) === (turn === WHITE ? 7 : 0)
    return captured.length * 10 + (crowns ? 20 : 0)
  })
  return moves.map((_, index) => index).sort((a, b) => promise[b]! - promise[a]!)
}

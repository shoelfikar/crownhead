import { SQUARES, WHITE, colOf, rowOf, squareAt } from './board.ts'
import type { Board, Piece, Position, Side } from './board.ts'

export type Move = {
  readonly from: number
  readonly to: number
  /** Every landing square in order, ending with `to`. */
  readonly path: readonly number[]
  readonly captured: readonly number[]
}

/** Up for White first, so a man's directions are one half of the list. */
const STEPS = [[1, -1], [1, 1], [-1, -1], [-1, 1]] as const
const UP = [0, 1]
const DOWN = [2, 3]
const ALL = [0, 1, 2, 3]

/** RAYS[square][direction] lists the squares from nearest to the edge. */
export const RAYS = Array.from({ length: SQUARES }, (_, square) =>
  STEPS.map(([dRow, dCol]) => {
    const ray = []
    for (let n = 1; ; n++) {
      const next = squareAt(rowOf(square) + n * dRow, colOf(square) + n * dCol)
      if (next < 0) return ray
      ray.push(next)
    }
  }),
)

export const isKing = (piece: Piece) => piece === 2 || piece === -2

function directions(piece: Piece) {
  if (isKing(piece)) return ALL
  return piece > 0 ? UP : DOWN
}

function quietMoves({ board, turn }: Position): Move[] {
  const moves: Move[] = []
  board.forEach((piece, from) => {
    if (piece * turn <= 0) return
    for (const direction of directions(piece)) {
      for (const to of RAYS[from]![direction]!) {
        if (board[to] !== 0) break
        moves.push({ from, to, path: [to], captured: [] })
        if (!isKing(piece)) break
      }
    }
  })
  return moves
}

/**
 * Every enemy piece that can be jumped from a square, with the squares to land on behind it.
 * Pieces already taken this turn stay on the board: they block, and cannot be jumped again.
 */
function jumps(board: Board, from: number, piece: Piece, taken: readonly number[]) {
  const found: { victim: number; landings: number[] }[] = []
  for (const direction of directions(piece)) {
    const ray = RAYS[from]![direction]!
    let i = 0
    if (isKing(piece)) while (board[ray[i]!] === 0) i++
    const victim = ray[i]
    if (victim === undefined || board[victim]! * piece >= 0 || taken.includes(victim)) continue
    const landings = []
    for (i++; board[ray[i]!] === 0; i++) {
      landings.push(ray[i]!)
      if (!isKing(piece)) break
    }
    if (landings.length > 0) found.push({ victim, landings })
  }
  return found
}

/**
 * A capture goes on for as long as the piece can jump. A man reaching the last row always stops
 * there: it is still a man until the move ends, so it has no way forward.
 */
function captureMoves({ board, turn }: Position): Move[] {
  const moves: Move[] = []
  board.forEach((piece, from) => {
    if (piece * turn <= 0) return
    // The moving piece leaves its square, so a king may pass over or land on it again.
    const lifted = board.with(from, 0)
    const extend = (at: number, path: readonly number[], captured: readonly number[]) => {
      for (const { victim, landings } of jumps(lifted, at, piece, captured)) {
        const taken = [...captured, victim]
        const onward = landings.filter((square) => jumps(lifted, square, piece, taken).length > 0)
        for (const square of onward) extend(square, [...path, square], taken)
        if (onward.length > 0) continue
        for (const to of landings) moves.push({ from, to, path: [...path, to], captured: taken })
      }
    }
    extend(from, [], [])
  })
  return moves
}

/**
 * Every way to play a turn, square by square. Capturing is mandatory, but any capture may be
 * chosen. A person picks each landing square, so routes that end the same are all listed.
 */
export function legalPaths(position: Position): Move[] {
  const captures = captureMoves(position)
  return captures.length > 0 ? captures : quietMoves(position)
}

/** Like `legalPaths`, but routes that start, end, and capture the same count as one move. */
export function legalMoves(position: Position): Move[] {
  const unique = new Map<string, Move>()
  for (const move of legalPaths(position)) {
    const key = `${move.from} ${move.to} ${move.captured.toSorted((a, b) => a - b)}`
    if (!unique.has(key)) unique.set(key, move)
  }
  return [...unique.values()]
}

/** Plays a move taken from `legalMoves`. It does not check that the move is legal. */
export function applyMove({ board, turn }: Position, { from, to, captured }: Move): Position {
  const next = [...board]
  const piece = next[from]!
  next[from] = 0
  for (const square of captured) next[square] = 0
  const crowned = rowOf(to) === (turn === WHITE ? 7 : 0)
  next[to] = crowned ? ((turn * 2) as Piece) : piece
  return { board: next, turn: -turn as Side }
}

import { SQUARES, colOf, rowOf, squareAt } from './board.ts'
import type { Board, Piece, Position } from './board.ts'

export type Move = {
  readonly from: number
  readonly to: number
  readonly captured: readonly number[]
}

/** Up for White first, so a man's directions are one half of the list. */
const STEPS = [[1, -1], [1, 1], [-1, -1], [-1, 1]] as const
const UP = [0, 1]
const DOWN = [2, 3]
const ALL = [0, 1, 2, 3]

/** RAYS[square][direction] lists the squares from nearest to the edge. */
const RAYS = Array.from({ length: SQUARES }, (_, square) =>
  STEPS.map(([dRow, dCol]) => {
    const ray = []
    for (let n = 1; ; n++) {
      const next = squareAt(rowOf(square) + n * dRow, colOf(square) + n * dCol)
      if (next < 0) return ray
      ray.push(next)
    }
  }),
)

const isKing = (piece: Piece) => piece === 2 || piece === -2

function directions(piece: Piece) {
  if (isKing(piece)) return ALL
  return piece > 0 ? UP : DOWN
}

export function quietMoves({ board, turn }: Position): Move[] {
  const moves: Move[] = []
  board.forEach((piece, from) => {
    if (piece * turn <= 0) return
    for (const direction of directions(piece)) {
      for (const to of RAYS[from]![direction]!) {
        if (board[to] !== 0) break
        moves.push({ from, to, captured: [] })
        if (!isKing(piece)) break
      }
    }
  })
  return moves
}

/** Every enemy piece that can be jumped from a square, with the squares to land on behind it. */
function jumps(board: Board, from: number, piece: Piece) {
  const found: { victim: number; landings: number[] }[] = []
  for (const direction of directions(piece)) {
    const ray = RAYS[from]![direction]!
    let i = 0
    if (isKing(piece)) while (board[ray[i]!] === 0) i++
    const victim = ray[i]
    if (victim === undefined || board[victim]! * piece >= 0) continue
    const landings = []
    for (i++; board[ray[i]!] === 0; i++) {
      landings.push(ray[i]!)
      if (!isKing(piece)) break
    }
    if (landings.length > 0) found.push({ victim, landings })
  }
  return found
}

export function captureMoves({ board, turn }: Position): Move[] {
  const moves: Move[] = []
  board.forEach((piece, from) => {
    if (piece * turn <= 0) return
    for (const { victim, landings } of jumps(board, from, piece)) {
      for (const to of landings) moves.push({ from, to, captured: [victim] })
    }
  })
  return moves
}

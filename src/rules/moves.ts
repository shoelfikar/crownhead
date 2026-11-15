import { SQUARES, colOf, rowOf, squareAt } from './board.ts'
import type { Piece, Position } from './board.ts'

export type Move = {
  readonly from: number
  readonly to: number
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
        moves.push({ from, to })
        if (!isKing(piece)) break
      }
    }
  })
  return moves
}

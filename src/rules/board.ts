export type Side = 1 | -1
export const WHITE: Side = 1
export const BLACK: Side = -1

/** 0 is empty, 1 a man, 2 a king. The sign is the side. */
export type Piece = -2 | -1 | 0 | 1 | 2

/** The 32 dark squares, row by row from White's side: 0 is a1, 3 is g1, 4 is b2, 31 is h8. */
export type Board = readonly Piece[]
export type Position = { readonly board: Board; readonly turn: Side }

export const SQUARES = 32

export const rowOf = (square: number) => square >> 2
export const colOf = (square: number) => ((square & 3) << 1) | (rowOf(square) & 1)

/** Returns -1 for a light square or one that is off the board. */
export function squareAt(row: number, col: number): number {
  const onBoard = row >= 0 && row < 8 && col >= 0 && col < 8
  return onBoard && (row + col) % 2 === 0 ? row * 4 + (col >> 1) : -1
}

export function startPosition(): Position {
  const board = Array.from({ length: SQUARES }, (_, square): Piece => {
    if (rowOf(square) < 3) return WHITE
    return rowOf(square) > 4 ? BLACK : 0
  })
  return { board, turn: WHITE }
}

import { expect, test } from 'vitest'
import { BLACK, SQUARES, WHITE, colOf, rowOf, squareAt, startPosition } from './board.ts'

test('numbers exactly the 32 dark squares', () => {
  const squares = []
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const square = squareAt(row, col)
      if (square < 0) continue
      expect([rowOf(square), colOf(square)]).toEqual([row, col])
      squares.push(square)
    }
  }
  expect(squares).toEqual(Array.from({ length: SQUARES }, (_, i) => i))
  expect(squareAt(0, 0)).toBe(0)
  expect(squareAt(0, 1)).toBe(-1)
  expect(squareAt(-1, 1)).toBe(-1)
  expect(squareAt(8, 0)).toBe(-1)
})

test('starts with 12 men per side on the first three rows, White to move', () => {
  const { board, turn } = startPosition()
  const rowsOf = (side: number) => board.flatMap((piece, square) => (piece === side ? [rowOf(square)] : []))
  expect(rowsOf(WHITE)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2])
  expect(rowsOf(BLACK)).toEqual([5, 5, 5, 5, 6, 6, 6, 6, 7, 7, 7, 7])
  expect(turn).toBe(WHITE)
})

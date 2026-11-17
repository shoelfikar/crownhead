import { expect, test } from 'vitest'
import type { Position } from './board.ts'
import { startPosition } from './board.ts'
import { applyMove, legalMoves } from './moves.ts'
import { parsePosition } from './notation.ts'

/** Counts every legal line of play to a fixed depth. One wrong rule changes the total. */
function perft(position: Position, depth: number): number {
  const moves = legalMoves(position)
  if (depth === 1) return moves.length
  return moves.reduce((total, move) => total + perft(applyMove(position, move), depth - 1), 0)
}

// Reference counts come from a separate implementation. Do not edit them to make a test pass.
test.each([
  ['start', startPosition(), [7, 49, 302, 1469, 7361, 36768, 179740]],
  ['kings', parsePosition('W:WKc1,Ke1,b4,g3,d6:BKb8,Kf8,c7,e5,f6,g5'), [1, 1, 14, 146, 1268]],
])('perft from the %s position', (_, position, expected) => {
  expect(expected.map((_, i) => perft(position, i + 1))).toEqual(expected)
})

import { expect, test } from 'vitest'
import { legalMoves, legalPaths } from '../rules/moves.ts'
import { parsePosition, parseSquare, squareName } from '../rules/notation.ts'
import { matchingMoves, nextSquares } from './selection.ts'

const choices = (position: string, ...chosen: string[]) =>
  nextSquares(legalPaths(parsePosition(position)), chosen.map(parseSquare)).map(squareName).sort()

test('offers every step of a man', () => {
  expect(choices('W:Wc3:Bh8', 'c3')).toEqual(['b4', 'd4'])
  expect(choices('W:Wc3,a1:Bd4', 'a1')).toEqual([])
})

test('offers both branches of a capture after the first jump', () => {
  const position = 'W:Wc1:Bd2,d4,f4'
  expect(choices(position, 'c1')).toEqual(['e3'])
  expect(choices(position, 'c1', 'e3')).toEqual(['c5', 'g5'])
  expect(choices(position, 'c1', 'e3', 'g5')).toEqual([])
})

test('offers a king every landing square, even when the routes end the same', () => {
  const position = 'W:WKg7:Bb2,e5'
  expect(legalMoves(parsePosition(position))).toHaveLength(1)
  expect(choices(position, 'g7')).toEqual(['c3', 'd4'])
})

test('is complete exactly when no square is left to choose', () => {
  const moves = legalPaths(parsePosition('W:WKa1,c1:Bb2,d2,d4,f4,d6,f6'))
  for (const { from, path } of moves) {
    for (let n = 0; n <= path.length; n++) {
      const chosen = [from, ...path.slice(0, n)]
      expect(nextSquares(moves, chosen).length === 0).toBe(n === path.length)
      expect(matchingMoves(moves, chosen).length).toBeGreaterThan(0)
    }
  }
})

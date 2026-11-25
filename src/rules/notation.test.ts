import { expect, test } from 'vitest'
import { startPosition } from './board.ts'
import { formatPosition, parsePosition, parseSquare } from './notation.ts'

test.each([
  'W:WKc1,Ke1,g3,b4,d6:Be5,g5,f6,c7,Kb8,Kf8',
  'B:Wa1:BKh8',
  'W:W:Bb8',
])('round-trips %s', (text) => {
  expect(formatPosition(parsePosition(text))).toBe(text)
})

test('round-trips the starting position', () => {
  const start = startPosition()
  expect(parsePosition(formatPosition(start))).toEqual(start)
})

test('reads kings, men, and the side to move', () => {
  const { board, turn } = parsePosition('B:WKc1:Be5')
  expect(board[parseSquare('c1')]).toBe(2)
  expect(board[parseSquare('e5')]).toBe(-1)
  expect(board.filter(Boolean)).toHaveLength(2)
  expect(turn).toBe(-1)
})

test.each([
  ['a light square', 'W:Wa2:Bb8'],
  ['a square off the board', 'W:Wi1:Bb8'],
  ['two pieces on one square', 'W:Wc3:Bc3'],
  ['an uncrowned man on its last row', 'W:Wb8:Ba7'],
  ['a missing side', 'W:Wa1'],
  ['other text', 'hello'],
])('rejects %s', (_, text) => {
  expect(() => parsePosition(text)).toThrow()
})

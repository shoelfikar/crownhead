import { expect, test } from 'vitest'
import type { Piece, Position, Side } from '../rules/board.ts'
import { startPosition } from '../rules/board.ts'
import { parsePosition } from '../rules/notation.ts'
import { evaluate } from './evaluate.ts'

/** The same position seen from the other side of the board. */
const mirrored = ({ board, turn }: Position): Position => ({
  board: board.toReversed().map((piece) => (piece === 0 ? 0 : -piece) as Piece),
  turn: -turn as Side,
})
const passed = ({ board, turn }: Position): Position => ({ board, turn: -turn as Side })

const POSITIONS = ['W:WKc1,Ke1,b4,g3,d6:BKb8,Kf8,c7,e5,f6,g5', 'B:Wa1,c3,Kh8:Bb8,d6', 'W:Wd4:BKh8']

test.each(POSITIONS)('changes sign with the colors: %s', (text) => {
  const position = parsePosition(text)
  expect(evaluate(position)).not.toBe(0)
  expect(evaluate(mirrored(position))).toBe(evaluate(position))
  expect(evaluate(passed(position))).toBe(-evaluate(position))
})

test('the starting position is even', () => {
  expect(evaluate(startPosition())).toBeCloseTo(0)
})

test('prefers an extra man, a king over a man, and an advanced man', () => {
  const value = (text: string) => evaluate(parsePosition(text))
  expect(value('W:Wa1,c1:Bb8')).toBeGreaterThan(value('W:Wa1:Bb8'))
  expect(value('W:WKc3:Bb8')).toBeGreaterThan(value('W:Wc3:Bb8'))
  expect(value('W:Wd6:Bb8')).toBeGreaterThan(value('W:Wd2:Bb8'))
})

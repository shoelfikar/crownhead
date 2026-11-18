import { expect, test } from 'vitest'
import { applyMove, legalMoves } from '../src/rules/moves.ts'
import { parsePosition } from '../src/rules/notation.ts'
import { solveEndgames } from './endgames.ts'

const { positions, solve } = solveEndgames()

test('every label agrees with the labels one move later', () => {
  let wrong = 0
  for (const position of positions) {
    const { result, plies } = solve(position)
    const replies = legalMoves(position).map((move) => solve(applyMove(position, move)))
    const lost = replies.filter((reply) => reply.result === -1).map((reply) => reply.plies)
    const won = replies.filter((reply) => reply.result === 1).map((reply) => reply.plies)
    const expected =
      lost.length > 0
        ? [1, Math.min(...lost) + 1]
        : won.length === replies.length
          ? [-1, Math.max(-1, ...won) + 1]
          : [0, 0]
    if (result !== expected[0] || plies !== expected[1]) wrong++
  }
  expect(positions.length).toBe(399_040)
  expect(wrong).toBe(0)
})

test.each([
  ['a capture that takes the last piece', 'W:WKa1:Bd4', 1, 1],
  ['having no move', 'W:Wa3:Bb4,c5', -1, 0],
  ['king against king', 'W:WKa1:BKh2', 0, 0],
])('knows %s', (_, text, result, plies) => {
  expect(solve(parsePosition(text))).toEqual({ result, plies })
})

import { expect, test } from 'vitest'
import { WHITE } from '../src/rules/board.ts'
import type { Position } from '../src/rules/board.ts'
import { quietLimit } from '../src/rules/game.ts'
import { isKing, legalMoves } from '../src/rules/moves.ts'
import { solveEndgames } from './endgames.ts'

const kings = solveEndgames([2, -2], 4)

/** Such as "2-1": first the side to move, then the other. */
const material = ({ board, turn }: Position) =>
  [turn, -turn].map((side) => board.filter((piece) => piece * side > 0).length).join('-')

test('agrees with the solver that also knows men', () => {
  const { positions, solve } = solveEndgames()
  const shared = positions.filter(({ board }) => board.every((piece) => piece === 0 || isKing(piece)))
  expect(shared.length).toBe(61_504)
  expect(shared.filter((position) => JSON.stringify(solve(position)) !== JSON.stringify(kings.solve(position)))).toEqual([])
})

// The shorter draw rule rests on these numbers. They count moves by either side.
test('knows how long a win can take with only kings left', () => {
  const longest: Record<string, { win: number; loss: number }> = {}
  for (const position of kings.positions) {
    if (position.turn !== WHITE || legalMoves(position)[0]?.captured.length !== 0) continue
    const { result, plies } = kings.solve(position)
    // A forced win must fit in the limit, whoever has to move first.
    if (result !== 0) expect(plies).toBeLessThanOrEqual(quietLimit(position) * 2)
    const seen = (longest[material(position)] ??= { win: 0, loss: 0 })
    if (result === 1) seen.win = Math.max(seen.win, plies)
    if (result === -1) seen.loss = Math.max(seen.loss, plies)
  }
  expect(longest).toEqual({
    '1-1': { win: 3, loss: 2 },
    '2-1': { win: 7, loss: 0 },
    '1-2': { win: 0, loss: 8 },
    '2-2': { win: 7, loss: 6 },
    '3-1': { win: 25, loss: 0 },
    '1-3': { win: 0, loss: 26 },
  })
})

import { expect, test } from 'vitest'
import { createSearch } from '../src/ai/search.ts'
import type { Position } from '../src/rules/board.ts'
import { newGame, outcome, playMove } from '../src/rules/game.ts'
import { applyMove, legalMoves } from '../src/rules/moves.ts'
import { formatPosition } from '../src/rules/notation.ts'
import { seededRandom } from './arena.ts'
import { solveEndgames } from './endgames.ts'

// Hard thinks for 900 ms. A phone about four times slower than this machine gets this much done.
const WIN_TIME_MS = 225
// Holding a draw is easier, so give it far less.
const DRAW_TIME_MS = 15
const DRAW_PLIES = 24

const { positions, solve } = solveEndgames()
const random = seededRandom(7)

function sample(result: 1 | 0, count: number): Position[] {
  const picked: Position[] = []
  while (picked.length < count) {
    const position = positions[Math.floor(random() * positions.length)]!
    if (solve(position).result === result) picked.push(position)
  }
  return picked
}

/** The strongest reply there is: keep the best result, and put off a loss for as long as possible. */
function perfectReply(position: Position) {
  const value = (move: (typeof moves)[number]) => {
    const { result, plies } = solve(applyMove(position, move))
    return result === 0 ? random() : -result * (1000 - plies)
  }
  const moves = legalMoves(position)
  return moves.map((move) => ({ move, value: value(move) })).reduce((a, b) => (b.value > a.value ? b : a)).move
}

function play(position: Position, timeMs: number, maxPlies: number) {
  const search = createSearch()
  let game = newGame(position)
  for (let ply = 0; ply < maxPlies && !outcome(game); ply++) {
    const hard = game.position.turn === position.turn
    game = playMove(game, hard ? search(game, { timeMs }).move : perfectReply(game.position))
  }
  return outcome(game)
}

test('wins 250 endgames that are proven wins', () => {
  const failed = sample(1, 250).filter((position) => play(position, WIN_TIME_MS, Infinity)?.winner !== position.turn)
  expect(failed.map(formatPosition)).toEqual([])
})

test('never loses 250 endgames that are proven draws', () => {
  const failed = sample(0, 250).filter((position) => play(position, DRAW_TIME_MS, DRAW_PLIES)?.winner === -position.turn)
  expect(failed.map(formatPosition)).toEqual([])
})

import { expect, test } from 'vitest'
import type { Position } from '../rules/board.ts'
import { newGame, playMove } from '../rules/game.ts'
import { applyMove, legalMoves } from '../rules/moves.ts'
import { formatPosition, parsePosition, squareName } from '../rules/notation.ts'
import { evaluate } from './evaluate.ts'
import { WIN, createSearch } from './search.ts'

const search = createSearch()

/** The same search without any shortcut. Shallow enough that no position can repeat. */
function minimax(position: Position, depth: number, ply = 0): number {
  const moves = legalMoves(position)
  if (moves.length === 0) return ply - WIN
  if (depth <= 0 && moves[0]!.captured.length === 0) return evaluate(position)
  return Math.max(...moves.map((move) => -minimax(applyMove(position, move), depth - 1, ply + 1)))
}

test.each([
  [formatPosition(newGame().position), 5],
  ['W:Wc3,e3,g3,b2,d2:Bb6,d6,f6,c7,e7', 5],
  ['B:Wc3,e3,Kg1:Bb6,Kd6,f6', 3],
  ['W:WKc1,Ke3,b4:BKb8,Kf8,a7', 3],
])('finds the same score as plain minimax: %#', (text, depth) => {
  const position = parsePosition(text)
  expect(search(newGame(position), { depth }).score).toBe(minimax(position, depth))
})

test('looks past its depth while a capture is pending', () => {
  // After c3-d4 or c3-b4 nothing is lost yet, but Black captures on the very next move.
  const position = parsePosition('W:Wc3,h2:Ba5,e5,h8')
  const { move, score } = search(newGame(position), { depth: 1 })
  expect(squareName(move.from)).toBe('h2')
  expect(score).toBeGreaterThan(-150)
})

test('takes the win in one move', () => {
  const { move, score } = search(newGame(parsePosition('W:WKa1,h2:Bd4')), { depth: 4 })
  expect(squareName(move.captured[0]!)).toBe('d4')
  expect(score).toBe(WIN - 1)
})

test('sees a repetition as a draw', () => {
  // Black is far behind, so going back to an earlier position is its best result.
  let game = newGame(parsePosition('W:WKa1,Kc1:BKh2'))
  for (const [from, to] of [['a1', 'b2'], ['h2', 'g1'], ['b2', 'a1']]) {
    const move = legalMoves(game.position).find((m) => squareName(m.from) === from && squareName(m.to) === to)
    game = playMove(game, move!)
  }
  expect(search(game, { depth: 2 }).score).toBeCloseTo(0)
})

test('stops when time is up', () => {
  const started = performance.now()
  const { depth } = search(newGame(), { timeMs: 60 })
  expect(performance.now() - started).toBeLessThan(200)
  expect(depth).toBeGreaterThan(3)
})

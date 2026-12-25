import { expect, test } from 'vitest'
import { playedPastDraw, seededRandom } from '../../tools/arena.ts'
import { BLACK } from '../rules/board.ts'
import { newGame, outcome, playMove } from '../rules/game.ts'
import { legalPaths } from '../rules/moves.ts'
import type { Move } from '../rules/moves.ts'
import { formatMatch, parseMatch } from './saved-match.ts'

const setup = { level: 'hard', side: BLACK } as const

test('restores any unfinished game, with what the draw rules need', () => {
  const random = seededRandom(3)
  let longest = 0
  for (let n = 0; n < 60; n++) {
    let game = newGame()
    const moves: Move[] = []
    for (;;) {
      const paths = legalPaths(game.position)
      const move = paths[Math.floor(random() * paths.length)]!
      const next = playMove(game, move)
      if (outcome(next)) break
      game = next
      moves.push(move)
    }
    longest = Math.max(longest, game.recent.length)
    expect(parseMatch(formatMatch({ setup, game, moves }))).toEqual({ setup, game, moves })
  }
  // Some games must have had a stretch that counts toward a draw.
  expect(longest).toBeGreaterThan(5)
})

test('keeps a game that began when a draw came later than it does now', () => {
  const moves = playedPastDraw(1)
  expect(parseMatch(JSON.stringify({ level: 'hard', side: BLACK, moves }))?.moves).toHaveLength(moves.length)
})

test('remembers what was left of the turn, and never more than a whole turn', () => {
  const match = { setup: { ...setup, timer: true }, left: 12_345, game: newGame(), moves: [] }
  expect(parseMatch(formatMatch(match))).toEqual(match)
  const text = (left: unknown) => JSON.stringify({ level: 'hard', side: BLACK, timer: true, left, moves: [] })
  expect([99_999, -5, 'soon', undefined, null].map((left) => parseMatch(text(left))!.left)).toEqual([30_000, 0, 0, 0, 0])
  // Games saved before there was a timer go on without one.
  expect(parseMatch('{"level":"easy","side":1,"moves":[]}')).toEqual({ setup: { level: 'easy', side: 1 }, game: newGame(), moves: [] })
})

test('ignores damaged text', () => {
  const good = '{"level":"easy","side":1,"moves":["c3-d4"]}'
  expect(parseMatch(good)?.moves).toHaveLength(1)
  for (const bad of [
    '', 'null', '5', '[]', '{', good.slice(0, -4),
    good.replace('easy', 'expert'), good.replace('1', '2'), good.replace('"c3-d4"', '"c3-e5"'),
    good.replace('"c3-d4"', 'null'), good.replace('["c3-d4"]', '"c3-d4"'), good.replace('"c3-d4"', '"c3-d4","e3-f4"'),
  ]) {
    expect(parseMatch(bad), bad).toBeNull()
  }
})

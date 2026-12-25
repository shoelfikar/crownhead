import { expect, test } from 'vitest'
import { playedPastDraw } from '../../tools/arena.ts'
import { outcome } from './game.ts'
import { replay } from './record.ts'

test('replays a game that began when a draw came later than it does now', () => {
  const moves = playedPastDraw(1)
  const played = replay(moves)!
  expect(played.moves).toHaveLength(moves.length)
  expect(outcome(played.game)?.winner).toBeNull()
})

test('refuses illegal moves and damaged ones', () => {
  for (const bad of [['c3-e5'], ['c3-d4', 'c3-d4'], [null], ['']]) expect(replay(bad), String(bad)).toBeNull()
})

import { expect, test } from 'vitest'
import { playMatch, points, randomPlayer, seededRandom } from './arena.ts'

test('two random players score about even over 200 games', async () => {
  const score = await playMatch(randomPlayer(seededRandom(1)), randomPlayer(seededRandom(2)), 200, 3)
  expect(score.wins + score.draws + score.losses).toBe(200)
  expect(points(score)).toBeGreaterThan(0.4)
  expect(points(score)).toBeLessThan(0.6)
})

test('the same seed replays the same match', async () => {
  const play = () => playMatch(randomPlayer(seededRandom(1)), randomPlayer(seededRandom(2)), 10, 3)
  expect(await play()).toEqual(await play())
})

import { expect, test } from 'vitest'
import { seededRandom } from '../../tools/arena.ts'
import { knock } from './sound.ts'

test.each([22_050, 44_100, 48_000])('makes a short knock that is neither silent nor distorted, at %i Hz', (rate) => {
  const samples = knock(rate, seededRandom(1))
  const loudest = (from: number, to: number) => Math.max(...samples.slice(from * rate, to * rate).map(Math.abs))
  expect(loudest(0, 0.01)).toBeCloseTo(0.6)
  // Dry: a tenth is left after a twentieth of a second, and nothing at the end.
  expect(loudest(0.05, 0.2)).toBeLessThan(0.06)
  expect(Math.abs(samples[0]!)).toBeLessThan(0.001)
  expect(Math.abs(samples.at(-1)!)).toBeLessThan(0.001)
})

test('never makes the same knock twice', () => {
  const random = seededRandom(1)
  expect(knock(44_100, random)).not.toEqual(knock(44_100, random))
})

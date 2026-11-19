import { expect, test } from 'vitest'
import { newGame } from '../rules/game.ts'
import { legalMoves } from '../rules/moves.ts'
import { parsePosition } from '../rules/notation.ts'
import { createComputer } from './levels.ts'
import type { Level } from './levels.ts'

const LEVELS: Level[] = ['easy', 'medium', 'hard']

test.each(LEVELS)('%s varies its first move', (level) => {
  const first = createComputer(level, () => 0)(newGame())
  const last = createComputer(level, () => 0.99)(newGame())
  expect(first).not.toEqual(last)
})

test.each(LEVELS)('%s answers with a legal move', (level) => {
  const game = newGame(parsePosition('B:Wc3,e3,b2:Bb6,d6,f6'))
  expect(legalMoves(game.position)).toContainEqual(createComputer(level, () => 0.5, 50)(game))
})

test('only Easy slips', () => {
  // Crowning on b8 loses a man, b2-c3 keeps it. A low random number makes Easy slip.
  const game = newGame(parsePosition('W:Wb2,c7:Ba3,h4'))
  const moves = legalMoves(game.position)
  expect(createComputer('easy', () => 0)(game)).toEqual(moves[0])
  const best = createComputer('medium', () => 0.9)(game)
  expect(createComputer('medium', () => 0)(game)).toEqual(best)
})

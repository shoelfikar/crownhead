import { expect, test } from 'vitest'
import { BLACK, WHITE } from '../rules/board.ts'
import { newGame, outcome } from '../rules/game.ts'
import { parsePosition } from '../rules/notation.ts'
import { endingTexts, helpedText, lateText } from './texts.ts'

test('explains every ending in its own words', () => {
  const texts = [
    endingTexts(outcome(newGame(parsePosition('B:Wc3:B')))!, WHITE, false),
    endingTexts(outcome(newGame(parsePosition('B:Wc3:B')))!, BLACK, false),
    endingTexts({ winner: WHITE, reason: 'no-moves' }, WHITE, true),
    endingTexts({ winner: null, reason: 'repetition' }, WHITE, true),
    endingTexts({ winner: null, reason: 'forty-moves' }, WHITE, true),
    endingTexts({ winner: BLACK, reason: 'resigned' }, WHITE, true),
  ]
  expect(texts.map(({ title }) => title)).toEqual(['You won', 'You lost', 'You won', 'Draw', 'Draw', 'You lost'])
  expect(texts[0]!.explanation).toBe('The computer has no pieces left.')
  expect(texts[1]!.explanation).toBe('You have no pieces left.')
  expect(texts[2]!.explanation).toBe('The computer has no moves left.')
  expect(texts[4]!.explanation).toBe('40 moves each without progress.')
  expect(endingTexts({ winner: null, reason: 'forty-moves' }, WHITE, true, 'The computer', 15).explanation).toBe('15 moves each without progress.')
  expect(new Set(texts.map(({ explanation }) => explanation)).size).toBe(texts.length)
})

test('names the opponent of an online game, and says for whom the computer played', () => {
  expect(endingTexts({ winner: WHITE, reason: 'resigned' }, WHITE, true, 'Your opponent').explanation).toBe('Your opponent resigned.')
  expect([[], [WHITE], [BLACK], [BLACK, WHITE]].map((helped) => helpedText(helped, WHITE))).toEqual([
    '',
    'The computer played some moves for you.',
    'The computer played some moves for your opponent.',
    'The computer played some moves for both of you.',
  ])
})

test('explains a random move to both players, for as long as it matters', () => {
  const [own, theirs] = ['Your time ran out, so your last move was random.', 'Their time ran out, so that move was random.']
  // White was late with the third move of the game, which is number 2.
  expect([2, 3, 4, 5].map((count) => lateText(2, count, WHITE))).toEqual(['', own, own, ''])
  expect([2, 3, 4, 5].map((count) => lateText(2, count, BLACK))).toEqual(['', theirs, '', ''])
  expect(lateText(null, 0, WHITE)).toBe('')
})

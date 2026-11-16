import { expect, test } from 'vitest'
import { BLACK, WHITE } from './board.ts'
import { newGame, outcome, playMove } from './game.ts'
import type { Game } from './game.ts'
import { legalMoves } from './moves.ts'
import { parsePosition, squareName } from './notation.ts'

const from = (text: string) => newGame(parsePosition(text))

function play(game: Game, ...moves: string[]): Game {
  for (const name of moves) {
    const move = legalMoves(game.position).find((m) => `${squareName(m.from)}-${squareName(m.to)}` === name)
    if (!move) throw new Error(`Not legal: ${name}`)
    game = playMove(game, move)
  }
  return game
}

test('a new game is not over', () => {
  expect(outcome(newGame())).toBeNull()
})

test('a side with no pieces left loses', () => {
  expect(outcome(play(from('W:Wd4:Be5'), 'd4-f6'))).toEqual({ winner: WHITE, reason: 'no-moves' })
})

test('a side with only blocked pieces loses', () => {
  expect(outcome(from('W:Wa3:Bb4,c5'))).toEqual({ winner: BLACK, reason: 'no-moves' })
})

test('the same position with the same side to move three times is a draw', () => {
  const circle = ['a1-b2', 'h2-g1', 'b2-a1', 'g1-h2']
  const twice = play(from('W:WKa1:BKh2'), ...circle)
  expect(outcome(twice)).toBeNull()
  expect(outcome(play(twice, ...circle))).toEqual({ winner: null, reason: 'repetition' })
})

test('moving a man clears earlier positions', () => {
  const circle = ['a1-b2', 'h2-g1', 'b2-a1', 'g1-h2']
  const game = play(from('W:WKa1,a3:BKh2'), ...circle, 'a3-b4', 'h2-g1')
  expect(game.recent).toHaveLength(2)
})

/** Plays quiet king moves, always into the position seen least often. */
function shuffle(game: Game, plies: number): Game {
  for (let ply = 0; ply < plies; ply++) {
    const next = legalMoves(game.position)
      .map((move) => playMove(game, move))
      .filter((option) => option.recent.length === game.recent.length + 1)
      .filter((option) => legalMoves(option.position).every((move) => move.captured.length === 0))
      .find((option) => outcome(option)?.reason !== 'repetition')
    if (!next) throw new Error('No quiet move left')
    game = next
  }
  return game
}

test('forty moves each without progress is a draw, and not one move sooner', () => {
  const almost = shuffle(from('W:WKa1:BKh2'), 79)
  expect(outcome(almost)).toBeNull()
  expect(outcome(shuffle(almost, 1))).toEqual({ winner: null, reason: 'forty-moves' })
})

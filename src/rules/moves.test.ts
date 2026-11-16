import { describe, expect, test } from 'vitest'
import { captureMoves, quietMoves } from './moves.ts'
import type { Move } from './moves.ts'
import { parsePosition, squareName } from './notation.ts'

const names = (moves: Move[]) => moves.map((move) => `${squareName(move.from)}-${squareName(move.to)}`).sort()
const captures = (text: string) =>
  captureMoves(parsePosition(text))
    .map(({ from, to, captured }) => `${squareName(from)}x${squareName(to)} ${captured.map(squareName).sort()}`)
    .sort()
const quiet = (text: string) => names(quietMoves(parsePosition(text)))

describe('quiet moves', () => {
  test('a man steps one square forward only', () => {
    expect(quiet('W:Wd4:B')).toEqual(['d4-c5', 'd4-e5'])
    expect(quiet('B:W:Bd4')).toEqual(['d4-c3', 'd4-e3'])
  })

  test('a man on the edge has one way forward', () => {
    expect(quiet('W:Wa3:B')).toEqual(['a3-b4'])
    expect(quiet('W:Wh4:B')).toEqual(['h4-g5'])
  })

  test('a king slides any distance in every direction', () => {
    expect(quiet('W:WKc3:B')).toEqual([
      'c3-a1', 'c3-a5', 'c3-b2', 'c3-b4', 'c3-d2', 'c3-d4', 'c3-e1', 'c3-e5', 'c3-f6', 'c3-g7', 'c3-h8',
    ])
  })

  test('a king stops before any piece', () => {
    expect(quiet('W:WKa1,d4:B')).toEqual(['a1-b2', 'a1-c3', 'd4-c5', 'd4-e5'])
    expect(quiet('W:WKa1:Bc3,d4')).toEqual(['a1-b2'])
  })
})

describe('single captures', () => {
  test('a man captures forward but never backward', () => {
    expect(captures('W:Wd4:Be5,c3')).toEqual(['d4xf6 e5'])
    expect(captures('B:We5,c3:Bd4')).toEqual(['d4xb2 c3'])
  })

  test('a man only captures an adjacent piece with an empty square behind it', () => {
    expect(captures('W:Wd4:Bf6')).toEqual([])
    expect(captures('W:Wd4:Be5,f6')).toEqual([])
    expect(captures('W:Wd4,e5:B')).toEqual([])
    expect(captures('W:Wg3:Bh4')).toEqual([])
  })

  test('a king captures from a distance and lands on any open square behind', () => {
    expect(captures('W:WKa1:Bd4')).toEqual(['a1xe5 d4', 'a1xf6 d4', 'a1xg7 d4', 'a1xh8 d4'])
    expect(captures('W:WKa1,g7:Bd4')).toEqual(['a1xe5 d4', 'a1xf6 d4'])
  })

  test('a king captures backward', () => {
    expect(captures('W:WKh8:Bb2')).toEqual(['h8xa1 b2'])
  })

  test('a king cannot jump two pieces in a row or its own piece', () => {
    expect(captures('W:WKa1:Bd4,e5')).toEqual([])
    expect(captures('W:WKa1,c3:Bd4,e5')).toEqual([])
  })
})

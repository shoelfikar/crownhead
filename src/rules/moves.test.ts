import { describe, expect, test } from 'vitest'
import { quietMoves } from './moves.ts'
import type { Move } from './moves.ts'
import { parsePosition, squareName } from './notation.ts'

const names = (moves: Move[]) => moves.map((move) => `${squareName(move.from)}-${squareName(move.to)}`).sort()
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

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

describe('multiple captures', () => {
  test('a man must finish the whole sequence', () => {
    const [move, ...others] = captureMoves(parsePosition('W:Wa1:Bb2,d4'))
    expect(others).toEqual([])
    expect(move!.path.map(squareName)).toEqual(['c3', 'e5'])
    expect(move!.captured.map(squareName)).toEqual(['b2', 'd4'])
  })

  test('a man may choose between branches', () => {
    expect(captures('W:Wc1:Bd2,d4,f4')).toEqual(['c1xc5 d2,d4', 'c1xg5 d2,f4'])
  })

  test('a man that reaches the last row stops, even if a king could go on', () => {
    expect(captures('W:Wf6:Be7,c7')).toEqual(['f6xd8 e7'])
  })

  test('a king must land where it can capture again', () => {
    expect(captures('W:WKa1:Bd4,e7')).toEqual(['a1xd8 d4,e7'])
  })

  test('a captured piece blocks the way until the move ends', () => {
    // From b4 or a5 the king could go back through c3 to reach f2, if c3 were already gone.
    expect(captures('W:WKe1:Bc3,f2,f4')).toEqual([
      'e1xa1 c3,f2,f4', 'e1xa5 c3', 'e1xb2 c3,f2,f4', 'e1xb4 c3',
    ])
  })

  test('a king may end on the square it started from', () => {
    expect(captures('W:WKe7:Bg3,d4,g5,d6')).toContain('e7xe7 d4,d6,g3,g5')
  })
})

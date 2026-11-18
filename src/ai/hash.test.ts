import { expect, test } from 'vitest'
import type { Position } from '../rules/board.ts'
import { startPosition } from '../rules/board.ts'
import { applyMove, legalMoves } from '../rules/moves.ts'
import { formatPosition } from '../rules/notation.ts'
import { hashPosition } from './hash.ts'

test('different positions get different hashes', () => {
  const hashes = new Map<string, number>()
  const visit = (position: Position, depth: number) => {
    hashes.set(formatPosition(position), hashPosition(position))
    if (depth > 0) for (const move of legalMoves(position)) visit(applyMove(position, move), depth - 1)
  }
  visit(startPosition(), 6)
  expect(hashes.size).toBeGreaterThan(5000)
  expect(new Set(hashes.values()).size).toBe(hashes.size)
})

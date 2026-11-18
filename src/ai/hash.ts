import type { Position } from '../rules/board.ts'
import { BLACK, SQUARES } from '../rules/board.ts'

// Fixed pseudo-random numbers, so a position has the same hash in every session.
let state = 0x9e3779b9
function next(): number {
  state = (Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) | 0
  let t = Math.imul(state ^ (state >>> 12), 0x297a2d39)
  t ^= t >>> 15
  return t | 0
}
const LOW = Int32Array.from({ length: SQUARES * 5 }, next)
const HIGH = Int32Array.from({ length: SQUARES * 5 }, next)
const [TURN_LOW, TURN_HIGH] = [next(), next()]

/** A 53-bit hash, the most a plain number holds exactly. */
export function hashPosition({ board, turn }: Position): number {
  let low = turn === BLACK ? TURN_LOW : 0
  let high = turn === BLACK ? TURN_HIGH : 0
  for (let square = 0; square < SQUARES; square++) {
    const piece = board[square]!
    if (piece === 0) continue
    const index = square * 5 + piece + 2
    low ^= LOW[index]!
    high ^= HIGH[index]!
  }
  return (high >>> 11) * 2 ** 32 + (low >>> 0)
}

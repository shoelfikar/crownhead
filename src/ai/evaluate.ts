import { WHITE, rowOf } from '../rules/board.ts'
import type { Position } from '../rules/board.ts'
import { RAYS } from '../rules/moves.ts'

const MAN = 100
const KING = 300
/** Per row a man has advanced. */
const ADVANCE = 3
/** A man still on its first row keeps the enemy from crowning there. */
const HOME_GUARD = 8
/** Per open square next to a man, or on a king's diagonals. */
const MAN_MOBILITY = 2
const KING_MOBILITY = 3

/** Estimates a position in hundredths of a man, from the side to move's point of view. */
export function evaluate({ board, turn }: Position): number {
  let score = 0
  for (let square = 0; square < board.length; square++) {
    const piece = board[square]!
    if (piece === 0) continue
    const side = piece > 0 ? 1 : -1
    const rays = RAYS[square]!
    let value
    if (piece === side) {
      const advanced = side === WHITE ? rowOf(square) : 7 - rowOf(square)
      value = MAN + advanced * ADVANCE + (advanced === 0 ? HOME_GUARD : 0)
      const first = side === WHITE ? 0 : 2
      if (board[rays[first]![0]!] === 0) value += MAN_MOBILITY
      if (board[rays[first + 1]![0]!] === 0) value += MAN_MOBILITY
    } else {
      value = KING
      for (const ray of rays) {
        for (let i = 0; board[ray[i]!] === 0; i++) value += KING_MOBILITY
      }
    }
    score += side * value
  }
  return score * turn
}

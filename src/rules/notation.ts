import { BLACK, SQUARES, WHITE, colOf, rowOf, squareAt } from './board.ts'
import type { Piece, Position, Side } from './board.ts'

export const squareName = (square: number) => `${'abcdefgh'[colOf(square)]}${rowOf(square) + 1}`

export function parseSquare(name: string): number {
  const square = /^[a-h][1-8]$/.test(name) ? squareAt(Number(name[1]) - 1, name.charCodeAt(0) - 97) : -1
  if (square < 0) throw new Error(`Not a playable square: "${name}"`)
  return square
}

/** Reads text such as "W:WKc1,b4:BKf8,e5": side to move, then each side's pieces, K for a king. */
export function parsePosition(text: string): Position {
  const match = /^([WB]):W([^:]*):B([^:]*)$/.exec(text)
  if (!match) throw new Error(`Not a position: "${text}"`)
  const [, turn, white, black] = match
  const board: Piece[] = Array(SQUARES).fill(0)
  const place = (list: string, side: Side) => {
    for (const item of list.split(',').filter(Boolean)) {
      const king = item.startsWith('K')
      const square = parseSquare(king ? item.slice(1) : item)
      if (board[square] !== 0) throw new Error(`Two pieces on ${squareName(square)}`)
      if (!king && rowOf(square) === (side === WHITE ? 7 : 0)) {
        throw new Error(`Uncrowned man on the last row: ${squareName(square)}`)
      }
      board[square] = (king ? side * 2 : side) as Piece
    }
  }
  place(white!, WHITE)
  place(black!, BLACK)
  return { board, turn: turn === 'W' ? WHITE : BLACK }
}

export function formatPosition({ board, turn }: Position): string {
  const list = (side: Side) =>
    board
      .flatMap((piece, square) => (piece * side > 0 ? [(piece === side * 2 ? 'K' : '') + squareName(square)] : []))
      .join(',')
  return `${turn === WHITE ? 'W' : 'B'}:W${list(WHITE)}:B${list(BLACK)}`
}

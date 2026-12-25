import { BLACK, SQUARES, WHITE, rowOf } from '../src/rules/board.ts'
import type { Piece, Position } from '../src/rules/board.ts'
import { applyMove, legalMoves } from '../src/rules/moves.ts'

/** The result for the side to move with perfect play, and how many moves by either side it takes. */
export type Solution = { readonly result: 1 | 0 | -1; readonly plies: number }

const PIECES: readonly Piece[] = [1, 2, -1, -2]

/** Pieces in square order, 7 bits each, plus the side to move. Unique for up to six pieces. */
function idOf({ board, turn }: Position): number {
  // Starts at 1: a white man on a1 has code 0 and would otherwise vanish from the id.
  let id = 1
  for (let square = 0; square < SQUARES; square++) {
    const piece = board[square]!
    if (piece !== 0) id = id * 128 + square * 4 + PIECES.indexOf(piece)
  }
  return id * 2 + (turn === WHITE ? 0 : 1)
}

/** Every legal position with both sides present, at most `most` pieces, and only these kinds of piece. */
function allPositions(kinds: readonly Piece[], most: number): Position[] {
  const positions: Position[] = []
  const board: Piece[] = Array(SQUARES).fill(0)
  const place = (firstSquare: number, count: number) => {
    if (board.some((piece) => piece > 0) && board.some((piece) => piece < 0)) {
      for (const turn of [WHITE, BLACK]) positions.push({ board: [...board], turn })
    }
    if (count === most) return
    for (let square = firstSquare; square < SQUARES; square++) {
      for (const piece of kinds) {
        const uncrowned = (piece === WHITE && rowOf(square) === 7) || (piece === BLACK && rowOf(square) === 0)
        if (uncrowned) continue
        board[square] = piece
        place(square + 1, count + 1)
        board[square] = 0
      }
    }
  }
  place(0, 0)
  return positions
}

/**
 * Solves every endgame of up to three pieces by working backward from lost positions. This uses
 * only the rules, no evaluation, so it can prove the computer player right or wrong.
 * It ignores draws by repetition and by the forty-move rule.
 * With kings alone, which never turn into anything else, four pieces are few enough too.
 */
export function solveEndgames(kinds: readonly Piece[] = PIECES, most = 3) {
  const positions = allPositions(kinds, most)
  const indexById = new Map(positions.map((position, index) => [idOf(position), index]))
  // A missing index means the move captured the last enemy piece, which leaves a lost position.
  const next = positions.map((position) =>
    Int32Array.from(legalMoves(position), (move) => indexById.get(idOf(applyMove(position, move))) ?? -1),
  )
  const result = new Int8Array(positions.length)
  const plies = new Int16Array(positions.length)
  let open: number[] = []
  next.forEach((moves, index) => {
    if (moves.length === 0) result[index] = -1
    else open.push(index)
  })
  const isLost = (index: number) => index < 0 || result[index] === -1

  // Pass n labels exactly the positions decided in n plies, so a pass without any is the last one.
  for (let ply = 1; ; ply++) {
    const wins = open.filter((index) => next[index]!.some(isLost))
    const losses = open.filter((index) => next[index]!.every((move) => move >= 0 && result[move] === 1))
    if (wins.length + losses.length === 0) break
    for (const index of wins) result[index] = 1
    for (const index of losses) result[index] = -1
    for (const index of [...wins, ...losses]) plies[index] = ply
    open = open.filter((index) => result[index] === 0)
  }

  const solutionAt = (index: number) => ({ result: result[index], plies: plies[index] }) as Solution
  return {
    positions,
    solve: (position: Position): Solution => {
      const index = indexById.get(idOf(position))
      if (index !== undefined) return solutionAt(index)
      const ownPieces = position.board.some((piece) => piece * position.turn > 0)
      if (ownPieces) throw new Error(`Only positions with both sides, at most ${most} pieces and these kinds are solved`)
      return { result: -1, plies: 0 }
    },
  }
}


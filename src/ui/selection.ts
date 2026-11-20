import type { Move } from '../rules/moves.ts'

/** The moves that begin with the squares chosen so far: where the piece stood, then each landing. */
export const matchingMoves = (moves: readonly Move[], chosen: readonly number[]) =>
  moves.filter(({ from, path }) => [from, ...path].slice(0, chosen.length).join() === chosen.join())

/** Where the chosen piece may go next. Empty once the move is complete. */
export const nextSquares = (moves: readonly Move[], chosen: readonly number[]) => [
  ...new Set(matchingMoves(moves, chosen).flatMap(({ path }) => path[chosen.length - 1] ?? [])),
]

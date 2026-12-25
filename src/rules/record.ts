import { newGame, playMove } from './game.ts'
import type { Game } from './game.ts'
import { legalPaths } from './moves.ts'
import type { Move } from './moves.ts'
import { squareName } from './notation.ts'

/** Names every square a move touches, such as "c3-e5-g7". No two routes share a name. */
export const moveText = ({ from, path }: Move) => [from, ...path].map(squareName).join('-')

export const findMove = (game: Game, text: string) =>
  legalPaths(game.position).find((candidate) => moveText(candidate) === text)

/**
 * Plays a list of moves from the start. Returns null if one is illegal. It allows moves after a draw: the
 * game may have begun before the site was updated, when a draw came later.
 */
export function replay(texts: readonly unknown[]): { game: Game; moves: Move[] } | null {
  let game = newGame()
  const moves: Move[] = []
  for (const text of texts) {
    const move = typeof text === 'string' ? findMove(game, text) : undefined
    if (!move) return null
    game = playMove(game, move)
    moves.push(move)
  }
  return { game, moves }
}

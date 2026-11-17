import { WHITE } from '../src/rules/board.ts'
import type { Side } from '../src/rules/board.ts'
import { newGame, outcome, playMove } from '../src/rules/game.ts'
import type { Game } from '../src/rules/game.ts'
import { legalMoves } from '../src/rules/moves.ts'
import type { Move } from '../src/rules/moves.ts'

export type Player = (game: Game) => Move | Promise<Move>
export type Score = { wins: number; draws: number; losses: number }

const OPENING_PLIES = 6

/** Mulberry32: small, repeatable random numbers, so a match can be replayed from its seed. */
export function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const randomPlayer =
  (random: () => number): Player =>
  ({ position }) => {
    const moves = legalMoves(position)
    return moves[Math.floor(random() * moves.length)]!
  }

async function winner(white: Player, black: Player, game: Game): Promise<Side | null> {
  for (;;) {
    const result = outcome(game)
    if (result) return result.winner
    game = playMove(game, await (game.position.turn === WHITE ? white : black)(game))
  }
}

async function randomOpening(random: () => number): Promise<Game> {
  let game = newGame()
  const player = randomPlayer(random)
  for (let ply = 0; ply < OPENING_PLIES; ply++) game = playMove(game, await player(game))
  return game
}

/** Plays every opening twice with colors swapped, so a lopsided opening favors nobody. */
export async function playMatch(a: Player, b: Player, games: number, seed: number): Promise<Score> {
  const random = seededRandom(seed)
  const score = { wins: 0, draws: 0, losses: 0 }
  for (let pair = 0; pair < games / 2; pair++) {
    const opening = await randomOpening(random)
    for (const side of [WHITE, -WHITE]) {
      const won = await (side === WHITE ? winner(a, b, opening) : winner(b, a, opening))
      if (won === null) score.draws++
      else if (won === side) score.wins++
      else score.losses++
    }
  }
  return score
}

/** Share of points won, where a draw is half a point. */
export const points = ({ wins, draws, losses }: Score) => (wins + draws / 2) / (wins + draws + losses)

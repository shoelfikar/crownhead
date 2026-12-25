import { WHITE } from '../src/rules/board.ts'
import type { Side } from '../src/rules/board.ts'
import { newGame, outcome, playMove } from '../src/rules/game.ts'
import type { Game } from '../src/rules/game.ts'
import { isKing, legalMoves } from '../src/rules/moves.ts'
import type { Move } from '../src/rules/moves.ts'
import { moveText } from '../src/rules/record.ts'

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

/** Four king moves that lead back to the same position, if there are any. */
function circle(game: Game): Move[] | null {
  const quiet = ({ position }: Game) =>
    legalMoves(position).filter(({ from, captured }) => isKing(position.board[from]!) && captured.length === 0)
  const back = (from: Game, { from: start, to }: Move) => quiet(from).find((move) => move.from === to && move.to === start)
  for (const first of quiet(game)) {
    const second = playMove(game, first)
    for (const reply of quiet(second)) {
      const third = playMove(second, reply)
      const firstBack = back(third, first)
      const replyBack = firstBack && back(playMove(third, firstBack), reply)
      if (replyBack) return [first, reply, firstBack, replyBack]
    }
  }
  return null
}

/** The moves of a game that went on after the rules had called it a draw. */
export function playedPastDraw(seed: number): string[] {
  const random = seededRandom(seed)
  for (;;) {
    const moves: Move[] = []
    for (let game = newGame(); !outcome(game); ) {
      const kings = circle(game)
      // Twice around makes a draw, so the third time is past it.
      if (kings) return [...moves, ...kings, ...kings, ...kings].map(moveText)
      const options = legalMoves(game.position)
      const move = options[Math.floor(random() * options.length)]!
      moves.push(move)
      game = playMove(game, move)
    }
  }
}

/** Share of points won, where a draw is half a point. */
export const points = ({ wins, draws, losses }: Score) => (wins + draws / 2) / (wins + draws + losses)

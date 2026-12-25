import { BLACK, WHITE } from '../rules/board.ts'
import type { Side } from '../rules/board.ts'
import type { Ending } from '../rules/game.ts'

/** What the player reads when a game is over. `loserHasPieces` tells the two ways to run out of moves apart. */
export function endingTexts(
  { winner, reason }: Ending,
  side: Side,
  loserHasPieces: boolean,
  opponent = 'The computer',
  quietMoves = 40,
) {
  const title = winner === null ? 'Draw' : winner === side ? 'You won' : 'You lost'
  const loser = winner === side ? `${opponent} has` : 'You have'
  const explanations = {
    'no-moves': `${loser} no ${loserHasPieces ? 'moves' : 'pieces'} left.`,
    repetition: 'The same position came up three times.',
    'forty-moves': `${quietMoves} moves each without progress.`,
    resigned: `${winner === side ? opponent : 'You'} resigned.`,
  }
  return { title, explanation: explanations[reason] }
}

/** Says for whom the computer made moves in an online game, or nothing. */
export function helpedText(helped: readonly Side[], side: Side): string {
  if (helped.length === 0) return ''
  const who = helped.length === 2 ? 'both of you' : helped[0] === side ? 'you' : 'your opponent'
  return `The computer played some moves for ${who}.`
}

/**
 * Explains a move that was played at random because time ran out. `late` is which move that was, of `count`
 * so far. The player reads about their own also after the reply, which may come at once.
 */
export function lateText(late: number | null, count: number, side: Side): string {
  if (late === null || late >= count) return ''
  const own = (late % 2 === 0 ? WHITE : BLACK) === side
  if (own && late >= count - 2) return 'Your time ran out, so your last move was random.'
  return !own && late === count - 1 ? 'Their time ran out, so that move was random.' : ''
}

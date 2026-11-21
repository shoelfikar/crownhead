import type { Side } from '../rules/board.ts'
import type { Outcome } from '../rules/game.ts'

export type Ending = Outcome | { readonly winner: Side; readonly reason: 'resigned' }

/** What the player reads when a game is over. `loserHasPieces` tells the two ways to run out of moves apart. */
export function endingTexts({ winner, reason }: Ending, side: Side, loserHasPieces: boolean) {
  const title = winner === null ? 'Draw' : winner === side ? 'You won' : 'You lost'
  const loser = winner === side ? 'The computer has' : 'You have'
  const explanations = {
    'no-moves': `${loser} no ${loserHasPieces ? 'moves' : 'pieces'} left.`,
    repetition: 'The same position came up three times.',
    'forty-moves': '40 moves each without progress.',
    resigned: 'You resigned.',
  }
  return { title, explanation: explanations[reason] }
}

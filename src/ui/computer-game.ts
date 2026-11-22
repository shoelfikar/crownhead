import type { Level } from '../ai/levels.ts'
import { createOpponent } from '../ai/opponent.ts'
import type { Side } from '../rules/board.ts'
import { newGame } from '../rules/game.ts'
import { forgetMatch, saveMatch } from './saved-match.ts'
import type { Match } from './saved-match.ts'
import type { Table } from './table.ts'

/** Even a quick computer waits this long, so its move is not lost behind the player's own. */
const SHORTEST_THINK_MS = 400
const LEVEL_NAMES: Record<Level, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Starts or continues a game against the computer. `leave` is called when the player wants other settings. */
export function playComputer(table: Table, match: Match, leave: () => void) {
  const { setup } = match
  const opponent = createOpponent(setup.level)

  async function think() {
    const { game } = table.current
    try {
      const [move] = await Promise.all([opponent.chooseMove(game), wait(SHORTEST_THINK_MS)])
      if (table.current.game === game && !table.current.ending) await table.play(move)
    } catch (error) {
      console.error(error)
      if (!table.current.ending) table.stop('The computer stopped', 'Reload the page to continue.')
    }
  }

  table.begin(
    {
      side: setup.side,
      name: 'Computer',
      subject: 'The computer',
      leaveText: 'Change level',
      detail: () => LEVEL_NAMES[setup.level],
      waiting: () => 'Thinking about its move.',
      paused: () => null,
      note: () => '',
      asked: () => false,
      changed() {
        const { game, moves, ending } = table.current
        if (ending) {
          opponent.close()
          return forgetMatch()
        }
        saveMatch({ setup, game, moves })
        if (game.position.turn !== setup.side) void think()
      },
      resign: () => table.end({ winner: -setup.side as Side, reason: 'resigned' }),
      again: () => playComputer(table, { setup, game: newGame(), moves: [] }, leave),
      leave,
    },
    match,
  )
}

import type { Level } from '../ai/levels.ts'
import { createOpponent } from '../ai/opponent.ts'
import type { Side } from '../rules/board.ts'
import { newGame } from '../rules/game.ts'
import { TURN_MS, forgetMatch, saveMatch } from './saved-match.ts'
import type { Match } from './saved-match.ts'
import type { Table } from './table.ts'
import { lateText } from './texts.ts'

/** Even a quick computer waits this long, so its move is not lost behind the player's own. */
const SHORTEST_THINK_MS = 400
const LEVEL_NAMES: Record<Level, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Starts or continues a game against the computer. `leave` is called when the player wants other settings. */
export function playComputer(table: Table, match: Match, leave: () => void) {
  const { setup } = match
  const opponent = createOpponent(setup.level)
  /** What was left of the player's turn when the clock last stood still. */
  let left = match.left ?? TURN_MS
  let runningSince: number | null = null
  let alarm: ReturnType<typeof setTimeout> | undefined
  /** Which move was the latest that was played at random because time ran out. */
  let late: number | null = null
  const events = new AbortController()

  const isPlayersTurn = () => !table.current.ending && table.current.game.position.turn === setup.side
  const timeLeft = () => Math.max(0, left - (runningSince === null ? 0 : performance.now() - runningSince))
  const save = () => saveMatch({ setup, ...table.current, ...(setup.timer && { left: timeLeft() }) })

  /** The clock runs only while the player can see the board and it is their turn. */
  function startClock() {
    if (!setup.timer || runningSince !== null || document.hidden || !isPlayersTurn()) return
    runningSince = performance.now()
    alarm = setTimeout(timeUp, left)
  }

  function stopClock() {
    left = timeLeft()
    runningSince = null
    clearTimeout(alarm)
  }

  function timeUp() {
    const turn = table.current.moves.length
    if (table.moveAtRandom()) late = turn
    // A piece is still moving. That may be the move that ends the turn just in time.
    else alarm = setTimeout(timeUp, 50)
  }

  function lookAway() {
    stopClock()
    save()
  }

  if (setup.timer) {
    const { signal } = events
    addEventListener('pagehide', lookAway, { signal })
    document.addEventListener('visibilitychange', () => (document.hidden ? lookAway() : startClock()), { signal })
  }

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
      clock: () => (setup.timer && isPlayersTurn() ? { side: setup.side, left: timeLeft() } : null),
      news: () => lateText(late, table.current.moves.length, setup.side),
      note: () => '',
      asked: () => false,
      changed() {
        const { game, ending } = table.current
        stopClock()
        if (ending) {
          opponent.close()
          events.abort()
          return forgetMatch()
        }
        if (game.position.turn !== setup.side) {
          left = TURN_MS
          void think()
        }
        save()
        startClock()
      },
      resign: () => table.end({ winner: -setup.side as Side, reason: 'resigned' }),
      again: () => playComputer(table, { setup, game: newGame(), moves: [] }, leave),
      leave,
    },
    match,
  )
}

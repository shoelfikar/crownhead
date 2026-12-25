import { connect } from '../online/connection.ts'
import type { Connection } from '../online/connection.ts'
import { CLOSED, isRoomId, isToken, randomHex } from '../online/protocol.ts'
import type { ClientMessage, RoomState } from '../online/protocol.ts'
import { BLACK, WHITE, startPosition } from '../rules/board.ts'
import { moveText, replay } from '../rules/record.ts'
import type { BoardView } from './board-view.ts'
import { show, showProblem } from './screens.ts'
import type { Table } from './table.ts'
import { helpedText, lateText } from './texts.ts'

/** How long to search before suggesting to invite a friend as well. */
const SUGGEST_AFTER_MS = 20_000
/** How long a found opponent may take to appear before the search starts again. */
const MISSING_AFTER_MS = 10_000
/** How long to keep trying before saying that online play does not work. */
const GIVE_UP_AFTER_MS = 10_000
const TOKEN_KEY = 'checkers-token'

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!

const REFUSALS: Record<number, [title: string, advice: string]> = {
  [CLOSED.full]: ['Room is full', 'Two people already play here. Start a game of your own instead.'],
  [CLOSED.missing]: ['This game is gone', 'A game is deleted one day after both players leave.'],
  [CLOSED.replaced]: ['You opened this game somewhere else', 'Go on there, or reload this page to play here.'],
}
const OUTDATED: [string, string] = ['This page is out of date', 'Reload the page to go on.']

export const roomInAddress = () => {
  const room = new URLSearchParams(location.search).get('room')
  return room !== null && isRoomId(room) ? room : null
}
const setAddress = (room: string | null) => history.replaceState(null, '', room ? `/?room=${room}` : '/')

/** Proves to the server that this browser owns its seat. */
const token = (() => {
  try {
    const stored = localStorage.getItem(TOKEN_KEY)
    if (isToken(stored)) return stored as string
    const created = randomHex(16)
    localStorage.setItem(TOKEN_KEY, created)
    return created
  } catch {
    return randomHex(16)
  }
})()

/** Games against people. `goHome` shows the first screen. */
export function createOnline(view: BoardView, table: Table, goHome: () => void) {
  let lobby: Connection | null = null
  let room: Connection | null = null
  let state: RoomState | null = null
  /** When `state` arrived, by the clock of this page. */
  let heardAt = 0
  /** Null while the line to the room is broken. */
  let send: ((message: ClientMessage) => void) | null = null
  let link: string | null = null
  let suggested = false
  /** Whether the opponent was found by searching. They do not need a link. */
  let matched = false
  let playing = false
  /** Changes when the player goes elsewhere, so that a late answer is ignored. */
  let visit = 0
  let round = 0
  let timers: ReturnType<typeof setTimeout>[] = []

  const later = (action: () => void, ms: number) => timers.push(setTimeout(action, ms))

  function reset() {
    visit++
    for (const timer of timers) clearTimeout(timer)
    timers = []
    lobby?.close()
    room?.close()
    lobby = room = state = send = link = null
    suggested = matched = playing = false
    table.clear()
  }

  function leave() {
    reset()
    setAddress(null)
    goHome()
  }

  function showStart() {
    view.mark({})
    view.show(startPosition(), WHITE)
  }

  function stop(title: string, advice: string) {
    reset()
    showStart()
    showProblem(title, advice, leave)
  }

  const unavailable = () =>
    stop('Online play is not available right now', 'You can still play the computer. Try again later to play a person.')

  function wait(title: string, text: string) {
    if ($('#waiting').hidden) showStart()
    $('#waiting h2').textContent = title
    $('#waiting p').textContent = text
    $('#invitation').hidden = !link
    $<HTMLInputElement>('#link').value = link ?? ''
    $('#share').hidden = !link || !navigator.share
    $('#also-invite').hidden = !!link || !suggested
    show('waiting')
  }

  function find() {
    reset()
    setAddress(null)
    wait('Looking for an opponent', 'The game starts as soon as someone else is looking too. A turn takes 30 seconds at most.')
    later(() => {
      suggested = true
      if (!link) wait('Looking for an opponent', 'Nobody yet. You can invite a friend while the search goes on.')
    }, SUGGEST_AFTER_MS)
    const failing = setTimeout(unavailable, GIVE_UP_AFTER_MS)
    timers.push(failing)
    lobby = connect('/api/lobby', {
      opened: () => clearTimeout(failing),
      message: (message) => meet((message as { room: string }).room),
      lost() {},
      refused: () => stop(...OUTDATED),
    })
  }

  function meet(found: string) {
    reset()
    matched = true
    enter(found)
    wait('Opponent found', 'Waiting for them to connect.')
    later(find, MISSING_AFTER_MS)
  }

  async function invite() {
    if (!lobby) {
      reset()
      wait('Making a link', 'This takes a moment.')
    }
    const current = visit
    $<HTMLButtonElement>('#also-invite').disabled = true
    try {
      const response = await fetch(`/api/rooms${$<HTMLInputElement>('#timer').checked ? '?timer=30' : ''}`, { method: 'POST' })
      if (!response.ok) throw new Error(`The server answered ${response.status}`)
      const { room: created } = (await response.json()) as { room: string }
      // The search may have found someone, or been cancelled, in the meantime.
      if (current === visit) enter(created)
    } catch (error) {
      console.error(error)
      if (current === visit) unavailable()
    } finally {
      $<HTMLButtonElement>('#also-invite').disabled = false
    }
  }

  function enter(id: string) {
    setAddress(id)
    const failing = setTimeout(unavailable, GIVE_UP_AFTER_MS)
    timers.push(failing)
    room = connect(`/api/rooms/${id}`, {
      opened(sendMessage) {
        sendMessage({ type: 'join', token } satisfies ClientMessage)
        send = sendMessage
      },
      message(message) {
        clearTimeout(failing)
        const connectedAgain = state === null
        state = message as RoomState
        heardAt = performance.now()
        receive(state, id, connectedAgain)
      },
      lost() {
        send = state = null
        if (playing) table.refresh()
      },
      refused: (code) => stop(...(REFUSALS[code] ?? OUTDATED)),
    })
  }

  function receive(now: RoomState, id: string, connectedAgain: boolean) {
    if (now.opponent === 'expected') {
      if (link || matched) return
      link = `${location.origin}/?room=${id}`
      const limit = now.timer ? ` A turn takes ${now.timer / 1000} seconds at most.` : ''
      const text = `The first person to open this link plays against you.${limit}`
      return wait('Invite a friend', lobby ? `${text} The search goes on too.` : text)
    }
    if (now.opponent === 'coming') {
      return wait('Your opponent is not here', 'The game starts as soon as they come back.')
    }
    if (!playing || round !== now.round) begin(now)
    else table.follow(now.moves, now.ending)
    if (connectedAgain) sendUnknownMove()
  }

  function begin(now: RoomState) {
    for (const timer of timers) clearTimeout(timer)
    lobby?.close()
    lobby = null
    playing = true
    round = now.round
    show('game')
    table.begin(
      {
        side: now.side,
        name: 'Opponent',
        subject: 'Your opponent',
        leaveText: 'Leave',
        detail: () => {
          if (state?.opponent === 'away') return 'Connection lost'
          if (state?.opponent === 'replaced') return 'Away, computer plays'
          return now.side === WHITE ? 'Black' : 'White'
        },
        waiting() {
          if (state?.opponent === 'away') return 'They lost the connection. The computer plays for them after 15 seconds.'
          if (state?.opponent === 'replaced') return 'The computer plays for them until they return.'
          return 'Waiting for their move.'
        },
        paused: () =>
          state ? null : { title: 'Connection lost', text: 'Trying again. After 15 seconds the computer plays for you.' },
        clock() {
          if (!state || state.left === null) return null
          const turn = state.moves.length % 2 === 0 ? WHITE : BLACK
          return { side: turn, left: Math.max(0, state.left - (performance.now() - heardAt)) }
        },
        news: () => lateText(state?.late ?? null, table.current.moves.length, now.side),
        note() {
          const agreed = state?.again ?? []
          const gone = state !== null && state.opponent !== 'here'
          const next = !state
            ? 'Connection lost. Trying again.'
            : agreed.includes(now.side)
              ? 'Waiting for your opponent to play again.'
              : agreed.length > 0
                ? 'Your opponent wants to play again.'
                : gone
                  ? 'Your opponent left.'
                  : ''
          return `${helpedText(state?.helped ?? [], now.side)} ${next}`.trim()
        },
        asked: () => !state || state.again.includes(now.side),
        changed: sendUnknownMove,
        resign: () => send?.({ type: 'resign', round }),
        again: () => send?.({ type: 'again', round }),
        leave,
      },
      { ...replay(now.moves)!, ending: now.ending },
    )
    table.follow(now.moves, now.ending)
  }

  /** Sends the player's own last move, unless the server has it. After a lost connection it may not. */
  function sendUnknownMove() {
    const { moves } = table.current
    const turn = state?.moves.length
    if (turn === undefined || moves.length !== turn + 1) return
    send?.({ type: 'move', round, turn, move: moveText(moves[turn]!) })
  }

  async function copy() {
    const input = $<HTMLInputElement>('#link')
    const button = $('#copy')
    // The modern way only exists on secure pages. The old one is the fallback for the others.
    const copied = await navigator.clipboard?.writeText(input.value).then(() => true, () => false)
    if (!copied) {
      input.select()
      if (!document.execCommand('copy')) return
    }
    button.textContent = 'Copied'
    setTimeout(() => (button.textContent = 'Copy'), 2000)
  }

  // Where the browser cannot share, copying is what a player will want to do.
  $('#copy').classList.toggle('primary', !navigator.share)
  $('#copy').addEventListener('click', copy)
  $('#share').addEventListener('click', () => {
    // Closing the menu without choosing anything counts as an error.
    navigator.share({ title: 'Crownhead: 3D checkers', url: link! }).catch(() => {})
  })
  $('#link').addEventListener('focus', () => $<HTMLInputElement>('#link').select())
  $('#also-invite').addEventListener('click', invite)
  $('#cancel').addEventListener('click', leave)

  return {
    find,
    invite,
    join(id: string) {
      reset()
      enter(id)
    },
  }
}

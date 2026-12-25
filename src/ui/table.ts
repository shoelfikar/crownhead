import { WHITE } from '../rules/board.ts'
import type { Side } from '../rules/board.ts'
import { newGame, outcome, playMove, quietLimit } from '../rules/game.ts'
import type { Ending, Game } from '../rules/game.ts'
import { isKing, legalPaths } from '../rules/moves.ts'
import type { Move } from '../rules/moves.ts'
import { squareName } from '../rules/notation.ts'
import { findMove, moveText, replay } from '../rules/record.ts'
import type { BoardView } from './board-view.ts'
import { createSquareButtons } from './square-buttons.ts'
import { matchingMoves, nextSquares } from './selection.ts'
import { endingTexts } from './texts.ts'

const PIECES = 12
/** From here on the clock stands out, and is read aloud once. */
const HURRY_SECONDS = 10

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!

/** What differs between a game against the computer and one against a person. Read again at every change. */
export type Mode = {
  readonly side: Side
  /** The heading for the opponent, and how a sentence about them begins. */
  readonly name: 'Computer' | 'Opponent'
  readonly subject: 'The computer' | 'Your opponent'
  /** The button that leaves a finished game. */
  readonly leaveText: string
  /** Shown under the opponent's name. */
  detail(): string
  /** Shown while the opponent is to move. */
  waiting(): string
  /** Why nobody can move right now, if so. */
  paused(): { title: string; text: string } | null
  /** What is left of the turn that is going on, in milliseconds, or null without a timer. */
  clock(): { readonly side: Side; readonly left: number } | null
  /** What there is to say about the latest moves. */
  news(): string
  /** Added to the result. */
  note(): string
  /** Whether the player has asked for another game and waits for an answer. */
  asked(): boolean
  /** Called when a game begins, after every move, and at the end. */
  changed(): void
  resign(): void
  again(): void
  leave(): void
}

/** The screen on which every game is played. A mode decides who the opponent is. */
export function createTable(view: BoardView) {
  let mode: Mode
  /** False while the board is only decoration, beside another screen. */
  let active = false
  let game: Game = newGame()
  let moves: readonly Move[] = []
  /** Where the chosen piece stood, then every landing square picked so far. */
  let chosen: number[] = []
  let paths: Move[] = []
  let ending: Ending | null = null
  let animating = false
  let focused: number | undefined
  /** What the server says about the game, until the board shows it. */
  let known: { readonly texts: readonly string[]; readonly result: Ending | null } | null = null
  /** Changes when a game starts or ends, so that whatever an earlier one still waits for is ignored. */
  let session = 0
  /** Whether the player saw the game going on. A game that was already over when it opened is not celebrated again. */
  let witnessed = false
  let ticking: ReturnType<typeof setTimeout> | undefined

  const isPlayersTurn = () => active && ending === null && !animating && !mode.paused() && game.position.turn === mode.side
  const mustCapture = () => paths.some(({ captured }) => captured.length > 0)

  function instruction(): string {
    if (chosen.length > 1) return 'Keep capturing. Choose where to land.'
    if (mustCapture()) return `You must capture. Choose ${chosen.length > 0 ? 'where to land' : 'a ringed piece'}.`
    return chosen.length > 0 ? 'Choose where to move.' : 'Choose a piece to move.'
  }

  function render(message?: string) {
    const { board, turn } = game.position
    const paused = mode.paused()
    if (ending) {
      const loserHasPieces = board.some((piece) => piece * ending!.winner! < 0)
      const { title, explanation } = endingTexts(ending, mode.side, loserHasPieces, mode.subject, quietLimit(game.position))
      say(title, [explanation, mode.news(), mode.note()].filter(Boolean).join(' '))
    } else if (paused) {
      say(paused.title, paused.text)
    } else if (turn === mode.side) {
      say('Your turn', message ?? (chosen.length > 0 ? instruction() : `${mode.news()} ${instruction()}`.trim()))
    } else {
      // Short enough to leave room for the clock.
      say(mode.name === 'Computer' ? 'Computer’s turn' : 'Their turn', `${mode.news()} ${mode.waiting()}`.trim())
    }
    for (const [selector, side] of [['.you', mode.side], ['.opponent', -mode.side]] as const) {
      const left = board.filter((piece) => piece * side > 0).length
      const color = side === WHITE ? 'light' : 'dark'
      $(`${selector} .count`).textContent = String(left)
      $(`${selector} .pieces`).replaceChildren(
        ...Array.from({ length: PIECES }, (_, i) =>
          Object.assign(document.createElement('i'), { className: i < left ? color : 'gone' }),
        ),
      )
    }
    $('.opponent .detail').textContent = mode.detail()
    $<HTMLButtonElement>('#resign').disabled = paused !== null
    $<HTMLButtonElement>('#again').disabled = mode.asked()
    $('#playing').hidden = ending !== null
    $('#finished').hidden = ending === null
    $('.turn .unseen').textContent = opponentsLastMove()
    buttons.describe(describe)
    mark()
    tick()
  }

  /** Shows the time that is left, and comes back when the number changes. */
  function tick() {
    clearTimeout(ticking)
    const running = active && !ending ? mode.clock() : null
    const seconds = Math.ceil((running?.left ?? Infinity) / 1000)
    const clock = $('#clock')
    clock.hidden = running === null
    clock.textContent = running && `0:${String(seconds).padStart(2, '0')}`
    clock.classList.toggle('low', seconds <= HURRY_SECONDS)
    const hurry = running?.side === mode.side && seconds <= HURRY_SECONDS ? `${HURRY_SECONDS} seconds left.` : ''
    // Set only when it changes, or it would be read aloud every second.
    if ($('#hurry').textContent !== hurry) $('#hurry').textContent = hurry
    if (running && running.left > 0) ticking = setTimeout(tick, running.left % 1000 || 1000)
  }

  function mark() {
    const playing = isPlayersTurn()
    const lastMove = moves.at(-1)
    view.mark({
      last: lastMove ? [lastMove.from, lastMove.to] : [],
      selected: playing ? chosen.at(-1) : undefined,
      choices: playing && chosen.length <= 1 && mustCapture() ? movable() : [],
      targets: playing && chosen.length > 0 ? nextSquares(paths, chosen) : [],
      focused,
    })
  }

  const movable = () => [...new Set(paths.map(({ from }) => from))]

  /** What a square button says. During a capture the piece is already on its latest landing square. */
  function describe(square: number): string {
    const at = chosen.at(-1)
    const piece = square === at ? game.position.board[chosen[0]!]! : square === chosen[0] ? 0 : game.position.board[square]!
    const name = piece === 0 ? 'empty' : `${piece * mode.side > 0 ? 'your' : `${mode.name.toLowerCase()}’s`} ${isKing(piece) ? 'king' : 'man'}`
    if (!isPlayersTurn()) return name
    if (square === at) return `${name}, chosen`
    if (at !== undefined && nextSquares(paths, chosen).includes(square)) return `${name}, can land here`
    return chosen.length <= 1 && movable().includes(square) ? `${name}, can move` : name
  }

  function opponentsLastMove(): string {
    const last = moves.at(-1)
    if (!last || (moves.length % 2 === 1) !== (mode.side !== WHITE)) return ''
    const captures = last.captured.length > 0 ? `, capturing ${last.captured.length}` : ''
    return `${mode.subject} moved from ${squareName(last.from)} to ${squareName(last.to)}${captures}.`
  }

  function say(title: string, text: string) {
    $('.turn h1').textContent = title
    $('.turn p').textContent = text
  }

  function choose(square: number) {
    if (!isPlayersTurn()) return
    if (chosen.length > 0 && nextSquares(paths, chosen).includes(square)) return void step(square)
    // A capture that has begun has to be finished with the same piece.
    if (chosen.length > 1) return
    const own = game.position.board[square]! * mode.side > 0
    const canMove = paths.some(({ from }) => from === square)
    chosen = canMove ? [square] : []
    render(own && !canMove ? (mustCapture() ? 'You must capture with a ringed piece.' : 'That piece has no move.') : undefined)
  }

  async function step(square: number) {
    const current = session
    chosen.push(square)
    const move = matchingMoves(paths, chosen)[0]!
    const leg = chosen.length - 2
    animating = true
    render()
    await view.play(game.position, move, leg)
    if (current !== session) return
    animating = false
    if (leg === move.path.length - 1) finishMove(move)
    else render()
    void catchUp()
  }

  /**
   * Moves for a player whose time is up: any legal move, or any way to finish the capture they began.
   * Returns false while a piece is still moving.
   */
  function moveAtRandom(): boolean {
    if (!isPlayersTurn()) return false
    const options = chosen.length > 1 ? matchingMoves(paths, chosen) : paths
    const { from, path } = options[Math.floor(Math.random() * options.length)]!
    if (chosen.length <= 1) chosen = [from]
    void walk(path.slice(chosen.length - 1))
    return true
  }

  async function walk(squares: readonly number[]) {
    const current = session
    for (const square of squares) if (current === session) await step(square)
  }

  function finishMove(move: Move) {
    game = playMove(game, move)
    moves = [...moves, move]
    nextTurn()
  }

  function nextTurn() {
    chosen = []
    paths = legalPaths(game.position)
    const result = outcome(game)
    if (result) return end(result)
    render()
    mode.changed()
  }

  /** Shows a move that the player did not make on this board. */
  async function play(move: Move) {
    const current = session
    animating = true
    await view.play(game.position, move)
    if (current !== session) return
    animating = false
    finishMove(move)
  }

  /** Brings the board to where the server says it is. A move of the player's own may still be on its way there. */
  function follow(texts: readonly string[], result: Ending | null) {
    if (ending) return render()
    known = { texts, result }
    void catchUp()
  }

  async function catchUp() {
    while (known && !animating && !ending) {
      const { texts, result } = known
      const agrees = moves.every((move, i) => i >= texts.length || moveText(move) === texts[i])
      const missing = texts.length - moves.length
      if (!agrees || missing > 2 || (missing > 0 && chosen.length > 1)) {
        ;({ game, moves } = replay(texts)!)
        view.show(game.position, mode.side)
        nextTurn()
      } else if (missing > 0) {
        await play(findMove(game, texts[moves.length]!)!)
      } else {
        known = null
        if (result) end(result)
        else render()
      }
    }
  }

  function end(result: Ending) {
    session++
    known = null
    ending = result
    animating = false
    render()
    if (witnessed && result.winner) view.finish(result.winner === mode.side)
    mode.changed()
    if (dialog.returnValue === 'resign') $('#again').focus()
  }

  function begin(newMode: Mode, start: { readonly game: Game; readonly moves: readonly Move[]; readonly ending?: Ending | null }) {
    session++
    witnessed = !(start.ending ?? outcome(start.game))
    mode = newMode
    active = true
    ;({ game, moves } = start)
    known = null
    ending = null
    animating = false
    dialog.returnValue = ''
    $('.opponent h2').textContent = mode.name
    $('.you .detail').textContent = mode.side === WHITE ? 'White' : 'Black'
    $('#change').textContent = mode.leaveText
    $('#confirm-resign p').textContent = `${mode.subject} wins, and the game ends.`
    buttons.turnTo(mode.side)
    view.show(game.position, mode.side)
    nextTurn()
  }

  /** Stops whatever is still moving, before another screen is shown. */
  function clear() {
    session++
    active = false
    known = null
    clearTimeout(ticking)
  }

  const buttons = createSquareButtons($('#squares'), {
    choose,
    focus(square) {
      focused = square
      mark()
    },
  })
  view.onTap(choose)
  $('#reset-view').addEventListener('click', view.resetCamera)
  $('#again').addEventListener('click', () => mode.again())
  $('#change').addEventListener('click', () => mode.leave())
  const dialog = $<HTMLDialogElement>('#confirm-resign')
  $('#resign').addEventListener('click', () => {
    dialog.returnValue = ''
    dialog.showModal()
  })
  dialog.addEventListener('close', () => {
    // The opponent may have ended the game while the question was open.
    if (dialog.returnValue === 'resign' && !ending) mode.resign()
  })

  return {
    begin,
    play,
    moveAtRandom,
    follow,
    end,
    clear,
    refresh: () => render(),
    stop: say,
    get current() {
      return { game, moves, ending }
    },
  }
}

export type Table = ReturnType<typeof createTable>

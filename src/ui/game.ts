import { createOpponent } from '../ai/opponent.ts'
import type { Level } from '../ai/levels.ts'
import { WHITE } from '../rules/board.ts'
import type { Side } from '../rules/board.ts'
import { newGame, outcome, playMove } from '../rules/game.ts'
import type { Game } from '../rules/game.ts'
import { isKing, legalPaths } from '../rules/moves.ts'
import type { Move } from '../rules/moves.ts'
import { squareName } from '../rules/notation.ts'
import type { BoardView } from './board-view.ts'
import { forgetMatch, saveMatch } from './saved-match.ts'
import type { Match, Setup } from './saved-match.ts'
import { createSquareButtons } from './square-buttons.ts'
import { matchingMoves, nextSquares } from './selection.ts'
import { endingTexts } from './texts.ts'
import type { Ending } from './texts.ts'

const PIECES = 12
/** Even a quick computer waits this long, so its move is not lost behind the player's own. */
const SHORTEST_THINK_MS = 400
const LEVEL_NAMES: Record<Level, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** The screen for a game against the computer. `leave` is called when the player wants other settings. */
export function createGameScreen(view: BoardView, leave: () => void) {
  let setup: Setup = { level: 'medium', side: WHITE }
  let game: Game = newGame()
  let moves: readonly Move[] = []
  /** Where the chosen piece stood, then every landing square picked so far. */
  let chosen: number[] = []
  let paths: Move[] = []
  let ending: Ending | null = null
  let animating = false
  let focused: number | undefined
  let opponent: ReturnType<typeof createOpponent> | null = null
  /** Changes when a game starts or ends, so that whatever an earlier one still waits for is ignored. */
  let session = 0

  const isPlayersTurn = () => ending === null && !animating && game.position.turn === setup.side
  const mustCapture = () => paths.some(({ captured }) => captured.length > 0)

  function instruction(): string {
    if (chosen.length > 1) return 'Keep capturing. Choose where to land.'
    if (mustCapture()) return `You must capture. Choose ${chosen.length > 0 ? 'where to land' : 'a ringed piece'}.`
    return chosen.length > 0 ? 'Choose where to move.' : 'Choose a piece to move.'
  }

  function render(message?: string) {
    const { board, turn } = game.position
    if (ending) {
      const loserHasPieces = board.some((piece) => piece * ending!.winner! < 0)
      const { title, explanation } = endingTexts(ending, setup.side, loserHasPieces)
      say(title, explanation)
    } else if (turn === setup.side) {
      say('Your turn', message ?? instruction())
    } else {
      say('Computer’s turn', 'Thinking about its move.')
    }
    for (const [selector, side] of [['.you', setup.side], ['.opponent', -setup.side]] as const) {
      const left = board.filter((piece) => piece * side > 0).length
      const color = side === WHITE ? 'light' : 'dark'
      $(`${selector} .count`).textContent = String(left)
      $(`${selector} .pieces`).replaceChildren(
        ...Array.from({ length: PIECES }, (_, i) =>
          Object.assign(document.createElement('i'), { className: i < left ? color : 'gone' }),
        ),
      )
    }
    $('#playing').hidden = ending !== null
    $('#finished').hidden = ending === null
    $('.turn .unseen').textContent = computersLastMove()
    buttons.describe(describe)
    mark()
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
    const name = piece === 0 ? 'empty' : `${piece * setup.side > 0 ? 'your' : 'computer’s'} ${isKing(piece) ? 'king' : 'man'}`
    if (!isPlayersTurn()) return name
    if (square === at) return `${name}, chosen`
    if (at !== undefined && nextSquares(paths, chosen).includes(square)) return `${name}, can land here`
    return chosen.length <= 1 && movable().includes(square) ? `${name}, can move` : name
  }

  function computersLastMove(): string {
    const last = moves.at(-1)
    if (!last || (moves.length % 2 === 1) !== (setup.side !== WHITE)) return ''
    const captures = last.captured.length > 0 ? `, capturing ${last.captured.length}` : ''
    return `The computer moved from ${squareName(last.from)} to ${squareName(last.to)}${captures}.`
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
    const own = game.position.board[square]! * setup.side > 0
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
    saveMatch({ setup, game, moves })
    render()
    if (game.position.turn !== setup.side) void computerMoves()
  }

  async function computerMoves() {
    const current = session
    try {
      const [move] = await Promise.all([opponent!.chooseMove(game), wait(SHORTEST_THINK_MS)])
      if (current !== session) return
      await view.play(game.position, move)
      if (current === session) finishMove(move)
    } catch (error) {
      console.error(error)
      if (current === session) say('The computer stopped', 'Reload the page to continue.')
    }
  }

  function end(result: Ending) {
    session++
    opponent?.close()
    forgetMatch()
    ending = result
    animating = false
    render()
  }

  function start(match: Match) {
    session++
    opponent?.close()
    ;({ setup, game, moves } = match)
    opponent = createOpponent(setup.level)
    ending = null
    animating = false
    $('.opponent .detail').textContent = LEVEL_NAMES[setup.level]
    $('.you .detail').textContent = setup.side === WHITE ? 'White' : 'Black'
    buttons.turnTo(setup.side)
    view.show(game.position, setup.side)
    nextTurn()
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
  $('#again').addEventListener('click', () => start({ setup, game: newGame(), moves: [] }))
  $('#change').addEventListener('click', leave)
  const dialog = $<HTMLDialogElement>('#confirm-resign')
  $('#resign').addEventListener('click', () => {
    dialog.returnValue = ''
    dialog.showModal()
  })
  dialog.addEventListener('close', () => {
    // The computer may have ended the game while the question was open.
    if (dialog.returnValue !== 'resign' || ending) return
    end({ winner: -setup.side as Side, reason: 'resigned' })
    $('#again').focus()
  })

  return { start }
}

import './ui/style.css'
import type { Level } from './ai/levels.ts'
import { BLACK, WHITE, startPosition } from './rules/board.ts'
import { newGame } from './rules/game.ts'
import { createBoardView } from './ui/board-view.ts'
import { playComputer } from './ui/computer-game.ts'
import { createOnline, roomInAddress } from './ui/online-game.ts'
import { setUpRules } from './ui/rules-page.ts'
import { createSound } from './ui/sound.ts'
import { loadMatch } from './ui/saved-match.ts'
import type { Match } from './ui/saved-match.ts'
import { show, showProblem } from './ui/screens.ts'
import { createTable } from './ui/table.ts'

const setup = document.querySelector<HTMLFormElement>('#setup')!

setUpRules()
const sound = createSound(document.querySelector('#sound')!)

const chosenSide = () => (new FormData(setup).get('side') === 'black' ? BLACK : WHITE)

const room = roomInAddress()
const unfinished = room ? null : loadMatch()
if (room || unfinished) show()

const view = await createBoardView(document.querySelector('#board')!, sound).catch((error: unknown) => {
  const supported = document.createElement('canvas').getContext('webgl2') !== null
  if (supported) showProblem('The board did not load', 'Check your connection, then reload the page.')
  else {
    showProblem(
      'This browser can’t draw the board',
      'The game needs WebGL. Turn on hardware acceleration in the browser’s settings, or try another browser.',
    )
  }
  throw error
})

function showHome() {
  show('home')
  view.mark({})
  view.show(startPosition(), chosenSide())
}

const table = createTable(view)
const online = createOnline(view, table, showHome)

function play(match: Match) {
  show('game')
  playComputer(table, match, showHome)
}

setup.addEventListener('change', () => view.turnTo(chosenSide()))
setup.addEventListener('submit', (event) => {
  event.preventDefault()
  const level = new FormData(setup).get('level') as Level
  const timer = document.querySelector<HTMLInputElement>('#timer')!.checked
  play({ setup: { level, side: chosenSide(), ...(timer && { timer }) }, game: newGame(), moves: [] })
})

document.querySelector('#find')!.addEventListener('click', online.find)
document.querySelector('#invite')!.addEventListener('click', online.invite)

for (const button of setup.querySelectorAll('button')) button.disabled = false
document.querySelector('#play')!.textContent = 'Play the computer'
if (room) online.join(room)
else if (unfinished) play(unfinished)
else showHome()

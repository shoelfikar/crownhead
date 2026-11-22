import './ui/style.css'
import type { Level } from './ai/levels.ts'
import { BLACK, WHITE, startPosition } from './rules/board.ts'
import { newGame } from './rules/game.ts'
import { createBoardView } from './ui/board-view.ts'
import { createGameScreen } from './ui/game.ts'
import { setUpRules } from './ui/rules-page.ts'
import { loadMatch } from './ui/saved-match.ts'
import type { Match } from './ui/saved-match.ts'

const setup = document.querySelector<HTMLFormElement>('#setup')!
const home = [document.querySelector<HTMLElement>('#title')!, setup]
const gameArea = document.querySelector<HTMLElement>('#game')!

function show(screen: 'home' | 'game') {
  for (const element of home) element.hidden = screen !== 'home'
  gameArea.hidden = screen !== 'game'
}

setUpRules()

const chosenSide = () => (new FormData(setup).get('side') === 'black' ? BLACK : WHITE)

const unfinished = loadMatch()
if (unfinished) for (const element of home) element.hidden = true

const view = await createBoardView(document.querySelector('#board')!).catch((error: unknown) => {
  const supported = document.createElement('canvas').getContext('webgl2') !== null
  const [title, advice] = supported
    ? ['The board did not load', 'Check your connection, then reload the page.']
    : [
        'This browser can’t draw the board',
        'The game needs WebGL. Turn on hardware acceleration in the browser’s settings, or try another browser.',
      ]
  const problem = document.querySelector<HTMLElement>('#problem')!
  problem.querySelector('h1')!.textContent = title!
  problem.querySelector('p')!.textContent = advice!
  problem.hidden = false
  for (const element of home) element.hidden = true
  throw error
})

function showHome() {
  show('home')
  view.mark({})
  view.show(startPosition(), chosenSide())
}

const game = createGameScreen(view, showHome)

function play(match: Match) {
  show('game')
  game.start(match)
}

setup.addEventListener('change', () => view.show(startPosition(), chosenSide()))
setup.addEventListener('submit', (event) => {
  event.preventDefault()
  const level = new FormData(setup).get('level') as Level
  play({ setup: { level, side: chosenSide() }, game: newGame(), moves: [] })
})

const playButton = document.querySelector<HTMLButtonElement>('#play')!
playButton.disabled = false
playButton.textContent = 'Play the computer'
if (unfinished) play(unfinished)
else showHome()

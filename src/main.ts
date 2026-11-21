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

const view = await createBoardView(document.querySelector('#board')!)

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

const unfinished = loadMatch()
if (unfinished) play(unfinished)
else showHome()

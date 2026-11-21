import './ui/style.css'
import type { Level } from './ai/levels.ts'
import { BLACK, WHITE, startPosition } from './rules/board.ts'
import { createBoardView } from './ui/board-view.ts'
import { createGameScreen } from './ui/game.ts'

const setup = document.querySelector<HTMLFormElement>('#setup')!
const home = [document.querySelector<HTMLElement>('#title')!, setup]
const gameArea = document.querySelector<HTMLElement>('#game')!

function show(screen: 'home' | 'game') {
  for (const element of home) element.hidden = screen !== 'home'
  gameArea.hidden = screen !== 'game'
}

const chosenSide = () => (new FormData(setup).get('side') === 'black' ? BLACK : WHITE)

const view = await createBoardView(document.querySelector('#board')!)

function showHome() {
  show('home')
  view.mark({})
  view.show(startPosition(), chosenSide())
}

const game = createGameScreen(view, showHome)
setup.addEventListener('change', () => view.show(startPosition(), chosenSide()))
setup.addEventListener('submit', (event) => {
  event.preventDefault()
  show('game')
  game.start({ level: new FormData(setup).get('level') as Level, side: chosenSide() })
})
showHome()

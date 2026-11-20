import './style.css'
import { WHITE, startPosition } from './rules/board.ts'
import { createBoardView } from './ui/board-view.ts'

const view = await createBoardView(document.querySelector('#board')!)
view.show(startPosition(), WHITE)
document.querySelector('#reset-view')!.addEventListener('click', view.resetCamera)

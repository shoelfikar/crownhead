import { createComputer } from './levels.ts'
import type { Level } from './levels.ts'
import type { Game } from '../rules/game.ts'
import type { Move } from '../rules/moves.ts'

export type Request = { readonly level: Level } | { readonly game: Game }

// The page's own global type hides the worker version of these two members.
const scope = self as unknown as {
  onmessage: (event: MessageEvent<Request>) => void
  postMessage: (move: Move) => void
}

let computer = createComputer('easy')
scope.onmessage = ({ data }) => {
  if ('level' in data) computer = createComputer(data.level)
  else scope.postMessage(computer(data.game))
}

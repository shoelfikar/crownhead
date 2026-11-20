import type { Game } from '../rules/game.ts'
import type { Move } from '../rules/moves.ts'
import type { Level } from './levels.ts'
import type { Request } from './worker.ts'

/**
 * A computer player that thinks in the background, so the page never freezes. Ask for one move at
 * a time, and close it when the game ends or is left.
 */
export function createOpponent(level: Level) {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const send = (request: Request) => worker.postMessage(request)
  send({ level })
  return {
    chooseMove: (game: Game) =>
      new Promise<Move>((resolve, reject) => {
        worker.onmessage = ({ data }: MessageEvent<Move>) => resolve(data)
        worker.onerror = (event) => reject(new Error(event.message || 'The computer player failed to load'))
        send({ game })
      }),
    close: () => worker.terminate(),
  }
}

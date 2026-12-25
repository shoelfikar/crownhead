import { WHITE } from '../src/rules/board.ts'
import { newGame, outcome, playMove } from '../src/rules/game.ts'
import type { Game } from '../src/rules/game.ts'
import { legalPaths } from '../src/rules/moves.ts'
import type { Move } from '../src/rules/moves.ts'
import { seededRandom } from '../tools/arena.ts'

const branchOf = (paths: Move[]) =>
  paths.flatMap((a) => paths.filter((b) => a.from === b.from && a.path[0] === b.path[0] && a.path[1]! < b.path[1]!).map((b) => [a, b] as const))[0]

/** A real game in which White may choose between two ways to go on after the first jump. */
export function findBranch(): { game: Game; moves: Move[]; branch: readonly [Move, Move]; idle: number } {
  const random = seededRandom(1)
  for (;;) {
    let game = newGame()
    const moves: Move[] = []
    while (!outcome(game)) {
      const paths = legalPaths(game.position)
      const branch = game.position.turn === WHITE ? branchOf(paths) : undefined
      const idle = game.position.board.findIndex((piece, square) => piece > 0 && !paths.some(({ from }) => from === square))
      if (branch && idle >= 0) return { game, moves, branch, idle }
      const move = paths[Math.floor(random() * paths.length)]!
      moves.push(move)
      game = playMove(game, move)
    }
  }
}

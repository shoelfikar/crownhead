import { expect, test } from '@playwright/test'
import { WHITE } from '../src/rules/board.ts'
import { newGame, outcome, playMove } from '../src/rules/game.ts'
import type { Game } from '../src/rules/game.ts'
import { legalPaths } from '../src/rules/moves.ts'
import type { Move } from '../src/rules/moves.ts'
import { squareName } from '../src/rules/notation.ts'
import { formatMatch } from '../src/ui/saved-match.ts'
import { seededRandom } from '../tools/arena.ts'
import { tap } from './board.ts'

const branchOf = (paths: Move[]) =>
  paths.flatMap((a) => paths.filter((b) => a.from === b.from && a.path[0] === b.path[0] && a.path[1]! < b.path[1]!).map((b) => [a, b] as const))[0]

/** A real game in which White may choose between two ways to go on after the first jump. */
function findBranch(): { game: Game; moves: Move[]; branch: readonly [Move, Move]; idle: number } {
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

const { game, moves, branch, idle } = findBranch()
const saved = formatMatch({ setup: { level: 'easy', side: WHITE }, game, moves })

for (const move of branch) {
  test(`captures by way of ${move.path.map(squareName).join(', ')}`, async ({ page }) => {
    await page.addInitScript((text) => localStorage.setItem('checkers-match', text), saved)
    await page.goto('/')
    const status = page.getByRole('status')
    await expect(status).toContainText('You must capture. Choose a ringed piece')
    await tap(page, squareName(idle))
    await expect(status).toContainText('You must capture with a ringed piece')
    await tap(page, squareName(move.from))
    await expect(status).toContainText('You must capture. Choose where to land')
    await tap(page, squareName(move.path[0]!))
    await expect(status).toContainText('Keep capturing')
    await page.screenshot({ path: `test-results/chain-${squareName(move.path[1]!)}.png` })
    // The piece must go on: choosing another one changes nothing.
    await tap(page, squareName(idle))
    await expect(status).toContainText('Keep capturing')
    for (const square of move.path.slice(1)) await tap(page, squareName(square))
    await expect(status).not.toContainText('Keep capturing')
    await expect
      .poll(async () => JSON.parse((await page.evaluate(() => localStorage.getItem('checkers-match'))) ?? '{"moves":[]}').moves[moves.length])
      .toBe([move.from, ...move.path].map(squareName).join('-'))
  })
}

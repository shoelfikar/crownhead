import { expect, test } from '@playwright/test'
import { WHITE } from '../src/rules/board.ts'
import { squareName } from '../src/rules/notation.ts'
import { formatMatch } from '../src/ui/saved-match.ts'
import { tap } from './board.ts'
import { findBranch } from './branch.ts'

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

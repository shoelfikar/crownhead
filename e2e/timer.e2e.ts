import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { WHITE } from '../src/rules/board.ts'
import { moveText, replay } from '../src/rules/record.ts'
import { formatMatch } from '../src/ui/saved-match.ts'
import { startGame } from './board.ts'
import { findBranch } from './branch.ts'
import { startServer } from './local-server.ts'
import { button, compareBoards, heading, heard, linkOf, person, playToTheEnd, takeTurn, whoseTurn } from './people.ts'

const clock = (page: Page) => page.getByRole('timer')
const seconds = async (page: Page) => Number((await clock(page).textContent())!.slice(2))
const savedMatch = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('checkers-match') ?? '{"moves":[]}'))

/** Opens a game against the computer that was saved with this much of the player's turn left. */
async function open(page: Page, left: number, moves: readonly string[] = []) {
  const match = JSON.stringify({ level: 'easy', side: WHITE, timer: true, left, moves })
  await page.addInitScript((text) => {
    if (!sessionStorage.getItem('placed')) localStorage.setItem('checkers-match', text)
    sessionStorage.setItem('placed', 'yes')
  }, match)
  await page.goto('/')
  await expect(heading(page)).toHaveText('Your turn')
}

test('has no clock unless the player asks for one', async ({ page }) => {
  await startGame(page, 'Easy', 'White')
  await expect(heading(page)).toHaveText('Your turn')
  await expect(clock(page)).toBeHidden()
})

test('moves for a player whose time is up, says so, and starts the next turn afresh', async ({ page }) => {
  await open(page, 1500)
  await expect(clock(page)).toHaveText('0:01')
  await expect(heading(page)).toHaveText('Computer’s turn')
  await expect(clock(page)).toBeHidden()
  await expect(page.locator('.turn p')).toContainText('Your time ran out, so your last move was random.')
  await expect(heading(page)).toHaveText('Your turn')
  await expect(page.locator('.turn p')).toContainText('Your time ran out, so your last move was random. ')
  expect(await seconds(page)).toBeGreaterThan(27)
  const { moves } = await savedMatch(page)
  expect(moves).toHaveLength(2)
  expect(replay(moves)).not.toBeNull()
  await page.screenshot({ path: 'test-results/late.png' })
})

test('gives no time back after a reload', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Timer').check()
  await button(page, 'Play the computer').click()
  await expect(clock(page)).toHaveText('0:27', { timeout: 6000 })
  await page.reload()
  await expect(heading(page)).toHaveText('Your turn')
  const after = await seconds(page)
  expect(after).toBeLessThanOrEqual(27)
  expect(after).toBeGreaterThan(22)
})

test('stands still while the page is out of sight', async ({ page }) => {
  await open(page, 20_000)
  const look = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { configurable: true, value })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  await look(true)
  const { left } = await savedMatch(page)
  expect(left).toBeLessThan(20_000)
  const before = await seconds(page)
  await page.waitForTimeout(2200)
  expect(await seconds(page)).toBe(before)
  await look(false)
  await expect.poll(() => seconds(page)).toBeLessThan(before)
})

test('finishes a capture that had begun', async ({ page }) => {
  const { game, moves, branch } = findBranch()
  await open(page, 3500, JSON.parse(formatMatch({ setup: { level: 'easy', side: WHITE }, game, moves })).moves)
  const [from, first] = moveText(branch[0]).split('-')
  for (const square of [from!, first!]) await page.getByRole('button', { name: new RegExp(`^${square},`) }).dispatchEvent('click')
  await expect(page.locator('.turn p')).toContainText('Keep capturing')
  await expect.poll(async () => (await savedMatch(page)).moves.length, { timeout: 6000 }).toBeGreaterThan(moves.length)
  const played: string[] = (await savedMatch(page)).moves
  expect(played[moves.length]).toMatch(new RegExp(`^${from}-${first}-`))
  expect(replay(played)).not.toBeNull()
})

test('warns once when ten seconds are left, and never draws the board for the clock', async ({ page }) => {
  await page.addInitScript(() => {
    const counts = Object.assign(window, { draws: 0, warnings: 0 })
    const { drawElements } = WebGL2RenderingContext.prototype
    WebGL2RenderingContext.prototype.drawElements = function (...args) {
      counts.draws++
      drawElements.apply(this, args)
    }
    addEventListener('DOMContentLoaded', () =>
      new MutationObserver(() => counts.warnings++).observe(document.querySelector('#hurry')!, { childList: true, characterData: true, subtree: true }),
    )
  })
  const counts = () => page.evaluate(() => { const { draws, warnings } = window as unknown as { draws: number; warnings: number }; return { draws, warnings } })
  await open(page, 12_500)
  await expect(clock(page)).toHaveText('0:11')
  const before = await counts()
  expect(before.warnings).toBe(0)
  await expect(page.locator('#hurry')).toHaveText('10 seconds left.')
  await expect(clock(page)).toHaveClass('low')
  await expect(clock(page)).toHaveText('0:08')
  expect(await counts()).toEqual({ draws: before.draws, warnings: 1 })
})

for (const way of ['a link', 'the search'] as const) {
  test(`keeps both boards the same when turns run out, in a game through ${way}`, async ({ browser }) => {
    test.setTimeout(120_000)
    const port = 4275 + test.info().parallelIndex
    const origin = `http://127.0.0.1:${port}`
    const folder = mkdtempSync(join(tmpdir(), 'checkers-'))
    const stop = await startServer(port, folder, 'TURN_MS:4000')
    try {
      const host = await person(browser, origin)
      let guest: Page
      if (way === 'a link') {
        await host.getByLabel('Timer').check()
        await button(host, 'Invite a friend').click()
        guest = await person(browser, await linkOf(host))
      } else {
        guest = await person(browser, origin)
        for (const page of [host, guest]) await button(page, 'Find opponent').click()
      }
      const pages = [host, guest]
      for (const page of pages) await expect(clock(page)).toHaveText(/^0:0[1-4]$/)

      await playToTheEnd(pages, async (turn) => {
        const late = whoseTurn(pages)
        const other = pages.find((page) => page !== late)!
        const { length } = heard.get(late)!.moves
        if (turn === 1 || turn === 4) {
          await expect.poll(() => heard.get(other)!.moves.length, { timeout: 7000 }).toBe(length + 1)
          expect(heard.get(other)!.late).toBe(length)
          await expect(late.locator('.turn p')).toContainText('Your time ran out, so your last move was random.')
          await expect(other.locator('.turn p')).toContainText('Their time ran out, so that move was random.')
          await compareBoards(...pages)
        }
        if (turn === 6) {
          // Someone who is gone runs out of time like everybody else, until the computer steps in.
          await late.context().setOffline(true)
          await expect(clock(late)).toBeHidden()
          while (heard.get(other)!.opponent !== 'replaced') {
            if (whoseTurn([other]) === other) await takeTurn(other, turn)
            else await other.waitForTimeout(100)
          }
          await expect.poll(() => heard.get(other)!.helped).toEqual([-heard.get(other)!.side])
          await late.context().setOffline(false)
          await expect.poll(() => heard.get(other)!.opponent).toBe('here')
          await expect(heading(late)).toHaveText(/turn/)
          await compareBoards(...pages)
        }
      })
      for (const page of pages) await expect(clock(page)).toBeHidden()
    } finally {
      await stop()
      rmSync(folder, { recursive: true, force: true })
    }
  })
}

import { expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'
import { BLACK, WHITE } from '../src/rules/board.ts'
import type { Side } from '../src/rules/board.ts'
import { newGame, outcome, playMove } from '../src/rules/game.ts'
import type { Move } from '../src/rules/moves.ts'
import { legalPaths } from '../src/rules/moves.ts'
import { moveText } from '../src/rules/record.ts'
import { seededRandom, twoKingsAgainstOne } from '../tools/arena.ts'
import { startGame } from './board.ts'
import { otherAddress } from './client.ts'

test.use({ reducedMotion: 'no-preference' })

declare global {
  interface Window {
    /** `chips` is when the flying chips, which come with the crown, were first and last drawn. */
    drawn: { calls: number; chips: number[] }
  }
}

/** Notes what the page really draws. The chips are the only thing drawn 110 at a time. */
const watch = (context: BrowserContext) =>
  context.addInitScript(() => {
    window.drawn = { calls: 0, chips: [] }
    const { drawElements, drawElementsInstanced } = WebGL2RenderingContext.prototype
    WebGL2RenderingContext.prototype.drawElements = function (...args) {
      window.drawn.calls++
      drawElements.apply(this, args)
    }
    WebGL2RenderingContext.prototype.drawElementsInstanced = function (...args) {
      if (args[4] === 110) window.drawn.chips.push(performance.now())
      drawElementsInstanced.apply(this, args)
    }
  })

test.beforeEach(({ context }) => watch(context))

const heading = (page: Page) => page.locator('.turn h1')
const button = (page: Page, name: string) => page.getByRole('button', { name })
const chips = (page: Page) => page.evaluate(() => window.drawn.chips.length)

/** Fails when the board is still being drawn after the time an animation may take. */
async function expectRest(page: Page) {
  await page.waitForTimeout(3300)
  const calls = () => page.evaluate(() => window.drawn.calls)
  const before = await calls()
  await page.waitForTimeout(400)
  expect(await calls()).toBe(before)
}

/** How bright the board looks, from 0 to 255. */
async function brightness(page: Page) {
  const image = (await page.locator('#board canvas').screenshot()).toString('base64')
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]))
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
    context.drawImage(bitmap, 0, 0)
    const { data: pixels } = context.getImageData(0, 0, bitmap.width, bitmap.height)
    return pixels.reduce((sum, value, i) => (i % 4 === 3 ? sum : sum + value), 0) / (pixels.length * 0.75)
  }, image)
}

async function resign(page: Page) {
  await button(page, 'Resign').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Resign' }).click()
}

/** The moves of a real game that the given side wins with the last one. */
function wonBy(side: Side): Move[] {
  for (let seed = 1; ; seed++) {
    const random = seededRandom(seed)
    let game = newGame()
    const moves: Move[] = []
    while (!outcome(game)) {
      const paths = legalPaths(game.position)
      const move = paths[Math.floor(random() * paths.length)]!
      moves.push(move)
      game = playMove(game, move)
    }
    if (outcome(game)!.winner === side) return moves
  }
}

async function open(page: Page, side: Side, moves: readonly string[]) {
  const match = JSON.stringify({ level: 'easy', side, moves })
  await page.addInitScript((text) => localStorage.setItem('checkers-match', text), match)
  await page.goto('/')
  await expect(heading(page)).toHaveText('Your turn')
}

/** Plays a move and returns when its last tap was. */
async function play(page: Page, move: string) {
  let tapped = 0
  for (const square of move.split('-')) {
    const place = page.getByRole('button', { name: new RegExp(`^${square},`) })
    await expect(place).toHaveText(/can move|can land here/)
    tapped = await page.evaluate(() => performance.now())
    await place.dispatchEvent('click')
  }
  return tapped
}

for (const [name, side] of [['white', WHITE], ['black', BLACK]] as const) {
  test(`crowns the winner after the last move has landed, as ${name}`, async ({ page }) => {
    const moves = wonBy(side).map(moveText)
    await open(page, side, moves.slice(0, -1))
    const tapped = await play(page, moves.at(-1)!)
    await expect(heading(page)).toHaveText('You won')
    await expect.poll(() => chips(page)).toBeGreaterThan(20)
    await page.screenshot({ path: `test-results/won-${name}.png` })
    const [first] = await page.evaluate(() => window.drawn.chips)
    // The shortest move takes 285 ms.
    expect(first! - tapped).toBeGreaterThan(285)
    await expectRest(page)
    const last = await page.evaluate(() => window.drawn.chips.at(-1)!)
    expect(last - first!).toBeLessThan(3000)
  })
}

test('starts a clean game when "Play again" is pressed under the crown', async ({ page }) => {
  const moves = wonBy(WHITE).map(moveText)
  await open(page, WHITE, moves.slice(0, -1))
  await play(page, moves.at(-1)!)
  await expect.poll(() => chips(page)).toBeGreaterThan(20)
  await button(page, 'Play again').click()
  await expect(heading(page)).toHaveText('Your turn')
  await page.waitForTimeout(100)
  const before = await chips(page)
  await page.waitForTimeout(400)
  expect(await chips(page)).toBe(before)
})

test('lets evening fall for whoever resigns, until the next game', async ({ page }) => {
  test.setTimeout(20_000)
  await startGame(page, 'Easy', 'White')
  await expect(heading(page)).toHaveText('Your turn')
  const day = await brightness(page)
  await resign(page)
  await expect(heading(page)).toHaveText('You lost')
  await expectRest(page)
  await page.screenshot({ path: 'test-results/lost.png' })
  expect(await brightness(page)).toBeLessThan(day * 0.93)
  // Turning a phone puts the camera and the light in place again. It has to stay evening.
  const { width, height } = page.viewportSize()!
  await page.setViewportSize({ width: height, height: width })
  await page.waitForTimeout(200)
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(200)
  expect(await brightness(page)).toBeLessThan(day * 0.93)
  expect(await chips(page)).toBe(0)
  await button(page, 'Play again').click()
  await expect(heading(page)).toHaveText('Your turn')
  await expect.poll(() => brightness(page)).toBeCloseTo(day, 0)
})

test('does nothing after a draw', async ({ page }) => {
  const moves = twoKingsAgainstOne(1, 30)
  await open(page, moves.length % 2 === 1 ? WHITE : BLACK, moves.slice(0, -1))
  const before = await brightness(page)
  await play(page, moves.at(-1)!)
  await expect(heading(page)).toHaveText('Draw')
  await expectRest(page)
  expect(await chips(page)).toBe(0)
  expect(Math.abs((await brightness(page)) - before)).toBeLessThan(3)
})

test('celebrates an online game once, not again after a reload', async ({ browser }) => {
  test.setTimeout(25_000)
  const people = await Promise.all([0, 1].map(async () => {
    const context = await browser.newContext({ extraHTTPHeaders: otherAddress(), reducedMotion: 'no-preference' })
    await watch(context)
    return context.newPage()
  }))
  const [host, guest] = people as [Page, Page]
  await host.goto('/')
  await button(host, 'Invite a friend').click()
  await expect(host.getByLabel('Link')).toHaveValue(/room=/)
  await guest.goto(await host.getByLabel('Link').inputValue())
  for (const page of people) await expect(heading(page)).toHaveText(/turn/)
  const day = await brightness(host)
  await resign(host)
  await expect(heading(guest)).toHaveText('You won')
  await expect.poll(() => chips(guest)).toBeGreaterThan(20)
  await expect(heading(host)).toHaveText('You lost')
  await expect.poll(() => brightness(host)).toBeLessThan(day * 0.93)
  expect(await chips(host)).toBe(0)
  await Promise.all(people.map((page) => page.reload()))
  await expect(heading(guest)).toHaveText('You won')
  await expect(heading(host)).toHaveText('You lost')
  await Promise.all(people.map(expectRest))
  expect(await chips(guest)).toBe(0)
  expect(await brightness(host)).toBeGreaterThan(day * 0.97)
})

test.describe('with less motion', () => {
  test.use({ reducedMotion: 'reduce' })
  test('shows the result without any movement', async ({ page }) => {
    const moves = wonBy(WHITE).map(moveText)
    await open(page, WHITE, moves.slice(0, -1))
    await play(page, moves.at(-1)!)
    await expect(heading(page)).toHaveText('You won')
    await page.waitForTimeout(1000)
    expect(await chips(page)).toBe(0)
    await button(page, 'Play again').click()
    await expect(heading(page)).toHaveText('Your turn')
    const day = await brightness(page)
    await resign(page)
    await expect(heading(page)).toHaveText('You lost')
    expect(await brightness(page)).toBeLessThan(day * 0.93)
  })
})

import { expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'
import { WHITE } from '../src/rules/board.ts'
import { legalPaths } from '../src/rules/moves.ts'
import { replay, moveText } from '../src/rules/record.ts'
import { formatMatch } from '../src/ui/saved-match.ts'
import { startGame, tap } from './board.ts'
import { findBranch } from './branch.ts'
import { Client, otherAddress } from './client.ts'

test.use({ reducedMotion: 'no-preference' })

type Knock = { ahead: number; latency: number; peak: number }
declare global {
  interface Window {
    knocks: Knock[]
  }
}

/** Notes every sound that the page plans, and what it would really send to the speaker. */
const listen = (context: BrowserContext) =>
  context.addInitScript(() => {
    window.knocks = []
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (when = 0) {
      const { currentTime, outputLatency } = this.context as AudioContext
      const knock = { ahead: when - currentTime, latency: outputLatency, peak: 0 }
      window.knocks.push(knock)
      const { length, sampleRate } = this.buffer!
      const offline = new OfflineAudioContext(1, length, sampleRate)
      const copy = new AudioBufferSourceNode(offline, { buffer: this.buffer })
      copy.connect(offline.destination)
      start.call(copy)
      void offline.startRendering().then((sent) => {
        knock.peak = Math.max(...sent.getChannelData(0).map(Math.abs))
      })
      start.call(this, when)
    }
  })

test.beforeEach(({ context }) => listen(context))

const knocks = (page: Page) => page.evaluate(() => window.knocks)
const heading = (page: Page) => page.locator('.turn h1')
/** Chooses a square as soon as the page offers it. */
async function press(page: Page, square: string) {
  const button = page.getByRole('button', { name: new RegExp(`^${square},`) })
  await expect(button).toHaveText(/can move|can land here/)
  await button.dispatchEvent('click')
}
const movesOf = async (page: Page): Promise<string[]> =>
  JSON.parse((await page.evaluate(() => localStorage.getItem('checkers-match'))) ?? '{"moves":[]}').moves

test('knocks once for every landing, of either side, in captures too', async ({ page }) => {
  test.setTimeout(30_000)
  const { game, moves, branch } = findBranch()
  const saved = formatMatch({ setup: { level: 'easy', side: WHITE }, game, moves })
  await page.addInitScript((text) => localStorage.setItem('checkers-match', text), saved)
  await page.goto('/')
  await expect(heading(page)).toHaveText('Your turn')
  // Sound needs a first touch, wherever it is.
  await page.locator('.you h2').click()
  let next = moveText(branch[0])
  for (let turn = 0; turn < 5; turn++) {
    const before = (await movesOf(page)).length
    for (const square of next.split('-')) await press(page, square)
    await expect.poll(async () => (await movesOf(page)).length).toBe(before + 2)
    next = moveText(legalPaths(replay(await movesOf(page))!.game.position)[0]!)
  }
  const landings = (await movesOf(page)).slice(moves.length).flatMap((move) => move.split('-').slice(1))
  expect(landings.length).toBeGreaterThan(10)
  const heard = await knocks(page)
  expect(heard).toHaveLength(landings.length)
  for (const { peak } of heard) expect(peak).toBeCloseTo(0.6)
})

test('plans the knock for the moment the piece lands, minus the time sound needs', async ({ page }) => {
  await startGame(page, 'Easy', 'White')
  await tap(page, 'c3')
  await tap(page, 'd4')
  await expect.poll(async () => (await knocks(page)).length).toBeGreaterThan(0)
  const { ahead, latency } = (await knocks(page))[0]!
  expect(ahead).toBeCloseTo(0.285 - latency, 3)
})

test('stays quiet until the page is touched, and the game goes on', async ({ page }) => {
  const errors: Error[] = []
  page.on('pageerror', (error) => errors.push(error))
  await page.addInitScript(() => localStorage.setItem('checkers-match', '{"level":"easy","side":1,"moves":["c3-d4"]}'))
  await page.goto('/')
  await expect(heading(page)).toHaveText('Your turn')
  expect(await knocks(page)).toEqual([])
  const [from, to] = moveText(legalPaths(replay(await movesOf(page))!.game.position)[0]!).split('-')
  await tap(page, from!)
  await tap(page, to!)
  await expect.poll(async () => (await knocks(page)).length).toBeGreaterThan(0)
  expect(errors).toEqual([])
})

test('can be turned off and on with the keyboard, and remembers it', async ({ page }) => {
  await startGame(page, 'Easy', 'White')
  const button = page.getByRole('button', { name: 'Sound' })
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await button.press('Enter')
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await tap(page, 'c3')
  await tap(page, 'd4')
  await expect.poll(async () => (await movesOf(page)).length).toBe(2)
  await page.reload()
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  expect(await knocks(page)).toEqual([])
  await button.press('Space')
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  const [from, to] = moveText(legalPaths(replay(await movesOf(page))!.game.position)[0]!).split('-')
  await tap(page, from!)
  await tap(page, to!)
  await expect.poll(async () => (await knocks(page)).length).toBeGreaterThan(0)
})

test('knocks for an opponent on the other side of the line', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ extraHTTPHeaders: otherAddress(), reducedMotion: 'no-preference' })
  await listen(context)
  const page = await context.newPage()
  await page.goto('/')
  await page.getByRole('button', { name: 'Invite a friend' }).click()
  const link = page.getByLabel('Link')
  await expect(link).toHaveValue(/room=/)
  const opponent = new Client(baseURL!, new URL(await link.inputValue()).searchParams.get('room')!)
  const { side } = await opponent.until((state) => state.opponent === 'here')
  if (side !== WHITE) {
    await expect(heading(page)).toHaveText('Your turn')
    await press(page, 'c3')
    await press(page, 'd4')
    await opponent.until((state) => state.moves.length === 1)
  }
  const before = (await knocks(page)).length
  opponent.move(side === WHITE ? 'c3-d4' : 'b6-a5')
  await expect(heading(page)).toHaveText('Your turn')
  expect(await knocks(page)).toHaveLength(before + 1)
  opponent.leave()
})

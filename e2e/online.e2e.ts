import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { twoKingsAgainstOne } from '../tools/arena.ts'
import { otherAddress, pair } from './client.ts'
import type { RoomState } from '../src/online/protocol.ts'
import { WHITE } from '../src/rules/board.ts'
import { outcome } from '../src/rules/game.ts'
import { isKing } from '../src/rules/moves.ts'
import { replay } from '../src/rules/record.ts'
import { squareName } from '../src/rules/notation.ts'

/** What the server last told each page, overheard on the line. */
const heard = new WeakMap<Page, RoomState>()

/** Someone in a browser of their own. */
async function person(browser: Browser, address = '/'): Promise<Page> {
  const page = await (await browser.newContext({ extraHTTPHeaders: otherAddress() })).newPage()
  page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) => {
      const message = String(payload)
      if (message.startsWith('{"type":"state"')) heard.set(page, JSON.parse(message))
    }),
  )
  await page.goto(address)
  return page
}

const heading = (page: Page) => page.locator('.turn h1')
const button = (page: Page, name: string) => page.getByRole('button', { name })

async function linkOf(page: Page) {
  const input = page.getByLabel('Link')
  await expect(input).toHaveValue(/room=/)
  return input.inputValue()
}

async function invite(browser: Browser): Promise<[host: Page, guest: Page, link: string]> {
  const host = await person(browser)
  await button(host, 'Invite a friend').click()
  const link = await linkOf(host)
  const guest = await person(browser, link)
  for (const page of [host, guest]) await expect(heading(page)).toHaveText(/turn/)
  return [host, guest, link]
}

/** Every square as the page describes it, without what it says about choosing. */
const boardOf = async (page: Page) =>
  (await page.locator('#squares button').allTextContents())
    .map((text) => text.split(', ').slice(0, 2).join(' '))
    .toSorted()

/** The same description, worked out from the moves that the server sent. */
function expectedBoard({ moves, side }: RoomState) {
  return replay(moves)!
    .game.position.board.map((piece, square) => {
      const owner = piece * side > 0 ? 'your' : 'opponent’s'
      return `${squareName(square)} ${piece === 0 ? 'empty' : `${owner} ${isKing(piece) ? 'king' : 'man'}`}`
    })
    .toSorted()
}

async function compareBoards(...pages: Page[]) {
  const longest = Math.max(...pages.map((page) => heard.get(page)!.moves.length))
  for (const page of pages) {
    await expect.poll(() => heard.get(page)!.moves.length).toBe(longest)
    await expect.poll(() => boardOf(page)).toEqual(expectedBoard(heard.get(page)!))
  }
}

/** Plays one whole turn, choosing differently each time. */
async function takeTurn(page: Page, seed: number) {
  const before = heard.get(page)!.moves.length
  await expect(heading(page)).toHaveText('Your turn')
  while (heard.get(page)!.moves.length === before) {
    const texts = await page.locator('#squares button').allTextContents()
    const landings = texts.filter((text) => text.endsWith('can land here'))
    const choices = landings.length > 0 ? landings : texts.filter((text) => text.endsWith('can move'))
    if (choices.length > 0) await button(page, choices[seed % choices.length]!).dispatchEvent('click')
    await page.waitForTimeout(15)
  }
}

const whoseTurn = (pages: Page[]) => {
  const { moves } = heard.get(pages[0]!)!
  return pages.find((page) => (heard.get(page)!.side === WHITE) === (moves.length % 2 === 0))!
}

async function playToTheEnd(pages: Page[], beforeTurn?: (turn: number) => Promise<void>) {
  for (let turn = 0; ; turn++) {
    await compareBoards(...pages)
    if (outcome(replay(heard.get(pages[0]!)!.moves)!.game)) break
    await beforeTurn?.(turn)
    await takeTurn(whoseTurn(pages), turn * 7)
  }
  for (const page of pages) await expect(heading(page)).toHaveText(/won|lost|Draw/)
}

test('plays a whole game through a link, with a reload, then another with colors swapped', async ({ browser }) => {
  test.setTimeout(60_000)
  const [host, guest, link] = await invite(browser)
  const third = await person(browser, link)
  await expect(third.getByRole('alert')).toContainText('Room is full')
  await button(third, 'Back to the start').click()
  await expect(button(third, 'Find opponent')).toBeVisible()

  await playToTheEnd([host, guest], async (turn) => {
    if (turn === 5) await guest.reload()
    if (turn === 8) await host.reload()
    if (turn === 5 || turn === 8) for (const page of [host, guest]) await expect(heading(page)).toHaveText(/turn/)
  })
  const results = [await heading(host).textContent(), await heading(guest).textContent()].toSorted().join()
  expect(['You lost,You won', 'Draw,Draw']).toContain(results)
  expect(heard.get(host)!.helped).toEqual([])

  const side = heard.get(host)!.side
  await button(host, 'Play again').click()
  await expect(guest.getByRole('status')).toContainText('Your opponent wants to play again.')
  await expect(host.getByRole('status')).toContainText('Waiting for your opponent')
  await button(guest, 'Play again').click()
  for (const page of [host, guest]) await expect(heading(page)).toHaveText(/turn/)
  expect(heard.get(host)!).toMatchObject({ side: -side, moves: [], round: 1 })
  await takeTurn(whoseTurn([host, guest]), 0)
  await compareBoards(host, guest)
})

test('finds a random opponent and plays a whole game', async ({ browser }) => {
  test.setTimeout(60_000)
  const pages = await Promise.all([person(browser), person(browser)])
  for (const page of pages) await button(page, 'Find opponent').click()
  for (const page of pages) await expect(heading(page)).toHaveText(/turn/)
  await playToTheEnd(pages)
})

test('lets the computer play for someone who is gone, and gives the seat back', async ({ browser }) => {
  test.setTimeout(60_000)
  const pages = await invite(browser).then(([host, guest]) => [host, guest])
  for (let turn = 0; turn < 4; turn++) {
    await takeTurn(whoseTurn(pages), turn)
    await compareBoards(...pages)
  }
  const gone = whoseTurn(pages)
  const stays = pages.find((page) => page !== gone)!
  await gone.context().setOffline(true)
  await expect(heading(gone)).toHaveText('Connection lost')
  await expect(button(gone, 'Resign')).toBeDisabled()
  await expect(stays.getByRole('status')).toContainText('The computer plays for them after 15 seconds')
  await expect(heading(stays)).toHaveText('Your turn', { timeout: 20_000 })
  await expect(stays.locator('.opponent .detail')).toHaveText('Away, computer plays')
  await stays.screenshot({ path: 'test-results/replaced.png' })
  await takeTurn(stays, 3)
  await expect(heading(stays)).toHaveText('Your turn')

  await gone.context().setOffline(false)
  await expect(heading(gone)).toHaveText('Opponent’s turn')
  await expect(stays.locator('.opponent .detail')).toHaveText(/White|Black/)
  await compareBoards(...pages)
  for (let turn = 0; turn < 4; turn++) {
    await takeTurn(whoseTurn(pages), turn)
    await compareBoards(...pages)
  }
  await button(stays, 'Resign').click()
  await expect(stays.getByRole('dialog')).toContainText('Your opponent wins')
  await stays.getByRole('dialog').getByRole('button', { name: 'Resign' }).click()
  await expect(stays.getByRole('status')).toContainText('You resigned. The computer played some moves for your opponent.')
  await expect(gone.getByRole('status')).toContainText('Your opponent resigned. The computer played some moves for you.')
  await gone.screenshot({ path: 'test-results/helped.png' })
  await button(gone, 'Leave').click()
  await expect(stays.getByRole('status')).toContainText('Your opponent left.')
  await expect(button(gone, 'Play the computer')).toBeVisible()
  expect(new URL(gone.url()).search).toBe('')
})

test('does not lose a move made just before the connection broke', async ({ browser }) => {
  const [host, guest] = await invite(browser)
  const player = whoseTurn([host, guest])
  // The line dies without anybody noticing, so the move goes nowhere.
  await player.evaluate(() => (WebSocket.prototype.send = () => {}))
  const texts = await player.locator('#squares button').allTextContents()
  await button(player, texts.find((text) => text.endsWith('can move'))!).dispatchEvent('click')
  await player.locator('#squares button', { hasText: 'can land here' }).first().dispatchEvent('click')
  await expect(heading(player)).toHaveText('Opponent’s turn')
  await player.waitForTimeout(300)
  expect(heard.get(host)!.moves).toEqual([])
  await player.evaluate(() => {
    const frame = document.body.appendChild(document.createElement('iframe'))
    WebSocket.prototype.send = (frame.contentWindow as unknown as typeof globalThis).WebSocket.prototype.send
    dispatchEvent(new Event('offline'))
  })
  await expect.poll(() => heard.get(host)!.moves.length).toBe(1)
  await compareBoards(host, guest)
})

test('waits for the friend who shared the link and is in another app', async ({ browser }) => {
  const host = await person(browser)
  await button(host, 'Invite a friend').click()
  const link = await linkOf(host)
  await host.context().setOffline(true)
  const guest = await person(browser, link)
  await expect(guest.locator('#waiting')).toContainText('Your opponent is not here')
  await host.context().setOffline(false)
  for (const page of [host, guest]) await expect(heading(page)).toHaveText(/turn/)
})

test('suggests a link after 20 seconds and keeps searching', async ({ browser }) => {
  const page = await person(browser)
  await page.clock.install()
  await button(page, 'Find opponent').click()
  await expect(page.locator('#waiting')).toContainText('Looking for an opponent')
  await expect(button(page, 'Invite a friend')).toBeHidden()
  await page.clock.runFor(20_100)
  await expect(page.locator('#waiting')).toContainText('Nobody yet')
  await button(page, 'Invite a friend').click()
  await expect(page.locator('#waiting')).toContainText('The search goes on too.')
  await page.screenshot({ path: 'test-results/invite.png' })
  const friend = await person(browser, await linkOf(page))
  for (const each of [page, friend]) await expect(heading(each)).toHaveText(/turn/)
})

test('says so when the server does not work, and still plays against the computer', async ({ page }) => {
  await page.route('**/api/rooms', (route) => route.fulfill({ status: 503 }))
  await page.goto('/')
  await button(page, 'Invite a friend').click()
  await expect(page.getByRole('alert')).toContainText('Online play is not available right now')
  await button(page, 'Back to the start').click()
  await button(page, 'Play the computer').click()
  await expect(heading(page)).toHaveText('Your turn')
})

test('calls two kings against one a draw after 15 moves each, on both pages', async ({ browser, baseURL }) => {
  const moves = twoKingsAgainstOne(1, 30)
  const last = moves.pop()!.split('-')
  const { room, white, black } = await pair(baseURL!)
  for (const [i, move] of moves.entries()) {
    const player = i % 2 === 0 ? white : black
    await player.until((state) => state.moves.length === i)
    player.move(move)
  }
  await white.until((state) => state.moves.length === moves.length)
  // Two browsers take over the seats.
  const pages: Page[] = []
  for (const { token } of [white, black]) {
    const page = await person(browser)
    await page.evaluate((text) => localStorage.setItem('checkers-token', text!), token)
    await page.goto(`/?room=${room}`)
    pages.push(page)
  }
  for (const page of pages) await expect(heading(page)).toHaveText(/turn/)
  await compareBoards(...pages)
  const mover = pages[moves.length % 2]!
  for (const square of last) await mover.getByRole('button', { name: new RegExp(`^${square},`) }).dispatchEvent('click')
  for (const page of pages) {
    await expect(heading(page)).toHaveText('Draw')
    await expect(page.locator('.turn p')).toContainText('15 moves each without progress.')
  }
  await compareBoards(...pages)
})

test('copies the link', async ({ browser }) => {
  const page = await person(browser)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await button(page, 'Invite a friend').click()
  const link = await linkOf(page)
  await button(page, 'Copy').click()
  await expect(button(page, 'Copied')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link)
  await expect(button(page, 'Copy')).toHaveText('Copy')
})

test('copies the link on a page that is not secure', async ({ browser }) => {
  const page = await person(browser)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
    document.addEventListener('copy', () => (document.title = String(document.getSelection() || (document.activeElement as HTMLInputElement).value)))
  })
  await button(page, 'Invite a friend').click()
  const link = await linkOf(page)
  await button(page, 'Copy').click()
  await expect(button(page, 'Copied')).toBeVisible()
  expect(await page.title()).toBe(link)
})

test('tries again when a connection never opens', async ({ page }) => {
  await page.addInitScript(() => {
    const Real = WebSocket
    let first = true
    // Nobody answers at this address, not even with an error.
    const stuck = (url: string | URL) => (first ? ((first = false), 'ws://10.255.255.1/') : url)
    window.WebSocket = class extends Real {
      constructor(url: string | URL) {
        super(stuck(url))
      }
    }
  })
  await page.goto('/')
  await button(page, 'Invite a friend').click()
  await expect(page.getByLabel('Link')).toBeVisible({ timeout: 8_000 })
})

test('stops searching when the server cannot be reached', async ({ page, context }) => {
  await page.goto('/')
  await expect(button(page, 'Find opponent')).toBeEnabled()
  await page.clock.install()
  await context.setOffline(true)
  await button(page, 'Find opponent').click()
  await page.clock.runFor(10_100)
  await expect(page.getByRole('alert')).toContainText('Online play is not available right now')
})

test('stays on the first screen when the player cancels while a link is being made', async ({ page }) => {
  let answer = () => {}
  await page.route('**/api/rooms', async (route) => {
    await new Promise<void>((resolve) => (answer = resolve))
    await route.continue()
  })
  await page.goto('/')
  await button(page, 'Invite a friend').click()
  await button(page, 'Cancel').click()
  answer()
  await page.waitForTimeout(500)
  await expect(button(page, 'Find opponent')).toBeVisible()
  expect(new URL(page.url()).search).toBe('')
})

test('says so when a game no longer exists', async ({ page }) => {
  await page.goto('/?room=0123456789abcdef01234567')
  await expect(page.getByRole('alert')).toContainText('This game is gone')
})

import { expect } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import type { RoomState } from '../src/online/protocol.ts'
import { WHITE } from '../src/rules/board.ts'
import { outcome } from '../src/rules/game.ts'
import { isKing } from '../src/rules/moves.ts'
import { squareName } from '../src/rules/notation.ts'
import { replay } from '../src/rules/record.ts'
import { otherAddress } from './client.ts'

/** What the server last told each page, overheard on the line. */
export const heard = new WeakMap<Page, RoomState>()

/** Someone in a browser of their own. */
export async function person(browser: Browser, address = '/'): Promise<Page> {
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

export const heading = (page: Page) => page.locator('.turn h1')
export const button = (page: Page, name: string) => page.getByRole('button', { name })

export async function linkOf(page: Page) {
  const input = page.getByLabel('Link')
  await expect(input).toHaveValue(/room=/)
  return input.inputValue()
}

export async function invite(browser: Browser): Promise<[host: Page, guest: Page, link: string]> {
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

export async function compareBoards(...pages: Page[]) {
  const longest = Math.max(...pages.map((page) => heard.get(page)!.moves.length))
  for (const page of pages) {
    await expect.poll(() => heard.get(page)!.moves.length).toBe(longest)
    await expect.poll(() => boardOf(page)).toEqual(expectedBoard(heard.get(page)!))
  }
}

/** Plays one whole turn, choosing differently each time. */
export async function takeTurn(page: Page, seed: number) {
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

export const whoseTurn = (pages: Page[]) => {
  const { moves } = heard.get(pages[0]!)!
  return pages.find((page) => (heard.get(page)!.side === WHITE) === (moves.length % 2 === 0))!
}

export async function playToTheEnd(pages: Page[], beforeTurn?: (turn: number) => Promise<void>) {
  for (let turn = 0; ; turn++) {
    await compareBoards(...pages)
    if (outcome(replay(heard.get(pages[0]!)!.moves)!.game)) break
    await beforeTurn?.(turn)
    await takeTurn(whoseTurn(pages), turn * 7)
  }
  for (const page of pages) await expect(heading(page)).toHaveText(/won|lost|Draw/)
}

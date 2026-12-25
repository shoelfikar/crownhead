import { expect, test } from '@playwright/test'
import { playedPastDraw, twoKingsAgainstOne } from '../tools/arena.ts'
import { startGame, tap } from './board.ts'

test('returns to the same game after a reload', async ({ page }) => {
  await startGame(page, 'Easy', 'White')
  const status = page.getByRole('status')
  await tap(page, 'c3')
  await tap(page, 'd4')
  await expect(status).toContainText('Computer’s turn')
  await expect(status).toContainText('Your turn')
  const board = page.locator('#board canvas')
  const saved = await page.evaluate(() => localStorage.getItem('checkers-match'))
  expect(JSON.parse(saved!).moves).toHaveLength(2)
  await page.reload()
  await expect(status).toContainText('Your turn')
  await expect(page.locator('.opponent .detail')).toHaveText('Easy')
  expect(await page.evaluate(() => localStorage.getItem('checkers-match'))).toBe(saved)
  await expect(board).toBeVisible()
})

test('lets the computer move when it was its turn', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('checkers-match', '{"level":"easy","side":1,"moves":["c3-d4"]}'))
  await page.goto('/')
  await expect(page.getByRole('status')).toContainText('Your turn')
})

test('starts fresh when the saved game is damaged', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('checkers-match', '{"level":"easy","side":1,"moves":["a1-h8"]}'))
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Play the computer' })).toBeVisible()
})

test('forgets a finished game', async ({ page }) => {
  await startGame(page, 'Easy', 'White')
  await page.getByRole('button', { name: 'Resign' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Resign' }).click()
  await expect(page.getByRole('status')).toContainText('You lost')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Play the computer' })).toBeVisible()
})

test('shows the draw when a saved game is over by the rules of today', async ({ page }) => {
  const errors: Error[] = []
  page.on('pageerror', (error) => errors.push(error))
  const match = JSON.stringify({ level: 'easy', side: 1, moves: playedPastDraw(1) })
  await page.addInitScript((text) => {
    if (!sessionStorage.getItem('placed')) localStorage.setItem('checkers-match', text)
    sessionStorage.setItem('placed', 'yes')
  }, match)
  await page.goto('/')
  await expect(page.locator('.turn h1')).toHaveText('Draw')
  await page.getByRole('button', { name: 'Play again' }).click()
  await expect(page.locator('.turn h1')).toHaveText('Your turn')
  expect(errors).toEqual([])
})

test('calls two kings against one a draw after 15 moves each', async ({ page }) => {
  const moves = twoKingsAgainstOne(1, 30)
  const last = moves.pop()!.split('-')
  const match = JSON.stringify({ level: 'easy', side: moves.length % 2 === 0 ? 1 : -1, moves })
  await page.addInitScript((text) => localStorage.setItem('checkers-match', text), match)
  await page.goto('/')
  await expect(page.locator('.turn h1')).toHaveText('Your turn')
  for (const square of last) await page.getByRole('button', { name: new RegExp(`^${square},`) }).dispatchEvent('click')
  await expect(page.locator('.turn h1')).toHaveText('Draw')
  await expect(page.locator('.turn p')).toHaveText('15 moves each without progress.')
})

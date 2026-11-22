import { expect, test } from '@playwright/test'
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

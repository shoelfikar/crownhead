import { expect, test } from '@playwright/test'
import { startGame, tap } from './board.ts'

test('starts a game in one tap and answers a move', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the computer' }).click()
  const status = page.getByRole('status')
  await expect(status).toContainText('Your turn')
  await expect(status).toContainText('Choose a piece to move')
  await tap(page, 'a1')
  await expect(status).toContainText('That piece has no move')
  await tap(page, 'c3')
  await expect(status).toContainText('Choose where to move')
  await tap(page, 'c5')
  await expect(status).toContainText('Choose a piece to move')
  await tap(page, 'c3')
  await tap(page, 'd4')
  await expect(status).toContainText('Computer’s turn')
  await expect(status).toContainText('Your turn')
})

test('lets the computer begin when the player is black', async ({ page }) => {
  await startGame(page, 'Easy', 'Black')
  await expect(page.getByRole('status')).toContainText('Your turn')
  await tap(page, 'b6', 'black')
  await expect(page.getByRole('status')).toContainText('Choose where to')
})

test('resigns only after asking, then plays again', async ({ page }) => {
  await startGame(page, 'Easy', 'White')
  await page.getByRole('button', { name: 'Resign' }).click()
  await page.getByRole('button', { name: 'Keep playing' }).click()
  await expect(page.getByRole('status')).toContainText('Your turn')
  await page.getByRole('button', { name: 'Resign' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Resign' }).click()
  await expect(page.getByRole('status')).toContainText('You lost')
  await expect(page.getByRole('status')).toContainText('You resigned')
  await page.getByRole('button', { name: 'Play again' }).click()
  await expect(page.getByRole('status')).toContainText('Your turn')
})

for (const [width, height] of [[375, 812], [375, 667], [812, 375], [1440, 900]] as const) {
  test(`fits ${width}x${height} without covering the board`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const check = async () => {
      const board = (await page.locator('#board').boundingBox())!
      const boxes: { x: number; y: number; width: number; height: number }[] = []
      for (const button of await page.locator('button:visible:not(.unseen button), fieldset label:visible, .player:visible, .turn:visible, h1:visible:not(.turn h1)').all()) {
        // The name of the game is out of sight on a phone on its side.
        if (await button.evaluate((element) => getComputedStyle(element).clipPath !== 'none')) continue
        const box = (await button.boundingBox())!
        for (const other of boxes) {
          const beside = box.x >= other.x + other.width || other.x >= box.x + box.width
          expect(beside || box.y >= other.y + other.height || other.y >= box.y + box.height).toBe(true)
        }
        boxes.push(box)
        expect(await button.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
        if (await button.evaluate((element) => element.matches('button, label'))) expect(box.height).toBeGreaterThanOrEqual(44)
        const apart = box.x >= board.x + board.width || box.y >= board.y + board.height - 1 || box.y + box.height <= board.y + 1
        expect(apart).toBe(true)
        expect(box.x + box.width).toBeLessThanOrEqual(width)
        expect(box.y + box.height).toBeLessThanOrEqual(height)
      }
      expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true)
    }
    await page.goto('/')
    await expect(page.locator('#board canvas')).toBeVisible()
    await check()
    await page.screenshot({ path: `test-results/home-${width}x${height}.png` })
    await page.getByRole('button', { name: 'Play the computer' }).click()
    await expect(page.getByRole('status')).toContainText('Your turn')
    await check()
    // The longest heading of a running game.
    await page.locator('.turn h1').evaluate((heading) => (heading.textContent = 'Computer’s turn'))
    await check()
    await page.screenshot({ path: `test-results/game-${width}x${height}.png` })
  })
}

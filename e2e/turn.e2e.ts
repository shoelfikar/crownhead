import { expect, test } from '@playwright/test'
import { tap } from './board.ts'

test.use({ reducedMotion: 'no-preference' })

test('turns the board to the chosen color, also when the game starts meanwhile', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Play the computer' })).toBeEnabled()
  const board = page.locator('#board')
  const white = await board.screenshot()
  await page.getByLabel('Black').check()
  await page.waitForTimeout(400)
  const halfway = await board.screenshot({ path: 'test-results/halfway.png' })
  await page.waitForTimeout(1200)
  const black = await board.screenshot()
  expect(halfway.equals(white) || halfway.equals(black) || black.equals(white)).toBe(false)

  // Back again, changing one's mind on the way.
  await page.getByLabel('White').check()
  await page.waitForTimeout(300)
  await page.getByLabel('Black').check()
  await page.waitForTimeout(200)
  await page.getByLabel('White').check()
  await page.waitForTimeout(1500)
  expect((await board.screenshot()).equals(white)).toBe(true)

  await page.getByLabel('Easy').check()
  await page.getByLabel('Black').check()
  await page.getByRole('button', { name: 'Play the computer' }).click()
  await expect(page.locator('.turn h1')).toHaveText('Your turn')
  await page.waitForTimeout(1200)
  // The board only hears taps where Black sees the squares once it has turned.
  await tap(page, 'b6', 'black')
  await expect(page.getByRole('button', { name: 'b6, your man, chosen' })).toBeAttached()
})

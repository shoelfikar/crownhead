import { expect, test } from '@playwright/test'
import { startGame } from './board.ts'

for (const [width, height] of [[375, 667], [1440, 900]] as const) {
  test(`explains the rules before and during a game at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    const rules = page.getByRole('dialog', { name: 'Rules' })
    await page.getByRole('button', { name: 'Rules' }).click()
    await expect(rules.getByRole('listitem')).toHaveCount(6)
    await page.screenshot({ path: `test-results/rules-${width}.png` })
    expect(await rules.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    await rules.getByRole('button', { name: 'Close' }).click()
    await startGame(page, 'Easy', 'White')
    await page.getByRole('button', { name: 'Rules' }).click()
    await expect(rules).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(rules).toBeHidden()
    await expect(page.getByRole('status')).toContainText('Your turn')
  })
}

import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { parseSquare } from '../src/rules/notation.ts'

const focusedText = (page: Page) => page.evaluate(() => document.activeElement?.textContent ?? '')

async function press(page: Page, key: string, times: number) {
  for (let i = 0; i < times; i++) await page.keyboard.press(key)
}

/** Walks to a square with the arrow keys and presses Enter. */
async function chooseSquare(page: Page, name: string) {
  const from = parseSquare((await focusedText(page)).slice(0, 2))
  const to = parseSquare(name)
  const rows = (to >> 2) - (from >> 2)
  const places = (to & 3) - (from & 3)
  await press(page, rows > 0 ? 'ArrowUp' : 'ArrowDown', Math.abs(rows))
  await press(page, places > 0 ? 'ArrowRight' : 'ArrowLeft', Math.abs(places))
  expect(await focusedText(page)).toContain(`${name},`)
  await page.keyboard.press('Enter')
}

for (const [steps, level] of ['Easy', 'Medium', 'Hard'].entries()) {
  test(`finishes a game against ${level} with the keyboard alone`, async ({ page }) => {
    test.setTimeout(100_000)
    await page.goto('/')
    await expect(page.locator('#board canvas')).toBeVisible()
    // Past the two buttons for online games.
    await press(page, 'Tab', 3)
    // Medium is chosen at first.
    await page.keyboard.press(['ArrowLeft', 'Shift', 'ArrowRight'][steps]!)
    await page.keyboard.press('Enter')
    await expect(page.locator('.opponent .detail')).toHaveText(level)
    for (let i = 0; !/^[a-h][1-8],/.test(await focusedText(page)); i++) {
      expect(i).toBeLessThan(12)
      await page.keyboard.press('Tab')
    }
    if (level === 'Easy') await page.screenshot({ path: 'test-results/focus.png' })

    const heading = page.locator('.turn h1')
    const squares = page.locator('#squares button')
    const find = async (state: string) => (await squares.allTextContents()).filter((text) => text.endsWith(state)).map((text) => text.slice(0, 2))
    for (let turn = 0; ; turn++) {
      await expect(heading).not.toHaveText('Computer’s turn')
      if (/won|lost|Draw/.test((await heading.textContent())!)) break
      const landings = await find('can land here')
      const choices = landings.length > 0 ? landings : await find('can move')
      // The game may just have passed to the computer between two looks at the page.
      if (choices.length > 0) await chooseSquare(page, choices[(turn * 7) % choices.length]!)
    }
    await expect(heading).toHaveText(/You won|You lost|Draw/)
    await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible()
    console.log(level, await page.getByRole('status').textContent())
  })
}

test('announces the move of the computer', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('checkers-match', '{"level":"easy","side":1,"moves":["c3-d4","b6-a5"]}'))
  await page.goto('/')
  await expect(page.getByRole('status')).toContainText('The computer moved from b6 to a5.')
  await expect(page.getByRole('button', { name: 'a5, computer’s man' })).toBeAttached()
  await expect(page.getByRole('button', { name: 'd4, your man, can move' })).toBeAttached()
})

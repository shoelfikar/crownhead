import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

/** Fails when two pieces of text or controls cover each other, or stick out of the screen. */
async function checkLayout(page: Page) {
  // The board takes a moment to fit the room that is left for it.
  const problems = () => page.evaluate(() => {
    const parts = [...document.querySelectorAll('main :is(h1, h2, p, legend, button, #link, fieldset label)')].filter(
      (part) => part.checkVisibility() && !part.closest('.unseen') && getComputedStyle(part).clipPath === 'none' && part.textContent + part.id,
    )
    const boxes = parts.map((part) => ({ name: part.textContent || part.id, box: part.getBoundingClientRect() }))
    const outside = boxes.filter(({ box }) => box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight)
    const covered = boxes.flatMap((a, i) =>
      boxes
        .slice(i + 1)
        .filter(({ box: b }) => a.box.left < b.right - 1 && b.left < a.box.right - 1 && a.box.top < b.bottom - 1 && b.top < a.box.bottom - 1)
        .map((b) => `${a.name} / ${b.name}`),
    )
    const canvas = document.querySelector('canvas')!.getBoundingClientRect()
    const onBoard = boxes.filter(({ box }) => box.left < canvas.right - 1 && box.top < canvas.bottom - 1 && box.bottom > canvas.top + 1)
    return [...outside, ...onBoard].map(({ name }) => name).concat(covered)
  })
  await expect.poll(problems).toEqual([])
}

for (const [name, width, height] of [
  ['a small phone', 375, 667],
  ['a phone on its side', 740, 360],
  ['a desktop', 1280, 800],
] as const) {
  test(`fits every screen on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Play the computer' })).toBeEnabled()
    await checkLayout(page)
    await page.screenshot({ path: `test-results/home-${width}.png` })
    await page.getByLabel('Timer').check()
    await page.screenshot({ path: `test-results/home-${width}.png` })
    await page.getByRole('button', { name: 'Play the computer' }).click()
    await expect(page.getByRole('timer')).toHaveText(/0:/)
    await expect(page.getByRole('button', { name: 'Resign' })).toBeVisible()
    await checkLayout(page)
    // The heading of the other player's turn, with the longest text under it. Online play shows them.
    await page.evaluate(() => {
      document.querySelector('.turn h1')!.textContent = 'Their turn'
      document.querySelector('.turn p')!.textContent = 'Your time ran out, so your last move was random. The computer plays for them until they return.'
    })
    await checkLayout(page)
    await page.screenshot({ path: `test-results/long-${width}.png` })
    const sound = (await page.getByRole('button', { name: 'Sound' }).boundingBox())!
    expect(Math.min(sound.width, sound.height)).toBeGreaterThanOrEqual(44)
    await page.screenshot({ path: `test-results/game-${width}.png` })
    await page.getByRole('button', { name: 'Resign' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Resign' }).click()
    await expect(page.getByRole('timer')).toBeHidden()
    await page.getByRole('button', { name: 'Change level' }).click()
    await page.getByLabel('Timer').check()
    await page.getByRole('button', { name: 'Invite a friend' }).click()
    await expect(page.locator('#waiting')).toContainText('A turn takes 30 seconds at most.')
    await expect(page.getByLabel('Link')).toBeVisible()
    await checkLayout(page)
    await page.goto('/?room=0123456789abcdef01234567')
    await expect(page.getByRole('alert')).toContainText('This game is gone')
    await checkLayout(page)
    await page.screenshot({ path: `test-results/gone-${width}.png` })
  })
}

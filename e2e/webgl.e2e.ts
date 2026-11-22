import { chromium, expect, test } from '@playwright/test'

const executablePath = process.env.BROWSER_PATH

test('says what to do when WebGL is off', async ({ baseURL }) => {
  const browser = await chromium.launch({ ...(executablePath && { executablePath }), args: ['--disable-3d-apis'] })
  const page = await browser.newPage({ viewport: { width: 375, height: 667 } })
  await page.goto(baseURL!)
  await expect(page.getByRole('alert')).toContainText('The game needs WebGL')
  await expect(page.getByRole('button', { name: 'Play' })).toBeHidden()
  await page.screenshot({ path: 'test-results/no-webgl.png' })
  await browser.close()
})

test('says so when the board does not load', async ({ page }) => {
  await page.route('**/*.glb', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('Check your connection')
})

test('waits for the board before a game can start', async ({ page }) => {
  let load = () => {}
  const held = new Promise<void>((resolve) => (load = resolve))
  await page.route('**/*.glb', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Loading the board' })).toBeDisabled()
  load()
  await expect(page.getByRole('button', { name: 'Play the computer' })).toBeEnabled()
})

test('comes back to the game after losing the graphics memory', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the computer' }).click()
  await expect(page.getByRole('status')).toContainText('Your turn')
  await page.evaluate(() => Object.assign(window, { before: true }))
  await page.evaluate(() => {
    const context = document.querySelector<HTMLCanvasElement>('#board canvas')!.getContext('webgl2')!
    const memory = context.getExtension('WEBGL_lose_context')!
    memory.loseContext()
    setTimeout(() => memory.restoreContext(), 100)
  })
  await expect.poll(() => page.evaluate(() => 'before' in window).catch(() => true)).toBe(false)
  await expect(page.getByRole('status')).toContainText('Your turn')
})

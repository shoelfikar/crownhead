import type { Page } from '@playwright/test'
import { PerspectiveCamera, Vector3 } from 'three'

/**
 * Where a square is on the page, worked out apart from the site's own code: the camera looks at
 * the middle of the board, from as close as still shows all of it.
 */
async function pointOf(page: Page, name: string, side: 'white' | 'black') {
  const box = (await page.locator('#board canvas').boundingBox())!
  const camera = new PerspectiveCamera(35, box.width / box.height, 0.5, 80)
  const facing = side === 'white' ? 1 : -1
  const project = (x: number, y: number, z: number) => new Vector3(x, y, z).project(camera)
  for (let distance = 5; distance < 60; distance += 0.01) {
    camera.position.setFromSphericalCoords(distance, camera.aspect < 1 ? 0.34 : 0.56, facing > 0 ? 0 : Math.PI)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    const corners = [-4.66, 4.66].flatMap((x) => [-4.66, 4.66].flatMap((z) => [project(x, 0, z), project(x, -0.42, z)]))
    if (corners.every(({ x, y }) => Math.max(Math.abs(x), Math.abs(y)) < 0.96)) break
  }
  const { x, y } = project(name.charCodeAt(0) - 97 - 3.5, 0, 3.5 - (Number(name[1]) - 1))
  return { x: box.x + ((x + 1) / 2) * box.width, y: box.y + ((1 - y) / 2) * box.height }
}

export async function tap(page: Page, name: string, side: 'white' | 'black' = 'white') {
  const { x, y } = await pointOf(page, name, side)
  await page.mouse.click(x, y)
}

export async function startGame(page: Page, level: string, side: 'White' | 'Black') {
  await page.goto('/')
  await page.getByLabel(level).check()
  await page.getByLabel(side).check()
  await page.getByRole('button', { name: 'Play the computer' }).click()
}

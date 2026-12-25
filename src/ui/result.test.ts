import { DirectionalLight, InstancedMesh, Matrix4, Scene, Vector3 } from 'three'
import { expect, test } from 'vitest'
import { createCoronation, light, sunset } from './result.ts'

test('shows the crown for less than three seconds and leaves nothing behind', () => {
  const { group, animation } = createCoronation()
  const chips = group.children.find((child) => child instanceof InstancedMesh)!
  const matrix = new Matrix4()
  let most = 0
  expect(group.visible).toBe(false)
  let time = 0
  for (; !animation(time); time += 16) {
    let flying = 0
    for (let i = 0; i < chips.count; i++) {
      chips.getMatrixAt(i, matrix)
      expect(matrix.elements.every(Number.isFinite)).toBe(true)
      if (group.visible && matrix.getMaxScaleOnAxis() > 0.5) flying++
    }
    most = Math.max(most, flying)
  }
  expect(most).toBe(chips.count)
  expect(time).toBeLessThan(3000)
  expect(group.visible).toBe(false)
})

test('can be shown again, and skips to the end at once', () => {
  const { group, animation } = createCoronation()
  expect(animation(Infinity)).toBe(true)
  expect(group.visible).toBe(false)
  expect(animation(1500)).toBe(false)
  expect(group.visible).toBe(true)
})

test('lets evening fall without a jump, and all the way', () => {
  const seen: number[] = []
  const animation = sunset((evening) => seen.push(evening))
  for (let time = 0; !animation(time); time += 16) expect(time).toBeLessThan(3000)
  expect(seen[0]).toBe(0)
  expect(seen.at(-1)).toBe(1)
  expect(Math.max(...seen.slice(1).map((evening, i) => evening - seen[i]!))).toBeLessThan(0.02)
  expect(sunset((evening) => seen.push(evening))(Infinity)).toBe(true)
  expect(seen.at(-1)).toBe(1)
})

test('lights the board the same for both players', () => {
  const sun = new DirectionalLight()
  for (const evening of [0, 1]) {
    light(new Scene(), sun, 0, evening)
    const white = sun.position.clone()
    light(new Scene(), sun, Math.PI, evening)
    // The other player looks from the other side, so left and right, near and far change places.
    expect(sun.position.distanceTo(white.multiply(new Vector3(-1, 1, -1)))).toBeLessThan(1e-9)
  }
})

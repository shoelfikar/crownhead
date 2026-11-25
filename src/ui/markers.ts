import { CircleGeometry, Group, Mesh, MeshBasicMaterial, RingGeometry } from 'three'
import type { BufferGeometry } from 'three'
import { squareCenter } from './pieces.ts'

export type Marks = {
  readonly selected?: number | undefined
  /** Pieces that may be chosen when not every piece may move. */
  readonly choices?: readonly number[]
  readonly targets?: readonly number[]
  /** Where the last move began and ended. */
  readonly last?: readonly number[]
  readonly focused?: number | undefined
}

const flat = <T extends BufferGeometry>(geometry: T) => geometry.rotateX(-Math.PI / 2)
/** A ring with four sides is a square frame. */
const frame = (inner: number, outer: number) => flat(new RingGeometry(inner, outer, 4).rotateZ(Math.PI / 4))

/** Marks squares on the board. Every kind has its own shape, so color is never the only sign. */
export function createMarkers() {
  const group = new Group()
  const brass = new MeshBasicMaterial({ color: '#ffc14d', toneMapped: false })
  const pale = new MeshBasicMaterial({ color: '#ffe9bd', toneMapped: false, transparent: true, opacity: 0.75 })
  const white = new MeshBasicMaterial({ color: '#ffffff', toneMapped: false })
  const thickRing = flat(new RingGeometry(0.4, 0.49, 64))
  const thinRing = flat(new RingGeometry(0.44, 0.48, 64))
  const dot = flat(new CircleGeometry(0.17, 48))
  const dotRing = flat(new RingGeometry(0.3, 0.34, 64))
  const thinFrame = frame(0.62, 0.665)
  const thickFrame = frame(0.6, 0.7)

  function add(square: number, geometry: BufferGeometry, material: MeshBasicMaterial) {
    const mesh = new Mesh(geometry, material)
    mesh.position.copy(squareCenter(square)).setY(0.012 + group.children.length * 0.0002)
    group.add(mesh)
  }

  return {
    group,
    show({ selected, choices = [], targets = [], last = [], focused }: Marks) {
      group.clear()
      for (const square of last) add(square, thinFrame, pale)
      for (const square of choices) if (square !== selected) add(square, thinRing, brass)
      for (const square of targets) {
        add(square, dot, brass)
        add(square, dotRing, brass)
      }
      if (selected !== undefined) add(selected, thickRing, brass)
      if (focused !== undefined) add(focused, thickFrame, white)
    },
  }
}

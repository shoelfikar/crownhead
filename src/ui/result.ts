import {
  BoxGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, MathUtils, Matrix4, Mesh, MeshStandardMaterial,
  Quaternion, SphereGeometry, TorusGeometry, Vector3,
} from 'three'
import type { DirectionalLight, Scene } from 'three'
import type { Animation } from './pieces.ts'

/** Lets the last piece come to rest before anything else moves. */
const PAUSE_MS = 250

/** The light comes from behind the opponent's left, so shadows fall toward the viewer. */
const DAY = { at: new Vector3(-5, 9, -3), power: 3.2, sky: 0.7, color: new Color('#ffe2bd') }
const EVENING = { at: new Vector3(-6.5, 5.6, -2.5), power: 2.6, sky: 0.36, color: new Color('#ff8a45') }
const SUNSET_MS = 2200

/** Lights the board for a viewer who sits at `angle`, from day (0) to evening (1). */
export function light(scene: Scene, sun: DirectionalLight, angle: number, evening: number) {
  sun.position.lerpVectors(DAY.at, EVENING.at, evening).applyAxisAngle(new Vector3(0, 1, 0), angle)
  sun.intensity = MathUtils.lerp(DAY.power, EVENING.power, evening)
  sun.color.lerpColors(DAY.color, EVENING.color, evening)
  scene.environmentIntensity = MathUtils.lerp(DAY.sky, EVENING.sky, evening)
}

/** For the loser: evening falls. `darken` is told how far it is, from 0 to 1. */
export const sunset = (darken: (evening: number) => void): Animation => (elapsed) => {
  darken(MathUtils.smootherstep(elapsed - PAUSE_MS, 0, SUNSET_MS))
  return elapsed >= PAUSE_MS + SUNSET_MS
}

const POINTS = 7

function createCrown() {
  const brass = new MeshStandardMaterial({ color: '#ffc14d', metalness: 1, roughness: 0.28, side: DoubleSide })
  // An open cylinder, of which every second corner of the upper edge is pulled down.
  const wall = new CylinderGeometry(1.25, 1, 1.1, POINTS * 2, 1, true)
  const corners = wall.getAttribute('position')
  const crown = new Group()
  for (let i = 0; i <= POINTS * 2; i++) {
    if (i % 2 === 1) corners.setY(i, -0.02)
    else if (i < POINTS * 2) {
      const tip = new Mesh(new SphereGeometry(0.13, 16, 12), brass)
      tip.position.fromBufferAttribute(corners, i).y += 0.08
      crown.add(tip)
    }
  }
  wall.computeVertexNormals()
  const rim = new Mesh(new TorusGeometry(1.01, 0.1, 12, 48), brass)
  rim.rotation.x = Math.PI / 2
  rim.position.y = -0.52
  crown.add(new Mesh(wall, brass), rim)
  for (const mesh of crown.children) mesh.castShadow = true
  return crown
}

const CHIPS = 110
const CHIP_COLORS = ['#ffc14d', '#f6e3bd', '#a9653a', '#ffd98a'].map((color) => new Color(color))
const FALL_MS = 900
/** The chips fly just before the crown stops. */
const BURST_MS = 650
const LEAVE_MS = 2100
const END_MS = 2700

const part = (time: number, from: number, to: number) => MathUtils.clamp((time - from) / (to - from), 0, 1)

/** For the winner: a brass crown comes down over the board among flying chips of wood, and rises away again. */
export function createCoronation() {
  const crown = createCrown()
  // Leans back, because the player looks down on it and would see only a ring.
  const leaning = new Group()
  leaning.rotation.x = -0.75
  leaning.add(crown)

  const chips = new InstancedMesh(new BoxGeometry(0.17, 0.035, 0.1), new MeshStandardMaterial({ roughness: 0.45, metalness: 0.1 }), CHIPS)
  chips.castShadow = true
  // They leave the place where they started, which is all that culling knows about.
  chips.frustumCulled = false
  const flights = Array.from({ length: CHIPS }, (_, i) => {
    chips.setColorAt(i, CHIP_COLORS[i % CHIP_COLORS.length]!)
    const direction = Math.random() * Math.PI * 2
    const speed = 1.7 + Math.random() * 4.8
    return {
      x: Math.cos(direction) * speed,
      z: Math.sin(direction) * speed,
      up: 5 + Math.random() * 4.5,
      axis: new Vector3().randomDirection(),
      spin: 6 + Math.random() * 10,
    }
  })

  const group = new Group()
  group.visible = false
  group.add(leaning, chips)
  const matrix = new Matrix4()
  const turn = new Quaternion()
  const place = new Vector3()
  const scale = new Vector3()

  const animation: Animation = (elapsed) => {
    const time = elapsed - PAUSE_MS
    group.visible = time > 0 && time < END_MS
    if (!group.visible) return time >= END_MS
    const away = MathUtils.smootherstep(time, LEAVE_MS, END_MS)
    leaning.position.y = MathUtils.lerp(8, 1.9, 1 - (1 - part(time, 0, FALL_MS)) ** 3) + away * 3
    crown.rotation.set(0, time * 0.0022, Math.sin(time * 0.003) * 0.06)
    crown.scale.setScalar(Math.max(0.001, 1 - away))
    const t = Math.max(0, time - BURST_MS) / 1000
    const fading = 1 - part(time, END_MS - 350, END_MS)
    flights.forEach(({ x, z, up, axis, spin }, i) => {
      const height = 0.6 + up * t - 7.5 * t * t
      // They shrink away as they reach the board.
      const size = t === 0 ? 0 : MathUtils.clamp((height + 0.2) * 2, 0, 1) * fading
      place.set(x * t, Math.max(height, 0), z * t)
      chips.setMatrixAt(i, matrix.compose(place, turn.setFromAxisAngle(axis, spin * t), scale.setScalar(size)))
    })
    chips.instanceMatrix.needsUpdate = true
    return false
  }

  return { group, animation }
}

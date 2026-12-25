import {
  ACESFilmicToneMapping, DirectionalLight, MathUtils, Mesh, PMREMGenerator, PerspectiveCamera, Plane,
  PlaneGeometry, Raycaster, Scene, ShadowMaterial, Spherical, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { BLACK, WHITE } from '../rules/board.ts'
import type { Position, Side } from '../rules/board.ts'
import type { Move } from '../rules/moves.ts'
import { loadModels } from './models.ts'
import { createMarkers } from './markers.ts'
import type { Marks } from './markers.ts'
import { createPieces, nearestSquare } from './pieces.ts'
import type { Animation } from './pieces.ts'
import { createCoronation, light, sunset } from './result.ts'
import type { Sound } from './sound.ts'

const HALF_BOARD = 4.66
const BOARD_BOTTOM = -0.42
const TILT = 0.56
/** On an upright screen the board is as wide as it gets, so look from higher up to make it taller. */
const UPRIGHT_TILT = 0.34
const MAX_TILT = 1.15
const MAX_TURN = 0.8
/** How long the board takes to turn to the other player's side. */
const TURN_MS = 1000
/** Share of the view the board may fill, which leaves a margin around it. */
const FILL = 0.96
/** Moving further than this many pixels turns the board instead of choosing a square. */
const TAP_SLOP = 8

/** Draws the board into a container and keeps it fitted. Draws a frame only when something changed. */
export async function createBoardView(container: HTMLElement, sound: Sound) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.25

  const scene = new Scene()
  const environment = new PMREMGenerator(renderer)
  scene.environment = environment.fromScene(new RoomEnvironment(), 0.04).texture
  environment.dispose()

  const sun = new DirectionalLight()
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.radius = 5
  sun.shadow.normalBias = 0.02
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, far: 25 })

  const table = new Mesh(new PlaneGeometry(40, 40), new ShadowMaterial({ opacity: 0.35 }))
  table.rotation.x = -Math.PI / 2
  table.position.y = BOARD_BOTTOM
  table.receiveShadow = true

  const models = await loadModels()
  const pieces = createPieces(models)
  const markers = createMarkers()
  const coronation = createCoronation()
  scene.add(sun, table, ...models.board, markers.group, pieces.group, coronation.group)

  const camera = new PerspectiveCamera(35, 1, 0.5, 80)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enablePan = false
  controls.enableZoom = false
  controls.maxPolarAngle = MAX_TILT

  let side: Side = WHITE
  let running: { animation: Animation; startedAt: number | null; finish: () => void } | null = null
  /** Apart from `running`, so that a game can start while the board still turns. */
  let turning: { step: Animation; startedAt: number | null } | null = null
  /** What the winner or the loser sees once the last move has ended. */
  let ceremony: { step: Animation; startedAt: number | null } | null = null
  let evening = 0
  /** Where the viewer sits, as an angle around the board. */
  let seat = 0
  let frameRequested = false
  let frames = 0
  let upright: boolean | null = null
  const reducesMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

  function draw(now: number) {
    frameRequested = false
    if (running) {
      running.startedAt ??= now
      if (running.animation(now - running.startedAt)) {
        const { finish } = running
        running = null
        finish()
      } else {
        requestDraw()
      }
    }
    if (turning) {
      turning.startedAt ??= now
      if (turning.step(now - turning.startedAt)) resetCamera()
      else requestDraw()
    }
    if (ceremony && !running) {
      ceremony.startedAt ??= now
      if (ceremony.step(now - ceremony.startedAt)) ceremony = null
      else requestDraw()
    }
    frames++
    renderer.render(scene, camera)
  }

  function requestDraw() {
    if (frameRequested) return
    frameRequested = true
    requestAnimationFrame(draw)
  }

  /** Moves the camera along its line of sight, as close as the whole board allows. */
  function fitCamera() {
    const direction = camera.position.clone().normalize()
    let near = 5
    let far = 60
    while (far - near > 0.01) {
      const distance = (near + far) / 2
      camera.position.copy(direction).multiplyScalar(distance)
      camera.lookAt(0, 0, 0)
      camera.updateMatrixWorld()
      if (boardFits()) far = distance
      else near = distance
    }
    requestDraw()
  }

  const sideAngle = () => (side === BLACK ? Math.PI : 0)

  function placeCamera(tilt: number, turn: number) {
    camera.position.setFromSphericalCoords(1, tilt, turn)
    fitCamera()
    seat = turn
    light(scene, sun, seat, evening)
  }

  /** Puts the camera behind the viewer's side. */
  function resetCamera() {
    const turn = sideAngle()
    turning = null
    controls.enabled = true
    controls.minAzimuthAngle = turn - MAX_TURN
    controls.maxAzimuthAngle = turn + MAX_TURN
    placeCamera(upright ? UPRIGHT_TILT : TILT, turn)
  }

  function boardFits() {
    return [-HALF_BOARD, HALF_BOARD].every((x) =>
      [-HALF_BOARD, HALF_BOARD].every((z) =>
        [0, BOARD_BOTTOM].every((y) => {
          const corner = new Vector3(x, y, z).project(camera)
          return Math.max(Math.abs(corner.x), Math.abs(corner.y)) < FILL
        }),
      ),
    )
  }

  function resize() {
    const { clientWidth, clientHeight } = container
    if (clientWidth === 0 || clientHeight === 0) return
    renderer.setSize(clientWidth, clientHeight)
    camera.aspect = clientWidth / clientHeight
    camera.updateProjectionMatrix()
    const turned = upright !== camera.aspect < 1
    upright = camera.aspect < 1
    // Text above or below the board may change its height; that must not undo the player's view.
    if (turned) resetCamera()
    else fitCamera()
  }

  /** The square under a point of the page. A tall king counts as its own square, not the one it hides. */
  function squareUnder({ clientX, clientY }: MouseEvent): number | null {
    const { left, top, width, height } = renderer.domElement.getBoundingClientRect()
    const raycaster = new Raycaster()
    const point = new Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2)
    raycaster.setFromCamera(point, camera)
    let piece = raycaster.intersectObject(pieces.group)[0]?.object
    while (piece && piece.parent !== pieces.group) piece = piece.parent!
    const surface = raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0)), new Vector3())
    const place = piece?.position ?? surface
    return place && nearestSquare(place)
  }

  controls.addEventListener('change', fitCamera)
  const resizing = new ResizeObserver(resize)
  resizing.observe(container)
  container.append(renderer.domElement)
  resize()

  // Phones take the graphics memory back from pages in the background. The game itself is saved,
  // so starting over is the simplest way to get every texture back.
  renderer.domElement.addEventListener('webglcontextrestored', () => location.reload())

  const pressed = new Vector2()
  renderer.domElement.addEventListener('pointerdown', ({ clientX, clientY }) => pressed.set(clientX, clientY))

  return {
    resetCamera,
    /** Calls back with the square that was tapped or clicked, but not when the board was turned. */
    onTap(callback: (square: number) => void) {
      renderer.domElement.addEventListener('click', (event) => {
        if (pressed.distanceTo(new Vector2(event.clientX, event.clientY)) > TAP_SLOP) return
        const square = squareUnder(event)
        if (square !== null) callback(square)
      })
    },
    mark(marks: Marks) {
      markers.show(marks)
      requestDraw()
    },
    /** Shows a position at once, seen from the given side. */
    show(position: Position, from: Side) {
      const turned = from !== side
      // A move still being animated belongs to the old position.
      if (running) sound.hush()
      running?.finish()
      running = ceremony = null
      coronation.group.visible = false
      evening = 0
      light(scene, sun, seat, evening)
      side = from
      pieces.faceViewer(from)
      pieces.show(position)
      if (turned) resetCamera()
      requestDraw()
    },
    /** Turns the board, from however it lies now, until the given side is nearest. */
    turnTo(to: Side) {
      if (to === side) return
      side = to
      pieces.faceViewer(to)
      if (reducesMotion()) return resetCamera()
      const { phi, theta } = new Spherical().setFromVector3(camera.position)
      const tilt = upright ? UPRIGHT_TILT : TILT
      // The short way round.
      const angle = Math.atan2(Math.sin(sideAngle() - theta), Math.cos(sideAngle() - theta))
      const step: Animation = (elapsed) => {
        const progress = MathUtils.smootherstep(elapsed, 0, TURN_MS)
        placeCamera(MathUtils.lerp(phi, tilt, progress), theta + angle * progress)
        return elapsed >= TURN_MS
      }
      controls.enabled = false
      turning = { step, startedAt: null }
      requestDraw()
    },
    /** Animates a legal move, or one jump of it, on the position now shown. Resolves when it has ended. */
    play(position: Position, move: Move, onlyLeg?: number): Promise<void> {
      const moving = pieces.animate(position, move, onlyLeg)
      const reduced = reducesMotion()
      let heard = false
      const animation: Animation = (elapsed) => {
        if (!heard) sound.land(reduced ? [0] : moving.landings, moving.jumps)
        heard = true
        return moving(reduced ? Infinity : elapsed)
      }
      return new Promise((resolve) => {
        running = { animation, startedAt: null, finish: resolve }
        requestDraw()
      })
    },
    /** Celebrates a win or mourns a loss, as soon as the last move has ended. The next `show` clears it away. */
    finish(won: boolean) {
      coronation.group.rotation.y = sideAngle()
      const animation = won
        ? coronation.animation
        : sunset((darkness) => {
            evening = darkness
            light(scene, sun, seat, evening)
          })
      ceremony = { step: reducesMotion() ? () => animation(Infinity) : animation, startedAt: null }
      requestDraw()
    },
    /** How many frames were drawn so far. */
    frameCount: () => frames,
  }
}

export type BoardView = Awaited<ReturnType<typeof createBoardView>>

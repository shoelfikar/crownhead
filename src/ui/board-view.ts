import {
  ACESFilmicToneMapping, DirectionalLight, Mesh, PMREMGenerator, PerspectiveCamera,
  PlaneGeometry, Scene, ShadowMaterial, Vector3, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { BLACK, WHITE } from '../rules/board.ts'
import type { Position, Side } from '../rules/board.ts'
import type { Move } from '../rules/moves.ts'
import { loadModels } from './models.ts'
import { createPieces } from './pieces.ts'
import type { Animation } from './pieces.ts'

const HALF_BOARD = 4.66
const TILT = 0.62
const MAX_TILT = 1.15
const MAX_TURN = 0.8
/** Share of the view the board may fill, which leaves a margin around it. */
const FILL = 0.95

/** Draws the board into a container and keeps it fitted. Draws a frame only when something changed. */
export async function createBoardView(container: HTMLElement) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.25

  const scene = new Scene()
  const environment = new PMREMGenerator(renderer)
  scene.environment = environment.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.7
  environment.dispose()

  const sun = new DirectionalLight('#ffe2bd', 3.2)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.radius = 5
  sun.shadow.normalBias = 0.02
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, far: 25 })

  const table = new Mesh(new PlaneGeometry(40, 40), new ShadowMaterial({ opacity: 0.35 }))
  table.rotation.x = -Math.PI / 2
  table.position.y = -0.42
  table.receiveShadow = true

  const models = await loadModels()
  const pieces = createPieces(models)
  scene.add(sun, table, ...models.board, pieces.group)

  const camera = new PerspectiveCamera(35, 1, 0.5, 80)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enablePan = false
  controls.enableZoom = false
  controls.maxPolarAngle = MAX_TILT

  let side: Side = WHITE
  let running: { animation: Animation; startedAt: number | null; finish: () => void } | null = null
  let frameRequested = false
  let frames = 0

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

  /** Puts the camera behind the viewer's side. */
  function resetCamera() {
    const turn = side === BLACK ? Math.PI : 0
    controls.minAzimuthAngle = turn - MAX_TURN
    controls.maxAzimuthAngle = turn + MAX_TURN
    camera.position.setFromSphericalCoords(1, TILT, turn)
    fitCamera()
    // The light comes from behind the opponent's left, so shadows fall toward the viewer.
    sun.position.set(-5, 9, -3).applyAxisAngle(new Vector3(0, 1, 0), turn)
  }

  function boardFits() {
    return [-HALF_BOARD, HALF_BOARD].every((x) =>
      [-HALF_BOARD, HALF_BOARD].every((z) => {
        const corner = new Vector3(x, 0, z).project(camera)
        return Math.max(Math.abs(corner.x), Math.abs(corner.y)) < FILL
      }),
    )
  }

  function resize() {
    const { clientWidth, clientHeight } = container
    if (clientWidth === 0 || clientHeight === 0) return
    renderer.setSize(clientWidth, clientHeight)
    camera.aspect = clientWidth / clientHeight
    camera.updateProjectionMatrix()
    resetCamera()
  }

  controls.addEventListener('change', fitCamera)
  const resizing = new ResizeObserver(resize)
  resizing.observe(container)
  container.append(renderer.domElement)
  resize()

  return {
    resetCamera,
    /** Shows a position at once, seen from the given side. */
    show(position: Position, from: Side) {
      const turned = from !== side
      // A move still being animated belongs to the old position.
      running?.finish()
      running = null
      side = from
      pieces.faceViewer(from)
      pieces.show(position)
      if (turned) resetCamera()
      requestDraw()
    },
    /** Animates a move from `legalMoves` on the position now shown. Resolves when it has ended. */
    play(position: Position, move: Move): Promise<void> {
      const animation = pieces.animate(position, move)
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
      return new Promise((resolve) => {
        running = { animation: reduced ? () => animation(Infinity) : animation, startedAt: null, finish: resolve }
        requestDraw()
      })
    },
    /** How many frames were drawn so far. */
    frameCount: () => frames,
  }
}

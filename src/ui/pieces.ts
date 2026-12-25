import { Group, MathUtils, Mesh, Vector3 } from 'three'
import { BLACK, SQUARES, colOf, rowOf } from '../rules/board.ts'
import type { Piece, Position, Side } from '../rules/board.ts'
import { applyMove, isKing } from '../rules/moves.ts'
import type { Move } from '../rules/moves.ts'

export type PieceModels = { readonly light: Mesh; readonly dark: Mesh; readonly lightCrown: Mesh; readonly darkCrown: Mesh }
/** Moves the pieces to where they belong after some milliseconds. Returns true once it has ended. */
export type Animation = (elapsed: number) => boolean
/** Also tells after how many milliseconds the piece touches the board, once for every jump. */
export type MoveAnimation = Animation & { readonly landings: readonly number[]; readonly jumps: boolean }

const PIECE_HEIGHT = 0.2
const LEG_MS = 240
const LEG_MS_PER_SQUARE = 45
const REMOVE_MS = 220
const CROWN_MS = 320
const JUMP_HEIGHT = 0.55
const SLIDE_HEIGHT = 0.08

/** Where a square's center is in the 3D scene: White sits at positive z, one unit is one square. */
export const squareCenter = (square: number) => new Vector3(colOf(square) - 3.5, 0, 3.5 - rowOf(square))

/** The playable square closest to a point on the board, or null outside the board. */
export function nearestSquare({ x, z }: Vector3): number | null {
  if (Math.max(Math.abs(x), Math.abs(z)) > 4) return null
  let nearest = 0
  for (let square = 1; square < SQUARES; square++) {
    const { x: x1, z: z1 } = squareCenter(square)
    const { x: x0, z: z0 } = squareCenter(nearest)
    if (Math.hypot(x1 - x, z1 - z) < Math.hypot(x0 - x, z0 - z)) nearest = square
  }
  return nearest
}

const smooth = (t: number) => MathUtils.smootherstep(t, 0, 1)

export function createPieces(models: PieceModels) {
  const group = new Group()
  const bySquare = new Map<number, Group>()
  let viewer: Side = 1

  function addCrown(piece: Group, side: number) {
    const crown = new Group()
    crown.name = 'crown'
    const upper = (side > 0 ? models.light : models.dark).clone()
    upper.rotation.y = 1.3
    const emblem = (side > 0 ? models.lightCrown : models.darkCrown).clone()
    // The emblem has to read upright from where the player sits.
    emblem.rotation.y = viewer === BLACK ? Math.PI : 0
    crown.add(upper, emblem)
    crown.position.y = PIECE_HEIGHT
    piece.add(crown)
    return crown
  }

  function add(square: number, piece: Piece) {
    const object = new Group()
    const base = (piece > 0 ? models.light : models.dark).clone()
    // Turn each piece differently, so the same wood grain does not repeat across the board.
    base.rotation.y = square * 2.4
    object.add(base)
    if (isKing(piece)) addCrown(object, piece)
    object.position.copy(squareCenter(square))
    group.add(object)
    bySquare.set(square, object)
  }

  function show({ board }: Position) {
    group.clear()
    bySquare.clear()
    board.forEach((piece, square) => piece !== 0 && add(square, piece))
  }

  /**
   * Plays a legal move on the position now shown: every jump, then removals, then crowning. To play
   * one jump at a time, pass its index in the path; removals and crowning wait for the last one.
   */
  function animate(position: Position, move: Move, onlyLeg?: number): MoveAnimation {
    const moving = bySquare.get(move.from)!
    const last = onlyLeg === undefined || onlyLeg === move.path.length - 1
    const captured = last ? move.captured.map((square) => bySquare.get(square)!) : []
    const lift = move.captured.length > 0 ? JUMP_HEIGHT : SLIDE_HEIGHT
    const squares = [move.from, ...move.path]
    const first = onlyLeg ?? 0
    let time = 0
    const legs = squares.slice(first + 1, last ? undefined : first + 2).map((square, i) => {
      const from = squareCenter(squares[first + i]!)
      const to = squareCenter(square)
      const start = time
      time += LEG_MS + LEG_MS_PER_SQUARE * Math.abs(to.x - from.x)
      return { from, to, start, end: time }
    })
    const removeStart = time
    const removeEnd = captured.length > 0 ? removeStart + REMOVE_MS : removeStart
    const after = applyMove(position, move).board[move.to]!
    const crowned = last && after !== position.board[move.from]
    const end = crowned ? removeEnd + CROWN_MS : removeEnd
    let crown: Group | undefined
    let ended = false

    const step: Animation = (elapsed) => {
      if (ended) return true
      const leg = legs.find((candidate) => elapsed < candidate.end) ?? legs.at(-1)!
      const t = MathUtils.clamp((elapsed - leg.start) / (leg.end - leg.start), 0, 1)
      moving.position.lerpVectors(leg.from, leg.to, smooth(t))
      moving.position.y = Math.sin(t * Math.PI) * lift

      if (elapsed >= removeStart) {
        const gone = smooth(MathUtils.clamp((elapsed - removeStart) / REMOVE_MS, 0, 1))
        for (const piece of captured) {
          piece.position.y = gone * 0.5
          piece.scale.setScalar(Math.max(1 - gone, 0.001))
        }
      }
      if (crowned && elapsed >= removeEnd) {
        crown ??= addCrown(moving, after)
        const fall = MathUtils.clamp((elapsed - removeEnd) / CROWN_MS, 0, 1)
        crown.position.y = PIECE_HEIGHT + (1 - fall * fall) * 1.2
      }
      if (elapsed < end) return false
      ended = true
      if (!last) return true

      for (const piece of captured) group.remove(piece)
      for (const square of move.captured) bySquare.delete(square)
      bySquare.delete(move.from)
      bySquare.set(move.to, moving)
      return true
    }
    return Object.assign(step, { landings: legs.map((leg) => leg.end), jumps: move.captured.length > 0 })
  }

  return {
    group,
    show,
    animate,
    /** Call before `show`: crowns face the player who looks at the board. */
    faceViewer: (side: Side) => {
      viewer = side
    },
  }
}

import { Group, Mesh, Vector3 } from 'three'
import { BLACK, colOf, rowOf } from '../rules/board.ts'
import type { Piece, Position, Side } from '../rules/board.ts'
import { isKing } from '../rules/moves.ts'

export type PieceModels = { readonly light: Mesh; readonly dark: Mesh; readonly lightCrown: Mesh; readonly darkCrown: Mesh }

const PIECE_HEIGHT = 0.2

/** Where a square's center is in the 3D scene: White sits at positive z, one unit is one square. */
export const squareCenter = (square: number) => new Vector3(colOf(square) - 3.5, 0, 3.5 - rowOf(square))

export function createPieces(models: PieceModels) {
  const group = new Group()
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
  }

  function show({ board }: Position) {
    group.clear()
    board.forEach((piece, square) => piece !== 0 && add(square, piece))
  }

  return {
    group,
    show,
    /** Call before `show`: crowns face the player who looks at the board. */
    faceViewer: (side: Side) => {
      viewer = side
    },
  }
}

import { Mesh, Vector3 } from 'three'
import type { Object3D } from 'three'
import { expect, test } from 'vitest'
import type { Piece } from '../rules/board.ts'
import { SQUARES } from '../rules/board.ts'
import { parsePosition } from '../rules/notation.ts'
import { createPieces, squareCenter } from './pieces.ts'

const model = (name: string) => Object.assign(new Mesh(), { name })
const create = () =>
  createPieces({ light: model('light'), dark: model('dark'), lightCrown: model('lightCrown'), darkCrown: model('darkCrown') })

/** Reads the board back from what is really in the scene. */
function seen(group: Object3D): Piece[] {
  const board: Piece[] = Array(SQUARES).fill(0)
  for (const object of group.children) {
    const square = board.findIndex((_, i) => squareCenter(i).distanceTo(object.position) < 1e-6)
    expect(square).toBeGreaterThanOrEqual(0)
    expect(board[square]).toBe(0)
    expect(object.scale).toEqual(new Vector3(1, 1, 1))
    const size = object.getObjectByName('crown') ? 2 : 1
    board[square] = (object.children[0]!.name === 'light' ? size : -size) as Piece
  }
  return board
}

test('shows men and kings on their squares', () => {
  const pieces = create()
  const position = parsePosition('W:WKc1,Ke1,b4,g3,d6:BKb8,Kf8,c7,e5,f6,g5')
  pieces.show(position)
  expect(seen(pieces.group)).toEqual(position.board)
})

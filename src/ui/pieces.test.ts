import { Mesh, Vector3 } from 'three'
import type { Object3D } from 'three'
import { expect, test } from 'vitest'
import type { Piece, Position } from '../rules/board.ts'
import { SQUARES, startPosition } from '../rules/board.ts'
import { applyMove, legalMoves } from '../rules/moves.ts'
import { parsePosition } from '../rules/notation.ts'
import { createPieces, nearestSquare, squareCenter } from './pieces.ts'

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

test('always ends an animated move where the rules say', () => {
  const pieces = create()
  let kinds = 0
  for (let game = 0; game < 40; game++) {
    let position: Position = startPosition()
    pieces.show(position)
    for (let ply = 0; ply < 150; ply++) {
      const moves = legalMoves(position)
      if (moves.length === 0) break
      const move = moves[(game * 31 + ply * 17) % moves.length]!
      if (move.captured.length > 1) kinds |= 1
      const step = pieces.animate(position, move)
      for (let time = 0; !step(time); time += 97) expect(time).toBeLessThan(10_000)
      position = applyMove(position, move)
      if (position.board.some((piece) => Math.abs(piece) === 2)) kinds |= 2
      expect(seen(pieces.group)).toEqual(position.board)
    }
  }
  // Without long captures and crownings this test would prove little.
  expect(kinds).toBe(3)
})

test('keeps captured pieces in view until the last jump', () => {
  const pieces = create()
  const position = parsePosition('W:Wa1:Bb2,d4,h6')
  pieces.show(position)
  const step = pieces.animate(position, legalMoves(position)[0]!)
  step(500)
  expect(pieces.group.children).toHaveLength(4)
  step(Infinity)
  expect(pieces.group.children).toHaveLength(2)
})

test('plays a capture one jump at a time', () => {
  const pieces = create()
  const position = parsePosition('W:Wa1:Bb2,d4,h6')
  pieces.show(position)
  const move = legalMoves(position)[0]!
  expect(move.path).toHaveLength(2)
  pieces.animate(position, move, 0)(Infinity)
  expect(pieces.group.children).toHaveLength(4)
  pieces.animate(position, move, 1)(Infinity)
  expect(seen(pieces.group)).toEqual(applyMove(position, move).board)
})

test('tells when the piece touches the board, once for every jump', () => {
  const pieces = create()
  const position = parsePosition('W:Wa1:Bb2,d4,h6')
  const move = legalMoves(position)[0]!
  for (const onlyLeg of [undefined, 0, 1]) {
    pieces.show(position)
    const piece = pieces.group.children.find(({ position: at }) => at.distanceTo(squareCenter(move.from)) < 1e-6)!
    const step = pieces.animate(position, move, onlyLeg)
    const squares = onlyLeg === undefined ? move.path : [move.path[onlyLeg]!]
    expect(step.landings).toHaveLength(squares.length)
    expect(step.jumps).toBe(true)
    step.landings.forEach((time, i) => {
      step(time)
      expect(piece.position.distanceTo(squareCenter(squares[i]!))).toBeLessThan(1e-6)
    })
  }
})

test('finds the square nearest to a tap, also from a light square', () => {
  for (let square = 0; square < SQUARES; square++) {
    const center = squareCenter(square)
    expect(nearestSquare(center)).toBe(square)
    expect(nearestSquare(center.clone().add(new Vector3(0.45, 0, 0.45)))).toBe(square)
    if (center.x > -3 && center.x < 3) expect(nearestSquare(center.clone().add(new Vector3(0.7, 0, 0)))).toBe(square)
  }
  expect(nearestSquare(new Vector3(4.2, 0, 0))).toBeNull()
})

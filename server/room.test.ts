import { expect, test } from 'vitest'
import { createComputer } from '../src/ai/levels.ts'
import { BLACK, WHITE } from '../src/rules/board.ts'
import type { Side } from '../src/rules/board.ts'
import { legalPaths } from '../src/rules/moves.ts'
import { moveText, replay } from '../src/rules/record.ts'
import { playedPastDraw, seededRandom } from '../tools/arena.ts'
import * as rooms from './room.ts'

const computer = createComputer('medium', seededRandom(1))
const [A, B, C] = ['a', 'b', 'c'].map((letter) => letter.repeat(32)) as [string, string, string]

/** A room in which A is white and B is black. */
function fullRoom() {
  const room = rooms.createRoom(0)
  expect(rooms.join(room, A, 0, () => 0)).toBe(WHITE)
  expect(rooms.join(room, B, 0, () => 0)).toBe(BLACK)
  return room
}
const play = (room: rooms.Room, side: Side, move: string, turn = room.moves.length, round = room.round) =>
  rooms.move(room, side, { round, turn, move })

test('draws the colors, keeps seats for their owners, and turns a third player away', () => {
  const sides = [0, 0.99].map((value) => rooms.join(rooms.createRoom(0), A, 0, () => value))
  expect(sides).toEqual([WHITE, BLACK])
  const room = fullRoom()
  expect(rooms.join(room, C, 0, () => 0)).toBeNull()
  expect(rooms.join(room, B, 0, () => 0)).toBe(BLACK)
  expect(rooms.sideOf(room, C)).toBeNull()
})

test('accepts only a legal move, in turn, once', () => {
  const room = fullRoom()
  const refused = [
    play(room, BLACK, 'b6-a5'), play(room, WHITE, 'c3-e5'), play(room, WHITE, 'b6-a5'), play(room, WHITE, ''),
    play(room, WHITE, 'c3-d4', 1), play(room, WHITE, 'c3-d4', 0, 1),
  ]
  expect(refused).toEqual(refused.map(() => false))
  expect(room.moves).toEqual([])
  expect(play(room, WHITE, 'c3-d4', 0)).toBe(true)
  expect(play(room, WHITE, 'c3-d4', 0)).toBe(false)
  expect(play(room, WHITE, 'd4-c5')).toBe(false)
  expect(room.moves).toEqual(['c3-d4'])
})

test('does not start before both players are there', () => {
  const room = rooms.createRoom(0)
  rooms.join(room, A, 0, () => 0)
  expect(play(room, WHITE, 'c3-d4')).toBe(false)
  expect(rooms.stateFor(room, WHITE, 0).opponent).toBe('expected')
  expect(rooms.resign(room, WHITE, 0)).toBe(false)
})

test('waits for the one who shared the link, however long they are in another app', () => {
  const room = rooms.createRoom(0)
  rooms.join(room, A, 0, () => 0)
  rooms.leave(room, WHITE, 1000)
  rooms.join(room, B, 60_000, () => 0)
  expect(rooms.stateFor(room, BLACK, 90_000).opponent).toBe('coming')
  expect(rooms.helpIfNeeded(room, 90_000, computer)).toBe(false)
  rooms.join(room, A, 100_000, () => 0)
  expect(rooms.stateFor(room, BLACK, 100_000).opponent).toBe('here')
  expect(play(room, WHITE, 'c3-d4')).toBe(true)
})

test('lets the computer step in after 15 seconds, and only while the player is gone', () => {
  const room = fullRoom()
  play(room, WHITE, 'c3-d4')
  rooms.leave(room, BLACK, 1000)
  expect(rooms.helpIfNeeded(room, 15_999, computer)).toBe(false)
  expect(rooms.stateFor(room, WHITE, 15_999).opponent).toBe('away')
  expect(rooms.stateFor(room, WHITE, 16_000).opponent).toBe('replaced')
  expect(rooms.helpIfNeeded(room, 16_000, computer)).toBe(true)
  expect(room.moves).toHaveLength(2)
  expect(room.helped).toEqual([BLACK])
  // It never plays for the one who is there.
  expect(rooms.helpIfNeeded(room, 99_000, computer)).toBe(false)

  rooms.join(room, B, 100_000, () => 0)
  const reply = legalPaths(replay(room.moves)!.game.position)[0]!
  expect(play(room, WHITE, moveText(reply))).toBe(true)
  expect(rooms.helpIfNeeded(room, 200_000, computer)).toBe(false)
  expect(rooms.stateFor(room, WHITE, 200_000)).toMatchObject({ opponent: 'here', helped: [BLACK] })
})

test('pauses while both are gone, and gives the second to return a fresh 15 seconds', () => {
  const room = fullRoom()
  rooms.leave(room, WHITE, 0)
  rooms.leave(room, BLACK, 5000)
  expect(rooms.helpIfNeeded(room, 1_000_000, computer)).toBe(false)
  expect(rooms.emptySince(room)).toBe(5000)
  rooms.join(room, B, 1_000_000, () => 0)
  expect(rooms.emptySince(room)).toBeNull()
  expect(rooms.helpIfNeeded(room, 1_014_999, computer)).toBe(false)
  expect(rooms.helpIfNeeded(room, 1_015_000, computer)).toBe(true)
})

test('ends by resigning, then swaps the colors when both want another game', () => {
  const room = fullRoom()
  expect(rooms.playAgain(room, WHITE, 0)).toBe(false)
  expect(rooms.resign(room, WHITE, 0)).toBe(true)
  expect(room.ending).toEqual({ winner: BLACK, reason: 'resigned' })
  expect(play(room, WHITE, 'c3-d4')).toBe(false)
  expect(rooms.playAgain(room, WHITE, 0)).toBe(true)
  expect(rooms.playAgain(room, WHITE, 0)).toBe(false)
  expect(room.round).toBe(0)
  expect(rooms.playAgain(room, BLACK, 0)).toBe(true)
  expect(room).toMatchObject({ round: 1, moves: [], ending: null, again: [] })
  expect(rooms.sideOf(room, A)).toBe(BLACK)
  // A late message about the game before must not end this one.
  expect(rooms.resign(room, WHITE, 0)).toBe(false)
})

test('plays whole games with the computer in both seats, always as the rules allow', () => {
  for (let seed = 0; seed < 10; seed++) {
    const random = seededRandom(seed)
    const room = fullRoom()
    rooms.leave(room, BLACK, 0)
    while (room.ending === null) {
      const paths = legalPaths(replay(room.moves)!.game.position)
      if (rooms.turnOf(room) === WHITE) play(room, WHITE, moveText(paths[Math.floor(random() * paths.length)]!))
      else rooms.helpIfNeeded(room, 20_000, computer)
    }
    expect(replay(room.moves)).not.toBeNull()
  }
})

test('ends a stored game that the rules by now call a draw, as soon as someone returns', () => {
  const room = fullRoom()
  rooms.leave(room, WHITE, 0)
  rooms.leave(room, BLACK, 0)
  room.moves = playedPastDraw(1)
  expect(rooms.join(room, A, 1, () => 0)).toBe(WHITE)
  expect(room.ending?.winner).toBeNull()
  // Both can go on to another game.
  rooms.join(room, B, 2, () => 0)
  expect(rooms.playAgain(room, WHITE, 0) && rooms.playAgain(room, BLACK, 0)).toBe(true)
  expect(rooms.isRunning(room)).toBe(true)
})

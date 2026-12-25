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
function fullRoom(timer: number | null = null) {
  const room = rooms.createRoom(0, timer)
  expect(rooms.join(room, A, 0, () => 0)).toBe(WHITE)
  expect(rooms.join(room, B, 0, () => 0)).toBe(BLACK)
  return room
}
const play = (room: rooms.Room, side: Side, move: string, turn = room.moves.length, round = room.round, now = 0) =>
  rooms.move(room, side, { round, turn, move }, now)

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
  expect(rooms.playAgain(room, WHITE, 0, 0)).toBe(false)
  expect(rooms.resign(room, WHITE, 0)).toBe(true)
  expect(room.ending).toEqual({ winner: BLACK, reason: 'resigned' })
  expect(play(room, WHITE, 'c3-d4')).toBe(false)
  expect(rooms.playAgain(room, WHITE, 0, 0)).toBe(true)
  expect(rooms.playAgain(room, WHITE, 0, 0)).toBe(false)
  expect(room.round).toBe(0)
  expect(rooms.playAgain(room, BLACK, 0, 0)).toBe(true)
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
  expect(rooms.playAgain(room, WHITE, 0, 0) && rooms.playAgain(room, BLACK, 0, 0)).toBe(true)
  expect(rooms.isRunning(room)).toBe(true)
})

/** What is left of the turn, as White is told. */
const left = (room: rooms.Room, now: number) => rooms.stateFor(room, WHITE, now).left
const isLegal = (moves: readonly string[]) => replay(moves) !== null

test('plays one random legal move when time is up, and not a moment sooner', () => {
  const seen = new Set<string>()
  for (const value of [0, 0.3, 0.6, 0.999]) {
    const room = fullRoom(30_000)
    expect(left(room, 10_000)).toBe(20_000)
    expect(rooms.playIfLate(room, 30_999, () => value)).toBe(false)
    expect(left(room, 30_999)).toBe(0)
    expect(rooms.playIfLate(room, 31_000, () => value)).toBe(true)
    expect(rooms.playIfLate(room, 31_000, () => value)).toBe(false)
    expect(room.moves).toHaveLength(1)
    expect(isLegal(room.moves)).toBe(true)
    // The next player gets a full turn, and nobody counts as helped by the computer.
    expect(rooms.stateFor(room, BLACK, 31_000)).toMatchObject({ left: 30_000, late: 0, helped: [] })
    seen.add(room.moves[0]!)
  }
  expect(seen.size).toBeGreaterThan(2)
})

test('accepts a move until the last moment, and gives the next player a full turn', () => {
  const room = fullRoom(30_000)
  expect(play(room, WHITE, 'c3-d4', 0, 0, 30_999)).toBe(true)
  expect(room.late).toBeNull()
  expect(left(room, 30_999)).toBe(30_000)
  // The move that comes too late was meant for a turn that is over.
  expect(rooms.playIfLate(room, 61_999, () => 0)).toBe(true)
  expect(play(room, BLACK, 'b6-a5', 1, 0, 61_999)).toBe(false)
  expect(room.moves).toHaveLength(2)
})

test('keeps the clock running for one who is gone, and lets the computer play after 15 seconds', () => {
  const room = fullRoom(30_000)
  rooms.leave(room, WHITE, 5000)
  rooms.join(room, A, 12_000, () => 0)
  // Coming back does not give any time back.
  expect(left(room, 12_000)).toBe(18_000)
  rooms.leave(room, WHITE, 13_000)
  expect(rooms.playIfLate(room, 28_000, () => 0) || rooms.helpIfNeeded(room, 27_999, computer)).toBe(false)
  expect(rooms.helpIfNeeded(room, 28_000, computer)).toBe(true)
  expect(room).toMatchObject({ helped: [WHITE], late: null, turnEnds: 58_000 })
  // Time may also run out before the computer steps in.
  const other = fullRoom(30_000)
  rooms.leave(other, WHITE, 25_000)
  expect(rooms.playIfLate(other, 31_000, () => 0)).toBe(true)
  expect(other).toMatchObject({ helped: [], late: 0 })
})

test('leaves the move to the computer when both would be due', () => {
  const room = fullRoom(30_000)
  rooms.leave(room, WHITE, 0)
  expect(rooms.playIfLate(room, 40_000, () => 0)).toBe(false)
  expect(rooms.helpIfNeeded(room, 40_000, computer)).toBe(true)
})

test('stops the clock while both are gone, and starts the turn again after that', () => {
  const room = fullRoom(30_000)
  rooms.leave(room, WHITE, 10_000)
  rooms.leave(room, BLACK, 11_000)
  expect(rooms.lateAt(room)).toBeNull()
  expect(rooms.playIfLate(room, 1_000_000, () => 0)).toBe(false)
  rooms.join(room, A, 1_000_000, () => 0)
  expect(left(room, 1_000_000)).toBe(30_000)
  rooms.join(room, B, 1_010_000, () => 0)
  expect(left(room, 1_010_000)).toBe(20_000)
})

test('starts the clock with the game, stops it at the end, and starts it for the next', () => {
  const room = rooms.createRoom(0, 30_000)
  rooms.join(room, A, 0, () => 0)
  expect(rooms.lateAt(room)).toBeNull()
  rooms.join(room, B, 90_000, () => 0)
  expect(left(room, 90_000)).toBe(30_000)
  rooms.resign(room, WHITE, 0)
  expect(left(room, 90_000)).toBeNull()
  expect(rooms.playIfLate(room, 1_000_000, () => 0)).toBe(false)
  room.late = 3
  rooms.playAgain(room, WHITE, 0, 1_000_000)
  rooms.playAgain(room, BLACK, 0, 1_000_000)
  expect(rooms.stateFor(room, WHITE, 1_000_000)).toMatchObject({ timer: 30_000, left: 30_000, late: null, moves: [] })
})

test('never limits a room without a timer, nor one that was stored before there was any', () => {
  const old = fullRoom()
  for (const name of ['timer', 'turnEnds', 'late'] as const) delete old[name]
  for (const room of [fullRoom(), old]) {
    play(room, WHITE, 'c3-d4')
    rooms.leave(room, WHITE, 0)
    rooms.join(room, A, 1, () => 0)
    expect(rooms.playIfLate(room, 1e12, () => 0)).toBe(false)
    expect(rooms.stateFor(room, WHITE, 1e12)).toMatchObject({ timer: null, left: null, late: null })
  }
})

test('plays whole games when nobody moves in time, one legal move a turn', () => {
  for (let seed = 0; seed < 5; seed++) {
    const random = seededRandom(seed)
    const room = fullRoom(30_000)
    let now = 0
    for (let turn = 1; room.ending === null; turn++) {
      now += 31_000
      expect(rooms.playIfLate(room, now, random)).toBe(true)
      expect(room.moves).toHaveLength(turn)
    }
    expect(isLegal(room.moves)).toBe(true)
  }
})

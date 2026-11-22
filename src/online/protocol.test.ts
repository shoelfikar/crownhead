import { expect, test } from 'vitest'
import { isRoomId, isToken, parseClientMessage, randomHex } from './protocol.ts'

test('reads every kind of message and drops what does not belong', () => {
  const token = randomHex(16)
  for (const message of [
    { type: 'join', token },
    { type: 'move', round: 0, turn: 3, move: 'c3-d4' },
    { type: 'resign', round: 1 },
    { type: 'again', round: 1 },
  ]) {
    expect(parseClientMessage(JSON.stringify({ ...message, extra: 1 }))).toEqual(message)
  }
})

test('refuses damaged, wrong, and oversized messages', () => {
  const move = { type: 'move', round: 0, turn: 0, move: 'c3-d4' }
  for (const raw of [
    '', '{', 'null', '[]', '7', '"move"', '{}', new ArrayBuffer(8), undefined,
    ...[
      { type: 'join' }, { type: 'join', token: 'short' }, { type: 'cheat', round: 0 },
      { ...move, turn: -1 }, { ...move, turn: 0.5 }, { ...move, turn: '0' }, { ...move, round: null }, { ...move, move: 5 },
      { ...move, move: 'c3-'.repeat(200) },
    ].map((data) => JSON.stringify(data)),
  ]) {
    expect(parseClientMessage(raw), String(raw)).toBeNull()
  }
})

test('makes ids that pass its own checks and do not repeat', () => {
  expect(isToken(randomHex(16)) && isRoomId(randomHex(12))).toBe(true)
  expect(isRoomId('../admin')).toBe(false)
  expect(new Set(Array.from({ length: 1000 }, () => randomHex(12))).size).toBe(1000)
})

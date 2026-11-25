import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { CLOSED, randomHex } from '../src/online/protocol.ts'
import { legalPaths } from '../src/rules/moves.ts'
import { moveText, replay } from '../src/rules/record.ts'
import { Client, otherAddress, pair } from './client.ts'

const LONG = 45_000

test('passes legal moves on and refuses everything else', async ({ baseURL }) => {
  const { white, black } = await pair(baseURL!)
  white.move('c3-e5')
  black.move('b6-a5')
  white.send({ type: 'move', round: 0, turn: 0, move: 'c3-d4' })
  white.send({ type: 'move', round: 0, turn: 0, move: 'e3-f4' })
  await black.until(({ moves }) => moves.length > 0)
  black.move('b6-a5')
  const last = await white.until(({ moves }) => moves.length === 2)
  expect(last.moves).toEqual(['c3-d4', 'b6-a5'])
  expect((await black.until(({ moves }) => moves.length === 2)).moves).toEqual(last.moves)
})

test('stops one address from opening room after room', async ({ baseURL }) => {
  const headers = otherAddress()
  const open = () => fetch(`${baseURL}/api/rooms`, { method: 'POST', headers })
  const codes = []
  for (let i = 0; i < 21; i++) codes.push((await open()).status)
  expect(codes).toEqual([...Array(20).fill(201), 429])
  expect((await fetch(`${baseURL}/api/lobby`, { headers })).status).toBe(429)
})

test('keeps strangers out', async ({ baseURL }) => {
  const { room, white } = await pair(baseURL!)
  expect(await new Client(baseURL!, room).closed).toBe(CLOSED.full)
  const silent = new Client(baseURL!, room, null)
  silent.send({ type: 'move', round: 0, turn: 0, move: 'c3-d4' })
  expect(await silent.closed).toBe(CLOSED.invalid)
  expect(await new Client(baseURL!, randomHex(12)).closed).toBe(CLOSED.missing)
  expect((await fetch(`${baseURL}/api/rooms/nonsense`)).status).toBe(404)
  expect(white.state!.moves).toEqual([])
})

test('survives damaged and oversized messages', async ({ baseURL }) => {
  const { room, white, black } = await pair(baseURL!)
  for (const text of ['{', 'null', JSON.stringify({ type: 'move', round: 0, turn: 0, move: 'x'.repeat(1_000_000) })]) {
    const bad = new Client(baseURL!, room, null)
    bad.send(text)
    expect(await bad.closed).toBe(CLOSED.invalid)
  }
  white.move('c3-d4')
  await black.until(({ moves }) => moves.length === 1)
})

test('moves a player to the newest window', async ({ baseURL }) => {
  const { room, white, black } = await pair(baseURL!)
  const second = new Client(baseURL!, room, white.token)
  expect(await white.closed).toBe(CLOSED.replaced)
  const state = await second.until(() => true)
  expect(state).toMatchObject({ side: 1, opponent: 'here' })
  second.move('c3-d4')
  await black.until(({ moves, opponent }) => moves.length === 1 && opponent === 'here')
})

test('plays for someone who left, until they return', async ({ baseURL }) => {
  test.setTimeout(LONG)
  const { room, white, black } = await pair(baseURL!)
  white.move('c3-d4')
  await black.until(({ moves }) => moves.length === 1)
  black.leave()
  const left = Date.now()
  await white.until(({ opponent }) => opponent === 'away')
  const helped = await white.until(({ moves }) => moves.length === 2, 25_000)
  expect(Date.now() - left).toBeGreaterThanOrEqual(14_900)
  expect(helped).toMatchObject({ opponent: 'replaced', helped: [-1] })
  // From now on the computer answers at once.
  const reply = nextMove(helped.moves)
  white.move(reply)
  await white.until(({ moves }) => moves.length === 4, 2000)

  const back = new Client(baseURL!, room, black.token)
  expect(await back.until(() => true)).toMatchObject({ side: -1, helped: [-1] })
  await white.until(({ opponent }) => opponent === 'here')
  white.move(nextMove(white.state!.moves))
  await back.until(({ moves }) => moves.length === 5)
  await new Promise((resolve) => setTimeout(resolve, 1500))
  expect(white.state!.moves).toHaveLength(5)
  back.move(nextMove(back.state!.moves))
  await white.until(({ moves }) => moves.length === 6)
})

test('notices a player whose network is gone without a goodbye', async ({ baseURL }) => {
  test.setTimeout(LONG)
  const { white, black } = await pair(baseURL!)
  // White answers when asked, as a tab in the background does. Black does not.
  black.alive = false
  white.move('c3-d4')
  const state = await white.until(({ moves }) => moves.length === 2, 32_000)
  expect(state.opponent).toBe('replaced')
  expect(await black.closed).toBe(CLOSED.silent)
})

test('continues after the server stops, and deletes abandoned rooms', async () => {
  test.setTimeout(LONG)
  const folder = mkdtempSync(join(tmpdir(), 'checkers-'))
  const origin = 'http://127.0.0.1:4274'
  const start = async () => {
    const child = spawn(
      'node_modules/.bin/wrangler',
      ['dev', '--port', '4274', '--inspector-port', '0', '--persist-to', folder, '--var', 'DELETE_AFTER_MS:4000'],
      { stdio: 'ignore', detached: true },
    )
    for (let i = 0; !(await fetch(origin).catch(() => null)); i++) {
      if (i > 60) throw new Error('The server did not start')
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
    return async () => {
      const gone = new Promise((resolve) => child.once('exit', resolve))
      process.kill(-child.pid!, 'SIGKILL')
      await gone
    }
  }
  let stop = await start()
  try {
    const { room, white, black } = await pair(origin)
    white.move('c3-d4')
    await black.until(({ moves }) => moves.length === 1)
    await stop()
    stop = await start()
    const [first, second] = [new Client(origin, room, white.token), new Client(origin, room, black.token)]
    expect((await second.until(() => true)).moves).toEqual(['c3-d4'])
    second.move('b6-a5')
    await first.until(({ moves }) => moves.length === 2)
    first.leave()
    second.leave()
    await new Promise((resolve) => setTimeout(resolve, 6000))
    expect(await new Client(origin, room, white.token).closed).toBe(CLOSED.missing)
  } finally {
    await stop()
    rmSync(folder, { recursive: true, force: true })
  }
})

test('matches everybody in the lobby exactly once', async ({ baseURL }) => {
  const search = () => {
    const socket = new WebSocket(`${baseURL!.replace('http', 'ws')}/api/lobby`, {
      headers: otherAddress(),
    } as unknown as string[])
    const rooms: string[] = []
    socket.addEventListener('message', ({ data }) => data !== 'pong' && rooms.push(JSON.parse(data).room))
    return { socket, rooms, open: new Promise((resolve) => socket.addEventListener('open', resolve)) }
  }
  const quitter = search()
  await quitter.open
  quitter.socket.close()
  await new Promise((resolve) => setTimeout(resolve, 300))
  const seekers = Array.from({ length: 6 }, search)
  await expect.poll(() => seekers.every(({ rooms }) => rooms.length === 1)).toBe(true)
  await new Promise((resolve) => setTimeout(resolve, 500))
  expect(quitter.rooms).toEqual([])
  const found = seekers.flatMap(({ rooms }) => rooms)
  expect(found).toHaveLength(6)
  expect(new Set(found).size).toBe(3)
  await pair(baseURL!, found[0])
})

function nextMove(moves: readonly string[]): string {
  const { game } = replay(moves)!
  return moveText(legalPaths(game.position)[0]!)
}

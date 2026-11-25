// Plays two players against each other on several processes:
//   npm run match -- <player> <player> [games] [seed]
// MS sets Hard's thinking time per move. A player is a name from PLAYERS, or a file whose default export creates one.
import { fork } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { createComputer } from '../src/ai/levels.ts'
import { playMatch, points, randomPlayer, seededRandom } from './arena.ts'
import type { Player, Score } from './arena.ts'

const PROCESSES = 4
const HARD_TIME_MS = process.env.MS ? Number(process.env.MS) : undefined

const PLAYERS: Record<string, (seed: number) => Player> = {
  random: (seed) => randomPlayer(seededRandom(seed)),
  easy: (seed) => createComputer('easy', seededRandom(seed)),
  medium: (seed) => createComputer('medium', seededRandom(seed)),
  hard: (seed) => createComputer('hard', seededRandom(seed), HARD_TIME_MS),
}

async function createPlayer(name: string, seed: number): Promise<Player> {
  const create = PLAYERS[name] ?? (await import(pathToFileURL(name).href)).default
  return create(seed)
}

const [a = 'random', b = 'random', games = '200', seed = '1'] = process.argv.slice(2)

if (process.send) {
  const first = Number(seed)
  const score = await playMatch(await createPlayer(a, first + 1), await createPlayer(b, first + 2), Number(games), first)
  process.send(score, () => process.exit())
} else {
  const started = performance.now()
  // Whole pairs per process, because every opening is played with both colors.
  const share = Math.ceil(Number(games) / PROCESSES / 2) * 2
  const total: Score = { wins: 0, draws: 0, losses: 0 }
  await Promise.all(
    Array.from({ length: PROCESSES }, (_, i) => {
      const child = fork(import.meta.filename, [a, b, String(share), String(Number(seed) + i * 1000)])
      return new Promise<void>((resolve, reject) => {
        child.on('message', (score: Score) => {
          total.wins += score.wins
          total.draws += score.draws
          total.losses += score.losses
          resolve()
        })
        child.on('exit', (code) => code && reject(new Error(`A match process failed with code ${code}`)))
      })
    }),
  )
  const seconds = ((performance.now() - started) / 1000).toFixed(0)
  console.log(`${a} vs ${b}: +${total.wins} =${total.draws} -${total.losses}, ${(points(total) * 100).toFixed(1)}% in ${seconds} s`)
}

import { spawn } from 'node:child_process'

/** Starts a server of its own with other settings, such as TURN_MS:4000. Returns what kills it without a warning. */
export async function startServer(port: number, folder: string, ...settings: string[]) {
  const child = spawn(
    'node_modules/.bin/wrangler',
    ['dev', '--port', String(port), '--inspector-port', '0', '--persist-to', folder, ...settings.flatMap((setting) => ['--var', setting])],
    { stdio: 'ignore', detached: true },
  )
  const gone = new Promise((resolve) => child.once('exit', resolve))
  const stop = async () => {
    process.kill(-child.pid!, 'SIGKILL')
    await gone
  }
  for (let i = 0; !(await fetch(`http://127.0.0.1:${port}`).catch(() => null)); i++) {
    if (i > 60) {
      await stop()
      throw new Error('The server did not start')
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  return stop
}

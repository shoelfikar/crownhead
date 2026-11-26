import { CLOSED } from './protocol.ts'

const HEARTBEAT_MS = 5_000
/** After this long without an answer the line is dead, even if the browser has not noticed. */
const SILENT_MS = 12_000
/** A connection that takes longer to open is stuck. Shorter than the page waits before it gives up. */
const OPENING_MS = 4_000
const LONGEST_RETRY_MS = 5_000

type Handlers = {
  opened(send: (message: object) => void): void
  message(message: unknown): void
  /** The line broke. A new one is being tried until `close` is called. */
  lost(): void
  /** The server does not want this browser here, so nothing more is tried. */
  refused(code: number): void
}

export type Connection = { close(): void }

/** A WebSocket that notices when the line is dead and connects again by itself. */
export function connect(path: string, handlers: Handlers): Connection {
  let socket: WebSocket | null = null
  let attempts = 0
  let heard = 0
  let retry: ReturnType<typeof setTimeout> | undefined

  function start() {
    clearTimeout(retry)
    const current = new WebSocket(`${location.origin.replace(/^http/, 'ws')}${path}`)
    socket = current
    heard = Date.now()
    current.onopen = () => handlers.opened((message) => current.send(JSON.stringify(message)))
    current.onmessage = ({ data }: MessageEvent<string>) => {
      heard = Date.now()
      attempts = 0
      if (data === 'pong') return
      const message = JSON.parse(data)
      if (message.type === 'ping') current.send('ping')
      else handlers.message(message)
    }
    current.onclose = ({ code }) => {
      if (code < 4000 || code === CLOSED.silent) return drop()
      close()
      handlers.refused(code)
    }
  }

  function drop() {
    abandon()
    retry = setTimeout(start, Math.min(500 * 2 ** attempts++, LONGEST_RETRY_MS))
    handlers.lost()
  }

  function abandon() {
    if (!socket) return
    socket.onopen = socket.onmessage = socket.onclose = null
    socket.close()
    socket = null
  }

  const beat = setInterval(() => {
    if (!socket) return
    if (Date.now() - heard > (socket.readyState === WebSocket.CONNECTING ? OPENING_MS : SILENT_MS)) drop()
    else if (socket.readyState === WebSocket.OPEN) socket.send('ping')
  }, HEARTBEAT_MS)
  const wentOffline = () => socket && drop()
  const cameBack = () => {
    if (!socket && document.visibilityState === 'visible') start()
  }
  addEventListener('offline', wentOffline)
  addEventListener('online', cameBack)
  document.addEventListener('visibilitychange', cameBack)

  function close() {
    clearInterval(beat)
    clearTimeout(retry)
    removeEventListener('offline', wentOffline)
    removeEventListener('online', cameBack)
    document.removeEventListener('visibilitychange', cameBack)
    abandon()
  }

  start()
  return { close }
}

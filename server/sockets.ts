/** A browser sends this every few seconds. The answer is given without waking the server's object. */
export const HEARTBEAT = new WebSocketRequestResponsePair('ping', 'pong')

type Attached = { readonly at: number }

/** Accepts a WebSocket that stays open while the object sleeps. */
export function accept(ctx: DurableObjectState): Response {
  const { 0: client, 1: server } = new WebSocketPair()
  ctx.acceptWebSocket(server)
  server.serializeAttachment({ at: Date.now() } satisfies Attached)
  return new Response(null, { status: 101, webSocket: client })
}

export const isOpen = (socket: WebSocket) => socket.readyState === WebSocket.OPEN

/** When the browser was last known to be there. A phone that loses its network does not say goodbye. */
export function lastHeard(ctx: DurableObjectState, socket: WebSocket): number {
  const { at } = socket.deserializeAttachment() as Attached
  return Math.max(at, ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0)
}

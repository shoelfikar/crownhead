import { isRoomId, randomHex } from '../src/online/protocol.ts'

export { GameRoom } from './game-room.ts'
export { Lobby } from './lobby.ts'

export default {
  async fetch(request, env) {
    const { pathname, searchParams } = new URL(request.url)
    const opensRoom = pathname === '/api/rooms' && request.method === 'POST'
    if (opensRoom || pathname === '/api/lobby') {
      const { success } = await env.OPENINGS.limit({ key: request.headers.get('CF-Connecting-IP') ?? '' })
      if (!success) return new Response('Too many requests', { status: 429 })
    }
    if (opensRoom) {
      const timer = searchParams.get('timer')
      if (timer !== null && timer !== '30') return new Response('Unknown timer', { status: 400 })
      const room = randomHex(12)
      await env.ROOMS.getByName(room).create(timer !== null)
      return Response.json({ room }, { status: 201 })
    }
    if (request.headers.get('Upgrade') === 'websocket') {
      if (pathname === '/api/lobby') return env.LOBBY.getByName('lobby').fetch(request)
      const id = pathname.startsWith('/api/rooms/') ? pathname.slice('/api/rooms/'.length) : ''
      if (isRoomId(id)) return env.ROOMS.getByName(id).fetch(request)
    }
    return new Response('Not found', { status: 404 })
  },
} satisfies ExportedHandler<Env>

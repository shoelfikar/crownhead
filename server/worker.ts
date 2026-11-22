import { isRoomId, randomHex } from '../src/online/protocol.ts'

export { GameRoom } from './game-room.ts'
export { Lobby } from './lobby.ts'

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    if (pathname === '/api/rooms' && request.method === 'POST') {
      const room = randomHex(12)
      await env.ROOMS.getByName(room).create()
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

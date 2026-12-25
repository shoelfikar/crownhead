interface Env {
  readonly ROOMS: DurableObjectNamespace<import('./game-room.ts').GameRoom>
  readonly LOBBY: DurableObjectNamespace<import('./lobby.ts').Lobby>
  readonly OPENINGS: RateLimit
  readonly DELETE_AFTER_MS: number
  readonly TURN_MS: number
}

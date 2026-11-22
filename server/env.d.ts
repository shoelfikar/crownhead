interface Env {
  readonly ROOMS: DurableObjectNamespace<import('./game-room.ts').GameRoom>
  readonly LOBBY: DurableObjectNamespace<import('./lobby.ts').Lobby>
  readonly DELETE_AFTER_MS: number
}

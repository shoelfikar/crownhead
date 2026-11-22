interface Env {
  readonly ROOMS: DurableObjectNamespace<import('./game-room.ts').GameRoom>
  readonly DELETE_AFTER_MS: number
}

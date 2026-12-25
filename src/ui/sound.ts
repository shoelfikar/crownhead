const KEY = 'checkers-sound'
const SECONDS = 0.2
const PEAK = 0.6
/** Made once and played in turn at slightly different speeds, so that no two landings sound the same. */
const VARIANTS = 4
/** A piece that slides comes down more softly than one that jumps. */
const SLIDE_VOLUME = 0.7

/** The tones of a thick wooden board that is struck: [Hz, loudness]. */
const TONES = [[340, 0.45], [610, 0.7], [930, 1], [1420, 0.8], [2150, 0.5], [3100, 0.3], [5400, 0.15]] as const
/** Wood loses the same share of every swing, so high tones fade first. That is what makes it sound like wood. */
const LOSS = 0.045
const CLICK = 0.4
const CLICK_FADE = 0.0012

/** The sound of one landing, as samples between -1 and 1. */
export function knock(rate: number, random: () => number = Math.random): Float32Array<ArrayBuffer> {
  const about = (value: number, share: number) => value * (1 + (random() * 2 - 1) * share)
  const tones = TONES.map(([hertz, loudness]) => [2 * Math.PI * about(hertz, 0.015), about(loudness, 0.2), Math.PI * hertz * LOSS] as const)
  const samples = new Float32Array(Math.ceil(rate * SECONDS))
  let loudest = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate
    let value = CLICK * (random() * 2 - 1) * Math.exp(-t / CLICK_FADE)
    for (const [speed, loudness, fading] of tones) value += loudness * Math.sin(speed * t) * Math.exp(-t * fading)
    // Starts and ends at nothing, because a jump would be heard as a crackle.
    samples[i] = value * Math.min(1, t / 0.0002, (SECONDS - t) / 0.02)
    loudest = Math.max(loudest, Math.abs(samples[i]!))
  }
  return samples.map((value) => (value / loudest) * PEAK)
}

/** Plays the pieces that land. `button` turns it on and off, which is remembered. */
export function createSound(button: HTMLElement) {
  let on = true
  try {
    on = localStorage.getItem(KEY) !== 'off'
  } catch {}
  let context: AudioContext | null = null
  let knocks: AudioBuffer[] = []
  let planned: AudioBufferSourceNode[] = []

  /** Browsers allow sound only after the player has touched the page, and phones may take it back later. */
  function wake() {
    if (!on) return
    if (!context) {
      const { sampleRate } = (context = new AudioContext())
      knocks = Array.from({ length: VARIANTS }, () => {
        const buffer = new AudioBuffer({ length: Math.ceil(sampleRate * SECONDS), sampleRate })
        buffer.copyToChannel(knock(sampleRate), 0)
        return buffer
      })
    }
    // A refusal only means that it stays quiet until the next touch.
    if (context.state !== 'running') context.resume().catch(() => {})
  }

  /** Stops what has not been heard yet. */
  function hush() {
    for (const source of planned) source.stop()
    planned = []
  }

  const describe = () => button.setAttribute('aria-pressed', String(on))
  describe()
  button.addEventListener('click', () => {
    on = !on
    describe()
    if (on) wake()
    else hush()
    try {
      localStorage.setItem(KEY, on ? 'on' : 'off')
    } catch {}
  })
  for (const touch of ['pointerup', 'keydown']) addEventListener(touch, wake, { capture: true })

  return {
    hush,
    /** Plans a knock for every landing, each so many milliseconds from now. */
    land(landings: readonly number[], jumps: boolean) {
      // Planned while it sleeps, a knock would come out whenever it wakes.
      if (!on || context?.state !== 'running') return
      const { currentTime, destination } = context
      // Sound takes a while to come out, on some devices longer than a frame can wait. So send it ahead.
      const now = currentTime - (context.outputLatency || 0)
      const volume = new GainNode(context, { gain: jumps ? 1 : SLIDE_VOLUME })
      volume.connect(destination)
      planned = landings.map((ms) => {
        const buffer = knocks[Math.floor(Math.random() * VARIANTS)]!
        const source = new AudioBufferSourceNode(context!, { buffer, playbackRate: 0.96 + Math.random() * 0.08 })
        source.connect(volume)
        source.start(Math.max(currentTime, now + ms / 1000))
        return source
      })
    },
  }
}

export type Sound = ReturnType<typeof createSound>

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!

const SCREENS = { home: ['#title', '#setup'], waiting: ['#title', '#waiting'], game: ['#game'], problem: ['#problem'] }

/** Shows one screen beside the board and hides the others. Without a name it hides them all. */
export function show(screen?: keyof typeof SCREENS) {
  const shown = screen ? SCREENS[screen] : []
  for (const selector of new Set(Object.values(SCREENS).flat())) $(selector).hidden = !shown.includes(selector)
}

/** Says what went wrong. `leave` is what the button back to the start does, if going there helps. */
export function showProblem(title: string, advice: string, leave?: () => void) {
  $('#problem h1').textContent = title
  $('#problem p').textContent = advice
  const button = $<HTMLButtonElement>('#problem button')
  button.hidden = !leave
  button.onclick = leave ?? null
  show('problem')
}

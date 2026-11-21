import { SQUARES, WHITE } from '../rules/board.ts'
import type { Side } from '../rules/board.ts'
import { squareName } from '../rules/notation.ts'

/** Steps between dark squares as the player sees them: the same place in the row above, and so on. */
const ARROWS: Record<string, number> = { ArrowUp: 4, ArrowDown: -4, ArrowRight: 1, ArrowLeft: -1 }

/**
 * The board as buttons, for the keyboard and screen readers. They are out of sight, so the board
 * itself has to mark the square passed to `focus`.
 */
export function createSquareButtons(
  container: HTMLElement,
  { choose, focus }: { choose: (square: number) => void; focus: (square: number | undefined) => void },
) {
  let side: Side = WHITE
  const buttons = Array.from({ length: SQUARES }, (_, square) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.tabIndex = -1
    button.addEventListener('click', () => choose(square))
    button.addEventListener('focus', () => {
      makeReachable(square)
      focus(button.matches(':focus-visible') ? square : undefined)
    })
    button.addEventListener('blur', () => focus(undefined))
    button.addEventListener('keydown', (event) => {
      const step = ARROWS[event.key]
      if (step === undefined) return
      event.preventDefault()
      const next = square + step * side
      const leavesRow = Math.abs(step) === 1 && next >> 2 !== square >> 2
      if (!leavesRow) buttons[next]?.focus()
    })
    return button
  })

  /** Tab stops at the board once; the arrow keys move within it. */
  function makeReachable(square: number) {
    for (const [i, button] of buttons.entries()) button.tabIndex = i === square ? 0 : -1
  }

  return {
    /** Lays the squares out in reading order for the player's side. */
    turnTo(next: Side) {
      side = next
      const reading = buttons.toSorted((a, b) => {
        const [i, j] = [buttons.indexOf(a), buttons.indexOf(b)]
        return ((j >> 2) - (i >> 2) || i - j) * side
      })
      container.replaceChildren(...reading)
      makeReachable(side === WHITE ? 8 : 23)
    },
    describe(description: (square: number) => string) {
      for (const [square, button] of buttons.entries()) {
        button.textContent = `${squareName(square)}, ${description(square)}`
      }
    },
  }
}

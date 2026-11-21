import { colOf, rowOf } from '../rules/board.ts'
import { isKing, legalPaths } from '../rules/moves.ts'
import { parsePosition } from '../rules/notation.ts'

/** Each picture shows what the rules engine allows, so it cannot disagree with the game. */
export const RULES = [
  { position: 'W:Wc3:B', title: 'Men move forward', text: 'One square, diagonally, onto an empty square.' },
  {
    position: 'W:Wc3:Bb2,d4',
    title: 'Men capture forward only',
    text: 'Jump over a neighbor onto the empty square behind it. A man never captures backward.',
  },
  {
    position: 'W:Wa1,c3,e3:Bd4',
    title: 'You must capture',
    text: 'If a capture is possible, you have to make one. With several, choose any, even a smaller one.',
  },
  {
    position: 'W:Wa1:Bb2,d4',
    title: 'Keep capturing',
    text: 'The same piece goes on while it can. Captured pieces stay in the way until the turn ends.',
  },
  { position: 'W:WKc3:B', title: 'Kings fly', text: 'A king moves any distance along a free diagonal, forward or backward.' },
  {
    position: 'W:WKa1:Bc3',
    title: 'Kings capture from afar',
    text: 'It lands on any free square behind the piece. If it can capture again from one of them, it must land there.',
  },
] as const

const SIZE = 6

/** Draws the lower left part of the board, with every legal move of the side to move. */
export function diagram(text: string): string {
  const position = parsePosition(text)
  const paths = legalPaths(position)
  const x = (square: number) => colOf(square) + 0.5
  const y = (square: number) => SIZE - rowOf(square) - 0.5
  const inside = (square: number) => colOf(square) < SIZE && rowOf(square) < SIZE
  const movers = new Set(paths.map(({ from }) => from))
  const targets = new Set(paths.flatMap(({ path }) => path).filter(inside))

  const squares = Array.from({ length: SIZE * SIZE }, (_, i) => [i % SIZE, Math.floor(i / SIZE)] as const)
    .filter(([col, row]) => (col + SIZE - 1 - row) % 2 === 0)
    .map(([col, row]) => `<rect x="${col}" y="${row}" width="1" height="1" fill="#8d5c48"/>`)
  const lines = paths.map(({ from, path }) => {
    const points = [from, ...path].map((square) => `${x(square)},${y(square)}`)
    return `<polyline points="${points.join(' ')}" fill="none" stroke="#ffc14d" stroke-width=".09"/>`
  })
  const dots = [...targets].map((square) => `<circle class="target" cx="${x(square)}" cy="${y(square)}" r=".2" fill="#ffc14d" stroke="#3a221a" stroke-width=".05"/>`)
  const pieces = position.board.flatMap((piece, square) => {
    if (piece === 0 || !inside(square)) return []
    const [wood, groove] = piece > 0 ? ['#f3dcae', '#c59f63'] : ['#3a221a', '#8a604c']
    const at = `cx="${x(square)}" cy="${y(square)}"`
    const ring = movers.has(square) ? ` stroke="#ffc14d" stroke-width=".1"` : ''
    const crown = `<path transform="translate(${x(square)} ${y(square)})" d="M-.17 .13H.17L.21-.11L.09 0L0-.16L-.09 0L-.21-.11Z" fill="#a33d10"/>`
    const groovePart = `<circle ${at} r=".2" fill="none" stroke="${groove}" stroke-width=".06"/>`
    return `<circle ${at} r=".39" fill="${wood}"${ring}/>${isKing(piece) ? crown : groovePart}`
  })
  const parts = [...squares, ...lines, ...dots, ...pieces]
  return `<svg viewBox="0 0 ${SIZE} ${SIZE}" aria-hidden="true"><rect width="${SIZE}" height="${SIZE}" fill="#eed7a8"/>${parts.join('')}</svg>`
}

export function setUpRules() {
  const dialog = document.querySelector<HTMLDialogElement>('#rules')!
  dialog.querySelector('ul')!.innerHTML = RULES.map(
    ({ position, title, text }) => `<li>${diagram(position)}<div><h3>${title}</h3><p>${text}</p></div></li>`,
  ).join('')
  for (const button of document.querySelectorAll('.open-rules')) {
    button.addEventListener('click', () => dialog.showModal())
  }
}

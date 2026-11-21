import { expect, test } from 'vitest'
import { diagram, RULES } from './rules-page.ts'

const count = (text: string, part: RegExp) => text.match(part)?.length ?? 0

test('pictures show what their text says', () => {
  const shown = Object.fromEntries(
    RULES.map(({ title, position }) => {
      const svg = diagram(position)
      return [title, { targets: count(svg, /class="target"/g), movers: count(svg, /stroke="#ffc14d" stroke-width="\.1"/g) }]
    }),
  )
  expect(shown).toEqual({
    'Men move forward': { targets: 2, movers: 1 },
    // Only the piece ahead can be taken, not the one behind.
    'Men capture forward only': { targets: 1, movers: 1 },
    // Two pieces may capture. The third may not move at all.
    'You must capture': { targets: 2, movers: 2 },
    'Keep capturing': { targets: 2, movers: 1 },
    'Kings fly': { targets: 9, movers: 1 },
    'Kings capture from afar': { targets: 3, movers: 1 },
  })
})

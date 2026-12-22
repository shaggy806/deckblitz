import type { Color, VisibleObject } from 'engine/client'

/** The five colours in the order a cost lists them. */
const WUBRG: readonly Color[] = ['W', 'U', 'B', 'R', 'G']

const COLOR_WORD: Readonly<Record<Color, string>> = {
  W: 'white',
  U: 'blue',
  B: 'black',
  R: 'red',
  G: 'green',
}

const inOrder = (colors: readonly Color[]): Color[] => WUBRG.filter((c) => colors.includes(c))

/** "green", "white and blue", "white, blue and black", or "colorless" —
 * spelt as the cards and the table's prompts spell it. */
export function colorWords(colors: readonly Color[]): string {
  const words = inOrder(colors).map((c) => COLOR_WORD[c])
  if (words.length === 0) return 'colorless'
  return words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

/** Each set of colours' line, made once: a board draws one a tile, and there
 * are only so many. */
const LINES = new Map<string, string>()

/**
 * The background of the line under a card's name in its colours: an equal
 * share each, in the order a cost lists them, meeting at a hard edge so each
 * reads as itself (`ColorLine`; the palette is index.css's `--color-*`).
 * `null` for something colourless, which has no line.
 */
export function colorLineOf(colors: readonly Color[]): string | null {
  const own = inOrder(colors)
  if (own.length === 0) return null
  const key = own.join('')
  let line = LINES.get(key)
  if (line === undefined) {
    const share = 100 / own.length
    const stops = own.map((c, i) => `var(--color-${c}) ${+(i * share).toFixed(2)}% ${+((i + 1) * share).toFixed(2)}%`)
    line = own.length === 1 ? `var(--color-${own[0]})` : `linear-gradient(to right, ${stops.join(', ')})`
    LINES.set(key, line)
  }
  return line
}

/**
 * What a permanent's hover card says when its colours aren't those of the
 * card it shows (`VisibleObject.printedColors` — Dino DNA's green copy of a
 * black creature, Painter's Servant's chosen colour), or `null`: its art and
 * mana cost say otherwise, and a "nonblack creature" spell goes by this.
 */
export function colorNote(
  obj: Pick<VisibleObject, 'colors' | 'printedColors' | 'copyOf'>,
): { key: string; name: string; text: string } | null {
  if (obj.printedColors === undefined) return null
  const card = obj.copyOf !== null ? 'the card it copies' : 'the card itself'
  return {
    key: 'colors',
    name: `Now ${colorWords(obj.colors)}`,
    text: `An effect changed its color: ${card} is ${colorWords(obj.printedColors)}.`,
  }
}

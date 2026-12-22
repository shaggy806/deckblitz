import { describe, expect, it } from 'vitest'
import { colorLineOf, colorNote, colorWords } from './cardColors.ts'

describe("a card's colour line", () => {
  it('is one colour whole, and nothing for a colourless card', () => {
    expect(colorLineOf(['G'])).toBe('var(--color-G)')
    expect(colorLineOf([])).toBeNull()
  })

  it('shares itself equally between colours, in the order a cost lists them', () => {
    expect(colorLineOf(['U', 'W'])).toBe('linear-gradient(to right, var(--color-W) 0% 50%, var(--color-U) 50% 100%)')
    expect(colorLineOf(['G', 'B', 'R'])).toBe(
      'linear-gradient(to right, var(--color-B) 0% 33.33%, var(--color-R) 33.33% 66.67%, var(--color-G) 66.67% 100%)',
    )
  })

  it('reads out as words', () => {
    expect(colorWords(['G'])).toBe('green')
    expect(colorWords(['U', 'W'])).toBe('white and blue')
    expect(colorWords(['G', 'W', 'U', 'R', 'B'])).toBe('white, blue, black, red and green')
    expect(colorWords([])).toBe('colorless')
  })
})

describe('the note on a permanent whose colours were changed', () => {
  it("says what it is now and what its card is, for a copy and for a card of its own", () => {
    expect(colorNote({ colors: ['G'], printedColors: ['B'], copyOf: 'Grave Titan' })).toEqual({
      key: 'colors',
      name: 'Now green',
      text: 'An effect changed its color: the card it copies is black.',
    })
    expect(colorNote({ colors: ['U'], printedColors: [], copyOf: null })?.text).toBe(
      'An effect changed its color: the card itself is colorless.',
    )
    expect(colorNote({ colors: [], printedColors: ['R', 'W'], copyOf: null })?.name).toBe('Now colorless')
  })

  it('is absent while it is the colour its card says', () => {
    expect(colorNote({ colors: ['B'], copyOf: null })).toBeNull()
  })
})

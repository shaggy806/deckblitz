import type { Color } from 'engine/client'
import { colorLineOf, colorWords } from './cardColors.ts'

/**
 * A card's colours, as a line along the foot of its name bar — what the
 * coloured frame says on a printed card. They're the colours it has now
 * (`VisibleObject.colors`), so a token, which has no mana cost to read them
 * off, and a card an effect made another colour show theirs too. Nothing for
 * something colourless.
 */
export function ColorLine({ colors }: { readonly colors: readonly Color[] }) {
  const line = colorLineOf(colors)
  if (line === null) return null
  return <span className="color-line" role="img" aria-label={colorWords(colors)} style={{ background: line }} />
}

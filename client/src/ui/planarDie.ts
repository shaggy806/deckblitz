/** The planar die's symbols (rule 901.3a), from the Mana font (registered by
 * `abilityIcons.ts`; see there for why the glyphs are written as characters). */
import './abilityIcons.ts'

/** The engine's name for the object the planeswalking ability rides on
 * (`PLANAR_DIE_CARD`, `engine/src/cards/planes.ts`). */
export const PLANAR_DIE_CARD = 'Planar Die'

export const PLANAR_GLYPH = {
  planeswalker: '', // ms-planeswalker
  chaos: '', // ms-chaos
} as const

/** What a face of the planar die shows: nothing, on four of the six. */
export function planarFaceGlyph(face: 'planeswalker' | 'chaos' | 'blank'): string {
  return face === 'blank' ? '' : PLANAR_GLYPH[face]
}

/** What a roll comes to, under the die. */
export const PLANAR_RESULT = {
  planeswalker: 'Planeswalk',
  chaos: 'Chaos ensues',
  blank: 'Blank',
} as const

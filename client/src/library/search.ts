import { flavorNamesOf } from 'engine/client'
import type { CardDefinition } from 'engine/client'

/**
 * The card search's query: every word must appear somewhere in a card's
 * searchable text (its name, type line and rules text), in any order, so
 * "flying dragon" finds Dragons with flying and "atraxa praetors" finds
 * Atraxa, Praetors' Voice. Words inside double quotes stay one phrase
 * ("draw a card").
 */

/** `query`'s terms, lowercased: each quoted phrase, and each other word. */
export function searchTerms(query: string): readonly string[] {
  const terms: string[] = []
  for (const match of query.toLowerCase().matchAll(/"([^"]*)"?|(\S+)/g)) {
    const term = (match[1] ?? match[2]).trim()
    if (term !== '') terms.push(term)
  }
  return terms
}

/**
 * A card's searchable text from its fields (name, type line, rules text, …),
 * lowercased. Within a field every run of whitespace is one space, so a
 * quoted phrase finds text across a line break ("tap target permanent. draw a
 * card" in Ice's two lines); between fields stays a newline, which no term
 * holds, so a phrase never runs from one field into the next.
 */
export function searchHaystack(fields: readonly (string | null | undefined)[]): string {
  return fields
    .filter((f): f is string => typeof f === 'string' && f !== '')
    .map((f) => f.replace(/\s+/g, ' ').trim())
    .join('\n')
    .toLowerCase()
}

/** Whether `haystack` (already lowercase) holds every one of `terms`. */
export const matchesTerms = (haystack: string, terms: readonly string[]): boolean =>
  terms.every((term) => haystack.includes(term))

/** A card's type line, as it's printed: "legendary creature — Dragon". */
export function typeLineOf(def: CardDefinition): string {
  const left = [...def.supertypes, ...def.types].join(' ')
  return def.subtypes.length > 0 ? `${left} — ${def.subtypes.join(' ')}` : left
}

/** A card's sides besides its front, by the pool's lookup (`named`): a split
 * card's `halves`, or the one `other` — a back face, an Adventure or Omen, or
 * a preparation card's prepare spell, which shows as its other half too (rule
 * 722.2: printed in an inset frame on the one face). */
export interface OtherSides {
  readonly other: CardDefinition | null
  readonly halves: readonly CardDefinition[]
}

export function otherSidesOf(def: CardDefinition, named: (name: string) => CardDefinition | undefined): OtherSides {
  if (def.split) return { other: null, halves: (def.faces ?? []).slice(1).flatMap((name) => named(name) ?? []) }
  const name = def.faces && def.faces.length > 1 ? def.faces[1] : def.prepareSpell
  return { other: name === null ? null : (named(name) ?? null), halves: [] }
}

/**
 * What a search of the pool reads of a card, in the library and the deck
 * builder alike: its name, the names it's printed under too ("Princess Sarah"
 * finds Azusa), its type line and its text, its other side's name and text
 * ("Insectile Aberration" finds Delver of Secrets), and its halves' names (a
 * split card's own text is both of theirs).
 */
export function cardSearchText(def: CardDefinition, { other, halves }: OtherSides): string {
  return searchHaystack([
    def.name,
    ...flavorNamesOf(def.name),
    typeLineOf(def),
    def.text,
    other?.name,
    other?.text,
    ...halves.map((h) => h.name),
  ])
}

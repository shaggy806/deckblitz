import type { VisibleObject } from 'engine/client'
import { KEYWORD_REMINDER } from './keywordReminders.ts'

type Worded = Pick<VisibleObject, 'keywords' | 'toxic' | 'protectedFrom'>

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** The bold line at the top of a card's text (`.ct-kw`): every keyword it has
 * now, printed or given by another card. Protection and "hexproof from" take a
 * quality, so they aren't among `keywords` and come in words of their own
 * ("Protection from black and from green", with Sword of Feast and Famine
 * attached): until 2026-12-31 a creature that was given protection had
 * nothing on it to say so. Toxic last, as its total: a granted one is in no
 * rules text at all. Empty for a card with none. */
export function keywordLine(obj: Worded): string {
  return [
    ...obj.keywords.map((k) => KEYWORD_REMINDER[k].name),
    ...(obj.protectedFrom ?? []),
    ...(obj.toxic > 0 ? [`Toxic ${obj.toxic}`] : []),
  ].join(', ')
}

/** What separates one word of a keyword line from the next. ("Start your
 * engines!" has a mark of its own.) */
const wordsOf = (text: string): string[] => text.toLowerCase().split(/[\s,.!]+/).filter(Boolean)

/** The words the bold line is made of, so that a line of rules text listing
 * the same keywords, in any order or number ("Deathtouch, lifelink"), is known
 * for a restatement of it. */
function keywordWords(obj: Worded): ReadonlySet<string> {
  return new Set([
    ...obj.keywords.flatMap((k) => k.replace(/-/g, ' ').toLowerCase().split(' ')),
    // "Protection from black and from red", printed, under a bold line that
    // has green too.
    ...(obj.protectedFrom ?? []).flatMap(wordsOf),
    // A printed "Toxic 2" line restates the bold line's "Toxic 2" too.
    ...(obj.toxic > 0 ? ['toxic', String(obj.toxic)] : []),
  ])
}

const isJust = (text: string, keywords: ReadonlySet<string>): boolean => {
  const words = wordsOf(text)
  return words.length > 0 && words.every((w) => keywords.has(w))
}

/**
 * The rules text under the bold line: `text` without the leading lines that
 * only restate it. Most cards print their keywords as their first line of
 * Oracle text, so showing both is pure duplication (Wurmcoil Engine:
 * "Deathtouch, lifelink" bold, then the same words again), and a card with
 * protection as well often prints that as its second (Elite Inquisitor). Empty
 * for a card whose text is nothing else.
 *
 * A leading segment can end at a line break or, for some hand-authored cards
 * in this pool, a ". " within one paragraph ("Deathtouch, lifelink. When ~
 * dies, …") — both count. A line with something else in it — Akroma's
 * "Flying, first strike, vigilance, trample, haste, protection from black and
 * from red", in a hand, where nothing says what it has protection from — keeps
 * only that. A *later* mention of the same words (what Wurmcoil's tokens have,
 * a level's own line) is left alone.
 */
export function bodyText(obj: Worded, text: string): string {
  const keywords = keywordWords(obj)
  if (keywords.size === 0) return text
  let rest = text
  for (;;) {
    const lead = rest.match(/^([^.\n]+)([.\n]\s*|$)/)
    if (!lead) return rest
    if (isJust(lead[1], keywords)) {
      rest = rest.slice(lead[0].length)
      continue
    }
    // A line that begins with one of them is a line of keywords; any other is
    // a sentence, whose clauses are its own ("…, each of your opponents, …",
    // on a card with protection from them).
    const items = lead[1].split(/,\s*/)
    if (!isJust(items[0], keywords)) return rest
    return cap(items.filter((item) => !isJust(item, keywords)).join(', ')) + rest.slice(lead[1].length)
  }
}

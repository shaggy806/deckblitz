import { flagNotes } from './CardFlags.tsx'
import type { FlagSources } from './CardFlags.tsx'
import { colorNote } from './cardColors.ts'
import { counterSummary } from './counterSummary.ts'

/** The viewer's own standing settings for a permanent (its right-click menu,
 * `PermanentPrefs`), as its tile marks them. */
export interface PrefMarks {
  readonly level: number
  readonly protect: boolean
}

/** What a board tile marks that only its hover card has room to say. */
export interface NoteSources {
  /** What on the stack targets it (`Table`'s `aim`), or null. */
  readonly aimedBy?: string | null
  readonly prefs?: PrefMarks | null
}

/**
 * The board hover card's notes for its tips column (`KeywordTips`' `notes`),
 * in words: what targets it, what its chips say, the colours it has now where
 * they aren't its card's, its counters, then the viewer's own settings for it.
 * With the badge on the card's art (`hoverBadge`), every mark a tile carries is
 * said on its hover card, so nothing rests on a tile being big enough to read
 * (the user, 2026-12-31): a new mark on `MiniTile` needs a note here, or a
 * place in that badge.
 */
export function boardNotes(
  sources: FlagSources,
  { aimedBy = null, prefs = null }: NoteSources = {},
): { key: string; name: string; text: string }[] {
  const { obj } = sources
  const counters = Object.entries(obj.counters).filter(([k, n]) => n !== 0 && k !== 'loyalty')
  const colors = colorNote(obj)
  return [
    ...(aimedBy !== null ? [{ key: 'aimed', name: 'Targeted', text: `${aimedBy}, on the stack, targets it.` }] : []),
    ...flagNotes(sources),
    ...(colors !== null ? [colors] : []),
    ...(counters.length > 0 || obj.regenerationShields > 0
      ? [{ key: 'counters', name: 'Counters', text: counterSummary(counters, obj.regenerationShields) }]
      : []),
    ...(prefs !== null && prefs.level > 0
      ? [
          {
            key: 'priority',
            name: `Resolution priority ${prefs.level}`,
            text: 'Your own setting: of your triggers that go on the stack together, those with a higher number resolve first.',
          },
        ]
      : []),
    ...(prefs?.protect === true
      ? [
          {
            key: 'protect',
            name: 'Protected from auto-pay',
            text: 'Your own setting: it is tapped for mana only when nothing else can pay.',
          },
        ]
      : []),
  ]
}

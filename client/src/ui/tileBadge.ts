/** A board tile's badge, in the art's top-right corner: what the tile has
 * room for, and the same in words for its hover card, which has room for
 * them. */
export interface TileBadge {
  /** On the tile: "⚔ Bob", "✓ 2/5". */
  readonly mark: string
  /** On the hover card: "Attacking Bob", "2 of 5 chosen". */
  readonly says: string
}

/** One whose mark is words already ("Commander", "Pile 1"). */
export const saying = (text: string): TileBadge => ({ mark: text, says: text })

/** An attacker, and what it attacks; `banded` if it's in a band (rule 702.22c). */
export const attacking = (at: string, banded = false): TileBadge => ({
  mark: `⚔ ${at}${banded ? ' · banded' : ''}`,
  says: `Attacking ${at}${banded ? ', in a band' : ''}`,
})
/** A tile of several, some of them attacking. */
export const someAttacking = (n: number, of: number): TileBadge => ({ mark: `⚔ ${n}/${of}`, says: `${n} of ${of} attacking` })
/** Picked to attack, with whom still to be said. */
export const toAttack = (n: number, of: number): TileBadge =>
  of > 1
    ? { mark: `⚔ ? ×${n}`, says: `${n} of ${of} picked to attack: choose whom` }
    : { mark: '⚔ ?', says: 'Picked to attack: choose whom' }
/** `badge`, in the `band`th band being declared. */
export const inBand = (badge: TileBadge, band: number): TileBadge => ({
  mark: `${badge.mark} · band ${band}`,
  says: `${badge.says}, in band ${band}`,
})

/** A blocker, what it blocks, and how `many` more (rule 702.22h). The shield
 * is drawn as a marker (`BadgeText`). */
export const blocking = (attacker: string, more = 0): TileBadge => ({
  mark: `\u{1F6E1} ${attacker}${more > 0 ? ` +${more}` : ''}`,
  says: `Blocking ${attacker}${more > 0 ? ` and ${more} more` : ''}`,
})
/** A tile of several, some of them blocking. */
export const someBlocking = (n: number, of: number): TileBadge => ({ mark: `\u{1F6E1} ${n}/${of}`, says: `${n} of ${of} blocking` })

/** How many of a tile's permanents a decision has picked, under its own mark. */
export const picked = (mark: string, n: number, of: number): TileBadge => ({ mark: `${mark} ${n}/${of}`, says: `${n} of ${of} chosen` })

/** The combat damage being given to it, and whether that's enough. */
export const damageTo = (n: number, lethal: boolean): TileBadge => ({
  mark: `${n} dmg${lethal ? ' ☠' : ''}`,
  says: `${n} damage${lethal ? ', enough to destroy it' : ''}`,
})
/** The same of a stack of tokens: how many of them it's enough for. */
export const someDying = (n: number, of: number): TileBadge => ({ mark: `☠ ${n}/${of}`, says: `Enough damage for ${n} of ${of}` })

/** Counters picked to come off it. */
export const countersOff = (n: number): TileBadge => ({ mark: `−${n}`, says: `${n} counter${n === 1 ? '' : 's'} to come off` })

/**
 * What a tile's top row and its pose mark, as the hover card's own badge says
 * it: how many permanents the tile stands for, its badge in words, how many of
 * them are blocked, and that it's tapped. `null` for a tile with none of them.
 * (The user, 2026-12-31: a tile's labels "should all show when hovering over
 * the card, including stack count".) The rest of its marks are in the tips
 * column (`boardNotes`).
 */
export function hoverBadge(
  stackCount: number | null,
  blockedCount: number,
  badge: TileBadge | null,
  tapped: boolean,
): string | null {
  const count = stackCount !== null && stackCount > 1 ? stackCount : null
  const says = [
    ...(count !== null ? [`×${count}`] : []),
    ...(badge !== null ? [badge.says] : []),
    ...(blockedCount > 0 ? [count !== null ? `${blockedCount} of ${count} blocked` : 'Blocked'] : []),
    ...(tapped ? ['Tapped'] : []),
  ]
  return says.length === 0 ? null : says.join(' · ')
}

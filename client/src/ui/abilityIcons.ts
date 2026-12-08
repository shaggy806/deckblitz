/**
 * Keyword abilities as the icons MTG Arena draws on its battlefield, from the
 * Mana font (andrewgioia/mana — the font is SIL OFL 1.1, its stylesheets MIT).
 *
 * These replaced a row of Unicode symbols that had nothing to do with Magic
 * (an airplane for flying, a no-entry sign for defender, the digits 1 and 2
 * for first and double strike), one of which — ⚔ for menace — was also the
 * symbol the board uses for "attacking". Several could come out as colour
 * emoji depending on the system font, and six keywords had no symbol at all.
 *
 * Only the font file is used, not the package's stylesheet. That stylesheet
 * pulls in every format the font ships in (the SVG one alone is 1.9MB) and
 * hundreds of classes for symbols this client draws another way, when a board
 * tile needs one glyph per keyword. The glyphs are private-use code points,
 * so each is listed with the `ms-*` class it comes from, checked against
 * mana-font 1.18.0's `css/mana.css` — the version is pinned exactly in
 * package.json for that reason.
 */
import type { Keyword } from 'engine/client'
import manaWoff2 from 'mana-font/fonts/mana.woff2?url'

// Registered once, when this module is first imported. `display: block`
// keeps a glyph invisible for the moment the font takes to load, rather than
// drawing a private-use code point in a fallback font, which comes out as an
// empty box.
if (typeof document !== 'undefined') {
  document.fonts.add(
    new FontFace('Mana', `url(${manaWoff2}) format('woff2')`, { display: 'block' }),
  )
}

/** One glyph per keyword. A `Record` over the engine's own `Keyword` union,
 * so a keyword added there without an icon here fails the build rather than
 * quietly showing nothing. */
export const KEYWORD_GLYPH: Record<Keyword, string> = {
  flying: '', // ms-ability-flying
  reach: '', // ms-ability-reach
  haste: '', // ms-ability-haste
  vigilance: '', // ms-ability-vigilance
  defender: '', // ms-ability-defender
  'first-strike': '', // ms-ability-first-strike
  'double-strike': '', // ms-ability-double-strike
  trample: '', // ms-ability-trample
  // No icon of its own anywhere in the font; it's a kind of trample.
  'trample-over-planeswalkers': '', // ms-ability-trample
  deathtouch: '', // ms-ability-deathtouch
  lifelink: '', // ms-ability-lifelink
  menace: '', // ms-ability-menace
  indestructible: '', // ms-ability-indestructible
  hexproof: '', // ms-ability-hexproof
  flash: '', // ms-ability-flash
  // Arena has no icons for these four; the font's Magic: Duels set does.
  shroud: '', // ms-ability-duels-shroud
  unblockable: '', // ms-ability-duels-unblockable
  fear: '', // ms-ability-duels-fear
  intimidate: '', // ms-ability-duels-intimidate
  skulk: '', // ms-ability-skulk
  // No shadow icon anywhere in the font; shadow is evasion both ways, so the
  // Duels unblockable one, as desertwalk borrows it.
  shadow: '', // ms-ability-duels-unblockable
  // Nor a horsemanship one: the same, as shadow borrows it.
  horsemanship: '', // ms-ability-duels-unblockable
  // Start your engines! has no icon of its own; the crew one — Aetherdrift
  // races Vehicles, and speed is the race.
  'start-your-engines': '', // ms-ability-crew
  // Storied has no icon of its own; the Saga one — Sagas are what it counts.
  storied: '', // ms-saga
  'read-ahead': '', // ms-saga
  ascend: '', // ms-ability-ascend
  // Space sculptor has no icon of its own; the party one — it sorts the
  // creatures into groups.
  'space-sculptor': '', // ms-ability-party
  // No flanking icon anywhere in the font; it's a block trigger, so the
  // combat-condition one.
  flanking: '', // ms-ability-combat-condition
  // No banding icon in the font; party's — creatures fighting as a group.
  banding: '', // ms-ability-party
  'bands-with-other': '', // ms-ability-party
  riot: '', // ms-ability-riot
  // No unleash icon anywhere in the font; it's riot's sibling (an optional
  // +1/+1 counter as it enters), so riot's.
  unleash: '', // ms-ability-riot
  infect: '', // ms-ability-infect
  // No wither icon anywhere in the font; it deals damage as -1/-1
  // counters, so the -1/-1 counter's.
  wither: '', // ms-counter-minus
  'umbra-armor': '', // ms-ability-totem-armor
  // No phasing icon anywhere in the font; fading's — a permanent going
  // out of the game for a while — reads closest.
  phasing: '', // ms-ability-fading
  // No rebound icon in the font; phasing's, a thing that goes away and comes
  // back.
  rebound: '', // ms-ability-fading
  decayed: '', // ms-ability-decayed
  // Landwalk: Arena's own icons for the five basic types. Desert has none
  // anywhere in the font, and landwalk is conditional unblockability, so
  // desertwalk borrows the Duels icon for that.
  plainswalk: '', // ms-ability-plainswalk
  islandwalk: '', // ms-ability-islandwalk
  swampwalk: '', // ms-ability-swampwalk
  mountainwalk: '', // ms-ability-mountainwalk
  forestwalk: '', // ms-ability-forestwalk
  desertwalk: '', // ms-ability-duels-unblockable
  // The kinds with no keyword of their own (nonbasic, artifact, a chosen Gate):
  // the same.
  landwalk: '', // ms-ability-duels-unblockable
  // The sun and moon printed in a day/night card's own frame, which tell the
  // two faces apart; Arena's single daybound/nightbound icon doesn't.
  daybound: '', // ms-dfc-day
  nightbound: '', // ms-dfc-night
  // Arena's own changeling icon. Changeling is every creature type, which
  // the engine keeps out of a permanent's type line, so this icon is where
  // a player sees it.
  changeling: '', // ms-ability-changeling
}

/** The board's markers for a player's or a permanent's state — counters,
 * the monarch, the initiative, a die result — from the same font, drawn by
 * `MarkerIcon`. They replaced colour emoji (🤖 🎟️ 👑 🎲 …), which each
 * system draws in its own style and which sat beside the font's keyword
 * icons as a second, unrelated set. `scripts/keyword-icons.mjs` turns each
 * into an outline (`MARKER_ICON`); re-run it when this table changes. The
 * markers the font has nothing for are drawn by hand in `MarkerIcon`. */
export const MARKER_GLYPH = {
  poison: '', // ms-ability-toxic
  energy: '', // ms-e
  rad: '', // ms-counter-rad
  contract: '', // ms-artist-nib
  ticket: '', // ms-ticket
  die: '', // ms-ability-d20
  monarch: '', // ms-ability-role-royal
  initiative: '', // ms-ability-dungeon
  story: '', // ms-counter-lore
  blessing: '', // ms-ability-ascend
  shield: '', // ms-counter-shield
  day: '', // ms-dfc-day
  night: '', // ms-dfc-night
  paw: '', // ms-paw
} as const

/** The shapes a planeswalker's loyalty is printed in: a cost that adds
 * counters, one that removes them, one that does neither, and the starting
 * loyalty in the card's corner. The number goes on top as ordinary text
 * (see `LoyaltyBadge`), rather than through the package's per-number
 * classes. */
export const LOYALTY_GLYPH = {
  up: '', // ms-loyalty-up
  down: '', // ms-loyalty-down
  zero: '', // ms-loyalty-zero
  start: '', // ms-loyalty-start
} as const

/** How a keyword reads in words, for the icon's accessible name. */
export const keywordLabel = (keyword: Keyword): string => keyword.replaceAll('-', ' ')

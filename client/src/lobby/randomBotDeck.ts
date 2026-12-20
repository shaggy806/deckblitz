import { BRACKET2_PLAYER_DECKS, CASUAL_DECKS, SAMPLE_DECKS, STRONG_DECKS, UPGRADED_DECKS, botPool } from 'engine/client'
import type { SampleDeck } from 'engine/client'
import type { SeatStatus, WireDeck } from 'protocol'

/** How strong a deck a bot is dealt: a themed deck (an average of real
 * Bracket 1 decks, since 2026-12-18), a precon as printed, an upgraded
 * precon, or a strong deck (an average of real Bracket 4 decks, or one a
 * player gave). The host picks one per bot, by which of
 * a seat's four "Add bot" buttons they press (`SeatBoard`). */
export type BotDeckPool = 'casual' | 'precon' | 'upgraded' | 'strong'

/** Whether `value` names a pool: a blitz link's `against`. */
export const isBotDeckPool = (value: unknown): value is BotDeckPool =>
  value === 'casual' || value === 'precon' || value === 'upgraded' || value === 'strong'

/** The pools in the order the lobby offers them, each with its button's
 * label and what it says on hover: on a seat's own button (`hint`), and on
 * the one that fills the whole table at that strength (`fillHint`). Players
 * see them as the Commander brackets they play at (the user, 2026-11-24): 1
 * for a themed deck, 2 for a precon as printed, 3 for an upgraded one, 4 for
 * a strong deck. The last is "4+" since the 2026-12-14 bracket update
 * capped Bracket 4 at six Game Changers, which six of its averages are over
 * (the user, 2026-12-18: the button says what power a deck is tested
 * against, and a bot on a Bracket 5 list plays about as a person does on a
 * Bracket 4 one).
 * The hints still say where the decks come from, which the number doesn't.
 * Where the buttons sit in a row under one "Bracket" (a seat's Add bot,
 * Fill with bots), each shows its `bracket` alone: "Bracket 2" three times
 * over didn't fit a seat at four seats on a 1366px screen. */
export const BOT_DECK_POOLS: readonly {
  pool: BotDeckPool
  label: string
  bracket: string
  hint: string
  fillHint: string
}[] = [
  {
    pool: 'casual',
    label: 'Bracket 1',
    bracket: '1',
    hint: 'Add a Bracket 1 bot (an EDHREC average of themed decks)',
    fillHint: 'Fill empty seats with Bracket 1 bots (EDHREC averages of themed decks)',
  },
  {
    pool: 'precon',
    label: 'Bracket 2',
    bracket: '2',
    hint: "Add a Bracket 2 bot (a random precon or a player's deck)",
    fillHint: "Fill empty seats with Bracket 2 bots (random precons or players' decks)",
  },
  {
    pool: 'upgraded',
    label: 'Bracket 3',
    bracket: '3',
    hint: 'Add a Bracket 3 bot (a random upgraded precon)',
    fillHint: 'Fill empty seats with Bracket 3 bots (random upgraded precons)',
  },
  {
    pool: 'strong',
    label: 'Bracket 4+',
    bracket: '4+',
    hint: "Add a Bracket 4+ bot (an EDHREC average or a player's deck)",
    fillHint:
      "Fill empty seats with Bracket 4+ bots (EDHREC averages or players' decks)",
  },
]

/** What players call pool `pool`: "Bracket 3". */
export const poolLabel = (pool: BotDeckPool): string => BOT_DECK_POOLS.find((p) => p.pool === pool)?.label ?? pool

/** The decks a pool deals from: the Bracket 1 averages, the precons, the
 * upgraded precons, or the strong decks. */
export function botDecksOf(pool: BotDeckPool): readonly SampleDeck[] {
  // Less any deck kept from the bots because they pilot it too badly
  // (`SampleDeck.bots`: Jeskai Striker (Upgraded)).
  // Bracket 2 is the precons and the decks players gave for it
  // (`BRACKET2_PLAYER_DECKS`, since 2026-12-20).
  const decks = {
    casual: CASUAL_DECKS,
    precon: [...SAMPLE_DECKS, ...BRACKET2_PLAYER_DECKS],
    upgraded: UPGRADED_DECKS,
    strong: STRONG_DECKS,
  }
  return botPool(decks[pool])
}

/**
 * The deck one of the lobby's "Add bot" buttons gives a bot: one of `from`'s
 * decks (`botDecksOf`) at random — one no other seat at the table is
 * already playing, while there is one. `random` is `Math.random`, passed in
 * for tests.
 */
export function randomBotDeck(
  seats: readonly SeatStatus[],
  random: () => number = Math.random,
  from: BotDeckPool = 'precon',
): WireDeck {
  const decks = botDecksOf(from)
  const taken = new Set(seats.flatMap((s) => (s.deck === null ? [] : [s.deck.name])))
  const free = decks.filter((d) => !taken.has(d.name))
  const pool: readonly SampleDeck[] = free.length > 0 ? free : decks
  const deck = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
  return {
    cards: deck.cards,
    commanders: deck.commanders,
    name: deck.name,
    // Its precon's art, as the deck builder shows the starter.
    ...(deck.printings !== undefined ? { printings: deck.printings } : {}),
  }
}

/**
 * Decks for `count` bots at once, all different from each other and from
 * `taken` (the names already at the table) while `from`'s decks last — a
 * blitz game's three opponents, picked before its room exists.
 */
export function randomBotDecks(
  count: number,
  taken: readonly string[] = [],
  random: () => number = Math.random,
  from: BotDeckPool = 'precon',
): WireDeck[] {
  const picked: WireDeck[] = []
  for (let i = 0; i < count; i += 1) {
    const names = [...taken, ...picked.map((d) => d.name ?? '')]
    const seats = names.map((name) => ({ deck: { name, commanders: [] } }) as unknown as SeatStatus)
    picked.push(randomBotDeck(seats, random, from))
  }
  return picked
}

import { describe, expect, it } from 'vitest'
import {
  BENCH_DECKS,
  BRACKET2_PLAYER_DECKS,
  CASUAL_DECKS,
  SAMPLE_DECKS,
  STARTER_DECKS,
  STRONG_DECKS,
  UPGRADED_DECKS,
} from 'engine/client'
import type { SeatStatus } from 'protocol'
import { isBotDeckPool, randomBotDeck, randomBotDecks } from './randomBotDeck.ts'

/** What a Bracket 2 bot is dealt from: the precons, then the decks players
 * gave for it (2026-12-20). */
const BRACKET2 = [...SAMPLE_DECKS, ...BRACKET2_PLAYER_DECKS]

const seatWith = (name: string | null): SeatStatus =>
  ({ deck: name === null ? null : { name, commanders: [] } }) as unknown as SeatStatus

describe('randomBotDeck', () => {
  it('picks among the starter decks by the random number', () => {
    expect(randomBotDeck([], () => 0).name).toBe(BRACKET2[0].name)
    expect(randomBotDeck([], () => 0.999).name).toBe(BRACKET2.at(-1)?.name)
  })

  it('can give any starter deck, not only the bench ones', () => {
    const picked = new Set(BRACKET2.map((_, i) => randomBotDeck([], () => (i + 0.5) / BRACKET2.length).name))
    expect(picked).toEqual(new Set(BRACKET2.map((d) => d.name)))
    expect(picked.size).toBeGreaterThan(BENCH_DECKS.length)
  })

  it('skips a deck another seat already plays', () => {
    const seats = [seatWith(SAMPLE_DECKS[0].name), seatWith(null)]
    expect(randomBotDeck(seats, () => 0).name).toBe(SAMPLE_DECKS[1].name)
  })

  it('repeats one when every starter deck is taken', () => {
    const seats = BRACKET2.map((d) => seatWith(d.name))
    const deck = randomBotDeck(seats, () => 0)
    expect(deck.name).toBe(SAMPLE_DECKS[0].name)
    expect(deck.cards).toEqual(SAMPLE_DECKS[0].cards)
    expect(deck.commanders).toEqual(SAMPLE_DECKS[0].commanders)
  })
})

describe("a player's Bracket 2 deck", () => {
  it('is dealt to a Bracket 2 bot, credited, and is no starter deck', () => {
    const deck = BRACKET2_PLAYER_DECKS.find((d) => d.name === 'Nick Fury by Shaggy5405')
    expect(deck?.credit).toMatchObject({ author: 'Shaggy5405', title: 'The Avengers Initiative' })
    expect(deck?.cards).toHaveLength(99)
    expect(randomBotDeck([], () => 0.999).name).toBe('Nick Fury by Shaggy5405')
    expect(STARTER_DECKS.map((d) => d.name)).not.toContain('Nick Fury by Shaggy5405')
    for (const d of BRACKET2_PLAYER_DECKS) expect(d.name).toMatch(/ by /)
  })
})

describe('randomBotDecks', () => {
  it('gives each bot a different deck, none the table already plays', () => {
    const decks = randomBotDecks(3, [SAMPLE_DECKS[0].name], () => 0)
    expect(decks.map((d) => d.name)).toEqual([SAMPLE_DECKS[1].name, SAMPLE_DECKS[2].name, SAMPLE_DECKS[3].name])
  })
})

describe('the upgraded pool', () => {
  it('deals the upgraded precons, still one per seat', () => {
    expect(randomBotDeck([], () => 0, 'upgraded').name).toBe(UPGRADED_DECKS[0].name)
    const decks = randomBotDecks(3, [], () => 0, 'upgraded')
    expect(decks.map((d) => d.name)).toEqual(UPGRADED_DECKS.slice(0, 3).map((d) => d.name))
  })
})

describe('a deck kept from the bots', () => {
  it('is never dealt, however the dice fall, and is still a starter deck', () => {
    const kept = UPGRADED_DECKS.filter((d) => d.bots === false).map((d) => d.name)
    expect(kept).toContain('Jeskai Striker (Upgraded)')
    for (let i = 0; i < UPGRADED_DECKS.length; i += 1) {
      const deck = randomBotDeck([], () => (i + 0.5) / UPGRADED_DECKS.length, 'upgraded')
      expect(kept).not.toContain(deck.name)
    }
    expect(STARTER_DECKS.map((d) => d.name)).toContain('Jeskai Striker (Upgraded)')
  })
})

describe('the Bracket 1 pool', () => {
  it('deals the Bracket 1 averages, three different ones for a blitz', () => {
    const decks = randomBotDecks(3, [], () => 0, 'casual')
    expect(decks.map((d) => d.name)).toEqual(CASUAL_DECKS.slice(0, 3).map((d) => d.name))
    expect(isBotDeckPool('casual')).toBe(true)
    expect(isBotDeckPool('cedh')).toBe(false)
  })
})

describe('the strong pool', () => {
  it('deals the strong decks: the averages, then the players’ own, each named for what it is', () => {
    const decks = randomBotDecks(3, [], () => 0, 'strong')
    expect(decks.map((d) => d.name)).toEqual(STRONG_DECKS.slice(0, 3).map((d) => d.name))
    for (const deck of STRONG_DECKS) expect(deck.name).toMatch(deck.credit === undefined ? / \(Average\)$/ : / by /)
  })

  // A player is offered them all the same, since 2026-11-24, as a list of
  // their own (`decks.ts`'s `listStrongDecks`).
  it("is no part of the engine's starter decks, whose indexes are saved", () => {
    const starters = new Set(STARTER_DECKS.map((d) => d.name))
    expect(STRONG_DECKS.filter((d) => starters.has(d.name))).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import type { LegalAction } from 'engine/client'

import { castNowLabel, castWayLabel, castWayRow, loneWayLabel, needsOwnButton, wayLabels } from './castWay.ts'
import type { WayNames } from './castWay.ts'

describe('needsOwnButton', () => {
  it('a cast that sacrifices a permanent, or asks for help paying, has a button of its own', () => {
    expect(needsOwnButton({ kind: 'cast-spell', emergeSacrifice: { object: 'obj-1' } })).toBe(true)
    expect(needsOwnButton({ kind: 'cast-spell', assist: 'bob' })).toBe(true)
  })

  it('a cast that returns or taps a permanent of yours has a button of its own', () => {
    expect(needsOwnButton({ kind: 'cast-spell', sneakReturn: { object: 'obj-1' } })).toBe(true)
    expect(needsOwnButton({ kind: 'cast-spell', webSlingingReturn: { object: 'obj-1' } })).toBe(true)
    expect(needsOwnButton({ kind: 'cast-spell', harmonizeTap: { object: 'obj-1' } })).toBe(true)
  })

  it('a plain cast, or a land, is a click on the card', () => {
    expect(needsOwnButton({ kind: 'cast-spell' })).toBe(false)
    expect(needsOwnButton({ kind: 'play-land' })).toBe(false)
  })
})

type Cast = Extract<LegalAction, { kind: 'cast-spell' }>
type CastNow = Extract<LegalAction, { kind: 'cast-now' }>

const names = {
  view: {
    objects: {
      'obj-1': { zone: 'exile', owner: 'alice' },
      'obj-7': { cardName: 'Courser of Kruphix' },
      'obj-8': { cardName: 'Clone', faceName: 'Clone', copyOf: 'Serra Angel' },
    },
  },
  seats: [{ player: 'alice' }, { player: 'bob', displayName: 'Robin' }, { player: 'carol' }],
  seat: 'alice',
} as unknown as WayNames

const way = (more: Partial<Cast>): Cast =>
  ({ kind: 'cast-spell', card: 'obj-1', cardName: 'Grizzly Bears', manaCost: '{1}{G}', ...more }) as unknown as Cast
/** What the one way to play a card is called on its button beside the card. */
const wayLabel = (a: Parameters<typeof wayLabels>[0][number]): string => wayLabels([a], names)[0]

describe('what a way to play a card is called', () => {
  it('names the card, what tells the way apart, and its cost', () => {
    expect(castWayLabel(way({}), names)).toBe('Cast Grizzly Bears')
    expect(castWayRow(way({ kicked: true, kickerCost: '{4}' }), names)).toBe('Cast Grizzly Bears (kicked {4}) — {1}{G}')
    expect(castWayRow(way({ via: 'blitz', manaCost: '{3}{R}' }), names)).toBe('Cast Grizzly Bears (blitz) — {3}{R}')
  })

  it('leaves the card out beside the card itself, and names a permission only when told to', () => {
    const land = { kind: 'play-land', card: 'obj-1', cardName: 'Forest', graveyardGrant: { source: 'obj-7' } } as unknown as Extract<
      LegalAction,
      { kind: 'play-land' }
    >
    expect(wayLabel(land)).toBe('Play')
    const other = { ...land, graveyardGrant: { source: 'obj-8' } } as unknown as typeof land
    expect(wayLabels([land, other], names)).toEqual(['Play via Courser of Kruphix', 'Play via Serra Angel'])
    expect(castWayLabel(land, names)).toBe('Play Forest (via Courser of Kruphix)')
  })

  it("leaves out a permission that where the list is already says (a library's top card)", () => {
    expect(castWayLabel(way({ via: 'library-top' }), names)).toBe('Cast Grizzly Bears')
    expect(castWayLabel(way({ via: 'library-top', kicked: true, kickerCost: '{4}' }), names)).toBe('Cast Grizzly Bears (kicked {4})')
    expect(wayLabel(way({ via: 'graveyard-permission' }))).toBe('Cast')
    // Exile's popup: Ugin's free Chalice, kicked or not.
    expect(wayLabel(way({ via: 'impulse', free: true }))).toBe('Cast free')
    expect(wayLabel(way({ via: 'impulse', free: true, kicked: true, kickerCost: '{2}{2}' }))).toBe('Cast free, kicked {2}{2}')
    expect(wayLabel(way({ via: 'escape' }))).toBe('Cast escape')
  })

  it('says which half of the card each way plays, where they differ', () => {
    // Bonecrusher Giant under Dauthi Voidwalker: "Cast free" was on both buttons.
    const free = { via: 'impulse', free: true, manaCost: '{0}' } as const
    expect(wayLabels([way({ ...free, cardName: 'Bonecrusher Giant' }), way({ ...free, cardName: 'Stomp', face: 1 })], names)).toEqual([
      'Cast Bonecrusher Giant (free)',
      'Cast Stomp (free)',
    ])
  })

  it('says what each way costs, where that differs and the words do not hold it', () => {
    // Think Twice with Lier, Disciple of the Drowned out: its own flashback, and the one he gives.
    const own = way({ via: 'flashback', manaCost: '{2}{U}', graveyardGrant: { source: 'obj-1' } } as Partial<Cast>)
    const given = way({ via: 'flashback', manaCost: '{1}{U}', graveyardGrant: { source: 'obj-7' } } as Partial<Cast>)
    expect(wayLabels([own, given], names)).toEqual(['Cast flashback — {2}{U}', 'Cast via Courser of Kruphix, flashback — {1}{U}'])
    // Mulldrifter's evoke names its cost already.
    expect(wayLabels([way({ manaCost: '{4}{U}' }), way({ evoke: true, evokeCost: '{2}{U}', manaCost: '{2}{U}' })], names)).toEqual([
      'Cast — {4}{U}',
      'Cast evoke {2}{U}',
    ])
    // Free, kicked or not: nothing but the kicker is paid.
    const chalice = { via: 'impulse', free: true } as const
    expect(wayLabels([way({ ...chalice, manaCost: '{0}' }), way({ ...chalice, kicked: true, kickerCost: '{2}', manaCost: '{2}' })], names)).toEqual([
      'Cast free',
      'Cast free, kicked {2}',
    ])
  })

  it('says of a lone way what lets it be cast, and which half it is', () => {
    const lone = (more: Partial<Cast>, card = 'Grizzly Bears'): string => loneWayLabel(way(more), card, 'their hand')
    expect(lone({ via: 'flashback' })).toBe('Cast (flashback)')
    expect(lone({ via: 'retrace', viaText: 'retrace, discarding a land card' })).toBe('Cast (retrace, discarding a land card)')
    expect(lone({ via: 'graveyard-permission' })).toBe('Cast from graveyard')
    expect(lone({ via: 'other-hand' })).toBe('Cast from their hand')
    expect(lone({ via: 'face-down' })).toBe('Cast face down')
    // The creature a card is once its Adventure has resolved, not the Adventure.
    expect(lone({ via: 'adventure' })).toBe('Cast from exile')
    // Murderous Rider under Haldan, who has only noncreature spells cast.
    expect(lone({ via: 'impulse', cardName: 'Swift End' }, 'Murderous Rider')).toBe('Cast Swift End from exile')
  })

  it('names a permanent on the board as its tile does: a Clone by what it copies', () => {
    const clone = { object: 'obj-8', cardName: 'Clone' }
    expect(castWayLabel(way({ sneakReturn: clone } as Partial<Cast>), names)).toBe('Cast Grizzly Bears (returning Serra Angel)')
    expect(castWayLabel(way({ webSlingingReturn: clone } as Partial<Cast>), names)).toBe('Cast Grizzly Bears (returning Serra Angel)')
    expect(castWayLabel(way({ harmonizeTap: { ...clone, power: 4 } } as Partial<Cast>), names)).toBe('Cast Grizzly Bears (tapping Serra Angel (−4))')
    expect(castWayLabel(way({ via: 'emerge', emergeSacrifice: { ...clone, manaValue: 5 } } as Partial<Cast>), names)).toBe(
      'Cast Grizzly Bears (emerge, sacrificing Serra Angel: −5)',
    )
  })

  it('names a player as the table does', () => {
    expect(castWayLabel(way({ otherChooser: 'bob' as Cast['otherChooser'] }), names)).toBe('Cast Grizzly Bears (Robin chooses)')
    expect(castWayLabel(way({ assist: 'bob' as Cast['assist'], assistMax: 3 }), names)).toBe(
      'Cast Grizzly Bears (assist: Robin may pay up to 3)',
    )
  })
})

describe('a button of a cast-now offer', () => {
  const offer = (more: Partial<CastNow> = {}): CastNow => ({ kind: 'cast-now', free: true, casts: [], cards: [], ...more }) as unknown as CastNow
  const label = (a: Partial<Cast>, o: Partial<CastNow> = {}): string => castNowLabel(way({ via: 'effect', ...a }), offer(o), names)

  it('tells apart two ways that only the menu used to', () => {
    // A cascade into a green creature under Defiler of Vigor.
    expect(label({ free: true })).toBe('Cast Grizzly Bears (free)')
    expect(label({ free: true, optionalLifeText: 'paying 2 life for Defiler of Vigor' })).toBe(
      'Cast Grizzly Bears (free, paying 2 life for Defiler of Vigor)',
    )
    // Evangelize's opponent of your choice.
    expect(label({ free: true, otherChooser: 'bob' as Cast['otherChooser'] })).toBe('Cast Grizzly Bears (free, Robin chooses)')
    expect(label({ free: true, otherChooser: 'carol' as Cast['otherChooser'] })).toBe('Cast Grizzly Bears (free, Carol chooses)')
    // And where it's paid for: an overload, an alternative cost.
    expect(label({ overload: true, overloadCost: '{6}{U}', manaCost: '{6}{U}' }, { free: false })).toBe(
      'Cast Grizzly Bears (overload {6}{U}) {6}{U}',
    )
  })

  it("names the keyword's cost a card is cast for from anywhere but the hand", () => {
    // Chandra, Torch of Defiance's "you may cast that card".
    const clone = { object: 'obj-8', cardName: 'Clone' }
    const emerge = { altCost: true, altCostText: 'emerge {5}{U}{U}', emergeSacrifice: { ...clone, manaValue: 5 }, manaCost: '{U}{U}' }
    expect(label(emerge as Partial<Cast>, { free: false })).toBe(
      'Cast Grizzly Bears (emerge {5}{U}{U}, sacrificing Serra Angel: −5) {U}{U}',
    )
    expect(label({ altCost: true, altCostText: 'dash {1}{R}', manaCost: '{1}{R}' }, { free: false })).toBe('Cast Grizzly Bears (dash {1}{R}) {1}{R}')
    expect(label({ evoke: true, evokeCost: '{0}', altCostText: 'exile a red card from your hand' }, { free: false })).toMatch(
      /^Cast Grizzly Bears \(evoke: exile a red card from your hand\)/,
    )
    // A free cast may be kicked as well (rule 118.9d).
    expect(label({ free: true, kicked: true, kickerCost: '{2}{2}', manaCost: '{2}{2}' })).toBe('Cast Grizzly Bears (free, kicked {2}{2})')
  })

  it("says how a card is cast from the graveyard, and then what's paid for it instead", () => {
    // Niv-Mizzet, Supreme's jump-start with Jodah out: for its mana cost, or {W}{U}{B}{R}{G}.
    const jump = { via: 'flashback', viaText: 'jump-start, discarding a card' } as const
    expect(wayLabel(way(jump))).toBe('Cast jump-start, discarding a card')
    expect(wayLabel(way({ ...jump, altCost: true, altCostText: 'pay {W}{U}{B}{R}{G}' }))).toBe(
      'Cast jump-start, discarding a card, pay {W}{U}{B}{R}{G}',
    )
    const retrace = { via: 'retrace', viaText: 'retrace, discarding a land card' } as const
    expect(wayLabel(way({ ...retrace, evoke: true, evokeCost: '{2}{U}' }))).toBe('Cast retrace, discarding a land card, evoke {2}{U}')
  })

  it("names an offering's permanent once", () => {
    const patron = { kicked: true, kickerKeyword: 'offering', kickerCost: 'sacrificing Goblin Piker: -{1}{R}', emergeSacrifice: { object: 'obj-8', cardName: 'Clone', manaValue: 2 } }
    expect(castWayLabel(way(patron as Partial<Cast>), names)).toBe('Cast Grizzly Bears (offering sacrificing Goblin Piker: -{1}{R})')
  })

  it('says how the offer has it paid for, and the mana only where that is the cost', () => {
    expect(label({}, { free: false })).toBe('Cast Grizzly Bears {1}{G}')
    expect(label({}, { free: false, madness: '{R}' })).toBe('Cast Grizzly Bears (madness {R})')
    expect(label({}, { free: false, byPayingEnergy: true })).toBe('Cast Grizzly Bears (pay {E} × its mana value)')
    expect(label({}, { free: false, alsoPaying: '{R}{R}' })).toBe('Cast Grizzly Bears (and {R}{R})')
    expect(label({ free: true }, { byPaying: '{3}', anyMana: true })).toBe('Cast Grizzly Bears (pay {3}, mana of any type)')
    expect(label({ kicked: true, kickerCost: '{4}', manaCost: '{5}{G}' }, { free: false })).toBe('Cast Grizzly Bears (kicked {4}) {5}{G}')
  })

  it('says where the card is when that is a graveyard', () => {
    const buried = (owner: string): WayNames =>
      ({ ...names, view: { objects: { 'obj-1': { zone: 'graveyard', owner } } } }) as unknown as WayNames
    const of = way({ via: 'effect', free: true })
    expect(castNowLabel(of, offer(), buried('alice'))).toBe('Cast Grizzly Bears from your graveyard (free)')
    expect(castNowLabel(of, offer(), buried('bob'))).toBe("Cast Grizzly Bears from Robin's graveyard (free)")
  })
})

/**
 * A scenario for each entry of `docs/manual-checks.md`, loadable from the
 * scenario builder's "Manual checks" list: the board its Setup describes,
 * one preset per board where an entry has several. The entry's own text
 * (what to do, what to look for) is read from the doc itself, by `title` —
 * which must match the entry's `###` heading exactly; a server test builds
 * every preset and checks each heading has one (`server/src/test/
 * manual-check-presets.test.ts`).
 *
 * Boards are written with `board()`: "you" are alice, at your own precombat
 * main unless said otherwise, and opponents are bots unless an entry needs
 * you to act for them (`human: true` — then "Sit" at their seat).
 */

import type { PlayerId } from 'engine/client'
import type { ScenarioCard, ScenarioSeat, ScenarioSpec, ScenarioStep } from 'protocol'

/** A card on a side: `"Mountain*3"` is three; an object for anything more. */
type Card =
  | string
  | {
      readonly name: string
      readonly n?: number
      readonly tapped?: boolean
      readonly sick?: boolean
      readonly counters?: Readonly<Record<string, number>>
      /** The name of a permanent on any side to attach to (the first found). */
      readonly attach?: string
      /** In exile: the name of a permanent on any side it was exiled with (the
       * first found) — what that permanent's "cards exiled with" it finds. */
      readonly exiledWith?: string
      readonly commander?: boolean
      /** An Attraction's printing, by collector number: the numbers it lights. */
      readonly collector?: string
    }

interface Side {
  readonly bf?: readonly Card[]
  readonly hand?: readonly Card[]
  readonly gy?: readonly Card[]
  readonly exile?: readonly Card[]
  /** Top first. */
  readonly lib?: readonly Card[]
  /** Commanders left in the command zone. */
  readonly cmd?: readonly string[]
  /** The sideboard: cards outside the game, for a wish — never beside a
   * commander (Commander games use none). */
  readonly side?: readonly Card[]
  /** A revealed companion, outside the game. */
  readonly companion?: string
  /** Cards to choose a companion from, asked as the board starts. */
  readonly askCompanion?: readonly string[]
  /** The Attraction deck, top first (rule 717.2), and the junkyard, oldest
   * first (717.6a): Attractions only. */
  readonly attractions?: readonly Card[]
  readonly junkyard?: readonly Card[]
  readonly life?: number
  readonly poison?: number
  /** Played by you ("Sit" at the seat), not a bot. */
  readonly human?: boolean
}

interface BoardOpts {
  readonly you: Side
  /** One opponent, or several (a 3-4 player table). */
  readonly opp?: Side | readonly Side[]
  /** Whose turn: "you", or an opponent's index (0 = bob). */
  readonly turn?: 'you' | number
  readonly step?: ScenarioStep
  readonly fill?: number
  /** Start before the first turn: the mulligans, then the opening-hand
   * actions. Hands and libraries only; a hand of under seven is topped up from
   * the library. `turn` says who starts. */
  readonly openingHands?: true
  /** Planechase: the plane the table is on, then the planar deck under it. */
  readonly planes?: readonly string[]
  /** What the planar die shows the first time it's rolled. */
  readonly planarRoll?: 'planeswalker' | 'chaos' | 'blank'
}

export interface ManualCheckPreset {
  /** The entry's `###` heading in docs/manual-checks.md. */
  readonly title: string
  /** Which board, for an entry with several. */
  readonly variant?: string
  readonly spec: ScenarioSpec
}

const PLAYERS = ['alice', 'bob', 'carol', 'dave'] as unknown as readonly PlayerId[]

function expand(card: Card): Exclude<Card, string>[] {
  if (typeof card !== 'string') return Array.from({ length: card.n ?? 1 }, () => card)
  const m = /^(.*)\*(\d+)$/.exec(card)
  const name = m ? m[1] : card
  const n = m ? Number(m[2]) : 1
  return Array.from({ length: n }, () => ({ name }))
}

export function board(opts: BoardOpts): ScenarioSpec {
  const opps = opts.opp === undefined ? [{}] : Array.isArray(opts.opp) ? (opts.opp as readonly Side[]) : [opts.opp as Side]
  const sides: readonly Side[] = [opts.you, ...opps]
  const cards: ScenarioCard[] = []
  const pendingAttach: { key: string; to: string }[] = []
  const pendingLinks: { key: string; to: string }[] = []
  let next = 1
  sides.forEach((side, i) => {
    const owner = PLAYERS[i]
    const put = (list: readonly Card[] | undefined, zone: ScenarioCard['zone']) => {
      for (const card of (list ?? []).flatMap(expand)) {
        const key = `m${next++}`
        cards.push({
          key,
          name: card.name,
          owner,
          zone,
          ...(card.commander ? { commander: true } : {}),
          ...(card.collector !== undefined ? { collector: card.collector } : {}),
          ...(zone === 'battlefield' && card.tapped ? { tapped: true } : {}),
          ...(zone === 'battlefield' && card.sick ? { sick: true } : {}),
          ...(zone === 'battlefield' && card.counters ? { counters: card.counters } : {}),
        })
        if (zone === 'battlefield' && card.attach !== undefined) pendingAttach.push({ key, to: card.attach })
        if (zone === 'exile' && card.exiledWith !== undefined) pendingLinks.push({ key, to: card.exiledWith })
      }
    }
    put(side.bf, 'battlefield')
    put(side.hand, 'hand')
    put(side.gy, 'graveyard')
    put(side.exile, 'exile')
    put(side.lib, 'library')
    put(side.side, 'sideboard')
    put(side.attractions, 'attractions')
    put(side.junkyard, 'junkyard')
    for (const name of side.companion === undefined ? [] : [side.companion]) {
      cards.push({ key: `m${next++}`, name, owner, zone: 'sideboard', companion: 'revealed' })
    }
    for (const name of side.askCompanion ?? []) {
      cards.push({ key: `m${next++}`, name, owner, zone: 'sideboard', companion: 'ask' })
    }
    put(
      (side.cmd ?? []).map((name) => ({ name, commander: true })),
      'command',
    )
  })
  const withAttach = cards.map((c) => {
    const want = pendingAttach.find((p) => p.key === c.key)
    if (want === undefined) return c
    const host = cards.find((h) => h.zone === 'battlefield' && h.name === want.to && h.key !== c.key)
    if (host === undefined) throw new Error(`nothing named ${want.to} to attach ${c.name} to`)
    return { ...c, attachedTo: host.key }
  }).map((c) => {
    const want = pendingLinks.find((p) => p.key === c.key)
    if (want === undefined) return c
    const source = cards.find((h) => h.zone === 'battlefield' && h.name === want.to)
    if (source === undefined) throw new Error(`nothing named ${want.to} for ${c.name} to be exiled with`)
    return { ...c, exiledWith: source.key }
  })
  const seats: ScenarioSeat[] = sides.map((side, i) => ({
    player: PLAYERS[i],
    life: side.life ?? 40,
    bot: i > 0 && side.human !== true,
    ...(side.poison !== undefined ? { poison: side.poison } : {}),
  }))
  return {
    seats,
    cards: withAttach,
    active: opts.turn === undefined || opts.turn === 'you' ? PLAYERS[0] : PLAYERS[opts.turn + 1],
    step: opts.step ?? 'precombat-main',
    libraryFill: opts.fill ?? 40,
    ...(opts.openingHands ? { openingHands: true as const } : {}),
    ...(opts.planes !== undefined ? { planes: opts.planes } : {}),
    ...(opts.planarRoll !== undefined ? { planarRoll: opts.planarRoll } : {}),
  }
}

/** The seven cards Serum Powder's checks draw. */
const POWDER_NEXT_HAND = ['Grizzly Bears', 'Hill Giant', 'Island', 'Mountain', 'Plains', 'Swamp', 'Shock']
/** A library whose top seven a bot keeps as a hand (Karn Liberated's restarts). */
const KARN_KEEPABLE = ['Plains*3', 'Forest', 'Grizzly Bears', 'Llanowar Elves', 'Hill Giant']
/** A hand a bot keeps, with a Leyline it begins the game with. */
const BOT_KEEPS_LEYLINE = ['Leyline of Sanctity', 'Plains*3', 'Grizzly Bears', 'Hill Giant', 'Shock']
/** The top ten Manifold Insights reveals: four nonland cards and six Islands. */
const MANIFOLD_TEN = ['Lightning Bolt', 'Island', 'Counterspell', 'Island', 'Grizzly Bears', 'Island', 'Hill Giant', 'Island*3']

const preset = (title: string, spec: ScenarioSpec, variant?: string): ManualCheckPreset => ({
  title,
  spec,
  ...(variant !== undefined ? { variant } : {}),
})

export const MANUAL_CHECK_PRESETS: readonly ManualCheckPreset[] = [
  // --- Spells, copies and mana from unusual places (2026-10-03, first round) --------
  preset(
    'Feather: your spell on your creature returns at the end step',
    board({
      you: { bf: ['Feather, the Redeemed', 'Grizzly Bears', 'Forest'], hand: ['Giant Growth'] },
    }),
  ),
  preset(
    'Feather: a countered spell isn\'t exiled',
    board({
      you: { bf: ['Feather, the Redeemed', 'Grizzly Bears', 'Forest', 'Island*2'], hand: ['Giant Growth', 'Counterspell'] },
    }),
  ),
  preset(
    'Feather: the spell still returns after Feather leaves',
    board({
      you: { bf: ['Feather, the Redeemed', 'Grizzly Bears', 'Forest', 'Island'], hand: ['Giant Growth', 'Unsummon'] },
    }),
  ),
  preset(
    'Feather: choosing between two exile effects (Rest in Peace)',
    board({
      you: { bf: ['Feather, the Redeemed', 'Grizzly Bears', 'Forest'], hand: ['Giant Growth'] },
      opp: { bf: ['Rest in Peace'] },
    }),
  ),
  preset(
    'Feather: flashback spell, Feather\'s exile first',
    board({
      you: { bf: ['Feather, the Redeemed', 'Grizzly Bears', 'Island'], gy: ['Defy Gravity'] },
    }),
  ),
  preset(
    'Feather: flashback spell, flashback\'s exile first',
    board({
      you: { bf: ['Feather, the Redeemed', 'Grizzly Bears', 'Island'], gy: ['Defy Gravity'] },
    }),
  ),
  preset(
    'Feather: Adventure spell, Feather\'s exile first',
    board({
      you: { bf: ['Feather, the Redeemed', 'Grizzly Bears', 'Swamp*2', 'Plains'], hand: ['Murderous Rider'] },
    }),
  ),
  preset(
    'Feather: Adventure spell, on an adventure instead',
    board({
      you: { bf: ['Feather, the Redeemed', 'Grizzly Bears', 'Swamp*4', 'Plains*2'], hand: ['Murderous Rider'] },
    }),
  ),
  preset(
    'Feather: a spell on an opponent\'s creature goes to the graveyard',
    board({
      you: { bf: ['Feather, the Redeemed', 'Forest'], hand: ['Giant Growth'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Zada: one copy per other creature, in the order you pick',
    board({
      you: { bf: ['Zada, Hedron Grinder', 'Grizzly Bears*2', 'Argothian Enchantress', 'Forest'], hand: ['Giant Growth'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Zada: only one other creature, no prompt',
    board({
      you: { bf: ['Zada, Hedron Grinder', 'Grizzly Bears', 'Forest'], hand: ['Giant Growth'] },
    }),
  ),
  preset(
    'Zada: a spell on Zada and another creature isn\'t copied',
    board({
      you: { bf: ['Zada, Hedron Grinder', 'Grizzly Bears*2', 'Forest', 'Plains'], hand: ['Seeds of Strength'] },
    }),
  ),
  preset(
    'Zada: all three targets on Zada copies the whole spell',
    board({
      you: { bf: ['Zada, Hedron Grinder', 'Grizzly Bears*2', 'Forest', 'Plains'], hand: ['Seeds of Strength'] },
    }),
  ),
  preset(
    'Zada: two tokens from one stack each get a copy',
    board({
      you: { bf: ['Zada, Hedron Grinder', 'Plains*2', 'Forest'], hand: ['Raise the Alarm', 'Giant Growth'] },
    }),
  ),
  preset(
    'Zada: a countered spell is still copied',
    board({
      you: { bf: ['Zada, Hedron Grinder', 'Grizzly Bears*2', 'Forest', 'Island*2'], hand: ['Giant Growth', 'Counterspell'] },
    }),
  ),
  preset(
    'Ivy: copying an opponent\'s pump spell onto Ivy',
    board({
      you: { bf: ['Ivy, Gleeful Spellthief'] },
      opp: { human: true, bf: ['Grizzly Bears', 'Forest'], hand: ['Giant Growth'] },
      turn: 0,
    }),
  ),
  preset(
    'Ivy: answering No makes no copy',
    board({
      you: { bf: ['Ivy, Gleeful Spellthief'] },
      opp: { human: true, bf: ['Grizzly Bears', 'Forest'], hand: ['Giant Growth'] },
      turn: 0,
    }),
  ),
  preset(
    'Ivy: copying a Shock kills her, so it\'s optional',
    board({
      you: { bf: ['Ivy, Gleeful Spellthief', 'Grizzly Bears'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Shock'] },
      turn: 0,
    }),
  ),
  preset(
    'Ivy: no copy while she has shroud',
    board({
      you: { bf: ['Ivy, Gleeful Spellthief', { name: 'Lightning Greaves', attach: 'Ivy, Gleeful Spellthief' }] },
      opp: { human: true, bf: ['Grizzly Bears', 'Forest'], hand: ['Giant Growth'] },
      turn: 0,
    }),
  ),
  preset(
    'Ivy: a spell on two different creatures doesn\'t trigger',
    board({
      you: { bf: ['Ivy, Gleeful Spellthief', 'Grizzly Bears*2', 'Forest', 'Plains'], hand: ['Seeds of Strength'] },
    }),
  ),
  preset(
    'Ivy: one creature in every slot is copied onto Ivy',
    board({
      you: { bf: ['Ivy, Gleeful Spellthief', 'Grizzly Bears', 'Forest', 'Plains'], hand: ['Seeds of Strength'] },
    }),
  ),
  preset(
    'Ivy: a spell aimed at Ivy herself doesn\'t trigger',
    board({
      you: { bf: ['Ivy, Gleeful Spellthief', 'Forest'], hand: ['Giant Growth'] },
    }),
  ),
  preset(
    'Ivy: a spell aimed at a player doesn\'t trigger',
    board({
      you: { bf: ['Ivy, Gleeful Spellthief', 'Mountain'], hand: ['Shock'] },
    }),
  ),
  preset(
    'Mycosynth Lattice: any mana, and everything colorless',
    board({
      you: { bf: ['Mycosynth Lattice', 'Swamp*5'], hand: ['Serra Angel'] },
    }),
  ),
  preset(
    'Moritte of the Frost: a noncreature copy gets no counters',
    board({
      you: { bf: ['Sol Ring', 'Forest*2', 'Island*3'], hand: ['Moritte of the Frost'] },
    }),
  ),
  preset(
    'Karn, the Great Creator: until your next turn',
    board({
      you: { bf: ['Karn, the Great Creator', 'Sol Ring'] },
    }),
  ),
  preset(
    'Akiri, Fearless Voyager: an Equipment comes off its creature',
    board({
      you: { bf: ['Akiri, Fearless Voyager', 'Grizzly Bears', '+2 Mace', 'Plains*4'] },
    }),
  ),
  preset(
    'Dragonfire Blade: equip costs less per color',
    board({
      you: { bf: ['Dragonfire Blade', 'Akiri, Fearless Voyager', 'Grizzly Bears', 'Plains*2'] },
    }),
  ),
  preset(
    'Darksteel Garrison: fortify goes on a land',
    board({
      you: { bf: ['Darksteel Garrison', 'Plains*3', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Armed with Proof: a Clue can be equipped',
    board({
      you: { bf: ['Plains*5', 'Grizzly Bears'], hand: ['Armed with Proof'] },
    }),
  ),
  preset(
    'Cori-Steel Cutter: you may attach it to the Monk',
    board({
      you: { bf: ['Cori-Steel Cutter', 'Mountain*5'], hand: ['Shock*2'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Steam Vines: the land\'s controller picks the next land',
    board({
      you: { bf: ['Forest', 'Swamp', 'Mountain*3'], hand: ['Steam Vines'] },
    }),
  ),
  preset(
    'Krark: a lost flip returns the spell to your hand',
    board({
      you: { bf: ['Krark, the Thumbless', 'Mountain*6'], hand: ['Shock*3'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Krark: a won flip copies the spell with new targets',
    board({
      you: { bf: ['Krark, the Thumbless', 'Mountain*6'], hand: ['Shock*3'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Krark: countered after a lost flip, the spell stays in the graveyard',
    board({
      you: { bf: ['Krark, the Thumbless', 'Mountain*3', 'Island*6'], hand: ['Shock*3', 'Counterspell*3'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Krark: countered before a won flip, the copy is still made',
    board({
      you: { bf: ['Krark, the Thumbless', 'Mountain*3', 'Island*6'], hand: ['Shock*3', 'Counterspell*3'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Dawn Charm: counters a spell that targets you',
    board({
      you: { bf: ['Plains*2'], hand: ['Dawn Charm'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Shock'] },
      turn: 0,
    }),
  ),
  preset(
    'Rebuff the Wicked: can\'t counter a spell aimed at you',
    board({
      you: { bf: ['Plains'], hand: ['Rebuff the Wicked'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Shock'] },
      turn: 0,
    }),
  ),
  preset(
    'Rebuff the Wicked: counters a spell aimed at your creature',
    board({
      you: { bf: ['Grizzly Bears', 'Plains'], hand: ['Rebuff the Wicked'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Shock'] },
      turn: 0,
    }),
  ),
  preset(
    'Dawn Charm: can\'t counter a spell aimed at your creature',
    board({
      you: { bf: ['Grizzly Bears', 'Plains*2'], hand: ['Dawn Charm'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Shock'] },
      turn: 0,
    }),
  ),
  preset(
    'Rebuff the Wicked: fails if the creature is blinked',
    board({
      you: { bf: ['Grizzly Bears', 'Plains*2'], hand: ['Rebuff the Wicked', 'Cloudshift'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Shock'] },
      turn: 0,
    }),
  ),
  preset(
    'Season of Growth: a spell on your creature draws a card',
    board({
      you: { bf: ['Season of Growth', 'Grizzly Bears', 'Forest'], hand: ['Giant Growth'] },
    }),
  ),
  preset(
    'Season of Growth: one spell at two of your creatures draws once',
    board({
      you: { bf: ['Season of Growth', 'Grizzly Bears*2', 'Forest', 'Plains'], hand: ['Seeds of Strength'] },
    }),
  ),
  preset(
    'Season of Growth: a spell on an opponent\'s creature draws nothing',
    board({
      you: { bf: ['Season of Growth', 'Forest'], hand: ['Giant Growth'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Season of Growth: two tokens entering give two scry 1s',
    board({
      you: { bf: ['Season of Growth', 'Plains*2'], hand: ['Raise the Alarm'] },
    }),
  ),
  preset(
    'Sevinne\'s Reclamation: cast from hand, no copy',
    board({
      you: { bf: ['Plains*3'], hand: ["Sevinne's Reclamation"], gy: ['Wall of Omens'] },
    }),
  ),
  preset(
    'Sevinne\'s Reclamation: flashback copies onto a new target',
    board({
      you: { bf: ['Plains*5'], gy: ["Sevinne's Reclamation", 'Wall of Omens', 'Elvish Visionary', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Sevinne\'s Reclamation: a copy left on the old target does nothing',
    board({
      you: { bf: ['Plains*5'], gy: ["Sevinne's Reclamation", 'Wall of Omens', 'Elvish Visionary'] },
    }),
  ),
  preset(
    'Glarb: your top card is face up to you only',
    board({
      you: { bf: ["Glarb, Calamity's Augur", 'Forest*4', 'Swamp', 'Island'], lib: ['Colossal Dreadmaw'] },
      opp: { human: true },
    }),
  ),
  preset(
    'Glarb: an X spell from the top needs X of 4 or more',
    board({
      you: { bf: ["Glarb, Calamity's Augur", 'Forest*2', 'Swamp*2', 'Island*2', 'Wastes'], lib: ['Stonecoil Serpent'] },
    }),
  ),
  preset(
    'Glarb: a big creature casts from the top like from hand',
    board({
      you: { bf: ["Glarb, Calamity's Augur", 'Forest*4', 'Swamp', 'Island'], lib: ['Colossal Dreadmaw', 'Forest'] },
    }),
  ),
  preset(
    'Glarb: a land on top uses your land drop',
    board({
      you: { bf: ["Glarb, Calamity's Augur", 'Swamp'], lib: ['Forest', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Glarb: a cheap spell on top can\'t be cast',
    board({
      you: { bf: ["Glarb, Calamity's Augur", 'Forest*2'], lib: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Thundermane Dragon: a big creature from the top has haste',
    board({
      you: { bf: ['Thundermane Dragon', 'Mountain*2', 'Forest*4'], lib: ['Craw Wurm'] },
    }),
  ),
  preset(
    'Thundermane Dragon: haste stays after the Dragon leaves',
    board({
      you: { bf: ['Thundermane Dragon', 'Mountain*2', 'Forest*4', 'Island'], hand: ['Unsummon'], lib: ['Craw Wurm'] },
    }),
  ),
  preset(
    'Thundermane Dragon: a small creature on top can\'t be cast',
    board({
      you: { bf: ['Thundermane Dragon', 'Forest*2'], lib: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Korlessa: a Dragon on top can be cast',
    board({
      you: { bf: ['Korlessa, Scale Singer', 'Mountain*4', 'Forest*2'], lib: ['Shivan Dragon'] },
    }),
  ),
  preset(
    'Korlessa: a non-Dragon on top can\'t be cast',
    board({
      you: { bf: ['Korlessa, Scale Singer', 'Forest*2'], lib: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Sigarda: a Human on top can be cast',
    board({
      you: { bf: ['Sigarda, Font of Blessings', 'Plains*2'], lib: ['Akroan Jailer'] },
    }),
  ),
  preset(
    'Sigarda: your other permanents have hexproof',
    board({
      you: { bf: ['Sigarda, Font of Blessings', 'Grizzly Bears', 'Plains*2'] },
      opp: { human: true, bf: ['Plains*2'], hand: ['Swords to Plowshares'] },
    }),
  ),
  preset(
    'Realmwalker: choose a type, then cast that type from the top',
    board({
      you: { bf: ['Forest*4', 'Island'], hand: ['Realmwalker'], lib: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Realmwalker: a creature of another type can\'t be cast',
    board({
      you: { bf: ['Forest*4', 'Island'], hand: ['Realmwalker'], lib: ['Llanowar Elves'] },
    }),
  ),
  preset(
    'Realmwalker: a changeling on top can be cast',
    board({
      you: { bf: ['Forest*3', 'Swamp'], hand: ['Realmwalker'], lib: ['Changeling Outcast'] },
    }),
  ),
  preset(
    'Emperor Mihail II: paying {1} makes a Merfolk',
    board({
      you: { bf: ['Emperor Mihail II', 'Island*5'], lib: ['Coral Merfolk'] },
    }),
  ),
  preset(
    'Emperor Mihail II: declining the {1} makes nothing',
    board({
      you: { bf: ['Emperor Mihail II', 'Island*5'], lib: ['Coral Merfolk'] },
    }),
  ),
  preset(
    'Hakoda: an Ally on top can be cast',
    board({
      you: { bf: ['Hakoda, Selfless Commander', 'Plains*3'], lib: ['Expedition Envoy'] },
    }),
  ),
  preset(
    'Hakoda: sacrificing it protects your creatures',
    board({
      you: { bf: ['Hakoda, Selfless Commander', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Elven Chorus: your creatures tap for any colour',
    board({
      you: { bf: ['Elven Chorus', 'Grizzly Bears', 'Llanowar Elves', 'Forest*4'], lib: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Crystal Skull: an artifact on top can be cast',
    board({
      you: { bf: ['Crystal Skull, Isu Spyglass', 'Island*3'], lib: ['Sol Ring'] },
    }),
  ),
  preset(
    'Crystal Skull: a legendary creature on top can be cast',
    board({
      you: { bf: ['Crystal Skull, Isu Spyglass', 'Island*2', 'Mountain*3'], lib: ['Krenko, Mob Boss'] },
    }),
  ),
  preset(
    'Crystal Skull: a nonhistoric card on top can\'t be cast',
    board({
      you: { bf: ['Crystal Skull, Isu Spyglass', 'Forest*2'], lib: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Mystic Forge: an artifact on top can be cast',
    board({
      you: { bf: ['Mystic Forge', 'Mountain*4'], lib: ['Sol Ring'] },
    }),
  ),
  preset(
    'Mystic Forge: a colourless land on top can\'t be played',
    board({
      you: { bf: ['Mystic Forge', 'Mountain*4'], lib: ['Wastes'] },
    }),
  ),
  preset(
    'Mystic Forge: a coloured creature on top can\'t be cast',
    board({
      you: { bf: ['Mystic Forge', 'Forest*2'], lib: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Mystic Forge: pay 1 life to exile the top card',
    board({
      you: { bf: ['Mystic Forge', 'Mountain*4'], lib: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Gonti: one trigger exiles the top card face down',
    board({
      you: { bf: ['Gonti, Canny Acquisitor', 'Grizzly Bears', 'Island*5'] },
      opp: { lib: ['Craw Wurm', 'Forest'] },
    }),
  ),
  preset(
    'Gonti: the opponent sees only a face-down card',
    board({
      you: { bf: ['Gonti, Canny Acquisitor', 'Grizzly Bears', 'Island*5'] },
      opp: { human: true, lib: ['Craw Wurm', 'Forest'] },
    }),
  ),
  preset(
    'Cyber Conversion: an opponent\'s creature turns face down as a 2/2',
    board({
      you: { bf: ['Island*2'], hand: ['Cyber Conversion'] },
      opp: { bf: ['Craw Wurm'] },
    }),
  ),
  preset(
    'Gonti: cast the stolen card for {1} less with any mana',
    board({
      you: { bf: ['Gonti, Canny Acquisitor', 'Grizzly Bears', 'Island*5'] },
      opp: { lib: ['Craw Wurm', 'Forest'] },
    }),
  ),
  preset(
    'Gonti: no discount on your own cards',
    board({
      you: { bf: ['Gonti, Canny Acquisitor', 'Forest*2'], hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Gonti: Feather doesn\'t exile a spell you don\'t own',
    board({
      you: { bf: ['Gonti, Canny Acquisitor', 'Feather, the Redeemed', 'Island*5'] },
      opp: { lib: ['Giant Growth', 'Forest'] },
    }),
  ),
  preset(
    'Outrageous Robbery: the cards are face down to everyone but you',
    board({
      you: { bf: ['Swamp*4'], hand: ['Outrageous Robbery'] },
      opp: { human: true, lib: ['Grizzly Bears', 'Forest'] },
    }),
  ),
  preset(
    'Outrageous Robbery: play the stolen land',
    board({
      you: { bf: ['Swamp*4'], hand: ['Outrageous Robbery'] },
      opp: { lib: ['Grizzly Bears', 'Forest'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Outrageous Robbery: cast the stolen creature with any mana',
    board({
      you: { bf: ['Swamp*4'], hand: ['Outrageous Robbery'] },
      opp: { lib: ['Grizzly Bears', 'Forest'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Outrageous Robbery: the cards stay playable on later turns',
    board({
      you: { bf: ['Swamp*4'], hand: ['Outrageous Robbery'] },
      opp: { lib: ['Grizzly Bears', 'Forest'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Grenzo: the goad mode targets only that player\'s creatures',
    board({
      you: { bf: ['Grenzo, Havoc Raiser', 'Grizzly Bears', 'Mountain*2'] },
      opp: { bf: [{ name: 'Craw Wurm', tapped: true }], lib: ['Grizzly Bears', 'Forest'] },
    }),
  ),
  preset(
    'Grenzo: an exiled spell can be cast this turn with any colour',
    board({
      you: { bf: ['Grenzo, Havoc Raiser', 'Grizzly Bears', 'Mountain*2'] },
      opp: { bf: [{ name: 'Craw Wurm', tapped: true }], lib: ['Grizzly Bears', 'Forest'] },
    }),
  ),
  preset(
    'Grenzo: an exiled land can\'t be played',
    board({
      you: { bf: ['Grenzo, Havoc Raiser', 'Grizzly Bears', 'Mountain*2'] },
      opp: { bf: [{ name: 'Craw Wurm', tapped: true }], lib: ['Forest', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Grenzo: an uncast card loses its permission next turn',
    board({
      you: { bf: ['Grenzo, Havoc Raiser', 'Grizzly Bears', 'Mountain*2'] },
      opp: { bf: [{ name: 'Craw Wurm', tapped: true }], lib: ['Grizzly Bears', 'Forest'] },
    }),
  ),
  preset(
    'Stolen Strategy: cast the stolen spell with off-colour mana',
    board({
      you: { bf: ['Stolen Strategy', 'Island*5'] },
      opp: { lib: ['Grizzly Bears', 'Forest'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Stolen Strategy: a stolen land can\'t be played',
    board({
      you: { bf: ['Stolen Strategy', 'Island*5'] },
      opp: { lib: ['Forest', 'Grizzly Bears'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Stolen Strategy: an uncast card loses its permission next turn',
    board({
      you: { bf: ['Stolen Strategy', 'Island*5'] },
      opp: { lib: ['Grizzly Bears', 'Forest'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Laughing Jasper Flint: X is the number of outlaws you control',
    board({
      you: { bf: ['Laughing Jasper Flint', 'Changeling Outcast', 'Island*5'] },
      opp: { lib: ['Grizzly Bears', 'Forest', 'Lightning Bolt'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Laughing Jasper Flint: a stolen creature is a Mercenary',
    board({
      you: { bf: ['Laughing Jasper Flint', 'Mountain*3'], hand: ['Act of Treason'] },
      opp: { bf: ['Craw Wurm'] },
    }),
  ),
  preset(
    'You Find Some Prisoners: pick one of three exiled cards',
    board({
      you: { bf: ['Mountain*4'], hand: ['You Find Some Prisoners'] },
      opp: { bf: ['Sol Ring'], lib: ['Island', 'Grizzly Bears', 'Lightning Bolt'] },
    }),
  ),
  preset(
    'You Find Some Prisoners: a chosen land uses your land drop',
    board({
      you: { bf: ['Mountain*2'], hand: ['You Find Some Prisoners'] },
      opp: { lib: ['Island', 'Grizzly Bears', 'Lightning Bolt'] },
    }),
  ),
  preset(
    'You Find Some Prisoners: the card is playable through your next turn',
    board({
      you: { bf: ['Mountain*4'], hand: ['You Find Some Prisoners'] },
      opp: { lib: ['Island', 'Grizzly Bears', 'Lightning Bolt'] },
    }),
  ),
  preset(
    'You Find Some Prisoners: unplayed, it\'s stuck after your next turn',
    board({
      you: { bf: ['Mountain*4'], hand: ['You Find Some Prisoners'] },
      opp: { lib: ['Island', 'Grizzly Bears', 'Lightning Bolt'] },
    }),
  ),
  preset(
    'Tinybones: the activation is sorcery speed only',
    board({
      you: { bf: ['Tinybones, Bauble Burglar', 'Swamp*4'] },
      opp: { hand: ['Grizzly Bears', 'Lightning Bolt'] },
      step: 'begin-combat',
    }),
  ),
  preset(
    'Tinybones: the opponent chooses the discard',
    board({
      you: { bf: ['Tinybones, Bauble Burglar', 'Swamp*4'] },
      opp: { human: true, hand: ['Grizzly Bears', 'Lightning Bolt', 'Craw Wurm'] },
    }),
  ),
  preset(
    'Tinybones: each discarded card triggers separately',
    board({
      you: { bf: ['Tinybones, Bauble Burglar', 'Swamp*3'], hand: ['Mind Rot'] },
      opp: { hand: ['Grizzly Bears', 'Lightning Bolt', 'Craw Wurm'] },
    }),
  ),
  preset(
    'Tinybones: cast a stashed card on your turn with any mana',
    board({
      you: { bf: ['Tinybones, Bauble Burglar', 'Swamp*6'] },
      opp: { hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Tinybones: a stashed card can\'t be cast on the opponent\'s turn',
    board({
      you: { bf: ['Tinybones, Bauble Burglar', 'Swamp*6'] },
      opp: { hand: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Kalamax: copies your first instant while tapped',
    board({
      you: { bf: [{ name: 'Kalamax, the Stormsire', tapped: true }, 'Mountain'], hand: ['Shock'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Kalamax: your second instant isn\'t copied',
    board({
      you: { bf: [{ name: 'Kalamax, the Stormsire', tapped: true }, 'Mountain*2'], hand: ['Shock*2'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Kalamax: no copy if it\'s untapped when the trigger resolves',
    board({
      you: { bf: [{ name: 'Kalamax, the Stormsire', tapped: true }, 'Mountain', 'Island'], hand: ['Shock', 'Twiddle'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Stella Lee: your second spell exiles your top card to play',
    board({
      you: { bf: ['Stella Lee, Wild Card', 'Mountain*2', 'Forest*2'], hand: ['Shock*2'], lib: ['Grizzly Bears'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Stella Lee: the copy ability needs three spells first',
    board({
      you: { bf: ['Stella Lee, Wild Card', 'Mountain*3'], hand: ['Shock*3'], lib: ['Grizzly Bears'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Kalamax and Stella Lee: three Shocks and two copies',
    board({
      you: {
        bf: [{ name: 'Kalamax, the Stormsire', tapped: true }, 'Stella Lee, Wild Card', 'Mountain*3'],
        hand: ['Shock*3'],
        lib: ['Grizzly Bears'],
      },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Fire Lord Azula: a spell before combat isn\'t copied',
    board({
      you: { bf: ['Fire Lord Azula', 'Mountain'], hand: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Fire Lord Azula: a spell cast while she attacks is copied',
    board({
      you: { bf: ['Fire Lord Azula'], hand: ['Lightning Bolt'] },
      opp: { bf: [{ name: 'Grizzly Bears', tapped: true }] },
    }),
  ),
  preset(
    'Fire Lord Azula: copies in end of combat, firebending mana lasts',
    board({
      you: { bf: ['Fire Lord Azula'], hand: ['Lightning Bolt'] },
      opp: { bf: [{ name: 'Grizzly Bears', tapped: true }] },
    }),
  ),
  preset(
    'Alania: the first instant is copied if an opponent draws',
    board({
      you: { bf: ['Alania, Divergent Storm', 'Mountain'], hand: ['Shock'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Alania: the second instant isn\'t copied',
    board({
      you: { bf: ['Alania, Divergent Storm', 'Mountain*2'], hand: ['Shock*2'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Alania: the first sorcery is copied',
    board({
      you: { bf: ['Alania, Divergent Storm', 'Island*3'], hand: ['Divination'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Alania: the first Otter is copied as a token',
    board({
      you: { bf: ['Alania, Divergent Storm', 'Mountain*3'], hand: ['Kindlespark Duo'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Alania: the second Otter isn\'t copied',
    board({
      you: { bf: ['Alania, Divergent Storm', 'Mountain*6'], hand: ['Kindlespark Duo*2'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Alania: her own cast isn\'t the first Otter',
    board({
      you: { bf: ['Island*3', 'Mountain*5'], hand: ['Alania, Divergent Storm', 'Kindlespark Duo'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Imodane: damage dealt, not toughness, goes to each opponent',
    board({
      you: { bf: ['Imodane, the Pyrohammer', 'Mountain'], hand: ['Lightning Bolt'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Imodane: a spell split between two creatures doesn\'t trigger',
    board({
      you: { bf: ['Imodane, the Pyrohammer', 'Mountain*6'], hand: ['Fireball'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Imodane: a spell at a player doesn\'t trigger',
    board({
      you: { bf: ['Imodane, the Pyrohammer', 'Mountain'], hand: ['Shock'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Imodane: your own creature counts too',
    board({
      you: { bf: ['Imodane, the Pyrohammer', 'Grizzly Bears', 'Mountain'], hand: ['Lightning Bolt'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Reflections of Littjara: choosing a creature type',
    board({
      you: { bf: ['Island*5'], hand: ['Reflections of Littjara'] },
    }),
  ),
  preset(
    'Reflections of Littjara: a spell of the chosen type is copied',
    board({
      you: { bf: ['Island*5', 'Forest*2'], hand: ['Reflections of Littjara', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Reflections of Littjara: a changeling is copied',
    board({
      you: { bf: ['Island*5', 'Swamp'], hand: ['Reflections of Littjara', 'Changeling Outcast'] },
    }),
  ),
  preset(
    'Reflections of Littjara: other spells aren\'t copied',
    board({
      you: { bf: ['Island*5', 'Mountain'], hand: ['Reflections of Littjara', 'Shock'] },
    }),
  ),
  preset(
    'Volo: a creature with a new type is copied',
    board({
      you: { bf: ['Volo, Guide to Monsters', 'Forest*2'], hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Volo: a creature sharing a type with yours isn\'t copied',
    board({
      you: { bf: ['Volo, Guide to Monsters', 'Grizzly Bears', 'Forest*2'], hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Volo: a changeling in your graveyard blocks every copy',
    board({
      you: { bf: ['Volo, Guide to Monsters', 'Forest*6'], hand: ['Craw Wurm'], gy: ['Changeling Outcast'] },
    }),
  ),
  preset(
    'Vizier of the Menagerie: creature spells use any type of mana',
    board({
      you: { bf: ['Vizier of the Menagerie', 'Mountain*5'], hand: ['Grizzly Bears', 'Glaring Fleshraker'] },
    }),
  ),
  preset(
    'Vizier of the Menagerie: a noncreature spell still needs its colours',
    board({
      you: { bf: ['Vizier of the Menagerie', 'Mountain*3'], hand: ['Divination'] },
    }),
  ),
  preset(
    'Vizier of the Menagerie: only Murderous Rider\'s creature half',
    board({
      you: { bf: ['Vizier of the Menagerie', 'Forest*3'], hand: ['Murderous Rider'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Chromatic Orrery: Mountains pay for blue',
    board({
      you: { bf: [{ name: 'Chromatic Orrery', tapped: true }, 'Mountain*3'], hand: ['Divination'] },
    }),
  ),
  preset(
    'Chromatic Orrery: a {C} cost still needs colourless mana',
    board({
      you: { bf: [{ name: 'Chromatic Orrery', tapped: true }, 'Mountain*3'], hand: ['Glaring Fleshraker', 'Wastes'] },
    }),
  ),
  preset(
    'Chromatic Orrery: converge counts the colours actually spent',
    board({
      you: { bf: [{ name: 'Chromatic Orrery', tapped: true }, 'Mountain*3'], hand: ['Painful Truths'] },
    }),
  ),
  preset(
    'Grolnok: attacking mills three, permanent cards go to exile',
    board({
      you: { bf: ['Grolnok, the Omnivore'], lib: ['Forest', 'Grizzly Bears', 'Lightning Bolt'] },
    }),
  ),
  preset(
    'Grolnok: play lands and cast spells from croak exile',
    board({
      you: { bf: ['Grolnok, the Omnivore', 'Forest*2'], lib: ['Forest', 'Grizzly Bears', 'Lightning Bolt'] },
    }),
  ),
  preset(
    'Grolnok: Thought Scour\'s mill triggers it too',
    board({
      you: { bf: ['Grolnok, the Omnivore', 'Island'], hand: ['Thought Scour'], lib: ['Forest', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Grolnok: croak cards can\'t be played without Grolnok',
    board({
      you: {
        bf: ['Grolnok, the Omnivore', 'Forest*3', 'Island*2'],
        hand: ['Unsummon'],
        lib: ['Forest', 'Grizzly Bears', 'Lightning Bolt'],
      },
    }),
  ),
  preset(
    'Pako: exiles every player\'s top card with a fetch counter',
    board({
      you: { bf: ['Haldan, Avid Arcanist', 'Pako, Arcane Retriever', 'Mountain*3'], lib: ['Forest'] },
      opp: { lib: ['Divination'] },
    }),
  ),
  preset(
    'Haldan: cast an opponent\'s spell off any colour',
    board({
      you: { bf: ['Haldan, Avid Arcanist', 'Pako, Arcane Retriever', 'Mountain*3'], lib: ['Forest'] },
      opp: { lib: ['Divination'] },
    }),
  ),
  preset(
    'Haldan: play your own exiled land',
    board({
      you: { bf: ['Haldan, Avid Arcanist', 'Pako, Arcane Retriever', 'Mountain*3'], lib: ['Forest'] },
      opp: { lib: ['Divination'] },
    }),
  ),
  preset(
    'Haldan: a creature card can\'t be cast',
    board({
      you: { bf: ['Haldan, Avid Arcanist', 'Pako, Arcane Retriever', 'Mountain*3'], lib: ['Forest'] },
      opp: { lib: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Haldan: only Murderous Rider\'s Adventure is offered',
    board({
      you: { bf: ['Haldan, Avid Arcanist', 'Pako, Arcane Retriever', 'Mountain*3'], lib: ['Forest'] },
      opp: { lib: ['Murderous Rider'] },
    }),
  ),
  preset(
    'Pako: without Haldan nothing can be played',
    board({
      you: { bf: ['Pako, Arcane Retriever', 'Mountain*3'], lib: ['Forest'] },
      opp: { lib: ['Divination'] },
    }),
  ),
  preset(
    'Cut Your Losses: casualty offers only power 2 or greater',
    board({ you: { bf: ['Island*6', 'Grizzly Bears', 'Memnite'], hand: ['Cut Your Losses'] } }),
  ),
  preset(
    'Cut Your Losses: paying casualty copies the spell',
    board({ you: { bf: ['Island*6', 'Grizzly Bears'], hand: ['Cut Your Losses'] } }),
  ),
  preset(
    'Cut Your Losses: declining casualty makes no copy',
    board({ you: { bf: ['Island*6', 'Grizzly Bears'], hand: ['Cut Your Losses'] } }),
  ),
  preset(
    'Cut Your Losses: no prompt without a big enough creature',
    board({ you: { bf: ['Island*6', 'Memnite'], hand: ['Cut Your Losses'] } }),
  ),
  preset(
    'Anhelo: two casualty prompts on one spell',
    board({
      you: {
        bf: ['Silverquill, the Disputant', 'Anhelo, the Painter', 'Young Pyromancer*2', 'Grizzly Bears', 'Mountain'],
        hand: ['Lightning Bolt'],
      },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Silverquill: both copies aimed at a new target',
    board({
      you: {
        bf: ['Silverquill, the Disputant', 'Anhelo, the Painter', 'Young Pyromancer*2', 'Grizzly Bears', 'Mountain'],
        hand: ['Lightning Bolt'],
      },
      opp: { bf: ['Serra Angel'], life: 20 },
    }),
  ),
  preset(
    'Silverquill: your second spell gets only Casualty 1',
    board({
      you: {
        bf: ['Silverquill, the Disputant', 'Anhelo, the Painter', 'Young Pyromancer*2', 'Grizzly Bears', 'Mountain*2'],
        hand: ['Lightning Bolt*2'],
      },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Anhelo: Casualty 2 again on the opponent\'s turn',
    board({
      you: { bf: ['Anhelo, the Painter', 'Grizzly Bears', 'Mountain'], hand: ['Lightning Bolt'] },
      opp: { bf: ['Mountain'], life: 20 },
      turn: 0,
    }),
  ),
  preset(
    'Anhelo: a spell cast before Anhelo still counts as the first',
    board({
      you: { bf: ['Grizzly Bears', 'Island', 'Swamp', 'Mountain*3'], hand: ['Anhelo, the Painter', 'Lightning Bolt*2'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Venerated Rotpriest: your own spell lets you pick the opponent',
    board({
      you: { bf: ['Venerated Rotpriest', 'Grizzly Bears', 'Forest'], hand: ['Giant Growth'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Venerated Rotpriest: you aim it when an opponent\'s spell triggers it',
    board({
      you: { bf: ['Venerated Rotpriest', 'Grizzly Bears'] },
      opp: [{ human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] }, {}],
    }),
  ),
  preset(
    'Venerated Rotpriest: an equip ability doesn\'t trigger it',
    board({
      you: { bf: ['Venerated Rotpriest', 'Grizzly Bears', 'Swiftfoot Boots', 'Forest'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Mockingbird: copies a creature with mana value up to the mana spent',
    board({
      you: { bf: ['Island*3', 'Llanowar Elves', 'Grizzly Bears', 'Serra Angel', 'Mulldrifter'], hand: ['Mockingbird'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Mockingbird: copy nothing leaves a 1/1 flyer',
    board({
      you: { bf: ['Island*3', 'Grizzly Bears'], hand: ['Mockingbird'] },
    }),
  ),
  preset(
    'Deceptive Frostkite: copies your creatures with power 4 or more',
    board({
      you: { bf: ['Island*2', 'Forest', 'Grizzly Bears', 'Serra Angel', 'Llanowar Elves'], hand: ['Deceptive Frostkite', 'Giant Growth'] },
      opp: { bf: ['Wall of Denial'] },
    }),
  ),
  preset(
    'Malleable Impostor: copies only an opponent\'s creature',
    board({
      you: { bf: ['Island*4', 'Serra Angel'], hand: ['Malleable Impostor'] },
      opp: { bf: ['Grizzly Bears', 'Wall of Denial'] },
      turn: 0,
    }),
  ),
  preset(
    'Glasspool Mimic: copies only your own creature',
    board({
      you: { bf: ['Island*3', 'Grizzly Bears'], hand: ['Glasspool Mimic'] },
      opp: { bf: ['Grizzly Bears', 'Wall of Denial'] },
    }),
  ),
  preset(
    'Glasspool Mimic: the land face asks nothing',
    board({
      you: { bf: ['Grizzly Bears'], hand: ['Glasspool Mimic'] },
    }),
  ),
  preset(
    'Stunt Double: copies any creature and its enter trigger',
    board({
      you: { bf: ['Island*4', 'Mulldrifter', 'Grizzly Bears'], hand: ['Stunt Double'] },
      opp: { bf: ['Grizzly Bears', 'Wall of Denial'] },
    }),
  ),
  preset(
    'Stunt Double: copy nothing leaves a 0/0',
    board({
      you: { bf: ['Island*4', 'Mulldrifter'], hand: ['Stunt Double'] },
    }),
  ),
  preset(
    'Phyrexian Metamorph: copies an artifact or creature from either side',
    board({
      you: { bf: ['Island*3', 'Sol Ring', 'Grizzly Bears', 'Phyrexian Arena'], hand: ['Phyrexian Metamorph'] },
      opp: { bf: ['Craw Wurm', 'Mountain'] },
    }),
  ),
  preset(
    'Clever Impersonator: copies a planeswalker with its printed loyalty',
    board({
      you: { bf: ['Island*4', 'Sol Ring'], hand: ['Clever Impersonator'] },
      opp: { bf: [{ name: 'Nissa, Who Shakes the World', counters: { loyalty: 2 } }, 'Mountain', 'Craw Wurm'] },
    }),
  ),
  preset(
    'Sculpting Steel: copies only artifacts',
    board({
      you: {
        bf: ['Island*3', 'Sol Ring', 'Grizzly Bears', { name: 'Swiftfoot Boots', attach: 'Grizzly Bears' }, 'Phyrexian Arena'],
        hand: ['Sculpting Steel'],
      },
    }),
  ),
  preset(
    'Copy Artifact: the copy is also an enchantment and colourless',
    board({
      you: { bf: ['Island*2', 'Sol Ring'], hand: ['Copy Artifact'] },
    }),
  ),
  preset(
    'Masterwork of Ingenuity: an Equipment copy enters unattached',
    board({
      you: { bf: ['Island', 'Grizzly Bears', { name: 'Swiftfoot Boots', attach: 'Grizzly Bears' }], hand: ['Masterwork of Ingenuity'] },
    }),
  ),
  preset(
    'Vesuva: copies any land and enters tapped',
    board({
      you: { bf: ['Island*2', 'Forest'], hand: ['Vesuva'] },
      opp: { bf: ['Mountain'] },
    }),
  ),
  preset(
    'Vesuva: copy nothing enters untapped with no mana ability',
    board({
      you: { bf: ['Island*2'], hand: ['Vesuva'] },
      opp: { bf: ['Mountain'] },
    }),
  ),
  preset(
    'Copy Enchantment: copying an Aura asks what it enchants',
    board({
      you: { bf: ['Sol Ring', 'Island*3', { name: 'Pacifism', attach: 'Grizzly Bears' }], hand: ['Copy Enchantment'] },
      opp: { bf: ['Grizzly Bears', 'Slippery Bogle'] },
    }),
  ),
  preset(
    'Mirrormade: copies an artifact or enchantment',
    board({
      you: { bf: ['Sol Ring', 'Island*3', { name: 'Pacifism', attach: 'Grizzly Bears' }], hand: ['Mirrormade'] },
      opp: { bf: ['Grizzly Bears', 'Slippery Bogle'] },
    }),
  ),
  preset(
    'Estrid\'s Invocation: copies only your enchantments',
    board({
      you: { bf: ['Phyrexian Arena', 'Island*3'], hand: ["Estrid's Invocation"] },
      opp: { bf: ['Phyrexian Arena'] },
    }),
  ),
  preset(
    'Estrid\'s Invocation: the upkeep blink asks the copy again',
    board({
      you: { bf: ['Phyrexian Arena', 'Island*3'], hand: ["Estrid's Invocation"] },
    }),
  ),
  preset(
    'Estrid\'s Invocation: copying nothing loses the upkeep ability',
    board({
      you: { bf: ['Phyrexian Arena', 'Island*3'], hand: ["Estrid's Invocation"] },
    }),
  ),
  preset(
    'Altered Ego: can\'t be countered',
    board({
      you: { bf: ['Island*3', 'Forest*3'], hand: ['Altered Ego'] },
      opp: { human: true, bf: ['Island*2', 'Grizzly Bears'], hand: ['Counterspell'] },
    }),
  ),
  preset(
    'Altered Ego: copy nothing gets no counters',
    board({
      you: { bf: ['Island*3', 'Forest*3'], hand: ['Altered Ego'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Ghalta and Mavren: the Dinosaur\'s size is read on resolution',
    board({
      you: { bf: ['Ghalta and Mavren', 'Serra Angel', 'Grizzly Bears', 'Plains'], hand: ['Swords to Plowshares'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Ghalta and Mavren: the Dinosaur attacks a player you choose',
    board({
      you: { bf: ['Ghalta and Mavren', 'Serra Angel', 'Grizzly Bears'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Ghalta and Mavren: one Vampire per other attacker',
    board({
      you: { bf: ['Ghalta and Mavren', 'Serra Angel', 'Grizzly Bears'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Ghalta and Mavren: attacking alone makes a 0/0 Dinosaur',
    board({
      you: { bf: ['Ghalta and Mavren'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Auton Soldier: a nonlegendary artifact copy with myriad',
    board({ you: { bf: ['Krenko, Mob Boss', 'Island*6'], hand: ['Auton Soldier'] }, opp: [{}, {}] }),
  ),
  preset(
    'Auton Soldier: myriad copies attack the other opponents',
    board({ you: { bf: ['Krenko, Mob Boss', 'Island*6'], hand: ['Auton Soldier'] }, opp: [{}, {}] }),
  ),
  preset(
    'Karumonix: the enters look offers only Rats',
    board({
      you: {
        bf: ['Swamp*3'],
        hand: ['Karumonix, the Rat King'],
        lib: ['Island', 'Blightbelly Rat', 'Bilious Skulldweller', 'Island', 'Blightbelly Rat'],
      },
    }),
  ),
  preset(
    'Karumonix: granted toxic adds to a Rat\'s own',
    board({
      you: { bf: ['Karumonix, the Rat King', 'Blightbelly Rat'] },
    }),
  ),
  preset(
    'Bilious Skulldweller: a blocked attacker gives no poison',
    board({
      you: { bf: ['Bilious Skulldweller'] },
      opp: { human: true, bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Blightbelly Rat: dying proliferates poison',
    board({
      you: { bf: ['Blightbelly Rat', 'Mountain'], hand: ['Lightning Bolt'] },
      opp: { poison: 1 },
    }),
  ),
  preset(
    'Contaminant Grafter: toxic from trample, then two proliferates',
    board({
      you: { bf: ['Bloated Contaminator', 'Contaminant Grafter'] },
      opp: { human: true, poison: 1, bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Contaminant Grafter: corrupted end-step draw and land',
    board({
      you: { bf: ['Contaminant Grafter'], hand: ['Forest'] },
      opp: { poison: 3 },
    }),
  ),
  preset(
    'Contaminant Grafter: no end-step trigger under 3 poison',
    board({
      you: { bf: ['Contaminant Grafter'], hand: ['Forest'] },
      opp: { poison: 2 },
    }),
  ),
  preset(
    'Tyrranax Rex: toxic 4 gives exactly 4 poison',
    board({
      you: { bf: ['Tyrranax Rex'] },
    }),
  ),
  preset(
    'Bloodroot Apothecary: you and an opponent each get a Treasure',
    board({
      you: { bf: ['Forest*3'], hand: ['Bloodroot Apothecary'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Bloodroot Apothecary: an opponent\'s Treasure gives them 2 poison',
    board({
      you: { bf: ['Bloodroot Apothecary'] },
      opp: { human: true, bf: ['Forest', 'Treasure Token'], hand: ['Grizzly Bears'] },
      turn: 0,
    }),
  ),
  preset(
    'Bloodroot Apothecary: your own Treasure gives nothing',
    board({
      you: { bf: ['Bloodroot Apothecary', 'Treasure Token'] },
    }),
  ),
  preset(
    'Bloodroot Apothecary: a creature token gives nothing',
    board({
      you: { bf: ['Bloodroot Apothecary'] },
      opp: { human: true, bf: ['Soldier Token', 'Viscera Seer'] },
    }),
  ),
  preset(
    'Bloodroot Apothecary: toxic 2 in combat',
    board({
      you: { bf: ['Bloodroot Apothecary'] },
    }),
  ),
  preset(
    'Mirrex: any colour only on the turn it enters',
    board({
      you: { hand: ['Mirrex'] },
    }),
  ),
  preset(
    'White Sun\'s Twilight: X = 5 spares only the new Mites',
    board({
      you: { bf: ['Plains*7', 'Phyrexian Mite Token', 'Grizzly Bears'], hand: ["White Sun's Twilight"] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'White Sun\'s Twilight: X = 4 destroys nothing',
    board({
      you: { bf: ['Plains*6', 'Phyrexian Mite Token', 'Grizzly Bears'], hand: ["White Sun's Twilight"] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Phyrexian Mite: can\'t block',
    board({
      you: { bf: ['Phyrexian Mite Token'] },
      opp: { human: true, bf: ['Grizzly Bears'] },
      turn: 0,
    }),
  ),
  preset(
    'Phyrexian Mite: combat damage gives 1 poison',
    board({
      you: { bf: ['Phyrexian Mite Token'] },
    }),
  ),
  preset(
    'Obeka: combat damage adds that many upkeeps',
    board({
      you: { bf: ['Obeka, Splitter of Seconds'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Obeka: Phyrexian Arena triggers in each extra upkeep',
    board({
      you: { bf: ['Obeka, Splitter of Seconds', 'Phyrexian Arena'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Obeka: a suspended spell comes off in an extra upkeep',
    board({
      you: { bf: ['Obeka, Splitter of Seconds', 'Mountain'], hand: ['Rift Bolt'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Obeka: more damage, more upkeeps',
    board({
      you: { bf: ['Obeka, Splitter of Seconds', 'Forest'], hand: ['Giant Growth'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Spark Double: a creature copy isn\'t legendary and gets a counter',
    board({
      you: { bf: ['Island*4', 'Krenko, Mob Boss'], hand: ['Spark Double'] },
    }),
  ),
  preset(
    'Spark Double: a planeswalker copy gets one more loyalty',
    board({
      you: { bf: ['Island*4', 'Nissa, Who Shakes the World'], hand: ['Spark Double'] },
    }),
  ),
  preset(
    'Spark Double: Doubling Season doubles the counter',
    board({
      you: { bf: ['Island*4', 'Krenko, Mob Boss', 'Doubling Season'], hand: ['Spark Double'] },
    }),
  ),
  preset(
    'Clone: a copy of a legend triggers the legend rule',
    board({
      you: { bf: ['Island*4', 'Krenko, Mob Boss'], hand: ['Clone'] },
    }),
  ),
  preset(
    'Sakashima of a Thousand Faces: copies only your other creatures',
    board({
      you: { bf: ['Island*4', 'Krenko, Mob Boss'], hand: ['Sakashima of a Thousand Faces'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Sakashima of a Thousand Faces: your legends ignore the legend rule',
    board({
      you: { bf: ['Island*8', 'Krenko, Mob Boss'], hand: ['Sakashima of a Thousand Faces', 'Clone'] },
    }),
  ),
  preset(
    'Sakashima of a Thousand Faces: the legend rule returns when it leaves',
    board({
      you: { bf: ['Island*8', 'Mountain', 'Krenko, Mob Boss'], hand: ['Sakashima of a Thousand Faces', 'Clone', 'Lightning Bolt'] },
    }),
  ),
  preset(
    'Sakashima the Impostor: keeps its own name and gains a return ability',
    board({ you: { bf: ['Island*8', 'Grizzly Bears'], hand: ['Sakashima the Impostor'] } }),
  ),
  preset(
    'Sakashima the Impostor: two copies share a name and the legend rule',
    board({ you: { bf: ['Island*8', 'Grizzly Bears', 'Serra Angel'], hand: ['Sakashima the Impostor*2'] } }),
  ),
  preset(
    'Sakashima the Impostor: a new object doesn\'t return',
    board({ you: { bf: ['Island*13', 'Grizzly Bears'], hand: ['Sakashima the Impostor', 'Unsummon'] } }),
  ),
  preset(
    'Sakashima the Impostor: copy nothing is a plain 3/1',
    board({ you: { bf: ['Island*4', 'Grizzly Bears'], hand: ['Sakashima the Impostor'] } }),
  ),
  preset(
    'Phantasmal Image: targeted by an ability, it\'s sacrificed',
    board({
      you: { bf: ['Serra Angel', 'Swiftfoot Boots', 'Island*3'], hand: ['Phantasmal Image'] },
    }),
  ),
  preset(
    'Clone: a copy of Phantasmal Image is an Illusion too',
    board({
      you: { bf: ['Serra Angel', 'Island*6', 'Forest'], hand: ['Phantasmal Image', 'Clone', 'Giant Growth'] },
    }),
  ),
  preset(
    'Phantasmal Image: an opponent\'s spell sacrifices it too',
    board({
      you: { bf: ['Serra Angel', 'Island*2'], hand: ['Phantasmal Image'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Phantasmal Image: copy nothing is a 0/0 that dies',
    board({
      you: { bf: ['Serra Angel', 'Island*2'], hand: ['Phantasmal Image'] },
    }),
  ),
  preset(
    'Cursed Mirror: a hasty copy that can attack at once',
    board({ you: { bf: ['Mountain*3'], hand: ['Cursed Mirror'] }, opp: { bf: ['Serra Angel'] } }),
  ),
  preset(
    'Cursed Mirror: back to an artifact after the turn',
    board({ you: { bf: ['Mountain*3'], hand: ['Cursed Mirror'] }, opp: { bf: ['Serra Angel'] } }),
  ),
  preset(
    'Clone: a copy of Cursed Mirror stays an Angel',
    board({ you: { bf: ['Mountain*3', 'Island*4'], hand: ['Cursed Mirror', 'Clone'] }, opp: { bf: ['Serra Angel'] } }),
  ),
  preset(
    'Aeve: storm copies count the Oozes already there',
    board({ you: { bf: ['Forest*5', 'Mountain*2'], hand: ['Lightning Bolt*2', 'Aeve, Progenitor Ooze'] } }),
  ),
  preset(
    'Clone: a copy of an Aeve token is legendary',
    board({ you: { bf: ['Forest*5', 'Mountain*2', 'Island*4'], hand: ['Lightning Bolt*2', 'Aeve, Progenitor Ooze', 'Clone'] } }),
  ),
  preset(
    'Prime Speaker Zegana: counters from your creatures only',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*3', 'Island*3'], hand: ['Prime Speaker Zegana'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Prime Speaker Zegana: the draw uses its last power',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*3', 'Island*3', 'Mountain'], hand: ['Prime Speaker Zegana', 'Lightning Bolt'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Tangleweave Armor: counts a commander in the command zone',
    board({ you: { cmd: ['Krenko, Mob Boss'], bf: ['Forest*4'], hand: ['Tangleweave Armor'] } }),
  ),
  preset(
    'Tangleweave Armor: moved to another creature',
    board({ you: { cmd: ['Krenko, Mob Boss'], bf: ['Forest*8', 'Grizzly Bears'], hand: ['Tangleweave Armor'] } }),
  ),
  preset(
    'Tangleweave Armor: with no commander the Germ dies',
    board({ you: { bf: ['Forest*4'], hand: ['Tangleweave Armor'] } }),
  ),
  // --- Sacrifice costs and the Tarkir precons' one-offs (2026-10-03, second round) --------
  preset(
    'Sai, Master Thopterist: casting an artifact makes a Thopter',
    board({ you: { bf: ['Sai, Master Thopterist', 'Island*2'], hand: ['Ornithopter'] } }),
  ),
  preset(
    'Sai, Master Thopterist: sacrifice two artifacts, mana paid first',
    board({ you: { bf: ['Sai, Master Thopterist', 'Island*2', 'Sol Ring', 'Treasure Token*3'] } }),
  ),
  preset(
    'Sai, Master Thopterist: take two from a stacked token tile',
    board({ you: { bf: ['Sai, Master Thopterist', 'Island*2', 'Thopter Token*10'] } }),
  ),
  preset(
    "Sai, Master Thopterist: a Treasure that pays can't also be sacrificed",
    board({ you: { bf: ['Sai, Master Thopterist', 'Island', 'Treasure Token*2'] } }),
  ),
  preset(
    'Sai, Master Thopterist: exactly enough artifacts means no prompt',
    board({ you: { bf: ['Sai, Master Thopterist', 'Island', 'Treasure Token*3'] } }),
  ),
  preset(
    'Jarad, Golgari Lich Lord: returning asks once per land type',
    board({ you: { bf: ['Overgrown Tomb*2', 'Forest'], gy: ['Jarad, Golgari Lich Lord'] } }),
  ),
  preset(
    "Jarad, Golgari Lich Lord: one Overgrown Tomb can't be both lands",
    board({ you: { bf: ['Overgrown Tomb'], gy: ['Jarad, Golgari Lich Lord'] } }),
  ),
  preset(
    'Jarad, Golgari Lich Lord: a Tomb and a Swamp need no prompt',
    board({ you: { bf: ['Overgrown Tomb', 'Swamp'], gy: ['Jarad, Golgari Lich Lord'] } }),
  ),
  preset(
    'Jarad, Golgari Lich Lord: the drain uses the pumped power',
    board({
      you: { bf: ['Jarad, Golgari Lich Lord', 'Hill Giant', 'Swamp*2', 'Forest*2'], hand: ['Giant Growth'], gy: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Metalwork Colossus: cheaper for each noncreature artifact',
    board({ you: { bf: ['Sol Ring', 'Mind Stone', 'Ornithopter', 'Wastes*6'], hand: ['Metalwork Colossus'] } }),
  ),
  preset(
    'Metalwork Colossus: sacrifice two artifacts to return it',
    board({ you: { bf: ['Sol Ring', 'Mind Stone', 'Ornithopter'], gy: ['Metalwork Colossus'] } }),
  ),
  preset(
    'Priest of Forgotten Gods: targets sacrifice in turn order',
    board({
      you: { bf: ['Priest of Forgotten Gods', 'Grizzly Bears', 'Hill Giant', 'Serra Angel'] },
      opp: [{ bf: ['Grizzly Bears', 'Llanowar Elves'] }, { bf: ['Hill Giant', 'Memnite'] }],
      turn: 0,
    }),
  ),
  preset(
    'Priest of Forgotten Gods: a target with no creatures still loses 2',
    board({ you: { bf: ['Priest of Forgotten Gods', 'Grizzly Bears', 'Hill Giant'] }, turn: 0 }),
  ),
  preset(
    'Priest of Forgotten Gods: no targets still gives {B}{B} and a card',
    board({ you: { bf: ['Priest of Forgotten Gods', 'Grizzly Bears', 'Hill Giant'] }, turn: 0 }),
  ),
  preset(
    'Priest of Forgotten Gods: targeting yourself',
    board({ you: { bf: ['Priest of Forgotten Gods', 'Grizzly Bears', 'Hill Giant', 'Serra Angel'] } }),
  ),
  preset(
    'Grim Hireling: X goes up to 3 with a Swamp',
    board({ you: { bf: ['Grim Hireling', 'Swamp', 'Treasure Token*3'] }, opp: { bf: ['Hill Giant'] } }),
  ),
  preset(
    'Grim Hireling: without a Swamp X goes up to 2',
    board({ you: { bf: ['Grim Hireling', 'Treasure Token*3'] }, opp: { bf: ['Hill Giant'] } }),
  ),
  preset(
    'Grim Hireling: X = 0 sacrifices nothing',
    board({ you: { bf: ['Grim Hireling', 'Swamp', 'Treasure Token*3'] }, opp: { bf: ['Hill Giant'] } }),
  ),
  preset(
    'Grim Hireling: sorcery speed only',
    board({ you: { bf: ['Grim Hireling', 'Swamp', 'Treasure Token*3'] }, opp: { bf: ['Hill Giant'] }, turn: 0 }),
  ),
  preset(
    'Grim Hireling: two creatures connecting make 2 Treasures',
    board({ you: { bf: ['Grim Hireling', 'Grizzly Bears'] } }),
  ),
  preset(
    'Magda, Brazen Outlaw: other Dwarves get +1/+0',
    board({ you: { bf: ['Magda, Brazen Outlaw', 'Axgard Cavalry'] } }),
  ),
  preset(
    'Magda, Brazen Outlaw: a Dwarf becoming tapped makes a Treasure',
    board({ you: { bf: ['Magda, Brazen Outlaw', 'Axgard Cavalry'] } }),
  ),
  preset(
    'Magda, Brazen Outlaw: five Treasures fetch an artifact or Dragon',
    board({
      you: { bf: ['Magda, Brazen Outlaw', 'Treasure Token*5'], lib: ['Grizzly Bears', 'Shivan Dragon', 'Sol Ring', 'Forest'] },
    }),
  ),
  preset(
    'Magda, Brazen Outlaw: the search needs five Treasures',
    board({
      you: { bf: ['Magda, Brazen Outlaw', 'Treasure Token*4'], lib: ['Grizzly Bears', 'Shivan Dragon', 'Sol Ring', 'Forest'] },
    }),
  ),
  preset(
    "Ruthless Technomancer: Treasures equal to a pumped creature's power",
    board({ you: { bf: ['Swamp*4', 'Forest', 'Hill Giant', 'Grizzly Bears'], hand: ['Giant Growth', 'Ruthless Technomancer'] } }),
  ),
  preset(
    'Ruthless Technomancer: answering No does nothing',
    board({ you: { bf: ['Swamp*4', 'Hill Giant', 'Grizzly Bears'], hand: ['Ruthless Technomancer'] } }),
  ),
  preset(
    'Ruthless Technomancer: each X brings back power X or less',
    board({
      you: { bf: ['Ruthless Technomancer', 'Swamp*3', 'Treasure Token*3'], gy: ['Grizzly Bears', 'Hill Giant', 'Ornithopter'] },
    }),
  ),
  preset(
    'Stormshriek Feral: an Omen card offers both halves',
    board({
      you: {
        bf: ['Mountain*5', 'Island*6', 'Forest*5'],
        hand: ['Stormshriek Feral', 'Marang River Regent', 'Whirlwing Stormbrood', 'Bloomvine Regent'],
      },
    }),
  ),
  preset(
    'Flush Out: discard, draw two, shuffled into your library',
    board({ you: { bf: ['Mountain*2'], hand: ['Stormshriek Feral', 'Lightning Bolt'] } }),
  ),
  preset(
    'Flush Out: an empty hand draws nothing',
    board({ you: { bf: ['Mountain*2'], hand: ['Stormshriek Feral'] } }),
  ),
  preset(
    'Coil and Catch: a Twincast copy, then the original',
    board({ you: { bf: ['Island*6'], hand: ['Marang River Regent', 'Twincast'] } }),
  ),
  preset(
    'Flush Out: a countered Omen goes to the graveyard',
    board({ you: { bf: ['Mountain*2', 'Island*2'], hand: ['Stormshriek Feral', 'Counterspell', 'Lightning Bolt'] } }),
  ),
  preset(
    'Dynamic Soar: an Omen with no target left goes to the graveyard',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*3', 'Island*2'], hand: ['Whirlwing Stormbrood', 'Run Away Together'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Claim Territory: two Forests, one tapped and one to hand',
    board({ you: { bf: ['Forest*3'], hand: ['Bloomvine Regent'], lib: ['Forest*2'] } }),
  ),
  preset(
    'Bloomvine Regent: the Library page shows the Omen',
    board({ you: { bf: ['Forest*5'], hand: ['Bloomvine Regent'] } }),
  ),
  preset(
    "Glorybringer: exert hits only an opponent's non-Dragon",
    board({
      you: { bf: ['Glorybringer', 'Grizzly Bears'] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant', 'Stormbreath Dragon'] },
    }),
  ),
  preset(
    'Glorybringer: one legal target is chosen for you',
    board({ you: { bf: ['Glorybringer'] }, opp: { bf: ['Grizzly Bears', 'Stormbreath Dragon'] } }),
  ),
  preset(
    'Glorybringer: exert with only a Dragon to hit',
    board({ you: { bf: ['Glorybringer'] }, opp: { bf: ['Stormbreath Dragon'] } }),
  ),
  preset(
    'Combat Celebrant: exert untaps the others and adds a combat',
    board({ you: { bf: ['Glorybringer', 'Combat Celebrant', 'Grizzly Bears'] } }),
  ),
  preset(
    'Glorybringer: exerts again in the extra combat',
    board({
      you: { bf: ['Glorybringer', 'Combat Celebrant', 'Grizzly Bears'] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Glorybringer: an exerted creature skips your next untap',
    board({ you: { bf: ['Glorybringer'] }, opp: { bf: ['Grizzly Bears'] } }),
  ),
  preset(
    'Skarrgan Hellkite: riot asks before it enters',
    board({ you: { bf: ['Mountain*9'], hand: ['Skarrgan Hellkite'] }, opp: { bf: ['Grizzly Bears*2'] } }),
  ),
  preset(
    "Skarrgan Hellkite: riot's haste lasts",
    board({ you: { bf: ['Mountain*5'], hand: ['Skarrgan Hellkite'] } }),
  ),
  preset(
    'Skarrgan Hellkite: the counter instead of haste',
    board({ you: { bf: ['Mountain*9'], hand: ['Skarrgan Hellkite'] }, opp: { bf: ['Grizzly Bears*2'] } }),
  ),
  preset(
    'Skarrgan Hellkite: one target takes all 2',
    board({
      you: { bf: [{ name: 'Skarrgan Hellkite', counters: { '+1/+1': 1 } }, 'Mountain*4'] },
      opp: { bf: ['Grizzly Bears*2'] },
    }),
  ),
  preset(
    'Skarrgan Hellkite: two targets split 1 and 1',
    board({
      you: { bf: [{ name: 'Skarrgan Hellkite', counters: { '+1/+1': 1 } }, 'Mountain*4'] },
      opp: { bf: ['Grizzly Bears*2'] },
    }),
  ),
  preset(
    'Skarrgan Hellkite: a target lost in response keeps its share',
    board({
      you: { bf: [{ name: 'Skarrgan Hellkite', counters: { '+1/+1': 1 } }, 'Mountain*5'], hand: ['Lightning Bolt'] },
      opp: { bf: ['Grizzly Bears*2'] },
    }),
  ),
  preset(
    "Dragonlord Atarka: targets only opponents' creatures and planeswalkers",
    board({
      you: { bf: ['Grizzly Bears', 'Mountain*4', 'Forest*4'], hand: ['Dragonlord Atarka'] },
      opp: [{ bf: ['Grizzly Bears', 'Hill Giant', 'Nissa, Who Shakes the World'] }, { bf: ['Craw Wurm'] }],
    }),
  ),
  preset(
    'Dragonlord Atarka: divide 5 between two creatures',
    board({ you: { bf: ['Mountain*4', 'Forest*4'], hand: ['Dragonlord Atarka'] }, opp: { bf: ['Grizzly Bears', 'Hill Giant'] } }),
  ),
  preset(
    'Dragonlord Atarka: a lopsided split lands as assigned',
    board({ you: { bf: ['Mountain*4', 'Forest*4'], hand: ['Dragonlord Atarka'] }, opp: { bf: ['Grizzly Bears', 'Hill Giant'] } }),
  ),
  preset(
    'Dragonlord Atarka: one target takes all 5',
    board({ you: { bf: ['Mountain*4', 'Forest*4'], hand: ['Dragonlord Atarka'] }, opp: { bf: ['Hill Giant'] } }),
  ),
  preset(
    'Dragonlord Atarka: a target lost in response loses its share',
    board({
      you: { bf: ['Mountain*5', 'Forest*4'], hand: ['Dragonlord Atarka', 'Lightning Bolt'] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Inferno Titan: its attack trigger divides 3 among 1 to 3 targets',
    board({ you: { bf: ['Inferno Titan', 'Grizzly Bears'] }, opp: { bf: ['Grizzly Bears', 'Hill Giant'] } }),
  ),
  preset(
    'Inferno Titan: Cancel in the division step',
    board({ you: { bf: ['Inferno Titan'] }, opp: { bf: ['Grizzly Bears', 'Hill Giant'] } }),
  ),
  preset(
    'Kotis, Sibsig Champion: cast a creature by exiling three others',
    board({
      you: {
        bf: ['Kotis, Sibsig Champion', 'Forest*2', 'Mountain*2'],
        gy: ['Grizzly Bears', 'Hill Giant', 'Forest*4'],
      },
    }),
  ),
  preset(
    'River Kelpie: draws for the Kotis cast, not the creature entering',
    board({
      you: { bf: ['Kotis, Sibsig Champion', 'River Kelpie', 'Forest*2'], gy: ['Grizzly Bears', 'Forest*3'] },
    }),
  ),
  preset(
    'Kotis, Sibsig Champion: once per turn',
    board({
      you: {
        bf: ['Kotis, Sibsig Champion', 'Forest*2', 'Mountain*4'],
        gy: ['Grizzly Bears', 'Hill Giant', 'Forest*6'],
      },
    }),
  ),
  preset(
    'Kotis, Sibsig Champion: needs three other cards',
    board({ you: { bf: ['Kotis, Sibsig Champion', 'Forest*2'], gy: ['Grizzly Bears', 'Forest*2'] } }),
  ),
  preset(
    "Kotis, Sibsig Champion: not on an opponent's turn",
    board({
      you: { bf: ['Kotis, Sibsig Champion', 'Mountain*3'], gy: ['Dualcaster Mage', 'Forest*3'] },
      turn: 0,
    }),
  ),
  preset(
    'Kotis, Sibsig Champion: an Omen card is cast only as the creature',
    board({
      you: { bf: ['Kotis, Sibsig Champion', 'Mountain*5'], gy: ['Stormshriek Feral', 'Forest*3'] },
    }),
  ),
  preset(
    'Necromantic Selection: pick only a creature it destroyed',
    board({
      you: { bf: ['Swamp*7', 'Grizzly Bears'], hand: ['Necromantic Selection'] },
      opp: { bf: ['Serra Angel', 'Soldier Token'], gy: ['Hill Giant'] },
    }),
  ),
  preset(
    'Necromantic Selection: the stolen Angel stays yours',
    board({
      you: { bf: ['Swamp*7', 'Grizzly Bears'], hand: ['Necromantic Selection'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Reunion of the House: total power of 10 or less',
    board({
      you: { bf: ['Plains*7'], hand: ['Reunion of the House'], gy: ['Serra Angel*2', 'Hill Giant', 'Grizzly Bears', 'Ornithopter'] },
    }),
  ),
  preset(
    'Protector of the Wastes: the second target from another player',
    board({
      you: { bf: ['Plains*6', 'Sol Ring'], hand: ['Protector of the Wastes'] },
      opp: [{ bf: ['Sol Ring*2'] }, { bf: ['Phyrexian Arena'] }],
    }),
  ),
  preset(
    'Protector of the Wastes: both targets are optional',
    board({
      you: { bf: ['Plains*6', 'Sol Ring'], hand: ['Protector of the Wastes'] },
      opp: { bf: ['Sol Ring*2'] },
    }),
  ),
  preset(
    'Protector of the Wastes: in a 2-player game your own counts',
    board({
      you: { bf: ['Plains*6', 'Sol Ring'], hand: ['Protector of the Wastes'] },
      opp: { bf: ['Sol Ring*2'] },
    }),
  ),
  preset(
    'Protector of the Wastes: monstrosity exiles again',
    board({
      you: { bf: ['Protector of the Wastes', 'Plains*5'] },
      opp: { bf: ['Sol Ring*2'] },
    }),
  ),
  preset(
    'Run Away Together: the second creature from another player',
    board({
      you: { bf: ['Grizzly Bears', 'Island*2'], hand: ['Run Away Together'] },
      opp: [{ bf: ['Hill Giant', 'Craw Wurm'] }, { bf: ['Memnite'] }],
    }),
  ),
  preset(
    'Run Away Together: not castable when one player has every creature',
    board({ you: { bf: ['Island*2'], hand: ['Run Away Together'] }, opp: { bf: ['Hill Giant', 'Craw Wurm'] } }),
  ),
  preset(
    'Eliminate the Competition: sacrifice two to destroy two',
    board({
      you: { bf: ['Swamp*5', 'Grizzly Bears', 'Hill Giant', 'Young Pyromancer'], hand: ['Eliminate the Competition'] },
      opp: { bf: ['Grizzly Bears', 'Serra Angel'] },
    }),
  ),
  preset(
    "Eliminate the Competition: a target you sacrifice isn't destroyed",
    board({
      you: { bf: ['Swamp*5', 'Grizzly Bears', 'Hill Giant', 'Young Pyromancer'], hand: ['Eliminate the Competition'] },
      opp: { bf: ['Grizzly Bears', 'Serra Angel'] },
    }),
  ),
  preset(
    'Eliminate the Competition: a sacrificed Young Pyromancer, no token',
    board({
      you: { bf: ['Swamp*5', 'Grizzly Bears', 'Hill Giant', 'Young Pyromancer'], hand: ['Eliminate the Competition'] },
      opp: { bf: ['Grizzly Bears', 'Serra Angel'] },
    }),
  ),
  preset(
    'Dread Return: the target is chosen before the sacrifice',
    board({
      you: { bf: ['Grizzly Bears*2', 'Hill Giant', 'Llanowar Elves'], gy: ['Dread Return', 'Serra Angel'] },
    }),
  ),
  preset(
    'Dread Return: River Kelpie draws twice',
    board({
      you: { bf: ['River Kelpie', 'Grizzly Bears', 'Hill Giant', 'Gray Ogre'], gy: ['Dread Return', 'Serra Angel'] },
    }),
  ),
  preset(
    'Dread Return: sacrificing River Kelpie',
    board({
      you: { bf: ['River Kelpie', 'Grizzly Bears', 'Hill Giant', 'Gray Ogre'], gy: ['Dread Return', 'Serra Angel'] },
    }),
  ),
  preset(
    'Dread Return: exactly three creatures need no prompt',
    board({
      you: { bf: ['Grizzly Bears', 'Hill Giant', 'Gray Ogre'], gy: ['Dread Return', 'Serra Angel'] },
    }),
  ),
  preset(
    'Westvale Abbey: five creatures die together',
    board({
      you: { bf: ['Westvale Abbey', 'Wastes*5', 'Bastion of Remembrance', 'Human Cleric Token*5'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Westvale Abbey: six creatures ask which five',
    board({
      you: { bf: ['Westvale Abbey', 'Wastes*5', 'Human Cleric Token*5', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Westvale Abbey: Ormendahl arrives untapped and attacks',
    board({ you: { bf: ['Westvale Abbey', 'Wastes*5', 'Human Cleric Token*5'] } }),
  ),
  preset(
    'Mondrak, Glory Dominus: sacrifice two other artifacts or creatures',
    board({ you: { bf: ['Mondrak, Glory Dominus', 'Grizzly Bears', 'Sol Ring', 'Treasure Token', 'Plains*4'] } }),
  ),
  preset(
    'Zopandrel, Hunger Dominus: sacrifice two other creatures',
    board({
      you: { bf: ['Zopandrel, Hunger Dominus', 'Grizzly Bears', 'Hill Giant', 'Gray Ogre', 'Sol Ring', 'Forest*2'] },
    }),
  ),
  preset(
    'Zopandrel, Hunger Dominus: doubles only your creatures',
    board({ you: { bf: ['Zopandrel, Hunger Dominus', 'Grizzly Bears'] }, opp: { bf: ['Grizzly Bears'] } }),
  ),
  preset(
    "Zopandrel, Hunger Dominus: triggers in opponents' combats too",
    board({ you: { bf: ['Zopandrel, Hunger Dominus', 'Grizzly Bears'] }, opp: { bf: ['Grizzly Bears'] }, turn: 0 }),
  ),
  preset(
    'Hydra Broodmaster: monstrosity makes X Hydras',
    board({ you: { bf: ['Hydra Broodmaster', 'Forest*5'] } }),
  ),
  preset(
    'Hydra Broodmaster: Mondrak doubles the Hydras',
    board({ you: { bf: ['Hydra Broodmaster', 'Mondrak, Glory Dominus', 'Forest*5'] } }),
  ),
  preset(
    "Whirlwing Stormbrood: what you can cast on an opponent's turn",
    board({
      you: {
        bf: ['Whirlwing Stormbrood', 'Mountain*6', 'Island*4', 'Forest*4', 'Plains*2'],
        hand: ['Glorybringer', 'Grizzly Bears', 'Whirlwing Stormbrood', 'Stormshriek Feral'],
      },
      turn: 0,
    }),
  ),
  preset(
    'Thundermane Dragon: the top card is cast only as the creature',
    board({ you: { bf: ['Thundermane Dragon', 'Island*4', 'Mountain*4'], lib: ['Marang River Regent'] } }),
  ),
  preset(
    "Stormbreath Dragon: monstrosity hits each opponent by their own hand",
    board({
      you: { bf: ['Stormbreath Dragon', 'Mountain*7'] },
      opp: [{ hand: ['Grizzly Bears*2'] }, { hand: ['Grizzly Bears*5'] }],
    }),
  ),
  preset(
    'Stormbreath Dragon: a second monstrosity does nothing',
    board({ you: { bf: ['Stormbreath Dragon', 'Mountain*14'] }, opp: { hand: ['Grizzly Bears*2'] } }),
  ),
  preset(
    'Giggling Skitterspike: targeted by a spell, it deals damage first',
    board({ you: { bf: ['Giggling Skitterspike', 'Mountain*5', 'Forest'], hand: ['Giant Growth'] } }),
  ),
  preset(
    'Giggling Skitterspike: attacking kills a 5-life opponent before blocks',
    board({
      you: { bf: ['Giggling Skitterspike', 'Mountain*5'] },
      opp: [{}, { life: 5, bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    'Giggling Skitterspike: blocking triggers too',
    board({ you: { bf: ['Giggling Skitterspike'] }, opp: { human: true, bf: ['Hill Giant'] }, turn: 0 }),
  ),
  preset(
    'Behind the Scenes: skulk keeps bigger creatures from blocking',
    board({
      you: { bf: ['Behind the Scenes', 'Grizzly Bears'] },
      opp: { human: true, bf: ['Hill Giant', 'Grizzly Bears', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Sidar Kondo of Jamuraa: only fliers block power 2 or less',
    board({
      you: { bf: ['Sidar Kondo of Jamuraa', 'Grizzly Bears'] },
      opp: { human: true, bf: ['Hill Giant', 'Serra Angel', 'Grizzly Bears', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Sidar Kondo of Jamuraa: applies when another player attacks',
    board({
      you: { bf: ['Sidar Kondo of Jamuraa'] },
      opp: [{ human: true, bf: ['Grizzly Bears'] }, { human: true, bf: ['Hill Giant', 'Serra Angel'] }],
      turn: 0,
    }),
  ),
  preset(
    'Sidar Kondo of Jamuraa: flanking shrinks a blocker',
    board({
      you: { bf: [{ name: 'Sidar Kondo of Jamuraa', counters: { '+1/+1': 1 } }] },
      opp: { human: true, bf: ['Serra Angel'] },
    }),
  ),
  preset(
    "Behind the Scenes: a power change after blocks doesn't undo a block",
    board({
      you: { bf: ['Behind the Scenes', 'Grizzly Bears', 'Plains*5'] },
      opp: { human: true, bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Millikin: mill as the cost, mana on resolution',
    board({ you: { bf: ['Millikin'], lib: ['Hill Giant'] } }),
  ),
  preset(
    'Millikin: not a mana source when paying for a spell',
    board({ you: { bf: ['Millikin', 'Mountain'], hand: ['Sol Ring'] } }),
  ),
  preset(
    'Millikin: not activatable with an empty library',
    board({ you: { bf: ['Millikin'] }, fill: 0 }),
  ),
  preset(
    'Lithoform Engine: copy an activated ability with a new target',
    board({ you: { bf: ['Lithoform Engine', 'Prodigal Sorcerer', 'Island*2'] }, opp: { bf: ['Llanowar Elves'] } }),
  ),
  preset(
    "Lithoform Engine: can't copy an opponent's ability",
    board({
      you: { bf: ['Lithoform Engine', 'Island*2'] },
      opp: { human: true, bf: ['Prodigal Sorcerer'] },
      turn: 0,
    }),
  ),
  preset(
    'Lithoform Engine: copy a triggered ability',
    board({ you: { bf: ['Lithoform Engine', 'Forest*2', 'Island*2'], hand: ['Elvish Visionary'] } }),
  ),
  preset(
    'Lithoform Engine: copy a permanent spell',
    board({ you: { bf: ['Lithoform Engine', 'Forest*2', 'Island*4'], hand: ['Grizzly Bears'] } }),
  ),
  preset(
    'Lithoform Engine: a copied divided trigger keeps its split',
    board({
      you: { bf: ['Lithoform Engine', 'Mountain*6', 'Island*2'], hand: ['Inferno Titan'] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant', 'Gray Ogre'] },
    }),
  ),
  preset(
    'Verrak, Warped Sengir: pay the life again to copy the ability',
    board({
      you: { bf: ['Verrak, Warped Sengir', "Arguel's Blood Fast", 'Swamp*2'] },
    }),
  ),
  preset(
    "Illusionist's Bracers: copies the equipped creature's ability",
    board({
      you: { bf: ['Prodigal Sorcerer', { name: "Illusionist's Bracers", attach: 'Prodigal Sorcerer' }] },
      opp: { bf: ['Llanowar Elves'] },
    }),
  ),
  preset(
    "Illusionist's Bracers: a mana ability isn't copied",
    board({ you: { bf: ['Llanowar Elves', { name: "Illusionist's Bracers", attach: 'Llanowar Elves' }] } }),
  ),
  preset(
    "Illusionist's Bracers: no copy once the creature is sacrificed",
    board({ you: { bf: ['Sakura-Tribe Elder', { name: "Illusionist's Bracers", attach: 'Sakura-Tribe Elder' }] } }),
  ),
  preset(
    "Illusionist's Bracers: the copy survives the original being countered",
    board({
      you: {
        bf: ['Prodigal Sorcerer', { name: "Illusionist's Bracers", attach: 'Prodigal Sorcerer' }, 'Island*6'],
        hand: ['Sublime Epiphany'],
      },
    }),
  ),
  preset(
    'Inalla, Archmage Ritualist: eminence from the command zone',
    board({ you: { cmd: ['Inalla, Archmage Ritualist'], bf: ['Island*4'], hand: ['Prodigal Sorcerer'] } }),
  ),
  preset(
    'Inalla, Archmage Ritualist: declining eminence makes nothing',
    board({ you: { cmd: ['Inalla, Archmage Ritualist'], bf: ['Island*4'], hand: ['Prodigal Sorcerer'] } }),
  ),
  preset(
    "Virtue of Knowledge: doesn't double eminence from the command zone",
    board({
      you: { cmd: ['Inalla, Archmage Ritualist'], bf: ['Virtue of Knowledge', 'Island*4'], hand: ['Prodigal Sorcerer'] },
    }),
  ),
  preset(
    'Virtue of Knowledge: doubles eminence with Inalla on the battlefield',
    board({
      you: {
        bf: [{ name: 'Inalla, Archmage Ritualist', commander: true }, 'Virtue of Knowledge', 'Island*5'],
        hand: ['Prodigal Sorcerer'],
      },
    }),
  ),
  preset(
    'Virtue of Knowledge: Elvish Visionary draws 2',
    board({ you: { bf: ['Virtue of Knowledge', 'Forest*2'], hand: ['Elvish Visionary'] } }),
  ),
  preset(
    'Inalla, Archmage Ritualist: tap five Wizards, sick ones included',
    board({
      you: {
        bf: [
          { name: 'Inalla, Archmage Ritualist', commander: true },
          'Prodigal Sorcerer*4',
          { name: 'Prodigal Sorcerer', sick: true },
        ],
      },
    }),
  ),
  preset(
    'Electroduplicate: a copy of its token keeps the extras',
    board({ you: { bf: ['Grizzly Bears', 'Mountain*7'], hand: ['Electroduplicate'] } }),
  ),
  preset(
    "Thousand-Year Storm: creature spells don't count",
    board({
      you: { bf: ['Thousand-Year Storm', 'Island', 'Mountain*2', 'Forest*2'], hand: ['Opt', 'Grizzly Bears', 'Shock'] },
      opp: { bf: ['Grizzly Bears', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Thousand-Year Storm: each copy gets its own target',
    board({
      you: { bf: ['Thousand-Year Storm', 'Island', 'Mountain*2'], hand: ['Opt', 'Shock', 'Lightning Bolt'] },
      opp: { bf: ['Grizzly Bears', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Thousand-Year Storm: a countered spell still counts',
    board({
      you: { bf: ['Thousand-Year Storm', 'Island', 'Mountain'], hand: ['Opt', 'Shock'] },
      opp: { human: true, bf: ['Island*2'], hand: ['Counterspell'] },
    }),
  ),
  preset(
    'Thousand-Year Storm: spells cast before it arrived count',
    board({ you: { bf: ['Island*3', 'Mountain*5'], hand: ['Thousand-Year Storm', 'Opt', 'Shock'] } }),
  ),
  preset(
    'Thousand-Year Storm: the count is fixed as it triggers',
    board({ you: { bf: ['Thousand-Year Storm', 'Island', 'Mountain*2'], hand: ['Opt', 'Lightning Bolt', 'Shock'] } }),
  ),
  preset(
    "Brain Freeze: storm counts every player's spells",
    board({
      you: { bf: ['Island*3'], hand: ['Opt', 'Brain Freeze'] },
      opp: { human: true, bf: ['Island*2'], hand: ['Counterspell'] },
    }),
  ),
  preset(
    'Chain of Vapor: the bounced player may copy it back',
    board({
      you: { bf: ['Island*3', 'Grizzly Bears'], hand: ['Chain of Vapor'] },
      opp: { human: true, bf: ['Grizzly Bears', 'Forest*4'] },
    }),
  ),
  preset(
    'Chain of Vapor: no lands, no offer',
    board({ you: { bf: ['Island'], hand: ['Chain of Vapor'] }, opp: { human: true, bf: ['Grizzly Bears'] } }),
  ),
  preset(
    'Chain of Vapor: the controller is asked, not the owner',
    board({
      you: { bf: ['Island*3', 'Mountain*3'], hand: ['Act of Treason', 'Chain of Vapor'] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Sink into Stupor: returns a spell on the stack',
    board({
      you: { bf: ['Island*3'], hand: ['Sink into Stupor'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] },
      turn: 0,
    }),
  ),
  preset(
    "Sink into Stupor: works on a spell that can't be countered",
    board({
      you: { bf: ['Island*3', 'Grizzly Bears'], hand: ['Sink into Stupor'] },
      opp: { human: true, bf: ['Forest', 'Swamp'], hand: ['Abrupt Decay'] },
      turn: 0,
    }),
  ),
  preset(
    'Sink into Stupor: returns a creature',
    board({ you: { bf: ['Island*3'], hand: ['Sink into Stupor'] }, opp: { bf: ['Grizzly Bears'] } }),
  ),
  preset(
    "Sink into Stupor: only an opponent's spells and nonland permanents",
    board({
      you: { bf: ['Island*4', 'Grizzly Bears'], hand: ['Opt', 'Sink into Stupor'] },
      opp: { bf: ['Grizzly Bears', 'Mountain*2'] },
    }),
  ),
  preset(
    'Soporific Springs: pay 3 life to enter untapped',
    board({ you: { hand: ['Sink into Stupor'] } }),
  ),
  preset(
    'Soporific Springs: decline and it enters tapped',
    board({ you: { hand: ['Sink into Stupor'] } }),
  ),
  preset(
    "Wandering Archaic: an opponent who can't pay {2} isn't asked",
    board({
      you: { bf: ['Wandering Archaic', 'Island*3'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] },
      turn: 0,
    }),
  ),
  preset(
    'Wandering Archaic: unpaid, you copy the spell',
    board({
      you: { bf: ['Wandering Archaic', 'Island*3'] },
      opp: { human: true, bf: ['Mountain*3'], hand: ['Lightning Bolt'] },
      turn: 0,
    }),
  ),
  preset(
    'Wandering Archaic: paid, no copy',
    board({
      you: { bf: ['Wandering Archaic', 'Island*3'] },
      opp: { human: true, bf: ['Mountain*3'], hand: ['Lightning Bolt'] },
      turn: 0,
    }),
  ),
  preset(
    'Explore the Vastlands: each player picks from their own top five',
    board({
      you: { bf: ['Island*3'], hand: ['Wandering Archaic'], lib: ['Forest', 'Lightning Bolt', 'Grizzly Bears', 'Island', 'Opt'] },
      opp: { human: true, lib: ['Mountain', 'Divination', 'Hill Giant', 'Plains', 'Shock'] },
    }),
  ),
  preset(
    'Explore the Vastlands: taking nothing still gains 3',
    board({
      you: { bf: ['Island*3'], hand: ['Wandering Archaic'], lib: ['Forest', 'Lightning Bolt', 'Grizzly Bears', 'Island', 'Opt'] },
      opp: { human: true, lib: ['Mountain', 'Divination', 'Hill Giant', 'Plains', 'Shock'] },
    }),
  ),
  preset(
    "Thassa's Oracle: devotion 2 against a library of 2 wins",
    board({
      you: { bf: ['Island*2'], hand: ["Thassa's Oracle"], lib: ['Forest', 'Mountain'] },
      opp: [{ lib: ['Mountain*40'] }, { lib: ['Mountain*40'] }],
      fill: 0,
    }),
  ),
  preset(
    "Thassa's Oracle: a library of 5 doesn't win",
    board({
      you: { bf: ['Island*2'], hand: ["Thassa's Oracle"], lib: ['Grizzly Bears', 'Lightning Bolt', 'Forest', 'Island', 'Opt'] },
      opp: { lib: ['Mountain*40'] },
      fill: 0,
    }),
  ),
  preset(
    "Thassa's Oracle: devotion equal to the library wins",
    board({
      you: { bf: ['Island*2', 'Laboratory Maniac'], hand: ["Thassa's Oracle"], lib: ['Forest', 'Mountain', 'Plains'] },
      opp: { lib: ['Mountain*40'] },
      fill: 0,
    }),
  ),
  preset(
    "Thassa's Oracle: removed in response, devotion drops",
    board({
      you: { bf: ['Island*2'], hand: ["Thassa's Oracle"], lib: ['Forest', 'Mountain'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'], lib: ['Mountain*40'] },
      fill: 0,
    }),
  ),
  preset(
    'Pact of Negation: pay at your next upkeep',
    board({
      you: { bf: ['Island*5'], hand: ['Pact of Negation'] },
      opp: { human: true, bf: ['Forest*2'], hand: ['Grizzly Bears'] },
      turn: 0,
    }),
  ),
  preset(
    "Pact of Negation: can't pay, you lose",
    board({
      you: { bf: ['Island*2'], hand: ['Pact of Negation'] },
      opp: { human: true, bf: ['Forest*2'], hand: ['Grizzly Bears'] },
      turn: 0,
    }),
  ),
  preset(
    'Pact of Negation: a countered Pact costs nothing later',
    board({
      you: { bf: ['Island*2'], hand: ['Pact of Negation'] },
      opp: { human: true, bf: ['Forest*2', 'Island*2'], hand: ['Grizzly Bears', 'Counterspell'] },
      turn: 0,
    }),
  ),
  preset(
    'Pact of Negation: against Abrupt Decay you still pay',
    board({
      you: { bf: ['Island*5', 'Grizzly Bears'], hand: ['Pact of Negation'] },
      opp: { human: true, bf: ['Forest', 'Swamp'], hand: ['Abrupt Decay'] },
      turn: 0,
    }),
  ),
  preset(
    "Summoner's Pact: only green creatures",
    board({
      you: { bf: ['Forest*4'], hand: ["Summoner's Pact"], lib: ['Hill Giant', 'Grizzly Bears', 'Craw Wurm', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Mirrodin Besieged: Phyrexian, the 15th artifact makes the target lose',
    board({
      you: { bf: ['Island*3'], hand: ['Mirrodin Besieged', 'Sol Ring'], gy: ['Ornithopter*7', 'Memnite*7'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    "Mirrodin Besieged: destroying it in response doesn't stop it",
    board({
      you: { bf: ['Island*3'], hand: ['Mirrodin Besieged', 'Sol Ring'], gy: ['Ornithopter*7', 'Memnite*7'] },
      opp: [{ human: true, bf: ['Forest', 'Swamp'], hand: ['Abrupt Decay'] }, {}],
    }),
  ),
  preset(
    'Mirrodin Besieged: Mirran makes a Myr',
    board({ you: { bf: ['Island*4'], hand: ['Mirrodin Besieged', 'Sol Ring'] } }),
  ),
  preset(
    'Weaver of Harmony: pumps other enchantment creatures',
    board({ you: { bf: ['Weaver of Harmony*2'] } }),
  ),
  preset(
    'Weaver of Harmony: a copied Banishing Light trigger is linked too',
    board({
      you: { bf: ['Weaver of Harmony', 'Forest', 'Plains*3'], hand: ['Banishing Light'] },
      opp: { human: true, bf: ['Grizzly Bears', 'Llanowar Elves', 'Forest', 'Swamp'], hand: ['Abrupt Decay'] },
    }),
  ),
  preset(
    "Weaver of Harmony: won't copy a creature's ability",
    board({ you: { bf: ['Weaver of Harmony', 'Prodigal Sorcerer', 'Forest'] } }),
  ),
  preset(
    'Weaver of Harmony: judges the source as it last was',
    board({ you: { bf: ['Weaver of Harmony', 'Forest', 'Island*4'], hand: ['Mirrormade'] }, opp: { bf: ['Mind Stone'] } }),
  ),
  preset(
    'Vantress Visions: copy an ability, then cast Virtue later',
    board({ you: { bf: ['Prodigal Sorcerer', 'Island*9'], hand: ['Virtue of Knowledge'] } }),
  ),
  preset(
    'Sword of Wealth and Power: protection from instants',
    board({
      you: { bf: ['Grizzly Bears', { name: 'Sword of Wealth and Power', attach: 'Grizzly Bears' }] },
      opp: { human: true, bf: ['Prodigal Sorcerer', 'Mountain'], hand: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Sword of Wealth and Power: the next instant is copied once',
    board({
      you: { bf: ['Grizzly Bears', { name: 'Sword of Wealth and Power', attach: 'Grizzly Bears' }, 'Mountain', 'Island'], hand: ['Lightning Bolt', 'Opt'] },
    }),
  ),
  preset(
    "Sword of Wealth and Power: the copy doesn't carry to next turn",
    board({
      you: { bf: ['Grizzly Bears', { name: 'Sword of Wealth and Power', attach: 'Grizzly Bears' }, 'Mountain'], hand: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Thunderclap Drake: instants and sorceries cost {1} less',
    board({ you: { bf: ['Thunderclap Drake', 'Island*3'], hand: ['Divination', 'Opt'] } }),
  ),
  preset(
    'Thunderclap Drake: no commander casts, no copies',
    board({ you: { cmd: ['Krenko, Mob Boss'], bf: ['Thunderclap Drake', 'Island*3', 'Mountain'], hand: ['Lightning Bolt'] } }),
  ),
  preset(
    'Thunderclap Drake: one copy per commander cast',
    board({ you: { cmd: ['Krenko, Mob Boss'], bf: ['Thunderclap Drake', 'Island*3', 'Mountain*5'], hand: ['Lightning Bolt'] } }),
  ),
  preset(
    'Primal Amulet: decline the flip, then accept it',
    board({ you: { bf: [{ name: 'Primal Amulet', counters: { charge: 3 } }, 'Island', 'Mountain'], hand: ['Opt', 'Lightning Bolt'] } }),
  ),
  preset(
    'Primal Wellspring: a countered Bolt is still copied',
    board({
      you: { bf: [{ name: 'Primal Amulet', counters: { charge: 3 } }, 'Island'], hand: ['Opt', 'Lightning Bolt'] },
      opp: { human: true, bf: ['Island*2'], hand: ['Counterspell'] },
    }),
  ),
  preset(
    'Primal Wellspring: mana spent on a creature copies nothing',
    board({ you: { bf: [{ name: 'Primal Amulet', counters: { charge: 3 } }, 'Island', 'Mountain*3'], hand: ['Opt', 'Hill Giant'] } }),
  ),
  preset(
    "Reverberate: copy an opponent's Bolt at them",
    board({
      you: { bf: ['Mountain*2'], hand: ['Reverberate'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] },
      turn: 0,
    }),
  ),
  preset(
    'Dualcaster Mage: a copied Divination draws for you',
    board({
      you: { bf: ['Mountain*3'], hand: ['Dualcaster Mage'] },
      opp: { human: true, bf: ['Island*3'], hand: ['Divination'] },
      turn: 0,
    }),
  ),
  preset(
    'Reverberate: a copied Izzet Charm keeps its mode',
    board({
      you: { bf: ['Mountain*2', 'Grizzly Bears'], hand: ['Reverberate'] },
      opp: { human: true, bf: ['Grizzly Bears', 'Mountain', 'Island'], hand: ['Izzet Charm'] },
      turn: 0,
    }),
  ),
  preset(
    'Kitsa, Otterball Elite: copying needs power 3',
    board({ you: { bf: ['Kitsa, Otterball Elite', 'Island*5'], hand: ['Opt', 'Brainstorm'] } }),
  ),
  preset(
    "Kitsa, Otterball Elite: never an opponent's spell",
    board({
      you: { bf: [{ name: 'Kitsa, Otterball Elite', counters: { '+1/+1': 2 } }, 'Island*2'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] },
      turn: 0,
    }),
  ),
  preset(
    'Jin-Gitaxias, Progress Tyrant: copies your first artifact each turn',
    board({ you: { bf: ['Jin-Gitaxias, Progress Tyrant', 'Island*4'], hand: ['Sol Ring*2', 'Opt'] } }),
  ),
  preset(
    'Jin-Gitaxias, Progress Tyrant: counters once per turn in total',
    board({
      you: { bf: ['Jin-Gitaxias, Progress Tyrant'] },
      opp: [{ human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] }, { human: true, bf: ['Mountain'], hand: ['Shock'] }],
      turn: 0,
    }),
  ),
  preset(
    'Jin-Gitaxias, Progress Tyrant: copying resets each turn',
    board({ you: { bf: ['Jin-Gitaxias, Progress Tyrant', 'Island*2'], hand: ['Sol Ring*2'] } }),
  ),
  preset(
    'Jin-Gitaxias, Progress Tyrant: an artifact cast before it arrived',
    board({ you: { bf: ['Island*7'], hand: ['Sol Ring*2', 'Jin-Gitaxias, Progress Tyrant'] } }),
  ),
  preset(
    'Laboratory Maniac: drawing from an empty library wins',
    board({
      you: { bf: ['Laboratory Maniac', 'Island*3'], hand: ['Divination'], lib: ['Forest'] },
      opp: { lib: ['Mountain*40'] },
      fill: 0,
    }),
  ),
  preset(
    "Laboratory Maniac: the opponent's Platinum Angel stops the win",
    board({
      you: { bf: ['Laboratory Maniac', 'Island'], hand: ['Opt'] },
      opp: { bf: ['Platinum Angel'], lib: ['Mountain*40'] },
      fill: 0,
    }),
  ),
  preset(
    'Platinum Angel: you stay in at 0 life',
    board({
      you: { life: 1, bf: ['Platinum Angel'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Platinum Angel: you stay in with 10 poison',
    board({ you: { poison: 10, bf: ['Platinum Angel'] } }),
  ),
  preset(
    'Platinum Angel: you lose once it leaves',
    board({
      you: { life: 1, bf: ['Platinum Angel', 'Swamp*2'], hand: ['Doom Blade'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Platinum Angel: conceding still loses',
    board({ you: { bf: ['Platinum Angel'] } }),
  ),
  preset(
    'Herald of Eternal Dawn: flashed in, you stay in at 0 life',
    board({
      you: { life: 1, bf: ['Plains*7'], hand: ['Herald of Eternal Dawn'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] },
      turn: 0,
    }),
  ),
  preset(
    "Notion Thief: an opponent's draws win you the game",
    board({
      you: { bf: ['Laboratory Maniac', 'Notion Thief', 'Island*2'] },
      opp: { human: true, bf: ['Island*3'], hand: ['Divination'], lib: ['Mountain*40'] },
      turn: 0,
      fill: 0,
    }),
  ),
  preset(
    'Jace, Wielder of Mysteries: -8 wins from a library of 5',
    board({
      you: {
        bf: [{ name: 'Jace, Wielder of Mysteries', counters: { loyalty: 8 } }],
        lib: ['Forest', 'Mountain', 'Plains', 'Island', 'Swamp'],
      },
      opp: { lib: ['Mountain*40'] },
      fill: 0,
    }),
  ),
  preset(
    'Jace, Wielder of Mysteries: +1 mills, then draws',
    board({
      you: {
        bf: [{ name: 'Jace, Wielder of Mysteries', counters: { loyalty: 8 } }],
        lib: ['Forest', 'Mountain', 'Plains', 'Island', 'Swamp'],
      },
      opp: { lib: ['Mountain*40'] },
      fill: 0,
    }),
  ),
  preset(
    "Angel's Grace: split second",
    board({
      you: { life: 3, bf: ['Plains*2'], hand: ["Angel's Grace"] },
      opp: { human: true, bf: ['Vampire Nighthawk', 'Serra Angel', 'Mountain*2', 'Swamp*2'], hand: ['Lightning Bolt', 'Sign in Blood'] },
      turn: 0,
      step: 'begin-combat',
    }),
  ),
  preset(
    "Angel's Grace: combat damage stops at 1",
    board({
      you: { life: 3, bf: ['Plains*2'], hand: ["Angel's Grace"] },
      opp: { human: true, bf: ['Vampire Nighthawk', 'Serra Angel'] },
      turn: 0,
      step: 'begin-combat',
    }),
  ),
  preset(
    "Angel's Grace: life loss still goes below 1",
    board({
      you: { life: 1, bf: ['Plains*2'], hand: ["Angel's Grace"] },
      opp: { human: true, bf: ['Swamp*2', 'Mountain'], hand: ['Sign in Blood', 'Lightning Bolt'] },
      turn: 0,
    }),
  ),
  preset(
    "Angel's Grace: you lose at cleanup",
    board({
      you: { life: 1, bf: ['Plains*2'], hand: ["Angel's Grace"] },
      opp: { human: true, bf: ['Swamp*2'], hand: ['Sign in Blood'] },
      turn: 0,
    }),
  ),
  preset(
    "Everybody Lives!: Night's Whisper costs no life",
    board({ you: { bf: ['Plains*2', 'Swamp*2'], hand: ['Everybody Lives!', "Night's Whisper"] } }),
  ),
  preset(
    'Everybody Lives!: Toxic Deluge only for X = 0',
    board({ you: { bf: ['Plains*2', 'Swamp*3'], hand: ['Everybody Lives!', 'Toxic Deluge'] }, opp: { bf: ['Hill Giant'] } }),
  ),
  preset(
    'Everybody Lives!: Phyrexian mana needs real mana',
    board({ you: { bf: ['Plains*3'], hand: ['Everybody Lives!', 'Dismember'] }, opp: { bf: ['Hill Giant'] } }),
  ),
  preset(
    'Everybody Lives!: Steam Vents enters tapped',
    board({ you: { bf: ['Plains*2'], hand: ['Everybody Lives!', 'Steam Vents'] } }),
  ),
  preset(
    "Everybody Lives!: hexproof for the opponent's creatures",
    board({
      you: { bf: ['Plains*2', 'Swamp*3', 'Grizzly Bears'], hand: ['Everybody Lives!', 'Dismember'] },
      opp: { bf: ['Hill Giant', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Everybody Lives!: conceding still loses',
    board({ you: { bf: ['Plains*2'], hand: ['Everybody Lives!'] } }),
  ),
  preset(
    'Toxic Deluge: paying your last life loses before it resolves',
    board({
      you: {
        life: 3,
        bf: ['Swamp*3', 'Grizzly Bears'],
        hand: ['Toxic Deluge', 'Forest*3', 'Island*3', 'Mountain*3'],
      },
      opp: [{ bf: ['Hill Giant'] }, { bf: ['Craw Wurm'] }],
    }),
  ),
  preset(
    'Pact of Negation: losing in your own upkeep',
    board({
      you: { bf: ['Island'], hand: ['Opt', 'Pact of Negation'] },
      opp: [{ bf: ['Hill Giant'] }, { bf: ['Craw Wurm'] }],
    }),
  ),
  preset(
    'Felidar Sovereign: wins at your upkeep at 40 life',
    board({ you: { life: 40, bf: ['Felidar Sovereign'] }, turn: 0, step: 'end' }),
  ),
  preset(
    'Felidar Sovereign: Bolted in response, no win',
    board({
      you: { life: 40, bf: ['Felidar Sovereign'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Triskaidekaphile: wins with exactly 13 in hand',
    board({ you: { bf: ['Triskaidekaphile'], hand: ['Forest*13'] }, turn: 0, step: 'end' }),
  ),
  preset(
    "Triskaidekaphile: 14 in hand doesn't trigger",
    board({ you: { bf: ['Triskaidekaphile'], hand: ['Forest*14'] }, turn: 0, step: 'end' }),
  ),
  preset(
    'Triskaidekaphile: no cleanup discard',
    board({ you: { bf: ['Triskaidekaphile'], hand: ['Forest*14'] } }),
  ),
  preset(
    'Helix Pinnacle: X counters, then a win at 100',
    board({ you: { bf: [{ name: 'Helix Pinnacle', counters: { tower: 99 } }, 'Forest*2'] } }),
  ),
  preset(
    "Helix Pinnacle: Abrupt Decay can't target it",
    board({
      you: { bf: [{ name: 'Helix Pinnacle', counters: { tower: 99 } }] },
      opp: { human: true, bf: ['Forest', 'Swamp'], hand: ['Abrupt Decay'] },
      turn: 0,
    }),
  ),
  preset(
    'Simic Ascendancy: one counter, one growth counter, a win at 20',
    board({ you: { bf: [{ name: 'Simic Ascendancy', counters: { growth: 19 } }, 'Grizzly Bears', 'Forest*2', 'Island'] } }),
  ),
  preset(
    "Revel in Riches: Treasures only for opponents' creatures",
    board({
      you: { bf: ['Revel in Riches', 'Grizzly Bears', 'Mountain*2'], hand: ['Lightning Bolt*2'] },
      opp: { bf: ['Llanowar Elves'] },
    }),
  ),
  preset(
    "Hellkite Tyrant: takes only the damaged player's artifacts",
    board({ you: { bf: ['Hellkite Tyrant'] }, opp: [{ bf: ['Sol Ring', 'Mind Stone'] }, { bf: ['Sol Ring'] }] }),
  ),
  preset(
    'Knuckles the Echidna: one Treasure per combat damage step',
    board({ you: { bf: ['Knuckles the Echidna', 'Grizzly Bears'] } }),
  ),
  preset(
    'Reliquary Tower: newer than the Toad, no discard',
    board({ you: { bf: ['Twenty-Toed Toad', 'Island*2'], hand: ['Reliquary Tower', 'Forest*24'] } }),
  ),
  preset(
    'Twenty-Toed Toad: newer than the Tower, discard to 20',
    board({ you: { bf: ['Reliquary Tower', 'Island*3', 'Forest*2'], hand: ['Twenty-Toed Toad', 'Forest*24'] } }),
  ),
  preset(
    'Twenty-Toed Toad: order the triggers to win',
    board({ you: { bf: ['Twenty-Toed Toad', 'Grizzly Bears'], hand: ['Forest*19'] } }),
  ),
  preset(
    "Twenty-Toed Toad: the other order doesn't win",
    board({ you: { bf: ['Twenty-Toed Toad', 'Grizzly Bears'], hand: ['Forest*19'] } }),
  ),
  preset(
    'Approach of the Second Sun: the first one goes back in the library',
    board({
      you: {
        bf: ['Plains*7'],
        hand: ['Approach of the Second Sun'],
        lib: ['Forest', 'Mountain', 'Island', 'Swamp', 'Plains', 'Grizzly Bears', 'Hill Giant', 'Craw Wurm', 'Opt', 'Shock'],
      },
    }),
  ),
  preset(
    'Approach of the Second Sun: the second one from hand wins',
    board({ you: { bf: ['Plains*14'], hand: ['Approach of the Second Sun*2'] } }),
  ),
  preset(
    'Approach of the Second Sun: a countered first still counts',
    board({
      you: { bf: ['Plains*14'], hand: ['Approach of the Second Sun*2'] },
      opp: { human: true, bf: ['Island*2'], hand: ['Counterspell'] },
    }),
  ),
  preset(
    'Approach of the Second Sun: a short library takes it at the bottom',
    board({
      you: { bf: ['Plains*7'], hand: ['Approach of the Second Sun'], lib: ['Forest', 'Mountain', 'Island'] },
      opp: { lib: ['Mountain*40'] },
      fill: 0,
    }),
  ),
  preset(
    'Approach of the Second Sun: the same card recast counts',
    board({
      you: { bf: ['Plains*14', 'Island'], hand: ['Approach of the Second Sun', 'Opt'] },
      opp: { lib: ['Mountain*40'] },
      fill: 0,
    }),
  ),
  preset(
    'Approach of the Second Sun: a Reverberate copy just stops existing',
    board({ you: { bf: ['Plains*14', 'Mountain*2'], hand: ['Approach of the Second Sun*2', 'Reverberate'] } }),
  ),
  preset(
    'Vorpal Sword: a player hit loses the game',
    board({
      you: { bf: ['Grizzly Bears', { name: 'Vorpal Sword', attach: 'Grizzly Bears' }, 'Swamp*8'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    "Vorpal Sword: without the activation it's only +2/+0",
    board({
      you: { bf: ['Grizzly Bears', { name: 'Vorpal Sword', attach: 'Grizzly Bears' }] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Vorpal Sword: the ability lasts only that turn',
    board({
      you: { bf: ['Grizzly Bears', { name: 'Vorpal Sword', attach: 'Grizzly Bears' }, 'Swamp*8'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Summon: Primal Odin: chapter II makes a hit player lose',
    board({
      you: { bf: [{ name: 'Summon: Primal Odin', counters: { lore: 1 } }] },
      opp: [{}, {}],
      step: 'upkeep',
    }),
  ),
  preset(
    'Summon: Primal Odin: the trigger works after Odin is gone',
    board({
      you: { bf: [{ name: 'Summon: Primal Odin', counters: { lore: 1 } }, 'Mountain'], hand: ['Lightning Bolt'] },
      opp: [{}, {}],
      step: 'upkeep',
    }),
  ),
  preset(
    "Platinum Angel: Bob doesn't lose to Vorpal Sword",
    board({
      you: { bf: ['Grizzly Bears', { name: 'Vorpal Sword', attach: 'Grizzly Bears' }, 'Swamp*8'] },
      opp: [{ bf: [{ name: 'Platinum Angel', tapped: true }] }, {}],
    }),
  ),
  // --- Mana abilities: colours chosen, lands' types, doubling (2026-10-03, third round) --------
  preset(
    'Nykthos: one menu entry per colour you have devotion to',
    board({
      you: { bf: ['Nykthos, Shrine to Nyx', 'Gray Merchant of Asphodel', 'Deathrite Shaman', 'Kinnan, Bonder Prodigy', 'Island*3'] },
    }),
  ),
  preset(
    'Nykthos: tapping for black',
    board({
      you: { bf: ['Nykthos, Shrine to Nyx', 'Gray Merchant of Asphodel', 'Deathrite Shaman', 'Kinnan, Bonder Prodigy', 'Island*3'] },
    }),
  ),
  preset(
    'Nykthos: pays for a second Gray Merchant',
    board({
      you: {
        bf: ['Nykthos, Shrine to Nyx', 'Gray Merchant of Asphodel', 'Deathrite Shaman', 'Kinnan, Bonder Prodigy', 'Island*3'],
        hand: ['Gray Merchant of Asphodel'],
      },
    }),
  ),
  preset(
    'Nykthos: the menu updates when devotion changes',
    board({
      you: {
        bf: ['Nykthos, Shrine to Nyx', 'Gray Merchant of Asphodel', 'Deathrite Shaman', 'Kinnan, Bonder Prodigy', 'Island*3', 'Forest'],
        hand: ['Llanowar Elves'],
      },
    }),
  ),
  preset(
    'Nyx Lotus: tapped by hand, no {2} to pay',
    board({
      you: { bf: [{ name: 'Nyx Lotus', tapped: false }, 'Gray Merchant of Asphodel', 'Deathrite Shaman'] },
    }),
  ),
  preset(
    'Nyx Lotus: enters tapped',
    board({ you: { bf: ['Island*4'], hand: ['Nyx Lotus'] } }),
  ),
  preset(
    'Nykthos: Mana Reflection doubles the black',
    board({
      you: { bf: ['Nykthos, Shrine to Nyx', 'Gray Merchant of Asphodel', 'Deathrite Shaman', 'Island*2', 'Mana Reflection'] },
    }),
  ),
  preset(
    "Nykthos: Mirari's Wake's extra {B} isn't doubled",
    board({
      you: { bf: ['Nykthos, Shrine to Nyx', 'Gray Merchant of Asphodel', 'Deathrite Shaman', 'Island*2', 'Mana Reflection', "Mirari's Wake"] },
    }),
  ),
  preset(
    'Three Tree City: two mana of any one colour for two Bears',
    board({ you: { bf: ['Grizzly Bears*2', 'Llanowar Elves', 'Swamp*2'], hand: ['Three Tree City'] } }),
  ),
  preset(
    'Three Tree City: no creature of the chosen type',
    board({ you: { bf: ['Llanowar Elves', 'Swamp*2'], hand: ['Three Tree City'] } }),
  ),
  preset(
    'Mox Amber: no mana without a legendary of your own',
    board({
      you: { bf: ['Mox Amber', 'Llanowar Elves', 'Grizzly Bears'] },
      opp: { bf: ['Teysa Karlov'] },
    }),
  ),
  preset(
    "The Grey Havens: an opponent's graveyard doesn't count",
    board({
      you: { bf: ['The Grey Havens'], gy: ['Grizzly Bears'] },
      opp: { gy: ['Kinnan, Bonder Prodigy'] },
    }),
  ),
  preset(
    "Mox Amber: one mana of one of Teysa's colours",
    board({ you: { bf: ['Mox Amber', 'Teysa Karlov'] } }),
  ),
  preset(
    'Plaza of Heroes: mana among your legendary permanents',
    board({ you: { bf: ['Plaza of Heroes', 'Teysa Karlov'] } }),
  ),
  preset(
    'The Grey Havens: a legendary creature card in your graveyard',
    board({ you: { bf: ['The Grey Havens'], gy: ['Teysa Karlov'] } }),
  ),
  preset(
    'Faeburrow Elder: grows with each colour you control',
    board({ you: { bf: ['Faeburrow Elder', 'Plains*2', 'Swamp*2'], hand: ['Teysa Karlov'] } }),
  ),
  preset(
    'Bloom Tender: one mana of each colour, no prompt',
    board({ you: { bf: ['Bloom Tender', 'Teysa Karlov'] } }),
  ),
  preset(
    'Faeburrow Elder: one mana of each colour, no prompt',
    board({ you: { bf: ['Faeburrow Elder', 'Teysa Karlov'] } }),
  ),
  preset(
    'Bloom Tender: alone it makes just {G}',
    board({ you: { bf: ['Bloom Tender'] } }),
  ),
  preset(
    "Plaza of Heroes: legendary-only mana won't cast Lightning Bolt",
    board({ you: { bf: ['Plaza of Heroes'], hand: ['Lightning Bolt'] } }),
  ),
  preset(
    'Plaza of Heroes: legendary-only mana casts a legendary spell',
    board({ you: { bf: ['Plaza of Heroes', 'Mountain*3'], hand: ['Krenko, Mob Boss'] } }),
  ),
  preset(
    'Chrome Mox: what can be imprinted',
    board({ you: { hand: ['Chrome Mox', 'Izzet Charm', 'Sol Ring', 'Forest', "Kozilek's Channeler"] } }),
  ),
  preset(
    'Chrome Mox: an imprinted Izzet Charm gives {U} or {R}',
    board({ you: { hand: ['Chrome Mox', 'Izzet Charm'] } }),
  ),
  preset(
    'Chrome Mox: a recast Mox loses its old imprint',
    board({ you: { bf: ['Island*2'], hand: ['Chrome Mox', 'Izzet Charm', 'Boomerang'] } }),
  ),
  preset(
    'Chrome Mox: a colourless imprint gives no mana',
    board({ you: { hand: ['Chrome Mox', "Kozilek's Channeler"] } }),
  ),
  preset(
    "Mirari's Wake: you pick the extra mana's type",
    board({ you: { bf: ["Mirari's Wake", 'Azorius Chancery'] } }),
  ),
  preset(
    "Mirari's Wake: creatures get +1/+1",
    board({ you: { bf: ["Mirari's Wake", 'Grizzly Bears'] } }),
  ),
  preset(
    "Mirari's Wake: the extra mana isn't creature-only",
    board({ you: { bf: ["Mirari's Wake", 'Ancient Ziggurat'], hand: ['Savannah Lions', 'Swords to Plowshares'] } }),
  ),
  preset(
    'Fertile Ground: one extra mana of any colour',
    board({ you: { bf: ['Forest', { name: 'Fertile Ground', attach: 'Forest' }] } }),
  ),
  preset(
    'Utopia Sprawl: can only enchant a Forest',
    board({ you: { bf: ['Forest*2', 'Plains'], hand: ['Utopia Sprawl'] } }),
  ),
  preset(
    'Utopia Sprawl: the Forest adds {G}{U} with no prompt',
    board({ you: { bf: ['Forest*2'], hand: ['Utopia Sprawl'] } }),
  ),
  preset(
    'Utopia Sprawl: the auto-payer counts the extra mana',
    board({ you: { bf: ['Forest*2'], hand: ['Utopia Sprawl', 'Think Twice'] } }),
  ),
  preset(
    'Zendikar Resurgent: a Forest makes {G}{G}',
    board({ you: { bf: ['Zendikar Resurgent', 'Forest'] } }),
  ),
  preset(
    'Zendikar Resurgent: draws when you cast a creature',
    board({ you: { bf: ['Zendikar Resurgent', 'Forest*2'], hand: ['Grizzly Bears'] } }),
  ),
  preset(
    'Kinnan: lands get no extra mana',
    board({ you: { bf: ['Kinnan, Bonder Prodigy', 'Forest'] } }),
  ),
  preset(
    'Kinnan: Azorius Signet makes three mana',
    board({ you: { bf: ['Kinnan, Bonder Prodigy', 'Azorius Signet', 'Swamp'] } }),
  ),
  preset(
    'Kinnan: a Treasure makes two of one colour',
    board({ you: { bf: ['Kinnan, Bonder Prodigy', 'Treasure Token'] } }),
  ),
  preset(
    'Kinnan: Birds of Paradise makes two of one colour',
    board({ you: { bf: ['Kinnan, Bonder Prodigy', 'Birds of Paradise'] } }),
  ),
  preset(
    'Kinnan: Sol Ring makes three',
    board({ you: { bf: ['Kinnan, Bonder Prodigy', 'Sol Ring'] } }),
  ),
  preset(
    'Kinnan: the look-at-five ability',
    board({
      you: {
        bf: ['Kinnan, Bonder Prodigy', 'Forest*4', 'Island*3'],
        lib: ['Grizzly Bears', 'Forest', 'Akroan Jailer', 'Opt', 'Hill Giant'],
      },
    }),
  ),
  preset(
    'Kinnan: Llanowar Elves alone casts Grizzly Bears',
    board({ you: { bf: ['Kinnan, Bonder Prodigy', 'Llanowar Elves'], hand: ['Grizzly Bears'] } }),
  ),
  preset(
    'Deathrite Shaman: the land ability asks a colour as it resolves',
    board({ you: { bf: ['Deathrite Shaman'] }, opp: { gy: ['Forest'] } }),
  ),
  preset(
    'Deathrite Shaman: no mana if the land is already gone',
    board({ you: { bf: ['Deathrite Shaman*2'] }, opp: { gy: ['Forest'] } }),
  ),
  preset(
    'Deathrite Shaman: the auto-payer never uses it',
    board({ you: { bf: ['Deathrite Shaman', 'Forest'], hand: ['Grizzly Bears'] }, opp: { gy: ['Forest'] } }),
  ),
  preset(
    'Deathrite Shaman: the {B} ability drains',
    board({ you: { bf: ['Deathrite Shaman', 'Swamp'] }, opp: { gy: ['Lightning Bolt'] } }),
  ),
  preset(
    'Deathrite Shaman: the {G} ability gains life',
    board({ you: { bf: ['Deathrite Shaman', 'Forest'] }, opp: { gy: ['Hill Giant'] } }),
  ),
  preset(
    'Culling Ritual: what it destroys and the mana it adds',
    board({
      you: {
        bf: ['Swamp*2', 'Forest*2', 'Llanowar Elves', 'Darksteel Relic', 'Gray Merchant of Asphodel'],
        hand: ['Culling Ritual'],
      },
      opp: { bf: ['Grizzly Bears', 'Soldier Token*2', 'Gray Merchant of Asphodel', 'Plains'] },
    }),
  ),
  preset(
    "Burnt Offering: mana equal to the sacrificed creature's mana value",
    board({ you: { bf: ['Swamp', 'Gray Merchant of Asphodel'], hand: ['Burnt Offering'] } }),
  ),
  preset(
    'Burnt Offering: a token gives no mana',
    board({ you: { bf: ['Swamp', 'Soldier Token'], hand: ['Burnt Offering'] } }),
  ),
  preset(
    'Klauth: X is counted as the trigger resolves',
    board({ you: { bf: ['Klauth, Unrivaled Ancient', 'Grizzly Bears', 'Mountain'], hand: ['Lightning Bolt'] } }),
  ),
  preset(
    'Klauth: the split prompt',
    board({ you: { bf: ['Klauth, Unrivaled Ancient'] } }),
  ),
  preset(
    'Klauth: the mana lasts into the second main phase',
    board({ you: { bf: ['Klauth, Unrivaled Ancient'], hand: ['Opt'] } }),
  ),
  preset(
    "Klauth: the mana can't pay for an ability",
    board({ you: { bf: ['Klauth, Unrivaled Ancient', 'Mind Stone'] } }),
  ),
  preset(
    'Klauth: the mana is gone by the next turn',
    board({ you: { bf: ['Klauth, Unrivaled Ancient'] } }),
  ),
  preset(
    'Gwenna: two mana in any combination',
    board({ you: { bf: ['Gwenna, Eyes of Gaea'] } }),
  ),
  preset(
    "Gwenna: her mana won't cast a noncreature spell",
    board({ you: { bf: ['Gwenna, Eyes of Gaea'], hand: ['Opt'] } }),
  ),
  preset(
    "Gwenna: her mana won't pay a land's ability",
    board({ you: { bf: ['Gwenna, Eyes of Gaea', 'Nykthos, Shrine to Nyx'] } }),
  ),
  preset(
    "Gwenna: her mana pays a creature's ability",
    board({ you: { bf: ['Gwenna, Eyes of Gaea', 'Deathrite Shaman'] }, opp: { gy: ['Lightning Bolt'] } }),
  ),
  preset(
    'Gwenna: a small creature spell does nothing',
    board({ you: { bf: ['Gwenna, Eyes of Gaea', 'Swamp*3'], hand: ['Gray Merchant of Asphodel'] } }),
  ),
  preset(
    'Gwenna: a power-6 creature spell grows and untaps her',
    board({ you: { bf: ['Gwenna, Eyes of Gaea', 'Forest*4'], hand: ['Alpha Tyrranax'] } }),
  ),
  preset(
    'Reflecting Pool: a tapped Forest still counts',
    board({ you: { bf: ['Reflecting Pool', { name: 'Forest', tapped: true }, 'Reliquary Tower'] }, opp: { bf: ['Mountain'] } }),
  ),
  preset(
    'Reflecting Pool: two Pools alone make nothing',
    board({ you: { bf: ['Reflecting Pool*2'] }, opp: { bf: ['Mountain'] } }),
  ),
  preset(
    'Reflecting Pool: reads through Exotic Orchard',
    board({ you: { bf: ['Reflecting Pool', 'Exotic Orchard'] }, opp: { bf: ['Swamp'] } }),
  ),
  preset(
    'Incubation Druid: all five colours from your lands',
    board({ you: { bf: ['Incubation Druid', 'Spire of Industry', 'Vivid Grove', 'Forest', 'Island'] } }),
  ),
  preset(
    'Incubation Druid: after adapt, three of one type',
    board({ you: { bf: ['Incubation Druid', 'Spire of Industry', 'Vivid Grove', 'Forest*3', 'Island*2'] } }),
  ),
  preset(
    'Incubation Druid: adapt with counters does nothing',
    board({ you: { bf: [{ name: 'Incubation Druid', counters: { '+1/+1': 3 } }, 'Forest*3', 'Island*2'] } }),
  ),
  preset(
    'Gond Gate: no Gates, no colour',
    board({ you: { bf: ['Gond Gate', 'Forest'] } }),
  ),
  preset(
    'Gond Gate: another Gate enters untapped and adds its colours',
    board({ you: { bf: ['Gond Gate', 'Forest'], hand: ['Azorius Guildgate'] } }),
  ),
  preset(
    "Cactus Preserve: as big as your commander's mana value",
    board({ you: { cmd: ['Klauth, Unrivaled Ancient'], bf: ['Cactus Preserve', 'Forest*3'] } }),
  ),
  preset(
    'Horizon of Progress: pay 1 life per tap',
    board({ you: { bf: ['Horizon of Progress', 'Forest', 'Reliquary Tower'] } }),
  ),
  preset(
    'Reflecting Pool: tapped for no mana, Wild Growth adds nothing',
    board({ you: { bf: ['Reflecting Pool', { name: 'Wild Growth', attach: 'Reflecting Pool' }, "Mirari's Wake"] } }),
  ),
  preset(
    'The Grey Havens: tapped for no mana, Fertile Ground adds nothing',
    board({ you: { bf: ['The Grey Havens', { name: 'Fertile Ground', attach: 'The Grey Havens' }, "Mirari's Wake"] } }),
  ),
  preset(
    'The Grey Havens: tapped for {C}, Fertile Ground adds a colour',
    board({ you: { bf: ['The Grey Havens', { name: 'Fertile Ground', attach: 'The Grey Havens' }] } }),
  ),
  preset(
    'Kinnan: an empty Chrome Mox gets no extra mana',
    board({ you: { bf: ['Kinnan, Bonder Prodigy', 'Chrome Mox'] } }),
  ),
  preset(
    'Mox Amber: tapped for no mana',
    board({ you: { bf: ['Mox Amber'] } }),
  ),
  preset(
    "Mana Flare: an opponent's Flare doubles your land",
    board({ you: { bf: ['Forest'] }, opp: { bf: ['Mana Flare'] } }),
  ),
  preset(
    'Mana Flare: you pick the extra for a two-mana land',
    board({ you: { bf: ['Azorius Chancery'] }, opp: { bf: ['Mana Flare'] } }),
  ),
  preset(
    'Mana Flare: one Forest casts Grizzly Bears',
    board({ you: { bf: ['Forest'], hand: ['Grizzly Bears'] }, opp: { bf: ['Mana Flare'] } }),
  ),
  preset(
    "Mana Flare: the opponent's land doubles too",
    board({ you: { bf: ['Forest'] }, opp: { human: true, bf: ['Mana Flare', 'Mountain'] }, turn: 0 }),
  ),
  preset(
    "Mana Flare: Cavern of Souls' extra mana isn't restricted",
    board({ you: { bf: ['Grizzly Bears'], hand: ['Cavern of Souls', 'Giant Growth'] }, opp: { bf: ['Mana Flare'] } }),
  ),
  preset(
    "Heartbeat of Spring: an opponent's Heartbeat doubles your land",
    board({ you: { bf: ['Forest'] }, opp: { bf: ['Heartbeat of Spring'] } }),
  ),
  preset(
    "Mana Reflection: Wild Growth's extra isn't doubled",
    board({ you: { bf: ['Mana Reflection', 'Forest', { name: 'Wild Growth', attach: 'Forest' }] } }),
  ),
  preset(
    'Mana Reflection: Birds makes two of one colour',
    board({ you: { bf: ['Mana Reflection', 'Birds of Paradise'] } }),
  ),
  preset(
    'Mana Reflection: Gilded Lotus makes six of one colour',
    board({ you: { bf: ['Mana Reflection', 'Gilded Lotus'] } }),
  ),
  preset(
    "Mana Reflection: both of Ancient Ziggurat's mana are creature-only",
    board({ you: { bf: ['Mana Reflection', 'Ancient Ziggurat'], hand: ['Opt'] } }),
  ),
  preset(
    'Mana Reflection: what one Birds can cast',
    board({ you: { bf: ['Mana Reflection', 'Birds of Paradise'], hand: ['Plated Seastrider', 'Expressive Iteration'] } }),
  ),
  preset(
    'Nyxbloom Ancient: doublers and triplers multiply',
    board({ you: { bf: ['Mana Reflection*2', 'Nyxbloom Ancient', 'Forest'] } }),
  ),
  preset(
    "Mana Reflection: an opponent's Reflection does nothing for you",
    board({ you: { bf: ['Forest'] }, opp: { bf: ['Mana Reflection'] } }),
  ),
  preset(
    'Aragorn: scry 2 keeping both asks their order',
    board({
      you: {
        bf: ['Aragorn, the Uniter', 'Island'],
        hand: ['Opt'],
        lib: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm', 'Llanowar Elves'],
      },
    }),
  ),
  preset(
    'Preordain: sending both to the bottom asks their order',
    board({ you: { bf: ['Island'], hand: ['Preordain'], lib: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm', 'Llanowar Elves'] } }),
  ),
  preset(
    'Preordain: the draw waits for the order',
    board({ you: { bf: ['Island'], hand: ['Preordain'], lib: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm', 'Llanowar Elves'] } }),
  ),
  preset(
    'Preordain: one card each way asks no order',
    board({ you: { bf: ['Island'], hand: ['Preordain'], lib: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm', 'Llanowar Elves'] } }),
  ),
  preset(
    'Doom Whisperer: surveil keeping two asks their order',
    board({ you: { bf: ['Doom Whisperer'], lib: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm', 'Llanowar Elves'] } }),
  ),
  preset(
    'Aragorn: two copies of one card ask no order',
    board({ you: { bf: ['Aragorn, the Uniter', 'Island'], hand: ['Opt'], lib: ['Grizzly Bears*2', 'Hill Giant'] } }),
  ),
  preset(
    'Stock Up: the rest go to the bottom in your order',
    board({
      you: {
        bf: ['Island*3'],
        hand: ['Stock Up'],
        lib: ['Island', 'Grizzly Bears', 'Craw Wurm', 'Lightning Bolt', 'Opt', 'Hill Giant'],
      },
    }),
  ),
  preset(
    'March of Wretched Sorrow under Teval: delve only pays what the hand cards leave',
    board({
      you: {
        bf: ['Teval, Arbiter of Virtue', 'Swamp'],
        hand: ['March of Wretched Sorrow', 'Dark Ritual', 'Doom Blade'],
        gy: ['Forest', 'Plains', 'Island'],
      },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'March of Swirling Mist: exiled blue cards take {2} off for each',
    board({
      you: {
        bf: ['Island'],
        hand: ['March of Swirling Mist', 'Opt*2', 'Grizzly Bears'],
      },
      opp: {
        bf: ['Hill Giant', 'Savannah Lions'],
      },
    }),
  ),
  preset(
    'March of Otherworldly Light: four players, X only as far as the white cards reach',
    board({
      you: {
        bf: ['Plains'],
        hand: ['March of Otherworldly Light', 'Savannah Lions', 'Savannah Lions'],
      },
      opp: [{ bf: ['Hill Giant'] }, {}, {}],
    }),
  ),
  preset(
    'Dig Through Time: delved cards are exiled as you cast it',
    board({
      you: {
        bf: ['Island*2'],
        hand: ['Dig Through Time'],
        gy: ['Opt*3', 'Shock*3'],
        lib: ['Island', 'Grizzly Bears', 'Craw Wurm', 'Lightning Bolt', 'Opt', 'Hill Giant', 'Llanowar Elves', 'Serra Angel'],
      },
    }),
  ),
  preset(
    'Experimental Augury: proliferate comes after the order',
    board({
      you: {
        bf: ['Island*2', { name: 'Grizzly Bears', counters: { '+1/+1': 1 } }],
        hand: ['Experimental Augury'],
        lib: ['Island', 'Craw Wurm', 'Lightning Bolt', 'Hill Giant'],
      },
    }),
  ),
  preset(
    'Growing Rites: only creature cards can be taken',
    board({ you: { bf: ['Forest*3'], hand: ['Growing Rites of Itlimoc'], lib: ['Island', 'Grizzly Bears', 'Lightning Bolt', 'Craw Wurm'] } }),
  ),
  preset(
    'Growing Rites: taking nothing',
    board({ you: { bf: ['Forest*3'], hand: ['Growing Rites of Itlimoc'], lib: ['Island', 'Grizzly Bears', 'Lightning Bolt', 'Craw Wurm'] } }),
  ),
  preset(
    'Growing Rites: leftovers that are all one card ask no order',
    board({ you: { bf: ['Forest*3'], hand: ['Growing Rites of Itlimoc'], lib: ['Grizzly Bears', 'Opt*3'] } }),
  ),
  preset(
    'Growing Rites: transforms with four creatures',
    board({ you: { bf: ['Growing Rites of Itlimoc', 'Grizzly Bears', 'Llanowar Elves', 'Hill Giant', 'Craw Wurm'] } }),
  ),
  preset(
    'Growing Rites: no trigger with three creatures',
    board({ you: { bf: ['Growing Rites of Itlimoc', 'Grizzly Bears', 'Llanowar Elves', 'Hill Giant'] } }),
  ),
  preset(
    'Growing Rites: losing a creature before it resolves',
    board({
      you: { bf: ['Growing Rites of Itlimoc', 'Grizzly Bears', 'Llanowar Elves', 'Hill Giant', 'Craw Wurm', 'Mountain'], hand: ['Shock'] },
    }),
  ),
  preset(
    'Itlimoc: {G} for each creature you control',
    board({ you: { bf: ['Growing Rites of Itlimoc', 'Grizzly Bears', 'Llanowar Elves', 'Hill Giant', 'Craw Wurm'] } }),
  ),
  preset(
    'Halimar Depths: put the top three back in your order',
    board({ you: { hand: ['Halimar Depths'], lib: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm'] } }),
  ),
  preset(
    "Sensei's Divining Top: {1} orders the top three",
    board({ you: { bf: ["Sensei's Divining Top", 'Island'], lib: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm'] } }),
  ),
  preset(
    "Sensei's Divining Top: {T} draws, then Top goes on top",
    board({ you: { bf: ["Sensei's Divining Top"], lib: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm'] } }),
  ),
  preset(
    'Valakut Awakening: two cards to the bottom, draw three',
    board({ you: { bf: ['Mountain*3'], hand: ['Valakut Awakening', 'Grizzly Bears', 'Hill Giant', 'Craw Wurm'] } }),
  ),
  preset(
    'Valakut Awakening: none to the bottom, draw one',
    board({ you: { bf: ['Mountain*3'], hand: ['Valakut Awakening', 'Grizzly Bears', 'Hill Giant', 'Craw Wurm'] } }),
  ),
  preset(
    'Valakut Stoneforge: the land face',
    board({ you: { hand: ['Valakut Awakening'] } }),
  ),
  preset(
    "Teferi's Puzzle Box: the hand goes to the bottom, then redraw",
    board({ you: { bf: ["Teferi's Puzzle Box"], hand: ['Grizzly Bears', 'Lightning Bolt'] }, turn: 0, step: 'end' }),
  ),
  preset(
    "Teferi's Puzzle Box: an opponent's hand stays hidden",
    board({ you: { bf: ["Teferi's Puzzle Box"] }, opp: { hand: ['Grizzly Bears', 'Lightning Bolt'] }, step: 'end' }),
  ),
  preset(
    "Teferi's Puzzle Box: two Boxes trigger separately",
    board({ you: { bf: ["Teferi's Puzzle Box*2"], hand: ['Grizzly Bears', 'Lightning Bolt'] }, turn: 0, step: 'end' }),
  ),
  preset(
    'Valakut Awakening: your commander can go to the command zone',
    board({ you: { bf: ['Mountain*3'], hand: [{ name: 'Krenko, Mob Boss', commander: true }, 'Hill Giant', 'Valakut Awakening'] } }),
  ),
  preset(
    'Valakut Awakening: your commander can go into the library',
    board({ you: { bf: ['Mountain*3'], hand: [{ name: 'Krenko, Mob Boss', commander: true }, 'Hill Giant', 'Valakut Awakening'] } }),
  ),
  preset(
    'Brainstorm: your commander put back on top',
    board({ you: { bf: ['Island'], hand: [{ name: 'Krenko, Mob Boss', commander: true }, 'Hill Giant', 'Brainstorm'] } }),
  ),
  preset(
    'Brainstorm: your commander to the command zone instead',
    board({ you: { bf: ['Island'], hand: [{ name: 'Krenko, Mob Boss', commander: true }, 'Hill Giant', 'Brainstorm'] } }),
  ),
  preset(
    "Teferi's Puzzle Box: an opponent's commander",
    board({
      you: { bf: ["Teferi's Puzzle Box"] },
      opp: { human: true, hand: [{ name: 'Teysa Karlov', commander: true }, 'Hill Giant'] },
      step: 'end',
    }),
  ),
  preset(
    'Moorland Haunt: exiling a creature card as a cost',
    board({ you: { bf: ['Moorland Haunt', 'Plains', 'Island'], gy: ['Wastes', 'Grizzly Bears', 'Hill Giant', 'Opt'] } }),
  ),
  preset(
    'Moorland Haunt: one creature card is exiled without asking',
    board({ you: { bf: ['Moorland Haunt', 'Plains', 'Island'], gy: ['Wastes', 'Grizzly Bears', 'Opt'] } }),
  ),
  preset(
    'Moorland Haunt: no creature card, no ability',
    board({ you: { bf: ['Moorland Haunt', 'Plains', 'Island'], gy: ['Wastes', 'Opt'] } }),
  ),
  preset(
    'Mines of Moria: three cards for two Treasures',
    board({ you: { bf: ['Mines of Moria', 'Mountain*4'], gy: ['Grizzly Bears', 'Hill Giant', 'Opt', 'Shock'] } }),
  ),
  preset(
    'Varina: two cards for a Zombie',
    board({ you: { bf: ['Varina, Lich Queen', 'Forest*2'], gy: ['Opt', 'Shock', 'Wastes'] } }),
  ),
  preset(
    'Psychic Frog: three cards for flying',
    board({ you: { bf: ['Psychic Frog'], gy: ['Opt', 'Shock', 'Wastes', 'Grizzly Bears'] } }),
  ),
  preset(
    'Drivnod: three creature cards for an indestructible counter',
    board({
      you: {
        bf: ['Drivnod, Carnage Dominus', 'Swamp*2'],
        gy: ['Wastes', 'Grizzly Bears', 'Hill Giant', 'Craw Wurm', 'Llanowar Elves', 'Opt'],
      },
    }),
  ),
  preset(
    'Mines of Moria: enters tapped without a legendary creature',
    board({ you: { bf: ['Grizzly Bears'], hand: ['Mines of Moria'] } }),
  ),
  preset(
    'Mines of Moria: enters untapped with a legendary creature',
    board({ you: { bf: ['Varina, Lich Queen'], hand: ['Mines of Moria'] } }),
  ),
  preset(
    'Mines of Moria: a second copy and the legend rule',
    board({ you: { bf: ['Mines of Moria', 'Varina, Lich Queen'], hand: ['Mines of Moria'] } }),
  ),
  preset(
    'Key to the City: up to one target',
    board({ you: { bf: ['Key to the City', 'Grizzly Bears'], hand: ['Opt'] }, opp: { bf: ['Grizzly Bears'] } }),
  ),
  preset(
    'Key to the City and Pilferer: untap triggers wait for the upkeep',
    board({
      you: { bf: [{ name: 'Key to the City', tapped: true }, { name: 'Ghostly Pilferer', tapped: true }, 'Island*4'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Key to the City: no Yes without {2}',
    board({ you: { bf: [{ name: 'Key to the City', tapped: true }] }, turn: 0, step: 'end' }),
  ),
  preset(
    'Key to the City: untapped by an effect',
    board({ you: { bf: ['Key to the City', 'Voltaic Key', 'Island*3'], hand: ['Opt'] } }),
  ),
  preset(
    'Ghostly Pilferer: discard to be unblockable',
    board({ you: { bf: ['Ghostly Pilferer'], hand: ['Opt'] }, opp: { bf: ['Grizzly Bears'] } }),
  ),
  preset(
    "Sensei's Divining Top: {T} in response to {1}",
    board({ you: { bf: ["Sensei's Divining Top", 'Island'], lib: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm'] } }),
  ),
  preset(
    "Sensei's Divining Top: bounced in response, stays in hand",
    board({ you: { bf: ["Sensei's Divining Top", 'Island'], hand: ['Unsummon'], lib: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm'] } }),
  ),
  preset(
    'Psychic Frog: you keep priority after the discard',
    board({ you: { bf: ['Psychic Frog'], hand: ['Opt', 'Shock', 'Forest'] }, turn: 0, step: 'upkeep' }),
  ),
  preset(
    'Moorland Haunt: you keep priority after choosing the card',
    board({ you: { bf: ['Moorland Haunt', 'Plains', 'Island'], gy: ['Grizzly Bears', 'Hill Giant'] }, turn: 0, step: 'upkeep' }),
  ),
  preset(
    'Thrill of Possibility: you keep priority after the discard',
    board({ you: { bf: ['Mountain*2'], hand: ['Thrill of Possibility', 'Opt', 'Shock'] }, turn: 0, step: 'upkeep' }),
  ),
  preset(
    'Mesmeric Orb: the opponent mills in the upkeep, one per token',
    board({
      you: { bf: ['Mesmeric Orb'] },
      opp: { bf: [{ name: 'Forest', n: 3, tapped: true }, { name: 'Soldier Token', n: 5, tapped: true }] },
      step: 'end',
    }),
  ),
  preset(
    'Mesmeric Orb: a land entering untapped mills nothing',
    board({ you: { bf: ['Mesmeric Orb'], hand: ['Steam Vents'] } }),
  ),
  preset(
    'Mesmeric Orb: one token untapped mills one',
    board({ you: { bf: ['Mesmeric Orb', 'Island', { name: 'Soldier Token', n: 5, tapped: true }], hand: ['Twiddle'] } }),
  ),
  preset(
    'Mesmeric Orb: the controller mills, not the owner',
    board({
      you: { bf: ['Mesmeric Orb', 'Mountain*3', 'Island'], hand: ['Act of Treason', 'Unsummon'] },
      opp: { bf: [{ name: 'Grizzly Bears', tapped: true }] },
    }),
  ),
  preset(
    'Aragorn: a red spell deals 3 to the opponent you choose',
    board({ you: { bf: ['Aragorn, the Uniter', 'Mountain'], hand: ['Lightning Bolt'] }, opp: [{}, {}] }),
  ),
  preset(
    "Aragorn: a green spell's +4/+4",
    board({ you: { bf: ['Aragorn, the Uniter', 'Grizzly Bears', 'Forest'], hand: ['Giant Growth'] } }),
  ),
  preset(
    'Aragorn: a red and white spell triggers twice',
    board({ you: { bf: ['Aragorn, the Uniter', 'Mountain', 'Plains'], hand: ['Boros Charm'] } }),
  ),
  preset(
    'Varina: one trigger for all attacking Zombies',
    board({ you: { bf: ['Varina, Lich Queen', 'Cemetery Reaper', 'Grizzly Bears'], hand: ['Forest'] } }),
  ),
  preset(
    'Varina: a Zombie that leaves still counts',
    board({ you: { bf: ['Varina, Lich Queen', 'Cemetery Reaper', 'Mountain'], hand: ['Shock'] } }),
  ),
  preset(
    'Drivnod: death triggers happen twice',
    board({ you: { bf: ['Drivnod, Carnage Dominus', 'Zulaport Cutthroat', 'Blood Artist', 'Viscera Seer', 'Grizzly Bears'] } }),
  ),
  preset(
    'Drivnod: sacrifice triggers happen once',
    board({ you: { bf: ['Drivnod, Carnage Dominus', 'Lightless Evangel', 'Viscera Seer', 'Grizzly Bears'] } }),
  ),
  preset(
    'Nezahal and Pilferer: a spell cast from hand',
    board({
      you: { bf: ['Nezahal, Primal Tide', 'Ghostly Pilferer'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] },
      turn: 0,
    }),
  ),
  preset(
    'Nezahal and Pilferer: a spell cast by flashback',
    board({
      you: { bf: ['Nezahal, Primal Tide', 'Ghostly Pilferer'] },
      opp: { human: true, bf: ['Mountain*3'], gy: ['Faithless Looting'] },
      turn: 0,
    }),
  ),
  preset(
    'Nezahal and Pilferer: a commander cast from the command zone',
    board({
      you: { bf: ['Nezahal, Primal Tide', 'Ghostly Pilferer'] },
      opp: { human: true, cmd: ['Teysa Karlov'], bf: ['Plains*2', 'Swamp*2'] },
      turn: 0,
    }),
  ),
  preset(
    'Nezahal: the blink returns tapped, without counters',
    board({ you: { bf: [{ name: 'Nezahal, Primal Tide', counters: { '+1/+1': 1 } }], hand: ['Opt', 'Shock', 'Forest', 'Island'] } }),
  ),
  preset(
    'Nezahal: activated in an end step, back next end step',
    board({ you: { bf: ['Nezahal, Primal Tide'], hand: ['Opt', 'Shock', 'Forest'] }, step: 'end' }),
  ),
  // --- Infect, wither, spree and gift (2026-10-03, third round) --------
  preset(
    'Three Steps Ahead: the counter mode is greyed out with no spell',
    board({
      you: {
        bf: ['Island*3', 'Swamp*3', { name: 'Grizzly Bears', tapped: true, counters: { '+1/+1': 1 } }],
        hand: ['Three Steps Ahead', 'Opt'],
      },
    }),
  ),
  preset(
    'Three Steps Ahead: two modes picked grey out the third',
    board({
      you: { bf: ['Island*3', 'Swamp*3', 'Mountain'], hand: ['Three Steps Ahead', 'Shock', 'Opt'] },
    }),
  ),
  preset(
    'Three Steps Ahead: counter and draw resolve in printed order',
    board({
      you: { bf: ['Island*3', 'Swamp*3', 'Mountain'], hand: ['Three Steps Ahead', 'Shock', 'Opt'] },
    }),
  ),
  preset(
    'Three Steps Ahead: the copy is untapped with no counter',
    board({
      you: {
        bf: ['Island*2', 'Swamp*2', { name: 'Grizzly Bears', tapped: true, counters: { '+1/+1': 1 } }],
        hand: ['Three Steps Ahead'],
      },
    }),
  ),
  preset(
    "Three Steps Ahead: one Island can't pay the counter mode",
    board({
      you: { bf: ['Island', 'Swamp*5', 'Mountain'], hand: ['Three Steps Ahead', 'Shock'] },
    }),
  ),
  preset(
    'Insatiable Avarice: the search must find a card',
    board({
      you: {
        bf: ['Swamp*3'],
        hand: ['Insatiable Avarice'],
        lib: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm', 'Serra Angel', 'Shivan Dragon', 'Lightning Bolt', 'Opt', 'Divination', 'Sol Ring', 'Llanowar Elves'],
      },
    }),
  ),
  preset(
    'Insatiable Avarice: the found card is among the three drawn',
    board({
      you: {
        life: 20,
        bf: ['Swamp*5'],
        hand: ['Insatiable Avarice'],
        lib: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm', 'Serra Angel', 'Shivan Dragon', 'Lightning Bolt', 'Opt', 'Divination', 'Sol Ring', 'Llanowar Elves'],
      },
    }),
  ),
  preset(
    "Insatiable Avarice: the opponent doesn't see the found card",
    board({
      you: {
        bf: ['Swamp*3'],
        hand: ['Insatiable Avarice'],
        lib: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm', 'Serra Angel', 'Shivan Dragon', 'Lightning Bolt', 'Opt', 'Divination', 'Sol Ring', 'Llanowar Elves'],
      },
      opp: { human: true },
    }),
  ),
  preset(
    'Insatiable Avarice: the draw mode on the opponent',
    board({
      you: { bf: ['Swamp*3'], hand: ['Insatiable Avarice'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    "Smuggler's Surprise: the mill pick offers only creatures and lands",
    board({
      you: {
        bf: ['Forest*3'],
        hand: ["Smuggler's Surprise"],
        gy: ['Hill Giant'],
        lib: ['Craw Wurm', 'Forest', 'Sol Ring', 'Grizzly Bears'],
      },
    }),
  ),
  preset(
    "Smuggler's Surprise: a milled creature can go onto the battlefield",
    board({
      you: {
        bf: ['Forest*5', 'Island*3'],
        hand: ["Smuggler's Surprise", 'Serra Angel'],
        lib: ['Craw Wurm', 'Forest', 'Sol Ring', 'Grizzly Bears'],
      },
    }),
  ),
  preset(
    "Smuggler's Surprise: only the big creatures get protection",
    board({
      you: {
        bf: ['Forest*5', 'Island*4', 'Grizzly Bears'],
        hand: ["Smuggler's Surprise", 'Serra Angel'],
        lib: ['Craw Wurm', 'Forest', 'Sol Ring', 'Grizzly Bears'],
      },
    }),
  ),
  preset(
    'Requisition Raid: all three modes, targeting yourself',
    board({
      you: { bf: ['Plains*4', 'Grizzly Bears', 'Hill Giant'], hand: ['Requisition Raid'] },
      opp: [{ bf: ['Sol Ring', 'Craw Wurm'] }, { bf: [{ name: 'Pacifism', attach: 'Hill Giant' }, 'Llanowar Elves', 'Serra Angel'] }],
    }),
  ),
  preset(
    "Requisition Raid: counters go on the targeted player's creatures",
    board({
      you: { bf: ['Plains*2', 'Grizzly Bears'], hand: ['Requisition Raid'] },
      opp: [{ bf: ['Craw Wurm'] }, { bf: ['Llanowar Elves', 'Serra Angel'] }],
    }),
  ),
  preset(
    "Dawn's Truce: two cast buttons, the gift costs nothing",
    board({
      you: { bf: ['Plains*2', 'Grizzly Bears', 'Sol Ring'], hand: ["Dawn's Truce"] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    "Dawn's Truce: the gift question",
    board({
      you: { bf: ['Plains*2', 'Grizzly Bears', 'Sol Ring'], hand: ["Dawn's Truce"] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    "Dawn's Truce: promised, the gift comes first, then indestructible",
    board({
      you: { bf: ['Plains*2', 'Grizzly Bears', 'Sol Ring'], hand: ["Dawn's Truce"] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    "Dawn's Truce: promising the gift by clicking a player panel",
    board({
      you: { bf: ['Plains*2', 'Grizzly Bears', 'Sol Ring'], hand: ["Dawn's Truce"] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    "Dawn's Truce: a countered spell gives no gift",
    board({
      you: { bf: ['Plains*2', 'Island*2', 'Grizzly Bears', 'Sol Ring'], hand: ["Dawn's Truce", 'Counterspell'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    "Dawn's Truce: unpromised, hexproof only",
    board({
      you: { bf: ['Plains*2', 'Grizzly Bears', 'Sol Ring'], hand: ["Dawn's Truce"] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    "Dawn's Truce: no gift question in a 2-player game",
    board({ you: { bf: ['Plains*2', 'Grizzly Bears', 'Sol Ring'], hand: ["Dawn's Truce"] } }),
  ),
  preset(
    "Dawn's Truce: a player who has lost isn't offered",
    board({
      you: { bf: ['Plains*2', 'Mountain', 'Grizzly Bears', 'Sol Ring'], hand: ["Dawn's Truce", 'Lightning Bolt'] },
      opp: [{}, { life: 3 }, {}],
    }),
  ),
  preset(
    "Dawn's Truce: a promised player who leaves gets nothing",
    board({
      you: { bf: ['Plains*2', 'Mountain', 'Grizzly Bears', 'Sol Ring'], hand: ["Dawn's Truce", 'Lightning Bolt'] },
      opp: [{}, { life: 3 }, {}],
    }),
  ),
  preset(
    'Into the Flood Maw: only the gift cast with no opposing creature',
    board({
      you: { bf: ['Island'], hand: ['Into the Flood Maw'] },
      opp: { bf: ['Sol Ring', 'Rhystic Study', 'Island'] },
    }),
  ),
  preset(
    'Into the Flood Maw: promised, it bounces a nonland permanent',
    board({
      you: { bf: ['Island'], hand: ['Into the Flood Maw'] },
      opp: { bf: ['Sol Ring', 'Rhystic Study', 'Island'] },
    }),
  ),
  preset(
    "Long River's Pull: only the gift cast counters a noncreature spell",
    board({
      you: { bf: ['Island*3'], hand: ["Long River's Pull", 'Opt'] },
    }),
  ),
  preset(
    'Wear Down: no gift cast with only one target',
    board({
      you: { bf: ['Forest*2'], hand: ['Wear Down'] },
      opp: { bf: ['Sol Ring'] },
    }),
  ),
  preset(
    'Wear Down: promised, it destroys two at once',
    board({
      you: { bf: ['Forest*2'], hand: ['Wear Down'] },
      opp: { bf: ['Sol Ring', 'Rhystic Study'] },
    }),
  ),
  preset(
    'Peerless Recycling: only permanent cards are targets',
    board({
      you: { bf: ['Forest*2'], hand: ['Peerless Recycling'], gy: ['Grizzly Bears', 'Sol Ring', 'Lightning Bolt'] },
    }),
  ),
  preset(
    "Sazacap's Brew: unpromised, it targets only a player",
    board({
      you: { bf: ['Mountain*2'], hand: ["Sazacap's Brew", 'Opt'] },
    }),
  ),
  preset(
    "Sazacap's Brew: promised, it also pumps your creature",
    board({
      you: { bf: ['Mountain*2', 'Grizzly Bears'], hand: ["Sazacap's Brew", 'Opt'] },
    }),
  ),
  preset(
    "Sazacap's Brew: not castable as your only card",
    board({
      you: { bf: ['Mountain*2'], hand: ["Sazacap's Brew"] },
    }),
  ),
  preset(
    'Octomancer: the gift Octopus is copied at your end step',
    board({
      you: { bf: ['Forest*3', 'Island*2'], hand: ['Octomancer'] },
    }),
  ),
  preset(
    "Octomancer: it triggers at the opponent's end step too",
    board({
      you: { bf: ['Octomancer'] },
      opp: { human: true, bf: ['Plains*2'], hand: ['Raise the Alarm'] },
      turn: 0,
    }),
  ),
  preset(
    'Octomancer: no new token, no copy',
    board({
      you: { bf: ['Octomancer'] },
    }),
  ),
  preset(
    'Final Showdown: indestructible outlasts losing all abilities',
    board({
      you: { bf: ['Plains*8', 'Grizzly Bears', 'Doomed Traveler'], hand: ['Final Showdown'] },
      opp: { bf: ['Darksteel Myr', 'Doomed Traveler'] },
    }),
  ),
  preset(
    'Final Showdown: abilities come back next turn',
    board({
      you: { bf: ['Plains*2'], hand: ['Final Showdown'] },
      opp: { bf: ['Darksteel Myr'] },
    }),
  ),
  preset(
    'Parting Gust: unpromised, the creature returns at the end step',
    board({
      you: { bf: ['Plains*2', { name: 'Pacifism', attach: 'Serra Angel' }], hand: ['Parting Gust'] },
      opp: { bf: ['Serra Angel', 'Hill Giant', 'Soldier Token'] },
    }),
  ),
  preset(
    'Parting Gust: your own creature returns and triggers again',
    board({
      you: { bf: ['Plains*2', 'Wall of Omens'], hand: ['Parting Gust'] },
    }),
  ),
  preset(
    'Parting Gust: promised, the exile is for good',
    board({
      you: { bf: ['Plains*2'], hand: ['Parting Gust'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Starfall Invocation: only a creature it killed comes back',
    board({
      you: {
        bf: ['Plains*5', 'Hill Giant', 'Wall of Omens', 'Soldier Token'],
        hand: ['Starfall Invocation'],
        gy: ['Serra Angel'],
      },
      opp: { bf: ['Grizzly Bears', 'Doomed Traveler'] },
    }),
  ),
  preset(
    'Coiling Rebirth: promised, the creature returns with a 1/1 copy',
    board({
      you: { bf: ['Swamp*5'], hand: ['Coiling Rebirth'], gy: ['Wall of Omens'] },
    }),
  ),
  preset(
    'Coiling Rebirth: a legendary creature gets no token',
    board({
      you: { bf: ['Swamp*5'], hand: ['Coiling Rebirth'], gy: ['Skithiryx, the Blight Dragon'] },
    }),
  ),
  preset(
    'Coiling Rebirth: unpromised, it only returns the creature',
    board({
      you: { bf: ['Swamp*5'], hand: ['Coiling Rebirth'], gy: ['Hill Giant'] },
    }),
  ),
  preset(
    'Scrapshooter: promised, two enters triggers you order',
    board({
      you: { bf: ['Forest*3'], hand: ['Scrapshooter'] },
      opp: { bf: ['Sol Ring', 'Rhystic Study', 'Plains'] },
    }),
  ),
  preset(
    "Scrapshooter: the gift is given even if it's exiled",
    board({
      you: { bf: ['Forest*3', 'Plains'], hand: ['Scrapshooter', 'Swords to Plowshares'] },
      opp: { bf: ['Sol Ring', 'Rhystic Study'] },
    }),
  ),
  preset(
    'Scrapshooter: promised with nothing to destroy',
    board({
      you: { bf: ['Forest*3'], hand: ['Scrapshooter'] },
      opp: { bf: ['Plains'] },
    }),
  ),
  preset(
    'Scrapshooter: unpromised, no triggers',
    board({
      you: { bf: ['Forest*3'], hand: ['Scrapshooter'] },
      opp: { bf: ['Sol Ring', 'Rhystic Study'] },
    }),
  ),
  preset(
    'Inkmoth Nexus: animated, a 1/1 flying infect creature land',
    board({
      you: { bf: ['Inkmoth Nexus', 'Island'] },
    }),
  ),
  preset(
    "Inkmoth Nexus: played this turn, it can't attack or tap",
    board({
      you: { bf: ['Island'], hand: ['Inkmoth Nexus'] },
    }),
  ),
  preset(
    'Blighted Agent: combat damage to a player is poison',
    board({
      you: { bf: ['Blighted Agent'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Plague Myr: infect damage to a planeswalker removes loyalty',
    board({
      you: { bf: ['Plague Myr'] },
      opp: { bf: [{ name: 'Ajani, Caller of the Pride', counters: { loyalty: 4 } }] },
    }),
  ),
  preset(
    'Ichorclaw Myr: two blockers, one trigger, -1/-1 counters',
    board({
      you: { bf: ['Ichorclaw Myr'] },
      opp: { human: true, life: 20, bf: ['Wall of Wood', { name: 'Hill Giant', counters: { '+1/+1': 1 } }] },
    }),
  ),
  preset(
    'Phyresis: an infect ping kills through deathtouch',
    board({
      you: {
        bf: [
          'Prodigal Pyromancer',
          { name: 'Phyresis', attach: 'Prodigal Pyromancer' },
          { name: 'Basilisk Collar', attach: 'Prodigal Pyromancer' },
        ],
      },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Phyresis: an infect ping on a player is poison, with lifelink',
    board({
      you: {
        life: 20,
        bf: [
          'Prodigal Pyromancer',
          { name: 'Phyresis', attach: 'Prodigal Pyromancer' },
          { name: 'Basilisk Collar', attach: 'Prodigal Pyromancer' },
        ],
      },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Fling: an infect creature flung deals ordinary damage',
    board({
      you: { bf: ['Grizzly Bears', { name: 'Phyresis', attach: 'Grizzly Bears' }, 'Mountain*2'], hand: ['Fling'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Tainted Strike: the Bears deal poison in combat',
    board({
      you: { bf: ['Grizzly Bears', 'Swamp'], hand: ['Tainted Strike'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Triumph of the Hordes: only your creatures get infect',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*4'], hand: ['Triumph of the Hordes'] },
      opp: { bf: ['Llanowar Elves'] },
    }),
  ),
  preset(
    'Triumph of the Hordes: ten poison loses the game',
    board({
      you: { bf: ['Grizzly Bears*2', 'Forest*4'], hand: ['Triumph of the Hordes'] },
      opp: { poison: 6 },
    }),
  ),
  preset(
    'Skithiryx: infect damage still counts as commander damage',
    board({
      you: { cmd: ['Skithiryx, the Blight Dragon'], bf: ['Swamp*6'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Skithiryx: an infect blocker dies and it regenerates',
    board({
      you: { bf: ['Skithiryx, the Blight Dragon', 'Swamp*2'] },
      opp: { human: true, bf: ['Craw Wurm'] },
    }),
  ),
  preset(
    'Massacre Girl: a pinged Elves draws, makes a Snake, returns',
    board({
      you: { bf: ['Massacre Girl, Known Killer', 'Necroskitter', 'Hapatra, Vizier of Poisons', 'Prodigal Pyromancer'] },
      opp: { bf: ['Llanowar Elves'] },
    }),
  ),
  preset(
    "Massacre Girl: wither doesn't touch players",
    board({
      you: { bf: ['Massacre Girl, Known Killer', 'Prodigal Pyromancer'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Massacre Girl: wither in combat',
    board({
      you: { bf: ['Massacre Girl, Known Killer', 'Grizzly Bears'] },
      opp: { human: true, bf: ['Hill Giant'] },
    }),
  ),
  preset(
    "Necroskitter: a dead token doesn't come back",
    board({
      you: { bf: ['Massacre Girl, Known Killer', 'Necroskitter', 'Prodigal Pyromancer'] },
      opp: { bf: ['Soldier Token'] },
    }),
  ),
  preset(
    'Massacre Girl: a creature with no counters gives nothing',
    board({
      you: { bf: ['Massacre Girl, Known Killer', 'Necroskitter', 'Swamp*2'], hand: ['Doom Blade'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Midnight Banshee: upkeep counters skip black creatures',
    board({
      you: { bf: ['Midnight Banshee', 'Massacre Girl, Known Killer', 'Necroskitter', 'Grizzly Bears'] },
      opp: { bf: ['Hill Giant'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Phyrexian Swarmlord: an Insect per opponent poison counter',
    board({
      you: { poison: 2, bf: ['Phyrexian Swarmlord'] },
      opp: [{ poison: 3 }, { poison: 2 }, {}],
      turn: 2,
      step: 'end',
    }),
  ),
  preset(
    'Phyrexian Swarmlord: each Insect attacks on its own',
    board({
      you: { poison: 2, bf: ['Phyrexian Swarmlord'] },
      opp: [{ poison: 3 }, { poison: 2 }, {}],
      turn: 2,
      step: 'end',
    }),
  ),
  preset(
    'Ichor Rats: both players at ten poison is a draw',
    board({ you: { poison: 9, bf: ['Swamp*3'], hand: ['Ichor Rats'] }, opp: { poison: 9 } }),
  ),
  preset(
    "Strionic Resonator: an activated ability can't be copied",
    board({
      you: { bf: ['Strionic Resonator', 'Prodigal Sorcerer', 'Island*2'] },
    }),
  ),
  preset(
    'Strionic Resonator: copying a trigger with no targets',
    board({
      you: { bf: ['Strionic Resonator', 'Forest*2', 'Island*2'], hand: ['Elvish Visionary'] },
    }),
  ),
  preset(
    'Strionic Resonator: a copied Banishing Light trigger stays linked',
    board({
      you: { bf: ['Strionic Resonator', 'Plains*3', 'Forest*4'], hand: ['Banishing Light', 'Naturalize'] },
      opp: { bf: ['Grizzly Bears', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Strionic Resonator: a Saga chapter can be copied',
    board({
      you: { bf: ['Strionic Resonator', 'Plains*5'], hand: ['History of Benalia'] },
    }),
  ),
  preset(
    "Strionic Resonator: an opponent's trigger isn't offered",
    board({
      you: { bf: ['Strionic Resonator', 'Plains*2'] },
      opp: { human: true, bf: ['Forest*2'], hand: ['Elvish Visionary'] },
      turn: 0,
    }),
  ),
  preset(
    "Strionic Resonator: the copy asks Flameshadow's payment again",
    board({
      you: { bf: ['Strionic Resonator', 'Flameshadow Conjuring', 'Forest*2', 'Plains*2', 'Mountain*2'], hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    "Peter Parker's Camera: enters with three film counters",
    board({
      you: { bf: ['Island'], hand: ["Peter Parker's Camera"] },
    }),
  ),
  preset(
    "Peter Parker's Camera: copying a ping the turn it arrives",
    board({
      you: { bf: ['Prodigal Sorcerer', 'Island*3'], hand: ["Peter Parker's Camera"] },
      opp: { bf: ['Llanowar Elves'] },
    }),
  ),
  preset(
    "Peter Parker's Camera: a copy is never offered itself",
    board({
      you: {
        bf: [{ name: "Peter Parker's Camera", counters: { film: 2 } }, 'Lithoform Engine', 'Island*3', 'Forest*3'],
        hand: ['Elvish Visionary'],
      },
    }),
  ),
  preset(
    "Peter Parker's Camera: no film counters, no activation",
    board({
      you: { bf: [{ name: "Peter Parker's Camera", counters: { film: 0 } }, 'Prodigal Sorcerer', 'Island*2'] },
    }),
  ),
  preset(
    "Battlemage's Bracers: haste lets a new Sorcerer tap",
    board({
      you: { bf: ["Battlemage's Bracers", 'Island*3', 'Mountain*2'], hand: ['Prodigal Sorcerer'] },
    }),
  ),
  preset(
    "Battlemage's Bracers: pay {1} to copy the ability",
    board({
      you: { bf: ['Prodigal Sorcerer', { name: "Battlemage's Bracers", attach: 'Prodigal Sorcerer' }, 'Mountain*2'] },
      opp: { bf: ['Llanowar Elves'] },
    }),
  ),
  preset(
    "Battlemage's Bracers: declining copies nothing",
    board({
      you: { bf: ['Prodigal Sorcerer', { name: "Battlemage's Bracers", attach: 'Prodigal Sorcerer' }, 'Mountain*2'] },
      opp: { bf: ['Llanowar Elves'] },
    }),
  ),
  preset(
    "Battlemage's Bracers: no copy offer without mana",
    board({
      you: { bf: ['Prodigal Sorcerer', { name: "Battlemage's Bracers", attach: 'Prodigal Sorcerer' }] },
      opp: { bf: ['Llanowar Elves'] },
    }),
  ),
  preset(
    "Battlemage's Bracers: equip and mana abilities don't trigger it",
    board({
      you: { bf: ["Battlemage's Bracers", 'Llanowar Elves', 'Mountain*2'] },
    }),
  ),
  preset(
    'Increasing Vengeance: one copy from your hand',
    board({
      you: { bf: ['Mountain*3'], hand: ['Lightning Bolt', 'Increasing Vengeance'] },
      opp: { bf: ['Llanowar Elves'] },
    }),
  ),
  preset(
    'Increasing Vengeance: two copies when flashed back',
    board({
      you: { bf: ['Mountain*6'], hand: ['Lightning Bolt'], gy: ['Increasing Vengeance'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    "Frolicking Familiar: Essence Scatter can't counter the Adventure",
    board({
      you: { bf: ['Mountain', 'Island*2'], hand: ['Frolicking Familiar', 'Essence Scatter'] },
    }),
  ),
  preset(
    'Frolicking Familiar: copying Blow Off Steam',
    board({
      you: { bf: ['Mountain*3'], hand: ['Frolicking Familiar', 'Reverberate'] },
    }),
  ),
  preset(
    "Increasing Vengeance: a creature spell isn't a target",
    board({
      you: { bf: ['Forest*2', 'Mountain*2'], hand: ['Grizzly Bears', 'Increasing Vengeance'] },
    }),
  ),
  preset(
    "Increasing Vengeance: an opponent's spell isn't a target",
    board({
      you: { bf: ['Mountain*2'], hand: ['Increasing Vengeance'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] },
      turn: 0,
    }),
  ),
  preset(
    'Reverberate: copying a flashed-back Vengeance makes one copy',
    board({
      you: { bf: ['Mountain*8'], hand: ['Lightning Bolt', 'Reverberate'], gy: ['Increasing Vengeance'] },
    }),
  ),
  preset(
    "Fling: a copy uses the sacrificed creature's power",
    board({
      you: { bf: ['Mountain*4', 'Grizzly Bears'], hand: ['Fling', 'Reverberate'] },
    }),
  ),
  preset(
    'Ixhel: only an opponent with three poison exiles a card',
    board({
      you: { poison: 5, bf: ['Ixhel, Scion of Atraxa'] },
      opp: [
        { poison: 3, lib: ['Lightning Bolt'] },
        { poison: 2, lib: ['Grizzly Bears'] },
      ],
    }),
  ),
  preset(
    'Ixhel: the exiled card is face down to its owner',
    board({
      you: { bf: ['Ixhel, Scion of Atraxa'] },
      opp: { human: true, poison: 3, lib: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Ixhel: cast the exiled card with any colour of mana',
    board({
      you: { bf: ['Ixhel, Scion of Atraxa', 'Plains'] },
      opp: { poison: 3, lib: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Ixhel: toxic in combat, then both opponents exile',
    board({
      you: { bf: ['Ixhel, Scion of Atraxa'] },
      opp: [
        { poison: 3, lib: ['Mountain'] },
        { poison: 2, lib: ['Grizzly Bears'] },
      ],
    }),
  ),
  preset(
    'Ixhel: the cards stay playable after Ixhel leaves',
    board({
      you: { bf: ['Ixhel, Scion of Atraxa', 'Plains*3'], hand: ['Swords to Plowshares'] },
      opp: [
        { poison: 3, lib: ['Mountain'] },
        { poison: 3, lib: ['Grizzly Bears'] },
      ],
    }),
  ),
  preset(
    'Ixhel: an exiled creature card keeps its timing',
    board({
      you: { bf: ['Ixhel, Scion of Atraxa', 'Plains*2'] },
      opp: { poison: 3, lib: ['Grizzly Bears'] },
    }),
  ),
  preset(
    "Ixhel: an owner can't cast their own exiled card",
    board({
      you: { bf: ['Ixhel, Scion of Atraxa'] },
      opp: { human: true, poison: 3, bf: ['Mountain'], lib: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Notion Thief: an upkeep draw goes to you',
    board({
      you: { bf: ['Notion Thief'] },
      opp: { bf: ['Phyrexian Arena'] },
      step: 'end',
    }),
  ),
  preset(
    'Notion Thief: the opponent keeps their first draw-step card',
    board({
      you: { bf: ['Notion Thief'] },
      opp: { bf: ['Howling Mine'] },
      step: 'end',
    }),
  ),
  preset(
    'Notion Thief: Faithless Looting draws for you, Bob discards',
    board({
      you: { bf: ['Notion Thief'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Faithless Looting', 'Opt', 'Shock'] },
      turn: 0,
    }),
  ),
  preset(
    'Notion Thief: one Thief each, the drawer keeps the cards',
    board({
      you: { bf: ['Notion Thief'] },
      opp: { human: true, bf: ['Notion Thief', 'Island*3'], hand: ['Divination'] },
      turn: 0,
    }),
  ),
  preset(
    "Notion Thief: your two Thieves beat Bob's one",
    board({
      you: { bf: ['Notion Thief*2'] },
      opp: { human: true, bf: ['Notion Thief', 'Island*3'], hand: ['Divination'] },
      turn: 0,
    }),
  ),
  preset(
    "Notion Thief: Wheel of Fortune's draws all go to you",
    board({
      you: { bf: ['Notion Thief'] },
      opp: { human: true, bf: ['Mountain*3'], hand: ['Wheel of Fortune'] },
      turn: 0,
    }),
  ),
  preset(
    "Notion Thief: your own draws aren't touched",
    board({
      you: { bf: ['Notion Thief'] },
      opp: { bf: ['Howling Mine'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Molten Echoes: the type prompt offers real types only',
    board({
      you: { bf: ['Mountain*4'], hand: ['Molten Echoes'] },
    }),
  ),
  preset(
    'Molten Echoes: an Elf is copied by both enchantments',
    board({
      you: { bf: ['Flameshadow Conjuring', 'Mountain*6', 'Forest*2'], hand: ['Molten Echoes', 'Elvish Visionary'] },
    }),
  ),
  preset(
    'Flameshadow Conjuring: a non-Elf triggers only Flameshadow',
    board({
      you: { bf: ['Flameshadow Conjuring', 'Mountain*6', 'Forest*2'], hand: ['Molten Echoes', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Flameshadow Conjuring: no red, no payment offered',
    board({
      you: { bf: ['Flameshadow Conjuring', 'Mountain*4', 'Forest'], hand: ['Molten Echoes', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Molten Echoes: the token attacks and is exiled at end step',
    board({
      you: { bf: ['Mountain*4', 'Forest*2'], hand: ['Molten Echoes', 'Elvish Visionary'] },
    }),
  ),
  preset(
    'Flameshadow Conjuring: a token made in an end step lasts a turn',
    board({
      you: { bf: ['Flameshadow Conjuring', 'Forest*2', 'Mountain*3'], hand: ['Briarpack Alpha'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    "Boseiju: the channel fizzles when its target's owner loses",
    board({
      you: { bf: ['Forest*2', 'Mountain'], hand: ['Boseiju, Who Endures', 'Lightning Bolt'] },
      opp: [{ bf: ['Tarnished Citadel', 'Hill Giant'] }, { life: 3, bf: ['Tarnished Citadel', 'Grizzly Bears'] }],
    }),
  ),
  preset(
    "Boseiju: a departed player's permanents aren't targets",
    board({
      you: { bf: ['Forest*2', 'Mountain'], hand: ['Boseiju, Who Endures', 'Lightning Bolt'] },
      opp: [{ bf: ['Tarnished Citadel', 'Hill Giant'] }, { life: 3, bf: ['Tarnished Citadel', 'Grizzly Bears'] }],
    }),
  ),
  preset(
    "Lightning Bolt: a departed player's creature isn't a target",
    board({
      you: { bf: ['Mountain*2'], hand: ['Lightning Bolt*2'] },
      opp: [{ bf: ['Hill Giant'] }, { life: 3, bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    "Scavenging Ooze: a departed player's graveyard isn't a target",
    board({
      you: { bf: ['Scavenging Ooze', 'Forest', 'Mountain'], hand: ['Lightning Bolt'] },
      opp: [{ gy: ['Opt'] }, { life: 3, gy: ['Opt'] }],
    }),
  ),
  preset(
    'Mind Control: a stolen creature goes home when its thief leaves',
    board({
      you: { bf: ['Mountain*2'], hand: ['Lightning Bolt*2'] },
      opp: [{ bf: ['Hill Giant'] }, { life: 3, bf: [{ name: 'Mind Control', attach: 'Hill Giant' }] }],
    }),
  ),
  // --- The Tarkir precons, first half: costs, cycling, graveyard statics, edicts (2026-10-03, third round) --------
  preset(
    'Dismantling Wave: each target slot belongs to one opponent',
    board({
      you: { bf: ['Sol Ring', 'Plains*3'], hand: ['Dismantling Wave'] },
      opp: [{ bf: ['Sol Ring', 'Mind Stone', 'Grizzly Bears'] }, { bf: ['Ghostly Prison', 'Island', 'Serra Angel'] }, { bf: ['Craw Wurm'] }],
    }),
  ),
  preset(
    'Dismantling Wave: two picks from one opponent are refused',
    board({
      you: { bf: ['Plains*3'], hand: ['Dismantling Wave'] },
      opp: [{ bf: ['Sol Ring', 'Mind Stone'] }, { bf: ['Ghostly Prison'] }],
    }),
  ),
  preset(
    'Dismantling Wave: the chosen targets are destroyed together',
    board({
      you: { bf: ['Sol Ring', 'Plains*3'], hand: ['Dismantling Wave'] },
      opp: [{ bf: ['Sol Ring', 'Mind Stone'] }, { bf: ['Ghostly Prison'] }, { bf: ['Craw Wurm'] }],
    }),
  ),
  preset(
    "Windgrace's Judgment: lands are never offered",
    board({
      you: { bf: ['Swamp*3', 'Forest*2'], hand: ["Windgrace's Judgment"] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Ghostly Prison', 'Island', 'Serra Angel'] }],
    }),
  ),
  preset(
    'Afterlife from the Loam: one slot per graveyard, creature cards only',
    board({
      you: { bf: ['Swamp*8'], hand: ['Afterlife from the Loam'], gy: ['Grizzly Bears', 'Opt*2', 'Shock*2'] },
      opp: [{ gy: ['Craw Wurm', 'Serra Angel', 'Opt'] }, { gy: ['Giant Spider'] }, {}],
    }),
  ),
  preset(
    'Afterlife from the Loam: two cards from one graveyard are refused',
    board({
      you: { bf: ['Swamp*8'], hand: ['Afterlife from the Loam'], gy: ['Grizzly Bears'] },
      opp: [{ gy: ['Craw Wurm', 'Serra Angel'] }, { gy: ['Giant Spider'] }],
    }),
  ),
  preset(
    'Afterlife from the Loam: the cards come back together as Zombies',
    board({
      you: { bf: ['Swamp*8'], hand: ['Afterlife from the Loam'], gy: ['Grizzly Bears'] },
      opp: [{ gy: ['Craw Wurm', 'Serra Angel'] }, { gy: ['Giant Spider'] }],
    }),
  ),
  preset(
    'The Balrog of Moria: exiling it exiles a creature per opponent',
    board({
      you: { bf: ['The Balrog of Moria', 'Swamp*3'], hand: ['Murder'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Serra Angel'] }],
    }),
  ),
  preset(
    'The Balrog of Moria: saying no exiles nothing',
    board({
      you: { bf: ['The Balrog of Moria', 'Swamp*3'], hand: ['Murder'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Serra Angel'] }],
    }),
  ),
  preset(
    'Dismantling Wave: seats keep their numbers after a player leaves',
    board({
      you: { bf: ['Plains*3'], hand: ['Dismantling Wave'] },
      opp: [{ human: true, bf: ['Sol Ring'] }, { bf: ['Ghostly Prison'] }, { bf: ['Mind Stone'] }],
    }),
  ),
  preset(
    'Fractured Sanity: the cycle trigger resolves before the draw',
    board({
      you: { bf: ['Island*2'], hand: ['Fractured Sanity'] },
    }),
  ),
  preset(
    'Magmakin Artillerist: cycling one beside another deals 2',
    board({
      you: { bf: ['Magmakin Artillerist', 'Mountain*2'], hand: ['Magmakin Artillerist'] },
    }),
  ),
  preset(
    'Agonasaur Rex: cycled, it boosts a target',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*3'], hand: ['Agonasaur Rex'] },
    }),
  ),
  preset(
    'Agonasaur Rex: the cycle target can be skipped',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*3'], hand: ['Agonasaur Rex'] },
    }),
  ),
  preset(
    'Titanoth Rex: a trample counter on your only creature',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*2'], hand: ['Titanoth Rex'] },
    }),
  ),
  preset(
    'Vizier of Tumbling Sands: cycling untaps a land',
    board({
      you: { bf: [{ name: 'Island', tapped: true }, 'Island*2'], hand: ['Vizier of Tumbling Sands'] },
    }),
  ),
  preset(
    "Vizier of Tumbling Sands: its tap ability can't target itself",
    board({
      you: { bf: ['Vizier of Tumbling Sands', { name: 'Island', tapped: true }] },
    }),
  ),
  preset(
    'Decree of Pain: cycled, every creature gets -2/-2',
    board({
      you: { bf: ['Grizzly Bears', 'Swamp*5'], hand: ['Decree of Pain'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Migratory Route: the landcycling search waits on the stack',
    board({
      you: { bf: ['Island*5'], hand: ['Migratory Route', 'Think Twice'] },
    }),
  ),
  preset(
    'Fractured Sanity: no cycling under split second',
    board({
      you: { bf: ['Island*2'], hand: ['Fractured Sanity'] },
      opp: { human: true, bf: ['Plains*2'], hand: ["Angel's Grace"] },
      turn: 0,
    }),
  ),
  preset(
    "Agonasaur Rex: cycling on Grand Abolisher's turn",
    board({
      you: { bf: ['Forest*3'], hand: ['Agonasaur Rex'] },
      opp: { bf: ['Grand Abolisher'] },
      turn: 0,
    }),
  ),
  preset(
    'The Balrog of Moria: cycled, it makes two Treasures',
    board({
      you: { bf: ['Mountain*4'], hand: ['The Balrog of Moria'] },
    }),
  ),
  preset(
    'Dismantling Wave: cycled, it destroys every artifact and enchantment',
    board({
      you: { bf: ['Sol Ring', 'Plains*8'], hand: ['Dismantling Wave'] },
      opp: { bf: ['Ghostly Prison', 'Mind Stone'] },
    }),
  ),
  preset(
    'Hellkite Courser: offers only your own commander',
    board({
      you: { cmd: ['Krenko, Mob Boss'], bf: ['Mountain*6'], hand: ['Hellkite Courser'] },
      opp: { cmd: ['Teysa Karlov'] },
    }),
  ),
  preset(
    'Hellkite Courser: you can leave your commander where it is',
    board({
      you: { cmd: ['Krenko, Mob Boss'], bf: ['Mountain*6'], hand: ['Hellkite Courser'] },
    }),
  ),
  preset(
    'Hellkite Courser: the commander arrives with haste',
    board({
      you: { cmd: ['Krenko, Mob Boss'], bf: ['Mountain*6'], hand: ['Hellkite Courser'] },
    }),
  ),
  preset(
    'Hellkite Courser: the commander goes back at the end step',
    board({
      you: { cmd: ['Krenko, Mob Boss'], bf: ['Mountain*6'], hand: ['Hellkite Courser'] },
    }),
  ),
  preset(
    'Hellkite Courser: a commander that dies first',
    board({
      you: { cmd: ['Krenko, Mob Boss'], bf: ['Mountain*7'], hand: ['Hellkite Courser', 'Lightning Bolt'] },
    }),
  ),
  preset(
    'Hellkite Courser: a blinked commander stays',
    board({
      you: { cmd: ['Krenko, Mob Boss'], bf: ['Mountain*6', 'Plains'], hand: ['Hellkite Courser', 'Cloudshift'] },
    }),
  ),
  preset(
    'Hellkite Courser: the commander returns even if Courser dies',
    board({
      you: { cmd: ['Krenko, Mob Boss'], bf: ['Mountain*6', 'Swamp*3'], hand: ['Hellkite Courser', 'Murder'] },
    }),
  ),
  preset(
    'Command Beacon: commander to hand, cast without tax',
    board({
      you: { cmd: ['Krenko, Mob Boss'], bf: ['Command Beacon', 'Mountain*10'], hand: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Command Beacon: a cast from hand adds no tax',
    board({
      you: { cmd: ['Krenko, Mob Boss'], bf: ['Command Beacon', 'Mountain*10'], hand: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Command Beacon: no commander in the command zone',
    board({
      you: { bf: [{ name: 'Krenko, Mob Boss', commander: true }, 'Command Beacon'] },
    }),
  ),
  preset(
    'Will of the Abzan: both modes while you control a commander',
    board({
      you: { bf: [{ name: 'Krenko, Mob Boss', commander: true }, 'Swamp*4'], hand: ['Will of the Abzan'], gy: ['Serra Angel'] },
      opp: { bf: ['Craw Wurm'] },
    }),
  ),
  preset(
    'Will of the Abzan: one mode without a commander',
    board({
      you: { cmd: ['Krenko, Mob Boss'], bf: ['Swamp*4'], hand: ['Will of the Abzan'], gy: ['Serra Angel'] },
      opp: { bf: ['Craw Wurm'] },
    }),
  ),
  preset(
    "Will of the Abzan: one opponent can't fill two slots",
    board({
      you: { bf: ['Swamp*4'], hand: ['Will of the Abzan'] },
      opp: [{ bf: ['Craw Wurm'] }, { bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Will of the Abzan: opponents choose in turn order',
    board({
      you: { bf: ['Swamp*4'], hand: ['Will of the Abzan'] },
      opp: [
        { human: true, bf: ['Craw Wurm', 'Grizzly Bears'] },
        { human: true, bf: ['Craw Wurm*2'] },
      ],
    }),
  ),
  preset(
    'Will of the Abzan: both modes resolve',
    board({
      you: { bf: [{ name: 'Krenko, Mob Boss', commander: true }, 'Swamp*4'], hand: ['Will of the Abzan'], gy: ['Serra Angel'], life: 20 },
      opp: [
        { life: 20, bf: ['Craw Wurm', 'Grizzly Bears'] },
        { life: 20, bf: ['Craw Wurm*2'] },
        { life: 20, bf: ['Serra Angel'] },
      ],
    }),
  ),
  preset(
    'Priest of Forgotten Gods: targeted players lose 2 and sacrifice',
    board({
      you: { bf: ['Priest of Forgotten Gods', 'Grizzly Bears*2'] },
      opp: [{ bf: ['Craw Wurm'] }, { bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Priest of Forgotten Gods: mana and a card with no targets',
    board({
      you: { bf: ['Priest of Forgotten Gods', 'Grizzly Bears*2'] },
      opp: { bf: ['Craw Wurm'] },
    }),
  ),
  preset(
    'Crackling Doom: each opponent sacrifices their biggest creature',
    board({
      you: { bf: ['Grizzly Bears', 'Mountain', 'Plains', 'Swamp'], hand: ['Crackling Doom'] },
      opp: { human: true, bf: ['Craw Wurm*2', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Soul Shatter: the greatest mana value goes, planeswalker or not',
    board({
      you: { bf: ['Swamp*3'], hand: ['Soul Shatter'] },
      opp: { bf: ['Ajani, Caller of the Pride', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Will of the Mardu: the damage counts the new Warriors',
    board({
      you: { bf: [{ name: 'Krenko, Mob Boss', commander: true }, 'Plains*3'], hand: ['Will of the Mardu'] },
      opp: { bf: ['Hill Giant', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Temple of the Dragon Queen: revealing a Dragon',
    board({ you: { hand: ['Temple of the Dragon Queen', 'Shivan Dragon'] } }),
  ),
  preset(
    'Temple of the Dragon Queen: untapped while you control a Dragon',
    board({ you: { bf: ['Shivan Dragon'], hand: ['Temple of the Dragon Queen'] } }),
  ),
  preset(
    "Temple of the Dragon Queen: tapped when you don't reveal",
    board({ you: { hand: ['Temple of the Dragon Queen', 'Shivan Dragon'] } }),
  ),
  preset(
    'Temple of the Dragon Queen: taps for the chosen colour',
    board({ you: { bf: ['Shivan Dragon'], hand: ['Temple of the Dragon Queen'] } }),
  ),
  preset(
    'The name row shows your latest choice',
    board({ you: { bf: ['Shivan Dragon'], hand: ['Temple of the Dragon Queen'] } }),
  ),
  preset(
    'Quirion Ranger: one Forest returns without asking',
    board({
      you: { bf: ['Quirion Ranger', { name: 'Grizzly Bears', tapped: true }, 'Forest', 'Mountain'] },
    }),
  ),
  preset(
    'Quirion Ranger: only once each turn',
    board({
      you: { bf: ['Quirion Ranger', { name: 'Grizzly Bears', tapped: true }, 'Forest'] },
    }),
  ),
  preset(
    'Quirion Ranger: choosing between two Forests',
    board({
      you: { bf: ['Quirion Ranger', { name: 'Grizzly Bears', tapped: true }, 'Forest*2', 'Mountain'] },
    }),
  ),
  preset(
    'Quirion Ranger: priority goes back to whoever used it',
    board({
      you: { bf: ['Forest'] },
      opp: { human: true, bf: ['Quirion Ranger', 'Forest*2', { name: 'Grizzly Bears', tapped: true }] },
    }),
  ),
  preset(
    'Mina and Denn, Wildborn: returning the land that paid',
    board({
      you: { bf: ['Mina and Denn, Wildborn', 'Grizzly Bears', 'Forest', 'Mountain'] },
    }),
  ),
  preset(
    'Mina and Denn, Wildborn: two land plays',
    board({
      you: { bf: ['Mina and Denn, Wildborn'], hand: ['Forest', 'Mountain'] },
    }),
  ),
  preset(
    "Multani, Yavimaya's Avatar: its size counts your lands and graveyard",
    board({
      you: { bf: ["Multani, Yavimaya's Avatar", 'Forest', 'Mountain'], gy: ['Mountain'] },
      opp: { gy: ['Forest'] },
    }),
  ),
  preset(
    "Multani, Yavimaya's Avatar: not offered with one land",
    board({
      you: { bf: ['Forest'], gy: ["Multani, Yavimaya's Avatar"] },
    }),
  ),
  preset(
    "Multani, Yavimaya's Avatar: two lands pay and go back",
    board({
      you: { bf: ['Forest', 'Mountain'], gy: ["Multani, Yavimaya's Avatar"] },
    }),
  ),
  preset(
    "Multani, Yavimaya's Avatar: with three lands, you choose which two",
    board({
      you: { bf: ['Forest', 'Mountain', 'Forest'], gy: ["Multani, Yavimaya's Avatar"] },
    }),
  ),
  preset(
    'Myr Battlesphere: four Myr on entering',
    board({ you: { bf: ['Island*7'], hand: ['Myr Battlesphere'] } }),
  ),
  preset(
    'Myr Battlesphere: the tap prompt includes summoning-sick Myr',
    board({
      you: { bf: ['Myr Battlesphere', { name: 'Myr Token', n: 3, sick: true }, { name: 'Myr Token', tapped: true }] },
    }),
  ),
  preset(
    'Myr Battlesphere: tapping three Myr',
    board({ you: { bf: ['Myr Battlesphere', 'Myr Token*4'] } }),
  ),
  preset(
    'Myr Battlesphere: attacking a planeswalker',
    board({ you: { bf: ['Myr Battlesphere', 'Myr Token*4'] }, opp: { bf: ['Ajani, Caller of the Pride'] } }),
  ),
  preset(
    'Myr Battlesphere: tapping no Myr',
    board({ you: { bf: ['Myr Battlesphere', 'Myr Token*4'] } }),
  ),
  preset(
    "Gravecrawler: an opponent's Zombie doesn't count",
    board({
      you: { bf: ['Swamp'], gy: ['Gravecrawler'] },
      opp: { bf: ['Zombie Token'] },
    }),
  ),
  preset(
    'Essence Anchor: not offered before a card leaves your graveyard',
    board({
      you: { bf: ['Essence Anchor'], gy: ['Gravecrawler'] },
    }),
  ),
  preset(
    "Lord of the Forsaken: its mana can't pay for a spell from your hand",
    board({
      you: { life: 20, bf: ['Lord of the Forsaken'], hand: ['Sol Ring'] },
    }),
  ),
  preset(
    'Lord of the Forsaken: its mana pays for flashback',
    board({
      you: { life: 20, bf: ['Lord of the Forsaken', 'Swamp'], hand: ['Opt'], gy: ['Welcome the Dead'] },
    }),
  ),
  preset(
    "Teval's Judgment: a card leaving your graveyard offers all three modes",
    board({
      you: { life: 20, bf: ["Teval's Judgment", 'Swamp*6'], hand: ['Opt'], gy: ['Welcome the Dead'] },
    }),
  ),
  preset(
    'Welcome the Dead: X counts cards put into your graveyard this turn',
    board({
      you: { life: 20, bf: ['Island*2', 'Swamp*6'], hand: ['Fractured Sanity', 'Opt', 'Shock'], gy: ['Welcome the Dead'] },
    }),
  ),
  preset(
    'Gravecrawler: castable from your graveyard with your own Zombie',
    board({
      you: { bf: ['Zombie Token', 'Swamp'], gy: ['Gravecrawler'] },
    }),
  ),
  preset(
    "Teval's Judgment: the second trigger offers only unused modes",
    board({
      you: { bf: ["Teval's Judgment", 'Zombie Token', 'Swamp*2'], gy: ['Gravecrawler*2'] },
    }),
  ),
  preset(
    "Teval's Judgment: no fourth trigger in a turn",
    board({
      you: { bf: ["Teval's Judgment", 'Zombie Token', 'Swamp*4'], gy: ['Gravecrawler*4'] },
    }),
  ),
  preset(
    'Essence Anchor: a Zombie Druid after a card leaves',
    board({
      you: { bf: ['Essence Anchor', 'Zombie Token', 'Swamp'], gy: ['Gravecrawler'] },
    }),
  ),
  preset(
    "Essence Anchor: not on an opponent's turn",
    board({
      you: { bf: ['Essence Anchor', 'Island*3'], gy: ['Think Twice'] },
      turn: 0,
    }),
  ),
  preset(
    'Anger: haste from the graveyard',
    board({
      you: { bf: [{ name: 'Grizzly Bears', sick: true }, 'Mountain'], gy: ['Anger'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Brawn: trample from the graveyard',
    board({
      you: { bf: ['Grizzly Bears', 'Forest'], gy: ['Brawn'] },
    }),
  ),
  preset(
    'Filth: swampwalk from the graveyard',
    board({
      you: { bf: ['Grizzly Bears', 'Swamp'], gy: ['Filth'] },
      opp: { bf: ['Swamp', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Wonder: flying needs an Island',
    board({
      you: { bf: ['Grizzly Bears'], hand: ['Island'], gy: ['Wonder'] },
    }),
  ),
  preset(
    'Wonder: on the battlefield it grants nothing',
    board({
      you: { bf: ['Wonder', 'Grizzly Bears', 'Island'] },
    }),
  ),
  preset(
    'Wonder: dying after Turn to Frog still grants flying',
    board({
      you: { bf: ['Wonder', 'Grizzly Bears', 'Island*2', 'Swamp*2'], hand: ['Turn to Frog', 'Doom Blade'] },
    }),
  ),
  preset(
    'Wonder: Turn to Frog after Wonder dies wins',
    board({
      you: { bf: ['Wonder', 'Grizzly Bears', 'Island*2', 'Swamp*2'], hand: ['Turn to Frog', 'Doom Blade'] },
    }),
  ),
  preset(
    'Legion Warboss: a hasty Goblin at the beginning of combat',
    board({ you: { bf: ['Legion Warboss'] } }),
  ),
  preset(
    'Legion Warboss: the Goblin must attack',
    board({ you: { bf: ['Legion Warboss'] } }),
  ),
  preset(
    'Legion Warboss: mentor can target only the Goblin',
    board({ you: { bf: ['Legion Warboss', 'Ainok Strike Leader'] } }),
  ),
  preset(
    'Ainok Strike Leader: a Goblin attacking each opponent',
    board({ you: { bf: ['Ainok Strike Leader'] }, opp: [{}, {}] }),
  ),
  preset(
    "Within Range: Ainok's Goblins first",
    board({
      you: { life: 20, bf: ['Legion Warboss', 'Ainok Strike Leader', 'Within Range'] },
      opp: [{ life: 20 }, { life: 20 }],
    }),
  ),
  preset(
    "Within Range: before Ainok's Goblins",
    board({
      you: { life: 20, bf: ['Legion Warboss', 'Ainok Strike Leader', 'Within Range'] },
      opp: [{ life: 20 }, { life: 20 }],
    }),
  ),
  preset(
    'Ainok Strike Leader: your commander attacking alone',
    board({ you: { bf: ['Ainok Strike Leader', { name: 'Krenko, Mob Boss', commander: true }, 'Grizzly Bears'] } }),
  ),
  preset(
    'Ainok Strike Leader: no trigger for another creature alone',
    board({ you: { bf: ['Ainok Strike Leader', { name: 'Krenko, Mob Boss', commander: true }, 'Grizzly Bears'] } }),
  ),
  preset(
    'Legion Warboss: the Goblin keeps haste after combat',
    board({ you: { bf: ['Legion Warboss'] } }),
  ),
  preset(
    'Legion Warboss: Ghostly Prison under one opponent',
    board({ you: { bf: ['Legion Warboss'] }, opp: [{ bf: ['Ghostly Prison'] }, {}] }),
  ),
  preset(
    'Legion Warboss: Ghostly Prison under every opponent',
    board({ you: { bf: ['Legion Warboss'] }, opp: [{ bf: ['Ghostly Prison'] }, { bf: ['Ghostly Prison'] }] }),
  ),
  preset(
    'Divine Visitation: Treasures stay Treasures',
    board({ you: { bf: ['Divine Visitation', 'Mountain*4'], hand: ['The Balrog of Moria'] } }),
  ),
  preset(
    "Divine Visitation: Warboss's token is an Angel that must attack",
    board({ you: { bf: ['Divine Visitation', 'Legion Warboss'] } }),
  ),
  preset(
    "Divine Visitation: Ainok's tokens are Angels",
    board({ you: { bf: ['Divine Visitation', 'Ainok Strike Leader'] }, opp: [{}, {}] }),
  ),
  preset(
    'Redoubled Stormsinger: copies every token that entered this turn',
    board({
      you: { bf: ['Divine Visitation', 'Legion Warboss', 'Ainok Strike Leader', 'Redoubled Stormsinger', 'Goblin Token'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    "Redoubled Stormsinger: before Ainok's trigger",
    board({
      you: { bf: ['Divine Visitation', 'Legion Warboss', 'Ainok Strike Leader', 'Redoubled Stormsinger'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Redoubled Stormsinger: copies are sacrificed at the end step',
    board({ you: { bf: ['Divine Visitation', 'Legion Warboss', 'Redoubled Stormsinger'] } }),
  ),
  preset(
    'Legion Warboss: tokens from different turns stack apart',
    board({ you: { bf: ['Legion Warboss', 'Goblin Token'] } }),
  ),
  preset(
    "Divine Visitation: an opponent's Goblin stays a Goblin",
    board({ you: { bf: ['Divine Visitation'] }, opp: { bf: ['Legion Warboss'] }, turn: 0 }),
  ),
  preset(
    'Sarkhan, Soul Aflame: Dragon spells cost 1 less',
    board({
      you: { bf: [{ name: 'Sarkhan, Soul Aflame', counters: { '+1/+1': 1 } }, 'Mountain*5'], hand: ['Shivan Dragon'] },
    }),
  ),
  preset(
    'Sarkhan, Soul Aflame: becoming a copy of Shivan Dragon',
    board({
      you: { bf: [{ name: 'Sarkhan, Soul Aflame', counters: { '+1/+1': 1 } }, 'Mountain*6'], hand: ['Shivan Dragon'] },
    }),
  ),
  preset(
    'Sarkhan, Soul Aflame: as a copy, he loses his own abilities',
    board({
      you: { bf: [{ name: 'Sarkhan, Soul Aflame', counters: { '+1/+1': 1 } }, 'Mountain*10'], hand: ['Shivan Dragon', 'Glorybringer'] },
    }),
  ),
  preset(
    'Sarkhan, Soul Aflame: back to normal in the cleanup step',
    board({
      you: { bf: [{ name: 'Sarkhan, Soul Aflame', counters: { '+1/+1': 1 } }, 'Mountain*5'], hand: ['Shivan Dragon'] },
    }),
  ),
  preset(
    'Sarkhan, Soul Aflame: copying Lathliss, no legend rule',
    board({
      you: { bf: [{ name: 'Sarkhan, Soul Aflame', counters: { '+1/+1': 1 } }, 'Mountain*5'], hand: ['Lathliss, Dragon Queen'] },
    }),
  ),
  preset(
    "Sarkhan, Soul Aflame: copying a Dragon that's already gone",
    board({
      you: { bf: [{ name: 'Sarkhan, Soul Aflame', counters: { '+1/+1': 1 } }, 'Mountain*5', 'Swamp*3'], hand: ['Shivan Dragon', 'Murder'] },
    }),
  ),
  preset(
    "Sarkhan, Soul Aflame: an opponent's Dragon doesn't trigger him",
    board({
      you: { bf: [{ name: 'Sarkhan, Soul Aflame', counters: { '+1/+1': 1 } }] },
      opp: { human: true, bf: ['Mountain*6'], hand: ['Shivan Dragon'] },
      turn: 0,
    }),
  ),
  preset(
    'Decree of Pain: destroys every creature but the indestructible',
    board({
      you: { bf: ['Grizzly Bears', 'Serra Angel', 'Swamp*8'], hand: ['Decree of Pain'] },
      opp: { bf: ['Serra Angel', 'Darksteel Myr'] },
    }),
  ),
  preset(
    "Colfenor's Urn: asks about each of your big creatures",
    board({
      you: {
        bf: ["Colfenor's Urn", 'Serra Angel', 'Craw Wurm', 'Giant Spider', 'Grizzly Bears', 'Swamp*7', 'Forest*2'],
        hand: ['Giant Growth', 'Decree of Pain'],
      },
      opp: { bf: ['Serra Angel', 'Darksteel Myr'] },
    }),
  ),
  preset(
    "Colfenor's Urn: declining leaves the card in the graveyard",
    board({
      you: { bf: ["Colfenor's Urn", 'Serra Angel', 'Swamp*3'], hand: ['Murder'] },
    }),
  ),
  preset(
    "Colfenor's Urn: three cards return at the end step",
    board({
      you: { bf: ["Colfenor's Urn", 'Serra Angel', 'Craw Wurm', 'Giant Spider', 'Swamp*8'], hand: ['Decree of Pain'] },
    }),
  ),
  preset(
    "Colfenor's Urn: the third card on the opponent's turn",
    board({
      you: { bf: ["Colfenor's Urn", 'Serra Angel', 'Craw Wurm', 'Giant Spider', 'Swamp*9'], hand: ['Murder*3'] },
    }),
  ),
  preset(
    "Colfenor's Urn: a token exiles nothing",
    board({
      you: { bf: ["Colfenor's Urn", '4/4 Angel Token', 'Swamp*3'], hand: ['Murder'] },
    }),
  ),
  preset(
    'Wall of Roots: once each turn, even tapped',
    board({ you: { bf: [{ name: 'Wall of Roots', tapped: true, sick: true }] } }),
  ),
  preset(
    "Wall of Roots: again on the next player's turn",
    board({ you: { bf: ['Wall of Roots'] } }),
  ),
  preset(
    "Wall of Roots: used when the lands can't pay",
    board({ you: { bf: ['Wall of Roots', 'Forest'], hand: ['Grizzly Bears'] } }),
  ),
  preset(
    'Wall of Roots: not used when the lands can pay',
    board({ you: { bf: ['Wall of Roots', 'Forest*2'], hand: ['Grizzly Bears'] } }),
  ),
  preset(
    'Devoted Druid: the second untap kills it first',
    board({ you: { bf: ['Devoted Druid'] } }),
  ),
  preset(
    'Tree of Redemption: swapping your life and its toughness',
    board({ you: { life: 7, bf: [{ name: 'Tree of Redemption', counters: { '+1/+1': 2 } }] } }),
  ),
  preset(
    "Tree of Perdition: swapping an opponent's life and its toughness",
    board({ you: { bf: ['Tree of Perdition'] }, opp: { life: 31 } }),
  ),
  preset(
    'Tree of Redemption: The Lord of Pain stops the swap',
    board({ you: { life: 5, bf: ['Tree of Redemption'] }, opp: { bf: ['The Lord of Pain'] } }),
  ),
  preset(
    'Tree of Redemption: The Lord of Pain allows a loss',
    board({ you: { life: 30, bf: ['Tree of Redemption'] }, opp: { bf: ['The Lord of Pain'] } }),
  ),
  preset(
    "Weathered Sentinels: can't attack at first",
    board({ you: { bf: ['Weathered Sentinels'] } }),
  ),
  preset(
    'Weathered Sentinels: only a player who attacked you',
    board({
      you: { bf: ['Weathered Sentinels', 'Ajani, Caller of the Pride'] },
      opp: [{ human: true, bf: ['Grizzly Bears'] }, { human: true, bf: ['Grizzly Bears'] }],
      turn: 0,
    }),
  ),
  preset(
    'Weathered Sentinels: +3/+3 and indestructible when it attacks',
    board({
      you: { bf: ['Weathered Sentinels'] },
      opp: { human: true, bf: ['Grizzly Bears'] },
      turn: 0,
    }),
  ),
  preset(
    "Weathered Sentinels: only each player's last turn counts",
    board({
      you: { bf: ['Weathered Sentinels'] },
      opp: { human: true, bf: ['Grizzly Bears'] },
      turn: 0,
    }),
  ),
  preset(
    'Tasigur, the Golden Fang: you choose the opponent after the mill',
    board({
      you: { bf: ['Tasigur, the Golden Fang', 'Forest*2', 'Island*2'], gy: ['Hill Giant', 'Grizzly Bears', 'Island'], lib: ['Serra Angel', 'Forest'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Tasigur, the Golden Fang: the opponent picks any nonland card',
    board({
      you: { bf: ['Tasigur, the Golden Fang', 'Forest*2', 'Island*2'], gy: ['Hill Giant', 'Grizzly Bears', 'Island'], lib: ['Serra Angel', 'Forest'] },
      opp: [{}, { human: true }],
    }),
  ),
  preset(
    'Tasigur, the Golden Fang: no opponent question with one opponent',
    board({
      you: { bf: ['Tasigur, the Golden Fang', 'Forest*2', 'Island*2'], gy: ['Hill Giant', 'Grizzly Bears', 'Island'], lib: ['Serra Angel', 'Forest'] },
    }),
  ),
  preset(
    'Colossal Grave-Reaver: one trigger, for the card still there',
    board({
      you: {
        bf: ['Tasigur, the Golden Fang', 'Colossal Grave-Reaver', 'Forest*2', 'Island*2'],
        gy: ['Hill Giant', 'Grizzly Bears', 'Island'],
        lib: ['Serra Angel', 'Craw Wurm'],
      },
      opp: { human: true },
    }),
  ),
  preset(
    "Selvala's Stampede: votes in turn order, no abstaining",
    board({
      you: { bf: ['Forest*6'], hand: ["Selvala's Stampede", 'Serra Angel'], lib: ['Island', 'Grizzly Bears', 'Island', 'Hill Giant', 'Craw Wurm'] },
      opp: [{ human: true }, { human: true }],
    }),
  ),
  preset(
    "Selvala's Stampede: later voters see the earlier votes",
    board({
      you: { bf: ['Forest*6'], hand: ["Selvala's Stampede", 'Serra Angel'], lib: ['Island', 'Grizzly Bears', 'Island', 'Hill Giant', 'Craw Wurm'] },
      opp: [{ human: true }, { human: true }],
    }),
  ),
  preset(
    "Selvala's Stampede: two wild votes and one free",
    board({
      you: { bf: ['Forest*6'], hand: ["Selvala's Stampede", 'Serra Angel', 'Giant Growth'], lib: ['Island', 'Grizzly Bears', 'Island', 'Hill Giant', 'Craw Wurm'] },
      opp: [{ human: true }, { human: true }],
    }),
  ),
  preset(
    "Selvala's Stampede: three free votes",
    board({
      you: { bf: ['Forest*6'], hand: ["Selvala's Stampede", 'Serra Angel', 'Grizzly Bears', 'Hill Giant', 'Giant Growth'] },
      opp: [{ human: true }, { human: true }],
    }),
  ),
  preset(
    'Gix, Yawgmoth Praetor: your creature hits an opponent',
    board({
      you: { life: 20, bf: ['Gix, Yawgmoth Praetor', 'Grizzly Bears'] },
    }),
  ),
  preset(
    "Gix, Yawgmoth Praetor: an opponent's creature hits another opponent",
    board({
      you: { bf: ['Gix, Yawgmoth Praetor'] },
      opp: [{ human: true, bf: ['Grizzly Bears'] }, {}],
      turn: 0,
    }),
  ),
  preset(
    'Gix, Yawgmoth Praetor: nothing when a creature hits you',
    board({
      you: { bf: ['Gix, Yawgmoth Praetor'] },
      opp: { human: true, bf: ['Grizzly Bears'] },
      turn: 0,
    }),
  ),
  preset(
    'Gix, Yawgmoth Praetor: an X for a cost with no X',
    board({
      you: { bf: ['Gix, Yawgmoth Praetor', 'Swamp*7'], hand: ['Opt', 'Shock', 'Forest', 'Island'] },
      opp: { lib: ['Grizzly Bears', 'Forest', 'Hill Giant'] },
    }),
  ),
  preset(
    'Gix, Yawgmoth Praetor: playing the exiled cards free',
    board({
      you: { bf: ['Gix, Yawgmoth Praetor', 'Swamp*7'], hand: ['Opt', 'Shock', 'Forest', 'Island'] },
      opp: { lib: ['Grizzly Bears', 'Forest', 'Hill Giant'] },
    }),
  ),
  preset(
    'Gix, Yawgmoth Praetor: no land off your turn',
    board({
      you: { bf: ['Gix, Yawgmoth Praetor', 'Swamp*7'], hand: ['Opt', 'Shock', 'Forest', 'Island'] },
      opp: { lib: ['Grizzly Bears', 'Forest', 'Hill Giant'] },
      turn: 0,
    }),
  ),
  preset(
    "Gix, Yawgmoth Praetor: a card discarded meanwhile isn't offered",
    board({
      you: { bf: ['Gix, Yawgmoth Praetor', 'Rest in Peace', 'Swamp*7'], hand: ['Opt', 'Shock', 'Forest'] },
      opp: { lib: ['Thrill of Possibility', 'Hill Giant'] },
    }),
  ),
  preset(
    'Lethal Scheme: the order prompt names each convoker',
    board({
      you: { bf: ['Swamp*2', 'Grizzly Bears*2'], hand: ['Lethal Scheme', 'Hill Giant', 'Island'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Lethal Scheme: only a nonland discard gives a counter',
    board({
      you: { bf: ['Swamp*2', 'Grizzly Bears*2'], hand: ['Lethal Scheme', 'Hill Giant', 'Island'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Lethal Scheme: a convoker that died still connives',
    board({
      you: { bf: ['Swamp*5', 'Grizzly Bears*2'], hand: ['Lethal Scheme', 'Murder', 'Hill Giant'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Lethal Scheme: a copy connives with the same creatures',
    board({
      you: { bf: ['Swamp*2', 'Island*2', 'Grizzly Bears*2'], hand: ['Lethal Scheme', 'Twincast', 'Hill Giant', 'Opt', 'Shock', 'Craw Wurm'] },
      opp: { bf: ['Serra Angel*2'] },
    }),
  ),
  preset(
    'Necropolis Fiend: X and the cards to exile',
    board({ you: { bf: ['Necropolis Fiend', 'Swamp*2'], gy: ['Grizzly Bears', 'Hill Giant', 'Island'] }, opp: { bf: ['Serra Angel'] } }),
  ),
  preset(
    'Necropolis Fiend: X is limited by your graveyard',
    board({ you: { bf: ['Necropolis Fiend', 'Swamp*3'], gy: ['Grizzly Bears'] }, opp: { bf: ['Serra Angel'] } }),
  ),
  preset(
    'Moorland Haunt: not offered without a creature card',
    board({ you: { bf: ['Moorland Haunt', 'Plains', 'Island'], gy: ['Island'] } }),
  ),
  preset(
    'Moorland Haunt: choosing between two creature cards',
    board({ you: { bf: ['Moorland Haunt', 'Plains', 'Island'], gy: ['Island', 'Grizzly Bears', 'Hill Giant'] } }),
  ),
  preset(
    'Shigeki, Jukai Visionary: returning itself to reveal four',
    board({
      you: { bf: ['Shigeki, Jukai Visionary', 'Forest*2'], lib: ['Forest', 'Grizzly Bears', 'Swamp', 'Hill Giant'] },
    }),
  ),
  preset(
    'Shigeki, Jukai Visionary: channel offered up to X = 2',
    board({
      you: { bf: ['Forest*10'], hand: ['Shigeki, Jukai Visionary'], gy: ['Grizzly Bears', 'Hill Giant', 'Baldin, Century Herdmaster'] },
    }),
  ),
  preset(
    "Shigeki, Jukai Visionary: channel can't target a legendary card",
    board({
      you: { bf: ['Forest*10'], hand: ['Shigeki, Jukai Visionary'], gy: ['Grizzly Bears', 'Hill Giant', 'Baldin, Century Herdmaster'] },
    }),
  ),
  preset(
    'Steward of the Harvest: targets only land cards in your graveyard',
    board({
      you: { bf: ['Forest*4'], hand: ['Steward of the Harvest'], gy: ['Forest', 'Evolving Wilds', 'Island', 'Hill Giant'] },
      opp: { gy: ['Forest'] },
    }),
  ),
  preset(
    "Steward of the Harvest: your creatures get the lands' abilities",
    board({
      you: { bf: ['Grizzly Bears', 'Forest*4'], hand: ['Steward of the Harvest'], gy: ['Forest', 'Evolving Wilds'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    "Steward of the Harvest: summoning-sick creatures can't tap",
    board({
      you: { bf: [{ name: 'Grizzly Bears', sick: true }, 'Forest*4'], hand: ['Steward of the Harvest'], gy: ['Forest', 'Evolving Wilds'] },
    }),
  ),
  preset(
    'Steward of the Harvest: a creature taps for green',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*4'], hand: ['Steward of the Harvest', 'Giant Growth'], gy: ['Forest', 'Evolving Wilds'] },
    }),
  ),
  preset(
    'Steward of the Harvest: Evolving Wilds sacrifices the creature',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*4'], hand: ['Steward of the Harvest'], gy: ['Forest', 'Evolving Wilds'] },
    }),
  ),
  preset(
    'Steward of the Harvest: the abilities go when it leaves',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*4', 'Swamp*3'], hand: ['Steward of the Harvest', 'Murder'], gy: ['Forest', 'Evolving Wilds'] },
    }),
  ),
  preset(
    'Sepulchral Primordial: one target slot per opponent',
    board({
      you: { bf: ['Swamp*7'], hand: ['Sepulchral Primordial'] },
      opp: [{ gy: ['Hill Giant', 'Serra Angel'] }, { gy: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Sepulchral Primordial: putting only some targets onto the battlefield',
    board({
      you: { bf: ['Swamp*7'], hand: ['Sepulchral Primordial'] },
      opp: [{ gy: ['Hill Giant', 'Serra Angel'] }, { gy: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Sepulchral Primordial: two artifacts enter together',
    board({
      you: { bf: ['Swamp*7', 'Ingenious Artillerist'], hand: ['Sepulchral Primordial'] },
      opp: [{ gy: ['Ornithopter'] }, { gy: ['Ornithopter'] }],
    }),
  ),
  preset(
    'Diluvian Primordial: casting both spells in your order',
    board({
      you: { bf: ['Island*7'], hand: ['Diluvian Primordial'] },
      opp: [{ gy: ['Lightning Bolt', 'Hill Giant'] }, { gy: ['Shock', 'Grizzly Bears'] }],
    }),
  ),
  preset(
    'Diluvian Primordial: a declined spell stays in the graveyard',
    board({
      you: { bf: ['Island*7'], hand: ['Diluvian Primordial'] },
      opp: [{ gy: ['Lightning Bolt'] }, { gy: ['Shock'] }],
    }),
  ),
  preset(
    'Combustible Gearhulk: the opponent lets you draw',
    board({
      you: { bf: ['Mountain*6'], hand: ['Combustible Gearhulk'], lib: ['Fireball', 'Grizzly Bears', 'Hill Giant'] },
      opp: { human: true },
    }),
  ),
  preset(
    'Combustible Gearhulk: the opponent chooses the mill',
    board({
      you: { bf: ['Mountain*6'], hand: ['Combustible Gearhulk'], lib: ['Fireball', 'Grizzly Bears', 'Hill Giant'] },
      opp: { human: true },
    }),
  ),
  preset(
    'Combustible Gearhulk: draw three from a two-card library',
    board({
      you: { bf: ['Mountain*6'], hand: ['Combustible Gearhulk'], lib: ['Fireball', 'Grizzly Bears'] },
      opp: { human: true, lib: ['Mountain*40'] },
      fill: 0,
    }),
  ),
  preset(
    'Dauthi Voidwalker: only shadow creatures can block it',
    board({
      you: { bf: ['Dauthi Voidwalker'] },
      opp: { human: true, bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Dauthi Voidwalker: it can block only shadow creatures',
    board({
      you: { bf: ['Dauthi Voidwalker'] },
      opp: { human: true, bf: ['Grizzly Bears'] },
      turn: 0,
    }),
  ),
  preset(
    "Dauthi Voidwalker: an opponent's creature gets a void counter",
    board({
      you: { bf: ['Dauthi Voidwalker', 'Swamp*3'], hand: ['Murder'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Dauthi Voidwalker: your own creature still goes to your graveyard',
    board({
      you: { bf: ['Dauthi Voidwalker', 'Grizzly Bears', 'Swamp*3'], hand: ['Murder'] },
    }),
  ),
  preset(
    "Dauthi Voidwalker: an opponent's token still dies",
    board({
      you: { bf: ['Dauthi Voidwalker', 'Swamp*3'], hand: ['Murder'] },
      opp: { bf: ['Goblin Token'] },
    }),
  ),
  preset(
    'Dauthi Voidwalker: a flashback spell gets no void counter',
    board({
      you: { bf: ['Dauthi Voidwalker'] },
      opp: { human: true, bf: ['Island*3'], gy: ['Think Twice'] },
      turn: 0,
    }),
  ),
  preset(
    "Dauthi Voidwalker: an opponent's sorcery gets a void counter",
    board({
      you: { bf: ['Dauthi Voidwalker'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lava Spike'] },
      turn: 0,
    }),
  ),
  preset(
    "Dauthi Voidwalker: Rest in Peace's exile wins",
    board({
      you: { bf: ['Dauthi Voidwalker', 'Swamp*3'], hand: ['Murder'] },
      opp: { bf: ['Rest in Peace', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Dauthi Voidwalker: playing the only void card',
    board({
      you: { bf: ['Dauthi Voidwalker', 'Swamp*3'], hand: ['Murder'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Dauthi Voidwalker: choosing among void cards',
    board({
      you: { bf: ['Dauthi Voidwalker', 'Swamp*6'], hand: ['Murder*2'] },
      opp: { bf: ['Grizzly Bears', 'Serra Angel'], exile: ['Hill Giant'] },
    }),
  ),
  preset(
    'Territorial Hellkite: a random opponent it must attack',
    board({
      you: { life: 20, bf: ['Territorial Hellkite'] },
      opp: [{ life: 40 }, { life: 20 }],
    }),
  ),
  preset(
    'Scourge of the Throne: attacking the most life adds a combat',
    board({
      you: { life: 20, bf: ['Scourge of the Throne'] },
      opp: [{ life: 40 }, { life: 20 }],
    }),
  ),
  preset(
    'Territorial Hellkite: the other opponent in the extra combat',
    board({
      you: { life: 20, bf: ['Territorial Hellkite', 'Scourge of the Throne'] },
      opp: [{ life: 40 }, { life: 20 }],
    }),
  ),
  preset(
    'Scourge of the Throne: no third combat',
    board({
      you: { life: 20, bf: ['Scourge of the Throne'] },
      opp: [{ life: 40 }, { life: 20 }],
    }),
  ),
  preset(
    "Scourge of the Throne: no extra combat if Bob isn't highest any more",
    board({
      you: { life: 38, bf: ['Scourge of the Throne', 'Plains*2'], hand: ['Revitalize'] },
      opp: [{ life: 40 }, { life: 20 }],
    }),
  ),
  preset(
    'Territorial Hellkite: taps itself with no one to choose',
    board({ you: { bf: ['Territorial Hellkite'] } }),
  ),
  preset(
    'Territorial Hellkite: an attack tax frees it',
    board({ you: { bf: ['Territorial Hellkite'] }, opp: [{ bf: ['Propaganda'] }, {}] }),
  ),
  preset(
    'Opportunistic Dragon: the stolen Human stays stolen',
    board({
      you: { bf: ['Mountain*4'], hand: ['Opportunistic Dragon'] },
      opp: { bf: ['Syr Konrad, the Grim', 'Sol Ring'] },
    }),
  ),
  preset(
    'Opportunistic Dragon: Konrad goes back when the Dragon dies',
    board({
      you: { bf: ['Mountain*4', 'Swamp*3'], hand: ['Opportunistic Dragon', 'Murder'] },
      opp: { bf: ['Syr Konrad, the Grim', 'Sol Ring'] },
    }),
  ),
  preset(
    'Opportunistic Dragon: Konrad pings for the next death',
    board({
      you: { bf: ['Grizzly Bears', 'Mountain*4', 'Swamp*6'], hand: ['Opportunistic Dragon', 'Murder*2'] },
      opp: { bf: ['Syr Konrad, the Grim', 'Sol Ring'] },
    }),
  ),
  preset(
    'Opportunistic Dragon: a blink ends the old steal at once',
    board({
      you: { bf: ['Mountain*4', 'Plains'], hand: ['Opportunistic Dragon', 'Cloudshift'] },
      opp: { bf: ['Syr Konrad, the Grim', 'Sol Ring'] },
    }),
  ),
  preset(
    'Opportunistic Dragon: you keep Konrad when the Dragon is stolen',
    board({
      you: { bf: ['Mountain*4'], hand: ['Opportunistic Dragon'] },
      opp: { human: true, bf: ['Syr Konrad, the Grim', 'Sol Ring', 'Mountain*3'], hand: ['Act of Treason'] },
    }),
  ),
  preset(
    'Opportunistic Dragon: killed before its trigger resolves',
    board({
      you: { bf: ['Mountain*4', 'Swamp*3'], hand: ['Opportunistic Dragon', 'Murder'] },
      opp: { bf: ['Syr Konrad, the Grim', 'Sol Ring'] },
    }),
  ),
  preset(
    "Chandra's Ignition: deathtouch and lifelink damage",
    board({
      you: { life: 20, bf: ['Vampire Nighthawk', 'Grizzly Bears', 'Mountain*5'], hand: ["Chandra's Ignition"] },
      opp: { life: 20, bf: ['Serra Angel', 'Craw Wurm'] },
    }),
  ),
  preset(
    "Chandra's Ignition: nothing if the creature is gone",
    board({
      you: { life: 20, bf: ['Vampire Nighthawk', 'Grizzly Bears', 'Mountain*5', 'Swamp*3'], hand: ["Chandra's Ignition", 'Murder'] },
      opp: { life: 20, bf: ['Serra Angel', 'Craw Wurm'] },
    }),
  ),
  preset(
    'Arachnogenesis: counts only creatures attacking you',
    board({
      you: { bf: ['Forest*3'], hand: ['Arachnogenesis'] },
      opp: [{ human: true, bf: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm'] }, {}],
      turn: 0,
      step: 'begin-combat',
    }),
  ),
  preset(
    'Arachnogenesis: Spiders still deal combat damage',
    board({
      you: { bf: ['Forest*3'], hand: ['Arachnogenesis'] },
      opp: { human: true, bf: ['Grizzly Bears', 'Hill Giant'] },
      turn: 0,
      step: 'begin-combat',
    }),
  ),
  preset(
    'Baloth Prime: enters tapped with six stun counters',
    board({ you: { bf: ['Forest*4'], hand: ['Baloth Prime'] } }),
  ),
  preset(
    'Baloth Prime: stun counters keep it tapped',
    board({ you: { bf: [{ name: 'Baloth Prime', tapped: true, counters: { stun: 1 } }] } }),
  ),
  preset(
    'Baloth Prime: sacrificing a land makes a Beast',
    board({ you: { bf: [{ name: 'Baloth Prime', tapped: true, counters: { stun: 6 } }, 'Forest*5'] } }),
  ),
  preset(
    'Pugnacious Hammerskull: a stun counter when attacking alone',
    board({ you: { bf: ['Pugnacious Hammerskull'] } }),
  ),
  preset(
    'Pugnacious Hammerskull: no counter beside another Dinosaur',
    board({ you: { bf: ['Pugnacious Hammerskull', 'Ancient Brontodon'] } }),
  ),
  preset(
    "Junk Winder: each token taps an opponent's permanent",
    board({
      you: { bf: ['Junk Winder', 'Plains*2'], hand: ['Raise the Alarm'] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant', 'Serra Angel'] },
    }),
  ),
  preset(
    'Neriv, Crackling Vanguard: one card per token name',
    board({
      you: {
        bf: [{ name: 'Neriv, Crackling Vanguard', commander: true }, 'Goblin Token*2', 'Treasure Token', '4/4 Angel Token', '4/4 Vigilant Angel Token'],
      },
      opp: { bf: ['Food Token'] },
    }),
  ),
  preset(
    'Neriv, Crackling Vanguard: playable the turn it attacked',
    board({
      you: {
        bf: [{ name: 'Neriv, Crackling Vanguard', commander: true }, 'Goblin Token*2', 'Treasure Token', '4/4 Angel Token', 'Mountain*3'],
        lib: ['Lightning Bolt', 'Shock', 'Mountain'],
      },
    }),
  ),
  preset(
    'Neriv, Crackling Vanguard: next turn, only after a commander attacks',
    board({
      you: {
        bf: [{ name: 'Neriv, Crackling Vanguard', commander: true }, 'Goblin Token*2', 'Treasure Token', '4/4 Angel Token', 'Mountain*3'],
        lib: ['Lightning Bolt', 'Shock', 'Mountain'],
      },
    }),
  ),
  preset(
    "Neriv, Crackling Vanguard: a non-commander Neriv doesn't count",
    board({
      you: {
        bf: ['Neriv, Crackling Vanguard', { name: 'Krenko, Mob Boss', commander: true }, 'Goblin Token*2', 'Treasure Token', 'Mountain*3'],
        lib: ['Lightning Bolt', 'Shock'],
      },
    }),
  ),
  preset(
    'Neriv, Crackling Vanguard: your commander attacking unlocks them',
    board({
      you: {
        bf: ['Neriv, Crackling Vanguard', { name: 'Krenko, Mob Boss', commander: true }, 'Goblin Token*2', 'Treasure Token', 'Mountain*3'],
        lib: ['Lightning Bolt', 'Shock'],
      },
    }),
  ),
  preset(
    'Living Death: creatures swap between graveyard and battlefield',
    board({
      you: { bf: ['Swamp*5', 'Hill Giant'], hand: ['Living Death'], gy: ['Grizzly Bears'] },
      opp: { bf: ['Serra Angel'], gy: ['Craw Wurm', 'Island'] },
    }),
  ),
  preset(
    'Living Death: a card Rest in Peace exiled stays exiled',
    board({
      you: { bf: ['Swamp*5', 'Hill Giant'], hand: ['Living Death'], gy: ['Grizzly Bears'] },
      opp: { bf: ['Serra Angel', 'Rest in Peace'], gy: ['Craw Wurm', 'Island'] },
    }),
  ),
  // --- Exiling from the top of a library (2026-10-03, animation) --------
  preset(
    'Reckless Impulse: exiled cards peel off the library',
    board({
      you: { bf: ['Mountain*2'], hand: ['Reckless Impulse'] },
    }),
  ),
  preset(
    'Mystic Forge: the peel covers the revealed top card',
    board({
      you: { bf: ['Mystic Forge'] },
    }),
  ),
  preset(
    'Bloodbraid Elf: a cascade\'s exiles read as one run',
    board({
      you: { bf: ['Mountain*2', 'Forest*2'], hand: ['Bloodbraid Elf'], lib: ['Forest', 'Mountain', 'Island', 'Plains', 'Divination'] },
    }),
  ),
  preset(
    'Outrageous Robbery: cards peel off an opponent\'s library',
    board({
      you: { bf: ['Swamp*2', 'Mountain*3'], hand: ['Outrageous Robbery'] },
    }),
  ),
  preset(
    'Watcher for Tomorrow: the hidden card peels off the library',
    board({
      you: { bf: ['Island*2'], hand: ['Watcher for Tomorrow'] },
    }),
  ),
  preset(
    'Ulamog, the Ceaseless Hunger: twenty cards exiled from Bob\'s library',
    board({
      you: { bf: ['Ulamog, the Ceaseless Hunger'] },
    }),
  ),
  preset(
    'Pako, Arcane Retriever: every library\'s top card peels at once',
    board({
      you: { bf: ['Pako, Arcane Retriever'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Reckless Impulse: with Reduce motion on, cards fade in place',
    board({
      you: { bf: ['Mountain*2'], hand: ['Reckless Impulse'] },
    }),
  ),
  preset(
    'Tribute to the World Tree: new Warriors join one tile',
    board({
      you: { bf: ['Warrior Token*10', 'Tribute to the World Tree', 'Plains*4'], hand: ['Secure the Wastes'] },
    }),
  ),
  preset(
    'Tribute to the World Tree: ten new Warriors end on one tile',
    board({
      you: { bf: ['Tribute to the World Tree', 'Plains*11'], hand: ['Secure the Wastes'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Basri\'s Solidarity: one counter per token, counted per token',
    board({
      you: { bf: ['Warrior Token*10', 'Simic Ascendancy', 'Plains*2'], hand: ["Basri's Solidarity"] },
    }),
  ),
  preset(
    'Thalisse, Reverent Medium: one Spirit per token made this turn',
    board({
      you: { bf: ['Thalisse, Reverent Medium', 'Plains*4'], hand: ['Secure the Wastes'] },
    }),
  ),
  preset(
    'Trostani: populate offers only your creature tokens',
    board({
      you: { bf: ["Trostani, Selesnya's Voice", 'Elephant Token', 'Soldier Token', 'Forest*2', 'Plains*2'] },
      opp: { bf: ['Goblin Token'] },
    }),
  ),
  preset(
    'Trostani: populate with one kind of token asks nothing',
    board({
      you: { bf: ["Trostani, Selesnya's Voice", 'Soldier Token*2', 'Forest*2', 'Plains*2'] },
    }),
  ),
  preset(
    'Trostani: gain life equal to an entering creature\'s toughness',
    board({
      you: { bf: ["Trostani, Selesnya's Voice", 'Forest*2'], hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Saruman: amass asks which Army gets the counters',
    board({
      you: {
        bf: ['Saruman, the White Hand', { name: 'Army Token', counters: { '+1/+1': 1 } }, 'Changeling Outcast', 'Island*3'],
        hand: ['Divination'],
      },
    }),
  ),
  preset(
    'Saruman: with one Army, amass asks nothing',
    board({
      you: { bf: ['Saruman, the White Hand', { name: 'Army Token', counters: { '+1/+1': 1 } }, 'Island*3'], hand: ['Divination'] },
    }),
  ),
  preset(
    'Saruman: a creature spell doesn\'t amass',
    board({
      you: { bf: ['Saruman, the White Hand', { name: 'Army Token', counters: { '+1/+1': 1 } }, 'Forest*2'], hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Saruman: your Orc Army has ward {2}',
    board({
      you: { bf: ['Saruman, the White Hand', { name: 'Army Token', counters: { '+1/+1': 1 } }] },
      opp: { human: true, bf: ['Mountain*3'], hand: ['Shock'] },
      turn: 0,
    }),
  ),
  preset(
    'Wick: a Rat entering grows the Snail you pick',
    board({
      you: { bf: ['Wick, the Whorled Mind', 'Snail Token', { name: 'Snail Token', counters: { '+1/+1': 1 } }, 'Swamp'], hand: ['Muck Rats'] },
    }),
  ),
  preset(
    'Wick: a Rat entering with no Snail makes one',
    board({
      you: { bf: ['Wick, the Whorled Mind', 'Swamp'], hand: ['Muck Rats'] },
    }),
  ),
  preset(
    'Wick: sacrificing a 3-power Snail',
    board({
      you: { bf: ['Wick, the Whorled Mind', { name: 'Snail Token', counters: { '+1/+1': 2 } }, 'Island', 'Swamp', 'Mountain'] },
    }),
  ),
  preset(
    'Breena: an attack on the healthier opponent',
    board({
      you: { bf: ['Breena, the Demagogue', 'Hill Giant'] },
      opp: [{ human: true, life: 10, bf: ['Grizzly Bears'] }, { life: 20 }],
      turn: 0,
    }),
  ),
  preset(
    'Breena: no trigger when the attacked player has less life',
    board({
      you: { bf: ['Breena, the Demagogue', 'Hill Giant'] },
      opp: [{ human: true, life: 20, bf: ['Grizzly Bears'] }, { life: 10 }],
      turn: 0,
    }),
  ),
  preset(
    'Abdel Adrian: exile any number of your other nonland permanents',
    board({
      you: { bf: ['Sol Ring', 'Grizzly Bears', 'Plains*5'], hand: ["Abdel Adrian, Gorion's Ward"] },
    }),
  ),
  preset(
    'Abdel Adrian: exiled cards return when he leaves',
    board({
      you: { bf: ['Sol Ring', 'Grizzly Bears', 'Plains*5', 'Swamp*2'], hand: ["Abdel Adrian, Gorion's Ward", 'Doom Blade'] },
    }),
  ),
  preset(
    'Abdel Adrian: an exiled token never returns',
    board({
      you: { bf: ['Elephant Token', 'Plains*5', 'Swamp*2'], hand: ["Abdel Adrian, Gorion's Ward", 'Doom Blade'] },
    }),
  ),
  preset(
    'Ziatora: sacrificing a creature at your end step',
    board({
      you: { bf: ['Ziatora, the Incinerator', { name: 'Grizzly Bears', counters: { '+1/+1': 3 } }] },
      step: 'postcombat-main',
    }),
  ),
  preset(
    'Ziatora: not asked when it\'s your only creature',
    board({
      you: { bf: ['Ziatora, the Incinerator'] },
      step: 'postcombat-main',
    }),
  ),
  preset(
    'Felothar: sacrifice a nonland permanent for counters',
    board({
      you: { bf: ['Sol Ring', 'Grizzly Bears', 'Plains*2', 'Swamp*2', 'Forest*2'], hand: ['Felothar, Dawn of the Abzan'] },
    }),
  ),
  preset(
    'Caesar: sacrifice first, then choose two modes',
    board({
      you: { bf: ["Caesar, Legion's Emperor", 'Grizzly Bears', 'Mountain*5'] },
    }),
  ),
  preset(
    'Caesar: the new Soldiers attack and count for the damage',
    board({
      you: { bf: ["Caesar, Legion's Emperor", 'Grizzly Bears', 'Mountain*5'] },
    }),
  ),
  preset(
    'Caesar: with two opponents, the damage mode asks for a target',
    board({
      you: { bf: ["Caesar, Legion's Emperor", 'Grizzly Bears', 'Mountain*5'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Iron Man: sacrificing Sol Ring finds a 2-mana artifact',
    board({
      you: { bf: ['Iron Man, Titan of Innovation', 'Sol Ring'], lib: ['Grizzly Bears', 'Mind Stone', 'Forest'] },
    }),
  ),
  preset(
    'Iron Man: sacrificing the new Treasure',
    board({
      you: { bf: ['Iron Man, Titan of Innovation'], lib: ['Sol Ring', 'Mind Stone'] },
    }),
  ),
  preset(
    'Iron Man: declining the sacrifice',
    board({
      you: { bf: ['Iron Man, Titan of Innovation', 'Sol Ring'], lib: ['Grizzly Bears', 'Mind Stone', 'Forest'] },
    }),
  ),
  preset(
    'Eddie Brock: returns only a creature of mana value 1 or less',
    board({
      you: { bf: ['Swamp*2', 'Mountain'], hand: ['Eddie Brock'], gy: ['Llanowar Elves', 'Hill Giant'] },
    }),
  ),
  preset(
    'Eddie Brock: transforming into Venom',
    board({
      you: { bf: ['Eddie Brock', 'Swamp*2', 'Mountain*2', 'Forest*2'] },
    }),
  ),
  preset(
    'Venom: sacrificing Hill Giant draws four',
    board({
      you: { bf: ['Eddie Brock', 'Hill Giant', 'Swamp*2', 'Mountain*2', 'Forest*2'], hand: ['Grizzly Bears', 'Craw Wurm'] },
    }),
  ),
  preset(
    'Yuma: costs {1} less per land in your graveyard',
    board({
      you: { bf: ['Desert of the True', 'Mountain', 'Forest*2', 'Plains'], hand: ['Yuma, Proud Protector'], gy: ['Forest', 'Plains', 'Island'] },
    }),
  ),
  preset(
    'Yuma: sacrificing a Desert draws and makes a Plant',
    board({
      you: { bf: ['Desert of the True', 'Mountain', 'Forest*2', 'Plains'], hand: ['Yuma, Proud Protector'], gy: ['Forest', 'Plains', 'Island'] },
    }),
  ),
  preset(
    'Yuma: a milled Desert makes a Plant',
    board({
      you: { bf: ['Yuma, Proud Protector', 'Island'], hand: ['Thought Scour'], lib: ['Desert of the True', 'Forest'] },
    }),
  ),
  preset(
    'Yuma: a discarded Desert makes a Plant',
    board({
      you: { bf: ['Yuma, Proud Protector', 'Plains*2'], hand: ['Desert of the True'] },
    }),
  ),
  preset(
    'Bloodbraid Elf: cascade offers Kolaghan\'s Command\'s full cast',
    board({
      you: { bf: ['Mountain*2', 'Forest*2', 'Swamp'], hand: ['Bloodbraid Elf'], lib: ['Forest', "Kolaghan's Command"] },
      opp: { bf: ['Sol Ring', 'Grizzly Bears'], hand: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Bloodbraid Elf: cascade offers Orim\'s Chant kicked or not',
    board({
      you: { bf: ['Mountain*2', 'Forest*2', 'Plains'], hand: ['Bloodbraid Elf'], lib: ["Orim's Chant"] },
    }),
  ),
  preset(
    'Bloodbraid Elf: a card that can\'t be cast isn\'t offered',
    board({
      you: { bf: ['Mountain*2', 'Forest*2'], hand: ['Bloodbraid Elf'], lib: ['Murder'] },
    }),
  ),
  preset(
    'Rift Bolt: cast free from suspend',
    board({
      you: { bf: ['Mountain*2'], hand: ['Rift Bolt'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Rift Bolt: declining the suspend cast',
    board({
      you: { bf: ['Mountain*2'], hand: ['Rift Bolt'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Maelstrom Wanderer: two cascades, one after the other',
    board({
      you: { bf: ['Forest*3', 'Island*3', 'Mountain*3'], hand: ['Maelstrom Wanderer'], lib: ['Opt', 'Lightning Bolt', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'The First Sliver: Sliver spells cascade',
    board({
      you: { bf: ['The First Sliver', 'Forest*2'], hand: ['Metallic Sliver'], lib: ['Memnite'] },
    }),
  ),
  preset(
    'The First Sliver: a non-Sliver spell doesn\'t cascade',
    board({
      you: { bf: ['The First Sliver', 'Forest*2'], hand: ['Grizzly Bears'], lib: ['Memnite'] },
    }),
  ),
  preset(
    'Imoti: a spell of mana value 6 or more cascades',
    board({
      you: { bf: ['Imoti, Celebrant of Bounty', 'Forest*4', 'Island*4'], hand: ['Craw Wurm'], lib: ['Llanowar Elves'] },
    }),
  ),
  preset(
    'Imoti: a smaller spell doesn\'t cascade',
    board({
      you: { bf: ['Imoti, Celebrant of Bounty', 'Forest*4', 'Island*4'], hand: ['Grizzly Bears'], lib: ['Llanowar Elves'] },
    }),
  ),
  preset(
    'Zhulodok: a colorless 7+ spell from hand cascades twice',
    board({
      you: { bf: ['Zhulodok, Void Gorger', 'Wastes*10'], hand: ['Ulamog, the Ceaseless Hunger'], lib: ['Grizzly Bears', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Yidris: spells cast after combat damage gain cascade',
    board({
      you: { bf: ['Yidris, Maelstrom Wielder', 'Forest*2'], hand: ['Grizzly Bears'], lib: ['Llanowar Elves'] },
    }),
  ),
  preset(
    'Yidris: cascade stays after Yidris leaves',
    board({
      you: { bf: ['Yidris, Maelstrom Wielder', 'Island', 'Forest*2'], hand: ['Unsummon', 'Grizzly Bears'], lib: ['Memnite', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Yidris: no cascade next turn',
    board({
      you: { bf: ['Yidris, Maelstrom Wielder', 'Forest*2'], hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Jodah: a legendary spell from hand finds a lesser legend',
    board({
      you: {
        bf: ['Jodah, the Unifier', 'Mountain*2', 'Plains*2'],
        hand: ['Krenko, Mob Boss'],
        lib: ['Forest', 'Mountain', 'Grizzly Bears', 'Isamaru, Hound of Konda', 'Island'],
      },
    }),
  ),
  preset(
    'Jodah: a declined card stays in exile',
    board({
      you: {
        bf: ['Jodah, the Unifier', 'Mountain*2', 'Plains*2'],
        hand: ['Krenko, Mob Boss'],
        lib: ['Forest', 'Mountain', 'Grizzly Bears', 'Isamaru, Hound of Konda', 'Island'],
      },
    }),
  ),
  preset(
    'Jodah: a nonlegendary spell doesn\'t trigger',
    board({
      you: { bf: ['Jodah, the Unifier', 'Forest*2'], hand: ['Grizzly Bears'], lib: ['Isamaru, Hound of Konda'] },
    }),
  ),
  preset(
    'Jodah: legendary creatures get +X/+X',
    board({
      you: { bf: ['Jodah, the Unifier', 'Isamaru, Hound of Konda'] },
    }),
  ),
  preset(
    'Zenith Festival: harmonize offers only your untapped creature',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant', { name: 'Craw Wurm', tapped: true }], gy: ['Zenith Festival'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Zenith Festival: harmonize tapping Hill Giant at X = 4',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant'], gy: ['Zenith Festival'] },
    }),
  ),
  preset(
    'Nature\'s Rhythm: harmonize searches for mana value X or less',
    board({
      you: { bf: ['Forest*7', 'Hill Giant'], gy: ["Nature's Rhythm"], lib: ['Craw Wurm', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Star Athlete: blitzed, it attacks and is sacrificed at end step',
    board({
      you: { bf: ['Mountain*4'], hand: ['Star Athlete'] },
    }),
  ),
  preset(
    'Star Athlete: the opponent sacrifices the target',
    board({
      you: { bf: ['Mountain*4'], hand: ['Star Athlete'] },
      opp: { human: true, bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Star Athlete: the opponent keeps the target',
    board({
      you: { bf: ['Mountain*4'], hand: ['Star Athlete'] },
      opp: { human: true, bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Star Athlete: cast normally, it has no haste and stays',
    board({
      you: { bf: ['Mountain*3'], hand: ['Star Athlete'] },
    }),
  ),
  preset(
    'Jaxis: copying another creature',
    board({
      you: { bf: ['Jaxis, the Troublemaker', 'Hill Giant', 'Mountain'], hand: ['Forest'] },
    }),
  ),
  preset(
    'Jaxis: blitz from the command zone',
    board({
      you: { cmd: ['Jaxis, the Troublemaker'], bf: ['Mountain*4'] },
    }),
  ),
  preset(
    'Henzie: only a creature of mana value 4+ gets blitz',
    board({
      you: { bf: ['Henzie "Toolbox" Torre', 'Forest*4', 'Mountain*4'], hand: ['Craw Wurm', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Henzie: blitz costs {1} less per commander cast',
    board({
      you: { cmd: ['Krenko, Mob Boss'], bf: ['Henzie "Toolbox" Torre', 'Forest*4', 'Mountain*4', 'Swamp*2'], hand: ['Craw Wurm'] },
    }),
  ),
  preset(
    'Henzie: a blitzed creature',
    board({
      you: { bf: ['Henzie "Toolbox" Torre', 'Forest*4', 'Mountain*2'], hand: ['Craw Wurm'] },
    }),
  ),
  preset(
    'Curse of Opulence: enchanting a player',
    board({
      you: { bf: ['Mountain'], hand: ['Curse of Opulence'] },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Curse of Opulence: attacking the cursed player makes Gold',
    board({
      you: { bf: ['Mountain'], hand: ['Curse of Opulence'] },
      opp: [{ human: true, bf: ['Grizzly Bears*2'] }, {}],
    }),
  ),
  preset(
    'Gold token: sacrifice for mana',
    board({
      you: { bf: ['Gold Token'], hand: ['Opt'] },
    }),
  ),
  preset(
    'Curse of Opulence: attacking someone else doesn\'t trigger',
    board({
      you: { bf: ['Mountain'], hand: ['Curse of Opulence'] },
      opp: [{ human: true, bf: ['Grizzly Bears*2'] }, {}],
    }),
  ),
  preset(
    'Curse of Opulence: attacking only a planeswalker doesn\'t trigger',
    board({
      you: { bf: ['Mountain'], hand: ['Curse of Opulence'] },
      opp: [{ human: true, bf: ['Grizzly Bears*2'] }, { bf: ['Ajani, Caller of the Pride'] }],
    }),
  ),
  preset(
    'Curse of Verbosity: attacking the cursed player draws',
    board({
      you: { bf: ['Island*3'], hand: ['Curse of Verbosity'] },
      opp: [{ human: true, bf: ['Grizzly Bears*2'] }, {}],
    }),
  ),
  preset(
    'Curse of Bounty: attacking the cursed player untaps',
    board({
      you: { bf: ['Forest*2', { name: 'Mind Stone', tapped: true }], hand: ['Curse of Bounty'] },
      opp: [{ human: true, bf: ['Grizzly Bears*2'] }, {}],
    }),
  ),
  preset(
    'Curse of Disturbance: attacking the cursed player makes Zombies',
    board({
      you: { bf: ['Swamp*3'], hand: ['Curse of Disturbance'] },
      opp: [{ human: true, bf: ['Grizzly Bears*2'] }, {}],
    }),
  ),
  preset(
    'Trespasser\'s Curse: a creature entering under Bob drains him',
    board({
      you: { bf: ['Swamp*2'], hand: ["Trespasser's Curse"] },
      opp: { human: true, bf: ['Forest*2'], hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Trespasser\'s Curse: your own creature does nothing',
    board({
      you: { bf: ['Swamp*2', 'Forest*2'], hand: ["Trespasser's Curse", 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Trespasser\'s Curse: Bob\'s noncreature permanent does nothing',
    board({
      you: { bf: ['Swamp*2'], hand: ["Trespasser's Curse"] },
      opp: { human: true, bf: ['Forest*2'], hand: ['Mind Stone'] },
    }),
  ),
  preset(
    'Archon of Falling Stars: a returned Curse asks for a player',
    board({
      you: { bf: ['Archon of Falling Stars', 'Swamp*3'], hand: ['Murder'], gy: ['Curse of Verbosity'] },
    }),
  ),
  preset(
    'Transforming Flourish: demonstrate puts two copies on the stack',
    board({
      you: { bf: ['Mountain*3', 'Runeclaw Bear'], hand: ['Transforming Flourish'], lib: ['Forest', 'Hill Giant'] },
      opp: [{ human: true, bf: ['Grizzly Bears'], lib: ['Forest', 'Lightning Bolt'] }, { bf: ['Hill Giant'], lib: ['Swamp', 'Grizzly Bears'] }],
    }),
  ),
  preset(
    'Transforming Flourish: each copy resolves for its own target',
    board({
      you: { bf: ['Mountain*3', 'Runeclaw Bear'], hand: ['Transforming Flourish'], lib: ['Forest', 'Hill Giant'] },
      opp: [{ human: true, bf: ['Grizzly Bears'], lib: ['Forest', 'Lightning Bolt'] }, { bf: ['Hill Giant'], lib: ['Swamp', 'Grizzly Bears'] }],
    }),
  ),
  preset(
    'Transforming Flourish: declining demonstrate makes no copies',
    board({
      you: { bf: ['Mountain*3'], hand: ['Transforming Flourish'] },
      opp: { bf: ['Grizzly Bears'], lib: ['Forest', 'Lightning Bolt'] },
    }),
  ),
  preset(
    'Creative Technique: revealed lands go to the bottom',
    board({
      you: { bf: ['Mountain*5'], hand: ['Creative Technique'], lib: ['Forest', 'Mountain', 'Hill Giant'] },
    }),
  ),
  preset(
    'Slaughter the Strong: picking creatures under the power cap',
    board({
      you: { bf: ['Plains*3', 'Hill Giant', 'Grizzly Bears', 'Llanowar Elves'], hand: ['Slaughter the Strong'] },
    }),
  ),
  preset(
    'Slaughter the Strong: each player chooses in turn',
    board({
      you: { bf: ['Plains*3', 'Hill Giant', 'Grizzly Bears', 'Llanowar Elves'], hand: ['Slaughter the Strong'] },
      opp: [{ human: true, bf: ['Serra Angel', 'Craw Wurm'] }, { bf: ['Shivan Dragon', 'Grizzly Bears*2'] }],
    }),
  ),
  preset(
    'Shadrix Silverquill: choose exactly two modes',
    board({
      you: { bf: ['Shadrix Silverquill', 'Grizzly Bears'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Shadrix Silverquill: "Choose none" removes the trigger',
    board({
      you: { bf: ['Shadrix Silverquill', 'Grizzly Bears'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Shadrix Silverquill: the two modes target different players',
    board({
      you: { bf: ['Shadrix Silverquill', 'Grizzly Bears'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Shadrix Silverquill: counters only on the chosen player\'s creatures',
    board({
      you: { bf: ['Shadrix Silverquill', 'Grizzly Bears'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Leyline Tyrant: red mana stays in your pool',
    board({
      you: { bf: ['Leyline Tyrant', 'Mountain*4', 'Forest*2'] },
    }),
  ),
  preset(
    'Leyline Tyrant: paying red mana as it dies',
    board({
      you: { bf: ['Leyline Tyrant', 'Mountain*4', 'Forest*2', 'Swamp*2'], hand: ['Murder'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Life from the Loam: dredge is offered before each draw',
    board({
      you: { bf: ['Island*3'], hand: ['Divination'], gy: ['Life from the Loam'] },
    }),
  ),
  preset(
    'Life from the Loam: no dredge with under three cards in library',
    board({
      you: { bf: ['Island*3'], hand: ['Divination'], gy: ['Life from the Loam'], lib: ['Island*2'] },
      opp: { lib: ['Mountain*40'] },
      fill: 0,
    }),
  ),
  preset(
    'Life from the Loam: dredge is offered at your draw step',
    board({
      you: { gy: ['Life from the Loam'] },
      step: 'upkeep',
    }),
  ),
  preset(
    'Deadpool: the exchange is asked as he enters',
    board({
      you: { bf: ['Swamp*2', 'Mountain*2', 'Soul Warden'], hand: ['Deadpool, Trading Card'] },
      opp: { bf: ['Serra Angel', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Deadpool: exchanging text boxes with Serra Angel',
    board({
      you: { bf: ['Swamp*2', 'Mountain*2'], hand: ['Deadpool, Trading Card'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Lifelink: you order Leyline of Hope and Rhox Faithmender',
    board({
      you: { bf: ['Leyline of Hope', 'Rhox Faithmender', 'Vampire Nighthawk'] },
    }),
  ),
  preset(
    'Mana Leak: pay its {3} with the lands you pick',
    board({
      you: { bf: ['Forest*2', 'Island*2', 'Plains*3', 'Swamp'], hand: ['Grizzly Bears', 'Mana Leak'] },
    }),
  ),
  preset(
    'Forgotten Ancient: how many counters to move is one number',
    board({
      you: { bf: [{ name: 'Forgotten Ancient', counters: { '+1/+1': 16 } }, 'Grizzly Bears', 'Hill Giant'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Vizier of the Menagerie: cast the morph on top of your library face down',
    board({
      you: { bf: ['Vizier of the Menagerie', 'Plains*3'], lib: ['Exalted Angel'] },
    }),
  ),
  preset(
    'Fastbond: three lands in one turn, 1 damage for each after the first',
    board({
      you: { bf: ['Fastbond'], hand: ['Forest*3'] },
    }),
  ),
  preset(
    'Exchange of Words: Serra Angel and Grizzly Bears swap text boxes',
    board({
      you: { bf: ['Island*3', 'Grizzly Bears'], hand: ['Exchange of Words'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Exchange of Words: the swap ends when it leaves',
    board({
      you: { bf: ['Island*3', 'Plains*2', 'Grizzly Bears'], hand: ['Exchange of Words', 'Disenchant'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Deadpool: Bob loses life at his upkeep',
    board({
      you: { bf: ['Swamp*2', 'Mountain*2'], hand: ['Deadpool, Trading Card'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Deadpool: Bob sacrifices the Angel to make you draw',
    board({
      you: { bf: ['Swamp*2', 'Mountain*2'], hand: ['Deadpool, Trading Card'] },
      opp: { human: true, bf: ['Serra Angel', 'Island*3'] },
    }),
  ),
  preset(
    'Reality Shift: your manifested creature, from your seat',
    board({
      you: { bf: ['Island*2', 'Grizzly Bears'], hand: ['Reality Shift'], lib: ['Elvish Visionary'] },
    }),
  ),
  preset(
    'Reality Shift: an opponent\'s manifest hides its name',
    board({
      you: { bf: ['Island*2'], hand: ['Reality Shift'] },
      opp: { bf: ['Grizzly Bears'], lib: ['Elvish Visionary'] },
    }),
  ),
  preset(
    'Reality Shift: turning a manifested creature face up',
    board({
      you: { bf: ['Island*2', 'Forest*2', 'Grizzly Bears'], hand: ['Reality Shift'], lib: ['Elvish Visionary'] },
    }),
  ),
  preset(
    'Reality Shift: a face-down creature is revealed as it dies',
    board({
      you: { bf: ['Island*2', 'Swamp*3', 'Grizzly Bears'], hand: ['Reality Shift', 'Murder'], lib: ['Elvish Visionary'] },
    }),
  ),
  preset(
    'Reality Shift: a face-down land can\'t be turned face up',
    board({
      you: { bf: ['Island*2', 'Forest*2', 'Grizzly Bears'], hand: ['Reality Shift'], lib: ['Forest'] },
    }),
  ),
  preset(
    'Ob Nixilis Reignited: Bob\'s emblem hurts him when he draws',
    board({
      you: { bf: [{ name: 'Ob Nixilis Reignited', counters: { loyalty: 8 } }] },
    }),
  ),
  preset(
    'Ob Nixilis Reignited: Bob loses life when you draw',
    board({
      you: { bf: [{ name: 'Ob Nixilis Reignited', counters: { loyalty: 8 } }, 'Island*3'], hand: ['Divination'] },
    }),
  ),
  preset(
    'Koth: the emblem deals 4 when a Mountain enters',
    board({
      you: { bf: [{ name: 'Koth, Fire of Resistance', counters: { loyalty: 7 } }], hand: ['Mountain'] },
    }),
  ),
  preset(
    'Liliana: Zombies castable from your graveyard',
    board({
      you: { bf: ['Liliana, Untouched by Death', 'Swamp*4'], gy: ['Diregraf Ghoul', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Liliana: a Zombie that reaches the graveyard later is castable too',
    board({
      you: { bf: ['Liliana, Untouched by Death', 'Swamp*4'], hand: ['Diregraf Ghoul', 'Village Rites'] },
    }),
  ),
  preset(
    'Liliana: the permission ends with the turn',
    board({
      you: { bf: ['Liliana, Untouched by Death', 'Swamp*4'], gy: ['Diregraf Ghoul'] },
    }),
  ),
  preset(
    'Cultivator\'s Caravan: crew counts total power',
    board({
      you: { bf: ["Cultivator's Caravan", 'Grizzly Bears', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Smuggler\'s Copter: a summoning-sick creature can crew',
    board({
      you: { bf: ["Smuggler's Copter", { name: 'Hill Giant', sick: true }], lib: ['Island*3'] },
    }),
  ),
  preset(
    'Kotori: Vehicles get crew 2',
    board({
      you: { bf: ["Smuggler's Copter", "Cultivator's Caravan", 'Kotori, Pilot Prodigy', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Smuggler\'s Copter: a crewed Vehicle reverts next turn',
    board({
      you: { bf: ["Smuggler's Copter", 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Claim the Precious: choosing a Ring-bearer',
    board({
      you: { bf: ['Grizzly Bears', 'Hill Giant', 'Swamp*3'], hand: ['Claim the Precious'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Birthday Escape: a second temptation moves the Ring',
    board({
      you: { bf: ['Grizzly Bears', 'Hill Giant', 'Swamp*3', 'Island'], hand: ['Claim the Precious', 'Birthday Escape'], lib: ['Island*4'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'The Ring: a twice-tempted Ring-bearer loots as it attacks',
    board({
      you: { bf: ['Grizzly Bears', 'Swamp*3', 'Island'], hand: ['Claim the Precious', 'Birthday Escape'], lib: ['Island*4'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'The Ring: no blocks from greater power',
    board({
      you: { bf: ['Grizzly Bears', 'Swamp*3'], hand: ['Claim the Precious'] },
      opp: { human: true, bf: ['Serra Angel', 'Llanowar Elves', 'Hill Giant'] },
    }),
  ),
  preset(
    'Clown Car: rolling four dice',
    board({
      you: { bf: ['Wastes*4'], hand: ['Clown Car'] },
    }),
  ),
  preset(
    'Brazen Dwarf: one damage for the whole roll',
    board({
      you: { bf: ['Brazen Dwarf', 'Wastes*4'], hand: ['Clown Car'] },
    }),
  ),
  preset(
    'Hoarding Ogre: Treasures by the d20 table',
    board({
      you: { bf: ['Hoarding Ogre'] },
    }),
  ),
  preset(
    'Ancient Copper Dragon: Treasures equal to the d20',
    board({
      you: { bf: ['Ancient Copper Dragon'] },
    }),
  ),
  preset(
    'Clown Car: with Reduce motion on, dice appear in place',
    board({
      you: { bf: ['Wastes*2'], hand: ['Clown Car'] },
    }),
  ),
  preset(
    'Isochron Scepter: each activation casts a free Bolt',
    board({
      you: { bf: ['Island*2', 'Wastes*2'], hand: ['Isochron Scepter', 'Lightning Bolt'] },
    }),
  ),
  preset(
    'Mnemonic Deluge: three copies, one declined',
    board({
      you: { bf: ['Island*9'], hand: ['Mnemonic Deluge'], lib: ['Island*6'] },
      opp: { gy: ['Divination'] },
    }),
  ),
  preset(
    'Narset: a copy of Sol Ring becomes a token',
    board({
      you: { bf: ['Narset, Enlightened Exile'] },
      opp: { gy: ['Sol Ring'] },
    }),
  ),
  preset(
    'Ninja of the Deep Hours: no ninjutsu before blockers',
    board({
      you: { bf: ['Grizzly Bears', 'Island*2'], hand: ['Ninja of the Deep Hours'] },
    }),
  ),
  preset(
    'Ninja of the Deep Hours: only an unblocked attacker returns',
    board({
      you: { bf: ['Grizzly Bears', 'Llanowar Elves', 'Island*2'], hand: ['Ninja of the Deep Hours'] },
      opp: { human: true, bf: ['Drift of Phantasms'] },
    }),
  ),
  preset(
    'Ninja of the Deep Hours: two unblocked attackers, you choose',
    board({
      you: { bf: ['Grizzly Bears', 'Llanowar Elves', 'Island*2'], hand: ['Ninja of the Deep Hours'] },
    }),
  ),
  preset(
    'Yuriko: commander ninjutsu from the command zone',
    board({
      you: { bf: ['Grizzly Bears', 'Island', 'Swamp'], cmd: ["Yuriko, the Tiger's Shadow"], lib: ['Hill Giant', 'Island*4'] },
    }),
  ),
  preset(
    'Unholy Annex: a locked Room on the board',
    board({
      you: { bf: ['Unholy Annex // Ritual Chamber', 'Swamp*3'] },
    }),
  ),
  preset(
    'Unholy Annex: unlocking a door',
    board({
      you: { bf: ['Unholy Annex // Ritual Chamber', 'Swamp*3'] },
    }),
  ),
  preset(
    'Unholy Annex: no unlocking during combat',
    board({
      you: { bf: ['Unholy Annex // Ritual Chamber', 'Grizzly Bears', 'Swamp*3'] },
    }),
  ),
  preset(
    'Bottomless Pool: two ways to cast a Room',
    board({
      you: { bf: ['Island*5'], hand: ['Bottomless Pool // Locker Room'] },
    }),
  ),
  preset(
    'Bottomless Pool: its unlock trigger fires as it enters',
    board({
      you: { bf: ['Island'], hand: ['Bottomless Pool // Locker Room'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Ritual Chamber: unlocking makes a Demon',
    board({
      you: { bf: ['Unholy Annex // Ritual Chamber', 'Swamp*5'] },
    }),
  ),
  preset(
    'Misty Salon: the Spirit counts every unlocked door among your Rooms',
    board({
      you: { bf: ['Smoky Lounge // Misty Salon', 'Unholy Annex // Ritual Chamber', 'Mountain*3', 'Island*4'] },
    }),
  ),
  preset(
    'Unholy Annex: without a Demon it costs you life',
    board({
      you: { bf: ['Unholy Annex // Ritual Chamber', 'Swamp*3'] },
    }),
  ),
  preset(
    'Unholy Annex: with a Demon it drains',
    board({
      you: { bf: ['Unholy Annex // Ritual Chamber', 'Swamp*8'] },
    }),
  ),
  preset(
    'Paladin Class: starts at level 1',
    board({
      you: { bf: ['Paladin Class', 'Grizzly Bears', 'Llanowar Elves', 'Plains*8'] },
    }),
  ),
  preset(
    'Paladin Class: gaining level 2',
    board({
      you: { bf: ['Paladin Class', 'Grizzly Bears', 'Llanowar Elves', 'Plains*3'] },
    }),
  ),
  preset(
    'Paladin Class: no levelling during combat',
    board({
      you: { bf: ['Paladin Class', 'Grizzly Bears', 'Plains*3'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Paladin Class: level 3\'s attack trigger',
    board({
      you: { bf: ['Paladin Class', 'Grizzly Bears', 'Llanowar Elves', 'Plains*8'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  // --- Morph, disguise and manifest dread (2026-10-10) --------
  preset(
    'Den Protector: cast face up or face down',
    board({
      you: { bf: ['Forest*3'], hand: ['Den Protector'] },
    }),
  ),
  preset(
    "Den Protector: a face-down card's name is hidden from Bob",
    board({
      you: { bf: ['Forest*3'], hand: ['Den Protector'] },
      opp: { bf: ['Hill Giant'], human: true },
    }),
  ),
  preset(
    'Trail of Mystery: a face-down creature finds a basic land',
    board({
      you: { bf: ['Trail of Mystery', 'Forest*3'], hand: ['Den Protector'], lib: ['Forest', 'Island*6'] },
    }),
  ),
  preset(
    'Den Protector: turned face up only for its megamorph cost',
    board({
      you: { bf: ['Forest*5'], hand: ['Den Protector'] },
    }),
  ),
  preset(
    'Den Protector: turned face up with Trail of Mystery',
    board({
      you: { bf: ['Trail of Mystery', 'Forest*5'], hand: ['Den Protector'], gy: ['Grizzly Bears'], lib: ['Forest', 'Island*6'] },
    }),
  ),
  preset(
    'Arno Dorian: face down with disguise shows ward {2}',
    board({
      you: { bf: ['Swamp', 'Mountain*2'], hand: ['Arno Dorian'] },
    }),
  ),
  preset(
    'Arno Dorian: turned face up for its disguise cost',
    board({
      you: { bf: ['Swamp*2', 'Mountain*3'], hand: ['Arno Dorian'] },
    }),
  ),
  preset(
    'Unwanted Remake: the creature\'s controller manifests dread',
    board({
      you: { bf: ['Plains'], hand: ['Unwanted Remake'] },
      opp: { bf: ['Hill Giant'], lib: ['Craw Wurm', 'Hill Giant', 'Island*4'] },
    }),
  ),
  preset(
    'They Came from the Pipes: manifest dread twice',
    board({
      you: {
        bf: ['Island*5'],
        hand: ['They Came from the Pipes'],
        lib: ['Craw Wurm', 'Hill Giant', 'Grizzly Bears', 'Centaur Courser', 'Island*4'],
      },
    }),
  ),
  preset(
    'Way of the Pyromancer: a Jace token, and +1: Add {R} for planeswalkers',
    board({
      you: { bf: ['Chandra, Torch of Defiance', 'Mountain*2'], hand: ['Way of the Pyromancer'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Way of the Pyromancer: the granted +1: Add {R} uses the stack',
    board({
      you: { bf: ['Mountain*2'], hand: ['Way of the Pyromancer', 'Lightning Bolt'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Way of the Pyromancer: one loyalty ability per planeswalker a turn',
    board({
      you: { bf: ['Chandra, Torch of Defiance', 'Mountain*2'], hand: ['Way of the Pyromancer'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Studious First-Year: casting its prepared Rampant Growth',
    board({
      you: { bf: ['Studious First-Year', 'Forest*2'], lib: ['Forest', 'Forest', 'Island'] },
    }),
  ),
  preset(
    'Carnivorous Cultivator: enters prepared',
    board({
      you: { bf: ['Forest*3'], hand: ['Carnivorous Cultivator'], lib: ['Forest', 'Forest', 'Island'] },
    }),
  ),
  preset(
    "Studious First-Year: no prepared cast on Bob's turn",
    board({
      you: { bf: ['Studious First-Year', 'Forest*2'] },
      opp: { bf: ['Plains', 'Island', 'Swamp'] },
      turn: 0,
      step: 'precombat-main',
    }),
  ),
  preset(
    'Raphael, the Nightwatcher: no sneak cast before blockers',
    board({
      you: { bf: ['Grizzly Bears', 'Mountain*3', 'Swamp'], hand: ['Raphael, the Nightwatcher', "Shredder's Technique"] },
      opp: { bf: ['Plains', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    'Raphael, the Nightwatcher: sneak cast returns the attacker',
    board({
      you: { bf: ['Grizzly Bears', 'Mountain*3'], hand: ['Raphael, the Nightwatcher'] },
      opp: { bf: ['Plains', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    "Shredder's Technique: a sneak sorcery in the declare blockers step",
    board({
      you: { bf: ['Grizzly Bears', 'Swamp'], hand: ["Shredder's Technique"] },
      opp: { bf: ['Glorious Anthem', 'Plains', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    'Raphael, the Nightwatcher: attacks whoever the returned creature did',
    board({
      you: { bf: ['Grizzly Bears', 'Mountain*3'], hand: ['Raphael, the Nightwatcher'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'HULK SMASH!: teamwork needs total power 4',
    board({
      you: { bf: ['Grizzly Bears', 'Hill Giant', 'Mountain*2'], hand: ['HULK SMASH!'] },
      opp: { bf: ['Grizzly Bears', 'Sol Ring', 'Plains', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    'HULK SMASH!: with teamwork, both modes',
    board({
      you: { bf: ['Grizzly Bears', 'Hill Giant', 'Mountain*2'], hand: ['HULK SMASH!'] },
      opp: { bf: ['Grizzly Bears', 'Sol Ring', 'Plains', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    'Too Evil to Stay Dead: without teamwork, only mana value 4 or less',
    board({
      you: { bf: ['Grizzly Bears', 'Hill Giant', 'Swamp*3'], hand: ['Too Evil to Stay Dead'], gy: ['Craw Wurm', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Too Evil to Stay Dead: with teamwork, any creature card',
    board({
      you: { bf: ['Grizzly Bears', 'Hill Giant', 'Swamp*3'], hand: ['Too Evil to Stay Dead'], gy: ['Craw Wurm'] },
    }),
  ),
  preset(
    "Fíli the Pathfinder: two of three isn't an enduring story",
    board({
      you: { bf: ['Fíli the Pathfinder', 'Plains'], hand: ['Sol Ring'] },
    }),
  ),
  preset(
    'Fíli the Pathfinder: the third makes an enduring story',
    board({
      you: { bf: ['Fíli the Pathfinder', 'Mountain*2', 'Plains*3'], hand: ['Sol Ring', 'Bifur, Melodic Rider'] },
    }),
  ),
  preset(
    "Bifur, Melodic Rider: Fíli's Dwarf trigger happens twice",
    board({
      you: { bf: ['Fíli the Pathfinder', 'Mountain*4', 'Plains*4'], hand: ['Sol Ring', 'Bifur, Melodic Rider', "Dáin's Company"] },
    }),
  ),
  preset(
    'Fíli the Pathfinder: the enduring story stays',
    board({
      you: { bf: ['Fíli the Pathfinder', 'Mountain*2', 'Plains*3', 'Island'], hand: ['Sol Ring', 'Bifur, Melodic Rider', 'Unsummon'] },
    }),
  ),
  preset(
    'Gristle Glutton: blight 1 as part of its cost',
    board({
      you: { bf: ['Gristle Glutton', 'Grizzly Bears', 'Hill Giant'], hand: ['Forest'] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    "Bogslither's Embrace: blight 1 or pay {3}",
    board({
      you: { bf: ['Grizzly Bears', 'Swamp*5'], hand: ["Bogslither's Embrace"] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Burning Curiosity: blighting exiles three cards',
    board({
      you: { bf: ['Grizzly Bears', 'Mountain*3'], hand: ['Burning Curiosity'] },
    }),
  ),
  preset(
    'Burning Curiosity: no blight version without a creature',
    board({
      you: { bf: ['Mountain*3'], hand: ['Burning Curiosity'] },
    }),
  ),
  preset(
    'High Perfect Morcant: each opponent blights their own creature',
    board({
      you: { bf: ['Grizzly Bears', 'Swamp*2', 'Forest*2'], hand: ['High Perfect Morcant'] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Champion of the Weird: behold a Goblin from hand or battlefield',
    board({
      you: { bf: ['Gristle Glutton', 'Swamp*4'], hand: ['Champion of the Weird', 'Gristle Glutton'] },
    }),
  ),
  preset(
    'Champion of the Weird: the beheld card comes back when it leaves',
    board({
      you: { bf: ['Swamp*4', 'Island'], hand: ['Champion of the Weird', 'Gristle Glutton', 'Unsummon'] },
    }),
  ),
  preset(
    'Lys Alana Dignitary: behold an Elf from your hand',
    board({
      you: { bf: ['Forest*4'], hand: ['Lys Alana Dignitary', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Lys Alana Dignitary: Bob sees only the card revealed',
    board({
      you: { bf: ['Forest*4'], hand: ['Lys Alana Dignitary', 'Llanowar Elves', 'High Perfect Morcant'] },
      opp: { human: true },
    }),
  ),
  preset(
    "Theorist's Sanctum: behold a Jace to enter untapped",
    board({
      you: { hand: ["Theorist's Sanctum", 'Jace Beleren'] },
    }),
  ),
  preset(
    "Theorist's Sanctum: no Jace beheld, enters tapped",
    board({
      you: { hand: ["Theorist's Sanctum", 'Jace Beleren'] },
    }),
  ),
  preset(
    'Scarlet Spider, Ben Reilly: web-slinging offers only tapped creatures',
    board({
      you: {
        bf: [{ name: 'Hill Giant', tapped: true }, { name: 'Grizzly Bears', tapped: true }, 'Llanowar Elves', 'Mountain', 'Forest*2'],
        hand: ['Scarlet Spider, Ben Reilly'],
      },
    }),
  ),
  preset(
    'Scarlet Spider, Ben Reilly: web-slinging gives counters',
    board({
      you: { bf: [{ name: 'Hill Giant', tapped: true }, 'Mountain', 'Forest'], hand: ['Scarlet Spider, Ben Reilly'] },
    }),
  ),
  preset(
    'Scarlet Spider, Ben Reilly: cast normally, no counters',
    board({
      you: { bf: [{ name: 'Hill Giant', tapped: true }, 'Mountain', 'Forest*2'], hand: ['Scarlet Spider, Ben Reilly'] },
    }),
  ),
  preset(
    'Spiders-Man, Heroic Horde: web-slinging gives life and Spiders',
    board({
      you: { bf: [{ name: 'Grizzly Bears', tapped: true }, 'Forest*6'], hand: ['Spiders-Man, Heroic Horde'] },
    }),
  ),
  preset(
    'Spiders-Man, Heroic Horde: cast normally, no bonus',
    board({
      you: { bf: [{ name: 'Grizzly Bears', tapped: true }, 'Forest*2'], hand: ['Spiders-Man, Heroic Horde'] },
    }),
  ),
  preset(
    'Geyser Leaper: paying waterbend by tapping artifacts and creatures',
    board({
      you: { bf: ['Geyser Leaper', 'Ornithopter', 'Sol Ring', 'Grizzly Bears', 'Island*4'] },
      opp: { bf: ['Hill Giant', 'Grizzly Bears', 'Plains', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    'Water Whip: waterbend {5} with lands and taps',
    board({
      you: { bf: ['Ornithopter', 'Sol Ring', 'Grizzly Bears', 'Island*4'], hand: ['Water Whip'] },
      opp: { bf: ['Hill Giant', 'Grizzly Bears', 'Plains', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    'Airbending Lesson: the owner may cast it from exile for {2}',
    board({
      you: { bf: ['Plains*3'], hand: ['Airbending Lesson'] },
      opp: { bf: ['Craw Wurm', 'Island', 'Swamp', 'Mountain'], human: true },
    }),
  ),
  preset(
    "Avatar's Wrath: airbends every creature but the chosen one",
    board({
      you: { bf: ['Grizzly Bears', 'Plains*4'], hand: ["Avatar's Wrath"] },
      opp: { bf: ['Hill Giant', 'Island', 'Swamp', 'Mountain'] },
    }),
  ),
  preset(
    "Avatar's Wrath: no casting from exile until your next turn",
    board({
      you: { bf: ['Grizzly Bears', 'Plains*4'], hand: ["Avatar's Wrath"] },
      opp: { bf: ['Hill Giant', 'Island', 'Swamp', 'Mountain'], human: true },
    }),
  ),
  preset(
    'Walking Sarcophagus: start your engines shows speed 1',
    board({
      you: { bf: ['Walking Sarcophagus', 'Swamp', 'Mountain'], hand: ['Gastal Thrillseeker'] },
      opp: { bf: ['Plains', 'Island', 'Forest'] },
    }),
  ),
  preset(
    'Gastal Thrillseeker: speed rises only once a turn',
    board({
      you: { bf: ['Walking Sarcophagus', 'Swamp', 'Mountain'], hand: ['Gastal Thrillseeker'] },
      opp: { bf: ['Plains', 'Island', 'Forest'] },
    }),
  ),
  preset(
    'Walking Sarcophagus: max speed',
    board({
      you: { bf: ['Walking Sarcophagus', 'Swamp', 'Mountain'], hand: ['Gastal Thrillseeker'] },
      opp: { bf: ['Plains', 'Island', 'Forest'] },
    }),
  ),
  preset(
    'Venomsac Lagac: saddle needs total power 2',
    board({
      you: { bf: ['Venomsac Lagac', { name: 'Grizzly Bears', sick: true }, 'Llanowar Elves', 'Forest'] },
      opp: { bf: ['Plains', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    'Venomsac Lagac: saddled, it gets +0/+3 attacking',
    board({
      you: { bf: ['Venomsac Lagac', { name: 'Grizzly Bears', sick: true }, 'Forest'] },
      opp: { bf: ['Plains', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    "Venomsac Lagac: no saddling on Bob's turn",
    board({
      you: { bf: ['Venomsac Lagac', 'Grizzly Bears', 'Forest'] },
      opp: { bf: ['Plains', 'Island', 'Swamp'] },
      turn: 0,
      step: 'precombat-main',
    }),
  ),
  preset(
    'Reckoner Bankbuster: what each creature crews for',
    board({
      you: { bf: ['Reckoner Bankbuster', 'Hotshot Mechanic', 'Giant Ox', 'Grizzly Bears', 'Island*3'] },
    }),
  ),
  preset(
    'Hotshot Mechanic: crews Crew 3 alone, power still 2',
    board({
      you: { bf: ['Reckoner Bankbuster', 'Hotshot Mechanic', 'Island*3'] },
    }),
  ),
  preset(
    'Giant Ox: crews with its toughness',
    board({
      you: { bf: ['Reckoner Bankbuster', 'Giant Ox', 'Island*3'] },
    }),
  ),
  preset(
    'Forgotten Ancient: moving its counters at upkeep',
    board({
      you: { bf: [{ name: 'Forgotten Ancient', counters: { '+1/+1': 3 } }, 'Grizzly Bears', 'Llanowar Elves', 'Forest*2'] },
      opp: { bf: ['Plains', 'Island', 'Swamp'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Nesting Grounds: choosing which kind of counter to move',
    board({
      you: { bf: [{ name: 'Hill Giant', counters: { '+1/+1': 1, flying: 1 } }, 'Grizzly Bears', 'Nesting Grounds', 'Forest'] },
    }),
  ),
  preset(
    'Mirage Mirror: a copy until end of turn',
    board({
      you: { bf: ['Mirage Mirror', 'Island*2'] },
      opp: { bf: ['Hill Giant', 'Plains', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    'Silent Hallcreeper: a mode can\'t be chosen twice',
    board({
      you: { bf: ['Silent Hallcreeper', 'Island*2'] },
      opp: { bf: ['Plains', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    'Silent Hallcreeper: becomes a copy for good',
    board({
      you: { bf: ['Silent Hallcreeper', 'Craw Wurm', 'Island*2'] },
      opp: { bf: ['Plains', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    'Haystack: a phased-out creature and its Equipment',
    board({
      you: { bf: ['Haystack', 'Grizzly Bears', { name: 'Bonesplitter', attach: 'Grizzly Bears' }, 'Plains*2'] },
    }),
  ),
  preset(
    'Haystack: the creature phases back in on your next turn',
    board({
      you: { bf: ['Haystack', 'Grizzly Bears', { name: 'Bonesplitter', attach: 'Grizzly Bears' }, 'Plains*2'] },
    }),
  ),
  preset(
    'Oubliette: the creature stays phased out',
    board({
      you: { bf: ['Swamp*3'], hand: ['Oubliette'] },
      opp: { bf: ['Craw Wurm', 'Plains', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    'Oubliette: the creature returns tapped when it leaves',
    board({
      you: { bf: ['Swamp*3', 'Plains*2'], hand: ['Oubliette', 'Disenchant'] },
      opp: { bf: ['Craw Wurm', 'Plains', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    "Teferi's Protection: everything you control phases out",
    board({
      you: { bf: ['Haystack', 'Grizzly Bears', 'Hill Giant', 'Plains*3'], hand: ["Teferi's Protection"] },
      opp: { bf: ['Craw Wurm', 'Plains', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    'Nylea, God of the Hunt: not a creature below five devotion',
    board({
      you: { bf: ['Nylea, God of the Hunt', 'Forest*5'] },
    }),
  ),
  preset(
    'Nylea, God of the Hunt: a creature at five devotion',
    board({
      you: { bf: ['Nylea, God of the Hunt', 'Forest*5'], hand: ['Grizzly Bears', 'Leatherback Baloth'] },
    }),
  ),
  preset(
    'Nylea, God of the Hunt: trample even while not a creature',
    board({
      you: { bf: ['Nylea, God of the Hunt', 'Forest*2'], hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Bolt Bend: changing a spell\'s single target',
    board({
      you: { bf: ['Grizzly Bears', 'Mountain*5'], hand: ['Lightning Bolt', 'Bolt Bend'] },
      opp: { bf: ['Hill Giant', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Wild Ricochet: new targets, then a copy',
    board({
      you: { bf: ['Grizzly Bears', 'Mountain*5'], hand: ['Lightning Bolt', 'Wild Ricochet'] },
      opp: { bf: ['Hill Giant', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Spellskite: redirects a spell without asking',
    board({
      you: { bf: ['Spellskite', 'Mountain'], hand: ['Lightning Bolt'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Duress: choosing from Bob\'s whole hand',
    board({
      you: { bf: ['Swamp'], hand: ['Duress'] },
      opp: { hand: ['Lightning Bolt', 'Grizzly Bears', 'Forest', 'Counterspell'] },
    }),
  ),
  preset(
    'Thoughtseize: any nonland card, and you lose 2',
    board({
      you: { bf: ['Swamp'], hand: ['Thoughtseize'] },
      opp: { hand: ['Lightning Bolt', 'Grizzly Bears', 'Forest', 'Counterspell'] },
    }),
  ),
  preset(
    'Oildeep Gearhulk: look at a hand and decline',
    board({
      you: { bf: ['Swamp*2', 'Island*2'], hand: ['Oildeep Gearhulk'] },
      opp: { hand: ['Lightning Bolt', 'Grizzly Bears', 'Forest', 'Counterspell'] },
    }),
  ),
  preset(
    'Overlord of the Mistmoors: cast for impending',
    board({
      you: { bf: ['Soul Warden', 'Plains*4'], hand: ['Overlord of the Mistmoors'] },
    }),
  ),
  preset(
    'Overlord of the Boilerbilges: impending, and 4 damage',
    board({
      you: { bf: ['Mountain*4'], hand: ['Overlord of the Boilerbilges'] },
    }),
  ),
  preset(
    'Overlord of the Mistmoors: loses a time counter at your end step',
    board({
      you: { bf: ['Plains*4'], hand: ['Overlord of the Mistmoors'] },
    }),
  ),
  preset(
    'Overlord of the Mistmoors: Impending reminder on hover',
    board({
      you: { bf: ['Plains*4'], hand: ['Overlord of the Mistmoors'] },
    }),
  ),
  preset(
    'Heartfire Hero: valiant only the first time each turn',
    board({
      you: { bf: ['Heartfire Hero', 'Forest*2'], hand: ['Giant Growth*2'] },
    }),
  ),
  preset(
    'Eagle Vision: freerunning after an Assassin\'s combat damage',
    board({
      you: { bf: ['Agate-Blade Assassin', 'Island*2'], hand: ['Eagle Vision'] },
    }),
  ),
  preset(
    'Eagle Vision: Freerunning reminder on hover',
    board({
      you: { bf: ['Island*2'], hand: ['Eagle Vision'] },
    }),
  ),
  preset(
    'Treetop Sentries: forage by exiling three cards',
    board({
      you: { bf: ['Food Token', 'Forest*4'], hand: ['Treetop Sentries'], gy: ['Grizzly Bears*3'] },
    }),
  ),
  preset(
    'Treetop Sentries: forage by sacrificing a Food',
    board({
      you: { bf: ['Food Token', 'Forest*4'], hand: ['Treetop Sentries'], gy: ['Grizzly Bears*3'] },
    }),
  ),
  preset(
    'Treetop Sentries: declining to forage draws nothing',
    board({
      you: { bf: ['Food Token', 'Forest*4'], hand: ['Treetop Sentries'], gy: ['Grizzly Bears*3'] },
    }),
  ),
  preset(
    'Treetop Sentries: forage reminder on hover',
    board({
      you: { bf: ['Forest*4'], hand: ['Treetop Sentries'] },
    }),
  ),
  preset(
    'Depth Defiler: kicked, its cast trigger takes both modes',
    board({
      you: { bf: ['Island*5', 'Wastes'], hand: ['Depth Defiler'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Depth Defiler: unkicked, exactly one mode',
    board({
      you: { bf: ['Island*5'], hand: ['Depth Defiler'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Silverquill Lecturer: demonstrate copies for you and Bob',
    board({
      you: { bf: ['Silverquill Lecturer', 'Island*5', 'Wastes'], hand: ['Depth Defiler'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'The One Ring: you can\'t be targeted until your next turn',
    board({
      you: { bf: ['Plains*4'], hand: ['The One Ring'] },
      opp: { bf: ['Mountain*2'], hand: ['Lightning Bolt'], human: true },
    }),
  ),
  preset(
    'The One Ring: damage to you is prevented',
    board({
      you: { bf: ['Plains*4'], hand: ['The One Ring'] },
      opp: { bf: ['Grizzly Bears', 'Mountain*2'], human: true },
    }),
  ),
  preset(
    'The Wandering Emperor: instant speed on the turn she enters',
    board({
      you: { bf: ['Plains*4'], hand: ['The Wandering Emperor'] },
      opp: { bf: ['Grizzly Bears', 'Mountain*2'] },
    }),
  ),
  preset(
    'The Wandering Emperor: back to sorcery speed on your turn',
    board({
      you: { bf: ['Plains*4'], hand: ['The Wandering Emperor'] },
      opp: { bf: ['Grizzly Bears', 'Mountain*2'] },
    }),
  ),
  preset(
    'The One Ring: burden counters draw, then cost life',
    board({
      you: { bf: ['The One Ring', 'Plains*4'] },
    }),
  ),
  preset(
    'Aloe Alchemist: Plot only in your main phase',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*2'], hand: ['Aloe Alchemist'] },
    }),
  ),
  preset(
    'Aloe Alchemist: plotting it triggers',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*2'], hand: ['Aloe Alchemist'] },
    }),
  ),
  preset(
    'Longhorn Sharpshooter: plotting it deals 2 damage',
    board({
      you: { bf: ['Mountain*4'], hand: ['Longhorn Sharpshooter'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Aloe Alchemist: Bob sees the plotted card',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*2'], hand: ['Aloe Alchemist'] },
      opp: { human: true },
    }),
  ),
  preset(
    'Aloe Alchemist: not castable from plot the same turn',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*2'], hand: ['Aloe Alchemist'] },
    }),
  ),
  preset(
    'Aloe Alchemist: cast free from plot on a later turn',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*2'], hand: ['Aloe Alchemist'] },
    }),
  ),
  preset(
    'Slickshot Vault-Buster: targeting yourself isn\'t a crime',
    board({
      you: { bf: ['Slickshot Vault-Buster', 'Mountain'], hand: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Slickshot Vault-Buster: targeting an opponent\'s creature is a crime',
    board({
      you: { bf: ['Slickshot Vault-Buster', 'Mountain'], hand: ['Lightning Bolt'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Patrolling Peacemaker: your own crime doesn\'t trigger it',
    board({
      you: { bf: [{ name: 'Patrolling Peacemaker', counters: { '+1/+1': 2 } }, 'Mountain'], hand: ['Lightning Bolt'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Patrolling Peacemaker: one opponent\'s crime against another',
    board({
      you: { bf: [{ name: 'Patrolling Peacemaker', counters: { '+1/+1': 2 } }] },
      opp: [{ bf: ['Mountain'], hand: ['Lightning Bolt'], human: true }, { bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Powder Ganger: one squad cast per number of payments',
    board({
      you: { bf: ['Mountain*7'], hand: ['Powder Ganger'] },
      opp: { bf: ['Mind Stone'] },
    }),
  ),
  preset(
    'Powder Ganger: squad twice makes two copies',
    board({
      you: { bf: ['Mountain*7'], hand: ['Powder Ganger'] },
      opp: { bf: ['Mind Stone'] },
    }),
  ),
  preset(
    'Contaminated Drink: rad counters mill at your precombat main',
    board({
      you: {
        bf: ['Island*2', 'Swamp*2', 'Mountain'],
        hand: ['Contaminated Drink'],
        lib: ['Island*4', 'Grizzly Bears', 'Hill Giant'],
      },
    }),
  ),
  preset(
    'Crimestopper Sprite: collect evidence needs a total of 6',
    board({
      you: { bf: ['Island*3'], hand: ['Crimestopper Sprite'], gy: ['Hill Giant', 'Grizzly Bears*2'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Crimestopper Sprite: no collecting cast below 6',
    board({
      you: { bf: ['Island*3'], hand: ['Crimestopper Sprite'], gy: ['Grizzly Bears*2'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Surveillance Monitor: declining collect evidence makes no Thopter',
    board({
      you: { bf: ['Island*4'], hand: ['Surveillance Monitor'], gy: ['Hill Giant', 'Grizzly Bears*2'] },
    }),
  ),
  preset(
    'Surveillance Monitor: collecting evidence makes a Thopter',
    board({
      you: { bf: ['Island*4'], hand: ['Surveillance Monitor'], gy: ['Hill Giant', 'Grizzly Bears*2'] },
    }),
  ),
  preset(
    'Case of the Crimson Pulse: solved with an empty hand',
    board({
      you: { bf: ['Case of the Crimson Pulse', 'Island*2'] },
    }),
  ),
  preset(
    'Baron Helmut Zemo: boasting with fifteen black mana symbols, three copies cast',
    board({
      you: {
        bf: ['Baron Helmut Zemo'],
        gy: [
          'Sign in Blood',
          'Hymn to Tourach',
          'Necropotence',
          'Phyrexian Obliterator',
          'Dismember',
          'Gray Merchant of Asphodel',
          'Lightning Bolt',
        ],
      },
    }),
  ),
  preset(
    "Baron Helmut Zemo: fourteen black mana symbols aren't enough",
    board({
      you: {
        bf: ['Baron Helmut Zemo'],
        gy: ['Sign in Blood', 'Hymn to Tourach', 'Necropotence', 'Phyrexian Obliterator', 'Dismember', 'Deathrite Shaman', 'Lightning Bolt'],
      },
    }),
  ),
  preset(
    'Cenote Scout: exploring a nonland card',
    board({
      you: { bf: ['Forest'], hand: ['Cenote Scout'], lib: ['Hill Giant', 'Forest'] },
    }),
  ),
  preset(
    'Spyglass Siren: a Map token makes your creature explore',
    board({
      you: { bf: ['Cenote Scout', 'Island*2'], hand: ['Spyglass Siren'], lib: ['Hill Giant', 'Forest'] },
    }),
  ),
  preset(
    'Map Token: only at sorcery speed',
    board({
      you: { bf: ['Map Token', 'Cenote Scout', 'Island'], lib: ['Hill Giant', 'Forest'] },
    }),
  ),
  preset(
    'Map Token: needs a creature you control',
    board({
      you: { bf: ['Map Token', 'Island'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Merfolk Cave-Diver: exploring makes it unblockable',
    board({
      you: { bf: ['Merfolk Cave-Diver', 'Forest'], hand: ['Cenote Scout'], lib: ['Hill Giant', 'Forest'] },
    }),
  ),
  preset(
    'Geological Appraiser: discover offers a free cast',
    board({
      you: { bf: ['Mountain*4'], hand: ['Geological Appraiser'], lib: ['Forest', 'Grizzly Bears', 'Hill Giant', 'Gray Ogre'] },
    }),
  ),
  preset(
    "Curator of Sun's Creation: discover again, declined to hand",
    board({
      you: {
        bf: ["Curator of Sun's Creation", 'Mountain*4'],
        hand: ['Geological Appraiser'],
        lib: ['Forest', 'Grizzly Bears', 'Hill Giant', 'Gray Ogre'],
      },
    }),
  ),
  preset(
    "Curator of Sun's Creation: only once each turn",
    board({
      you: {
        bf: ["Curator of Sun's Creation", 'Mountain*8'],
        hand: ['Geological Appraiser*2'],
        lib: ['Forest', 'Grizzly Bears', 'Hill Giant', 'Gray Ogre', 'Grizzly Bears', 'Llanowar Elves'],
      },
    }),
  ),
  preset(
    'Oteclan Landmark: crafting with a graveyard artifact',
    board({
      you: { bf: ['Oteclan Landmark', 'Plains*3', 'Treasure Token*2'], gy: ['Ornithopter'] },
    }),
  ),
  preset(
    'Oteclan Landmark: crafting with a Treasure',
    board({
      you: { bf: ['Oteclan Landmark', 'Plains*3', 'Treasure Token*2'], gy: ['Ornithopter'] },
    }),
  ),
  preset(
    'Oteclan Landmark: craft only in a main phase',
    board({
      you: { bf: ['Oteclan Landmark', 'Plains*3', 'Treasure Token*2'], gy: ['Ornithopter'] },
    }),
  ),
  preset(
    'Hakbal of the Surging Soul: choosing the explore order',
    board({
      you: { bf: ['Hakbal of the Surging Soul', 'Cenote Scout'], lib: ['Hill Giant', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Hakbal of the Surging Soul: a land onto the battlefield on attack',
    board({
      you: { bf: ['Hakbal of the Surging Soul'], hand: ['Forest'], lib: ['Hill Giant', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Hakbal of the Surging Soul: no land put down, draw instead',
    board({
      you: { bf: ['Hakbal of the Surging Soul'], hand: ['Forest'], lib: ['Hill Giant', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Ezio Auditore da Firenze: pay {W}{U}{B}{R}{G} to win',
    board({
      you: { bf: ['Ezio Auditore da Firenze', 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest'] },
      opp: { life: 13 },
    }),
  ),
  preset(
    'Ezio Auditore da Firenze: Assassin spells gain freerunning',
    board({
      you: { bf: ['Ezio Auditore da Firenze', 'Swamp*2'], hand: ['Boilerbilges Ripper'] },
    }),
  ),
  preset(
    'The Infamous Cruelclaw: casting by discarding a card',
    board({
      you: {
        bf: ['The Infamous Cruelclaw'],
        hand: ['Grizzly Bears', 'Llanowar Elves'],
        lib: ['Wastes', 'Hill Giant'],
      },
    }),
  ),
  preset(
    'Dargo, the Shipwrecker: choosing how many to sacrifice',
    board({
      you: {
        bf: ['Mountain*3', 'Grizzly Bears', 'Llanowar Elves', 'Ornithopter'],
        hand: ['Dargo, the Shipwrecker'],
      },
    }),
  ),
  preset(
    'Ardenn, Intrepid Archaeologist: target any permanent or player',
    board({
      you: { bf: ['Ardenn, Intrepid Archaeologist', 'Grizzly Bears', { name: 'Bonesplitter', attach: 'Grizzly Bears' }] },
      opp: [{ bf: ['Hill Giant'] }, {}, {}],
    }),
  ),
  preset(
    'Ardenn, Intrepid Archaeologist: a Curse moves, Equipment doesn\'t',
    board({
      you: {
        bf: [
          'Ardenn, Intrepid Archaeologist',
          'Llanowar Elves',
          { name: 'Bonesplitter', attach: 'Llanowar Elves' },
          { name: 'Rancor', attach: 'Llanowar Elves' },
          'Island*3',
        ],
        hand: ['Curse of Verbosity'],
      },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Ardenn, Intrepid Archaeologist: moving Equipment to a creature',
    board({
      you: {
        bf: [
          'Ardenn, Intrepid Archaeologist',
          'Grizzly Bears',
          'Llanowar Elves',
          { name: 'Bonesplitter', attach: 'Llanowar Elves' },
          { name: 'Rancor', attach: 'Llanowar Elves' },
        ],
      },
    }),
  ),
  preset(
    'Archfiend of Depravity: keeping two creatures',
    board({
      you: { bf: ['Grizzly Bears', 'Hill Giant', 'Serra Angel', 'Llanowar Elves'] },
      opp: { bf: ['Archfiend of Depravity'] },
    }),
  ),
  preset(
    'Archfiend of Depravity: keeping none',
    board({
      you: { bf: ['Grizzly Bears', 'Hill Giant', 'Serra Angel', 'Llanowar Elves'] },
      opp: { bf: ['Archfiend of Depravity'] },
    }),
  ),
  // --- Doctor Who: time travel (2026-10-17) --------
  preset(
    'Wibbly-wobbly, Timey-wimey: only your time counters are offered',
    board({
      you: {
        bf: [{ name: 'Four Knocks', counters: { time: 2 } }, { name: 'Rotating Fireplace', counters: { time: 1 } }, 'Island*2', 'Mountain'],
        hand: ['Rift Bolt', 'Wibbly-wobbly, Timey-wimey'],
      },
      opp: { bf: [{ name: 'Four Knocks', counters: { time: 3 } }] },
    }),
  ),
  preset(
    'Wibbly-wobbly, Timey-wimey: adding and removing counters',
    board({
      you: {
        bf: [{ name: 'Four Knocks', counters: { time: 2 } }, { name: 'Rotating Fireplace', counters: { time: 1 } }, 'Island*2'],
        hand: ['Wibbly-wobbly, Timey-wimey'],
      },
    }),
  ),
  preset(
    "Wibbly-wobbly, Timey-wimey: a suspended card's last counter",
    board({
      you: { bf: ['Island*2', 'Mountain'], hand: ['Rift Bolt', 'Wibbly-wobbly, Timey-wimey'] },
    }),
  ),
  preset(
    'Wibbly-wobbly, Timey-wimey: Clear, and Confirm with nothing picked',
    board({
      you: { bf: [{ name: 'Rotating Fireplace', counters: { time: 1 } }, 'Island*2'], hand: ['Wibbly-wobbly, Timey-wimey'] },
    }),
  ),
  preset(
    'Trap the Trespassers: a secret vote, revealed all at once',
    board({
      you: { bf: ['Island*3'], hand: ['Trap the Trespassers'] },
      opp: { bf: ['Grizzly Bears', 'Serra Angel'] },
    }),
  ),
  preset(
    'Plea for Power: Tivit gives you a second vote',
    board({
      you: { bf: ['Island*4', 'Tivit, Seller of Secrets'], hand: ['Plea for Power'] },
    }),
  ),
  preset(
    'Plea for Power: more votes for time gives an extra turn',
    board({
      you: { bf: ['Island*4', 'Tivit, Seller of Secrets'], hand: ['Plea for Power'] },
    }),
  ),
  preset(
    'Plea for Power: a tie draws three cards',
    board({
      you: { bf: ['Island*4'], hand: ['Plea for Power'] },
      opp: { human: true },
    }),
  ),
  preset(
    'Misleading Motes: the owner picks top or bottom',
    board({
      you: { bf: ['Island*4'], hand: ['Misleading Motes'] },
      opp: { human: true, bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Armament Dragon: dividing +1/+1 counters',
    board({
      you: { bf: ['Grizzly Bears', 'Llanowar Elves', 'Plains*2', 'Swamp*2', 'Forest*2'], hand: ['Armament Dragon'] },
    }),
  ),
  preset(
    'Invasion of Lorwyn: choosing the protector, four players',
    board({
      you: { bf: ['Swamp*3', 'Forest*3'], hand: ['Invasion of Lorwyn'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Grizzly Bears'] }, { bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Invasion of Lorwyn: no protector prompt with one opponent',
    board({
      you: { bf: ['Swamp*3', 'Forest*3'], hand: ['Invasion of Lorwyn'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Invasion of Lorwyn: attacking the battle, four players',
    board({
      you: { bf: ['Swamp*3', 'Forest*3', 'Craw Wurm'], hand: ['Invasion of Lorwyn'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Grizzly Bears'] }, { bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Invasion of Lorwyn: defeating it casts Winnowing Forces',
    board({
      you: { bf: ['Swamp*3', 'Forest*3', 'Craw Wurm'], hand: ['Invasion of Lorwyn'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Converter Beast: the Incubator token transforms',
    board({
      you: { bf: ['Forest*6'], hand: ['Converter Beast'] },
    }),
  ),
  preset(
    'Aarakocra Sneak: taking the initiative',
    board({
      you: { bf: ['Island*4'], hand: ['Aarakocra Sneak'] },
    }),
  ),
  preset(
    'Aarakocra Sneak: your upkeep ventures again, to a fork',
    board({
      you: { bf: ['Island*4'], hand: ['Aarakocra Sneak'] },
    }),
  ),
  preset(
    'Aarakocra Sneak: View board hides the dungeon map',
    board({
      you: { bf: ['Island*4'], hand: ['Aarakocra Sneak'] },
    }),
  ),
  preset(
    'Aarakocra Sneak: choosing Forge at the fork',
    board({
      you: { bf: ['Island*4'], hand: ['Aarakocra Sneak'] },
    }),
  ),
  preset(
    'Aarakocra Sneak: the initiative passes to a player who hits you',
    board({
      you: { bf: ['Island*4'], hand: ['Aarakocra Sneak'] },
      opp: { human: true, bf: ['Grizzly Bears', 'Forest'] },
    }),
  ),
  preset(
    'Aarakocra Sneak: taking the initiative back',
    board({
      you: { bf: ['Island*4'], hand: ['Aarakocra Sneak'] },
      opp: { human: true, bf: ['Grizzly Bears', 'Forest'] },
    }),
  ),
  preset(
    'Bronzeplate Boar: reconfigure attaches it to a creature',
    board({
      you: { bf: ['Bronzeplate Boar', 'Grizzly Bears', 'Mountain*5'] },
    }),
  ),
  preset(
    'Bronzeplate Boar: reconfigure again to unattach',
    board({
      you: { bf: ['Bronzeplate Boar', 'Grizzly Bears', 'Mountain*10'] },
    }),
  ),
  preset(
    'Acquisition Octopus: attacks as a creature and draws',
    board({
      you: { bf: ['Acquisition Octopus'] },
    }),
  ),
  preset(
    "Alchemist's Retrieval: the normal cast targets only your permanents",
    board({
      you: { bf: ['Memnite', 'Grizzly Bears', 'Island*2'], hand: ["Alchemist's Retrieval"] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    "Alchemist's Retrieval: cleave can return any nonland permanent",
    board({
      you: { bf: ['Memnite', 'Grizzly Bears', 'Island*2'], hand: ["Alchemist's Retrieval"] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Lantern Flare: cleave asks for X',
    board({
      you: { bf: ['Plains*3', 'Mountain*2'], hand: ['Lantern Flare'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Lantern Flare: the normal cast counts your creatures',
    board({
      you: { bf: ['Memnite', 'Grizzly Bears', 'Plains*2'], hand: ['Lantern Flare'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Devoted Druid: Solemnity stops its untap ability',
    board({
      you: { bf: ['Solemnity', 'Devoted Druid'] },
    }),
  ),
  preset(
    'Kitchen Finks: Solemnity lets it persist again and again',
    board({
      you: { bf: ['Solemnity', 'Kitchen Finks', 'Swamp*6'], hand: ['Murder*2'] },
    }),
  ),
  preset(
    'Blighted Agent: Solemnity stops poison counters',
    board({
      you: { bf: ['Solemnity', 'Blighted Agent'] },
    }),
  ),
  preset(
    'Grafted Exoskeleton: the equipped creature gets +2/+2 and infect',
    board({ you: { bf: ['Grafted Exoskeleton', 'Grizzly Bears', 'Wastes*2'] } }),
  ),
  preset(
    'Grafted Exoskeleton: moving it sacrifices the old creature',
    board({ you: { bf: ['Grafted Exoskeleton', 'Grizzly Bears', 'Hill Giant', 'Wastes*4'] } }),
  ),
  preset(
    'Secret Door: choosing which dungeon to venture into',
    board({
      you: { bf: ['Secret Door', 'Island*5'] },
    }),
  ),
  preset(
    "Secret Door: Tomb of Annihilation's Trapped Entry",
    board({
      you: { bf: ['Secret Door', 'Island*5'] },
    }),
  ),
  preset(
    "Secret Door: the Tomb's fork on the map",
    board({
      you: { bf: ['Secret Door', 'Island*10'], hand: ['Grizzly Bears', 'Hill Giant'] },
      opp: { bf: ['Forest'], hand: ['Lightning Bolt', 'Shock'] },
    }),
  ),
  preset(
    'Secret Door: Veils of Fear discards stay hidden until all choose',
    board({
      you: { bf: ['Secret Door', 'Island*10'], hand: ['Grizzly Bears', 'Hill Giant'] },
      opp: { human: true, bf: ['Forest'], hand: ['Lightning Bolt', 'Shock'] },
    }),
  ),
  preset(
    'Secret Door: the dungeon chip shows progress',
    board({
      you: { bf: ['Secret Door', 'Island*10'], hand: ['Grizzly Bears', 'Hill Giant'] },
      opp: { bf: ['Forest'], hand: ['Lightning Bolt', 'Shock'] },
    }),
  ),
  preset(
    'Kitchen Imp: cast for its madness cost',
    board({
      you: { bf: ['Hell Mongrel', 'Swamp'], hand: ['Kitchen Imp'] },
    }),
  ),
  preset(
    'Terminal Agony: declining a madness cast',
    board({
      you: { bf: ['Hell Mongrel', 'Swamp', 'Mountain'], hand: ['Terminal Agony'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Hell Mongrel: +1/+1 for each discard',
    board({
      you: { bf: ['Hell Mongrel'], hand: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Glowstone Recluse: the mutate cast and its targets',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*4'], hand: ['Glowstone Recluse'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Glowstone Recluse: mutating on top',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*4'], hand: ['Glowstone Recluse'] },
    }),
  ),
  preset(
    'Dreamtail Heron: mutating underneath',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*4', 'Island*4'], hand: ['Glowstone Recluse', 'Dreamtail Heron'] },
    }),
  ),
  preset(
    'Dreamtail Heron: a mutated creature dies as all its cards',
    board({
      you: { bf: ['Grizzly Bears', 'Forest*4', 'Island*4', 'Swamp*3'], hand: ['Glowstone Recluse', 'Dreamtail Heron', 'Murder'] },
    }),
  ),
  preset(
    'Force of Will: cast by exiling a blue card',
    board({
      you: {
        bf: ['Forest*2'],
        hand: ['Grizzly Bears', 'Force of Will', 'Opt', 'Counterspell', 'Swords to Plowshares'],
      },
    }),
  ),
  preset(
    'Solitude: evoke by exiling a white card',
    board({
      you: { hand: ['Solitude', 'Swords to Plowshares'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    "Dusk Charger: the city's blessing at ten permanents",
    board({
      you: { bf: ['Dusk Charger', 'Island*8'], hand: ['Island'] },
    }),
  ),
  preset(
    'Secrets of the Golden City: ascend as it resolves',
    board({
      you: { bf: ['Island*10'], hand: ['Secrets of the Golden City'] },
    }),
  ),
  preset(
    "Dusk Charger: the city's blessing stays when lands leave",
    board({
      you: { bf: ['Dusk Charger', 'Island*7', 'Strip Mine'], hand: ['Island'] },
    }),
  ),
  preset(
    'Circle of Protection: Red: a spell on the stack as the source',
    board({
      you: { bf: ['Circle of Protection: Red', 'Plains*2', 'Mountain'], hand: ['Lightning Bolt'] },
      opp: { bf: ['Raging Goblin'] },
    }),
  ),
  preset(
    'Circle of Protection: Red: the chosen source turns blue',
    board({
      you: { bf: ['Circle of Protection: Red', 'Plains*2', 'Island'], hand: ['Thoughtlace'] },
      opp: { bf: ['Raging Goblin'] },
    }),
  ),
  preset(
    "Ashnod's Battle Gear: asked in your untap step",
    board({
      you: { bf: ["Ashnod's Battle Gear", 'Hill Giant', 'Plains*2'] },
    }),
  ),
  preset(
    "Ashnod's Battle Gear: left tapped, the bonus stays",
    board({
      you: { bf: ["Ashnod's Battle Gear", 'Hill Giant', 'Plains*2'] },
    }),
  ),
  preset(
    "Ashnod's Battle Gear: untapped, the bonus ends",
    board({
      you: { bf: ["Ashnod's Battle Gear", 'Hill Giant', 'Plains*2'] },
    }),
  ),
  preset(
    'Bottomless Vault: remove any number of storage counters for mana',
    board({
      you: { bf: [{ name: 'Bottomless Vault', counters: { storage: 3 } }], hand: ['Hymn to Tourach'] },
    }),
  ),
  preset(
    'Bottomless Vault: X = 0 taps for nothing',
    board({
      you: { bf: [{ name: 'Bottomless Vault', counters: { storage: 3 } }] },
    }),
  ),
  preset(
    "Farrel's Zealot: unblocked, it deals 3 to a creature instead",
    board({
      you: { bf: ["Farrel's Zealot"] },
      opp: { bf: [{ name: 'Craw Wurm', tapped: true }] },
    }),
  ),
  preset(
    "Farrel's Zealot: declining, it hits for 2",
    board({
      you: { bf: ["Farrel's Zealot"] },
      opp: { bf: [{ name: 'Craw Wurm', tapped: true }] },
    }),
  ),
  preset(
    "Necrite: a blocked attacker doesn't trigger",
    board({
      you: { bf: ["Farrel's Zealot", 'Necrite'] },
      opp: { human: true, bf: ['Craw Wurm'] },
    }),
  ),
  preset(
    'Illusionary Wall: paying cumulative upkeep',
    board({
      you: { bf: [{ name: 'Illusionary Wall', counters: { age: 1 } }, 'Island*3'] },
    }),
  ),
  preset(
    'Illusionary Wall: declining cumulative upkeep',
    board({
      you: { bf: [{ name: 'Illusionary Wall', counters: { age: 2 } }, 'Island*3'] },
    }),
  ),
  preset(
    'Dark Depths: the last ice counter triggers once',
    board({
      you: { bf: [{ name: 'Dark Depths', counters: { ice: 1 } }, 'Wastes*3'] },
    }),
  ),
  preset(
    'Vindictive Lich: each mode at a different opponent',
    board({
      you: { bf: ['Vindictive Lich', 'Swamp*3'], hand: ['Murder'] },
      opp: [
        { bf: ['Grizzly Bears'], hand: ['Hill Giant', 'Craw Wurm'] },
        { bf: ['Hill Giant'], hand: ['Grizzly Bears', 'Craw Wurm'] },
      ],
    }),
  ),
  preset(
    "Conqueror's Galleon: attacks and comes back a land",
    board({
      you: { bf: ["Conqueror's Galleon", 'Craw Wurm'] },
    }),
  ),
  preset(
    'Consign // Oblivion: only Consign casts from your hand',
    board({
      you: { bf: ['Island*2'], hand: ['Consign // Oblivion'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Consign // Oblivion: Oblivion casts from the graveyard, then exiles',
    board({
      you: { bf: ['Swamp*5'], gy: ['Consign // Oblivion'] },
      opp: { hand: ['Hill Giant', 'Craw Wurm'] },
    }),
  ),
  preset(
    'Chance: discard two, draw two',
    board({
      you: { bf: ['Mountain*4'], hand: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm'], gy: ['Leave // Chance'] },
    }),
  ),
  preset(
    'Chance: discard none, draw none',
    board({
      you: { bf: ['Mountain*4'], hand: ['Grizzly Bears', 'Hill Giant', 'Craw Wurm'], gy: ['Leave // Chance'] },
    }),
  ),
  preset(
    'Reverse Engineer: improvise with artifacts',
    board({
      you: { bf: ['Island*2', 'Darksteel Relic', 'Memnite', 'Ornithopter', 'Grizzly Bears'], hand: ['Reverse Engineer'] },
    }),
  ),
  preset(
    "Lethal Sting: can't be cast while Melira protects your creatures",
    board({
      you: { bf: ['Swamp*3', 'Grizzly Bears', 'Melira, Sylvok Outcast'], hand: ['Lethal Sting'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    "Nissa's Encouragement: may find nothing, though a Forest is in your graveyard",
    board({
      you: { bf: ['Forest*5'], hand: ["Nissa's Encouragement"], gy: ['Forest'], lib: ['Brambleweft Behemoth'] },
    }),
  ),
  preset(
    'Chandra, Fire Artisan: two attackers at once make one trigger',
    board({
      you: { bf: ['Grizzly Bears*2'] },
      opp: { bf: [{ name: 'Chandra, Fire Artisan', counters: { loyalty: 5 } }] },
    }),
  ),
  preset(
    "Priest of Yawgmoth: mana equal to the sacrificed artifact's mana value",
    board({
      you: { bf: ['Priest of Yawgmoth', 'Mind Stone', 'Darksteel Relic'], hand: ["Night's Whisper"] },
    }),
  ),
  preset(
    'Oathsworn Knight: blocked by two creatures, loses one counter',
    board({
      you: { bf: [{ name: 'Oathsworn Knight', counters: { '+1/+1': 4 } }] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'], human: true },
    }),
  ),
  preset(
    'Armadillo Cloak: a trampler blocked triggers once',
    board({
      you: { bf: ['Grizzly Bears', { name: 'Armadillo Cloak', attach: 'Grizzly Bears' }] },
      opp: { bf: ['Grizzly Bears'], human: true },
    }),
  ),
  preset(
    'Relic Vial: your only Cleric dying still drains',
    board({
      you: { bf: ['Relic Vial', 'Abbey Matron', 'Plains*2'] },
    }),
  ),
  preset(
    'Dovin, Grand Arbiter: his +1 counts each creature that connects',
    board({
      you: { bf: [{ name: 'Dovin, Grand Arbiter', counters: { loyalty: 3 } }, 'Grizzly Bears', 'Savannah Lions'] },
    }),
  ),
  preset(
    'Lively Dirge: two creature cards with total mana value 4 or less',
    board({
      you: { bf: ['Swamp*4'], hand: ['Lively Dirge'], gy: ['Hill Giant', 'Grizzly Bears', 'Savannah Lions'] },
    }),
  ),
  preset(
    'Will of the Jeskai: Bob chooses before your hand is discarded',
    board({
      you: { bf: ['Mountain*4'], hand: ['Will of the Jeskai', 'Grizzly Bears'] },
      opp: { human: true },
    }),
  ),
  preset(
    'Fire Covenant: X life, X damage divided',
    board({
      you: { bf: ['Swamp*2', 'Mountain'], hand: ['Fire Covenant'] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Dismember: pay its Phyrexian mana with life by choice',
    board({
      you: { bf: ['Swamp*3'], hand: ['Dismember'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    "Circle of Protection: Red: a dead creature's trigger as the source",
    board({
      you: { bf: ['Circle of Protection: Red', 'Plains', 'Mountain'], hand: ['Lightning Bolt'] },
      opp: { bf: ['Mudbutton Torchrunner'] },
    }),
  ),
  preset(
    'Lathiel, the Bounteous Dawn: up to that many counters',
    board({
      you: { bf: ['Lathiel, the Bounteous Dawn', 'Grizzly Bears', 'Hill Giant', 'Plains'], hand: ["Chaplain's Blessing"] },
    }),
  ),
  preset(
    'Wretched Gryff: emerge, sacrificing a creature to pay less',
    board({
      you: { bf: ['Island*2', 'Hill Giant', 'Grizzly Bears'], hand: ['Wretched Gryff'] },
    }),
  ),
  preset(
    "Sinuous Vermin: menace once it's monstrous",
    board({
      you: { bf: ['Sinuous Vermin', 'Swamp*5'] },
    }),
  ),
  preset(
    'Hinterland Logger: transforms after a turn with no spells',
    board({
      you: { bf: ['Hinterland Logger', 'Forest'] },
    }),
  ),
  preset(
    'Startled Awake: comes back from the graveyard as Persistent Nightmare',
    board({
      you: { bf: ['Island*5'], gy: ['Startled Awake'] },
    }),
  ),
  preset(
    'Boulder Salvo: its surge cost is offered after you cast another spell',
    board({
      you: { bf: ['Mountain*3'], hand: ['Shock', 'Boulder Salvo'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Lava Coil: a creature that survives it is exiled when it dies later that turn',
    board({
      you: { bf: ['Mountain*3'], hand: ['Lava Coil', 'Shock'] },
      opp: { bf: ['Colossal Dreadmaw'] },
    }),
  ),
  preset(
    "Goblin Glory Chaser: menace once it's renowned",
    board({
      you: { bf: ['Goblin Glory Chaser'] },
    }),
  ),
  preset(
    "Aragorn, Hornburg Hero: the hit that makes a creature renowned doesn't double its counters",
    board({
      you: { bf: ['Aragorn, Hornburg Hero', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Screamreach Brawler: dashed in, it attacks at once and comes back to your hand',
    board({ you: { bf: ['Mountain*3'], hand: ['Screamreach Brawler'] } }),
  ),
  preset(
    'Ragavan, Nimble Pilferer: the command zone offers both ways to cast it',
    board({ you: { cmd: ['Ragavan, Nimble Pilferer'], bf: ['Mountain*2'] } }),
  ),
  preset(
    "Dromoka's Gift: bolster asks only between the creatures tied for least toughness",
    board({ you: { bf: ['Grizzly Bears', 'Grizzly Bears', 'Craw Wurm', 'Forest*5'], hand: ["Dromoka's Gift"] } }),
  ),
  preset(
    'Spinning Wheel Kick: X counts only the creatures it hits',
    board({
      you: { bf: ['Forest*6', 'Hill Giant'], hand: ['Spinning Wheel Kick'] },
      opp: { bf: ['Grizzly Bears', 'Gray Ogre'] },
    }),
  ),
  preset(
    "Gnarled Scarhide: bestowed, it's an Aura, and a creature again once the host dies",
    board({ you: { bf: ['Swamp*7', 'Grizzly Bears'], hand: ['Gnarled Scarhide', 'Murder'] } }),
  ),
  preset(
    'Pharagax Giant: the opponent decides whether to pay tribute',
    board({ you: { bf: ['Mountain*5'], hand: ['Pharagax Giant'] }, opp: { human: true } }),
  ),
  preset(
    'Snake of the Golden Grove: with two opponents, you choose who decides tribute',
    board({ you: { bf: ['Forest*5'], hand: ['Snake of the Golden Grove'] }, opp: [{ human: true }, { human: true }] }),
  ),
  preset(
    "Spider Climb: cast at instant speed, it's sacrificed in the cleanup step",
    board({ you: { bf: ['Forest', 'Grizzly Bears'], hand: ['Spider Climb'] } }),
  ),
  preset(
    'Turn // Burn: cast fused, both halves resolve, left first',
    board({ you: { bf: ['Island*3', 'Mountain*2'], hand: ['Turn // Burn'] }, opp: { bf: ['Hill Giant'] } }),
  ),
  preset(
    'Shadow Slice: encoded on a creature, it casts again when that creature hits',
    board({ you: { bf: ['Swamp*5', 'Grizzly Bears'], hand: ['Shadow Slice'] } }),
  ),
  preset(
    'Burn Trail: paying conspire taps two red creatures and copies it',
    board({ you: { bf: ['Mountain*4', 'Raging Goblin', 'Goblin Piker', 'Grizzly Bears'], hand: ['Burn Trail'] } }),
  ),
  preset(
    "Burn Trail: no conspire prompt without two creatures that share its colour",
    board({ you: { bf: ['Mountain*4', 'Raging Goblin', 'Grizzly Bears'], hand: ['Burn Trail'] } }),
  ),
  preset(
    'Wort, the Raidmother: two conspire prompts on Burn Trail',
    board({
      you: { bf: ['Mountain*4', 'Wort, the Raidmother', 'Raging Goblin', 'Goblin Piker', 'Goblin Warrior Token'], hand: ['Burn Trail'] },
    }),
  ),
  preset(
    'Enraging Licid: it becomes an Aura, and you can pay to make it a creature again',
    board({ you: { bf: ['Mountain*3', 'Enraging Licid', 'Grizzly Bears'] } }),
  ),
  preset(
    'Gore-House Chainwalker: unleash asks before it enters, and the counter stops it blocking',
    board({ you: { bf: ['Mountain*2'], hand: ['Gore-House Chainwalker'] }, opp: { bf: ['Grizzly Bears'] } }),
  ),
  preset(
    "Azorius Arrester: a detained creature can't use its abilities until your next turn",
    board({ you: { bf: ['Plains*2'], hand: ['Azorius Arrester'] }, opp: { bf: ['Prodigal Sorcerer'] } }),
  ),
  preset(
    'Thunderous Wrath: reveal and cast for its miracle cost',
    board({ you: { bf: ['Island*3', 'Mountain'], hand: ['Divination'], lib: ['Thunderous Wrath', 'Island'] } }),
  ),
  preset(
    'Thunderous Wrath: keeping a miracle hidden',
    board({ you: { bf: ['Island*3', 'Mountain'], hand: ['Divination'], lib: ['Thunderous Wrath', 'Island'] } }),
  ),
  preset(
    'Pegasus Stampede: buyback sacrifices a land',
    board({ you: { bf: ['Plains*3'], hand: ['Pegasus Stampede'] } }),
  ),
  preset(
    'Latchkey Faerie: its prowl cost is offered once a Rogue has hit a player',
    board({ you: { bf: ['Island*4', 'Prickly Boggart'], hand: ['Latchkey Faerie'] } }),
  ),
  preset(
    'Waterspout Weavers: kinship reveals the top card at your upkeep',
    board({ you: { bf: ['Waterspout Weavers', 'Grizzly Bears'], lib: ['Merrow Witsniper', 'Island'] } }),
  ),
  preset(
    'Silverblade Paladin: soulbond pairs it with a creature you choose',
    board({ you: { bf: ['Plains*3', 'Grizzly Bears', 'Hill Giant'], hand: ['Silverblade Paladin'] } }),
  ),
  preset(
    "Just Fate: castable only once you've been attacked",
    board({ you: { bf: ['Plains*3'], hand: ['Just Fate'] }, opp: { bf: ['Hill Giant'] } }),
  ),
  preset(
    'Surging Sentinels: ripple casts the copy it reveals for free',
    board({ you: { bf: ['Plains*3'], hand: ['Surging Sentinels'], lib: ['Surging Sentinels', 'Grizzly Bears', 'Hill Giant', 'Island'] } }),
  ),
  preset(
    "Sorcerous Sight: looking at an opponent's hand",
    board({ you: { bf: ['Island'], hand: ['Sorcerous Sight'] }, opp: { hand: ['Grizzly Bears', 'Lightning Bolt', 'Forest'] } }),
  ),
  preset(
    'Discordant Dirge: choose up to as many cards as its verse counters',
    board({
      you: { bf: ['Swamp', { name: 'Discordant Dirge', counters: { verse: 2 } }] },
      opp: { hand: ['Grizzly Bears', 'Lightning Bolt', 'Forest'] },
    }),
  ),
  preset(
    'Endless Swarm: a copy each upkeep, and no more spells',
    board({ you: { bf: ['Forest*9'], hand: ['Endless Swarm', 'Grizzly Bears', 'Forest', 'Forest'] } }),
  ),
  preset(
    'Desperate Ritual: splicing Spiritual Visit onto it',
    board({ you: { bf: ['Mountain*2', 'Plains'], hand: ['Desperate Ritual', 'Spiritual Visit'] } }),
  ),
  preset(
    'Shu Cavalry: only horsemanship blocks it',
    board({
      you: { bf: ['Shu Cavalry', 'Grizzly Bears'] },
      opp: { human: true, bf: ['Serra Angel', 'Wei Scout'] },
    }),
  ),
  preset(
    'Skyscribing: forecast from your hand in your upkeep, once a turn',
    board({ you: { bf: ['Island*6'], hand: ['Skyscribing'] } }),
  ),
  preset(
    'Greater Gargadon: sacrificing to it from exile',
    board({ you: { bf: ['Mountain', 'Grizzly Bears', 'Forest'], hand: ['Greater Gargadon'] } }),
  ),
  // --- Flip cards (2026-10-26, Champions and Betrayers of Kamigawa) --------
  preset(
    'Callow Jushi: flips into Jaraku at the end step',
    board({ you: { bf: [{ name: 'Callow Jushi', counters: { ki: 2 } }, 'Island*3'] } }),
  ),
  preset(
    'Scent of Ivy: reveal green cards from your hand, which stay there',
    board({ you: { bf: ['Forest', 'Grizzly Bears'], hand: ['Scent of Ivy', 'Llanowar Elves', 'Giant Growth', 'Lightning Bolt'] } }),
  ),
  // --- A damage trigger's "that creature" (2026-10-26, Champions of Kamigawa) -
  preset(
    'Matsu-Tribe Sniper: the flier it damages stays tapped',
    board({ you: { bf: ['Matsu-Tribe Sniper'] }, opp: { bf: ['Serra Angel'] } }),
  ),
  // --- Two kicker costs (2026-10-27, Apocalypse) ------------------------------
  preset(
    'Anavolver: kick it with either kicker, or both',
    board({ you: { bf: ['Forest*4', 'Island*2', 'Swamp'], hand: ['Anavolver'] } }),
  ),
  // --- Amplify and provoke (2026-10-27, Legions) ------------------------------
  preset(
    'Glowering Rogon: amplify reveals Beasts from your hand',
    board({ you: { bf: ['Forest*6'], hand: ['Glowering Rogon', 'Krosan Vorine', 'Brontotherium', 'Grizzly Bears'] } }),
  ),
  preset(
    'Goblin Grappler: the provoked creature has to block it',
    board({
      you: { bf: ['Goblin Grappler'] },
      opp: { human: true, bf: [{ name: 'Grizzly Bears', tapped: true }, 'Hill Giant'] },
    }),
  ),
  // --- Discard X cards as a spell's cost (2026-10-27, Torment) ---------------
  preset(
    'Sickening Dreams: choose X, then discard that many',
    board({ you: { bf: ['Swamp*2'], hand: ['Sickening Dreams', 'Wastes', 'Island', 'Mountain'] }, opp: { bf: ['Grizzly Bears'] } }),
  ),
  // --- Protection from the color of your choice (2026-10-28, grant-protection family) -
  preset(
    'Gods Willing: choose the colour as it resolves',
    board({ you: { bf: ['Plains', 'Grizzly Bears'], hand: ['Gods Willing'] } }),
  ),
  preset(
    "Flickering Ward: naming its own colour doesn't knock it off",
    board({ you: { bf: ['Plains*3', 'Grizzly Bears'], hand: ['Flickering Ward', 'Pacifism'] } }),
  ),
  // --- Variable target counts (2026-10-28, variable-target-count family) ----
  preset(
    "Heliod's Intervention: choose the mode, then X, then exactly X targets",
    board({ you: { bf: ['Plains*4'], hand: ["Heliod's Intervention"] }, opp: { bf: ['Sol Ring*3'] } }),
  ),
  preset(
    'Patch Up: only cards that fit under total mana value 3',
    board({ you: { bf: ['Plains*3'], hand: ['Patch Up'], gy: ['Grizzly Bears', 'Savannah Lions', 'Centaur Courser'] } }),
  ),
  preset(
    'Heroic Feast: up to as many targets as the life you gained',
    board({ you: { bf: ['Heroic Feast', 'Food Token', 'Wastes*2', 'Grizzly Bears*4'] } }),
  ),
  // --- Skipping an untap step (2026-10-27, recheck list R5) -----------------
  preset(
    'Avizoa: you skip your next untap step',
    board({ you: { bf: ['Avizoa', { name: 'Island', tapped: true }, { name: 'Island', tapped: true }] } }),
  ),
  // --- Naming a card (2026-10-28, the choose-card-name family) -------------
  preset(
    'Pithing Needle: name a card from the search as it enters',
    board({ you: { bf: ['Wastes'], hand: ['Pithing Needle'] }, opp: { bf: ['Prodigal Sorcerer', 'Mind Stone'] } }),
  ),
  preset(
    "Sorcerous Spyglass: see the opponent's hand before naming",
    board({
      you: { bf: ['Wastes*2'], hand: ['Sorcerous Spyglass'] },
      opp: [{ hand: ['Lightning Bolt', 'Counterspell'] }, { hand: ['Shock'] }],
    }),
  ),
  preset(
    'Alhammarret, High Arbiter: only a revealed nonland card can be named',
    board({
      you: { bf: ['Island*7'], hand: ['Alhammarret, High Arbiter'] },
      opp: { bf: ['Mountain'], hand: ['Lightning Bolt', 'Forest'] },
    }),
  ),
  preset(
    'Brain Pry: the name is chosen as it resolves, nonland only',
    board({ you: { bf: ['Swamp*2'], hand: ['Brain Pry'] }, opp: { hand: ['Lightning Bolt'] } }),
  ),
  // --- Banding (2026-10-28, the banding family) -----------------------------
  preset(
    "Benalish Hero: attack in a band, and divide the blocker's damage",
    board({ you: { bf: ['Benalish Hero', 'Grizzly Bears'] }, opp: { human: true, bf: ['Hill Giant'] } }),
  ),
  preset(
    'Benalish Hero: a band takes only one creature without banding',
    board({ you: { bf: ['Benalish Hero', 'Grizzly Bears', 'Hill Giant'] } }),
  ),
  preset(
    "Benalish Hero: the defender divides a trampler's damage",
    board({ you: { bf: ['Colossal Dreadmaw'] }, opp: { human: true, bf: ['Benalish Hero'] } }),
  ),
  // --- Searching an opponent's zones (2026-10-28, search-opponent-library family) -
  preset(
    "Bribery: take a creature from the opponent's library",
    board({ you: { bf: ['Island*5'], hand: ['Bribery'] }, opp: { lib: ['Hill Giant', 'Lightning Bolt', 'Colossal Dreadmaw'] } }),
  ),
  preset(
    "Cranial Extraction: the graveyard's copies go whatever you pick",
    board({
      you: { bf: ['Swamp*4'], hand: ['Cranial Extraction'] },
      opp: { gy: ['Lightning Bolt'], hand: ['Lightning Bolt'], lib: ['Lightning Bolt'] },
    }),
  ),
  preset(
    "Praetor's Grasp: the exiled card is yours to play, face down to Bob",
    board({ you: { bf: ['Swamp*3', 'Mountain'], hand: ["Praetor's Grasp"] }, opp: { lib: ['Lightning Bolt', 'Hill Giant'] } }),
  ),
  // --- Lost abilities, block limits, chosen types (2026-10-28, B249) ---------
  preset(
    'Two-Headed Giant of Foriys: block two attackers with one creature',
    board({ you: { bf: ['Grizzly Bears*2'] }, opp: { human: true, bf: ['Two-Headed Giant of Foriys'] } }),
  ),
  preset(
    "Lignify: the enchanted creature loses its abilities",
    board({ you: { bf: ['Forest*2'], hand: ['Lignify'] }, opp: { bf: ['Serra Angel'] } }),
  ),
  preset(
    'Mistform Stalker: it becomes the creature type you choose',
    board({ you: { bf: ['Island', 'Mistform Stalker'] } }),
  ),
  // --- Each player chooses, shared graveyards, repeating (2026-10-28, need-keys Phase 2) ---
  preset(
    'Show and Tell: both cards enter together',
    board({
      you: { bf: ['Island*3'], hand: ['Show and Tell', 'Soul Warden'] },
      opp: { hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Harsh Mercy: each player names a creature type',
    board({
      you: { bf: ['Plains*3', 'Grizzly Bears'], hand: ['Harsh Mercy'] },
      opp: { bf: ['Hill Giant', 'Elvish Visionary'] },
    }),
  ),
  preset(
    'Ad Nauseam: you decide after each card',
    board({ you: { bf: ['Swamp*5'], hand: ['Ad Nauseam'], lib: ['Hill Giant', 'Grizzly Bears'] } }),
  ),
  preset(
    "Witness the Future: only the target player's graveyard",
    board({
      you: { bf: ['Island*3'], hand: ['Witness the Future'], gy: ['Lightning Bolt'] },
      opp: { gy: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  // --- Granted statics, land types, exchanging control (2026-10-29, B253) ---
  preset(
    'Tideshaper Mystic: choose a basic land type',
    board({ you: { bf: ['Tideshaper Mystic'] }, opp: { bf: ['Yavimaya Coast'] } }),
  ),
  preset(
    'Blood Moon: nonbasic lands are Mountains',
    board({ you: { bf: ['Mountain*3', 'Yavimaya Coast', 'Forest'], hand: ['Blood Moon'] } }),
  ),
  preset(
    "Ghirapur Guide: small creatures can't block it",
    board({ you: { bf: ['Forest*3', 'Ghirapur Guide'] }, opp: { human: true, bf: ['Grizzly Bears', 'Hill Giant'] } }),
  ),
  preset(
    'Switcheroo: two creatures change hands',
    board({ you: { bf: ['Island*5', 'Grizzly Bears'], hand: ['Switcheroo'] }, opp: { bf: ['Hill Giant'] } }),
  ),
  // --- Counters chosen, modal activations, an Aura's lock (2026-10-29, B254) ---
  preset(
    'Ghave, Guru of Spores: pick the creature that gives up a counter',
    board({
      you: {
        bf: [
          { name: 'Ghave, Guru of Spores', counters: { '+1/+1': 5 } },
          { name: 'Grizzly Bears', counters: { '+1/+1': 1 } },
          'Plains',
        ],
      },
    }),
  ),
  preset(
    'Tayam, Luminous Enigma: three counters from among your creatures',
    board({
      you: {
        bf: [
          { name: 'Tayam, Luminous Enigma', counters: { vigilance: 1 } },
          { name: 'Grizzly Bears', counters: { '+1/+1': 2 } },
          { name: 'Hill Giant', counters: { '-1/-1': 1 } },
          'Plains*3',
        ],
      },
      // A four-player table: the prompt is the same at any size.
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Cankerbloom: each mode is its own activation',
    board({ you: { bf: ['Cankerbloom', 'Forest'] }, opp: { bf: ['Sol Ring', 'Glorious Anthem'] } }),
  ),
  preset(
    "Arrest: the enchanted creature's abilities can't be activated",
    board({ you: { bf: ['Plains*3', 'Prodigal Pyromancer'], hand: ['Arrest'] }, opp: { bf: ['Prodigal Pyromancer'] } }),
  ),
  // --- Targets another player chooses (2026-10-29, build-family) ---
  preset(
    'Erithizon: the defending player picks the creature',
    board({ you: { bf: ['Erithizon'] }, opp: { human: true, bf: ['Grizzly Bears'] } }),
  ),
  // --- Separating into piles (2026-10-29, build-family) ---
  preset(
    "Fact or Fiction: of two opponents, you name who separates once you've seen the cards",
    board({
      you: {
        bf: ['Island*4'],
        hand: ['Fact or Fiction'],
        lib: ['Grizzly Bears', 'Shock', 'Counterspell', 'Llanowar Elves', 'Craw Wurm'],
      },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Steam Augury: of two opponents, you name who chooses once the piles are made',
    board({
      you: {
        bf: ['Island*2', 'Mountain*2'],
        hand: ['Steam Augury'],
        lib: ['Grizzly Bears', 'Shock', 'Counterspell', 'Llanowar Elves', 'Craw Wurm'],
      },
      opp: [{}, {}],
    }),
  ),
  preset(
    'Fact or Fiction: choose the pile for your hand',
    board({
      you: {
        bf: ['Island*4'],
        hand: ['Fact or Fiction'],
        lib: ['Grizzly Bears', 'Shock', 'Counterspell', 'Llanowar Elves', 'Craw Wurm'],
      },
    }),
  ),
  preset(
    'Curator of Destinies: separate into a face-down and a face-up pile',
    board({
      you: {
        bf: ['Island*6'],
        hand: ['Curator of Destinies'],
        lib: ['Grizzly Bears', 'Shock', 'Counterspell', 'Llanowar Elves', 'Craw Wurm'],
      },
      // A four-player table: you choose which opponent chooses.
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    "Liliana of the Veil: separate an opponent's permanents on the board",
    board({
      you: { bf: [{ name: 'Liliana of the Veil', counters: { loyalty: 6 } }] },
      opp: { bf: ['Craw Wurm', 'Grizzly Bears', 'Llanowar Elves', 'Forest*2'] },
    }),
  ),
  // --- The chosen player (2026-10-29, build-family) ---
  preset(
    'Black Vise: choose an opponent, named on the card',
    // A four-player table: three opponents to choose among.
    board({ you: { bf: ['Wastes'], hand: ['Black Vise'] }, opp: [{}, {}, {}] }),
  ),
  // --- A may another player answers (2026-11-03, build-family) ---
  preset(
    'Sin Prodder: each opponent is asked in turn, and the first yes ends it',
    // Dave's end step, so your upkeep is one pass away; Dave, the bot, is never
    // asked if Carol says yes.
    board({
      you: { bf: ['Sin Prodder'], lib: ['Grizzly Bears'] },
      opp: [{ human: true }, { human: true }, {}],
      turn: 2,
      step: 'end',
    }),
  ),
  preset(
    'Distant Memories: the first opponent to say yes gives you the card',
    board({
      you: { bf: ['Island*4'], hand: ['Distant Memories'], lib: ['Sol Ring', 'Grizzly Bears'] },
      opp: [{ human: true }, { human: true }, {}],
    }),
  ),
  preset(
    'Distant Memories: if no opponent says yes, you draw three',
    board({
      you: { bf: ['Island*4'], hand: ['Distant Memories'], lib: ['Sol Ring', 'Grizzly Bears', 'Forest*3'] },
      opp: [{ human: true }, { human: true }],
    }),
  ),
  preset(
    "Arcum Dagsson: the sacrificed creature's controller decides on the search",
    board({
      you: { bf: ['Arcum Dagsson'] },
      opp: [{ human: true, bf: ['Ornithopter'], lib: ['Sol Ring'] }, {}, {}],
    }),
  ),
  preset(
    "Farrel's Mantle: its controller targets, the creature's controller answers",
    // Bob's Aura on your Bears: the ability is Bob's, the question yours.
    board({
      you: { bf: ['Grizzly Bears'] },
      opp: [{ human: true, bf: [{ name: "Farrel's Mantle", attach: 'Grizzly Bears' }, 'Hill Giant'] }, { bf: ['Hill Giant'] }, {}],
    }),
  ),
  // --- A secret choice (2026-11-03, build-family) ---
  preset(
    'Guardian Archon: secretly choose an opponent, hidden from the others',
    // A four-player table: three opponents to choose among, and three seats
    // that mustn't see the answer.
    board({ you: { bf: ['Plains*6'], hand: ['Guardian Archon'] }, opp: [{ human: true }, {}, {}] }),
  ),
  preset(
    'Guardian Archon: revealing shows the player to everyone',
    board({ you: { bf: ['Plains*6', 'Grizzly Bears'], hand: ['Guardian Archon'] }, opp: { human: true, bf: ['Forest'] } }),
  ),
  preset(
    'Stalking Leonin: secretly choose as its ability resolves',
    board({ you: { bf: ['Plains*3'], hand: ['Stalking Leonin'] }, opp: [{ human: true }, {}] }),
  ),
  preset(
    'A Killer Among Us: secretly choose a creature type',
    board({ you: { bf: ['Forest*5'], hand: ['A Killer Among Us'] }, opp: { human: true } }),
  ),
  preset(
    'Goblin Game: nobody sees how many you hid until all are in',
    board({ you: { bf: ['Mountain*7'], hand: ['Goblin Game'] }, opp: { bf: ['Forest'] } }),
  ),
  // --- Companion (2026-11-01, build-family) ---
  preset(
    'Companion: choose one to reveal before the game',
    board({ you: { bf: ['Forest*3'], askCompanion: ['Keruga, the Macrosage', 'Kaheera, the Orphanguard'] } }),
  ),
  preset(
    'Companion: declining reveals nothing',
    board({ you: { bf: ['Forest*3'], askCompanion: ['Keruga, the Macrosage'] } }),
  ),
  preset(
    'Companion: pay to put it into your hand',
    // A fourth Forest, so you've something left to do and it stays your turn.
    board({ you: { bf: ['Forest*4'], companion: 'Keruga, the Macrosage' } }),
  ),
  preset(
    'Companion: not without the mana',
    board({ you: { bf: ['Forest*2'], companion: 'Keruga, the Macrosage' } }),
  ),
  preset(
    'Companion: only with the stack empty in your main phase',
    board({ you: { bf: ['Forest*3'], companion: 'Keruga, the Macrosage' }, step: 'begin-combat' }),
  ),
  preset(
    'Companion: every player can see it',
    // A four-player table: Bob, across it, can look at Alice's companion.
    board({ you: { bf: ['Forest*3'], companion: 'Keruga, the Macrosage' }, opp: [{ human: true }, {}, {}] }),
  ),
  preset(
    'Companion: beside a commander, with no sideboard',
    board({ you: { cmd: ['Aesi, Tyrant of Gyre Strait'], bf: ['Forest*4'], companion: 'Keruga, the Macrosage' } }),
  ),
  preset(
    // A bug report (2026-11-30): a blitzed deck's companion never reached the
    // game. A blitz's table: your commander and companion against three bots.
    'Companion: To hand at a four-player Commander table',
    board({
      you: { cmd: ['Arahbo, Roar of the World'], bf: ['Forest*2', 'Plains*2'], companion: 'Kaheera, the Orphanguard' },
      opp: [{}, {}, {}],
    }),
  ),
  // --- Cards outside the game: the sideboard (2026-10-30, build-family) ---
  preset(
    'Burning Wish: take a sorcery from your sideboard',
    board({
      you: { bf: ['Mountain*2'], hand: ['Burning Wish'], side: ['Demonic Tutor', 'Lightning Bolt', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Your sideboard: only you can look at it',
    // A four-player table: every opponent sees the count, nobody the cards.
    board({ you: { bf: ['Wastes'], side: ['Demonic Tutor', 'Lightning Bolt'] }, opp: [{ human: true }, {}, {}] }),
  ),
  preset(
    'Coax from the Blind Eternities: an Eldrazi from your sideboard or from exile',
    board({
      you: {
        bf: ['Island*3'],
        hand: ['Coax from the Blind Eternities'],
        exile: ['Artisan of Kozilek'],
        side: ['Angelic Aberration', 'Lightning Bolt'],
      },
    }),
  ),
  preset(
    'Study Break: learn fetches a Lesson from your sideboard',
    // A card in hand, so there's something to discard and the question is asked.
    board({ you: { bf: ['Plains*2'], hand: ['Study Break', 'Wastes'], side: ['Academic Probation', 'Grizzly Bears'] } }),
  ),
  // --- A value chosen as it resolves (2026-10-30, build-family) ---
  preset(
    'Void: choose a number as it resolves',
    // A four-player table: the target is any opponent, chosen as it's cast.
    board({
      you: { bf: ['Swamp*4', 'Mountain'], hand: ['Void'] },
      opp: [{ bf: ['Grizzly Bears', 'Mind Stone', 'Llanowar Elves'], hand: ['Grizzly Bears', 'Lightning Bolt'] }, {}, {}],
    }),
  ),
  preset(
    'Persecute: choose a color as it resolves',
    board({
      you: { bf: ['Swamp*4'], hand: ['Persecute'] },
      opp: { hand: ['Lightning Bolt', 'Lightning Helix', 'Grizzly Bears', 'Forest'] },
    }),
  ),
  preset(
    'Blood Oath: choose a card type',
    board({
      you: { bf: ['Mountain*4'], hand: ['Blood Oath'] },
      opp: { hand: ['Grizzly Bears', 'Llanowar Elves', 'Lightning Bolt', 'Forest'] },
    }),
  ),
  preset(
    'Ichormoon Gauntlet: choose a counter on the target',
    board({
      you: {
        bf: [
          'Ichormoon Gauntlet',
          'Mountain',
          { name: 'Grizzly Bears', counters: { '+1/+1': 2, shield: 1 } },
        ],
        hand: ['Lightning Bolt'],
      },
    }),
  ),
  // --- Blocking minimums and "all or none" (2026-10-30, build-family) ---
  preset(
    'Troll of Khazad-dûm: it takes three blockers',
    board({
      you: { bf: ['Troll of Khazad-dûm'] },
      opp: { human: true, bf: ['Grizzly Bears', 'Hill Giant', 'Gray Ogre'] },
    }),
  ),
  preset(
    "Tromokratis: all of Bob's creatures block it, or none",
    board({ you: { bf: ['Tromokratis'] }, opp: { human: true, bf: ['Grizzly Bears', 'Hill Giant'] } }),
  ),
  // --- A mode chosen more than once (2026-10-30, build-family) ---
  preset(
    'Fiery Confluence: choose the same mode three times',
    board({
      you: { bf: ['Mountain*4'], hand: ['Fiery Confluence'] },
      opp: { bf: ['Grizzly Bears', 'Sol Ring'] },
    }),
  ),
  preset(
    'Mystic Confluence: one mode twice, each with its own target, four players',
    board({
      you: { bf: ['Island*5'], hand: ['Mystic Confluence'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Hill Giant'] }, { bf: ['Gray Ogre'] }],
    }),
  ),
  // --- Combat damage as though unblocked (2026-10-30, build-family) ---
  preset(
    'Thorn Elemental: all of its damage past a blocker',
    board({ you: { bf: ['Thorn Elemental'] }, opp: { human: true, bf: ['Grizzly Bears'] } }),
  ),
  preset(
    'Siege Behemoth: each blocked attacker its own choice, four players',
    board({
      you: { bf: ['Siege Behemoth', 'Grizzly Bears'] },
      opp: [{ human: true, bf: ['Wall of Denial', 'Hill Giant'] }, { bf: ['Gray Ogre'] }, { bf: ['Forest'] }],
    }),
  ),
  // --- Assist (2026-10-31, build-family) ---
  preset(
    'Charging Binox: Bob helps pay',
    board({ you: { bf: ['Forest*4'], hand: ['Charging Binox'] }, opp: { human: true, bf: ['Island*5'] } }),
  ),
  preset(
    'Charging Binox: too little help undoes the cast',
    board({ you: { bf: ['Forest*4'], hand: ['Charging Binox'] }, opp: { human: true, bf: ['Island*5'] } }),
  ),
  preset(
    'Gang Up: Carol helps pay for X, four players',
    board({
      you: { bf: ['Swamp*2'], hand: ['Gang Up'] },
      opp: [{ bf: ['Gray Ogre'] }, { human: true, bf: ['Island*3'] }, { bf: ['Grizzly Bears'] }],
    }),
  ),
  // --- Choices by other players (2026-10-31, build-family) ---
  preset(
    'Evangelize: Bob picks the creature you take',
    board({ you: { bf: ['Plains*5'], hand: ['Evangelize'] }, opp: { human: true, bf: ['Grizzly Bears', 'Hill Giant'] } }),
  ),
  preset(
    'Magus of the Arena: Bob picks the creature it fights',
    board({ you: { bf: ['Mountain*3', 'Magus of the Arena'] }, opp: { human: true, bf: ['Grizzly Bears', 'Hill Giant'] } }),
  ),
  preset(
    'Library of Lat-Nam: Bob picks the mode',
    board({ you: { bf: ['Island*5'], hand: ['Library of Lat-Nam'] }, opp: { human: true, bf: ['Forest'] } }),
  ),
  preset(
    "Barrin's Spite: Bob picks the one he sacrifices",
    board({
      you: { bf: ['Island*2', 'Swamp*2'], hand: ["Barrin's Spite"] },
      opp: { human: true, bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Wake to Slaughter: Bob picks the card for your hand',
    board({
      you: { bf: ['Swamp*3', 'Mountain*2'], hand: ['Wake to Slaughter'], gy: ['Grizzly Bears', 'Hill Giant'] },
      opp: { human: true, bf: ['Forest'] },
    }),
  ),
  preset(
    'Volcanic Offering: Carol picks the other two, four players',
    board({
      you: { bf: ['Mountain*5', 'Badlands'], hand: ['Volcanic Offering'] },
      opp: [
        { bf: ['Tropical Island', 'Hill Giant'] },
        { human: true, bf: ['Volcanic Island', 'Grizzly Bears'] },
        { bf: ['Savannah', 'Gray Ogre'] },
      ],
    }),
  ),
  // --- Energy paid in an amount you choose (2026-10-31, need-keys Phase 2) --------
  preset(
    'Harnessed Lightning: pay any amount of energy',
    board({ you: { bf: ['Mountain*2'], hand: ['Harnessed Lightning'] }, opp: { bf: ['Hill Giant'] } }),
  ),
  preset(
    'Territorial Aetherkite: one or more energy, then damage to each other creature',
    board({ you: { bf: ['Mountain*6'], hand: ['Territorial Aetherkite'] }, opp: { bf: ['Grizzly Bears', 'Hill Giant'] } }),
  ),
  preset(
    'Territorial Aetherkite: damage to each other creature, four players',
    board({
      you: { bf: ['Mountain*6'], hand: ['Territorial Aetherkite'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Hill Giant'] }, { bf: ['Grizzly Bears', 'Hill Giant'] }],
    }),
  ),
  preset(
    'Primal Prayers: a small creature for one energy',
    board({ you: { bf: ['Forest*6'], hand: ['Primal Prayers', 'Grizzly Bears'] } }),
  ),
  preset(
    'Amped Raptor: casting the exiled card for energy',
    board({ you: { bf: ['Mountain*2'], hand: ['Amped Raptor'], lib: ['Grizzly Bears'] } }),
  ),
  // --- Cards a player owns, taken from exile (2026-10-31, need-keys Phase 2) ------
  preset(
    "Void Attendant: choose which of an opponent's exiled cards goes to their graveyard",
    board({
      you: { bf: ['Void Attendant', 'Forest*2'], exile: ['Grizzly Bears'] },
      opp: { exile: ['Hill Giant', 'Lightning Bolt'] },
    }),
  ),
  preset(
    'Void Attendant: a face-down exiled card is picked as its back, four players',
    board({
      you: { bf: ['Void Attendant', 'Forest*2'] },
      opp: [
        { lib: ['Hill Giant', 'Lightning Bolt'] },
        { human: true, bf: ['Swamp*3'], hand: ['Decadent Dragon'] },
        {},
      ],
    }),
  ),
  // --- Graveyard cast permissions, granted casting abilities (2026-10-31, need-keys Phase 2)
  preset(
    "Spectral Arcanist: casting a spell from an opponent's graveyard",
    board({ you: { bf: ['Island*4'], hand: ['Spectral Arcanist'] }, opp: { gy: ['Opt', 'Divination'] } }),
  ),
  preset(
    'Inspiring Statuary: convoke and improvise on one spell',
    board({
      you: {
        bf: ['Inspiring Statuary', 'Llanowar Elves*2', 'Ornithopter*3', 'Wastes*2'],
        hand: ['Siege Wurm'],
      },
    }),
  ),
  // --- A library search's finds, card by card (2026-10-31, need-keys Phase 2) ------
  preset(
    "Jarad's Orders: pick which of the two finds goes to your hand",
    board({
      you: { bf: ['Swamp*2', 'Forest*2'], hand: ["Jarad's Orders"], lib: ['Grizzly Bears', 'Llanowar Elves'] },
    }),
  ),
  // --- Two typecyclings, and flashback that taps or discards (2026-11-03, need-keys Phase 2) --
  preset(
    'Valley Rannet: choose which land type to cycle for',
    board({ you: { bf: ['Wastes', 'Wastes'], hand: ['Valley Rannet'], lib: ['Mountain', 'Forest', 'Grizzly Bears'] } }),
  ),
  preset(
    'Battle Screech: tap three white creatures for its flashback',
    board({
      you: {
        bf: ['Savannah Lions', 'Serra Angel', { name: 'White Knight', sick: true }, 'Wall of Omens', 'Grizzly Bears'],
        gy: ['Battle Screech'],
      },
    }),
  ),
  preset(
    'Conflagrate: flashback announces X and discards that many, four players',
    board({
      you: { bf: ['Mountain', 'Mountain'], hand: ['Grizzly Bears', 'Hill Giant', 'Llanowar Elves'], gy: ['Conflagrate'] },
      opp: [{}, {}, {}],
    }),
  ),
  // --- Costs to attack paid in permanents (2026-11-03, need-keys Phase 2) ------------
  preset(
    'Exalted Dragon: choose the land it costs to attack',
    board({ you: { bf: ['Exalted Dragon', 'Plains', 'Forest', 'Swamp'] } }),
  ),
  preset(
    'Reclamation: one land for each black attacker, four players',
    board({
      you: { bf: ['Vampire Nighthawk', 'Vampire Nighthawk', 'Grizzly Bears', 'Swamp', 'Island', 'Mountain'] },
      opp: [{ bf: ['Reclamation'] }, {}, {}],
    }),
  ),
  preset(
    'Floodtide Serpent: return an enchantment to attack',
    board({ you: { bf: ['Floodtide Serpent', 'Propaganda', 'Ghostly Prison'] } }),
  ),
  // --- Ashnod the Uncaring (2026-11-03, need-keys Phase 2) ----------------------------
  preset(
    'Ashnod the Uncaring: copy an ability that sacrificed a permanent',
    board({ you: { bf: ['Ashnod the Uncaring', 'Mogg Fanatic'] } }),
  ),
  // --- Enlist (2026-10-31, need-keys Phase 2) ---------------------------------------
  preset(
    'Coalition Warbrute: enlist a creature as it attacks',
    board({ you: { bf: ['Coalition Warbrute', 'Hill Giant', { name: 'Grizzly Bears', sick: true }] } }),
  ),
  preset(
    'Aradesh, the Founder: an attacker that enlisted gains double strike, four players',
    board({ you: { bf: ['Aradesh, the Founder', 'Coalition Warbrute', 'Grizzly Bears'] }, opp: [{}, {}, {}] }),
  ),
  // --- Who crewed what (2026-10-31, need-keys Phase 2) ------------------------------
  preset(
    "Revoke Privileges: the enchanted creature can't crew",
    board({
      you: { bf: ["Smuggler's Copter", 'Grizzly Bears', 'Hill Giant'] },
      opp: { bf: [{ name: 'Revoke Privileges', attach: 'Hill Giant' }] },
    }),
  ),
  preset(
    'Speedway Fanatic: the Vehicle it crews gains haste',
    board({ you: { bf: ['Speedway Fanatic', { name: "Smuggler's Copter", sick: true }] } }),
  ),
  // --- Choices across zones, one card a slot (2026-10-31, need-keys Phase 2) ---------
  preset(
    'Agonizing Remorse: one choice over a hand and a graveyard',
    board({
      you: { bf: ['Swamp*2'], hand: ['Agonizing Remorse'] },
      opp: { hand: ['Forest', 'Grizzly Bears'], gy: ['Hill Giant'] },
    }),
  ),
  preset(
    'Atraxa, Grand Unifier: a card of each card type',
    board({
      you: {
        bf: ['Forest', 'Plains', 'Island', 'Swamp', 'Wastes*3'],
        hand: ['Atraxa, Grand Unifier'],
        lib: [
          'Ornithopter',
          'Grizzly Bears',
          'Sol Ring',
          'Lightning Bolt',
          'Divination',
          'Pacifism',
          'Llanowar Elves',
          'Hill Giant',
          'Forest',
          'Island',
        ],
      },
    }),
  ),
  // --- Another player chooses (2026-11-01, need-keys Phase 2) -------------------------
  preset(
    "Zimone's Experiment: each chosen card goes by what it is",
    board({
      you: {
        bf: ['Forest*4'],
        hand: ["Zimone's Experiment"],
        lib: ['Grizzly Bears', 'Forest', 'Sol Ring', 'Divination', 'Island'],
      },
    }),
  ),
  preset(
    'Intuition: the target opponent chooses among your finds',
    board({
      you: { bf: ['Island*3'], hand: ['Intuition'], lib: ['Serra Angel', 'Hill Giant', 'Sol Ring', 'Divination'] },
      opp: { human: true },
    }),
  ),
  preset(
    'Realms Uncharted: you choose the opponent after finding',
    board({
      you: { bf: ['Forest*3'], hand: ['Realms Uncharted'], lib: ['Forest', 'Island', 'Swamp', 'Plains'] },
      opp: [{}, { human: true }, {}],
    }),
  ),
  preset(
    'Drana, the Last Bloodchief: the defending player chooses in your graveyard',
    board({
      you: { bf: ['Drana, the Last Bloodchief'], gy: ['Grizzly Bears', 'Hill Giant', 'Isamaru, Hound of Konda'] },
      opp: { human: true },
    }),
  ),
  preset(
    'Dredge the Mire: nothing enters until the last opponent has chosen',
    board({
      you: { bf: ['Swamp*4'], hand: ['Dredge the Mire'] },
      opp: [
        { human: true, gy: ['Grizzly Bears', 'Hill Giant'] },
        { human: true, gy: ['Serra Angel', 'Llanowar Elves'] },
        { human: true, gy: ['Air Elemental', 'Ornithopter'] },
      ],
    }),
  ),
  preset(
    "Baird, Steward of Argive: a planeswalker costs mana to attack, another player's doesn't",
    board({
      you: { bf: ['Grizzly Bears', 'Forest'] },
      opp: [{ bf: ['Baird, Steward of Argive', 'Ajani, Caller of the Pride'] }, { bf: ['Ajani, Caller of the Pride'] }, {}],
    }),
  ),
  preset(
    'Karoo: return an untapped Plains or sacrifice it',
    board({
      you: { bf: [{ name: 'Plains', n: 1 }, { name: 'Plains', tapped: true }], hand: ['Karoo'] },
    }),
  ),
  preset(
    'Sivitri, Dragon Master: attacking costs life',
    board({
      you: { bf: ['Sivitri, Dragon Master'] },
      opp: { human: true, bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    "Mindslaver: you play Bob's next turn, with his cards and his mana",
    board({
      you: { bf: ['Mindslaver', 'Wastes*4', 'Swamp*2'] },
      opp: { bf: ['Forest*2'], hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Mindslaver: at a table of four, the others see nothing of it',
    board({
      you: { bf: ['Mindslaver', 'Wastes*4'] },
      opp: [{ bf: ['Forest*2'], hand: ['Grizzly Bears'] }, { human: true }, {}],
    }),
  ),
  preset(
    'Mindslaver: Bob controls you, and you may still concede',
    board({
      you: { bf: ['Forest*2'], hand: ['Grizzly Bears'] },
      opp: { human: true, bf: ['Mindslaver', 'Wastes*4'] },
      turn: 0,
    }),
  ),
  preset(
    "Secret of Bloodbending: only Bob's combat is yours",
    board({
      you: { bf: ['Island*4'], hand: ['Secret of Bloodbending'] },
      opp: { bf: ['Grizzly Bears', 'Forest'] },
    }),
  ),
  preset(
    "Emrakul, the Promised End: Bob's next turn is yours, then he takes another",
    board({
      you: { bf: ['Wastes*13'], hand: ['Emrakul, the Promised End'] },
      opp: { bf: ['Forest'] },
    }),
  ),
  preset(
    "Master Warcraft: you choose how Bob's creatures block",
    board({
      you: { bf: ['Grizzly Bears', 'Mountain*4'], hand: ['Master Warcraft'] },
      opp: { bf: ['Hill Giant'], hand: ['Serra Angel'] },
    }),
  ),
  preset(
    "Master Warcraft: you name Bob's attackers",
    board({
      you: { bf: ['Mountain*4'], hand: ['Master Warcraft'] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'] },
      turn: 0,
    }),
  ),
  preset(
    'Master Warcraft: you name the group, Bob sends it at a planeswalker',
    board({
      you: { bf: ['Mountain*4', 'Liliana of the Veil'], hand: ['Master Warcraft'] },
      opp: { human: true, bf: ['Grizzly Bears', 'Hill Giant'] },
      turn: 0,
    }),
  ),
  preset(
    "Brutal Hordechief: Bob's creatures must block, and you choose how",
    board({
      you: { bf: ['Brutal Hordechief', 'Mountain*5'] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Invigorate: you choose which opponent gains the life',
    board({
      you: { bf: ['Forest', 'Grizzly Bears'], hand: ['Invigorate'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Snuff Out: 4 life beside its mana cost',
    board({
      you: { bf: ['Swamp*4'], hand: ['Snuff Out'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Liquid Fire: choose a number as you cast it',
    board({
      you: { bf: ['Mountain*6'], hand: ['Liquid Fire'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Wheel of Misfortune: your number stays secret until everyone has chosen',
    board({
      you: { bf: ['Mountain*3'], hand: ['Wheel of Misfortune', 'Grizzly Bears'] },
      opp: { hand: ['Hill Giant'] },
    }),
  ),
  preset(
    'Wheel of Misfortune: four numbers revealed together',
    board({
      you: { bf: ['Mountain*3'], hand: ['Wheel of Misfortune', 'Grizzly Bears'] },
      opp: [{ hand: ['Hill Giant'] }, { hand: ['Hill Giant'] }, { hand: ['Hill Giant'] }],
    }),
  ),
  preset(
    'Choice of Damnations: Bob chooses the number, you choose what it costs him',
    board({
      you: { bf: ['Swamp*6'], hand: ['Choice of Damnations'] },
      opp: { human: true, bf: ['Hill Giant', 'Grizzly Bears', 'Forest', 'Mountain'] },
    }),
  ),
  preset(
    'Diminishing Returns: each player chooses how many to draw, in turn',
    board({
      you: { bf: ['Island*4'], hand: ['Diminishing Returns', 'Grizzly Bears'], gy: ['Hill Giant'] },
      opp: { hand: ['Hill Giant'] },
    }),
  ),
  preset(
    'Shapeshifter: a new number at your upkeep',
    board({
      you: { bf: ['Wastes*6'], hand: ['Shapeshifter'] },
    }),
  ),
  preset(
    'Volcano Hellion: damage of your choice to you and a target creature',
    board({
      you: { bf: ['Mountain*4'], hand: ['Volcano Hellion'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Marshland Bloodcaster: two alternative costs, paying the second',
    board({
      you: { bf: ['Marshland Bloodcaster', 'Swamp*2', 'Island*2'], hand: ['Gush'] },
    }),
  ),
  preset(
    'Necrotic Fumes: the creature you pick is exiled, not sacrificed',
    board({
      you: { bf: ['Swamp*3', 'Grizzly Bears', 'Llanowar Elves'], hand: ['Necrotic Fumes'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    "Rout: on Bob's turn it costs {2} more",
    board({
      you: { bf: ['Plains*7'], hand: ['Rout'] },
      opp: { bf: ['Grizzly Bears'] },
      turn: 0,
    }),
  ),
  preset(
    "Fortunate Few: each player's choice survives, the rest are destroyed",
    board({
      you: { bf: ['Plains*5', 'Grizzly Bears'], hand: ['Fortunate Few'] },
      opp: [{ bf: ['Hill Giant', 'Llanowar Elves'] }, { bf: ['Serra Angel'] }, { bf: ['Elite Vanguard'] }],
    }),
  ),
  preset(
    'Time Stop: the turn ends at once',
    board({
      you: { bf: ['Island*6', 'Grizzly Bears'], hand: ['Time Stop'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Silent Arbiter: only one creature can attack',
    board({
      you: { bf: ['Silent Arbiter', 'Grizzly Bears'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    "Dragon's Prey: {2} more for a Dragon, so 3 mana can't aim at one",
    board({
      you: { bf: ['Swamp*3'], hand: ["Dragon's Prey"] },
      opp: { bf: ['Grizzly Bears', 'Shivan Dragon'] },
    }),
  ),
  preset(
    'Street Wraith: cycling by paying 2 life, with no mana',
    board({
      you: { hand: ['Street Wraith'] },
      opp: {},
    }),
  ),
  preset(
    'Shark Typhoon: cycling for X makes an X/X Shark',
    board({
      you: { bf: ['Island*5'], hand: ['Shark Typhoon'] },
      opp: {},
    }),
  ),
  preset(
    'Omniscience: a spell from your hand is cast free',
    board({
      you: { bf: ['Omniscience'], hand: ['Grizzly Bears'] },
      opp: {},
    }),
  ),
  preset(
    'Jodah, Archmage Eternal: its cost is a choice beside the mana cost',
    board({
      you: { bf: ['Jodah, Archmage Eternal', 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest'], hand: ['Grizzly Bears'] },
      opp: {},
    }),
  ),
  preset(
    "Aluren: any player may cast with it, here Bob's Aluren for you",
    board({
      you: { hand: ['Grizzly Bears', 'Hill Giant'] },
      opp: [{ bf: ['Aluren'] }, {}, {}],
    }),
  ),
  // --- Before the first turn (openingHands): mulligans, opening-hand actions -------
  preset(
    'Serum Powder: exile your hand and draw as many',
    board({
      openingHands: true,
      you: { hand: ['Serum Powder', 'Forest*6'], lib: POWDER_NEXT_HAND },
    }),
  ),
  preset(
    'Serum Powder: at a four-player table',
    board({
      openingHands: true,
      you: { hand: ['Serum Powder', 'Forest*6'], lib: POWDER_NEXT_HAND },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Mulligan: you can go no further than an empty hand',
    board({ openingHands: true, you: {} }),
  ),
  preset(
    'Leyline Axe: begin the game with it on the battlefield',
    board({
      openingHands: true,
      you: { hand: ['Leyline Axe', 'Forest*6'] },
    }),
  ),
  preset(
    'Providence: revealed, your life becomes 26 at the first upkeep',
    board({
      openingHands: true,
      you: { hand: ['Providence', 'Forest*6'] },
    }),
  ),
  // --- A search of the hand and graveyard too (2026-11-02, need-keys Phase 2) ---
  preset(
    'Boonweaver Giant: choose which of your graveyard, hand and library to search',
    board({
      you: {
        bf: ['Plains*7'],
        hand: ['Boonweaver Giant', 'Pacifism'],
        gy: ['Rancor'],
        lib: ['Holy Strength', 'Forest', 'Forest'],
      },
    }),
  ),
  preset(
    'Leyline of Sanctity: the starting player acts first, at four players',
    board({
      openingHands: true,
      turn: 0,
      you: { hand: ['Leyline Axe', 'Forest*6'] },
      opp: [{ hand: BOT_KEEPS_LEYLINE }, {}, {}],
    }),
  ),
  preset(
    'Gemstone Caverns: not the starting player, so it begins on the battlefield and exiles a card',
    board({
      openingHands: true,
      turn: 0,
      you: { hand: ['Gemstone Caverns', 'Shock', 'Forest*5'] },
    }),
  ),
  preset(
    'Gemstone Caverns: the starting player isn\'t offered it',
    board({
      openingHands: true,
      you: { hand: ['Gemstone Caverns', 'Shock', 'Forest*5'] },
    }),
  ),
  preset(
    'Gemstone Caverns: at four players, you\'re asked after the starting player',
    board({
      openingHands: true,
      turn: 0,
      you: { hand: ['Gemstone Caverns', 'Shock', 'Forest*5'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Sylvan Library: draw two more, then pay 4 life or put each back on top',
    board({
      step: 'upkeep',
      you: { bf: ['Sylvan Library'], hand: ['Grizzly Bears'], lib: ['Forest', 'Island', 'Swamp'] },
    }),
  ),
  preset(
    'Sylvan Library: at four players, both cards go back and the second picked is on top',
    board({
      step: 'upkeep',
      you: { bf: ['Sylvan Library'], hand: ['Grizzly Bears'], lib: ['Forest', 'Island', 'Swamp'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Arena of Glory: exerted, its mana gives a creature spell haste',
    board({
      you: { bf: ['Mountain', 'Arena of Glory'], hand: ['Goblin Piker'] },
    }),
  ),
  preset(
    'Harvest Pyre: X is announced, and exiles that many cards from your graveyard',
    board({
      you: { bf: ['Mountain*2'], hand: ['Harvest Pyre'], gy: ['Island*3'] },
      opp: [{ bf: ['Craw Wurm'] }],
    }),
  ),
  preset(
    'Redemptor Dreadnought: you may exile a creature card as you cast it',
    board({
      you: { bf: ['Island*5'], hand: ['Redemptor Dreadnought'], gy: ['Hill Giant', 'Island'] },
    }),
  ),
  preset(
    'Bane of the Living: choose X as you turn it face up',
    board({
      you: { bf: ['Swamp*7'], hand: ['Bane of the Living'] },
      opp: [{ bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    'Watcher of the Roost: turn it face up by revealing a white card',
    board({
      you: { bf: ['Plains*3'], hand: ['Watcher of the Roost', 'Savannah Lions', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Exiled Doomsayer: a morph cost costs {2} more',
    board({
      you: { bf: ['Forest*7', 'Exiled Doomsayer'], hand: ['Den Protector'] },
    }),
  ),
  preset(
    'Bane of the Living: choose X at four players',
    board({
      you: { bf: ['Swamp*7'], hand: ['Bane of the Living'] },
      opp: [{ bf: ['Hill Giant'] }, {}, {}],
    }),
  ),
  preset(
    'Collected Conjuring: up to two spells, the count on the offer',
    board({
      you: {
        hand: ['Collected Conjuring'],
        bf: ['Island', 'Mountain', 'Wastes*2'],
        lib: ['Divination', "Night's Whisper", 'Preordain', 'Wrath of God', 'Lightning Bolt', 'Grizzly Bears'],
      },
    }),
  ),
  preset(
    'Primeval Spawn: a running total of mana value',
    board({
      you: {
        hand: ['Terminate'],
        bf: ['Primeval Spawn', 'Mountain', 'Swamp'],
        lib: ['Pelakka Wurm', 'Wrath of God', 'Divination', 'Wastes*7'],
      },
    }),
  ),
  preset(
    'Primeval Spawn: exiled instead of entering when no mana was spent',
    board({
      you: { bf: [{ name: 'Ashiok, Nightmare Muse', counters: { loyalty: 7 } }] },
      opp: { exile: ['Primeval Spawn'] },
    }),
  ),
  preset(
    'Uldaros Theorix: copies under a total',
    board({
      you: {
        hand: ['Uldaros Theorix'],
        bf: ['Island', 'Swamp*2', 'Wastes*3'],
        gy: ['Grizzly Bears', 'Divination'],
      },
    }),
  ),
  preset(
    'Ashiok, Nightmare Muse: three spells from what opponents own in exile, at four players',
    board({
      you: { bf: [{ name: 'Ashiok, Nightmare Muse', counters: { loyalty: 7 } }], exile: ['Wrath of God'] },
      opp: [{ exile: ['Divination', 'Preordain'] }, { exile: ["Night's Whisper"] }, { exile: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Quarry Hauler: another counter or one fewer, kind by kind',
    board({
      you: {
        hand: ['Quarry Hauler'],
        bf: ['Forest', 'Wastes*3', { name: 'Grizzly Bears', counters: { '+1/+1': 2, stun: 1 } }],
      },
    }),
  ),
  preset(
    'Powerful Broker: another counter of each kind, on a player',
    board({
      you: { bf: ['Powerful Broker'] },
      opp: { poison: 3 },
    }),
  ),
  preset(
    'Sen Triplets: cast a spell from the opponent\'s revealed hand',
    board({
      you: { bf: ['Sen Triplets', 'Island*3'], lib: ['Island*4'] },
      opp: { hand: ['Divination', 'Forest'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Sen Triplets: at four players only the chosen opponent\'s hand opens',
    board({
      you: { bf: ['Sen Triplets', 'Island*3'], lib: ['Island*4'] },
      opp: [{ hand: ['Divination'] }, { hand: ['Divination', 'Forest'] }, {}],
      turn: 2,
      step: 'end',
    }),
  ),
  preset(
    'Silent-Blade Oni: look at the hand and cast a spell from it free',
    board({
      you: { bf: ['Silent-Blade Oni'], lib: ['Island*4'] },
      opp: { hand: ['Divination', 'Island'] },
    }),
  ),
  preset(
    'Silent-Blade Oni: a hand with nothing to cast is still looked at',
    board({
      you: { bf: ['Silent-Blade Oni'] },
      opp: { hand: ['Island*2'] },
    }),
  ),
  preset(
    'Zara: a creature from the hand joins the attack',
    board({
      you: { bf: ['Zara, Renegade Recruiter'] },
      opp: { hand: ['Grizzly Bears', 'Island'] },
    }),
  ),
  preset(
    'Panglacial Wurm: cast it while searching',
    board({
      you: { bf: ['Forest*9'], hand: ['Rampant Growth'], lib: ['Panglacial Wurm', 'Forest'] },
    }),
  ),
  preset(
    'Idol of Endurance: one free creature from the exiled cards',
    board({
      you: { bf: ['Plains*5'], hand: ['Idol of Endurance'], gy: ['Grizzly Bears', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Planeswalker\'s Mischief: the exiled spell goes home at the end step',
    board({
      you: { bf: ['Planeswalker\'s Mischief', 'Island*4'] },
      opp: { hand: ['Divination'] },
    }),
  ),
  preset(
    'Misthollow Griffin: cast it from exile',
    board({
      you: { bf: ['Island*4'], exile: ['Misthollow Griffin'] },
    }),
  ),
  preset(
    'Pain for All: "any other target" leaves out the enchanted creature',
    board({
      you: { bf: ['Hill Giant', 'Mountain*3'], hand: ['Pain for All'] },
    }),
  ),
  preset(
    'Vivien\'s Invocation: the creature you put deals the damage',
    board({
      you: { bf: ['Forest*7'], hand: ['Vivien\'s Invocation'], lib: ['Hill Giant', 'Forest*6'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Nick Fury: a double-faced card may turn over once it\'s in',
    board({
      you: { bf: ['Nick Fury, Agent of S.H.I.E.L.D.', 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest'], lib: ['Dowsing Dagger', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Nick Fury: a single-faced card isn\'t asked about',
    board({
      you: { bf: ['Nick Fury, Agent of S.H.I.E.L.D.', 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest'], lib: ['Bonesplitter', 'Grizzly Bears'] },
    }),
  ),
  // --- Choosing who to attack on the board (2026-11-02) ---------------------
  preset(
    'Attacking: a click on an opponent\'s board attacks them',
    board({
      you: { bf: ['Serra Angel'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    'Attacking: a click on a planeswalker attacks it, not its controller',
    board({
      you: { bf: ['Serra Angel'] },
      opp: [{ bf: ['Garruk Wildspeaker'] }, {}],
    }),
  ),
  // --- Permissions over exiled cards, and cards exiled face down (2026-11-02) ---
  preset(
    'Soul Partition: its owner plays it back, for {2} more',
    board({
      you: { bf: ['Plains*2'], hand: ['Soul Partition'] },
      opp: { human: true, bf: ['Grizzly Bears', 'Forest*4'] },
    }),
  ),
  preset(
    'Lightstall Inquisitor: a land played this way enters tapped',
    board({
      you: { bf: ['Plains'], hand: ['Lightstall Inquisitor'] },
      opp: { human: true, hand: ['Forest'] },
    }),
  ),
  preset(
    'Nightveil Specter: you play what the damaged player exiled',
    board({
      you: { bf: ['Nightveil Specter', 'Forest*2'] },
      opp: { lib: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Bomat Courier: exiled face down, nobody may look',
    board({
      you: { bf: ['Bomat Courier', 'Mountain'], hand: ['Lightning Bolt'], lib: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Kayla\'s Music Box: you may look at the card, and play it',
    board({
      you: { bf: ['Kayla\'s Music Box', 'Plains', 'Forest*2'], lib: ['Grizzly Bears', 'Forest'] },
    }),
  ),
  preset(
    'The Creation of Avacyn: the card turns face up, and costs you life',
    board({
      you: { bf: ['Swamp*3'], hand: ['The Creation of Avacyn'], lib: ['Grizzly Bears'] },
    }),
  ),

  // --- Unattaching an Equipment as a cost (2026-11-02) ----------------------
  preset(
    'Leonin Bola: the creature pays by taking it off',
    board({
      you: { bf: ['Grizzly Bears', { name: 'Leonin Bola', attach: 'Grizzly Bears' }] },
      opp: [{ bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    'Sunforger: nothing to unattach while it\'s off',
    board({
      you: { bf: ['Sunforger', 'Plateau*5', 'Grizzly Bears'], lib: ['Lightning Bolt'] },
      opp: [{}],
    }),
  ),
  preset(
    'Captain America: each Equipment throws for its own mana value',
    board({
      you: {
        bf: [
          'Captain America, First Avenger',
          'Wastes*3',
          { name: 'Bonesplitter', attach: 'Captain America, First Avenger' },
          { name: 'Vulshok Morningstar', attach: 'Captain America, First Avenger' },
        ],
      },
      opp: [{ bf: ['Hill Giant'] }, { bf: ['Grizzly Bears'] }, {}],
    }),
  ),
  // --- Splice and squad costs that aren't mana (2026-11-02) ------------------
  preset(
    'Horobi\'s Whisper: spliced by exiling four cards from your graveyard',
    board({
      you: {
        bf: ['Mountain*2', 'Swamp'],
        hand: ['Glacial Ray', 'Horobi\'s Whisper'],
        gy: ['Grizzly Bears', 'Hill Giant', 'Serra Angel', 'Coral Merfolk', 'Wind Drake'],
      },
      opp: [{ bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    'Hundred-Talon Strike: spliced by tapping a white creature',
    board({
      you: { bf: ['Mountain*2', 'Savannah Lions', 'Grizzly Bears'], hand: ['Glacial Ray', 'Hundred-Talon Strike'] },
      opp: [{}],
    }),
  ),
  preset(
    'Roar of Jukai: you pick the opponent who gains the life',
    board({
      you: { bf: ['Mountain*2'], hand: ['Glacial Ray', 'Roar of Jukai'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Splice: two costs that aren\'t mana are paid one after the other',
    board({
      you: {
        bf: ['Mountain*2', 'Coral Merfolk', 'Wind Drake', 'Grizzly Bears'],
        hand: ['Glacial Ray', 'Veil of Secrecy', 'Horobi\'s Whisper'],
        gy: ['Serra Angel', 'Hill Giant', 'Savannah Lions', 'Lightning Bolt', 'Counterspell'],
      },
      opp: [{ bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    'Ruthless Radrat: squad is offered once for each four cards in your graveyard',
    board({
      you: {
        bf: ['Swamp*3'],
        hand: ['Ruthless Radrat'],
        gy: ['Grizzly Bears', 'Hill Giant', 'Serra Angel', 'Coral Merfolk', 'Wind Drake', 'Savannah Lions', 'Lightning Bolt', 'Counterspell', 'Glacial Ray'],
      },
      opp: [{}],
    }),
  ),
  preset(
    'Thrill-Kill Disciple: squad takes a card and {1} each time',
    board({
      you: { bf: ['Mountain*5'], hand: ['Thrill-Kill Disciple', 'Grizzly Bears', 'Hill Giant', 'Serra Angel'] },
      opp: [{}],
    }),
  ),
  preset(
    'Captain America: two Equipment of one mana value are picked on the board',
    board({
      you: {
        bf: [
          'Captain America, First Avenger',
          'Wastes*3',
          { name: 'Bonesplitter', attach: 'Captain America, First Avenger' },
          { name: 'Bonesplitter', attach: 'Captain America, First Avenger' },
        ],
      },
      opp: [{ bf: ['Hill Giant'] }],
    }),
  ),

  // --- Can't have a keyword, statics adding a supertype (2026-11-02) --------
  preset(
    'Archetype of Imagination: an opponent\'s creature can\'t gain flying',
    board({
      you: { bf: ['Archetype of Imagination', 'Island*2'], hand: ['Jump'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Leyline of Singularity: the legend rule asks about two of the same permanent',
    board({
      you: { bf: ['Sol Ring*2', 'Island*4'], hand: ['Leyline of Singularity'] },
      opp: { bf: ['Sol Ring'] },
    }),
  ),
  preset(
    'Rootpath Purifier: a search for a basic land can find any land',
    board({
      you: { bf: ['Rootpath Purifier', 'Evolving Wilds'], lib: ["Rogue's Passage", 'Grizzly Bears'] },
    }),
  ),
  // --- Whole hands exiled face down, and back later (2026-11-02) ---
  preset(
    'Memory Jar: every hand is away until the end step',
    board({
      you: { bf: ['Memory Jar'], hand: ['Lightning Bolt'] },
      opp: [{ hand: ['Grizzly Bears'] }, { hand: ['Forest'] }, {}],
    }),
  ),
  preset(
    'Suppress: the hand comes back at the end of that player\'s next turn',
    board({
      you: { bf: ['Swamp*3'], hand: ['Suppress'] },
      opp: { hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Moonring Mirror: your upkeep swaps your hand for the hidden cards',
    board({
      you: { bf: ['Moonring Mirror', 'Island*3'], hand: ['Divination', 'Lightning Bolt'], lib: ['Grizzly Bears', 'Forest', 'Sol Ring', 'Ornithopter'] },
    }),
  ),

  // --- Every graveyard at once (2026-11-02) ---
  preset(
    'Open the Vaults: an Aura\'s owner chooses what it enchants',
    board({
      you: { bf: ['Plains*6', 'Grizzly Bears'], hand: ['Open the Vaults'], gy: ['Sol Ring'] },
      opp: { human: true, gy: ['Pacifism', 'Glorious Anthem'] },
    }),
  ),

  preset(
    'Rebuild the City: each copy of Cavern of Souls names its own creature type',
    board({
      you: { bf: ['Cavern of Souls', 'Swamp*2', 'Mountain*2', 'Forest*2'], hand: ['Rebuild the City'] },
      opp: [{}],
    }),
  ),
  preset(
    'Rebuild the City: each copy of a shock land offers the life',
    board({
      you: { bf: ['Stomping Ground', 'Swamp*2', 'Mountain*2', 'Forest*2'], hand: ['Rebuild the City'] },
      opp: [{}],
    }),
  ),
  preset(
    'Rite of Replication: each copy of a Clone chooses what to copy',
    board({
      you: { bf: ['Hulking Metamorph', 'Hill Giant', 'Serra Angel', 'Island*9'], hand: ['Rite of Replication'] },
      opp: [{ bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Replication Technique: a copy of Pacifism asks what it enchants',
    board({
      you: { bf: ['Island*5', 'Grizzly Bears', { name: 'Pacifism', attach: 'Grizzly Bears' }], hand: ['Replication Technique'] },
      opp: [{}, { bf: ['Serra Angel'] }, {}],
    }),
  ),
  preset(
    'Time Vault: you\'re asked as your turn would begin, and skipping untaps it',
    board({
      you: { bf: [{ name: 'Time Vault', tapped: true }] },
      opp: [{}],
    }),
  ),
  preset(
    'Time Vault: taking the turn leaves it tapped',
    board({
      you: { bf: [{ name: 'Time Vault', tapped: true }] },
      opp: [{}],
    }),
  ),
  preset(
    'Gerrard\'s Hourglass Pendant: an extra turn is skipped, for whoever\'s it is',
    board({
      you: { bf: ['Island*5'], hand: ['Capture of Jingzhou'] },
      opp: [{ bf: ['Gerrard\'s Hourglass Pendant'] }],
    }),
  ),
  preset(
    'Gerrard\'s Hourglass Pendant: a turn you owe can go on the skipped one',
    board({
      you: { bf: ['Chronatog', 'Island*5'], hand: ['Capture of Jingzhou'] },
      opp: [{ bf: ['Gerrard\'s Hourglass Pendant'] }],
    }),
  ),
  preset(
    'Time Vault: the other players see a choice being made',
    board({
      you: { bf: ['Forest'] },
      opp: [{ human: true, bf: [{ name: 'Time Vault', tapped: true }] }, {}, {}],
    }),
  ),


  // --- Any number with different names or powers (2026-11-02) ---------------
  preset(
    "Sigarda's Vanguard: a creature of a power already picked swaps out the first",
    board({
      you: { bf: ['Plains*5', 'Grizzly Bears', 'Runeclaw Bear'], hand: ["Sigarda's Vanguard"] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    "Sigarda's Vanguard: creatures on four sides are picked one a power",
    board({
      you: { bf: ['Plains*5', 'Grizzly Bears'], hand: ["Sigarda's Vanguard"] },
      opp: [{ bf: ['Runeclaw Bear'] }, { bf: ['Air Elemental'] }, { bf: ['Llanowar Elves'] }],
    }),
  ),
  preset(
    'Battle for Bretagard: one token of each name is copied',
    board({
      you: {
        bf: [
          { name: 'Battle for Bretagard', counters: { lore: 2 } },
          'Human Warrior Token*2',
          'Elf Warrior Token',
        ],
      },
      step: 'draw',
    }),
  ),
  preset(
    'Eerie Ultimatum: two cards of one name can\'t both come back',
    board({
      you: {
        bf: ['Plains*2', 'Swamp*3', 'Forest*2'],
        hand: ['Eerie Ultimatum'],
        gy: ['Grizzly Bears*2', 'Hill Giant', 'Lightning Bolt'],
      },
    }),
  ),
  preset(
    'Rip, Spawn Hunter: two cards of one power can\'t both be taken',
    board({
      you: {
        bf: [{ name: 'Rip, Spawn Hunter', tapped: true }],
        lib: ['Grizzly Bears', 'Runeclaw Bear', 'Hill Giant', 'Wastes'],
      },
    }),
  ),
  preset(
    'Threats Undetected: the opponent\'s two go back and the rest come to hand',
    board({
      you: {
        bf: ['Forest*3'],
        hand: ['Threats Undetected'],
        lib: ['Llanowar Elves', 'Grizzly Bears', 'Hill Giant', 'Air Elemental'],
      },
      opp: { human: true },
    }),
  ),

  // --- An ability's life cost (2026-11-02) -----------------------------------
  preset(
    'Krumar Initiate: X stops at the life you have',
    board({ you: { life: 3, bf: ['Swamp*6', 'Krumar Initiate'] } }),
  ),
  preset(
    'Lurking Evil: half your life, rounded up',
    board({ you: { life: 21, bf: ['Lurking Evil'] } }),
  ),

  // --- A spell's additional cost (2026-11-02) --------------------------------
  preset(
    "Warlord's Elite: tapping two permanents as it's cast",
    board({
      you: { bf: ['Plains*3', 'Grizzly Bears', 'Hill Giant', 'Ornithopter'], hand: ["Warlord's Elite"] },
    }),
  ),
  preset(
    'Burn at the Stake: any number tapped, three damage for each',
    board({
      you: { bf: ['Mountain*5', 'Grizzly Bears', 'Hill Giant', 'Llanowar Elves'], hand: ['Burn at the Stake'] },
    }),
  ),
  preset(
    'Burn at the Stake: tapping any number in a 4-player game',
    board({
      you: { bf: ['Mountain*5', 'Grizzly Bears', 'Hill Giant', 'Llanowar Elves'], hand: ['Burn at the Stake'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Disruption Protocol: tap an artifact, or pay {1}',
    board({
      you: { bf: ['Island*3', 'Ornithopter'], hand: ['Disruption Protocol'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] },
      turn: 0,
    }),
  ),

  // --- Countering abilities (2026-11-02) ------------------------------------
  preset(
    "Tishana's Tidebinder: the countered ability's source loses its abilities while it stays",
    board({
      you: { bf: ['Island*3'], hand: ["Tishana's Tidebinder"] },
      opp: { human: true, bf: ['Prodigal Pyromancer', 'Forest'], hand: ['Giant Growth'] },
      turn: 0,
    }),
  ),
  preset(
    "Kadena's Silencer: turning it up counters every ability an opponent controls",
    board({
      you: { bf: ['Island*5'], hand: ["Kadena's Silencer"] },
      opp: { human: true, bf: ['Prodigal Pyromancer', 'Forest'], hand: ['Giant Growth'] },
    }),
  ),
  preset(
    'Summary Dismissal: every other spell exiled, every ability countered',
    board({
      you: { bf: ['Island*4'], hand: ['Summary Dismissal'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] },
      turn: 0,
    }),
  ),

  preset(
    'Stalwart Valkyrie: a cheaper cast that exiles a creature card from your graveyard',
    board({
      you: { bf: ['Plains*4'], hand: ['Stalwart Valkyrie'], gy: ['Grizzly Bears', 'Craw Wurm', 'Shock'] },
      opp: [{}],
    }),
  ),
  preset(
    'Undergrowth: an extra cost you may pay as you cast it',
    board({
      you: { bf: ['Forest', 'Mountain*3'], hand: ['Undergrowth'] },
      opp: [{}],
    }),
  ),
  preset(
    'Rhythm of the Wild: a creature with riot of its own is asked twice',
    board({
      you: { bf: ['Rhythm of the Wild', 'Mountain*3'], hand: ['Burning-Tree Vandal'] },
      opp: [{}],
    }),
  ),
  preset(
    'Rhythm of the Wild: a creature with riot from it, in a four-player game',
    board({
      you: { bf: ['Rhythm of the Wild', 'Forest*2'], hand: ['Grizzly Bears'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Spider-Punk: a Spider token is asked about riot as it enters',
    board({
      you: { bf: ['Spider-Punk', 'Forest*5'], hand: ['Spider Spawning'], gy: ['Grizzly Bears', 'Hill Giant'] },
      opp: [{}],
    }),
  ),
  preset(
    'Domri, Chaos Bringer: mana that gives a creature spell riot',
    board({
      you: { bf: ['Domri, Chaos Bringer', 'Forest'], hand: ['Grizzly Bears'] },
      opp: [{}],
    }),
  ),
  preset(
    'Cast Through Time: a spell with rebound from it',
    board({
      you: { bf: ['Cast Through Time', 'Island*3'], hand: ['Divination'] },
      opp: [{}],
    }),
  ),

  preset(
    'Ice Cave: another player may pay a spell\'s mana cost to counter it',
    board({
      you: { bf: ['Mountain'], hand: ['Lightning Bolt'] },
      opp: [{ human: true, bf: ['Ice Cave', 'Mountain'] }],
    }),
  ),
  preset(
    'Tainted Specter: a card put on top of the library stops the discard',
    board({
      you: { bf: ['Tainted Specter', 'Swamp*3'] },
      opp: [{ human: true, hand: ['Forest', 'Island'] }],
    }),
  ),
  preset(
    'Jace, Multiverse Architect: a player who won\'t pay can\'t attack Jaces',
    board({
      you: { bf: ['Jace, Multiverse Architect', 'Chandra, Torch of Defiance'] },
      opp: [{ human: true, bf: ['Grizzly Bears', 'Mountain*2'] }],
      turn: 0,
    }),
  ),
  preset(
    'Feather, Radiant Arbiter: copies for the creatures you choose and pay for',
    board({
      you: { bf: ['Feather, Radiant Arbiter', 'Grizzly Bears*2', 'Forest*5'], hand: ['Giant Growth'] },
      opp: [{}],
    }),
  ),
  preset(
    'Intrepid Adversary: a cost paid any number of times',
    board({
      you: { bf: ['Plains*7'], hand: ['Intrepid Adversary'] },
      opp: [{}],
    }),
  ),
  preset(
    'Tranquil Frillback: pay up to three times, choose up to that many, in a 4-player game',
    board({
      you: { bf: ['Forest*7'], hand: ['Tranquil Frillback'] },
      opp: [{ bf: ['Sol Ring'], gy: ['Grizzly Bears'] }, {}, {}],
    }),
  ),

  // --- Looking at another player's top card (2026-11-02) --------------------
  preset(
    "Rootwater Mystic: a look at another player's top card",
    board({
      you: { bf: ['Rootwater Mystic', 'Island*2'] },
      opp: [{ lib: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Wand of Denial: 2 life for a nonland top card',
    board({
      you: { bf: ['Wand of Denial'] },
      opp: [{ lib: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Wand of Denial: a land is only looked at',
    board({
      you: { bf: ['Wand of Denial'] },
      opp: [{ lib: ['Island'] }],
    }),
  ),
  preset(
    'Goblin Test Pilot: nobody chooses the target',
    board({
      you: { bf: ['Goblin Test Pilot'] },
      opp: [{ bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Witch Hunt: it goes to an opponent at random',
    board({
      you: { bf: ['Witch Hunt'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Moment of Silence: this turn has no combat',
    board({
      you: { bf: ['Grizzly Bears', 'Plains'], hand: ['Moment of Silence'] },
      opp: [{}],
    }),
  ),
  preset(
    'Patron of the Akki: offering in your upkeep, sacrificing a Goblin',
    board({
      you: { bf: ['Mountain*4', 'Goblin Piker'], hand: ['Patron of the Akki'] },
      step: 'upkeep',
    }),
  ),
  preset(
    'Patron of the Akki: offering from the command zone names the Goblin',
    board({
      you: { bf: ['Mountain*4', 'Goblin Piker'], cmd: ['Patron of the Akki'] },
      opp: [{}, {}, {}],
      step: 'upkeep',
    }),
  ),
  // --- Searches over several zones, and "up to" in a graveyard (2026-11-03, need-keys Phase 2) ---
  preset(
    "Ancient Vendetta: at four players, only the target's three zones are searched",
    board({
      you: { bf: ['Swamp*4'], hand: ['Ancient Vendetta'] },
      opp: [
        { hand: ['Grizzly Bears'] },
        { hand: ['Grizzly Bears', 'Forest'], gy: ['Grizzly Bears'], lib: ['Grizzly Bears', 'Forest'] },
        { gy: ['Grizzly Bears'] },
      ],
    }),
  ),
  preset(
    'The Five Doctors: the graveyard alone may find none, at four players',
    board({
      you: {
        bf: ['Forest*6'],
        hand: ['The Five Doctors'],
        gy: ['Cult Healer', 'Grizzly Bears'],
        lib: ['Doctor Jane Foster', 'Forest'],
      },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    "Last Light of Durin's Day: the sixth Mountain asks your hand and/or library, at four players",
    board({
      you: {
        bf: [{ name: "Last Light of Durin's Day", counters: { quest: 5 } }],
        hand: ['Mountain', 'Balefire Dragon'],
        lib: ['Balefire Dragon', 'Forest'],
      },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Simian Spirit Guide: exile it from your hand for {R}, then cast with the mana',
    board({ you: { hand: ['Simian Spirit Guide', 'Raging Goblin'] } }),
  ),
  preset(
    "Jack-o'-Lantern: exile it from your graveyard for one mana of any color",
    board({
      you: { bf: ['Wastes'], gy: ["Jack-o'-Lantern"], hand: ['Savannah Lions'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Rubble Rouser: choose the card to exile, then the mana and the damage',
    board({ you: { bf: ['Rubble Rouser'], gy: ['Grizzly Bears', 'Goblin Piker'] } }),
  ),
  preset(
    "Traveler's Cloak: choose any land type, and the creature shows its landwalk",
    board({ you: { bf: ['Grizzly Bears', 'Island*3'], hand: ["Traveler's Cloak"] } }),
  ),
  preset(
    'Dryad Sophisticate: nonbasic landwalk shows, and gets past a nonbasic land',
    board({
      you: { bf: ['Dryad Sophisticate'] },
      opp: [{ bf: ['Bazaar of Baghdad', 'Grizzly Bears'] }],
    }),
  ),
  preset(
    "Arachne, Psionic Weaver: look at the one opponent's hand, then choose a card type",
    board({
      you: { bf: ['Plains*3'], hand: ['Arachne, Psionic Weaver', 'Divination'] },
      opp: [{ hand: ['Lightning Bolt', 'Divination'] }],
    }),
  ),
  preset(
    "Arachne, Psionic Weaver: which opponent's hand first, at four players",
    board({
      you: { bf: ['Plains*3'], hand: ['Arachne, Psionic Weaver'] },
      opp: [{ hand: ['Divination'] }, { hand: ['Lightning Bolt'] }, { hand: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    "Orcish Spy: look at the top three of target player's library, at four players",
    board({
      you: { bf: ['Orcish Spy'] },
      opp: [{}, { lib: ['Sol Ring', 'Forest', 'Grizzly Bears', 'Island'] }, {}],
    }),
  ),
  preset(
    "Dimir Charm: look at the top three of target player's library, one back and the rest in their graveyard",
    board({
      you: { bf: ['Underground Sea*2'], hand: ['Dimir Charm'] },
      opp: [{ lib: ['Sol Ring', 'Forest', 'Grizzly Bears', 'Island'] }],
    }),
  ),
  preset(
    "Commander's Plate: protection from each color outside your commander's identity",
    board({
      you: {
        bf: [{ name: 'Isamaru, Hound of Konda', commander: true }, "Commander's Plate", 'Wastes*3', 'Mountain'],
        hand: ['Lightning Bolt'],
      },
    }),
  ),
  preset(
    "Commander's Plate: a color in your commander's identity still gets through, at four players",
    board({
      you: {
        bf: [{ name: 'Isamaru, Hound of Konda', commander: true }, "Commander's Plate", 'Wastes*3', 'Plains'],
        hand: ['Swords to Plowshares'],
      },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Mother of Runes: the color of your choice, as the ability resolves',
    board({ you: { bf: ['Mother of Runes', 'Grizzly Bears', 'Mountain'], hand: ['Lightning Bolt'] } }),
  ),
  preset(
    'Eldritch Immunity: overloaded, it protects each creature you control',
    board({
      you: { bf: ['Grizzly Bears', 'Savannah Lions', 'Wastes*5', 'Mountain'], hand: ['Eldritch Immunity', 'Lightning Bolt'] },
      opp: [{ bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    'Benalish Commander: Suspend X asks for X and sets that many time counters',
    board({ you: { bf: ['Plains*5'], hand: ['Benalish Commander'] } }),
  ),
  preset(
    'The Face of Boe: a spell with suspend, for its suspend cost',
    board({ you: { bf: ['The Face of Boe', 'Island'], hand: ['Ancestral Vision', 'Divination'] } }),
  ),
  preset(
    'Global Ruin: a land of each basic land type, a dual standing for both',
    board({
      you: { bf: ['Tundra', 'Plains', 'Island', 'Swamp', 'Ghost Quarter', 'Wastes*5'], hand: ['Global Ruin'] },
      opp: [{ bf: ['Forest*2', 'Mountain'] }],
    }),
  ),
  preset(
    'Global Ruin: each player chooses in turn, at four players',
    board({
      you: { bf: ['Plains*2', 'Wastes*5'], hand: ['Global Ruin'] },
      opp: [{ bf: ['Forest*2'] }, { bf: ['Swamp*2'] }, { bf: ['Mountain*2'] }],
    }),
  ),
  preset(
    'Cataclysm: an artifact creature as your artifact, your creature or both',
    board({
      you: {
        bf: ['Ornithopter', 'Grizzly Bears', 'Savannah Lions', 'Glorious Anthem', 'Plains*4', 'Jace Beleren'],
        hand: ['Cataclysm'],
      },
      opp: [{ bf: ['Hill Giant', 'Mountain'] }],
    }),
  ),
  preset(
    'Planar Overlay: the lands chosen go back to hand',
    board({
      you: { bf: ['Island*3', 'Plains*2'], hand: ['Planar Overlay'] },
      opp: [{ bf: ['Swamp*2'] }],
    }),
  ),
  preset(
    "Sundering Titan: choosing from every player's lands",
    board({
      you: { bf: ['Plains', 'Wastes*8'], hand: ['Sundering Titan'] },
      opp: [{ bf: ['Plains', 'Island', 'Island'] }],
    }),
  ),
  preset(
    'Snowfall: tapping an Island by hand asks whether to take the extra mana',
    board({
      you: { bf: ['Snowfall', 'Island'], hand: ['Merfolk of the Pearl Trident'] },
      opp: [{ bf: ['Plains'] }],
    }),
  ),
  preset(
    'Misleading Signpost: sending your own attacker at another player',
    board({
      you: { bf: ['Hill Giant', 'Island*3'], hand: ['Misleading Signpost'] },
      opp: [{ bf: ['Plains'] }, { bf: ['Plains'] }],
    }),
  ),
  preset(
    'Misleading Signpost: turning an attacker from you onto another player, four at the table',
    board({
      turn: 0,
      you: { bf: ['Island*3'], hand: ['Misleading Signpost'] },
      opp: [{ human: true, bf: ['Hill Giant'] }, { bf: ['Plains'] }, { bf: ['Plains'] }],
    }),
  ),
  preset(
    "Tahngarth, First Mate: Bob's for the combat, attacking whom you choose among those he attacks",
    board({
      turn: 0,
      step: 'begin-combat',
      you: { bf: [{ name: 'Tahngarth, First Mate', tapped: true }] },
      opp: [{ human: true, bf: ['Grizzly Bears', 'Hill Giant'] }, { bf: ['Plains'] }, { bf: ['Plains'] }],
    }),
  ),
  preset(
    "Psychic Battle: the bigger revealed card lets you move Bob's target",
    board({
      turn: 0,
      you: { bf: ['Psychic Battle'], lib: ['Hill Giant'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'], lib: ['Forest'] },
    }),
  ),
  preset(
    "Capricopian: the player it's attacking pays and sends it on",
    board({
      you: { bf: [{ name: 'Capricopian', counters: { '+1/+1': 2 } }] },
      opp: [{ human: true, bf: ['Island*2'] }, { bf: ['Plains'] }],
    }),
  ),
  preset(
    "Fog Patch: an attacker that can't be blocked is stopped anyway",
    board({
      you: { bf: ['Phantom Warrior'] },
      opp: { human: true, bf: ['Forest*2'], hand: ['Fog Patch'] },
    }),
  ),
  preset(
    'Noxious Vapors: one card of each color from your hand',
    board({
      you: { bf: ['Swamp*3'], hand: ['Noxious Vapors', 'Lightning Bolt', 'Shock', 'Grizzly Bears', 'Ornithopter', 'Forest'] },
    }),
  ),
  preset(
    'Wicked Slumber: each stun counter chosen as it resolves',
    board({
      you: { bf: ['Island*4'], hand: ['Wicked Slumber'] },
      opp: [{ bf: ['Grizzly Bears', 'Hill Giant'] }],
    }),
  ),
  preset(
    "Trial of Agony: four players, the targets' controller chooses",
    board({
      you: { bf: ['Mountain'], hand: ['Trial of Agony'] },
      opp: [{ human: true, bf: ['Grizzly Bears', 'Colossal Dreadmaw'] }, {}, { bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    'Crush Underfoot: choosing the Giant as it resolves',
    board({
      you: { bf: ['Mountain*2', 'Hill Giant', 'Stone Giant', 'Grizzly Bears'], hand: ['Crush Underfoot'] },
      opp: [{ bf: ['Colossal Dreadmaw'] }],
    }),
  ),
  preset(
    'Phyrexian Dreadnought: sacrificing creatures up to a total power of 12',
    board({
      you: { bf: ['Island', 'Colossal Dreadmaw', 'Craw Wurm', 'Hill Giant'], hand: ['Phyrexian Dreadnought'] },
    }),
  ),
  preset(
    'Moorland Rescuer: returning creatures under its power',
    board({
      you: {
        bf: ['Badlands*2', 'Moorland Rescuer'],
        hand: ['Terminate'],
        gy: ['Grizzly Bears', 'Hill Giant', 'Colossal Dreadmaw'],
      },
    }),
  ),
  preset(
    'Sculpted Sunburst: four players, each choosing under what you chose',
    board({
      you: { bf: ['Plains*5', 'Hill Giant', 'Craw Wurm'], hand: ['Sculpted Sunburst'] },
      opp: [
        { human: true, bf: ['Grizzly Bears', 'Llanowar Elves', 'Colossal Dreadmaw'] },
        { bf: ['Colossal Dreadmaw'] },
        { bf: ['Savannah Lions'] },
      ],
    }),
  ),
  preset(
    "Leonin Arbiter: paying to ignore an opponent's",
    board({
      you: { bf: ['Swamp*4'], hand: ['Demonic Tutor'], lib: ['Grizzly Bears'] },
      opp: [{ bf: ['Leonin Arbiter'] }],
    }),
  ),
  preset(
    'Leonin Arbiter: a search finds nothing without paying',
    board({
      you: { bf: ['Swamp*2'], hand: ['Demonic Tutor'], lib: ['Grizzly Bears'] },
      opp: [{ bf: ['Leonin Arbiter'] }],
    }),
  ),
  preset(
    'Leonin Arbiter: four players, paying for yourself alone',
    board({
      you: { bf: ['Swamp*4'], hand: ['Demonic Tutor'], lib: ['Grizzly Bears'] },
      opp: [{ bf: ['Leonin Arbiter'] }, { bf: ['Savannah Lions'] }, { bf: ['Savannah Lions'] }],
    }),
  ),
  preset(
    'Thunderwave: choosing the creature to spare',
    board({
      you: { bf: ['Mountain*4', 'Grizzly Bears'], hand: ['Thunderwave'] },
      opp: [{ bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    'Watchers of the Dead: an opponent keeps two cards of their graveyard',
    board({
      you: { bf: ['Watchers of the Dead'] },
      opp: [{ human: true, gy: ['Grizzly Bears', 'Hill Giant', 'Shock'] }],
    }),
  ),
  preset(
    'Extinction Event: choosing odd or even as it resolves',
    board({
      you: { bf: ['Swamp*4', 'Grizzly Bears', 'Llanowar Elves'], hand: ['Extinction Event'] },
      opp: [{ bf: ['Colossal Dreadmaw', 'Savannah Lions'] }],
    }),
  ),
  preset(
    'Extinction Event: four players, every player\'s creatures of that quality',
    board({
      you: { bf: ['Swamp*4'], hand: ['Extinction Event'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Llanowar Elves'] }, { bf: ['Colossal Dreadmaw'] }],
    }),
  ),
  preset(
    'Reckless Endeavor: choosing one of the two rolled results',
    board({
      you: { bf: ['Mountain*7', 'Grizzly Bears'], hand: ['Reckless Endeavor'] },
      opp: [{ bf: ['Colossal Dreadmaw'] }],
    }),
  ),
  preset(
    'Valiant Endeavor: four players, destroying by the chosen result',
    board({
      you: { bf: ['Plains*6'], hand: ['Valiant Endeavor'] },
      opp: [{ bf: ['Llanowar Elves'] }, { bf: ['Grizzly Bears'] }, { bf: ['Colossal Dreadmaw'] }],
    }),
  ),
  preset(
    "Illusionist's Gambit: four players, the same creatures must attack someone else",
    board({
      you: { bf: ['Island*4'], hand: ["Illusionist's Gambit"] },
      opp: [{ human: true, bf: ['Hill Giant'] }, {}, {}],
      turn: 0,
      step: 'begin-combat',
    }),
  ),
  preset(
    'False Orders: unblocking the attacker and blocking another',
    board({
      you: { bf: ['Mountain', 'Hill Giant', 'Serra Angel'], hand: ['False Orders'] },
      opp: { human: true, bf: ['Grizzly Bears'] },
      step: 'begin-combat',
    }),
  ),
  preset(
    'Backdraft: choosing which sorcery spell',
    board({
      you: { bf: ['Mountain*4', 'Swamp*2'], hand: ['Flame Rift', 'Sign in Blood', 'Backdraft'] },
    }),
  ),
  preset(
    'Sutured Ghoul: choosing what to exile as it enters',
    board({
      you: { bf: ['Swamp*7'], hand: ['Sutured Ghoul'], gy: ['Hill Giant', 'Grizzly Bears', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Rescuer Sphinx: returning a permanent as it enters',
    board({
      you: { bf: ['Island*4', 'Sol Ring'], hand: ['Rescuer Sphinx'] },
    }),
  ),
  preset(
    "Frankenstein's Monster: a counter for each card exiled",
    board({
      you: { bf: ['Swamp*3'], hand: ["Frankenstein's Monster"], gy: ['Hill Giant', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Exhume: four players, all the chosen creatures enter at once',
    board({
      you: { bf: ['Swamp*2', 'Soul Warden'], hand: ['Exhume'], gy: ['Grizzly Bears', 'Hill Giant'] },
      opp: [{ gy: ['Llanowar Elves'] }, { gy: ['Serra Angel'] }, { gy: ['Colossal Dreadmaw'] }],
    }),
  ),
  preset(
    'Sword of Hearth and Home: the creature and the land enter together',
    board({
      you: {
        bf: [
          { name: 'Grizzly Bears', sick: false },
          { name: 'Sword of Hearth and Home', attach: 'Grizzly Bears' },
          'Rampaging Baloths',
        ],
        lib: ['Forest', 'Wastes'],
      },
      opp: [{}],
    }),
  ),
  preset(
    "Ashling's Prerogative: choosing as it enters, then haste or tapped",
    board({
      you: { bf: ['Mountain*2', 'Forest*3'], hand: ["Ashling's Prerogative", 'Grizzly Bears', 'Llanowar Elves'] },
    }),
  ),
  preset(
    "Season of the Burrow: choosing up to five pawprints' worth of modes",
    board({
      you: { bf: ['Plains*5'], hand: ['Season of the Burrow'] },
      opp: [{ bf: ['Grizzly Bears', 'Colossal Dreadmaw'] }],
    }),
  ),
  preset(
    'Season of the Burrow: four players, a target for each copy of a mode',
    board({
      you: { bf: ['Plains*5'], hand: ['Season of the Burrow'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Colossal Dreadmaw'] }, {}],
    }),
  ),
  preset(
    "Virtus's Maneuver: choosing friend or foe for each player",
    board({
      you: { bf: ['Swamp*3'], hand: ["Virtus's Maneuver"], gy: ['Grizzly Bears'] },
      opp: [{ bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    "Virtus's Maneuver: four players, a question for each",
    board({
      you: { bf: ['Swamp*3'], hand: ["Virtus's Maneuver"], gy: ['Grizzly Bears'] },
      opp: [{ bf: ['Hill Giant'] }, { bf: ['Colossal Dreadmaw'], gy: ['Llanowar Elves'] }, { bf: ['Llanowar Elves'] }],
    }),
  ),
  preset(
    'Germination Practicum: casting the copy each first main phase',
    board({
      you: { bf: ['Forest*5', 'Grizzly Bears'], hand: ['Germination Practicum'] },
      opp: [{}],
    }),
  ),
  preset(
    'Decorum Dissertation: four players, the copy takes a new target',
    board({
      you: { bf: ['Swamp*5'], hand: ['Decorum Dissertation'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Midgar, City of Mako: its Adventure, then the land from exile',
    board({
      you: { bf: ['Swamp*3', 'Grizzly Bears'], hand: ['Midgar, City of Mako'] },
      opp: [{}],
    }),
  ),
  preset(
    'Lindblum, Industrial Regency: four players, the land or its Adventure',
    board({
      you: { bf: ['Mountain*3'], hand: ['Lindblum, Industrial Regency'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Soulfire Grand Master: into your hand, chosen over Rest in Peace',
    board({
      you: { bf: ['Island*4', 'Mountain', 'Soulfire Grand Master', 'Rest in Peace'], hand: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Soulfire Grand Master: exiled, Rest in Peace chosen first',
    board({
      you: { bf: ['Island*4', 'Mountain', 'Soulfire Grand Master', 'Rest in Peace'], hand: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Soulfire Grand Master: four players, the choice is only the caster\'s',
    board({
      you: { bf: ['Island*4', 'Mountain', 'Soulfire Grand Master', 'Rest in Peace'], hand: ['Lightning Bolt'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Llanowar Elves'] }, { bf: ['Savannah Lions'] }],
    }),
  ),
  preset(
    'Smoke Teller: a look at a face-down creature, then it is hidden again',
    board({
      you: { bf: ['Smoke Teller', 'Island*5'], hand: ['Cyber Conversion'] },
      opp: [{ bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Smoke Teller: four players, the look is yours alone',
    board({
      you: { bf: ['Smoke Teller', 'Island*5'], hand: ['Cyber Conversion'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Llanowar Elves'] }, { bf: ['Colossal Dreadmaw'] }],
    }),
  ),
  preset(
    "Gustha's Scepter: the exiled card is yours to see and no one else's",
    board({
      you: { bf: ["Gustha's Scepter"], hand: ['Grizzly Bears', 'Lightning Bolt'] },
      opp: [{ bf: ['Forest'] }],
    }),
  ),
  preset(
    'Dimensional Breach: your upkeep returns one of your exiled cards, your choice',
    board({
      you: { bf: ['Plains*7', 'Grizzly Bears'], hand: ['Dimensional Breach'] },
      opp: [{ bf: ['Forest', 'Llanowar Elves'] }],
    }),
  ),
  preset(
    'Library of Leng: discarded cards can go back on top, in the order you pick',
    board({
      you: { bf: ['Library of Leng', 'Mountain*3'], hand: ['Wheel of Fortune', 'Grizzly Bears', 'Llanowar Elves'] },
      opp: [{ bf: ['Forest'] }],
    }),
  ),
  preset(
    "Library of Leng: a card put back isn't named to an opponent",
    board({
      you: { bf: ['Library of Leng'], hand: ['Grizzly Bears', 'Llanowar Elves'] },
      opp: { human: true, bf: ['Swamp*3'], hand: ['Mind Rot'] },
      turn: 0,
    }),
  ),
  preset(
    'Nephalia Academy: four players, an opponent\'s discard can be put back',
    board({
      you: { bf: ['Nephalia Academy'], hand: ['Grizzly Bears', 'Llanowar Elves'] },
      opp: [{ human: true, bf: ['Swamp*3'], hand: ['Mind Rot'] }, { bf: ['Forest'] }, { bf: ['Forest'] }],
      turn: 0,
    }),
  ),
  preset(
    'Ethereal Valkyrie: a card with its own foretell cost has two',
    board({
      you: { bf: ['Plains*2', 'Island*2', 'Swamp*2'], hand: ['Ethereal Valkyrie', 'Poison the Cup'] },
      opp: [{ bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Winnowing: you choose a creature for each player',
    board({
      you: { bf: ['Plains*6', 'Llanowar Elves', 'Grizzly Bears'], hand: ['Winnowing'] },
      opp: [{ bf: ['Hill Giant', 'Grizzly Bears'] }],
    }),
  ),
  preset(
    'Winnowing: four players, a question for each, naming whose',
    board({
      you: { bf: ['Plains*6', 'Llanowar Elves', 'Grizzly Bears'], hand: ['Winnowing'] },
      opp: [{ bf: ['Hill Giant', 'Grizzly Bears'] }, { bf: ['Serra Angel', 'Grizzly Bears'] }, { bf: ['Forest'] }],
    }),
  ),
  preset(
    "Ghouls' Night Out: four players, one creature card from each graveyard",
    board({
      you: { bf: ['Swamp*5'], hand: ["Ghouls' Night Out"], gy: ['Grizzly Bears'] },
      opp: [{ gy: ['Hill Giant', 'Forest'] }, { gy: ['Serra Angel'] }, { gy: ['Forest'] }],
    }),
  ),
  preset(
    'Moonlight Bargain: the popup states the price of each card kept',
    board({
      you: {
        bf: ['Swamp*5'],
        hand: ['Moonlight Bargain'],
        life: 5,
        lib: ['Shock', 'Opt', 'Counterspell', 'Forest', 'Plains'],
      },
      opp: [{}],
    }),
  ),
  preset(
    'Killing Wave: a question for each creature, the one asked about lit up',
    board({
      you: { bf: ['Swamp*4', 'Grizzly Bears', 'Grizzly Bears'], hand: ['Killing Wave'] },
      opp: [{ bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    'Killing Wave: four players, each answering in turn',
    board({
      you: { bf: ['Swamp*4', 'Grizzly Bears'], hand: ['Killing Wave'] },
      opp: [{ bf: ['Hill Giant'] }, { bf: ['Serra Angel'] }, { bf: ['Llanowar Elves'] }],
    }),
  ),
  preset(
    'Distended Mindbender: one card of each kind from a revealed hand',
    board({
      you: { bf: ['Swamp*8'], hand: ['Distended Mindbender'] },
      opp: [{ hand: ['Lightning Bolt', 'Grizzly Bears', 'Craw Wurm', 'Forest'] }],
    }),
  ),
  preset(
    "Opposition Agent: you make an opponent's search, and may play what they find",
    board({
      you: { bf: ['Opposition Agent', 'Swamp*2'] },
      opp: { human: true, bf: ['Forest*2'], hand: ['Rampant Growth'], lib: ['Forest', 'Grizzly Bears'] },
      turn: 0,
    }),
  ),
  preset(
    "Opposition Agent: four players, the most recent Agent's controller decides who may play the find",
    board({
      you: { bf: ['Opposition Agent', 'Swamp*2'] },
      opp: [
        { human: true, bf: ['Forest*2'], hand: ['Rampant Growth'], lib: ['Forest', 'Grizzly Bears'] },
        { human: true, bf: ['Opposition Agent'] },
        { bf: ['Forest'] },
      ],
      turn: 0,
    }),
  ),
  preset(
    'Aven Mindcensor: only the top four cards can be found',
    board({
      you: { bf: ['Aven Mindcensor'] },
      opp: {
        human: true,
        bf: ['Forest*2'],
        hand: ['Rampant Growth'],
        lib: ['Grizzly Bears', 'Forest', 'Grizzly Bears', 'Grizzly Bears', 'Island'],
      },
      turn: 0,
    }),
  ),
  preset(
    'Jetsam: one spell from each opponent, in the order you pick',
    board({
      you: { bf: ['Island*6'], hand: ['Flotsam // Jetsam'] },
      opp: [{ gy: ['Divination', 'Grizzly Bears'] }, { gy: ['Hill Giant'] }],
    }),
  ),
  preset(
    'Bismuth Mindrender: casting a card for life',
    board({
      you: { bf: ['Bismuth Mindrender'] },
      opp: { lib: ['Forest', 'Hill Giant'] },
    }),
  ),
  preset(
    "Blue Mage's Cane: casting a copy for {3}",
    board({
      you: { bf: ['Wastes*3', 'Hill Giant', { name: "Blue Mage's Cane", attach: 'Hill Giant' }] },
      opp: { gy: ['Lightning Bolt'] },
      step: 'begin-combat',
    }),
  ),
  preset(
    'Ogre Battlecaster: casting for {R}{R} more',
    board({
      you: { bf: ['Mountain*3', 'Ogre Battlecaster'], gy: ['Lightning Bolt'] },
      step: 'begin-combat',
    }),
  ),
  preset(
    'Tinybones, the Pickpocket: green mana is not needed',
    board({
      you: { bf: ['Swamp*2', 'Tinybones, the Pickpocket'] },
      opp: { gy: ['Grizzly Bears'] },
      step: 'begin-combat',
    }),
  ),
  preset(
    'Anrakyr the Traveller: four players, a spell from your hand or graveyard for life',
    board({
      you: { bf: ['Anrakyr the Traveller'], hand: ['Sol Ring', 'Grizzly Bears'], gy: ['Mind Stone'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Omen Machine: no way to say no',
    board({
      you: { bf: ['Omen Machine'], lib: ['Hill Giant'] },
      step: 'upkeep',
    }),
  ),
  preset(
    'Omen Machine: four players, each exiles on their own draw step',
    board({
      you: { bf: ['Omen Machine'], lib: ['Hill Giant'] },
      opp: [{ lib: ['Forest'] }, { lib: ['Grizzly Bears'] }, { lib: ['Mountain'] }],
      step: 'upkeep',
    }),
  ),
  preset(
    "Desdemona, Freedom's Edge: escape until end of turn",
    board({
      you: { bf: ['Forest*2', "Desdemona, Freedom's Edge"], gy: ['Grizzly Bears', 'Mountain', 'Plains'] },
      step: 'begin-combat',
    }),
  ),
  preset(
    'Tizerus Charger: escapes with your choice of counter',
    board({
      you: { bf: ['Swamp*5'], gy: ['Tizerus Charger', 'Mountain', 'Plains', 'Forest', 'Island', 'Wastes'] },
    }),
  ),
  preset(
    'Sins of the Past: a spell cast for free from the graveyard, then exiled',
    board({
      you: { bf: ['Swamp*6'], hand: ['Sins of the Past'], gy: ['Divination'] },
    }),
  ),
  preset(
    'Glamorous Outlaw: a land taps for its colours until it is cast from exile',
    board({
      you: { bf: ['Forest', 'Wastes*5', 'Swamp', 'Mountain'], hand: ['Glamorous Outlaw'] },
    }),
  ),
  preset(
    'Quicksilver Elemental: gaining another creature\'s ability',
    board({
      you: { bf: ['Island*2', 'Quicksilver Elemental'] },
      opp: { bf: ['Looming Shade'] },
    }),
  ),
  preset(
    'Selvala: six mana in any combination',
    board({ you: { bf: ['Selvala, Heart of the Wilds', 'Colossal Dreadmaw', 'Forest'] } }),
  ),
  preset(
    'Selvala: the biggest creature\'s controller may draw',
    board({ you: { bf: ['Selvala, Heart of the Wilds', 'Mountain*4'], hand: ['Hill Giant', 'Grizzly Bears'] } }),
  ),
  preset(
    'Cascading Cataracts: five mana in any combination',
    board({ you: { bf: ['Cascading Cataracts', 'Wastes*5'] } }),
  ),
  preset(
    'Market Festival: two more mana, each its own pick',
    board({ you: { bf: ['Forest', { name: 'Market Festival', attach: 'Forest' }] } }),
  ),
  preset(
    'Birgi: a creature boasts twice',
    board({ you: { bf: ['Birgi, God of Storytelling', 'Dragonkin Berserker', 'Mountain*15'] } }),
  ),
  preset(
    'Birgi: the mana lasts through the turn',
    board({ you: { bf: ['Birgi, God of Storytelling', 'Island'], hand: ['Opt'] } }),
  ),
  preset(
    'Harnfel: the back face',
    board({ you: { bf: ['Mountain*5'], hand: ['Birgi, God of Storytelling', 'Grizzly Bears'] } }),
  ),
  // --- Manifest or cloak from a chosen source, piles in exile, a return face down (2026-11-04) --------
  preset(
    'Scroll of Fate: choose the card from your hand to manifest',
    board({
      you: { bf: ['Scroll of Fate'], hand: ['Grizzly Bears', 'Lightning Bolt'] },
    }),
  ),
  preset(
    'Hide in Plain Sight: cloak two of the top five',
    board({
      you: { bf: ['Forest*4'], hand: ['Hide in Plain Sight'], lib: ['Grizzly Bears', 'Hill Giant', 'Serra Angel', 'Forest', 'Island'] },
    }),
  ),
  preset(
    'Become Anonymous: the creature and two cards come back face down and tapped',
    board({
      you: { bf: ['Island*4', 'Grizzly Bears'], hand: ['Become Anonymous'], lib: ['Hill Giant', 'Forest'] },
    }),
  ),
  preset(
    'Hostile Negotiations: turn a pile face up, and Bob chooses one',
    board({
      you: { bf: ['Swamp*4'], hand: ['Hostile Negotiations'], lib: ['Grizzly Bears', 'Hill Giant', 'Serra Angel', 'Forest', 'Island', 'Swamp'] },
      opp: { human: true },
    }),
  ),
  preset(
    'Hostile Negotiations: four players, you choose which opponent chooses',
    board({
      you: { bf: ['Swamp*4'], hand: ['Hostile Negotiations'], lib: ['Grizzly Bears', 'Hill Giant', 'Serra Angel', 'Forest', 'Island', 'Swamp'] },
      opp: [{ human: true }, { human: true }, { human: true }],
    }),
  ),
  preset(
    'Abstract Performance: the other pile, a spell cast free and the rest to hand',
    board({
      you: {
        bf: ['Island*6'],
        hand: ['Abstract Performance'],
        lib: ['Divination', 'Forest', 'Grizzly Bears', 'Island', 'Hill Giant', 'Swamp', 'Serra Angel', 'Plains'],
      },
      opp: { human: true },
    }),
  ),
  preset(
    'Deathmist Raptor: back face up, face down, or not at all',
    board({
      you: { bf: ['Island*6', 'Shorecrasher Elemental'], gy: ['Deathmist Raptor'] },
    }),
  ),
  preset(
    'Yarus: a face-down creature that dies comes back face up',
    board({
      you: { bf: ['Yarus, Roar of the Old Gods', 'Scroll of Fate'], hand: ['Grizzly Bears'] },
      opp: { bf: ['Mountain', 'Island'], hand: ['Lightning Bolt'], human: true },
    }),
  ),
  // --- Token and counter doublers for every player (2026-11-04) --------
  preset(
    "Primal Vigor: an opponent's doubles your tokens too",
    board({
      you: { bf: ['Plains*2'], hand: ['Raise the Alarm'] },
      opp: { bf: ['Primal Vigor'] },
    }),
  ),
  // --- Equip's timing and its costs (2026-11-04) --------
  preset(
    'Forge Anew: the first equip of your turn for nothing',
    board({
      you: { bf: ['Forge Anew', 'Vulshok Morningstar', 'Bonesplitter', 'Grizzly Bears', 'Forest*4'] },
    }),
  ),
  preset(
    'Bloodthorn Flail: three mana or a discard',
    board({
      you: { bf: ['Bloodthorn Flail', 'Grizzly Bears', 'Swamp*3'], hand: ['Forest'] },
    }),
  ),
  // --- Tokens that each fight a different creature (2026-11-04) --------
  preset(
    "Ezuri's Predation: which tokens fight which creatures",
    board({
      you: { bf: ['Forest*8', 'Chatterfang, Squirrel General'], hand: ["Ezuri's Predation"] },
      opp: { bf: ['Rumbling Baloth', 'Grizzly Bears'] },
    }),
  ),
  preset(
    "Ezuri's Predation: a Beast each at a four-player table",
    board({
      you: { bf: ['Forest*8', 'Grizzly Bears'], hand: ["Ezuri's Predation"] },
      opp: [{ bf: ['Hill Giant'] }, { bf: ['Grizzly Bears'] }, { bf: ['Rumbling Baloth'] }],
    }),
  ),
  // --- Time counters that reach a suspended card (2026-11-04) --------
  preset(
    "Jhoira's Timebug: a suspended card you own can be targeted",
    board({
      you: { bf: ["Jhoira's Timebug", 'Mountain*2'], hand: ['Pardic Dragon'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Alaundo the Seer: the exiled card comes back when its last time counter goes',
    board({
      you: { bf: ['Alaundo the Seer'], hand: ['Llanowar Elves', 'Forest'], lib: ['Island*20'] },
    }),
  ),
  // --- A name an effect gives a permanent (2026-11-04) --------
  preset(
    'Witness Protection: the creature has a new name',
    board({
      you: { bf: ['Island'], hand: ['Witness Protection'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Awakening of Vitu-Ghazi: a land with a name',
    board({
      you: { bf: ['Forest*6'], hand: ['Awakening of Vitu-Ghazi'] },
    }),
  ),
  preset(
    'The Soul Stone: harnessed, it returns a creature each upkeep',
    board({ you: { bf: ['The Soul Stone', 'Grizzly Bears', 'Swamp*7'], gy: ['Hill Giant'] } }),
  ),
  preset(
    'Tempt with Discovery: the opponents say first, then search together',
    board({
      you: { bf: ['Forest*4'], hand: ['Tempt with Discovery'], lib: ['Temple Garden', 'Command Tower', 'Reliquary Tower'] },
      opp: [
        { human: true, lib: ['Breeding Pool'] },
        { human: true, lib: ['Steam Vents'] },
        { human: true, lib: ['Watery Grave'] },
      ],
    }),
  ),
  preset(
    'Field of Ruin: everyone searches, nobody is asked',
    board({
      you: { bf: ['Field of Ruin', 'Forest*2'], lib: ['Forest'] },
      opp: { human: true, bf: ['Command Tower'], lib: ['Island'] },
    }),
  ),
  preset(
    "Standard Bearer: an opponent's Flagbearer is the only target offered",
    board({
      you: { bf: ['Swamp*3'], hand: ['Murder'] },
      opp: { bf: ['Standard Bearer', 'Hill Giant'] },
    }),
  ),
  preset(
    'Standard Bearer: the second target must be the Flagbearer when the first was not',
    board({
      you: { bf: ['Mountain*2'], hand: ['Arc Trail'] },
      opp: { bf: ['Standard Bearer', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Standard Bearer: an ability you activate must target the Flagbearer too',
    board({
      you: { bf: ['Prodigal Sorcerer'] },
      opp: { bf: ['Standard Bearer', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Coalition Honor Guard: at four players, any Flagbearer will do',
    board({
      you: { bf: ['Mountain'], hand: ['Lightning Bolt'] },
      opp: [{ bf: ['Standard Bearer', 'Hill Giant'] }, { bf: ['Coalition Honor Guard'] }, { bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Tainted Pact: each question names the card it exiled',
    board({ you: { bf: ['Swamp*2'], hand: ['Tainted Pact'], lib: ['Shock', 'Grizzly Bears', 'Hill Giant'] } }),
  ),
  preset(
    'Primal Surge: the question names the permanent card it exiled',
    board({ you: { bf: ['Forest*10'], hand: ['Primal Surge'], lib: ['Hill Giant', 'Grizzly Bears'] } }),
  ),
  preset(
    'Tainted Pact: a second card of the same name ends it',
    board({ you: { bf: ['Swamp*2'], hand: ['Tainted Pact'], lib: ['Shock', 'Grizzly Bears', 'Shock', 'Hill Giant'] } }),
  ),
  preset(
    'Throne of Eldraine: its four mana buys a monocolored spell of that color',
    board({
      you: {
        bf: ['Forest*5'],
        hand: ['Throne of Eldraine', 'Grizzly Bears', 'Hill Giant', 'Kitchen Finks', 'Sol Ring'],
      },
    }),
  ),
  preset(
    'Throne of Eldraine: its draw takes only mana of that color',
    board({ you: { bf: ['Forest*8', 'Mountain*8'], hand: ['Throne of Eldraine'] } }),
  ),
  preset(
    'Caged Sun: a land making that color makes one more',
    board({
      you: {
        bf: ['Swamp*6', 'Forest', 'Mountain', 'Grizzly Bears', 'Hill Giant', 'Llanowar Elves'],
        hand: ['Caged Sun', 'Crumbling Vestige'],
      },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    "K'rrik: a spell's {B} paid with life by choice",
    board({
      you: { bf: ["K'rrik, Son of Yawgmoth", 'Swamp*3'], hand: ['Vampire Nighthawk'] },
    }),
  ),
  preset(
    "K'rrik: the same at a table of four",
    board({
      you: { bf: ["K'rrik, Son of Yawgmoth", 'Swamp*3'], hand: ['Vampire Nighthawk'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    "K'rrik: cycling's {B} paid with life",
    board({
      you: { bf: ["K'rrik, Son of Yawgmoth", 'Swamp'], hand: ['Barren Moor'] },
    }),
  ),
  preset(
    "K'rrik: a \"you may pay\" paid with life",
    board({
      you: { bf: ["K'rrik, Son of Yawgmoth", 'Kels, Fight Fixer', 'Viscera Seer', 'Grizzly Bears', 'Swamp'] },
    }),
  ),
  preset(
    "K'rrik: your last 2 life pays a {B}, if you say so",
    board({
      you: { bf: ["K'rrik, Son of Yawgmoth"], hand: ['Duress'], life: 2 },
      opp: { hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Scroll Rack: swap two cards with the top of your library',
    board({
      you: {
        bf: ['Scroll Rack', 'Mountain'],
        hand: ['Grizzly Bears', 'Hill Giant', 'Forest'],
        lib: ['Island', 'Swamp', 'Plains'],
      },
    }),
  ),
  preset(
    'Scroll Rack: one card swapped goes back without a question',
    board({
      you: { bf: ['Scroll Rack', 'Mountain'], hand: ['Grizzly Bears', 'Forest'], lib: ['Island', 'Swamp'] },
    }),
  ),
  preset(
    'Comet Storm: one more target for each kick',
    board({
      you: { bf: ['Mountain*6'], hand: ['Comet Storm'] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Comet Storm: unkicked it takes one target',
    board({
      you: { bf: ['Mountain*3'], hand: ['Comet Storm'] },
    }),
  ),
  preset(
    'Comet Storm: kicks at a four-player table',
    board({
      you: { bf: ['Mountain*6', 'Grizzly Bears'], hand: ['Comet Storm'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Tekuthal: proliferate twice instead',
    board({
      you: {
        bf: ['Tekuthal, Inquiry Dominus', { name: 'Grizzly Bears', counters: { '+1/+1': 1 } }, 'Mountain*3'],
        hand: ['Volt Charge'],
      },
      opp: { bf: [{ name: 'Hill Giant', counters: { '-1/-1': 1 } }] },
    }),
  ),
  preset(
    'Twinning Staff: Swarm Intelligence makes two copies, each with new targets',
    board({
      you: { bf: ['Twinning Staff', 'Swarm Intelligence', 'Mountain'], hand: ['Lightning Bolt'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    "Twinning Staff: placing the additional copy among Zada's",
    board({
      you: {
        bf: ['Twinning Staff', 'Zada, Hedron Grinder', 'Grizzly Bears', 'Hill Giant', 'Forest'],
        hand: ['Giant Growth'],
      },
    }),
  ),
  preset(
    "Twinning Staff: placing the additional copy at a four-player table",
    board({
      you: {
        bf: ['Twinning Staff', 'Zada, Hedron Grinder', 'Grizzly Bears', 'Hill Giant', 'Forest'],
        hand: ['Giant Growth'],
      },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'The Aetherspark: its +1 attaches it, and it still has its abilities there',
    board({
      you: { bf: ['The Aetherspark', 'Grizzly Bears'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    "The Aetherspark: an attacker can't be sent at it while it's attached",
    board({
      you: { bf: [{ name: 'The Aetherspark', attach: 'Grizzly Bears' }, 'Grizzly Bears'] },
      opp: { human: true, bf: ['Hill Giant'] },
      turn: 0,
    }),
  ),
  preset(
    "The Aetherspark: an attacker can't be sent at it while it's attached, four players",
    board({
      you: { bf: [{ name: 'The Aetherspark', attach: 'Grizzly Bears' }, 'Grizzly Bears'] },
      opp: [{ human: true, bf: ['Hill Giant'] }, { bf: [] }, { bf: [] }],
      turn: 0,
    }),
  ),
  preset(
    'The Aetherspark: it can be attacked while unattached',
    board({
      you: { bf: ['The Aetherspark'] },
      opp: { human: true, bf: ['Hill Giant'] },
      turn: 0,
    }),
  ),
  preset(
    'Halo Fountain: you choose which two creatures untap',
    board({
      you: {
        bf: [
          'Halo Fountain',
          'Plains',
          'Plains',
          { name: 'Grizzly Bears', tapped: true },
          { name: 'Hill Giant', tapped: true },
          { name: 'Savannah Lions', tapped: true },
        ],
        lib: ['Plains'],
      },
    }),
  ),
  preset(
    'Halo Fountain: a creature tapped for mana can be the one it untaps',
    board({
      you: { bf: ['Halo Fountain', "Avacyn's Pilgrim"] },
    }),
  ),
  preset(
    "Animate Dead: cast on a card in an opponent's graveyard",
    board({
      you: { bf: ['Swamp*2'], hand: ['Animate Dead'] },
      opp: { gy: ['Hill Giant'] },
    }),
  ),
  preset(
    'Animate Dead: returned by Replenish, you choose the graveyard card it enchants',
    board({
      you: { bf: ['Plains*4'], hand: ['Replenish'], gy: ['Animate Dead', 'Grizzly Bears'] },
      opp: { gy: ['Hill Giant'] },
    }),
  ),
  preset(
    'Animate Dead: returned by Replenish, you choose the graveyard card it enchants, four players',
    board({
      you: { bf: ['Plains*4'], hand: ['Replenish'], gy: ['Animate Dead', 'Grizzly Bears'] },
      opp: [{ gy: ['Hill Giant'] }, { gy: [] }, { gy: ['Craw Wurm'] }],
    }),
  ),
  // --- Star Trek: Beam me up and face a dilemma (2026-11-06) ---------------
  preset(
    'Open Communications: beamed up from the graveyard, returning the creature you pick',
    board({
      you: { bf: ['Island*3', 'Grizzly Bears', 'Hill Giant'], gy: ['Open Communications'] },
    }),
  ),
  preset(
    'Elim Garak: choosing a charm\'s mode faces a dilemma',
    board({
      you: { bf: ['Elim Garak, Simple Tailor', 'Island', 'Mountain'], hand: ['Izzet Charm'] },
    }),
  ),
  // --- Different players chosen in turn (2026-11-07) -------------------------
  preset(
    'Gluntch, the Bestower: at two players there is no third player',
    board({
      you: { bf: ['Gluntch, the Bestower'], lib: ['Island*5'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Gluntch, the Bestower: each player chosen only once, four players',
    board({
      you: { bf: ['Gluntch, the Bestower'], lib: ['Island*5'] },
      opp: [{ bf: ['Grizzly Bears'] }, {}, {}],
    }),
  ),
  // --- The Defilers: pay 2 life instead of a coloured mana (2026-11-06) -----
  preset(
    'Defiler of Vigor: paying 2 life for a green creature',
    board({
      you: { bf: ['Defiler of Vigor', 'Forest*2'], hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Defiler of Vigor: paying 2 life for a green creature, four players',
    board({
      you: { bf: ['Defiler of Vigor', 'Forest*2'], hand: ['Grizzly Bears'] },
      opp: [{ bf: ['Hill Giant'] }, { bf: [] }, { bf: ['Craw Wurm'] }],
    }),
  ),
  // --- A draw you may replace (2026-11-06) ---------------------------------
  preset(
    'Abundance: each draw asks whether to draw or reveal',
    board({
      you: { bf: ['Abundance', 'Island*3'], hand: ['Divination'], lib: ['Grizzly Bears', 'Shock', 'Forest', 'Island*5'] },
    }),
  ),
  preset(
    'Abundance: each draw asks whether to draw or reveal, four players',
    board({
      you: { bf: ['Abundance', 'Island*3'], hand: ['Divination'], lib: ['Grizzly Bears', 'Forest', 'Shock', 'Island*5'] },
      opp: [{}, {}, {}],
    }),
  ),
  // --- Discard two unless you discard one of a kind (2026-11-06) ------------
  preset(
    'Thirst for Knowledge: the discard prompt names an artifact card',
    board({
      you: { bf: ['Island*3'], hand: ['Thirst for Knowledge', 'Sol Ring', 'Lightning Bolt', 'Shock'], lib: ['Island*5'] },
    }),
  ),
  preset(
    'Thirst for Knowledge: the discard prompt names an artifact card, four players',
    board({
      you: { bf: ['Island*3'], hand: ['Thirst for Knowledge', 'Sol Ring', 'Lightning Bolt', 'Shock'], lib: ['Island*5'] },
      opp: [{}, {}, {}],
    }),
  ),
  // --- Divided totals read from X (2026-11-05) ------------------------------
  preset(
    'Meteor Shower: X plus 1 damage divided',
    board({
      you: { bf: ['Mountain*5'], hand: ['Meteor Shower'] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Meteor Shower: X plus 1 damage divided, four players',
    board({
      you: { bf: ['Mountain*5'], hand: ['Meteor Shower'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: [] }, { bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    'Shatterskull Smashing: twice X divided when X is 6 or more',
    board({
      you: { bf: ['Mountain*8'], hand: ['Shatterskull Smashing'] },
      opp: { bf: ['Craw Wurm', 'Hill Giant'] },
    }),
  ),
  preset(
    "Avacyn's Judgment: X divided when cast for its madness cost",
    board({
      you: { bf: ['Hell Mongrel', 'Mountain*4'], hand: ["Avacyn's Judgment"] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    "Avacyn's Judgment: X divided for its madness cost, four players",
    board({
      you: { bf: ['Hell Mongrel', 'Mountain*4'], hand: ["Avacyn's Judgment"] },
      opp: [{ bf: ['Grizzly Bears'] }, {}, { bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    "Avacyn's Judgment: 2 divided when cast for its mana cost",
    board({
      you: { bf: ['Mountain*2'], hand: ["Avacyn's Judgment"] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  // --- An attack tax in Phyrexian mana (2026-11-06) --------------------------
  preset(
    "Norn's Annex: paying its {W/P} with life rather than your Plains",
    board({
      you: { bf: ['Plains', 'Grizzly Bears'] },
      opp: { bf: ["Norn's Annex"] },
    }),
  ),
  preset(
    "Norn's Annex: two attackers at two Annex players, four players",
    board({
      you: { bf: ['Plains', 'Grizzly Bears', 'Hill Giant'] },
      opp: [{ bf: ["Norn's Annex"] }, {}, { bf: ["Norn's Annex"] }],
    }),
  ),
  // --- More Than Meets the Eye (2026-11-07) -----------------------------------
  preset(
    'Slicer, Hired Muscle: cast converted for {2}{R}',
    board({
      you: { bf: ['Mountain*5'], hand: ['Slicer, Hired Muscle'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Slicer, Hired Muscle: cast converted, four players',
    board({
      you: { bf: ['Mountain*5'], hand: ['Slicer, Hired Muscle'] },
      opp: [{ bf: [] }, { bf: [] }, { bf: [] }],
    }),
  ),
  // --- An extra combat only land creatures attack in (2026-11-07) -----------
  preset(
    'Bumi, Unleashed: only land creatures attack in the extra combat',
    board({
      you: { bf: ['Bumi, Unleashed', 'Grizzly Bears', 'Dryad Arbor', { name: 'Forest', n: 2, tapped: true }] },
      opp: { bf: [] },
    }),
  ),
  // --- Escalate that taps or discards (2026-11-07) ---------------------------
  preset(
    'Collective Effort: one creature tapped for each mode beyond the first',
    board({
      you: { bf: ['Plains*3', 'Grizzly Bears', 'Hill Giant', 'Savannah Lions'], hand: ['Collective Effort'] },
      opp: { bf: ['Craw Wurm', 'Rhystic Study'] },
    }),
  ),
  preset(
    'Collective Effort: one mode taps nothing, four players',
    board({
      you: { bf: ['Plains*3', 'Grizzly Bears*2'], hand: ['Collective Effort'] },
      opp: [{ bf: ['Craw Wurm'] }, {}, {}],
    }),
  ),
  // --- Waterbending as a way out of a discard (2026-11-07) -------------------
  preset(
    'Waterbending Lesson: waterbend {2} instead of discarding',
    board({
      you: { bf: ['Grizzly Bears', 'Ornithopter', 'Island*5'], hand: ['Waterbending Lesson'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Waterbending Lesson: waterbend {2}, four players',
    board({
      you: { bf: ['Grizzly Bears', 'Ornithopter', 'Island*4'], hand: ['Waterbending Lesson'] },
      opp: [{ bf: [] }, { bf: [] }, { bf: [] }],
    }),
  ),
  // --- One Dragon chosen for each color (2026-11-07) -------------------------
  preset(
    'Call the Spirit Dragons: five different Dragons win',
    board({
      you: {
        bf: [
          'Call the Spirit Dragons',
          'Adult Gold Dragon',
          'Pearl Dragon',
          'Ancient Hellkite',
          'Belltoll Dragon',
          'Acid-Spewer Dragon',
          'Canopy Dragon',
        ],
      },
      opp: { bf: [] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Call the Spirit Dragons: a two-color Dragon takes two counters',
    board({
      you: {
        bf: [
          'Call the Spirit Dragons',
          'Adult Gold Dragon',
          'Pearl Dragon',
          'Ancient Hellkite',
          'Belltoll Dragon',
          'Acid-Spewer Dragon',
          'Canopy Dragon',
        ],
      },
      opp: { bf: [] },
      turn: 0,
      step: 'end',
    }),
  ),
  // --- Damage kept through cleanup (2026-11-07) ------------------------------
  preset(
    'Ancient Adamantoise: its damage stays into the next turn',
    board({
      you: { bf: ['Ancient Adamantoise', 'Mountain'], hand: ['Lightning Bolt'] },
      opp: { bf: [] },
    }),
  ),
  // --- Copying everything you control on the stack (2026-11-07) -------------
  preset(
    'Ulalek, Fused Atrocity: pay {C}{C} to copy your Eldrazi spell',
    board({
      you: { bf: ['Ulalek, Fused Atrocity', 'Wastes*4', 'Island*2'], hand: ['Dimensional Infiltrator'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Ulalek, Fused Atrocity: choosing which spell is copied first, four players',
    board({
      you: {
        bf: ['Ulalek, Fused Atrocity', 'Prodigal Pyromancer', 'Wastes*4', 'Island*2', 'Mountain'],
        hand: ['Lightning Bolt', 'Dimensional Infiltrator'],
      },
      opp: [{ human: true, bf: ['Forest*2'], hand: ['Fog*2'] }, {}, {}],
    }),
  ),
  // --- Effects for a while: this turn, and that player's next turn (2026-11-07)
  preset(
    "Skullcrack: nobody gains life for the rest of the turn",
    board({
      you: { bf: ['Mountain*2', 'Plains'], hand: ['Skullcrack', 'Healing Salve'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    "Willie Lumpkin, Postman: the player who draws can't attack you on their next turn",
    board({
      you: { bf: ['Willie Lumpkin, Postman'] },
      opp: { human: true, bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Zagorka, Mother of Sanctum: each player is offered a Sanctum',
    board({
      you: { bf: ['Zagorka, Mother of Sanctum'] },
      opp: { human: true, bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Kid Loki: hexproof on the creature you put a +1/+1 counter on',
    board({
      you: { bf: ['Kid Loki', 'Grizzly Bears*2', 'Forest'], hand: ['Battlegrowth'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Captain America, Living Legend: only the first tapping each turn is undone',
    board({
      you: { bf: ['Captain America, Living Legend', 'Prodigal Sorcerer'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Kiora of Salt and Sand: your planeswalker has a [−8]',
    board({
      you: { bf: ['Kiora of Salt and Sand', { name: 'Jace Beleren', counters: { loyalty: 9 } }] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'First Response: a Soldier the upkeep after you lost life',
    board({
      you: { bf: ['First Response', 'Mountain'], hand: ['Shock'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    "Nykthos Paragon: once it has done it, gaining life again doesn't trigger it",
    board({
      you: { bf: ['Nykthos Paragon', 'Grizzly Bears', 'Plains', 'Plains'], hand: ['Healing Salve', 'Healing Salve'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    "Elrond, Moon-Reader: a creature's mana pays for a spell, and you draw",
    board({
      you: { bf: ['Elrond, Moon-Reader', 'Llanowar Elves', 'Llanowar Elves', 'Grizzly Bears'], hand: ['Giant Growth', 'Giant Growth'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Leader, Super-Genius: a creature conniving draws you an extra card first',
    board({
      you: { bf: ['Leader, Super-Genius', 'Grizzly Bears'], hand: ['Hill Giant', 'Forest'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Tamiyo, Upriser Crowned: creatures that deal you combat damage get tapped and stunned',
    board({
      you: { bf: ['Plains', 'Plains', 'Mountain', 'Mountain', 'Mountain', 'Mountain'], hand: ['Tamiyo, Upriser Crowned'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Synthetic Destiny: the end step reveals as many creature cards as were exiled',
    board({
      you: {
        bf: ['Grizzly Bears', 'Llanowar Elves', 'Island*6'],
        hand: ['Synthetic Destiny'],
        lib: ['Plains', 'Hill Giant', 'Plains', 'Craw Wurm'],
      },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Thorin, Mountain-king: attach any number of Equipment, then that creature deals its power',
    board({
      you: { bf: ['Grizzly Bears', 'Bonesplitter', 'Short Sword', 'Mountain*4'], hand: ['Thorin, Mountain-king'] },
      opp: { bf: ['Craw Wurm'] },
    }),
  ),
  preset(
    'Balance: everyone keeps as many as the player with the fewest',
    board({
      you: { bf: ['Plains*2', 'Grizzly Bears', 'Grizzly Bears'], hand: ['Balance', 'Plains'] },
      opp: { bf: ['Forest*4', 'Llanowar Elves'], hand: ['Forest', 'Forest', 'Forest'] },
    }),
  ),
  preset(
    'Thornvault Forager: forage asks which way to pay',
    board({
      you: { bf: ['Thornvault Forager', 'Food Token'], gy: ['Wastes', 'Wastes', 'Wastes'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Leashling: the cost is a card from your hand, put on top',
    board({
      you: { bf: ['Leashling'], hand: ['Grizzly Bears'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Advancing the Spirit: a free power-up, once',
    board({
      you: { bf: ['Wonder Man, Hollywood Hero', 'Advancing the Spirit', 'Mountain*7'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Curfew: each player picks their own creature',
    board({
      you: { bf: ['Island', 'Grizzly Bears', 'Hill Giant'], hand: ['Curfew'] },
      opp: { bf: ['Craw Wurm', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Eureka: rounds continue until nobody puts a card down',
    board({
      you: { bf: ['Forest*4'], hand: ['Eureka', 'Grizzly Bears', 'Hill Giant'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Storm, Windrider: only the creatures a spell targets get flying',
    board({
      you: { bf: ['Forest', 'Storm, Windrider', 'Grizzly Bears', 'Hill Giant'], hand: ['Giant Growth'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Unforge: the host takes the damage',
    board({
      you: { bf: ['Mountain*3'], hand: ['Unforge'] },
      opp: { bf: ['Hill Giant', { name: 'Short Sword', attach: 'Hill Giant' }] },
    }),
  ),
  preset(
    'Keeper of the Dead: a fewer-creature-cards opponent\'s creature',
    board({
      you: { bf: ['Swamp', 'Keeper of the Dead'], gy: ['Grizzly Bears*2'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Hex Magic: the exiled hand may be played',
    board({
      you: { bf: ['Mountain*3'], hand: ['Hex Magic', 'Forest', 'Lightning Bolt'], lib: ['Wastes*2'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Dawnhand Dissident: three counters to cast from its exile',
    board({
      you: { bf: ['Forest*2', 'Dawnhand Dissident', { name: 'Hill Giant', counters: { '-1/-1': 1 } }], gy: ['Grizzly Bears'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    "Aminatou, Veil Piercer: a Room's doors each have their own miracle cost",
    board({
      you: {
        bf: ['Aminatou, Veil Piercer', 'Island*3', 'Swamp*3'],
        hand: ['Divination'],
        lib: ['Unholy Annex // Ritual Chamber', 'Island'],
      },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Lorehold, the Historian: a drawn instant has miracle {2}',
    board({
      you: { bf: ['Lorehold, the Historian', 'Mountain*2'], lib: ['Lightning Bolt'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Assemble the Players: one creature spell a turn from the top',
    board({
      you: { bf: ['Assemble the Players', 'Plains*4'], lib: ['Savannah Lions', 'Savannah Lions'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Into the Pit: a nonland permanent for the top card',
    board({
      you: { bf: ['Into the Pit', 'Swamp*3', 'Grizzly Bears'], lib: ['Terror'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Nether Shadow: three creature cards above it',
    board({
      you: { bf: [], gy: ['Nether Shadow', 'Grizzly Bears*3'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Moonlit Meditation: you choose the first token event of the turn',
    board({
      you: { bf: ['Grizzly Bears', { name: 'Moonlit Meditation', attach: 'Grizzly Bears' }, 'Plains*2'], hand: ['Raise the Alarm'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'The Golden Throne: your life total becomes 1 instead of losing',
    board({
      you: { bf: ['The Golden Throne', 'Mountain*5'], hand: ['Lava Axe'], life: 4 },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Soul-Scar Mage: damage becomes -1/-1 counters',
    board({
      you: { bf: ['Soul-Scar Mage', 'Mountain'], hand: ['Lightning Bolt'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Galactus: must attack the opponent with the most life',
    board({
      you: { bf: ['Galactus, Devourer of Worlds'] },
      opp: [{ life: 40 }, { life: 20 }],
      step: 'begin-combat',
    }),
  ),
  preset(
    'Galactus: Silver Surfer lets it attack anyone',
    board({
      you: { bf: ['Galactus, Devourer of Worlds', "Silver Surfer, Galactus's Herald"] },
      opp: [{ life: 40 }, { life: 20 }],
      step: 'begin-combat',
    }),
  ),
  preset(
    'Brimaz: the token blocks the same creature',
    board({
      you: { bf: ['Grizzly Bears'] },
      opp: { human: true, bf: ['Brimaz, King of Oreskos'] },
      step: 'begin-combat',
    }),
  ),
  preset(
    'Squandered Resources: the mana is a type the sacrificed land could make',
    board({
      you: { bf: ['Squandered Resources', 'Forest', 'Island'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Omnath, Locus of the Void: unspent mana stays, colorless, and grows it',
    board({
      you: { bf: ['Omnath, Locus of the Void', 'Forest', 'Forest'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    "Damping Sphere: a land that would make two mana makes one {C}",
    board({
      you: { bf: ['Ancient Tomb', 'Forest'], hand: ['Divination'] },
      opp: { bf: ['Damping Sphere'] },
    }),
  ),
  preset(
    "Jetmir's Fixer: mana from a Treasure makes it a counter",
    board({
      you: { bf: ["Jetmir's Fixer", 'Forest', 'Treasure Token'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Mana Short: a player loses all unspent mana',
    board({
      you: { bf: ['Island*3'], hand: ['Mana Short'] },
      opp: { bf: ['Forest*2'] },
    }),
  ),
  preset(
    'Stunning Reversal: the next loss this turn is replaced once',
    board({
      you: { bf: ['Swamp*4', 'Mountain*5'], hand: ['Stunning Reversal', 'Lava Axe'], life: 4 },
      opp: { bf: [] },
    }),
  ),
  preset(
    "Krark's Thumb: which flip you keep",
    board({
      you: { bf: ["Krark's Thumb", 'Mountain*3'], hand: ['Fiery Gambit'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Ral Zarek, Guest Lecturer: skips a turn per heads',
    board({
      you: { bf: ['Ral Zarek, Guest Lecturer'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    "Djinn Illuminatus: replicate is offered at the spell's own cost",
    board({
      you: { bf: ['Djinn Illuminatus', 'Mountain*4'], hand: ['Lightning Bolt'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Furnace of Rath and Heal: you choose which applies first',
    board({
      you: {
        bf: ['Furnace of Rath', 'Colossal Dreadmaw', 'Mountain', 'Plains'],
        hand: ['Heal', 'Lightning Bolt'],
      },
      opp: { bf: [] },
    }),
  ),
  preset(
    "Two opponents' Notion Thieves: you choose who draws",
    board({
      you: { bf: ['Island*3'], hand: ['Divination'] },
      opp: [{ bf: ['Notion Thief'] }, { bf: ['Notion Thief'] }, { bf: [] }],
    }),
  ),
  preset(
    "Two Gideon's Sacrifices: each choice says where the damage lands",
    board({
      you: {
        bf: ['Colossal Dreadmaw', 'Wall of Stone', 'Plains*2', 'Mountain'],
        hand: ["Gideon's Sacrifice", "Gideon's Sacrifice", 'Lightning Bolt'],
      },
      opp: { bf: [] },
    }),
  ),
  preset(
    "Psychic Paper: a name and a creature type as it's attached",
    board({
      you: { bf: ['Psychic Paper', 'Grizzly Bears', 'Wastes*2'] },
      opp: { bf: ['Serra Angel'] },
    }),
  ),
  preset(
    'Psychic Paper at four players: equipped again, chosen again',
    board({
      you: { bf: ['Psychic Paper', 'Grizzly Bears', 'Hill Giant', 'Wastes*4'] },
      opp: [{ bf: ['Serra Angel'] }, { bf: ['Llanowar Elves'] }, { bf: [] }],
    }),
  ),
  preset(
    "Two Gideon's Sacrifices at four players: damage to one of your creatures",
    board({
      you: {
        bf: ['Colossal Dreadmaw', 'Wall of Stone', 'Grizzly Bears', 'Plains*2', 'Mountain'],
        hand: ["Gideon's Sacrifice", "Gideon's Sacrifice", 'Lightning Bolt'],
      },
      opp: [{ bf: [] }, { bf: [] }, { bf: [] }],
    }),
  ),
  preset(
    'Herigast: any creature spell can emerge',
    board({
      you: { bf: ['Herigast, Erupting Nullkite', 'Hill Giant', 'Forest'], hand: ['Grizzly Bears'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Circle of Protection: Red: a commander in the command zone as the source',
    board({ you: { cmd: ['Krenko, Mob Boss'], bf: ['Circle of Protection: Red', 'Plains*2', 'Mountain'] }, opp: { bf: [] } }),
  ),
  preset(
    'Reckless Spite: two tokens of one stack',
    board({
      you: { bf: ['Plains*9', 'Swamp*3'], hand: ['Secure the Wastes', 'Reckless Spite'] },
      opp: { bf: [] },
    }),
  ),
  preset(
    'Proliferate: some of a stack of tokens',
    board({
      you: { bf: ['Plains*11', 'Mountain*3'], hand: ['Secure the Wastes', "Basri's Solidarity", 'Volt Charge'] },
      opp: { bf: [] },
    }),
  ),
  // --- Chosen cards, one choice of where they go (2026-11-10) ---------------------------
  preset(
    "Green Sun's Twilight: battlefield or hand, one choice for both",
    board({
      you: {
        bf: ['Forest*6'],
        hand: ["Green Sun's Twilight"],
        lib: ['Grizzly Bears', 'Forest', 'Sol Ring', 'Runeclaw Bear', 'Island', 'Shock'],
      },
      opp: { bf: [] },
    }),
  ),
  preset(
    "Green Sun's Twilight: below X 5 the cards go to your hand",
    board({
      you: { bf: ['Forest*3'], hand: ["Green Sun's Twilight"], lib: ['Grizzly Bears', 'Forest', 'Sol Ring', 'Island'] },
      opp: [{ bf: [] }, { bf: [] }, { bf: [] }],
    }),
  ),
  // --- "Is destroyed" (2026-11-10, the commander gap) ---
  preset(
    "Jaws, Relentless Predator: the legend rule isn't a destroy",
    board({
      you: { bf: ['Jaws, Relentless Predator', 'Mox Amber', 'Mountain*2'], hand: ['Mox Amber', 'Shatter'] },
      opp: { bf: ['Sol Ring'] },
    }),
  ),
  // --- A ward cost read as it resolves (2026-11-11, the rank goal) ---
  preset(
    "Raubahn, Bull of Ala Mhigo: ward costs life equal to its power",
    board({
      you: { bf: ['Mountain*2'], hand: ['Shock'] },
      opp: { bf: ['Raubahn, Bull of Ala Mhigo', 'Glorious Anthem'] },
    }),
  ),
  // --- "Those players" a batch of attackers attacked (2026-11-11, the rank goal) ---
  preset(
    'Zurzoth, Chaos Rider: only the players its Devils attacked draw and discard',
    board({
      you: { bf: ['Zurzoth, Chaos Rider', 'Devil Token', 'Grizzly Bears'] },
      opp: [{ bf: [] }, { bf: [] }, { bf: [] }],
    }),
  ),
  // --- A floor on a spell's total cost (2026-11-11, the rank goal) ---
  preset(
    'Trinisphere: a one-mana spell costs three',
    board({
      you: { bf: ['Mountain*3'], hand: ['Lightning Bolt', 'Ornithopter'] },
      opp: { bf: ['Trinisphere'] },
    }),
  ),
  // --- A land you may have enter tapped (2026-11-11) ---
  preset(
    'Mariposa Military Base: you may have it enter tapped for two rad counters',
    board({ you: { bf: ['Wastes*3'], hand: ['Mariposa Military Base'] } }),
  ),
  // --- A commander put into your hand from the command zone (2026-11-11) ---
  preset(
    'Campfire: your commander may stay in the command zone',
    board({ you: { cmd: ['Krenko, Mob Boss'], bf: ['Campfire', 'Wastes*2'] } }),
  ),
  // --- A sacrifice with mana value X (2026-11-11, the rank goal) ---
  preset(
    'Sidisi, Regent of the Mire: sacrifice a two-drop to return a three-drop',
    board({
      you: {
        bf: ['Sidisi, Regent of the Mire', 'Grizzly Bears', 'Runeclaw Bear', 'Llanowar Elves'],
        gy: ['Gray Ogre', 'Hill Giant'],
      },
    }),
  ),
  // --- Prompts and log lines that say what the engine checks (2026-11-11, the client sweep) ---
  preset(
    "Mogg Flunkies: the attack button is off while it would attack alone",
    board({ you: { bf: ['Mogg Flunkies', 'Grizzly Bears'] }, step: 'begin-combat' }),
  ),
  preset(
    "Weight of Conscience: two creatures that share no type can't be confirmed",
    board({
      you: {
        bf: [
          'Grizzly Bears',
          'Runeclaw Bear',
          'Llanowar Elves',
          'Elvish Mystic',
          { name: 'Weight of Conscience', attach: 'Hill Giant' },
        ],
      },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Hipparion: the block prompt shows what blocking costs',
    board({
      you: { bf: ['Hill Giant'] },
      opp: { human: true, bf: ['Hipparion', 'Plains*2'] },
      step: 'begin-combat',
    }),
  ),
  preset(
    'Eerie Interlude: the target prompt names creatures in the plural',
    board({ you: { bf: ['Plains*3', 'Grizzly Bears', 'Hill Giant'], hand: ['Eerie Interlude'] } }),
  ),
  preset(
    'Jaya Ballard: the discard prompt says "up to 3"',
    board({ you: { bf: ['Jaya Ballard'], hand: ['Mountain*5'] } }),
  ),
  preset(
    "Turf Wound: the log says who can't play lands",
    board({ you: { bf: ['Mountain*3'], hand: ['Turf Wound'] } }),
  ),
  preset(
    'Wasteland Strangler: the log says the card went to a graveyard',
    board({
      you: { bf: ['Swamp*3'], hand: ['Wasteland Strangler'] },
      opp: { bf: ['Grizzly Bears'], exile: ['Hill Giant'] },
    }),
  ),
  preset(
    "Stifle: the log names a countered ability by its source",
    board({ you: { bf: ['Rod of Ruin', 'Wastes*3', 'Island'], hand: ['Stifle'] } }),
  ),
  preset(
    'V.A.T.S.: after one target, only creatures of equal toughness can be picked',
    board({
      you: { bf: ['Swamp*4'], hand: ['V.A.T.S.'] },
      opp: { bf: ['Grizzly Bears', 'Runeclaw Bear', 'Hill Giant'] },
    }),
  ),
  preset(
    "Boreal Elemental: a target whose tax you can't pay isn't offered",
    board({
      you: { bf: ['Mountain'], hand: ['Shock'] },
      opp: { bf: ['Boreal Elemental', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Spellwild Ouphe: at an X only its discount affords, only it can be targeted',
    board({
      you: { bf: ['Mountain*2', 'Spellwild Ouphe'], hand: ['Blaze'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Boreal Elemental: the target prompt names its tax',
    board({ you: { bf: ['Mountain*3'], hand: ['Shock'] }, opp: { bf: ['Boreal Elemental'] } }),
  ),
  preset(
    'Landfall: several triggers stack in one column',
    board({
      you: {
        bf: ['Lotus Cobra', 'Grazing Gladehart', 'Rampaging Baloths', 'Tireless Tracker', 'Scute Swarm'],
        hand: ['Forest'],
      },
    }),
  ),
  preset(
    'Cultivate: the prompt says which find goes where',
    board({ you: { bf: ['Forest*3'], hand: ['Cultivate'], lib: ['Island', 'Swamp', 'Grizzly Bears'] } }),
  ),
  preset(
    "Assault Suit: it asks nothing while it's on no creature",
    board({ you: { bf: ['Assault Suit', 'Grizzly Bears'] }, opp: { bf: ['Hill Giant'] } }),
  ),
  preset(
    'Tireless Provisioner: one Food-or-Treasure answer for all three',
    board({ you: { bf: ['Tireless Provisioner*3'], hand: ['Forest'] } }),
  ),
  // The site check's fixes (2026-11-11).
  preset(
    'Windswept Heath: its finds are sorted, the same card as one tile',
    board({
      you: {
        bf: ['Windswept Heath'],
        lib: ['Forest', 'Taiga', 'Forest', 'Plains', 'Overgrown Tomb', 'Forest', 'Island', 'Plains', 'Forest'],
      },
    }),
  ),
  preset(
    'Myriad Landscape: two of the same basic from one tile',
    board({
      you: { bf: ['Myriad Landscape', 'Island*2'], lib: ['Forest', 'Swamp', 'Forest', 'Swamp', 'Forest', 'Forest'] },
    }),
  ),
  preset(
    'Overgrown Tomb: only "prompted by" is written above the stack',
    board({ you: { bf: ['Windswept Heath'], lib: ['Forest', 'Overgrown Tomb', 'Forest'] } }),
  ),
  // A question asked beside another trigger (2026-11-16).
  preset(
    'Ravenous Chupacabra: only "prompted by" is written above a trigger asking for its target',
    board({
      you: { bf: ['Soul Warden', 'Swamp*4'], hand: ['Ravenous Chupacabra'] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  // The Fog keeps your windows your own: with nothing to cast, each would pass itself.
  preset(
    'Suture Priest: Resolve stack carries on after "Yes to all"',
    board({
      you: { bf: ['Suture Priest', 'Mountain*3', 'Forest'], hand: ['Hordeling Outburst', 'Fog'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Panharmonicon: a second trigger asks under its own "prompted by" card',
    board({
      you: { bf: ['Panharmonicon', 'Swamp*4'], hand: ['Ravenous Chupacabra'] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  // Mystery Booster Commander's last card (2026-11-12).
  preset(
    'Miss Highwater: a contract counter shows beside the player',
    board({
      you: { bf: ['Miss Highwater'] },
      opp: [{ human: true, hand: ['Grizzly Bears', 'Forest'] }, { bf: ['Forest'] }],
    }),
  ),
  // The top 5000's last cards (2026-11-12).
  preset(
    'Sphinx of the Second Sun: a second untap, upkeep and draw before the end step',
    board({ you: { bf: ['Sphinx of the Second Sun', 'Island'], hand: ['Opt'] } }),
  ),
  preset(
    "Aminatou's Augury: an artifact creature is cast as either type",
    board({
      you: {
        bf: [{ name: 'Island', n: 8 }],
        hand: ["Aminatou's Augury"],
        lib: ['Ornithopter', 'Grizzly Bears', 'Forest', 'Opt', 'Wastes', 'Wastes', 'Wastes', 'Wastes'],
      },
    }),
  ),
  preset(
    'The Unagi of Kyoshi Island: its ward is paid by tapping creatures and artifacts',
    board({
      you: { bf: ['Mountain', 'Grizzly Bears', 'Grizzly Bears', 'Ornithopter', 'Darksteel Relic'], hand: ['Shock'] },
      opp: { bf: ['The Unagi of Kyoshi Island'] },
    }),
  ),
  preset(
    'Odric, Master Tactician: you declare the blocks, this combat only',
    board({
      you: { bf: ['Odric, Master Tactician', 'Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears'] },
      opp: { bf: ['Hill Giant', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Rottenmouth Viper: every choice first, then all at once',
    board({
      you: { bf: [{ name: 'Rottenmouth Viper', counters: { blight: 1 } }] },
      opp: { bf: ['Ornithopter'], hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Paradox Haze: one more upkeep, where "your upkeep" triggers again',
    board({ you: { bf: ['Phyrexian Arena', 'Island*3'], hand: ['Paradox Haze'] } }),
  ),
  preset(
    "Nowhere to Run: an opponent's ward doesn't trigger",
    board({
      you: { bf: ['Nowhere to Run', 'Mountain'], hand: ['Shock'] },
      opp: { bf: ['Adrix and Nev, Twincasters'] },
    }),
  ),
  preset('Game menu: leaving a game being played asks first', board({ you: { bf: ['Forest'] } })),
  preset('A turn that ends on its own says so', board({ you: { hand: ['Forest'] } })),
  preset(
    'Leyline of Transformation: begun on the battlefield, it asks for a creature type',
    board({
      openingHands: true,
      you: { hand: ['Leyline of Transformation', 'Grizzly Bears', 'Forest*5'] },
    }),
  ),
  preset(
    'Sower of Discord: choose two different players',
    board({
      you: { bf: ['Swamp*6', 'Mountain'], hand: ['Sower of Discord', 'Lightning Bolt'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Victory Chimes: choose who adds the mana',
    board({
      you: { bf: ['Victory Chimes'] },
      opp: [{}, {}, {}],
    }),
  ),
  // --- Batch 317 (2026-11-12) ---------------------------------------------------------
  preset(
    'Metalworker: reveal artifact cards for mana',
    board({
      you: { bf: ['Metalworker'], hand: ['Sol Ring', 'Mind Stone', 'Grizzly Bears', 'Steel Hellkite'] },
    }),
  ),
  preset(
    'Mystic Reflection: the next creature enters as a copy',
    board({
      you: { bf: ['Island*2', 'Forest'], hand: ['Mystic Reflection', 'Llanowar Elves'] },
      opp: [{ bf: ['Serra Angel'] }],
    }),
  ),
  preset(
    'Essence of the Wild: order two enter-as-a-copy effects',
    board({
      you: { bf: ['Essence of the Wild', 'Island*2', 'Forest'], hand: ['Mystic Reflection', 'Llanowar Elves'] },
      opp: [{ bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Chaos Dragon: it cannot attack whoever rolled highest',
    board({
      you: { bf: ['Chaos Dragon'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Indominus Rex, Alpha: discard creature cards as it enters for keyword counters',
    board({
      you: { bf: ['Forest*3', 'Island*2'], hand: ['Indominus Rex, Alpha', 'Serra Angel', 'Vampire Nighthawk', 'Grizzly Bears', 'Sol Ring'] },
    }),
  ),
  preset(
    'Benthic Anomaly: a creature for each opponent, then which one to copy',
    board({
      you: { bf: ['Island*7'], hand: ['Benthic Anomaly'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Serra Angel'] }],
    }),
  ),
  preset(
    "Shay Cormac: an opponent's creature loses ward",
    board({
      you: { bf: ['Shay Cormac', 'Swamp*4'], hand: ['Murder'] },
      opp: [{ bf: ['Aboleth Spawn'] }],
    }),
  ),
  preset(
    "Neyith of the Dire Hunt: the creature must be blocked even if you don't pay",
    board({
      you: { bf: ['Neyith of the Dire Hunt', 'Hill Giant', 'Forest*3'] },
      opp: [{ bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Vizier of Many Faces: embalmed, its copy is a white Zombie',
    board({
      you: { bf: ['Island*5'], gy: ['Vizier of Many Faces'] },
      opp: [{ bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    "Jinnie Fay, Jetmir's Second: make Dogs instead of the Soldiers",
    board({
      you: { bf: ["Jinnie Fay, Jetmir's Second", 'Plains*2'], hand: ['Raise the Alarm'] },
    }),
  ),
  preset(
    'Blatant Thievery: one permanent from each opponent, none skipped',
    board({
      you: { bf: ['Island*7'], hand: ['Blatant Thievery'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Hill Giant'] }, { bf: ['Serra Angel'] }],
    }),
  ),
  preset(
    "Guff Rewrites History: you decide after seeing Bob's card",
    board({
      you: { bf: ['Ornithopter', 'Mountain*3'], hand: ['Guff Rewrites History'] },
      opp: [{ bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Mechtitan Core: choose the four to exile',
    board({
      you: { bf: ['Mechtitan Core', 'Ornithopter*4', 'Grizzly Bears', 'Sol Ring', 'Wastes*5'] },
    }),
  ),
  preset(
    'Thran Portal: its mana costs a life',
    board({
      you: { bf: ['Thran Portal'], hand: ['Opt'] },
    }),
  ),
  preset(
    'Perplexing Chimera: swap it for Bob\'s spell, then aim the spell at Bob',
    board({
      you: { bf: ['Perplexing Chimera'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Lightning Bolt'] },
      turn: 0,
    }),
  ),
  preset(
    'Gilraen, Dúnedain Protector: bring it back now or at the end step',
    board({
      you: { bf: ['Gilraen, Dúnedain Protector', 'Grizzly Bears', 'Plains*2'] },
    }),
  ),
  preset(
    'Filigree Vector: the creatures, Done, then the artifacts',
    board({
      you: { bf: ['Plains*4', 'Grizzly Bears', 'Ornithopter', 'Sol Ring'], hand: ['Filigree Vector'] },
      opp: [{ bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    "Kamahl's Will: both modes, the lands then Carol's Serra Angel",
    board({
      you: { bf: ['Forest*6', { name: 'Krenko, Mob Boss', commander: true }], hand: ["Kamahl's Will"] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Serra Angel'] }, { bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    'Sin, Unending Cataclysm: choose whose counters come off as it enters',
    board({
      you: { bf: ['Forest*5', 'Island*2'], hand: ['Sin, Unending Cataclysm'] },
      opp: [
        { bf: [{ name: 'Grizzly Bears', counters: { '+1/+1': 2 } }] },
        { bf: ['Hill Giant'] },
        { bf: [{ name: 'Serra Angel', counters: { '+1/+1': 1 } }] },
      ],
    }),
  ),
  preset(
    'Ixidron: every other nontoken creature turns face down',
    board({
      you: { bf: ['Island*5', 'Grizzly Bears'], hand: ['Ixidron'] },
      opp: [{ bf: ['Serra Angel'] }],
    }),
  ),
  // The Priest last: anything put onto the battlefield after it wasn't cast.
  preset(
    'Containment Priest: a reanimated creature is exiled instead',
    board({
      you: { bf: ['Swamp*2'], hand: ['Exhume'], gy: ['Grizzly Bears'] },
      opp: [{ bf: ['Containment Priest'] }],
    }),
  ),
  preset(
    'Containment Priest: Sin does what it does as it enters, then is exiled',
    board({
      you: { bf: ['Swamp*2'], hand: ['Exhume'], gy: ['Sin, Unending Cataclysm'] },
      opp: [{ bf: [{ name: 'Grizzly Bears', counters: { '+1/+1': 2 } }, 'Containment Priest'] }],
    }),
  ),
  preset(
    "Nahiri's Resolve: exile at your end step, back at your next upkeep",
    board({
      you: { bf: ["Nahiri's Resolve", 'Grizzly Bears', 'Sol Ring'] },
    }),
  ),
  preset(
    'Fortune, Loyal Steed: it and the creature that saddled it blink at end of combat',
    board({
      you: { bf: ['Fortune, Loyal Steed', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Spry and Mighty: the chosen two get the difference in power',
    board({
      you: { bf: ['Forest*5', 'Hill Giant', 'Grizzly Bears', 'Llanowar Elves'], hand: ['Spry and Mighty'] },
    }),
  ),
  preset(
    "Karn, Living Legacy: activate the emblem's ability from the emblems viewer",
    board({
      you: { bf: [{ name: 'Karn, Living Legacy', counters: { loyalty: 7 } }, 'Sol Ring'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    "Nahiri's Sacrifice: X is the mana value of what you sacrifice",
    board({
      you: { bf: ['Mountain*2', 'Sol Ring', 'Gray Ogre'], hand: ["Nahiri's Sacrifice"] },
      opp: { bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Dance of the Manse: up to X cards, each with mana value X or less',
    board({
      you: { bf: ['Plains*2', 'Island*2'], hand: ['Dance of the Manse'], gy: ['Sol Ring', 'Mind Stone', 'Hedron Archive'] },
    }),
  ),
  preset(
    "Lantern of Insight: a revealed top card stays seen once it's drawn",
    board({
      you: { bf: ['Lantern of Insight', 'Island*2'], hand: ['Vision Skeins'] },
      opp: { lib: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Comet, Stellar Pup: his damage goes to a creature or player you click, hexproof or not',
    board({
      you: { bf: ['Comet, Stellar Pup', 'Grizzly Bears'] },
      opp: { bf: ['Gladecover Scout'] },
    }),
  ),
  preset(
    'Game of Chaos: whoever wins the flip decides whether to flip again',
    board({
      you: { bf: ['Mountain*3'], hand: ['Game of Chaos'] },
      opp: { human: true },
    }),
  ),
  preset(
    'Game of Chaos: at four players, only the target opponent plays',
    board({
      you: { bf: ['Mountain*3'], hand: ['Game of Chaos'] },
      opp: [{}, { human: true }, {}],
    }),
  ),
  preset(
    'Jace, Architect of Thought: the other pile goes to the bottom of your library in the order you pick',
    board({
      you: { bf: ['Jace, Architect of Thought'], lib: ['Grizzly Bears', 'Shock', 'Counterspell'] },
    }),
  ),
  preset(
    "Jace, Architect of Thought: one search of every library, a card from each, then cast them free",
    board({
      you: { bf: [{ name: 'Jace, Architect of Thought', counters: { loyalty: 8 } }], lib: ['Divination', 'Forest'] },
      opp: { lib: ['Grizzly Bears', 'Hill Giant', 'Mountain'] },
    }),
  ),
  preset(
    'Jace, Architect of Thought: at four players, every library is searched at once',
    board({
      you: { bf: [{ name: 'Jace, Architect of Thought', counters: { loyalty: 8 } }] },
      opp: [{ lib: ['Grizzly Bears'] }, { lib: ['Hill Giant'] }, { lib: ['Shock'] }],
    }),
  ),
  preset(
    'Comet, Stellar Pup: at four players, any player can be chosen',
    board({
      you: { bf: ['Comet, Stellar Pup'] },
      opp: [{ bf: ['Grizzly Bears'] }, {}, {}],
    }),
  ),
  preset(
    "The Mimeoplasm: exile two creature cards, copy one, the other's power in counters",
    board({
      you: { bf: ['Swamp', 'Forest', 'Island*3'], hand: ['The Mimeoplasm'], gy: ['Serra Angel'] },
      opp: { gy: ['Grizzly Bears'] },
    }),
  ),
  preset(
    "Vesuvan Shapeshifter: turned face up, it's a copy of the creature you choose",
    board({
      you: { bf: ['Island*5'], hand: ['Vesuvan Shapeshifter'], lib: ['Island*3'] },
      opp: { bf: ['Fathom Seer'] },
    }),
  ),
  preset(
    'Phyrexian Processor: pay any amount of life as it enters',
    board({
      you: { bf: ['Wastes*8'], hand: ['Phyrexian Processor'], life: 20 },
    }),
  ),
  preset(
    'Fblthp, Lost on the Range: plot the top card of your library',
    board({
      you: { bf: ['Fblthp, Lost on the Range', 'Forest*2', 'Mountain*4'], lib: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Fblthp, Lost on the Range: a card with plot of its own offers both costs',
    board({
      you: { bf: ['Fblthp, Lost on the Range', 'Mountain*4'], lib: ['Longhorn Sharpshooter'] },
      opp: { life: 20 },
    }),
  ),
  preset(
    'Fblthp, Lost on the Range: plot from the top in a 4-player game',
    board({
      you: { bf: ['Fblthp, Lost on the Range', 'Forest*2'], lib: ['Grizzly Bears'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    "Illusion of Choice: you pick Bob's vote",
    board({
      you: { bf: ['Island*5'], hand: ['Illusion of Choice', 'Plea for Power'] },
    }),
  ),
  preset(
    "Illusion of Choice: Bob says whether to take Ballot Broker's additional vote, you pick it",
    board({
      you: { bf: ['Island*5'], hand: ['Illusion of Choice', 'Plea for Power'] },
      opp: { human: true, bf: ['Ballot Broker'] },
    }),
  ),
  preset(
    'Illusion of Choice: at four players, you pick every vote',
    board({
      you: { bf: ['Island*2', 'Plains*2'], hand: ['Illusion of Choice', "Council's Judgment"] },
      opp: [{ bf: ['Hill Giant'] }, { bf: ['Grizzly Bears'] }, { bf: ['Serra Angel'] }],
    }),
  ),
  preset(
    'God-Eternal Kefnet: reveal the first card you draw, and cast its copy for {2} less',
    board({
      you: {
        bf: ['God-Eternal Kefnet', 'Island*4'],
        hand: ['Divination'],
        lib: ['Divination', 'Island', 'Island', 'Island', 'Island', 'Island'],
      },
    }),
  ),
  preset(
    'God-Eternal Kefnet: a land drawn first can be kept hidden',
    board({
      you: { bf: ['God-Eternal Kefnet', 'Island*3'], hand: ['Divination'], lib: ['Island', 'Divination', 'Island'] },
    }),
  ),
  preset(
    'Unstable Glyphbridge: you spare one small creature of each player, the rest are destroyed',
    board({
      you: { bf: ['Grizzly Bears', 'Hill Giant', 'Plains*5'], hand: ['Unstable Glyphbridge'] },
      opp: { bf: ['Llanowar Elves', 'Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Stick Together: you keep a party, one creature for each type',
    board({
      you: {
        bf: ['Anointer Priest', 'Ana Disciple', 'Ana Disciple', 'Universal Automaton', 'Grizzly Bears', 'Plains*5'],
        hand: ['Stick Together'],
      },
      opp: { bf: ['Ash Zealot', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Stick Together: at four players, each player keeps a party',
    board({
      you: { bf: ['Anointer Priest', 'Grizzly Bears', 'Plains*5'], hand: ['Stick Together'] },
      opp: [{ bf: ['Ash Zealot', 'Hill Giant'] }, { bf: ['Ana Disciple', 'Ana Disciple'] }, { bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Extract Brain: Bob chooses two cards, you look at them and cast one free',
    board({
      you: { bf: ['Island*3', 'Swamp'], hand: ['Extract Brain'] },
      opp: { human: true, hand: ['Lightning Bolt', 'Island', 'Hill Giant'] },
    }),
  ),
  preset(
    'Extract Brain: at four players, only the target opponent chooses',
    board({
      you: { bf: ['Island*2', 'Swamp'], hand: ['Extract Brain'] },
      opp: [{ hand: ['Grizzly Bears'] }, { hand: ['Lightning Bolt'] }, { hand: ['Hill Giant'] }],
    }),
  ),
  preset(
    'God-Eternal Kefnet: at four players, the copy is cast as it resolves',
    board({
      you: {
        bf: ['God-Eternal Kefnet', 'Island*4'],
        hand: ['Divination'],
        lib: ['Divination', 'Island', 'Island', 'Island', 'Island', 'Island'],
      },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Celestial Reunion: behold two creatures that share a type, then name it',
    board({
      you: {
        bf: ['Llanowar Elves', 'Elvish Mystic', 'Grizzly Bears', 'Forest*2'],
        hand: ['Celestial Reunion', 'Elvish Visionary'],
        lib: ['Fyndhorn Elves'],
      },
    }),
  ),
  preset(
    "Mausoleum Turnkey: an opponent picks which creature card comes back",
    board({
      you: { bf: ['Swamp*4'], hand: ['Mausoleum Turnkey'], gy: ['Grizzly Bears', 'Hill Giant'] },
      opp: { human: true },
    }),
  ),
  preset(
    "Mausoleum Turnkey: name the opponent who picks, in a 4-player game",
    board({
      you: { bf: ['Swamp*4'], hand: ['Mausoleum Turnkey'], gy: ['Grizzly Bears', 'Hill Giant'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Centaur of Attention: five dice stored, some rerolled at the beginning of combat',
    board({
      you: { bf: ['Forest*5'], hand: ['Centaur of Attention'] },
    }),
  ),
  // --- Attractions on the board (2026-11-14, phase 2) -----------------------------
  preset(
    'Attractions: the Attraction deck and junkyard beside the command zone',
    board({
      you: {
        attractions: ['Balloon Stand', 'Bumper Cars', 'Clown Extruder', 'Concession Stand', 'Fortune Teller'],
        junkyard: ['Trash Bin', 'Hall of Mirrors'],
      },
      opp: [{ attractions: ['Haunted House', 'Information Booth', 'Kiddie Coaster'] }, {}, { junkyard: ['Spinny Ride'] }],
    }),
  ),
  preset(
    'Attractions: an opened Attraction shows its lit numbers',
    board({
      you: {
        bf: ['Swamp*4'],
        hand: ['Step Right Up'],
        attractions: ['Balloon Stand', 'Bumper Cars', 'Clown Extruder'],
      },
      // A full table: the quadrant's smaller tiles.
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Attractions: a roll to visit at the start of your main phase',
    board({
      // The board's seeded die comes up 4: Balloon Stand's 200c printing
      // lights it, Bumper Cars' first printing doesn't.
      you: { bf: [{ name: 'Balloon Stand', collector: '200c' }, 'Bumper Cars'] },
      step: 'upkeep',
    }),
  ),
  // --- Two colours chosen, damage divided by another player (2026-11-14, build-family) ---
  preset(
    'Tablet of the Guilds: choose two different colors as it enters',
    board({
      you: { bf: ['Wastes*2', 'Forest', 'Plains'], hand: ['Tablet of the Guilds', 'Watchwolf'] },
    }),
  ),
  preset(
    'Master of the Wild Hunt: the target creature\'s controller divides its damage among the Wolves',
    board({
      you: { bf: ['Master of the Wild Hunt', 'Wolf Token*3'] },
      opp: { human: true, bf: ['Craw Wurm'] },
    }),
  ),
  preset(
    'Master of the Wild Hunt: in a 4-player game, the target\'s controller divides',
    board({
      you: { bf: ['Master of the Wild Hunt', 'Wolf Token*2'] },
      opp: [{}, { bf: ['Hill Giant'] }, {}],
    }),
  ),
  preset(
    'Gollum, Scheming Guide: an opponent guesses whether the top card is the kind you chose',
    board({
      you: { bf: ['Gollum, Scheming Guide'], lib: ['Lightning Bolt', 'Swamp'] },
      opp: { human: true },
    }),
  ),
  preset(
    'Master of Predicaments: the player guesses a hidden card\'s mana value',
    board({
      you: { bf: ['Master of Predicaments'], hand: ['Shivan Dragon', 'Island'] },
    }),
  ),
  preset(
    'Memories Returning: you and an opponent take turns picking from the five revealed',
    board({
      you: {
        bf: ['Island*4'],
        hand: ['Memories Returning'],
        lib: ['Lightning Bolt', 'Grizzly Bears', 'Shivan Dragon', 'Hill Giant', 'Craw Wurm'],
      },
      opp: { human: true },
    }),
  ),
  // --- A planeswalker type chosen (2026-11-14) ------------------------------------
  preset(
    'Deification: choosing a planeswalker type',
    board({
      you: { bf: ['Plains*2', 'Jace Beleren', 'Grizzly Bears'], hand: ['Deification'] },
      // A full table: the menu beside four quadrants.
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Thrasta, Tempest\'s Roar: damage past a planeswalker\'s loyalty goes on to its controller',
    board({
      you: { bf: ['Thrasta, Tempest\'s Roar'] },
      opp: { bf: [{ name: 'Jace Beleren', counters: { loyalty: 3 } }] },
    }),
  ),
  preset(
    'Thrasta, Tempest\'s Roar: in a 4-player game, another attacker\'s damage counts toward the loyalty',
    board({
      you: { bf: ['Thrasta, Tempest\'s Roar', 'Grizzly Bears'] },
      opp: [{}, { bf: [{ name: 'Jace Beleren', counters: { loyalty: 7 } }] }, {}],
    }),
  ),
  // --- "Choose X" modes (2026-11-14) ------------------------------------------------
  preset(
    'Doomsday Confluence: the modes you choose are its X',
    board({
      you: { bf: ['Swamp*6'], hand: ['Doomsday Confluence'] },
      // A full table: the banner beside four quadrants.
      opp: [{ bf: ['Grizzly Bears'] }, {}, {}],
    }),
  ),
  // --- Graveyard cards chosen by their card types (2026-11-14) ---------------------
  preset(
    'Nethergoyf: escape exiles cards with four card types among them',
    board({
      you: {
        bf: ['Swamp*3'],
        gy: ['Nethergoyf', 'Grizzly Bears', 'Hill Giant', 'Lightning Bolt', 'Divination', 'Sol Ring', 'Glorious Anthem'],
      },
    }),
  ),
  // --- Life to 0 replaced, and a number chosen as it enters (2026-11-14) -----------
  preset(
    'Enduring Angel: a loss that would leave you at 0 transforms it instead',
    board({
      you: { bf: ['Enduring Angel', 'Swamp*2'], hand: ["Night's Whisper"], lib: ['Island*3'], life: 2 },
    }),
  ),
  preset(
    'Sanctum Prelate: choose any number as it enters',
    board({
      you: { bf: ['Plains*3', 'Mountain', 'Forest'], hand: ['Sanctum Prelate', 'Lightning Bolt', 'Llanowar Elves'] },
    }),
  ),
  // --- A spell that costs {1} less for each creature tapped (2026-11-14) -----------
  preset(
    'Explosive Singularity: tap at least five, and more if you like',
    board({
      you: {
        bf: ['Mountain*5', 'Grizzly Bears', 'Elite Vanguard', 'Hill Giant', 'Ornithopter', 'Savannah Lions', 'Raging Goblin'],
        hand: ['Explosive Singularity'],
      },
    }),
  ),
  preset(
    'Explosive Singularity: tapping creatures for it in a 4-player game',
    board({
      you: {
        bf: ['Mountain*5', 'Grizzly Bears', 'Hill Giant', 'Ornithopter', 'Savannah Lions', 'Raging Goblin'],
        hand: ['Explosive Singularity'],
      },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Heirloom Epic: tapping creatures rather than paying its {4}',
    board({
      you: { bf: ['Heirloom Epic', 'Spellbook', 'Grizzly Bears', 'Ornithopter', 'Wastes*2'] },
      opp: { bf: ['Hill Giant', 'Plains'] },
    }),
  ),
  preset(
    'Heirloom Epic: tapping creatures for it in a 4-player game',
    board({
      you: { bf: ['Heirloom Epic', 'Grizzly Bears', 'Hill Giant', 'Ornithopter', 'Savannah Lions'] },
      opp: [{ bf: ['Llanowar Elves'] }, {}, {}],
    }),
  ),
  // --- Client fixes (2026-11-14) ----------------------------------------------
  preset(
    "Lich's Mastery: exile a mix from your permanents, hand and graveyard",
    board({
      you: { bf: ["Lich's Mastery", 'Llanowar Elves', 'Mountain'], hand: ['Lightning Bolt', 'Grizzly Bears'], gy: ['Hill Giant'] },
    }),
  ),
  preset(
    'Nicol Bolas, Dragon-God: each opponent exiles a card from hand or a permanent (4 players)',
    board({
      you: { bf: ['Nicol Bolas, Dragon-God'] },
      opp: [
        { human: true, bf: ['Llanowar Elves'], hand: ['Grizzly Bears'] },
        { bf: ['Hill Giant'], hand: ['Shock'] },
        { bf: ['Grizzly Bears'] },
      ],
    }),
  ),
  preset(
    'Descent into Madness: you choose first, then each opponent, all exiled together',
    board({
      you: { bf: ['Descent into Madness', 'Llanowar Elves'], hand: ['Grizzly Bears'] },
      opp: { bf: ['Hill Giant', 'Forest'], hand: ['Shock'] },
      turn: 0,
      step: 'end',
    }),
  ),
  // --- Another player chooses the colour of the mana they're given (2026-11-16)
  preset(
    'Spectral Searchlight: Bob chooses the colour of the mana you give him',
    board({
      you: { bf: ['Spectral Searchlight', 'Mountain'], hand: ['Lightning Bolt'] },
      opp: { human: true, hand: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Spectral Searchlight: Carol is asked, and only Carol (4 players)',
    board({
      you: { bf: ['Spectral Searchlight', 'Mountain'], hand: ['Lightning Bolt'] },
      opp: [{}, { human: true }, {}],
    }),
  ),
  preset(
    'Baxter Building: four mana in any combination is one menu row',
    board({
      you: { bf: ['Baxter Building', 'Island*4', 'Craw Wurm'], hand: ['Fusion Elemental'] },
    }),
  ),
  preset(
    'Star Athlete: a click lists both ways to cast it, each with its cost',
    board({
      you: { bf: ['Mountain*4'], hand: ['Star Athlete', 'Shock', 'Mountain'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Boseiju, Who Endures: its Channel pill stays inside the card',
    board({
      you: { bf: ['Forest*2'], hand: ['Boseiju, Who Endures', 'Grizzly Bears', 'Forest'] },
      opp: { bf: ['Sol Ring'] },
    }),
  ),
  // --- Name stickers (2026-11-16) ---------------------------------------------
  // A board's player with a card that puts stickers brings every playable
  // sheet, and has the first three: Trendy / Circus / Pirate, Night /
  // Brushwagg / Ringmaster and Urza's / Dark / Cannonball.
  preset(
    '_____ Goblin: a name sticker fills its blank and adds {R} for each vowel',
    board({
      you: { bf: ['Mountain*3'], hand: ['_____ Goblin', 'Gray Ogre'] },
    }),
  ),
  preset(
    '_____ Goblin: no sticker, no mana',
    board({
      you: { bf: ['Mountain*3'], hand: ['_____ Goblin'] },
    }),
  ),
  preset(
    'Wizards of the _____: its blank is at the end of its name',
    board({
      you: { bf: ['Island*4'], hand: ['Wizards of the _____'], lib: ['Grizzly Bears', 'Hill Giant', 'Forest', 'Swamp'] },
    }),
  ),
  preset(
    '_____ Goblin: name stickers at a four-player table',
    board({
      you: { bf: ['Mountain*3'], hand: ['_____ Goblin', 'Gray Ogre'] },
      opp: [{}, {}, {}],
    }),
  ),
  // --- Tickets, ability and P/T stickers (2026-12-02) -------------------------
  preset(
    'Stiltstrider: two tickets pay for an ability sticker',
    board({
      you: { bf: ['Forest*5', 'Grizzly Bears'], hand: ['Stiltstrider'] },
    }),
  ),
  preset(
    'Wolf in _____ Clothing: a name sticker\'s vowels count its targets',
    board({
      you: { bf: ['Swamp*4'], hand: ['Wolf in _____ Clothing'] },
      opp: { bf: ['Grizzly Bears', 'Llanowar Elves', 'Savannah Lions'] },
    }),
  ),
  preset(
    'Lineprancers: a power and toughness sticker at a four-player table',
    board({
      you: { bf: ['Forest*2', 'Grizzly Bears'], hand: ['Lineprancers'] },
      opp: [{}, {}, {}],
    }),
  ),
  // --- The last sticker cards (2026-12-02) -----------------------------------
  preset(
    'Scampire: a sticker on a creature card in your graveyard',
    board({
      you: { bf: ['Swamp*3'], hand: ['Scampire'], gy: ['Grizzly Bears', 'Lightning Bolt'] },
    }),
  ),
  preset(
    '_____ _____ Rocketship: choose a letter as it attacks',
    board({
      you: { bf: ['_____ _____ Rocketship', 'Grizzly Bears', 'Hill Giant'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Last Voyage of the _____: an enchantment becomes an Aura on a returned creature',
    board({
      you: { bf: ['Swamp*4'], hand: ['Last Voyage of the _____'], gy: ['Grizzly Bears'] },
    }),
  ),
  // --- A card's colours on the board (2026-12-22) ----------------------------
  preset(
    'Dino DNA: its copy of a black creature is green',
    board({
      you: { bf: ['Swamp*8', 'Dino DNA'], gy: ['Grave Titan'] },
    }),
  ),
  preset(
    "Painter's Servant: every card becomes the chosen colour too",
    board({
      you: { bf: ['Forest*2', 'Sol Ring'], hand: ["Painter's Servant"] },
      opp: { bf: ['Grizzly Bears', 'Goblin King', 'Forest'] },
    }),
  ),
  // --- A sticker as part of casting (2026-12-22) -----------------------------
  preset(
    'Wicker Picker: a sticker on a creature spell as you cast it',
    board({
      you: { bf: ['Forest*3', 'Wicker Picker'], hand: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Wicker Picker: two of them at a four-player table',
    board({
      you: { bf: ['Forest*4', 'Wicker Picker*2'], hand: ['Grizzly Bears'] },
      opp: [{}, {}, {}],
    }),
  ),
  // --- One creature type for another in a card's text (2026-11-16) -----------
  preset(
    "New Blood: Bob's Goblin King becomes your Vampire lord",
    board({
      you: { bf: ['Vampire Nighthawk', 'Swamp*4'], hand: ['New Blood'] },
      opp: { bf: ['Goblin King', 'Goblin Piker'] },
    }),
  ),
  preset(
    'New Blood: stealing a creature in a 4-player game',
    board({
      you: { bf: ['Vampire Nighthawk', 'Swamp*4'], hand: ['New Blood'] },
      opp: [{ bf: ['Goblin Piker'] }, { bf: ['Krenko, Mob Boss'] }, { bf: ['Llanowar Elves'] }],
    }),
  ),
  preset(
    'Artificial Evolution: two creature types, the second never Wall',
    board({
      you: { bf: ['Island'], hand: ['Artificial Evolution'] },
      opp: { bf: ['Goblin King', 'Llanowar Elves'] },
    }),
  ),
  // --- Restarting the game (2026-11-16) ---------------------------------------------
  // Each library's top seven is a hand a bot keeps: the restarted game deals
  // from the old one's library first, unshuffled on a builder board.
  preset(
    'Karn Liberated: −14 starts a new game, the Angel it exiled on your side',
    board({
      you: {
        bf: [{ name: 'Karn Liberated', counters: { loyalty: 14 } }, 'Plains*2'],
        hand: ['Grizzly Bears'],
        lib: KARN_KEEPABLE,
        life: 12,
      },
      opp: {
        bf: ['Hill Giant'],
        exile: [
          { name: 'Serra Angel', exiledWith: 'Karn Liberated' },
          { name: 'Pacifism', exiledWith: 'Karn Liberated' },
          'Lightning Bolt',
        ],
        lib: KARN_KEEPABLE,
        life: 7,
      },
    }),
  ),
  preset(
    'Karn Liberated: −14 in a 4-player game sends a commander home',
    board({
      you: { bf: [{ name: 'Karn Liberated', counters: { loyalty: 15 } }], lib: KARN_KEEPABLE },
      opp: [
        { bf: [{ name: 'Kenrith, the Returned King', commander: true }], lib: KARN_KEEPABLE },
        { exile: [{ name: 'Serra Angel', exiledWith: 'Karn Liberated' }], lib: KARN_KEEPABLE },
        { bf: ['Hill Giant'], lib: KARN_KEEPABLE },
      ],
    }),
  ),
  // --- Targets handled player by player (2026-11-16) ---------------------------
  preset(
    "Soulfire Eruption: you pick which of Bob's targets goes first",
    board({
      you: { bf: ['Mountain*10'], hand: ['Soulfire Eruption'], lib: ['Lightning Bolt', 'Hill Giant'] },
      opp: { bf: ['Ancient Brontodon'] },
    }),
  ),
  preset(
    "Soulfire Eruption: one player's targets at a time in a 4-player game",
    board({
      you: {
        bf: ['Mountain*9'],
        hand: ['Soulfire Eruption'],
        lib: ['Lightning Bolt', 'Grizzly Bears', 'Hill Giant', 'Craw Wurm'],
      },
      opp: [{}, { bf: ['Ancient Brontodon'] }, {}],
    }),
  ),
  preset(
    "Kaboom!: a target's own question comes before the next pick",
    board({
      you: { bf: ['Mountain*5'], hand: ['Kaboom!'], lib: ['Forest', 'Lightning Bolt', 'Hill Giant'] },
      opp: { bf: ['Jace Beleren'] },
    }),
  ),
  // --- A die's result shifted after the roll (2026-11-16) ---------------------
  // Each board's seeded die comes up 4.
  preset(
    'Night Shift of the Living Dead: pay 1 life to move your die by one',
    board({
      you: { bf: ['Night Shift of the Living Dead', 'Vegetation Abomination'] },
    }),
  ),
  preset(
    'Night Shift of the Living Dead: two cards shift one die at a four-player table',
    board({
      you: {
        bf: [
          'Night Shift of the Living Dead',
          { name: 'Xenosquirrels', counters: { '+1/+1': 2 } },
          'Vegetation Abomination',
        ],
      },
      opp: [{}, {}, {}],
    }),
  ),
  // --- A Sliver that may go on top of its library instead of dying (2026-11-16)
  preset(
    'Pulmonic Sliver: a destroyed Sliver may go on top of your library instead',
    board({
      you: { bf: ['Pulmonic Sliver', 'Muscle Sliver', 'Swamp*3'], hand: ['Murder'] },
    }),
  ),
  preset(
    'Pulmonic Sliver: a wrath asks once about all your Slivers',
    board({
      you: { bf: ['Pulmonic Sliver', 'Muscle Sliver', 'Winged Sliver', 'Grizzly Bears', 'Plains*4'], hand: ['Wrath of God'] },
    }),
  ),
  preset(
    'Pulmonic Sliver: a wrath with Slivers on every side (4 players)',
    board({
      you: { bf: ['Pulmonic Sliver', 'Plains*4'], hand: ['Wrath of God'] },
      opp: [{ human: true, bf: ['Muscle Sliver'] }, { bf: ['Winged Sliver'] }, { bf: ['Grizzly Bears'] }],
    }),
  ),
  // --- Which permission a card is played under (2026-11-16) ------------------
  preset(
    "The Fourth Doctor: cast the top card under the Doctor's permission or the Skull's",
    board({
      you: { bf: ['The Fourth Doctor', 'Crystal Skull, Isu Spyglass', 'Island*4'], lib: ['Sol Ring', 'Mind Stone'] },
    }),
  ),
  preset(
    "The Fourth Doctor: a legendary land under Courser's permission or the Doctor's, in a 4-player game",
    board({
      you: { bf: ['The Fourth Doctor', 'Courser of Kruphix', 'Island*2'], lib: ["Gaea's Cradle", 'Sol Ring'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    "Mavinda, Students' Advocate: a spell from your graveyard costs {8} more unless it targets your creature",
    board({
      you: { bf: ["Mavinda, Students' Advocate", 'Grizzly Bears', 'Forest*2'], gy: ['Giant Growth'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  // --- Cards exiled with a creature, counted (2026-11-16) ---------------------
  preset(
    'Hostile Hostel: the third soul counter turns it into Creeping Inn, untapped',
    board({
      you: { bf: [{ name: 'Hostile Hostel', counters: { soul: 2 } }, 'Grizzly Bears', 'Wastes'] },
    }),
  ),
  // --- A mana ability a player has (2026-11-16) ------------------------------
  preset(
    'Channel: "Pay 1 life: Add {C}." on your own panel',
    board({ you: { bf: ['Forest*2'], hand: ['Channel'] } }),
  ),
  preset(
    'Channel: a spell your lands can\'t pay is paid with life',
    board({ you: { bf: ['Forest*4'], hand: ['Channel', 'Colossal Dreadmaw'] } }),
  ),
  preset(
    'Channel: the button is yours alone, and gone at the end of your turn, in a 4-player game',
    board({ you: { bf: ['Forest*2'], hand: ['Channel'] }, opp: [{}, {}, {}] }),
  ),
  preset(
    "Reap: no more cards than Bob's black permanents",
    board({
      you: { bf: ['Forest*2'], hand: ['Reap'], gy: ['Grizzly Bears', 'Hill Giant', 'Gray Ogre'] },
      opp: { bf: ['Gravedigger', 'Phyrexian Arena', 'Craw Wurm'] },
    }),
  ),
  preset(
    "Reap: each opponent's own count in a 4-player game",
    board({
      you: { bf: ['Forest*2'], hand: ['Reap'], gy: ['Grizzly Bears', 'Hill Giant', 'Gray Ogre'] },
      opp: [{ bf: ['Gravedigger', 'Phyrexian Arena'] }, { bf: ['Vampire Nighthawk'] }, { bf: ['Craw Wurm'] }],
    }),
  ),
  preset(
    'Reap: an opponent with no black permanents leaves nothing to pick',
    board({
      you: { bf: ['Forest*2'], hand: ['Reap'], gy: ['Grizzly Bears', 'Hill Giant'] },
      opp: { bf: ['Craw Wurm'] },
    }),
  ),
  // --- A spell no mana can pay for (2026-11-16) --------------------------------
  preset(
    'Hogaak, Arisen Necropolis: five cards delved, two creatures for the rest',
    board({
      you: {
        bf: ['Swamp*3', 'Walking Corpse', 'Llanowar Elves', 'Ornithopter*2'],
        hand: ['Hogaak, Arisen Necropolis'],
        gy: ['Opt', 'Shock', 'Forest', 'Grizzly Bears', 'Lightning Bolt'],
      },
    }),
  ),
  preset(
    'Hogaak, Arisen Necropolis: seven creatures pay it alone in a 4-player game',
    board({
      you: {
        bf: ['Swamp', 'Walking Corpse', 'Llanowar Elves', 'Ornithopter*5'],
        hand: ['Hogaak, Arisen Necropolis'],
      },
      opp: [{}, {}, {}],
    }),
  ),
  // --- A spell copied for each permanent or player it could target (2026-11-16) ---
  preset(
    'Radiate: a Bolt copied for each other creature and player, ordered a copy at a time',
    board({
      you: { bf: ['Mountain*5', 'Grizzly Bears'], hand: ['Radiate'] },
      opp: { human: true, bf: ['Mountain', 'Hill Giant'], hand: ['Lightning Bolt'] },
      turn: 0,
    }),
  ),
  // --- Each player orders their own exiled permanents (2026-11-17) ---------------
  preset(
    'Chaotic Transformation: you pick which of your exiled permanents is replaced first',
    board({
      you: {
        bf: ['Mountain*6', 'Sol Ring', 'Llanowar Elves'],
        hand: ['Chaotic Transformation'],
        lib: ['Ornithopter', 'Grizzly Bears'],
      },
    }),
  ),
  preset(
    'Chaotic Transformation: in a 4-player game, Bob picks the order of his own',
    board({
      you: { bf: ['Mountain*6'], hand: ['Chaotic Transformation'] },
      opp: [
        { human: true, bf: ['Sol Ring', 'Llanowar Elves'], lib: ['Ornithopter', 'Grizzly Bears'] },
        {},
        {},
      ],
    }),
  ),
  // --- A card chosen from among those that left a graveyard (2026-11-17) ---------
  preset(
    'Spirit of Resilience: a graveyard exiled, then a copy of a creature card from among it',
    board({
      you: {
        bf: ['Spirit of Resilience'],
        hand: ['Bojuka Bog'],
        gy: ['Grizzly Bears', 'Sol Ring', 'Lightning Bolt'],
      },
    }),
  ),
  preset(
    'Spirit of Resilience: in a 4-player game, a creature card reanimated is found on the battlefield',
    board({
      you: { bf: ['Spirit of Resilience', 'Swamp'], hand: ['Reanimate'], gy: ['Hill Giant'] },
      opp: [{}, {}, {}],
    }),
  ),
  // --- Life totals redistributed (2026-11-17) ---------------------------------------
  preset(
    "Reverse the Sands: you take Bob's life total and he gets yours",
    board({
      you: { life: 5, bf: ['Plains*8'], hand: ['Reverse the Sands'] },
      opp: { life: 30 },
    }),
  ),
  preset(
    'Reverse the Sands: in a 4-player game, one question a player from the totals left',
    board({
      you: { life: 5, bf: ['Plains*8'], hand: ['Reverse the Sands'] },
      opp: [{ life: 10 }, { life: 20 }, { life: 30 }],
    }),
  ),
  // --- A search's finds split twice, one to an opponent (2026-11-17) ---------------
  preset(
    'Verdant Mastery: in a 4-player game, you choose which opponent gets a land',
    board({
      you: { bf: ['Forest*4'], hand: ['Verdant Mastery'], lib: ['Forest', 'Island', 'Swamp', 'Plains', 'Wastes'] },
      opp: [{}, {}, {}],
    }),
  ),
  // --- Your graveyard chosen from by an opponent (2026-11-17) ----------------------
  preset(
    'Dawnbreak Reclaimer: Bob chooses the creature card of yours that may return',
    board({
      you: { bf: ['Dawnbreak Reclaimer'], gy: ['Grizzly Bears', 'Llanowar Elves'] },
      opp: { gy: ['Hill Giant', 'Lightning Bolt'] },
    }),
  ),
  // --- Cards exiled, then separated into piles (2026-11-17) ------------------------
  preset(
    'Brilliant Ultimatum: play a land and cast spells free from the pile you choose',
    board({
      you: {
        bf: ['Plains*2', 'Island*3', 'Swamp*2'],
        hand: ['Brilliant Ultimatum'],
        lib: ['Forest', 'Divination', 'Grizzly Bears', 'Island', 'Lightning Bolt'],
      },
      opp: { human: true },
    }),
  ),
  preset(
    "Boneyard Parley: Bob's creature cards come back under your control",
    board({
      you: { bf: ['Swamp*7'], hand: ['Boneyard Parley'], gy: ['Hill Giant'] },
      opp: { gy: ['Grizzly Bears', 'Serra Angel'], human: true },
    }),
  ),
  // --- A vote for a card in your graveyard (2026-11-17) ----------------------------
  preset(
    'Custodi Squire: each player votes for a card in your graveyard, a tie returns both',
    board({
      you: { bf: ['Plains*5'], hand: ['Custodi Squire'], gy: ['Sol Ring', 'Grizzly Bears', 'Lightning Bolt'] },
      opp: { gy: ['Hill Giant'], human: true },
    }),
  ),
  preset(
    'Custodi Squire: in a 4-player game, the most votes wins',
    board({
      you: { bf: ['Plains*5'], hand: ['Custodi Squire'], gy: ['Sol Ring', 'Grizzly Bears'] },
      opp: [{ human: true }, { human: true }, { human: true }],
    }),
  ),
  // --- Three cards with different names discarded (2026-11-17) -------------------
  preset(
    "Ormos, Archive Keeper: its cost's three cards must have different names",
    board({
      you: { bf: ['Ormos, Archive Keeper', 'Island*3'], hand: ['Shock', 'Shock', 'Forest', 'Grizzly Bears'] },
      opp: {},
    }),
  ),
  preset(
    'Ormos, Archive Keeper: in a 4-player game, draws from an empty library become counters',
    board({
      you: { bf: ['Ormos, Archive Keeper', 'Island*3'], hand: ['Shock', 'Forest', 'Grizzly Bears'], lib: ['Wastes', 'Wastes'] },
      opp: [{}, {}, {}],
      // One basic each: with none, a 4-player board's first player draws
      // from an empty library on turn 1 (rule 103.8a skips that draw only
      // in a two-player game).
      fill: 1,
    }),
  ),
  // --- Collect evidence rather than pay the mana cost (2026-11-17) -----------------
  preset(
    'Conspiracy Unraveler: cast a spell by collecting evidence 10',
    board({
      you: {
        bf: ['Conspiracy Unraveler'],
        hand: ['Hill Giant'],
        gy: ['Gray Merchant of Asphodel', 'Hill Giant', 'Grizzly Bears'],
      },
    }),
  ),
  // --- Spend only black mana on a spell's X (2026-11-17) ---------------------------
  preset(
    'Consume Spirit: X only as high as the black mana',
    board({
      you: { bf: ['Swamp*3', 'Mountain*2'], hand: ['Consume Spirit'] },
    }),
  ),
  // --- A freerunning cost that isn't mana (2026-11-17) -----------------------------
  preset(
    'Escape Detection: freerunning by returning a blue creature',
    board({
      you: { bf: ['Agate-Blade Assassin', 'Merfolk Looter', 'Phantom Warrior'], hand: ['Escape Detection'] },
      opp: { bf: [{ name: 'Grizzly Bears', tapped: true }] },
    }),
  ),
  preset(
    'Lodestone Bauble: with no targets, a player is still chosen',
    board({
      you: { bf: ['Lodestone Bauble', 'Wastes'] },
      opp: { gy: ['Forest', 'Island'] },
    }),
  ),
  preset(
    'Grizzly Bears: a combat with no attack has no blockers or damage step',
    board({
      you: { bf: ['Grizzly Bears'] },
      opp: { bf: ['Hill Giant'] },
    }),
  ),
  preset(
    'Fencing Ace: no second strike at a player the first strike killed',
    board({
      you: { bf: ['Fencing Ace', { name: 'Basilisk Collar', attach: 'Fencing Ace' }] },
      opp: [{ life: 1 }, {}],
    }),
  ),
  preset(
    "Lodestone Bauble: in a 4-player game, the lands go back on top of their owner's library",
    board({
      you: { bf: ['Lodestone Bauble', 'Wastes'] },
      opp: [{}, { gy: ['Forest', 'Island'] }, {}],
      fill: 1,
    }),
  ),
  // --- Three piles, one chosen at random (2026-11-18) ----------------------------
  preset(
    'Whims of the Fates: separate your permanents into three piles',
    board({
      you: { bf: ['Mountain*6', 'Grizzly Bears', 'Hill Giant', 'Llanowar Elves'], hand: ['Whims of the Fates'] },
      opp: { bf: ['Serra Angel', 'Craw Wurm', 'Forest*2'] },
    }),
  ),
  preset(
    "Whims of the Fates: in a 4-player game, everyone's piles are picked at random",
    board({
      you: { bf: ['Mountain*6', 'Grizzly Bears'], hand: ['Whims of the Fates'] },
      opp: [{ bf: ['Serra Angel', 'Forest'] }, { bf: ['Craw Wurm', 'Island'] }, { bf: ['Hill Giant', 'Swamp'] }],
    }),
  ),
  // --- The game's turn order reversed (2026-11-18) -----------------------------------
  preset(
    'Aeon Engine: play goes the other way round the table, and the seats stay put',
    board({
      you: { bf: ['Aeon Engine'] },
      opp: [{}, {}, {}],
    }),
  ),
  // --- The attacking player chooses how each creature blocks (2026-11-18) --------
  preset(
    "Invasion Plans: you choose how Bob's creatures block",
    board({
      you: { bf: ['Invasion Plans', 'Grizzly Bears', 'Hill Giant'] },
      opp: { bf: ['Savannah Lions', 'Elite Vanguard'] },
    }),
  ),
  preset(
    'Invasion Plans: in a 4-player game, you choose each defending player\'s blocks',
    board({
      you: { bf: ['Invasion Plans', 'Grizzly Bears', 'Hill Giant'] },
      opp: [{ bf: ['Savannah Lions'] }, { bf: ['Serra Angel'] }, { bf: ['Elite Vanguard'] }],
    }),
  ),
  // --- Must be blocked by two or more creatures (2026-11-18) -----------------------
  preset(
    'Gorm the Great: two of your creatures must block it',
    board({
      you: { bf: ['Grizzly Bears', 'Llanowar Elves'] },
      opp: { human: true, bf: ['Gorm the Great'] },
      turn: 0,
      step: 'begin-combat',
    }),
  ),
  preset(
    'Gorm the Great: in a 4-player game, the player attacked blocks with two',
    board({
      you: { bf: ['Grizzly Bears', 'Llanowar Elves'] },
      opp: [{ human: true, bf: ['Gorm the Great'] }, { bf: ['Hill Giant'] }, { bf: ['Llanowar Elves'] }],
      turn: 0,
      step: 'begin-combat',
    }),
  ),
  // --- Must attack with at least one creature (2026-11-18) -------------------------
  preset(
    'Seeker of Slaanesh: one of your creatures must attack',
    board({
      you: { bf: ['Grizzly Bears', 'Hill Giant'] },
      opp: { bf: ['Seeker of Slaanesh'] },
      step: 'begin-combat',
    }),
  ),
  preset(
    'Trove of Temptation: in a 4-player game, one creature must attack Bob or his planeswalker',
    board({
      you: { bf: ['Grizzly Bears', 'Hill Giant'] },
      opp: [{ bf: ['Trove of Temptation', 'Jace Beleren'] }, {}, {}],
      step: 'begin-combat',
    }),
  ),
  // --- A die you choose to ignore (2026-11-18) ---------------------------------------
  preset(
    'Bamboozling Beeble: you choose which of your two dice to ignore',
    board({
      you: { bf: ['Bamboozling Beeble', 'Island', 'Component Pouch'] },
    }),
  ),
  preset(
    'Bamboozling Beeble: in a 4-player game, the choice is yours',
    board({
      you: { bf: ['Bamboozling Beeble', 'Island', 'Component Pouch'] },
      opp: [{}, {}, {}],
    }),
  ),
  // --- Each opponent in turn chooses a card from one reveal (2026-11-18) ---------
  preset(
    'Manifold Insights: Bob chooses the card that goes into your hand',
    board({
      you: { bf: ['Island*3'], hand: ['Manifold Insights'], lib: MANIFOLD_TEN },
      opp: { human: true },
    }),
  ),
  preset(
    'Manifold Insights: in a 4-player game, each opponent chooses a different card for your hand',
    board({
      you: { bf: ['Island*3'], hand: ['Manifold Insights'], lib: MANIFOLD_TEN },
      opp: [{}, {}, {}],
    }),
  ),
  // --- An opponent makes a permanent's "as it enters" choice (2026-11-18) -------
  preset(
    'Callous Oppressor: Bob chooses the creature type as it enters',
    board({
      you: { bf: ['Island*3'], hand: ['Callous Oppressor'] },
      opp: { human: true, bf: ['Hill Giant', 'Grizzly Bears'] },
    }),
  ),
  preset(
    'Callous Oppressor: in a 4-player game, you pick which opponent chooses',
    board({
      you: { bf: ['Island*3'], hand: ['Callous Oppressor'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Hill Giant'] }, { bf: ['Llanowar Elves'] }],
    }),
  ),
  preset(
    'The Book of Vile Darkness: Vecna enters with the Eye\'s "enters" ability',
    board({
      you: { bf: ['The Book of Vile Darkness', 'Eye of Vecna', 'Hand of Vecna'] },
      opp: { bf: [] },
    }),
  ),
  // --- Only the chosen pile can attack (2026-11-18) ---------------------------
  preset(
    "Fight or Flight: you separate Bob's creatures, and only his chosen pile can attack",
    // Bob's turn, before combat: the trigger asks you at his beginning of combat.
    board({
      you: { bf: ['Fight or Flight'] },
      opp: { bf: ['Craw Wurm', 'Hill Giant', 'Grizzly Bears'] },
      turn: 0,
    }),
  ),
  preset(
    'Fight or Flight: Bob chooses which pile can attack',
    board({
      you: { bf: ['Fight or Flight'] },
      opp: { human: true, bf: ['Craw Wurm', 'Hill Giant', 'Grizzly Bears'] },
      turn: 0,
    }),
  ),
  preset(
    "Fight or Flight: in a 4-player game, you separate Carol's creatures on her turn",
    board({
      you: { bf: ['Fight or Flight'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Craw Wurm', 'Hill Giant', 'Llanowar Elves'] }, { bf: ['Savannah Lions'] }],
      turn: 1,
    }),
  ),
  // --- A "you may prevent" damage prevention (2026-11-18) --------------------
  preset(
    "Battletide Alchemist: you may let your own Lightning Bolt's damage to Bob through",
    board({
      you: { bf: ['Battletide Alchemist', 'Mountain'], hand: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Battletide Alchemist: in a 4-player game, Flame Rift asks once for each player',
    board({
      you: { bf: ['Battletide Alchemist', 'Soul Warden', 'Mountain*2'], hand: ['Flame Rift'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Wheel of Sun and Moon: you arrange your milled cards on the bottom of your library',
    board({
      you: {
        bf: ['Forest', 'Plains', 'Island'],
        hand: ['Wheel of Sun and Moon', 'Thought Scour'],
        lib: ['Grizzly Bears', 'Hill Giant'],
      },
    }),
  ),
  preset(
    'Wheel of Sun and Moon: in a 4-player game, you arrange your milled cards',
    board({
      you: {
        bf: ['Forest', 'Plains', 'Island'],
        hand: ['Wheel of Sun and Moon', 'Thought Scour'],
        lib: ['Grizzly Bears', 'Hill Giant'],
      },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Hill Giant'] }, { bf: ['Llanowar Elves'] }],
    }),
  ),
  // --- A "you may" damage redirection (2026-11-18) ---------------------------
  preset(
    "Blood of the Martyr: you may take Lightning Bolt's damage to Bob's Grizzly Bears yourself",
    board({
      you: { bf: ['Plains*3', 'Mountain'], hand: ['Blood of the Martyr', 'Lightning Bolt'] },
      opp: [{ bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Blood of the Martyr: in a 4-player game, Pyroclasm asks once for each creature',
    board({
      you: { bf: ['Plains*3', 'Mountain*2', 'Grizzly Bears'], hand: ['Blood of the Martyr', 'Pyroclasm'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Hill Giant'] }, {}],
    }),
  ),
  preset(
    'Selective Adaptation: the first card you pick goes onto the battlefield, the others into your hand',
    board({
      you: {
        bf: ['Forest*6'],
        hand: ['Selective Adaptation'],
        lib: ['Serra Angel', 'Grizzly Bears', 'Giant Spider', 'Hill Giant', 'Raging Goblin', 'Craw Wurm', 'Typhoid Rats'],
      },
    }),
  ),
  preset(
    'Wildfire: four of six identical Mountains are sacrificed from one tile',
    board({
      you: { bf: ['Mountain*6'], hand: ['Wildfire'] },
      opp: { bf: ['Forest*6'] },
    }),
  ),
  // --- Mana from tapping another permanent, in the auto-payer (2026-11-20) ---
  preset(
    "Relic of Legends: the game stops at Bob's end step, and Lightning Bolt taps Thrasios for its mana",
    board({
      you: { bf: [{ name: 'Relic of Legends', tapped: true }, 'Thrasios, Triton Hero'], hand: ['Lightning Bolt'] },
      opp: { bf: ['Grizzly Bears'] },
      turn: 0,
      step: 'end',
    }),
  ),
  // --- Casting from exile by waterbending its mana value (2026-11-20) --------
  preset(
    'Hama, the Bloodbender: cast the exiled card by tapping three Ornithopters',
    board({
      you: { bf: ['Island*5', 'Ornithopter*3'], hand: ['Hama, the Bloodbender'] },
      opp: { lib: ['Divination', 'Grizzly Bears', 'Island'] },
    }),
  ),
  // --- Targets of the creature type of your choice (2026-11-20) -------------
  preset(
    'Aphetto Dredging: Llanowar Elves goes with Elvish Mystic, not Grizzly Bears',
    board({
      you: { bf: ['Swamp*4'], hand: ['Aphetto Dredging'], gy: ['Llanowar Elves', 'Elvish Mystic', 'Grizzly Bears'] },
    }),
  ),
  // --- Two nonland cards with the same name discarded (2026-11-20) -----------
  preset(
    "Sphinx of the Chimes: its cost's two cards must share a name",
    board({
      you: { bf: ['Sphinx of the Chimes'], hand: ['Shock', 'Shock', 'Grizzly Bears', 'Grizzly Bears', 'Savannah Lions', 'Forest', 'Forest'] },
      opp: {},
    }),
  ),
  preset(
    'Sphinx of the Chimes: in a 4-player game, its only pair is discarded without a question',
    board({
      you: { bf: ['Sphinx of the Chimes'], hand: ['Shock', 'Shock', 'Grizzly Bears'], lib: ['Island', 'Island', 'Island', 'Island'] },
      opp: [{}, {}, {}],
      fill: 1,
    }),
  ),
  // --- Collect evidence X, X the targets' total mana value (2026-11-20) ------
  preset(
    "Urgent Necropsy: a target the graveyard can't cover isn't offered",
    board({
      you: { bf: ['Swamp*2', 'Forest*2'], hand: ['Urgent Necropsy'], gy: ['Grizzly Bears'] },
      opp: { bf: ['Sol Ring', 'Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  // --- Blitz and dash from a zone a permission casts from (2026-11-20) -------
  preset(
    'Screamreach Brawler: dashed from the top of the library under Future Sight',
    board({
      you: { bf: ['Future Sight', 'Mountain*3'], lib: ['Screamreach Brawler'] },
      opp: {},
    }),
  ),
  preset(
    'Amazing Spider-Girl: web-slung from the top of the library under Future Sight',
    board({
      you: {
        bf: ['Future Sight', 'Plains*3', { name: 'Hill Giant', tapped: true }, { name: 'Grizzly Bears', tapped: true }],
        lib: ['Amazing Spider-Girl'],
      },
      opp: {},
    }),
  ),
  // --- Each player chooses as it enters (2026-11-21) -------------------------
  preset(
    'Archangel of Strife: you and Bob each choose war or peace',
    board({
      you: { bf: ['Plains*7', 'Grizzly Bears'], hand: ['Archangel of Strife'] },
      opp: { human: true, bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Archangel of Strife: in a 4-player game, every player chooses in turn',
    board({
      you: { bf: ['Plains*7'], hand: ['Archangel of Strife'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Hill Giant'] }, { bf: ['Llanowar Elves'] }],
    }),
  ),
  // --- Skipping a draw against an opponent's Notion Thief (2026-11-21) -------
  preset(
    'Living Conundrum: with an empty library, skip the draw before Notion Thief takes it',
    board({
      you: { bf: ['Living Conundrum', 'Island*3'], hand: ['Divination'] },
      opp: { bf: ['Notion Thief'] },
      fill: 0,
    }),
  ),
  // --- Choose tapped creatures and pay for each one untapped (2026-11-21) ----
  preset(
    'Dream Tides: in your upkeep, pay {2} for each tapped creature you untap',
    board({
      you: {
        bf: [
          'Dream Tides',
          'Mountain*4',
          { name: 'Hill Giant', tapped: true },
          { name: 'Hill Giant', tapped: true },
          { name: 'Llanowar Elves', tapped: true },
        ],
      },
      opp: {},
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    "Mudslide: in a 4-player game, you're asked only about your own creatures without flying",
    board({
      you: { bf: ['Mudslide', 'Mountain*2', { name: 'Hill Giant', tapped: true }, { name: 'Wind Drake', tapped: true }] },
      opp: [
        { bf: [{ name: 'Hill Giant', tapped: true }] },
        { bf: [{ name: 'Hill Giant', tapped: true }] },
        { bf: [{ name: 'Hill Giant', tapped: true }] },
      ],
      turn: 2,
      step: 'end',
    }),
  ),
  // --- A hand's card or a targeted creature, one choice (2026-11-21) ---------
  preset(
    'Cloak and Dagger, Entwined: the chosen creature is offered beside the revealed hand',
    board({
      you: { bf: ['Plains*2', 'Swamp'], hand: ['Cloak and Dagger, Entwined'] },
      opp: { bf: ['Hill Giant'], hand: ['Lightning Bolt', 'Mountain'] },
    }),
  ),
  // --- A card from your hand or the command zone, one choice (2026-11-21) ----
  preset(
    'Next of Kin: your commander and your hand offered together',
    board({
      you: {
        bf: ['Mountain', 'Hill Giant', { name: 'Next of Kin', attach: 'Hill Giant' }],
        hand: ['Lightning Bolt', 'Grizzly Bears', 'Colossal Dreadmaw'],
        cmd: ['Llanowar Elves'],
      },
      opp: {},
    }),
  ),
  // --- The defending player assigns an attacker's damage (2026-11-21) -------
  preset(
    'Defensive Formation: the defender divides, and keeps a Thorn Elemental off themself',
    board({
      you: { bf: ['Thorn Elemental'] },
      opp: { human: true, bf: ['Defensive Formation', 'Grizzly Bears', 'Llanowar Elves'] },
    }),
  ),
  // --- Piles chosen by an opponent of the separator's choice (2026-11-22) ----
  preset(
    'Bend or Break: in a 4-player game, you name the opponent who chooses your pile',
    board({
      you: { bf: ['Mountain*4', 'Forest*2'], hand: ['Bend or Break'] },
      opp: [{ bf: ['Island*2'] }, { bf: ['Swamp*2'] }, { bf: ['Plains*2'] }],
    }),
  ),
  // --- A shield too small for all of one event's damage (2026-11-22) --------
  preset(
    "Harm's Way: you choose which of Pestilence's damage is redirected",
    board({
      you: { bf: ['Pestilence', 'Swamp', 'Plains', 'Grizzly Bears', 'Llanowar Elves'], hand: ["Harm's Way"] },
      opp: {},
    }),
  ),
  // --- Face-down piles of your library (2026-11-22) -------------------------
  preset(
    'Phyrexian Portal: you exile a pile without seeing it, then search the other',
    board({
      you: {
        bf: ['Phyrexian Portal', 'Island*3'],
        lib: ['Grizzly Bears', 'Hill Giant', 'Llanowar Elves', 'Lightning Bolt', 'Shock', 'Serra Angel', 'Wind Drake', 'Colossal Dreadmaw', 'Divination', 'Counterspell'],
      },
      opp: {},
    }),
  ),
  // --- Secret choices by you and target opponent (2026-11-22) ---------------
  preset(
    "Malik, Grim Manipulator: you and Bob each secretly pick one of Bob's creatures",
    board({
      you: { bf: ['Mountain*2', 'Plains*2', 'Swamp'], hand: ['Malik, Grim Manipulator'] },
      opp: { human: true, bf: ['Grizzly Bears', 'Hill Giant', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Expert-Level Safe: a matching number opens the safe',
    board({
      you: {
        bf: ['Expert-Level Safe', 'Island*2'],
        lib: ['Grizzly Bears', 'Hill Giant', 'Llanowar Elves', 'Serra Angel'],
      },
      opp: { human: true },
    }),
  ),
  preset(
    'Space Beleren: every creature gets a sector, opponents first',
    board({
      you: { bf: ['Plains*2', 'Island*2', 'Grizzly Bears', 'Hill Giant'], hand: ['Space Beleren'] },
      opp: { human: true, bf: ['Llanowar Elves', 'Serra Angel'] },
    }),
  ),
  preset(
    'Space Beleren: +1 lets only the same sector block',
    board({
      you: { bf: ['Plains*2', 'Island*2', 'Craw Wurm'], hand: ['Space Beleren'] },
      opp: { human: true, bf: ['Grizzly Bears', 'Hill Giant'] },
    }),
  ),
  preset(
    'Space Beleren: −1 counters one sector only',
    board({
      you: { bf: ['Plains*2', 'Island*2', 'Grizzly Bears', 'Hill Giant'], hand: ['Space Beleren'] },
      opp: { bf: ['Llanowar Elves'] },
    }),
  ),
  preset(
    'Colossal Skyturtle: the channel ability with nothing to target is greyed, and says why',
    board({
      you: { bf: ['Forest*2', 'Island*2'], hand: ['Colossal Skyturtle'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Lashknife: the free cast says it taps a creature',
    board({
      you: { bf: ['Plains*2', 'Savannah Lions'], hand: ['Lashknife'] },
    }),
  ),
  preset(
    'Hearthhull, the Worldseed: the tap symbol shows only once it has the ability',
    board({
      you: { bf: ['Swamp', 'Hearthhull, the Worldseed', 'Grizzly Bears'] },
      opp: [{ bf: [{ name: 'Hearthhull, the Worldseed', counters: { charge: 2 } }, 'Forest'] }, { bf: ['Forest'] }, { bf: ['Mountain'] }],
    }),
  ),
  preset(
    "Braids, Arisen Nightmare: the opponent's choice names what was sacrificed",
    board({
      you: { bf: ['Swamp', 'Braids, Arisen Nightmare', 'Ornithopter'] },
      opp: [
        { human: true, bf: ['Hill Giant', 'Swamp'] },
        { human: true, bf: ['Grizzly Bears'] },
      ],
      step: 'postcombat-main',
    }),
  ),
  preset(
    "Etherwrought Page: a bot's chosen mode is shown to the table",
    board({
      you: { bf: ['Plains'] },
      opp: { bf: ['Etherwrought Page'] },
      step: 'end',
    }),
  ),
  preset(
    'Control Magic: a stolen creature names its owner',
    board({
      you: { bf: ['Island*4'], hand: ['Control Magic'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    "Pacifism: an Aura on another player's creature names its controller",
    board({
      you: { bf: ['Plains', { name: 'Pacifism', attach: 'Grizzly Bears' }] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Sol Ring: a permanent with a tap ability shows the tap symbol',
    board({
      you: { bf: ['Forest', 'Sol Ring', 'Llanowar Elves', 'Grizzly Bears'] },
      opp: [{ bf: ['Plains', 'Prodigal Sorcerer'] }, { bf: ['Merfolk Looter'] }, { bf: ['Hill Giant'] }],
    }),
  ),
  preset(
    'Flickerwisp: the return at the next end step is listed beside your emblems',
    board({
      you: { bf: ['Plains*5'], hand: ['Flickerwisp'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Recurring Insight: the rebound is listed beside your emblems',
    board({
      you: { bf: ['Island*6'], hand: ['Recurring Insight'] },
      opp: { hand: ['Wastes*3'] },
    }),
  ),
  preset(
    'Think Twice: your graveyard is lit while you can flash it back',
    board({
      you: { bf: ['Island*3'], gy: ['Think Twice'] },
      opp: { gy: ['Lightning Bolt'] },
    }),
  ),
  preset(
    'Bonecrusher Giant: your exile is lit while the Giant waits there on its adventure',
    board({
      you: { bf: ['Mountain*5'], hand: ['Bonecrusher Giant'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    "Unsummon: a bounced creature is known in its owner's hand",
    board({
      you: { bf: ['Island'], hand: ['Unsummon'] },
      opp: { bf: ['Grizzly Bears'], hand: ['Wastes*2'] },
    }),
  ),
  preset(
    "Skullcrack: this turn's rules are listed beside your emblems",
    board({
      you: { bf: ['Mountain*2'], hand: ['Skullcrack', 'Mountain'] },
    }),
  ),
  preset(
    "Teferi's Protection: the protection is listed until your next turn",
    board({
      you: { bf: ['Plains*3'], hand: ["Teferi's Protection", 'Plains'] },
    }),
  ),
  preset(
    "Sphinx's Decree: the rule held for Bob's next turn is listed now",
    board({
      you: { bf: ['Plains*2'], hand: ["Sphinx's Decree", 'Plains'] },
    }),
  ),
  preset(
    'Sabertooth Cobra: paying {2} stops the second poison counter',
    board({
      you: { bf: ['Mountain*3', 'Forest*2', 'Sabertooth Cobra'], hand: ["Soul's Fire"] },
    }),
  ),
  preset(
    'Sabertooth Cobra: four players, only the damaged player may pay',
    board({
      you: { bf: ['Mountain*3', 'Forest*2', 'Sabertooth Cobra'], hand: ["Soul's Fire"] },
      opp: [{ bf: ['Forest*2'] }, { bf: ['Forest*2'] }, { bf: ['Forest*2'] }],
    }),
  ),
  preset(
    "Piracy: tap Bob's lands and cast Grizzly Bears",
    board({
      you: { bf: ['Island*2'], hand: ['Piracy', 'Grizzly Bears'] },
      opp: { bf: ['Forest', 'Savannah'] },
    }),
  ),
  preset(
    "Piracy: four players, every opponent's lands",
    board({
      you: { bf: ['Island*2'], hand: ['Piracy'] },
      opp: [{ bf: ['Plains', 'Llanowar Elves'] }, { bf: ['Forest'] }, { bf: ['Swamp'] }],
    }),
  ),
  preset(
    'Bullseye, Death Dealer: discard a nonland card to deal 2 damage',
    board({
      you: { bf: ['Swamp*3', 'Bullseye, Death Dealer', 'Ornithopter'], hand: ['Grizzly Bears', 'Forest'] },
      opp: { bf: ['Forest'] },
    }),
  ),
  preset(
    'Bullseye, Death Dealer: four players, sacrifice an artifact',
    board({
      you: { bf: ['Swamp*3', 'Bullseye, Death Dealer', 'Ornithopter'], hand: ['Forest'] },
      opp: [{ bf: ['Forest'] }, { bf: ['Forest'] }, { bf: ['Forest'] }],
    }),
  ),
  preset(
    'Back from the Brink: copy Hill Giant for its {3}{R}',
    board({
      you: { bf: ['Mountain*3', 'Forest', 'Back from the Brink'], gy: ['Grizzly Bears', 'Hill Giant', 'Forest'] },
      opp: { bf: ['Forest'] },
    }),
  ),
  preset(
    'Back from the Brink: four players, only what you can pay for',
    board({
      you: { bf: ['Forest*2', 'Back from the Brink'], gy: ['Grizzly Bears', 'Hill Giant'] },
      opp: [{ bf: ['Forest'] }, { bf: ['Forest'] }, { bf: ['Forest'] }],
    }),
  ),
  preset(
    'Brutal Cathar: day is shown in the top strip',
    board({
      you: { bf: ['Plains*3'], hand: ['Brutal Cathar'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    'Naked Singularity: a Plains Island taps for red or green',
    board({
      you: { bf: ['Naked Singularity', 'Tundra'] },
      opp: { bf: ['Forest'] },
    }),
  ),
  preset(
    'Chorus of the Conclave: pay {3} more for three +1/+1 counters',
    board({
      you: { bf: ['Chorus of the Conclave', 'Forest*5'], hand: ['Grizzly Bears'] },
      opp: { bf: ['Forest'] },
    }),
  ),
  preset(
    "Bargaining Table: four players, X is an opponent's hand size",
    board({
      you: { bf: ['Bargaining Table', 'Plains*4'] },
      opp: [{ bf: ['Forest'], hand: ['Forest'] }, { bf: ['Forest'], hand: ['Forest', 'Forest', 'Forest'] }, { bf: ['Forest'], hand: ['Forest'] }],
    }),
  ),
  preset(
    'Okk: the attack button is off until a creature with greater power attacks too',
    board({ you: { bf: ['Okk', 'Grizzly Bears', 'Shivan Dragon'] }, step: 'begin-combat' }),
  ),
  preset(
    'Okk: four players, the creature with greater power may attack someone else',
    board({
      you: { bf: ['Okk', 'Shivan Dragon'] },
      opp: [{ bf: ['Plains'] }, { bf: ['Plains'] }, { bf: ['Plains'] }],
      step: 'begin-combat',
    }),
  ),
  preset(
    'Stronghold Gambit: the chosen cards are shown only once everyone has chosen',
    board({
      you: { bf: ['Mountain*2'], hand: ['Stronghold Gambit', 'Grizzly Bears', 'Shivan Dragon'] },
      opp: { human: true, bf: ['Forest'], hand: ['Hill Giant', 'Forest'] },
    }),
  ),
  preset(
    'Fatal Lore: Bob picks the mode, then you pick his creatures',
    board({
      you: { bf: ['Swamp*4', 'Grizzly Bears'], hand: ['Fatal Lore'] },
      opp: { human: true, bf: ['Forest', 'Hill Giant', 'Serra Angel'] },
    }),
  ),
  preset(
    'Fatal Lore: four players, the opponent you name picks and only their creatures can be targets',
    board({
      you: { bf: ['Swamp*4'], hand: ['Fatal Lore'] },
      opp: [{ bf: ['Grizzly Bears'] }, { human: true, bf: ['Hill Giant', 'Serra Angel'] }, { bf: ['Grizzly Bears'] }],
    }),
  ),
  preset(
    'Hollow Specter: pay 2, Bob shows two cards, you pick the one he discards',
    board({
      you: { bf: ['Swamp*2', 'Hollow Specter'] },
      opp: { human: true, bf: ['Forest'], hand: ['Hill Giant', 'Lightning Bolt', 'Craw Wurm', 'Shock'] },
      step: 'begin-combat',
    }),
  ),
  preset(
    'Illusionary Terrain: basic Forests become Islands',
    board({
      you: { bf: ['Island*2', 'Forest'], hand: ['Illusionary Terrain'] },
      opp: { bf: ['Forest', 'Plains', 'Savannah'] },
    }),
  ),
  preset(
    'Lightning Storm: discard a land to recharge it on the stack and aim it elsewhere',
    board({
      you: { bf: ['Mountain*3'], hand: ['Lightning Storm', 'Forest'] },
      opp: { bf: ['Grizzly Bears'] },
    }),
  ),
  preset(
    "Benthic Explorers: untap an opponent's tapped land for a mana it could make",
    board({
      you: { bf: ['Benthic Explorers'] },
      opp: { bf: [{ name: 'Forest', tapped: true }, { name: 'Island', tapped: true }, { name: 'Island', tapped: true }, 'Mountain'] },
    }),
  ),
  preset(
    "Benthic Explorers: four players, any opponent's tapped land",
    board({
      you: { bf: ['Benthic Explorers'] },
      opp: [{ bf: [{ name: 'Forest', tapped: true }] }, { bf: [{ name: 'Swamp', tapped: true }] }, { bf: ['Plains'] }],
    }),
  ),
  preset(
    'Butcher Orgg: unblocked, it divides its damage among Bob and his creatures',
    board({
      you: { bf: ['Butcher Orgg'] },
      opp: { human: true, bf: ['Grizzly Bears', 'Hill Giant'] },
      step: 'begin-combat',
    }),
  ),
  preset(
    'Butcher Orgg: blocked, its damage can go past the blocker to another creature',
    board({
      you: { bf: ['Butcher Orgg'] },
      opp: { human: true, bf: ['Grizzly Bears', 'Hill Giant'] },
      step: 'begin-combat',
    }),
  ),
  preset(
    'Butcher Orgg: four players, only the creatures of the player it attacks are offered',
    board({
      you: { bf: ['Butcher Orgg'] },
      opp: [{ bf: ['Grizzly Bears'] }, { bf: ['Hill Giant'] }, { bf: ['Plains'] }],
      step: 'begin-combat',
    }),
  ),
  preset(
    'Null Chamber: you name a card, then Bob names one',
    board({
      you: { bf: ['Plains*4'], hand: ['Null Chamber'] },
      opp: { human: true, bf: ['Mountain'], hand: ['Shock', 'Lightning Bolt'] },
    }),
  ),
  preset(
    'Null Chamber: four players, you pick which opponent names the second',
    board({
      you: { bf: ['Plains*4'], hand: ['Null Chamber'] },
      opp: [{ bf: ['Mountain'] }, { human: true, bf: ['Mountain'], hand: ['Shock'] }, { bf: ['Mountain'] }],
    }),
  ),
  preset(
    'Titania, Rugged Rumbler: ward lets you discard a card or pay {2}',
    board({
      you: { bf: ['Mountain*3'], hand: ['Shock', 'Grizzly Bears'] },
      opp: { bf: ['Titania, Rugged Rumbler'] },
    }),
  ),
  preset(
    'Preferred Selection: look at two, then sacrifice it and pay to take one',
    board({
      you: { bf: ['Preferred Selection', 'Forest*4'], lib: ['Shivan Dragon', 'Craw Wurm'] },
      turn: 0,
      step: 'end',
    }),
  ),
  preset(
    'Fasting: skip your draw step for 2 life',
    board({ you: { bf: ['Fasting'] }, opp: { bf: ['Grizzly Bears'] }, turn: 0, step: 'end' }),
  ),
  preset(
    'Fasting: four players, decline and draw',
    board({ you: { bf: ['Fasting'] }, opp: [{ bf: ['Grizzly Bears'] }, {}, {}], turn: 2, step: 'end' }),
  ),
  preset(
    'Raiding Party: Bob taps a white creature to save two Plains, anyone’s',
    board({
      you: { bf: ['Raiding Party', 'Orc General', 'Plains', 'Snow-Covered Plains'] },
      opp: { human: true, bf: ['Savannah Lions', 'Savannah', 'Scrubland'] },
    }),
  ),
  preset(
    'Kiki-Jiki and Pestermite: repeat a loop you marked',
    board({ you: { bf: ['Kiki-Jiki, Mirror Breaker', 'Pestermite', 'Mountain*4'] } }),
  ),
  preset(
    'A loop shortcut: Bob accepts or stops Alice’s loop',
    board({ you: { bf: ['Kiki-Jiki, Mirror Breaker', 'Pestermite', 'Mountain*4'] }, opp: { human: true, bf: ['Island*2'] } }),
  ),
  preset(
    "Tymna and Tana: two partners fill the command zone where there's room",
    board({ you: { cmd: ['Tymna the Weaver', 'Tana, the Bloodsower'] }, opp: [{}, {}, {}] }),
  ),
  preset(
    'Tymna, Tana and Courser of Kruphix: a revealed top card keeps its room beside partners',
    board({
      you: { cmd: ['Tymna the Weaver', 'Tana, the Bloodsower'], bf: ['Courser of Kruphix'], lib: ['Serra Angel'] },
      opp: [{}, {}, {}],
    }),
  ),
  preset(
    'Blood Artist: each trigger says how many more are to come',
    board({ you: { bf: ['Blood Artist', 'Plains*4'], hand: ['Wrath of God'] }, opp: { bf: ['Grizzly Bears*2'] } }),
  ),
  preset(
    "Chaos Dragon: the log names the player it can't attack",
    board({ you: { bf: ['Chaos Dragon'] }, opp: [{}, {}, {}] }),
  ),
  preset(
    'Gorex, the Tombshell: the X box asks how many cards to exile',
    board({ you: { bf: ['Swamp*8'], gy: ['Grizzly Bears*2'], hand: ['Gorex, the Tombshell'] } }),
  ),
  // --- A creature's own "instead" beside an exile (2026-11-30) ---------------
  preset(
    'Gravebane Zombie: beside Rest in Peace, you pick which applies first',
    board({ you: { bf: ['Gravebane Zombie', 'Swamp*3'], hand: ['Murder'] }, opp: { bf: ['Rest in Peace'] } }),
  ),
  preset(
    'Gravebane Zombie: Rest in Peace first exiles it (4 players)',
    board({ you: { bf: ['Gravebane Zombie', 'Swamp*3'], hand: ['Murder'] }, opp: [{}, { bf: ['Rest in Peace'] }, {}] }),
  ),
  // --- The defender's choices under banding (2026-11-30) --------------------
  preset(
    'Thorn Elemental: blocked by a creature with banding, the defender chooses',
    board({ you: { bf: ['Thorn Elemental'] }, opp: { human: true, bf: ['Benalish Hero', 'Grizzly Bears'] } }),
  ),
  preset(
    'Butcher Orgg: blocked by a creature with banding, the defender is asked whether it divides',
    board({ you: { bf: ['Butcher Orgg'] }, opp: { human: true, bf: ['Benalish Hero', 'Hill Giant'] } }),
  ),
  // --- A merged permanent's cards arranged by their owner (2026-11-30) -----
  preset(
    "Griptide: a mutated creature's cards go on top of your library in the order you pick",
    board({ you: { bf: ['Grizzly Bears', 'Forest*4', 'Island*4'], hand: ['Glowstone Recluse', 'Griptide'] } }),
  ),
  // --- A permanent's own menu, and what a cast would tap (2026-11-30) -------
  preset(
    'Llanowar Elves: right-click sets a resolution priority and protection from auto-pay',
    board({ you: { bf: ['Llanowar Elves', 'Forest'] } }),
  ),
  preset(
    'Grizzly Bears: hovering it shows what it would tap, past a protected one',
    board({ you: { bf: ['Forest', 'Llanowar Elves', 'Elvish Mystic'], hand: ['Grizzly Bears'] } }),
  ),
  preset(
    'Grizzly Bears: a cast that must tap a protected permanent says so',
    board({ you: { bf: ['Forest', 'Llanowar Elves', 'Elvish Mystic'], hand: ['Grizzly Bears'] } }),
  ),
  preset(
    "Gaea's Cradle: the pool shows what a cast would spend",
    board({ you: { bf: ["Gaea's Cradle", 'Grizzly Bears*6'], hand: ['Grizzly Bears'] } }),
  ),
  // --- Ordering your triggers only when it matters (2026-11-30) ------------
  preset(
    'Avengers Quinjet: "when it matters" asks when a creature in your hand cares about the draw',
    board({
      you: {
        bf: ['Avengers Quinjet', 'Daredevil, Man Without Fear', 'Hill Giant', 'Island*5'],
        hand: ['Kindred Discovery', 'Iron Man, Armored Avenger'],
      },
    }),
  ),
  preset(
    'Pelakka Wurm: a long list of triggers, two Soul Wardens as one row',
    board({
      you: {
        bf: [
          'Soul Warden*2',
          'Essence Warden',
          'Impact Tremors',
          "Cathars' Crusade",
          'Guide of Souls',
          'Purphoros, God of the Forge',
          'Warstorm Surge',
          "Garruk's Packleader",
          'Elemental Bond',
          "Ajani's Welcome",
          'Temur Ascendancy',
          'Terror of the Peaks',
          'Forest*8',
        ],
        hand: ['Pelakka Wurm'],
      },
    }),
  ),
  preset(
    'Pelakka Wurm: picking the triggers one at a time',
    board({
      you: {
        bf: [
          'Soul Warden*2',
          'Essence Warden',
          "Cathars' Crusade",
          'Guide of Souls',
          "Ajani's Welcome",
          'Terror of the Peaks',
          'Forest*8',
        ],
        hand: ['Pelakka Wurm'],
      },
    }),
  ),
  preset(
    'Guardian Angel: each {1} paid prevents 1 more damage',
    board({
      you: { bf: ['Plains*3', 'Mountain'], hand: ['Guardian Angel', 'Shock'] },
    }),
  ),
  preset(
    'Guardian Angel: four players, only its caster may pay',
    board({
      you: { bf: ['Plains*3'], hand: ['Guardian Angel'] },
      opp: [{ bf: ['Plains*2'] }, { bf: ['Plains*2'] }, { bf: ['Plains*2'] }],
    }),
  ),
  preset(
    'Starlight Spectacular: lining your creatures up one at a time',
    board({
      you: { bf: ['Starlight Spectacular', 'Grizzly Bears', 'Savannah Lions', 'Llanowar Elves'] },
    }),
  ),
  preset(
    'Circling Vultures: discarding it from your hand',
    board({
      you: { bf: ['Swamp'], hand: ['Circling Vultures'] },
    }),
  ),
  preset(
    "The Toymaker's Trap: a number already chosen can't be chosen again",
    board({
      you: { bf: ["The Toymaker's Trap"] },
    }),
  ),
  preset(
    'Vedalken Squirrel-Whacker: exchange a die with its base power',
    board({
      you: { bf: ['Island*8'], hand: ['Vedalken Squirrel-Whacker*2'] },
    }),
  ),
  preset(
    'Drain Power: you choose the order of your lands, a filter land last',
    board({
      you: { bf: ['Island*2', 'Plains', 'Mystic Gate', 'Forest'], hand: ['Drain Power', 'Knight of Autumn'] },
    }),
  ),
  preset(
    'Agent Phil Coulson: the game waits in declare blockers when you could add damage',
    board({
      you: { bf: ['Plains*2', 'Monica Rambeau', 'Agent Phil Coulson'] },
    }),
  ),
  // Planechase.
  preset(
    'The planar die: chaos sets off the plane you are on',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant'] },
      opp: { bf: ['Forest*2', 'Grizzly Bears'] },
      planes: ['Akoum', 'Gavony', 'Krosa'],
      planarRoll: 'chaos',
    }),
  ),
  preset(
    'The planar die: the Planeswalker symbol brings a new plane',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant'] },
      opp: { bf: ['Forest*2', 'Grizzly Bears'] },
      planes: ['Akoum', 'Gavony', 'Krosa'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'Spatial Merging: two planes at once',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant'] },
      opp: { bf: ['Forest*2', 'Grizzly Bears'] },
      planes: ['Akoum', 'Spatial Merging', 'Gavony', 'Krosa', 'Tazeem'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'Pools of Becoming: the chaos abilities of three planes',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant'] },
      opp: { bf: ['Forest*2', 'Grizzly Bears'] },
      planes: ['Pools of Becoming', 'Akoum', 'Gavony', 'Krosa', 'Tazeem'],
      planarRoll: 'chaos',
    }),
  ),
  preset(
    'Stairs to Infinity: see the next plane, and send it away if you like',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant'] },
      planes: ['Stairs to Infinity', 'Akoum', 'Gavony'],
      planarRoll: 'chaos',
    }),
  ),
  preset(
    'Interplanar Tunnel: you pick the next plane',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant'] },
      planes: ['Akoum', 'Interplanar Tunnel', 'Gavony', 'Krosa', 'Tazeem', 'Naya', 'Lethe Lake', 'Panopticon'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'Two Streams Facility: each player picks a side',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant'] },
      opp: { bf: ['Forest*2', 'Grizzly Bears'] },
      planes: ['Akoum', 'Two Streams Facility', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'Talon Gates: suspend a card for nothing',
    board({
      you: { bf: ['Mountain'], hand: ['Hill Giant', 'Lightning Bolt'] },
      planes: ['Talon Gates', 'Akoum'],
    }),
  ),
  preset(
    'The Maelstrom: two questions about your top card',
    board({
      you: { bf: ['Mountain*3'], lib: ['Hill Giant', 'Lightning Bolt'] },
      planes: ['Akoum', 'The Maelstrom', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    "Windriddle Palaces: playing off another player's library",
    board({
      you: { bf: ['Mountain*2'], lib: ['Hill Giant'] },
      opp: { bf: ['Forest'], lib: ['Forest', 'Grizzly Bears'] },
      planes: ['Windriddle Palaces', 'Akoum'],
    }),
  ),
  preset(
    'The Caldaia: a second blitz cost',
    board({
      you: { bf: ['Swamp*6'], hand: ['Wave of Rats'] },
      planes: ['The Caldaia', 'Akoum'],
    }),
  ),
  preset(
    'Susan Foreman: choose between the next two planes',
    board({
      you: { bf: ['Mountain*3', 'Susan Foreman'] },
      planes: ['Akoum', 'Gavony', 'Krosa', 'Tazeem'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'Ichor Elixir: two planar dice, and you ignore one',
    board({
      you: { bf: ['Mountain*3', 'Ichor Elixir'] },
      opp: { bf: ['Forest*2', 'Grizzly Bears'] },
      planes: ['Akoum', 'Gavony', 'Krosa'],
      planarRoll: 'chaos',
    }),
  ),
  preset(
    'Unyaro: creatures gone until the table moves on',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant'] },
      opp: { bf: ['Forest*2', { name: 'Grizzly Bears', tapped: true }] },
      planes: ['Akoum', 'Unyaro', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    "The Doctor's Childhood Barn: a permanent of each opponent, away together",
    board({
      you: { bf: ['Mountain*3', 'Hill Giant'] },
      opp: [{ bf: ['Forest*2', 'Grizzly Bears'] }, { bf: ['Plains*2', 'Serra Angel'] }],
      planes: ["The Doctor's Childhood Barn", 'Akoum', 'Gavony'],
      planarRoll: 'chaos',
    }),
  ),
  preset(
    'Glen Elendra: trade the creature that connected',
    board({
      you: { bf: ['Hill Giant', 'Grizzly Bears'] },
      opp: [{ bf: [{ name: 'Serra Angel', tapped: true }] }, { bf: [{ name: 'Shivan Dragon', tapped: true }] }],
      planes: ['Glen Elendra', 'Akoum'],
    }),
  ),
  preset(
    'Math is for Blockers: an attacker leaves and comes back attacking',
    board({
      you: { bf: ['Hill Giant'] },
      planes: ['Math is for Blockers (Plane)', 'Akoum'],
    }),
  ),
  preset(
    "The Golden City of Orazca: the city's blessing from the plane",
    board({
      you: { bf: ['Mountain*9', 'Hill Giant'] },
      planes: ['Akoum', 'The Golden City of Orazca', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'Bad Wolf Bay: nothing comes back from exile this turn',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant'] },
      opp: { bf: ['Serra Angel'] },
      planes: ['Bad Wolf Bay', 'Akoum'],
      planarRoll: 'chaos',
    }),
  ),
  preset(
    'Prahv: a spell or an attack, not both',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant'], hand: ['Lightning Bolt*2'] },
      planes: ['Prahv', 'Akoum'],
    }),
  ),
  preset(
    'Glimmervoid Basin: a copy for each card in your graveyard',
    board({
      you: { bf: ['Forest*4'], hand: ['Regrowth'], gy: ['Hill Giant', 'Grizzly Bears', 'Lightning Bolt'] },
      planes: ['Glimmervoid Basin', 'Akoum'],
    }),
  ),
  preset(
    "Jund: a creature's own devour, then Jund's",
    board({
      you: { bf: ['Forest*5', 'Goblin Piker*3'], hand: ['Mycoloth'] },
      planes: ['Jund', 'Akoum'],
    }),
  ),
  preset(
    "Ood Sphere: a goaded creature can't be tapped",
    board({
      you: { bf: ['Mountain*3', 'Icy Manipulator'] },
      opp: { bf: ['Forest*2', 'Llanowar Elves'] },
      planes: ['Ood Sphere', 'Akoum'],
      planarRoll: 'chaos',
    }),
  ),
  preset(
    'Mycosynthwave: any land pays for any color',
    board({
      you: { bf: ['Forest*5'], hand: ['Lightning Bolt', 'Thought-Knot Seer'] },
      planes: ['Mycosynthwave', 'Akoum'],
    }),
  ),
  preset(
    'Besieged Viking Village: a creature that attacked boasts once',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant', 'Grizzly Bears'] },
      planes: ['Besieged Viking Village', 'Akoum'],
    }),
  ),
  preset(
    "Stensia: one counter for a creature's first damage each turn",
    board({
      you: { bf: ['Swamp*4', 'Thrashing Wumpus'] },
      opp: [{}, {}],
      planes: ['Stensia', 'Akoum'],
    }),
  ),
  preset(
    'Towashi: you divide the three counters',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant', 'Grizzly Bears', 'Serra Angel'] },
      planes: ['Towashi', 'Akoum'],
      planarRoll: 'chaos',
    }),
  ),
  preset(
    'Elvish Impersonation Contest: each token rolls its own size',
    board({
      you: { bf: ['Mountain*3', 'Anointed Procession'] },
      planes: ['Akoum', 'Elvish Impersonation Contest', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'Circus of the Sun: one of the flyers comes back',
    board({
      you: { bf: ['Island*3', 'Serra Angel', 'Storm Crow', 'Hill Giant'] },
      planes: ['Circus of the Sun', 'Akoum'],
    }),
  ),
  preset(
    "Jalira's Show: the reveal is an ability of its own",
    board({
      you: { bf: ['Mountain*3'] },
      opp: { bf: ['Hill Giant'], lib: ['Island', 'Swamp', 'Serra Angel', 'Island'] },
      planes: ["Jalira's Show", 'Akoum'],
      planarRoll: 'chaos',
    }),
  ),
  preset(
    "Grand Ossuary: the dead creature's controller shares out its power",
    board({
      you: { bf: ['Swamp*2', 'Goblin Piker'], hand: ['Doom Blade'] },
      opp: { bf: ['Hill Giant', 'Grizzly Bears', 'Llanowar Elves'] },
      planes: ['Grand Ossuary', 'Akoum'],
    }),
  ),
  preset(
    'Happy Yargle Day!: a creature of yours becomes Yargle',
    board({
      you: { bf: ['Forest*3', 'Llanowar Elves', 'Grizzly Bears'] },
      planes: ['Happy Yargle Day!', 'Akoum'],
    }),
  ),
  preset(
    'Human—Time Lord Meta-Crisis: the second creature is optional and never the first',
    board({
      you: { bf: ['Plains*3', 'Serra Angel', 'Hill Giant', 'Grizzly Bears'] },
      planes: ['Akoum', 'Human—Time Lord Meta-Crisis', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'Goldengrave: nobody sees a clan until all have chosen',
    board({
      you: { bf: ['Mountain*3', 'Grizzly Bears*2'] },
      opp: [{}, {}],
      planes: ['Akoum', 'Goldengrave', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    "The Windy City: the exiled creature is its owner's to cast for {2}",
    board({
      you: { bf: ['Mountain*3'] },
      opp: { bf: ['Plains*2', 'Serra Angel'] },
      planes: ['The Windy City', 'Akoum'],
      planarRoll: 'chaos',
    }),
  ),
  preset(
    'Strixhaven Rivalry: a college for each player',
    board({
      you: { bf: ['Mountain*2', 'Plains*3', 'Grizzly Bears'], hand: ['Shock', 'Raise the Alarm'] },
      planes: ['Akoum', 'Strixhaven Rivalry', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    "Waffle Hovel: the plane's own ability, from its tile",
    board({
      you: { bf: ['Forest*5', 'Hill Giant'] },
      opp: { bf: ['Grizzly Bears'] },
      planes: ['Waffle Hovel', 'Akoum'],
    }),
  ),
  preset(
    'Mysterious Planet: stationing the plane',
    board({
      you: { bf: ['Colossal Dreadmaw', 'Grizzly Bears'] },
      planes: ['Mysterious Planet', 'Akoum'],
    }),
  ),
  preset(
    'No Way Out: the planeswalker symbol makes chaos',
    board({
      you: { bf: ['Mountain*3'] },
      planes: ['No Way Out (Plane)', 'Akoum'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'Fractured Realities: two planes at once, each triggering twice',
    board({
      you: { bf: ['Mountain*3'], hand: ['Forest', 'Plains'] },
      planes: ['Akoum', 'Fractured Realities', "Samut's Training Grounds", 'Forbidden Peach Orchard', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'Your Turn at the Merch Booth: spend a few, keep the rest',
    board({
      you: { bf: ['Mountain*3'] },
      planes: ['Akoum', 'Your Turn at the Merch Booth', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'Neon Graveyard: a two-colored card says which color it spends',
    board({
      you: { bf: ['Mountain*3', 'Plains*2'], gy: ['Lightning Helix', 'Shock'] },
      planes: ['Neon Graveyard', 'Akoum'],
    }),
  ),
  preset(
    "Preston's Stage: flash for the cards in hand",
    board({
      you: { bf: ['Forest*4'], hand: ['Grizzly Bears'] },
      planes: ["Preston's Stage", 'Akoum'],
      planarRoll: 'chaos',
    }),
  ),
  preset(
    'Ikori-All-You-Can-Eat: a card that gained mutate',
    board({
      you: { bf: ['Mountain*5', 'Grizzly Bears'], lib: ['Shock', 'Hill Giant'] },
      planes: ['Akoum', 'Ikori-All-You-Can-Eat', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'High and Dry Black Market: everyone chooses before anything is made',
    board({
      you: { bf: ['Mountain*3'] },
      opp: [{}, {}],
      planes: ['Akoum', 'High and Dry Black Market', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'Crime Scene: two votes for you',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant', 'Grizzly Bears'] },
      opp: { bf: ['Serra Angel', 'Llanowar Elves'] },
      planes: ['Akoum', 'Crime Scene', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'The Command Zone: a commander put onto the battlefield',
    board({
      you: { bf: ['Mountain*3', { name: 'Krenko, Mob Boss', commander: true }] },
      opp: { cmd: ["Atraxa, Praetors' Voice"] },
      planes: ['Akoum', 'The Command Zone', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'Clash Me Outside: a clash with each opponent',
    board({
      you: { bf: ['Mountain*3'] },
      opp: [{}, {}],
      planes: ['Akoum', 'Clash Me Outside', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    'Mad Labs: three words round the table',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant'] },
      opp: [{ bf: ['Serra Angel'] }, { bf: ['Grizzly Bears'] }],
      planes: ['Akoum', 'Mad Labs', 'Gavony'],
      planarRoll: 'planeswalker',
    }),
  ),
  preset(
    "Jace's Bloomburrow: {3} more for a bite",
    board({
      you: { bf: ['Forest*5'], hand: ['Grizzly Bears'] },
      opp: { bf: ['Llanowar Elves', 'Hill Giant'] },
      planes: ["Jace's Bloomburrow", 'Akoum'],
    }),
  ),
  preset(
    "Jace's Thuuuuunder Junction: no crimes",
    board({
      you: { bf: ['Mountain*2', 'Grizzly Bears'], hand: ['Shock'] },
      opp: { bf: ['Llanowar Elves'] },
      planes: ["Jace's Thuuuuunder Junction", 'Akoum'],
    }),
  ),
  preset(
    'Georgia Technical Institute: names with a T',
    board({
      you: { bf: ['Mountain*3', 'Hill Giant', 'Grizzly Bears'] },
      opp: { bf: ['Serra Angel'] },
      planes: ['Georgia Technical Institute', 'Akoum'],
      planarRoll: 'chaos',
    }),
  ),
]

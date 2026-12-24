/**
 * What has happened in the game, for "this turn", "last turn", "during their
 * last turn", "since your last turn" and "this game": the one record every
 * such condition, amount, cost limit and filter clause reads. See
 * docs/plans/need-key-themes.md, theme 6's design note.
 *
 * - {@link JournalEntry} is one event, normalised: the same fields mean the
 *   same thing for every kind, and an object is kept as it was (rules
 *   603.10a, 608.2h), not as a bare id to be looked up later.
 * - {@link Journal} is the state's record: this round's entries, the turns
 *   they belong to, and a whole-game count.
 * - {@link JournalWhat} is what a card says ("died", "descended",
 *   "attackers"): each word defined once in {@link JOURNAL_VIEWS} as a kind
 *   and a match over entries of it.
 *
 * Kept in `GameState`, so it rides every clone the bots make: entries stay
 * small and are pruned as each turn begins. `eventLog` can't serve instead —
 * every bot simulation empties it.
 */

import type { ObjectId, PlayerId } from "./primitives.js";
import type { FlipLanding, RollRecord } from "./random-results.js";
import type { GameState, LastKnownInfo, ZoneType } from "./state.js";
import type { TargetRef } from "./target.js";

/** The events the journal keeps. Each is an event, not a question: "died"
 * is a `left` entry, "descended" a `to-graveyard` one (see
 * {@link JOURNAL_VIEWS}). */
export type JournalKind =
  /** A permanent entered the battlefield. `player`: its controller as it
   * entered; `was`: as it entered, after its replacement effects. */
  | "entered"
  /** A permanent left the battlefield, for any zone (`to`), however it left —
   * phasing out isn't leaving (702.26d). `player`: its controller as it left;
   * `was`: as it last existed there; `stint`: the stint it left. */
  | "left"
  /** `player` sacrificed a permanent. */
  | "sacrificed"
  /** A permanent `player` controlled was destroyed (rule 701.8b: by a
   * "destroy" effect, or by the state-based actions for lethal damage and
   * deathtouch, 704.5g-h — not any other trip to a graveyard); `was` and
   * `stint`: as it left; `by`: who controlled the spell or ability that
   * destroyed it, for an effect's. */
  | "destroyed"
  /** A spell `player` cast was countered (rule 701.6a) — never a copy, which
   * wasn't cast (707.10), or an ability; `by`: who controlled the spell or
   * ability that countered it; `was` and `stint`: the spell as it was cast
   * (its `CastSpellRecord`). A spell "countered on resolution" for want of
   * legal targets (608.2b) isn't countered by anything and isn't here. */
  | "countered"
  /** A card or token was put into the graveyard of `player`, its owner, from
   * `from`. From the battlefield, `was` and `stint` are as it left. */
  | "to-graveyard"
  /** `player` discarded a card (701.9a), wherever it went. */
  | "discarded"
  /** `player` declared a creature as an attacker (508.1), at `target` (the
   * player, planeswalker or battle), in combat phase `combat`; `was`: as
   * declared. Never one put onto the battlefield attacking (508.4). `how:
   * "required"`: it was under a requirement to attack as it was declared
   * (508.1d — "had to attack"). */
  | "attacked"
  /** A creature `player` controlled blocked the attacker `target` (509.1),
   * once per attacker it blocked, in combat phase `combat`; `was` and
   * `targetWas`: each as declared. */
  | "blocked"
  /** A source `player` controlled dealt `amount` damage to `target`; `was`:
   * the source as it dealt it; `combat`: the combat phase, for combat damage;
   * `count`: a token stack's tokens that dealt it as one (an unblocked
   * counted attacking stack), each `amount / count`. */
  | "damage"
  /** `player` put `amount` counters of `counter` on a permanent (every token of
   * a stack counted); `was`: the permanent as they went on. */
  | "counters-put"
  /** `amount` counters of `counter` were removed from a permanent `player`
   * controlled (every token of a stack counted), by anyone or by nothing (a
   * cost, an effect, -1/-1 and +1/+1 counters annihilating, rule 704.5q);
   * `by`: who removed them, where a player did; `was`: the permanent as it
   * was once they were off. */
  | "counters-removed"
  /** A permanent `player` controlled became tapped. */
  | "tapped"
  /** `player` turned a permanent face up (701.40b). */
  | "turned-face-up"
  /** A regeneration shield saved a permanent `player` controlled (701.19). */
  | "regenerated"
  /** `player` tapped a land for mana (106.12). */
  | "tapped-for-mana"
  /** `player` activated an ability of `object`; `how` says which kind
   * (`"loyalty"`: 606.3, `"equip"`: 702.6), `ability` which one where a limit
   * or a reader counts it ("activate only once each turn", 602.5b; "if this
   * ability has been activated four or more times this turn"). `how:
   * "ability"` is every activation of a permanent's ability, mana abilities
   * included, the permanent as it was then (`was`): "the first activated
   * ability of an artifact you activate each turn". `how: "targeting"`
   * is one permanent it was activated targeting (`target`, in `targetStint`,
   * `targetWas` as it was then), an entry per permanent: "the first activated
   * ability you activate that targets a creature you control". */
  | "activated"
  /** A triggered ability `ability` of `object` (its source, in `stint`)
   * triggered, `player` its controller — kept for "this ability triggers
   * only once each turn" (603.2). */
  | "triggered"
  /** The ability `ability` resolved — kept for the abilities that ask how
   * often ("if this is the second time this ability has resolved this turn"). */
  | "resolved"
  /** The ability `ability` had its mode `mode` chosen: "choose one that
   * hasn't been chosen this turn", and a `may` with "do this only once each
   * turn" (603.2h), whose one mode is doing it. */
  | "did"
  /** The ability `ability` did its thing (an `add-mana` with
   * `marksAbilityDone` that added mana — Carpet of Flowers). */
  | "done"
  /** `player`'s spell or ability (`how`: `"spell"`, `"activated"` for an
   * activated ability, `"ability"` for any other) targeted
   * the permanent `object` in `stint` (rule 115.1): valiant's and Angelic
   * Cub's "for the first time each turn". */
  | "targeted"
  /** `object` became saddled (702.171b) under `player`, in `stint`. */
  | "saddled"
  /** The Vehicle `object` became crewed (702.122c) under `player`, in `stint`. */
  | "crewed"
  /** The creature `object` crewed a Vehicle (702.122b: tapped to pay its crew
   * cost) under `player`, in `stint`; `was`: the creature as it was tapped;
   * `target`, `targetStint`, `targetWas`: the Vehicle. */
  | "crews"
  /** The creature `object` fought (rule 701.14a) under `player`, in `stint`,
   * once a fight it was in; `was`: as it fought. */
  | "fought"
  /** `player` bent (`how`: water, earth, fire or air — rules 701.65b,
   * 701.66b, 701.67c, 702.189b). */
  | "bent"
  /** `player` played a land (305.1), from the zone `from` ("played a land
   * from anywhere other than your hand"). */
  | "land-played"
  /** `player` cast the spell `object` (601.2i), whoever's turn it was:
   * Arboria's "unless that player cast a spell … during their last turn". */
  | "spell-cast"
  /** `player` drew a card (121.1). */
  | "card-drawn"
  /** A card `player` owned left their graveyard, for anywhere; `was`: the
   * card as it was there, `stint` the one it had there. */
  | "left-graveyard"
  /** A card `player` owned was put into exile, from any zone, by anyone. */
  | "put-into-exile"
  /** `player` lost `amount` life (119.3). */
  | "life-lost"
  /** `player` gained `amount` life (119.3). */
  | "life-gained"
  /** `player` scried or surveilled (`how`: `"scry"` or `"surveil"`; 701.22,
   * 701.25); one of 0 isn't one. */
  | "scried"
  /** `player` searched their own library (701.23). */
  | "library-searched"
  /** `player` investigated (701.16a), an entry per investigation. */
  | "investigated"
  /** `player` ventured into the dungeon (rule 701.49, Undercity's 701.49d
   * included), an entry per venture: "can't venture into the dungeon more
   * than once each turn" (Keen-Eared Sentry) counts them. */
  | "ventured"
  /** `player` planeswalked to the plane or phenomenon `object`, the card
   * turned face up (rule 901.11b), in `stint`. */
  | "planeswalked"
  /** `player` faced a dilemma: chose one or more modes of a modal spell or
   * ability as it was cast, activated or put on the stack (rule 700.2), an
   * entry per choice (`modes-chosen`'s `modal`; the `faces-dilemma`
   * trigger's event). */
  | "faced-dilemma"
  /** A spell or ability made `player` guess (the `guess` effect, a yes-or-no
   * marked as one) or group cards or permanents into piles (rule 700.3:
   * `separate-into-piles`, `exile-into-piles`) — an entry per player per
   * question, `ability` the resolution's key (`resolutionSince`), so one
   * spell or ability is one however many players it asked: The Celestial
   * Toymaker's count. */
  | "piled-or-guessed"
  /** An extra turn of `player`'s began (rule 500.7). */
  | "extra-turn-began"
  /** `player` spent `amount` mana to cast a spell (700.14, expend). */
  | "mana-spent"
  /** `player` paid or lost `amount` energy counters. */
  | "energy-lost"
  /** `player` created one or more tokens, once per creation. */
  | "token-created"
  /** `player` committed a crime (rule 700.13) with the spell or ability
   * `object`. */
  | "crime"
  /** `player` cycled `object` (702.29c). */
  | "cycled"
  /** `player` foretold `object`: took foretell's special action, exiling it
   * from their hand face down (rules 702.143a, 702.143c) — not a card that
   * became foretold another way (702.143d). */
  | "foretold"
  /** `player` flipped a coin (rule 705): `flip` how it landed, `seq` the
   * event's. An ignored flip never happened (706.6's way) and isn't here. */
  | "flipped"
  /** `player` rolled one or more dice as one roll (rule 706): `roll` what
   * came up, `seq` the event's. */
  | "rolled"
  /** `player` visited the Attraction `object` (rule 701.52a), in `stint`;
   * `was`: as it was visited. An entry per visit. */
  | "visited"
  /** The creature `object` could have been declared an attacker by `player`
   * as a declare attackers step began (rule 508.1a: untapped, no summoning
   * sickness or haste, no restriction alone forbidding it — what
   * `whyCannotAttack` and the "can't attack alone" companies allow, a cost
   * to attack not counting against it, 508.1d), in `stint`, `combat` the
   * combat phase; `count` a token stack's size. Season of the Witch's
   * "except for creatures that couldn't attack". */
  | "could-attack";

/** One event the journal keeps. Each field means one thing for every kind;
 * a kind leaves out what it doesn't have. */
export interface JournalEntry {
  readonly kind: JournalKind;
  /** The turn it happened in (`TurnState.number`). */
  readonly turn: number;
  /** Whose record it is — fixed per kind (see {@link JournalKind}). Absent
   * only on damage from a source with nothing left to say who controlled it:
   * its recipient's reads still count it. */
  readonly player?: PlayerId;
  /** Who did it, where that isn't `player`: the controller of the spell or
   * ability that destroyed a permanent (`destroyed`). */
  readonly by?: PlayerId;
  readonly object?: ObjectId;
  /** The stint of `object` the event concerns (its `zoneChangeCount` then):
   * the one it entered, left, attacked or was tapped in (rule 400.7). */
  readonly stint?: number;
  /** For a move, the stint it arrived in: the card now in a graveyard is the
   * one "put there this turn". */
  readonly arrived?: number;
  /** `object` as it was (rules 603.10a, 608.2h), for the kinds a filter reads
   * as it was. Shared with the event's own snapshot, never a fresh copy. */
  readonly was?: LastKnownInfo;
  /** A token stack's size (default 1). */
  readonly count?: number;
  /** A quantity: damage, life, counters, mana, energy. */
  readonly amount?: number;
  /** Of `amount`, the excess damage (rule 120.4a) — `damage` to a permanent
   * beyond lethal or its loyalty. */
  readonly excess?: number;
  /** The zone a move came from (`to-graveyard`), or a land was played from
   * (`land-played`). */
  readonly from?: ZoneType;
  /** The zone a move went to (`left`). */
  readonly to?: ZoneType;
  /** What it was done to: damage's recipient, an attack's defender, a block's
   * attacker. */
  readonly target?: TargetRef;
  readonly targetStint?: number;
  readonly targetWas?: LastKnownInfo;
  /** The permanent whose ability did it, in the stint it did it in, where
   * the kind keeps one: `sacrificed`, the creature whose exploit ability it
   * was sacrificed to as that ability resolved — the creature "exploited"
   * it (rule 702.110b); `tapped`, the permanent whose activated ability's
   * cost tapped it (rule 602.2b — Vodalian War Machine). */
  readonly source?: ObjectId;
  readonly sourceStint?: number;
  /** The combat phase it happened in (`TurnState.combatPhases`), for attacks,
   * blocks and combat damage — and for a card put into a graveyard during a
   * combat phase (`to-graveyard`, by any means: "wasn't put there this
   * combat"). */
  readonly combat?: number;
  /** The kind of counter (`counters-put`, `counters-removed`). */
  readonly counter?: string;
  /** The kind's own qualifier (`scried`: scry or surveil; `activated`: the
   * ability's kind; `targeted`: a spell's or an ability's; `to-graveyard`:
   * `"surveil"` for a card surveilled there). */
  readonly how?: string;
  /** Which ability of which object (`activated`, `triggered`, `resolved`,
   * `did`, `done`): an opaque key, compared for equality, as `Game` builds
   * it for the reader that asks (`abilityTurnKey`, `usageKey`). */
  readonly ability?: string;
  /** The mode chosen (`did`), by index. */
  readonly mode?: number;
  /** How a coin landed (`flipped`). */
  readonly flip?: FlipLanding;
  /** What came up (`rolled`). */
  readonly roll?: RollRecord;
  /** The event's `seq` (`flipped`, `rolled`), for what's "this way"; for
   * `damage`, the simultaneous damage event it was part of (one id for every
   * source dealing damage at once — `Game.withDamageBatch`), for "is dealt
   * damage for the first time each turn". */
  readonly seq?: number;
}

/** A turn the journal still keeps entries for, and whose it was (extra
 * turns make the number no guide). */
export interface JournalTurn {
  readonly number: number;
  readonly player: PlayerId;
  /** How the table stood as the turn began, before its untap step — what
   * "as the turn began" and "at the beginning of this turn" read (the
   * `*-as-turn-began` `TurnStat`s). Absent on a state saved before it was
   * kept. */
  readonly began?: TurnBegan;
}

/** The table as a turn began (see {@link JournalTurn.began}). */
export interface TurnBegan {
  /** Each player still in the game then. */
  readonly seats: Partial<Record<PlayerId, SeatAsTurnBegan>>;
  /** The monarch then (rule 725), if any. */
  readonly monarch?: PlayerId;
  /** The permanents tapped then, each in that stint (rule 400.7), absent
   * while none were: what "if ~ started the turn untapped" reads (Rasputin
   * Dreamweaver — `CardFilter.startedTurnUntapped`). */
  readonly tapped?: readonly { readonly object: ObjectId; readonly zoneChangeCount: number }[];
}

/** One player as a turn began. */
export interface SeatAsTurnBegan {
  readonly life: number;
  readonly cardsInHand: number;
  /** The untapped lands they controlled, a token stack as every token in it
   * (Power Surge: "the number of untapped lands they controlled at the
   * beginning of this turn"). */
  readonly untappedLands: number;
}

/** How the table stood as the current turn began, if the journal kept it. */
export function asTurnBegan(state: GameState): TurnBegan | undefined {
  const turns = state.journal?.turns;
  const last = turns?.[turns.length - 1];
  return last !== undefined && last.number === state.turn.number ? last.began : undefined;
}

/** The game's record of what has happened (see the module comment). */
export interface Journal {
  /** This round's entries, oldest first. */
  entries: JournalEntry[];
  /** The turns `entries` may belong to, oldest first. */
  turns: JournalTurn[];
  /** The whole game's count of each kind, per player: "this game". */
  game: Partial<Record<PlayerId, Partial<Record<JournalKind, number>>>>;
  /** The whole game's record of who dealt each player combat damage: the
   * names of the creatures that did, each as it was named then, whoever
   * controlled it ("dealt combat damage this game by a creature named
   * Gollum, Obsessed Stalker"). Kept past the round the entries last. */
  combatDamagedBy?: Partial<Record<PlayerId, string[]>>;
  /** The whole game's record of the players each permanent has dealt damage
   * to, keyed `"<object>@<stint>"` — one object in one stint (rule 400.7) —
   * with those it dealt combat damage to apart ("target opponent previously
   * dealt damage by it" — Diseased Vermin), and the permanents it dealt
   * damage to, each `"<object>@<stint>"` too ("each … planeswalker it has
   * dealt damage to this game" — The Fallen). Kept past the round the
   * entries last. */
  damagedPlayersBy?: Record<string, { any: PlayerId[]; combat?: PlayerId[]; permanents?: string[] }>;
  /** The whole game's record of the permanents each permanent's abilities
   * put counters on and removed counters from as they resolved, keyed
   * `"<source>@<stint>"` (a fired delayed ability by the stint its creator
   * meant, `EntrySource.was`), then by counter kind, each permanent
   * `"<object>@<stint>"`: Cyclopean Tomb's "a land that a mire counter was
   * put onto with this artifact but that a mire counter has not been
   * removed from with this artifact". Kept past the round the entries last. */
  countersPutBy?: Record<string, Record<string, { put: string[]; removed?: string[] }>>;
  /** The whole game's count of the cards each player cycled, by name, as
   * each was named as it was cycled ("if you've cycled a card named Yidaro,
   * Wandering Monster four or more times this game"). Kept past the round
   * the entries last. */
  cycledNames?: Partial<Record<PlayerId, Record<string, number>>>;
  /** The triggered abilities that "trigger only once" and have, this game:
   * each one ability of one object in one stint (rule 400.7) — the Collectors
   * of Mystery Booster Commander. Kept past the round the entries last. */
  triggeredOnceEver?: string[];
}

/** Note that the "triggers only once" ability `key` has triggered. */
export function noteTriggeredOnceEver(state: GameState, key: string): void {
  const journal = (state.journal ??= emptyJournal());
  const list = (journal.triggeredOnceEver ??= []);
  if (!list.includes(key)) list.push(key);
}

/** Whether the "triggers only once" ability `key` has triggered this game. */
export function triggeredOnceEver(state: GameState, key: string): boolean {
  return state.journal?.triggeredOnceEver?.includes(key) === true;
}

/** Note that a creature with these `names` dealt `player` combat damage
 * (`Journal.combatDamagedBy`). */
export function noteCombatDamagedBy(state: GameState, player: PlayerId, names: readonly string[]): void {
  if (names.length === 0) return;
  const journal = (state.journal ??= emptyJournal());
  const list = ((journal.combatDamagedBy ??= {})[player] ??= []);
  for (const name of names) if (!list.includes(name)) list.push(name);
}

/** Note that the permanent `object`, in stint `stint`, dealt `player` damage
 * (`Journal.damagedPlayersBy`). */
export function noteDamagedPlayer(state: GameState, object: ObjectId, stint: number, player: PlayerId, combat: boolean): void {
  const journal = (state.journal ??= emptyJournal());
  const record = ((journal.damagedPlayersBy ??= {})[`${object}@${stint}`] ??= { any: [] });
  if (!record.any.includes(player)) record.any.push(player);
  if (combat) {
    const list = (record.combat ??= []);
    if (!list.includes(player)) list.push(player);
  }
}

/** Note that the permanent `object`, in stint `stint`, dealt damage to the
 * permanent `hit` in its stint `hitStint` (`Journal.damagedPlayersBy`'s
 * `permanents`). */
export function noteDamagedPermanent(state: GameState, object: ObjectId, stint: number, hit: ObjectId, hitStint: number): void {
  const journal = (state.journal ??= emptyJournal());
  const record = ((journal.damagedPlayersBy ??= {})[`${object}@${stint}`] ??= { any: [] });
  const key = `${hit}@${hitStint}`;
  const list = (record.permanents ??= []);
  if (!list.includes(key)) list.push(key);
}

/** Whether the permanent `object`, in stint `stint`, has dealt damage this
 * game to the permanent `hit` in its stint `hitStint`. */
export function damagedPermanentBy(state: GameState, object: ObjectId, stint: number, hit: ObjectId, hitStint: number): boolean {
  return state.journal?.damagedPlayersBy?.[`${object}@${stint}`]?.permanents?.includes(`${hit}@${hitStint}`) === true;
}

/** Note that an ability of `source` in stint `stint` put (or, `removed`,
 * removed) `counter` counters on the permanent `on` in its stint `onStint`
 * (`Journal.countersPutBy`). */
export function noteCountersBy(
  state: GameState,
  source: ObjectId,
  stint: number,
  counter: string,
  on: ObjectId,
  onStint: number,
  removed: boolean,
): void {
  const journal = (state.journal ??= emptyJournal());
  const kinds = ((journal.countersPutBy ??= {})[`${source}@${stint}`] ??= {});
  const record = (kinds[counter] ??= { put: [] });
  const list = removed ? (record.removed ??= []) : record.put;
  const key = `${on}@${onStint}`;
  if (!list.includes(key)) list.push(key);
}

/** Whether an ability of `source` in stint `stint` has put a `counter` counter
 * on (or, `removed`, removed one from) the permanent `on` in its stint
 * `onStint` this game. */
export function countersByOn(
  state: GameState,
  source: ObjectId,
  stint: number,
  counter: string,
  on: ObjectId,
  onStint: number,
  removed: boolean,
): boolean {
  const record = state.journal?.countersPutBy?.[`${source}@${stint}`]?.[counter];
  return (removed ? record?.removed : record?.put)?.includes(`${on}@${onStint}`) === true;
}

/** The players the permanent `object` has dealt damage to this game in stint
 * `stint` — combat damage only if `combat`. */
export function damagedPlayersBy(state: GameState, object: ObjectId, stint: number, combat: boolean): readonly PlayerId[] {
  const record = state.journal?.damagedPlayersBy?.[`${object}@${stint}`];
  return (combat ? record?.combat : record?.any) ?? [];
}

/** Note that `player` cycled a card with these `names` (`Journal.cycledNames`). */
export function noteCycledNames(state: GameState, player: PlayerId, names: readonly string[]): void {
  if (names.length === 0) return;
  const journal = (state.journal ??= emptyJournal());
  const counts = ((journal.cycledNames ??= {})[player] ??= {});
  for (const name of names) counts[name] = (counts[name] ?? 0) + 1;
}

/** How many times `player` has cycled a card named `name` this game. */
export function cycledNamedCount(state: GameState, player: PlayerId, name: string): number {
  return state.journal?.cycledNames?.[player]?.[name] ?? 0;
}

/** Whether a creature named `name` has dealt `player` combat damage this game. */
export function combatDamagedByNamed(state: GameState, player: PlayerId, name: string): boolean {
  return state.journal?.combatDamagedBy?.[player]?.includes(name) === true;
}

/**
 * Which turns a read covers. `you` is the reader's controller; `their` each
 * player whose record is read.
 * - `"this-turn"` (the default).
 * - `"last-turn"`: the turn before this one, whoever's it was ("if you lost
 *   life last turn", First Response).
 * - `"your-last-turn"`, `"their-last-turn"`: that player's most recent turn
 *   before this one ("if it attacked during your last turn", "if a player
 *   attacked you during their last turn").
 * - `"since-your-last-turn"`: everything after that turn ended ("if you
 *   haven't been dealt combat damage since your last turn").
 * - `"since-your-last-upkeep"`: your last turn and everything after it, read
 *   during your upkeep as Echo's "since your last upkeep" is (rule 702.30a:
 *   "your last upkeep" is the one before this one) — Shape of the Wiitigo's
 *   "if it attacked or blocked since your last upkeep". Entries carry their
 *   turn, not their step, so all of that last turn counts: exact for what
 *   can't happen before an upkeep (attacks, blocks, combat damage). With no
 *   last turn yet, everything kept counts.
 * - `"this-game"`: the whole game, as counts only (no filter reads it).
 */
export type JournalWindow =
  | "this-turn"
  | "last-turn"
  | "your-last-turn"
  | "their-last-turn"
  | "since-your-last-turn"
  | "since-your-last-upkeep"
  | "this-game";

/** What a card asks the journal about: an event kind, or a narrower word
 * defined over one ({@link JOURNAL_VIEWS}). */
export type JournalWhat =
  | "entered"
  | "left"
  /** A creature left the battlefield for a graveyard. */
  | "died"
  | "sacrificed"
  /** A permanent was destroyed (rule 701.8b); the list is its controller's
   * as it was, and a filter reads it as it last existed — Cobra Trap's "if a
   * noncreature permanent under your control was destroyed this turn by a
   * spell or ability an opponent controlled" (`turn-history`'s `by`). */
  | "destroyed"
  /** A spell was countered; the list is its caster's, and a filter reads it
   * as it was cast — Summoning Trap's "if a creature spell you cast this turn
   * was countered by a spell or ability an opponent controlled" (`filter: {
   * type: "creature" }`, `turn-history`'s `by: "opponent"`). */
  | "countered"
  /** A permanent left the battlefield for exile. */
  | "exiled"
  /** A permanent was put into its owner's hand from the battlefield (a
   * token too: it gets there before it ceases to exist, rule 111.7); the
   * list is the owner's, whoever controlled it — Barrin, Tolarian
   * Archmage's "if a permanent was put into your hand from the battlefield
   * this turn". */
  | "put-into-hand"
  /** A permanent card was put into its owner's graveyard, from anywhere
   * (each "descends"). */
  | "descended"
  | "discarded"
  /** A card a player cycled (rule 702.29a), an entry a cycle, their list —
   * Spellpyre Phoenix's "if you cycled two or more cards this turn" (`{ what:
   * "cycled", atLeast: 2 }`). The card is as it is now. */
  | "cycled"
  | "to-graveyard"
  /** A card left its owner's graveyard, for anywhere (`left-graveyard`
   * entries); the list is the owner's, and a filter reads the card as it
   * was in the graveyard — Syrix, Carrier of the Flame's "if a **creature
   * card** left your graveyard this turn" (`filter: { type: "creature" }`),
   * whatever it became where it went. */
  | "left-graveyard"
  /** A card its owner surveilled into their graveyard (rule 701.25a), the
   * `to-graveyard` entries a surveil wrote (`how: "surveil"`): with a
   * `journaled` clause, "cards in your graveyard you've surveilled this
   * turn" (Eye of Duskmantle) — not one seen while surveilling, left on top
   * and put there later by other means (its ruling). */
  | "surveilled"
  /** A source dealt combat damage to this player, one entry a source a combat
   * damage step: the list is the damaged player's. */
  | "combat-damaged-by"
  /** A source dealt this player damage of any kind (rule 120.2), each
   * source once per stint (rule 400.7) however often it did: the list is the
   * damaged player's, and a filter reads the source as it dealt it — Inferno
   * Trap's "if you've been dealt damage by **two or more creatures** this
   * turn" (`{ what: "damaged-by", filter: { type: "creature" }, atLeast: 2
   * }`). Prevented damage was never dealt (615.1). */
  | "damaged-by"
  /** This player was dealt noncombat damage — any but combat damage (rule
   * 120.2a), such as a spell's or an ability's (120.2b) — one entry a source
   * an event: the list
   * is the damaged player's — Command the Stage's "if an opponent was dealt
   * noncombat damage last turn" (`{ what: "noncombat-damaged", who:
   * "opponent", window: "last-turn" }`). */
  | "noncombat-damaged"
  /** A source dealt combat damage to a player, once per source and stint
   * however often it did: the list is the source's controller's as it dealt
   * it, and a filter reads the source as it was then — Excess's "for each
   * creature you controlled that dealt combat damage to a player this turn"
   * (`filter: { type: "creature" }`), those since gone or changed hands
   * included (its ruling). A counted token stack's entry is every token in
   * it. */
  | "dealt-combat-damage-to-player"
  /** The sources that dealt any damage, to anything, each once (per stint,
   * rule 400.7) however often: the list is the source's controller's as it
   * dealt it — Case of the Burning Masks' "three or more sources you
   * controlled dealt damage this turn" (`atLeast: 3`). A spell and the
   * permanent it became are two sources. */
  | "dealt-damage"
  /** The sources that dealt combat damage to a creature (rule 510.2), each
   * once per stint however often: the list is the source's controller's as
   * it dealt it, and the recipient was a creature as it was dealt it
   * (`targetWas`), whatever has become of it since — Thirsting Axe's "if
   * equipped creature didn't deal combat damage to a creature this turn" (a
   * `journaled` clause under `not`). */
  | "dealt-combat-damage-to-creature"
  /** A permanent was dealt excess damage (rule 120.4a), one entry a source
   * an event: the list is the permanent's controller's as it was dealt it,
   * and a filter reads the permanent as it was then, though it has died
   * since — Rith, Liberated Primeval's "if a creature or planeswalker an
   * opponent controlled was dealt excess damage this turn". */
  | "excess-damaged"
  /** The creatures that crewed a Vehicle (rule 702.122b), each once per
   * stint of the creature and of the Vehicle. The entry is about the Vehicle
   * (a `"recipient"` view): the list is its controller's as it was crewed, a
   * filter reads it as it was then, and `selfOnly` is "each creature that
   * crewed **it** this turn" (Luxurious Locomotive) — those that have left
   * since included (its ruling). `turn-history`'s `doneBy` reads the
   * creature instead, as it was tapped: "if **an Assassin** crewed it this
   * turn" (Adrestia). */
  | "crewers"
  /** Each creature declared as an attacker, once in each stint, however many
   * combats it attacked in. */
  | "attackers"
  /** Each creature declared as a blocker (rule 509.1), once in each stint,
   * however many attackers or combats it blocked in; the list is its
   * controller's as it blocked. */
  | "blockers"
  /** Each attacking creature that became blocked (rule 509.1h), an entry per
   * creature blocking it, read as the attacker was as blockers were declared
   * (the `blocked` entry's `targetWas`); the list is the attacker's
   * controller's then. `selfOnly` is "if it **has been blocked**" (Wiitigo's
   * "if it has blocked or been blocked since your last upkeep", an `any` with
   * `"blockers"`). */
  | "blocked-attackers"
  /** A creature fought (rule 701.14a), an entry a fight: Boxing Ring's
   * "activate only if you control a creature that fought this turn" (a
   * `journaled` clause). The list is its controller's as it fought. */
  | "fought"
  /** Each creature declared as an attacker while under a requirement to
   * attack (rule 508.1d — a requirement on the creature itself: goad,
   * "attacks each combat if able", encore's), an entry a combat it attacked
   * in: Firkraag, Cunning Instigator's "if that creature had to attack this
   * combat" (a `journaled` clause with `thisCombat`). */
  | "had-to-attack"
  | "turned-face-up"
  | "regenerated"
  | "counters-put"
  /** Counters removed from a permanent, the list its controller's as they
   * came off: Churning Reservoir's "if an oil counter was removed from a
   * permanent you controlled this turn" (`turn-history`'s `counter` names
   * the kind). */
  | "counters-removed"
  | "tapped"
  /** `activated` entries for any ability of a permanent, mana and loyalty
   * abilities included (`how: "ability"`): with a `journaled` clause, Cut
   * Short's "target planeswalker **that was activated this turn**" — one of
   * its abilities was, whether or not it has that ability now, or the ability
   * resolved (its rulings). */
  | "abilities-activated"
  /** `activated` entries for loyalty abilities. */
  | "loyalty-activated"
  /** `activated` entries for equip abilities. */
  | "equip-activated"
  /** A player lost life: "if you lost life last turn" (First Response). */
  | "life-lost"
  /** A player gained life. */
  | "life-gained"
  /** A player played a land. */
  | "lands-played"
  /** A player cast a spell. */
  | "spells-cast"
  /** A player waterbent, earthbent, firebent or airbent (`bent` entries):
   * Avatar Aang's "if you've done all four this turn". */
  | "waterbent"
  | "earthbent"
  | "firebent"
  | "airbent"
  /** The Attractions a player visited (rule 701.52a), each once per stint
   * however many times it was visited: "the number of Attractions you've
   * visited this turn" (Storybook Ride, Black Hole), "if you've visited an
   * Attraction this turn" (Soul Swindler). They needn't still be on the
   * battlefield (Black Hole's ruling). */
  | "visited"
  /** An extra turn of the player's began (rule 500.7): H.M.S. Bounty,
   * Unlikely Timeship's "if you … haven't begun an extra turn this game"
   * (window `"this-game"`). A skipped one never began (614.10). */
  | "extra-turn-began"
  /** The planes and phenomena a player planeswalked to (rule 901.11b): with
   * `selfOnly`, Unyaro's "if you planeswalked to Unyaro this turn" — not
   * where it was the starting plane (901.5) or someone else planeswalked. */
  | "planeswalked-to"
  /** The creatures that could have attacked (`could-attack` entries): with a
   * `journaled` clause and `attackedThisTurn: false`, Season of the Witch's
   * "creatures that didn't attack this turn, except for creatures that
   * couldn't attack". */
  | "could-attack";

/** The zones a `to-graveyard` read takes its arrivals from (`from`: only
 * these) or leaves out (`notFrom`): "put into graveyards from the
 * battlefield" (`from: ["battlefield"]`), "from their library"
 * (`["library"]`), "from anywhere other than the battlefield" (`notFrom:
 * ["battlefield"]`). Entries with no `from` match no `from`. */
export interface JournalOrigin {
  readonly from?: readonly ZoneType[];
  readonly notFrom?: readonly ZoneType[];
}

/** How a {@link JournalWhat} is read: entries of `kind` passing `match`,
 * kept in the list of the player `whose` names (default the entry's own
 * `player`; `"target"`, the player it was done to), counted once per object
 * and stint with `distinct`. `oncePerList` is the same for a count that takes
 * a filter (`journalCount`): each object counted once per stint in each
 * player's list, among the entries the filter passes, each matched as it was
 * then — a double striker that dealt a player combat damage twice is one of
 * "three or more Pirates" (Admiral Beckett Brass's ruling). */
export interface JournalView {
  readonly kind: JournalKind;
  /** `"recipient"`: the entry is about what it was done to — a permanent
   * dealt damage — kept in the list of who controlled it then (`targetWas`),
   * and a filter reads it rather than the entry's `object`. `"owner"`: kept
   * in the list of the object's owner (`was.owner`) — a permanent put into
   * its owner's hand is in "your hand" whoever controlled it. */
  readonly whose?: "target" | "recipient" | "owner";
  readonly match?: (entry: JournalEntry, read: JournalReader) => boolean;
  readonly distinct?: true;
  readonly oncePerList?: true;
}

/** What a view's match may read beside the entry: the state, and the types an
 * object's card has on its own, its front face's, passed in so this module
 * needs no registry. */
export interface JournalReader {
  readonly state: GameState;
  readonly cardTypesOf: (object: ObjectId) => readonly string[];
}

export const JOURNAL_VIEWS: Readonly<Record<JournalWhat, JournalView>> = {
  entered: { kind: "entered" },
  left: { kind: "left" },
  died: { kind: "left", match: (e) => e.to === "graveyard" && e.was?.types.includes("creature") === true },
  sacrificed: { kind: "sacrificed" },
  destroyed: { kind: "destroyed" },
  countered: { kind: "countered" },
  exiled: { kind: "left", match: (e) => e.to === "exile" },
  "put-into-hand": { kind: "left", whose: "owner", match: (e) => e.to === "hand" },
  descended: { kind: "to-graveyard", match: (e, read) => isPermanentCard(e, read) },
  discarded: { kind: "discarded" },
  cycled: { kind: "cycled" },
  "to-graveyard": { kind: "to-graveyard" },
  "left-graveyard": { kind: "left-graveyard" },
  surveilled: { kind: "to-graveyard", match: (e) => e.how === "surveil" },
  "combat-damaged-by": {
    kind: "damage",
    whose: "target",
    match: (e) => e.combat !== undefined && e.target?.kind === "player",
    oncePerList: true,
  },
  "damaged-by": {
    kind: "damage",
    whose: "target",
    match: (e) => e.target?.kind === "player",
    oncePerList: true,
  },
  "noncombat-damaged": {
    kind: "damage",
    whose: "target",
    match: (e) => e.combat === undefined && e.target?.kind === "player",
  },
  "dealt-combat-damage-to-player": {
    kind: "damage",
    match: (e) => e.combat !== undefined && e.target?.kind === "player",
    distinct: true,
  },
  "dealt-damage": { kind: "damage", distinct: true },
  "dealt-combat-damage-to-creature": {
    kind: "damage",
    match: (e) => e.combat !== undefined && e.target?.kind === "object" && e.targetWas?.types.includes("creature") === true,
    distinct: true,
  },
  "excess-damaged": {
    kind: "damage",
    whose: "recipient",
    match: (e) => (e.excess ?? 0) > 0 && e.target?.kind === "object",
  },
  crewers: { kind: "crews", whose: "recipient", match: (e) => e.target?.kind === "object", oncePerList: true },
  attackers: { kind: "attacked", distinct: true },
  blockers: { kind: "blocked", distinct: true },
  "blocked-attackers": { kind: "blocked", whose: "recipient", match: (e) => e.target?.kind === "object" },
  fought: { kind: "fought" },
  "had-to-attack": { kind: "attacked", match: (e) => e.how === "required" },
  "turned-face-up": { kind: "turned-face-up" },
  regenerated: { kind: "regenerated" },
  "counters-put": { kind: "counters-put" },
  "counters-removed": { kind: "counters-removed" },
  tapped: { kind: "tapped" },
  "abilities-activated": { kind: "activated", match: (e) => e.how === "ability" },
  "loyalty-activated": { kind: "activated", match: (e) => e.how === "loyalty" },
  "equip-activated": { kind: "activated", match: (e) => e.how === "equip" },
  "life-lost": { kind: "life-lost" },
  "life-gained": { kind: "life-gained" },
  "lands-played": { kind: "land-played" },
  "spells-cast": { kind: "spell-cast" },
  waterbent: { kind: "bent", match: (e) => e.how === "water" },
  earthbent: { kind: "bent", match: (e) => e.how === "earth" },
  firebent: { kind: "bent", match: (e) => e.how === "fire" },
  airbent: { kind: "bent", match: (e) => e.how === "air" },
  visited: { kind: "visited", distinct: true },
  "extra-turn-began": { kind: "extra-turn-began" },
  "planeswalked-to": { kind: "planeswalked" },
  "could-attack": { kind: "could-attack" },
};

const PERMANENT_CARD_TYPES: ReadonlySet<string> = new Set([
  "artifact",
  "battle",
  "creature",
  "enchantment",
  "land",
  "planeswalker",
]);

/** A card (not a token) with a permanent type (rule 110.4a), as it was put into
 * the graveyard: front face up (712.8a), whatever it has been since — an
 * instant with a land on its back, played from there as that land, was no
 * permanent card (700.11). */
function isPermanentCard(entry: JournalEntry, read: JournalReader): boolean {
  const object = entry.object === undefined ? undefined : read.state.objects[entry.object];
  if (object === undefined || object.isToken || entry.was?.isToken === true) return false;
  return read.cardTypesOf(object.id).some((t) => PERMANENT_CARD_TYPES.has(t));
}

/** An empty journal, as a game begins. */
export function emptyJournal(): Journal {
  return { entries: [], turns: [], game: {} };
}

/** Add `entry` to the journal, stamped with the current turn. */
export function appendJournal(state: GameState, entry: Omit<JournalEntry, "turn">): void {
  const journal = (state.journal ??= emptyJournal());
  journal.entries.push({ ...entry, turn: state.turn.number } as JournalEntry);
  if (entry.player === undefined) return;
  const counts = (journal.game[entry.player] ??= {});
  counts[entry.kind] = (counts[entry.kind] ?? 0) + (entry.count ?? 1);
}

/**
 * A turn begins: note whose it is, and drop what no window can name any more —
 * everything before the earliest of the last turn and each player's own last
 * turn. At four players that keeps one round.
 */
export function beginJournalTurn(state: GameState, number: number, player: PlayerId, began?: TurnBegan): void {
  const journal = (state.journal ??= emptyJournal());
  journal.turns.push(began === undefined ? { number, player } : { number, player, began });
  let keepFrom = number - 1;
  for (const seat of state.turnOrder) {
    if (state.players[seat]?.hasLost === true) continue;
    const last = lastTurnOf(journal, seat, number);
    if (last !== undefined && last < keepFrom) keepFrom = last;
  }
  if (journal.turns[0] !== undefined && journal.turns[0].number < keepFrom) {
    journal.turns = journal.turns.filter((t) => t.number >= keepFrom);
  }
  if (journal.entries[0] !== undefined && journal.entries[0].turn < keepFrom) {
    journal.entries = journal.entries.filter((e) => e.turn >= keepFrom);
  }
}

/** `player`'s most recent turn before turn `before`, if the journal keeps it. */
function lastTurnOf(journal: Journal, player: PlayerId, before: number): number | undefined {
  for (let i = journal.turns.length - 1; i >= 0; i -= 1) {
    const turn = journal.turns[i];
    if (turn.number < before && turn.player === player) return turn.number;
  }
  return undefined;
}

/** Whether turn `turn` is in `window`, read for `you` (the reader's
 * controller) and `their` (the player whose record it is). A player with no
 * last turn yet has none to look back on. */
export function inJournalWindow(
  state: GameState,
  window: JournalWindow,
  turn: number,
  you: PlayerId,
  their: PlayerId,
): boolean {
  const now = state.turn.number;
  switch (window) {
    case "this-turn":
      return turn === now;
    case "last-turn":
      return turn === now - 1;
    case "your-last-turn":
    case "their-last-turn": {
      const journal = state.journal;
      const last = journal === undefined ? undefined : lastTurnOf(journal, window === "your-last-turn" ? you : their, now);
      return last !== undefined && turn === last;
    }
    case "since-your-last-turn": {
      const journal = state.journal;
      const last = journal === undefined ? undefined : lastTurnOf(journal, you, now);
      return last === undefined ? true : turn > last;
    }
    case "since-your-last-upkeep": {
      const journal = state.journal;
      const last = journal === undefined ? undefined : lastTurnOf(journal, you, now);
      return last === undefined ? true : turn >= last;
    }
    case "this-game":
      return true;
  }
}

/** The player whose list `entry` is in, read through `view` (its `whose`). */
export function journalListOf(view: JournalView, entry: JournalEntry): PlayerId | undefined {
  switch (view.whose) {
    case "target":
      return entry.target?.kind === "player" ? entry.target.player : undefined;
    case "recipient":
      return entry.targetWas?.controller;
    case "owner":
      return entry.was?.owner;
    default:
      return entry.player;
  }
}

/** The entries of `view` in `players`' lists within `window` that pass `keep`,
 * oldest first — `keep` before a `distinct` view's once per object and stint,
 * so an object is kept for any entry of its that passes, not just its first. */
export function journalEntries(
  read: JournalReader,
  view: JournalView,
  players: readonly PlayerId[],
  window: JournalWindow,
  you: PlayerId,
  keep?: (entry: JournalEntry) => boolean,
): JournalEntry[] {
  const state = read.state;
  const out: JournalEntry[] = [];
  for (const entry of state.journal?.entries ?? []) {
    if (entry.kind !== view.kind) continue;
    const whose = journalListOf(view, entry);
    if (whose === undefined || !players.includes(whose)) continue;
    if (!inJournalWindow(state, window, entry.turn, you, whose)) continue;
    if (view.match !== undefined && !view.match(entry, read)) continue;
    if (keep !== undefined && !keep(entry)) continue;
    out.push(entry);
  }
  if (view.distinct !== true) return out;
  const seen = new Set<string>();
  return out.filter((e) => {
    const key = `${e.object}@${e.stint}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** This turn's entries of `kind` (any player), oldest first: the fast path
 * for the engine's own counts. */
export function entriesThisTurn(state: GameState, kind: JournalKind): JournalEntry[] {
  const now = state.turn.number;
  const out: JournalEntry[] = [];
  for (const entry of state.journal?.entries ?? []) if (entry.turn === now && entry.kind === kind) out.push(entry);
  return out;
}

/** The players `object`, in its stint `stint` (rule 400.7), has dealt combat
 * damage to this turn (Steel Hellkite). */
export function combatDamagedThisTurnBy(state: GameState, object: ObjectId, stint: number): ReadonlySet<PlayerId> {
  const hit = new Set<PlayerId>();
  for (const e of entriesThisTurn(state, "damage")) {
    if (e.combat !== undefined && e.object === object && (e.stint ?? 0) === stint && e.target?.kind === "player") hit.add(e.target.player);
  }
  return hit;
}

/** Whether the object `dealer` dealt `player` combat damage in this combat
 * phase (rule 506.1): in its stint `stint`, or in any if that's not given (a
 * dealer that has left since). */
export function dealtCombatDamageThisCombat(
  state: GameState,
  dealer: ObjectId,
  stint: number | undefined,
  player: PlayerId,
): boolean {
  const combat = state.turn.combatPhases ?? 1;
  return entriesThisTurn(state, "damage").some(
    (e) =>
      e.object === dealer &&
      (stint === undefined || e.stint === stint) &&
      e.combat === combat &&
      e.target?.kind === "player" &&
      e.target.player === player,
  );
}

/** Who controlled `attacker` (in its stint `attackerStint`) the last time
 * this turn it became blocked by `blocker` (in `blockerStint`): the attacker
 * as it was then, off the `blocked` entry. Glyph of Reincarnation's "the
 * player who controlled that creature the last time it became blocked by
 * that Wall". None if it wasn't. */
export function controllerWhenLastBlockedBy(
  state: GameState,
  attacker: ObjectId,
  attackerStint: number,
  blocker: ObjectId,
  blockerStint: number,
): PlayerId | undefined {
  let found: PlayerId | undefined;
  for (const entry of entriesThisTurn(state, "blocked")) {
    if (entry.object !== blocker || entry.was?.zoneChangeCount !== blockerStint) continue;
    if (entry.target?.kind !== "object" || entry.target.object !== attacker) continue;
    if (entry.targetWas?.zoneChangeCount !== attackerStint) continue;
    found = entry.targetWas.controller;
  }
  return found;
}

/** How many spells and abilities made one or more players guess or group
 * cards or permanents into piles this turn (`piled-or-guessed`): each
 * resolution once, however many players it asked — The Celestial Toymaker's
 * "for each spell or ability that caused one or more players to guess or to
 * group cards or permanents into a pile this turn". */
export function pileOrGuessEffectsThisTurn(state: GameState): number {
  return new Set(entriesThisTurn(state, "piled-or-guessed").map((e) => e.ability)).size;
}

/** The sum of `amount` (or the count) of this turn's entries of `kind` in
 * `player`'s list. */
export function journalTotal(state: GameState, kind: JournalKind, player: PlayerId, measure: "count" | "amount"): number {
  const now = state.turn.number;
  let n = 0;
  for (const entry of state.journal?.entries ?? []) {
    if (entry.turn !== now || entry.kind !== kind || entry.player !== player) continue;
    n += measure === "amount" ? (entry.amount ?? 0) : (entry.count ?? 1);
  }
  return n;
}

/** How many of this turn's entries of `kind` are the ability `ability`'s —
 * the per-turn usage limits ("activate only once each turn", "triggers only
 * once each turn", "the second time this ability has resolved this turn"). A
 * `"done"` one can be asked of a player: "do this only once each turn" is about
 * who controls the source (rule 603.2h), and another player may have taken it
 * since. */
export function abilityCountThisTurn(state: GameState, kind: Exclude<JournalKind, "done">, ability: string): number;
export function abilityCountThisTurn(state: GameState, kind: "done", ability: string, by: PlayerId): number;
export function abilityCountThisTurn(state: GameState, kind: JournalKind, ability: string, by?: PlayerId): number {
  return abilityIndex(state).counts.get(`${kind}|${by === undefined ? ability : byPlayer(ability, by)}`) ?? 0;
}

/** The modes this turn's `did` entries record for the ability `ability`, in
 * the order chosen — `by` that player alone, when given. */
export function modesDoneThisTurn(state: GameState, ability: string, by?: PlayerId): readonly number[] {
  return abilityIndex(state).modes.get(by === undefined ? ability : byPlayer(ability, by)) ?? [];
}

/** What `AbilityIndex` keeps one player's share of an ability's entries under. */
const byPlayer = (ability: string, player: PlayerId | undefined): string => `${ability}|${player}`;

/** This turn's ability-keyed entries, counted: what the usage limits ask on
 * every legal-action query and every trigger scan, so a journal scan each
 * time cost the bots dearly (B278). */
interface AbilityIndex {
  readonly turn: number;
  /** How many entries of `entries` it has read. */
  read: number;
  readonly counts: Map<string, number>;
  readonly modes: Map<string, number[]>;
}

/** Kept beside the state, never in it, per entries array: the journal only
 * appends to its array (`appendJournal`) or replaces it (a prune, a clone),
 * so the index reads just what was appended since, and starts again for a
 * new array or a new turn. */
const ABILITY_INDEX = new WeakMap<readonly JournalEntry[], AbilityIndex>();
const NO_ENTRIES: readonly JournalEntry[] = [];

function abilityIndex(state: GameState): AbilityIndex {
  const entries = state.journal?.entries ?? NO_ENTRIES;
  const now = state.turn.number;
  let index = ABILITY_INDEX.get(entries);
  if (index === undefined || index.turn !== now || index.read > entries.length) {
    index = { turn: now, read: 0, counts: new Map(), modes: new Map() };
    ABILITY_INDEX.set(entries, index);
  }
  for (; index.read < entries.length; index.read += 1) {
    const entry = entries[index.read];
    if (entry.ability === undefined || entry.turn !== now) continue;
    const key = `${entry.kind}|${entry.kind === "done" ? byPlayer(entry.ability, entry.player) : entry.ability}`;
    index.counts.set(key, (index.counts.get(key) ?? 0) + 1);
    if (entry.kind === "did" && entry.mode !== undefined) {
      for (const whose of [entry.ability, byPlayer(entry.ability, entry.player)]) {
        const modes = index.modes.get(whose);
        if (modes === undefined) index.modes.set(whose, [entry.mode]);
        else modes.push(entry.mode);
      }
    }
  }
  return index;
}

/** The whole game's count of `kind` for `player` ("this game"). */
export function journalGameCount(state: GameState, kind: JournalKind, player: PlayerId): number {
  return state.journal?.game[player]?.[kind] ?? 0;
}

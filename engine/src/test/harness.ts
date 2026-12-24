/**
 * The shared table for a card's tests — what nearly every `*.test.ts` here
 * builds for itself (a game, scripted seats, a board, a cast, a settle).
 * Start a new card test from this:
 *
 *   const { game, a } = table();                 // alice's turn 1, precombat main, her priority
 *   const bears = spawn(game, "Grizzly Bears", B); // on the battlefield, silently
 *   lands(game, "Wastes", 3);                     // mana for the cast
 *   pickTargets(a, bears);                        // what alice answers when asked
 *   cast(game, toHand(game, "Murder"));           // cast it, then settle the stack
 *   expect(zone(game, bears)).toBe("graveyard");
 *
 * The traps it closes, each of which has made a test pass without testing:
 *
 * - **A cast or activation the engine refuses.** `game.dispatch` of an
 *   illegal action can do nothing; `cast` and `activate` ask
 *   `game.canDispatch` first and throw its reason, with the step and the
 *   priority holder.
 * - **The target chooser's signature** is `(view, sourceName, specs,
 *   legalOptions)` — the second argument is a name, not the specs. `pickTargets`
 *   and `watchTargets` wrap it; `null` declines an optional slot.
 * - **An entry that fires nothing.** `spawn` is silent (no enters trigger —
 *   it's for setting up a board); `enter` announces the entry, so the card's
 *   own enters triggers fire. Use `enter` for the card under test.
 * - **Supertypes and types after layers.** `supertypes`/`types`/`subtypes`
 *   read the computed object (`supertypesOf`, `computeCharacteristics`), not
 *   the definition.
 *
 * Not built into `dist/` (tsconfig excludes `src/test/`).
 */
import { computeCharacteristics, journalCount } from "../characteristics.js";
import { ScriptedController } from "../controller.js";
import type { PlayerController } from "../controller.js";
import type { Action, LegalAction } from "../actions.js";
import type { Keyword } from "../cards/define.js";
import { supertypesOf } from "../filter.js";
import { Game, type AttractionDeckEntry } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { activePlayerOf, faceName, rulesTextName } from "../state.js";
import type { GameState } from "../state.js";
import { appendJournal, journalTotal, type JournalKind } from "../journal.js";
import type { CardRegistry } from "../cards/card-registry.js";
import { createDefaultRegistry } from "../cards/registry.js";
import type { TargetRef, TargetSpec } from "../target.js";
import type { Color } from "../mana.js";

export const A = asPlayerId("alice");
export const B = asPlayerId("bob");
export const C = asPlayerId("carol");
export const D = asPlayerId("dave");
const SEATS = [A, B, C, D];

/**
 * The one registry every `table()` of a worker plays with, unless the test
 * hands in its own. `Game.create` without one builds the whole pool's registry
 * afresh (~3 ms, 32,000 entries), and nearly every test's game did: about a
 * sixth of the suite's test time (2026-11-10). Shared, it must never change
 * under another file's tests (`isolate` is off: a worker keeps its modules),
 * so registering on it throws; a test with a card of its own asks for a
 * registry of its own (`table({ ownRegistry: true })`).
 */
let shared: CardRegistry | undefined;
function sharedRegistry(): CardRegistry {
  if (shared === undefined) {
    shared = createDefaultRegistry();
    shared.register = (def) => {
      throw new Error(
        `harness: "${def.name}" registered on the registry every test shares — build the table with its own: table({ ownRegistry: true })`,
      );
    };
  }
  return shared;
}

export interface Table {
  readonly game: Game;
  /** Alice's, Bob's (and Carol's, Dave's) scripted seats: set their `…Fn`
   * hooks, or use the `pick*` helpers below. */
  readonly a: ScriptedController;
  readonly b: ScriptedController;
  readonly c: ScriptedController;
  readonly d: ScriptedController;
  readonly players: readonly PlayerId[];
}

/**
 * A game at alice's turn 1, `step` (default precombat main) with her priority:
 * `players` seats (2), each a 40-card library of `deck` (Wastes), `life` each
 * (20; 40 with `commander`). No first-turn draw skip, no land limit, no hand
 * limit — a test board, not a real opening.
 */
export function table(
  opts: {
    players?: 2 | 3 | 4;
    deck?: string;
    life?: number;
    seed?: number;
    step?: GameState["turn"]["step"];
    /** Alice's sideboard: her cards outside the game (rule 400.11a). */
    sideboard?: readonly string[];
    /** Alice's commanders, in the command zone (rule 903.6), and the colour
     * chosen for one that chooses it before the game begins (903.4b). */
    commanders?: readonly string[];
    commanderColors?: Readonly<Record<string, Color>>;
    /** Each player's Attraction deck (rule 717.2), top card first (the table
     * doesn't shuffle) — alice's if given as a list. */
    attractions?: readonly AttractionDeckEntry[] | Readonly<Partial<Record<PlayerId, readonly AttractionDeckEntry[]>>>;
    /** The sticker sheets each player brings (rule 123.2a) — alice's if given
     * as a list. The table doesn't shuffle, so the first three are theirs. */
    stickerSheets?: readonly string[] | Readonly<Partial<Record<PlayerId, readonly string[]>>>;
    /** Cards each player opens with (the rules' default otherwise). */
    openingHandSize?: number;
    /** Play Planechase with this communal planar deck, top card first (the
     * table doesn't shuffle): its first plane is the starting plane (rule
     * 901.5). */
    planarDeck?: readonly string[];
    /** The cards the game plays with, for a test that defines its own. */
    registry?: CardRegistry;
    /** A whole-pool registry of this table's own, for a test that registers a
     * card of its own on `game.registry` (the shared one refuses). */
    ownRegistry?: boolean;
  } = {},
): Table {
  const players = SEATS.slice(0, opts.players ?? 2);
  const seats = players.map((p) => new ScriptedController(p));
  const game = Game.create({
    seed: opts.seed ?? 1,
    registry: opts.registry ?? (opts.ownRegistry === true ? createDefaultRegistry() : sharedRegistry()),
    shuffle: false,
    startingPlayer: A,
    rules: {
      skipFirstDraw: false,
      maxLandsPerTurn: 99,
      maxHandSize: 99,
      startingLife: opts.life ?? 20,
      ...(opts.openingHandSize !== undefined ? { openingHandSize: opts.openingHandSize } : {}),
    },
    controllers: Object.fromEntries(players.map((p, i) => [p, seats[i]])),
    ...(opts.planarDeck !== undefined ? { planechase: { deck: opts.planarDeck } } : {}),
    decks: players.map((player) => ({
      player,
      cards: Array<string>(40).fill(opts.deck ?? "Wastes"),
      ...(player === A && opts.sideboard !== undefined ? { sideboard: opts.sideboard } : {}),
      ...(player === A && opts.commanders !== undefined ? { commanders: opts.commanders } : {}),
      ...(player === A && opts.commanderColors !== undefined ? { commanderColors: opts.commanderColors } : {}),
      ...attractionsOf(opts.attractions, player),
      ...stickerSheetsOf(opts.stickerSheets, player),
    })),
  });
  const step = opts.step ?? "precombat-main";
  game.advanceUntil((s) => s.turn.number === 1 && s.turn.step === step && s.priority.holder === A);
  // Unused seats get a controller that's never asked, so `c`/`d` are always there.
  const spare = (p: PlayerId): ScriptedController => new ScriptedController(p);
  return { game, a: seats[0], b: seats[1], c: seats[2] ?? spare(C), d: seats[3] ?? spare(D), players };
}

/** A table's `attractions` option, as `player`'s deck's field. */
function attractionsOf(
  given: readonly AttractionDeckEntry[] | Readonly<Partial<Record<PlayerId, readonly AttractionDeckEntry[]>>> | undefined,
  player: PlayerId,
): { attractions?: readonly AttractionDeckEntry[] } {
  if (given === undefined) return {};
  const list = Array.isArray(given) ? (player === A ? given : undefined) : (given as Partial<Record<PlayerId, readonly AttractionDeckEntry[]>>)[player];
  return list === undefined ? {} : { attractions: list };
}

/** A table's `stickerSheets` option, as `player`'s deck's field. */
function stickerSheetsOf(
  given: readonly string[] | Readonly<Partial<Record<PlayerId, readonly string[]>>> | undefined,
  player: PlayerId,
): { stickerSheets?: readonly string[] } {
  if (given === undefined) return {};
  const list = Array.isArray(given) ? (player === A ? given : undefined) : (given as Partial<Record<PlayerId, readonly string[]>>)[player];
  return list === undefined ? {} : { stickerSheets: list };
}

/** Light up `lights` on the Attraction card `id` (rule 717.1) — `[1, 2, 3, 4,
 * 5, 6]` to be sure the next roll to visit visits it, `[]` that it doesn't. */
export function lightUp(game: Game, id: ObjectId, lights: readonly number[]): void {
  game.state.objects[id].lights = lights;
}

// ------------------------------------------------------------------ board

/** On the battlefield, silently (no enters trigger), not summoning sick. */
export const spawn = (game: Game, name: string, player: PlayerId = A, opts: { tapped?: boolean; sick?: boolean } = {}): ObjectId =>
  game.debugSpawn(name, player, "battlefield", { summoningSick: opts.sick ?? false, tapped: opts.tapped });

/** Onto the battlefield **announcing the entry**, so its enters triggers
 * fire — then settled, unless `settle: false` (to look at the stack). */
export function enter(game: Game, name: string, player: PlayerId = A, opts: { settle?: boolean } = {}): ObjectId {
  const id = game.debugSpawn(name, player, "battlefield", { announceEntry: true, summoningSick: false });
  if (opts.settle !== false) settle(game);
  return id;
}

export const lands = (game: Game, name: string, n: number, player: PlayerId = A): ObjectId[] =>
  Array.from({ length: n }, () => spawn(game, name, player));
export const toHand = (game: Game, name: string, player: PlayerId = A): ObjectId => game.debugSpawn(name, player, "hand");
export const toGraveyard = (game: Game, name: string, player: PlayerId = A): ObjectId =>
  game.debugSpawn(name, player, "graveyard");
export const toExile = (game: Game, name: string, player: PlayerId = A): ObjectId => game.debugSpawn(name, player, "exile");
/** On top of `player`'s library. */
export const toLibrary = (game: Game, name: string, player: PlayerId = A): ObjectId =>
  game.debugSpawn(name, player, "library");

// ------------------------------------------------------------------ flow

/** Nothing on the stack, nothing asked, no trigger waiting. */
export const quiet = (s: GameState): boolean =>
  s.zones.shared.stack.length === 0 && s.awaiting === null && s.pendingTriggers.length === 0;

/** Run until `quiet` — every answer from the seats' hooks. */
export const settle = (game: Game): void => game.advanceUntil(quiet);

/** What `bot` does with alice's window once the land it has to play is down:
 * the table draws her one for the turn, and most tests ask about the spell. */
export function afterLands(game: Game, bot: PlayerController): Action {
  for (;;) {
    const action = bot.act(game.controllerView(A));
    if (action.type !== "play-land") return action;
    game.dispatch(action);
    settle(game);
  }
}

function dispatchOrExplain(game: Game, action: Action): void {
  const why = game.canDispatch(action);
  if (why !== null) {
    const s = game.state;
    throw new Error(
      `${action.type} refused: ${why} (turn ${s.turn.number}, ${s.turn.step}, priority ${s.priority.holder ?? "none"})`,
    );
  }
  game.dispatch(action);
}

/**
 * Cast `card` for `player` (alice), then settle unless `settle: false`.
 * `targets` are the cast's chosen targets (`ref()` builds them); a spell
 * whose targets are chosen by the seat's hook can leave them out.
 */
export function cast(
  game: Game,
  card: ObjectId,
  opts: {
    player?: PlayerId;
    targets?: readonly (TargetRef | null)[];
    x?: number;
    modes?: readonly number[];
    settle?: boolean;
  } & Partial<Omit<Extract<Action, { type: "cast-spell" }>, "type" | "player" | "card" | "targets" | "xValue" | "modes">> = {},
): void {
  const { player = A, targets, x, modes, settle: andSettle = true, ...rest } = opts;
  dispatchOrExplain(game, {
    type: "cast-spell",
    player,
    card,
    targets: targets ?? [],
    ...(x !== undefined ? { xValue: x } : {}),
    ...(modes !== undefined ? { modes } : {}),
    ...rest,
  });
  if (andSettle) settle(game);
}

/** Activate `source`'s ability `index` (in `activated` order, 0 first). */
export function activate(
  game: Game,
  source: ObjectId,
  index = 0,
  opts: {
    player?: PlayerId;
    targets?: readonly (TargetRef | null)[];
    x?: number;
    settle?: boolean;
    /** What taps to pay a waterbend cost (rule 701.67a) — the action's
     * `waterbend`. Left out, the engine taps the fewest that pay. */
    waterbend?: readonly ObjectId[];
    /** A modal ability's modes, chosen as it's activated (rule 700.2b). */
    modes?: readonly number[];
    /** The permanent a "Sacrifice a …" cost takes — the action's `sacrifice`. */
    sacrifice?: ObjectId;
  } = {},
): void {
  const { player = A, targets, x, settle: andSettle = true, waterbend, modes, sacrifice } = opts;
  dispatchOrExplain(game, {
    type: "activate-ability",
    player,
    source,
    abilityIndex: index,
    targets: targets ?? [],
    ...(x !== undefined ? { xValue: x } : {}),
    ...(sacrifice !== undefined ? { sacrifice } : {}),
    ...(waterbend !== undefined ? { waterbend } : {}),
    ...(modes !== undefined ? { modes } : {}),
  } as Action);
  if (andSettle) settle(game);
}

/**
 * A planeswalker's loyalty ability by its cost — `loyalty(game, ob, -8)` —
 * so a test never counts `activated` indices (a printed triggered ability
 * isn't among them). With `atLeast`, its loyalty is first raised to that.
 */
export function loyalty(
  game: Game,
  source: ObjectId,
  /** The printed cost, `"-x"` for a "−X" one (whose X is `opts.x`). */
  cost: number | "-x",
  opts: Parameters<typeof activate>[3] & { atLeast?: number } = {},
): void {
  const { atLeast, ...rest } = opts;
  const object = game.state.objects[source];
  if (atLeast !== undefined && (object.counters.loyalty ?? 0) < atLeast) object.counters.loyalty = atLeast;
  const index = registryOf(game)
    .get(rulesTextName(object))
    .activated.findIndex((a) => a.loyaltyCost === cost);
  if (index < 0) {
    throw new Error(`${object.cardName} has no ${cost === "-x" ? "−X" : `${cost >= 0 ? "+" : ""}${cost}`} loyalty ability`);
  }
  activate(game, source, index, rest);
}

/** Advance to `step` of `player`'s own turn (alice's) — this one, or their
 * next if it's already there or past — with their priority. Not "when
 * `player` next has priority in that step": a player gets priority in
 * every step of everyone's turn. */
export function toStep(game: Game, step: GameState["turn"]["step"], player: PlayerId = A): void {
  const from = game.state.turn.number;
  const at = (s: GameState): boolean =>
    s.turn.step === step && activePlayerOf(s) === player && s.priority.holder === player;
  const atFrom = at(game.state);
  game.advanceUntil((s) => at(s) && (!atFrom || s.turn.number > from));
}

/** The next turn's `step` (precombat main by default), whoever's turn it is. */
export function nextTurn(game: Game, step: GameState["turn"]["step"] = "precombat-main"): void {
  const from = game.state.turn.number;
  game.advanceUntil((s) => s.turn.number > from && s.turn.step === step && s.priority.holder === activePlayerOf(s));
}

/**
 * `attackers` (alice's) attack `defender` (bob) this turn: the attack is
 * scripted on `seat`, then the game runs to postcombat main — blocks from
 * the defending seat's hook (none by default), damage dealt.
 */
export function attack(
  game: Game,
  seat: ScriptedController,
  attackers: readonly ObjectId[],
  defender: PlayerId | ObjectId = B,
): void {
  seat.declareAttackersFn = () => attackers.map((attacker) => ({ attacker, defender }));
  toStep(game, "postcombat-main", seat.playerId);
}

// ------------------------------------------------------------------ answers

/** A target reference: a player id or an object id. */
export const ref = (id: PlayerId | ObjectId): TargetRef =>
  (SEATS as readonly string[]).includes(id) ? { kind: "player", player: id as PlayerId } : { kind: "object", object: id as ObjectId };

/** The seat answers every target choice with these, in slot order; `null`
 * declines an optional slot. */
export function pickTargets(seat: ScriptedController, ...ids: readonly (PlayerId | ObjectId | null)[]): void {
  seat.chooseTargetsFn = () => ids.map((id) => (id === null ? null : ref(id)));
}

/**
 * Record what the seat is offered for each target slot (object and player
 * ids), answering with `answer` (declining every slot by default). Read
 * `.offered[slot]` after the choice — and check it was asked: `.asked`.
 */
export function watchTargets(
  seat: ScriptedController,
  answer: (
    offered: readonly (readonly (ObjectId | PlayerId)[])[],
    specs: readonly TargetSpec[],
  ) => readonly (PlayerId | ObjectId | null)[] = (o) => o.map(() => null),
): { offered: (readonly (ObjectId | PlayerId)[])[]; asked: number } {
  const seen = { offered: [] as (readonly (ObjectId | PlayerId)[])[], asked: 0 };
  seat.chooseTargetsFn = (_view, _sourceName, specs, legalOptions) => {
    seen.asked += 1;
    seen.offered = legalOptions.map((slot) => slot.map((t) => (t.kind === "object" ? t.object : t.player)));
    return answer(seen.offered, specs).map((id) => (id === null ? null : ref(id)));
  };
  return seen;
}

/** The seat chooses these modes (indices) whenever asked for modes — a `may`
 * is modes too: `pickModes(a, 0)` is "yes", `pickModes(a)` "no". */
export function pickModes(seat: ScriptedController, ...modes: readonly number[]): void {
  seat.chooseModesFn = () => [...modes];
}

/** The seat picks these permanents in a choose-permanents (and records what
 * was offered). */
export function pickPermanents(seat: ScriptedController, ...ids: readonly ObjectId[]): { offered: readonly ObjectId[] } {
  const seen = { offered: [] as readonly ObjectId[] };
  seat.choosePermanentsFn = (_view, eligible) => {
    seen.offered = eligible;
    return ids;
  };
  return seen;
}

/** The seat picks these cards in a choose-from-zone (look-and-choose,
 * search, a hand choice), recording what was eligible. */
export function pickFromZone(seat: ScriptedController, ...ids: readonly ObjectId[]): { offered: readonly ObjectId[] } {
  const seen = { offered: [] as readonly ObjectId[] };
  seat.chooseFromZoneFn = (_view, eligible) => {
    seen.offered = eligible;
    return ids;
  };
  return seen;
}

// ------------------------------------------------------------------ reads

/** The game's card registry. */
export const registryOf = (game: Game): CardRegistry => game.registry;

export const zone = (game: Game, id: ObjectId): string => game.state.objects[id].zone;
export const controller = (game: Game, id: ObjectId): PlayerId => game.state.objects[id].controller;
export const pt = (game: Game, id: ObjectId): { power: number; toughness: number } => {
  const c = computeCharacteristics(game.state, registryOf(game), id);
  return { power: c.power ?? 0, toughness: c.toughness ?? 0 };
};
export const keywords = (game: Game, id: ObjectId): ReadonlySet<string> =>
  computeCharacteristics(game.state, registryOf(game), id).keywords;
export const types = (game: Game, id: ObjectId): readonly string[] => computeCharacteristics(game.state, registryOf(game), id).types;
export const subtypes = (game: Game, id: ObjectId): readonly string[] =>
  computeCharacteristics(game.state, registryOf(game), id).subtypes;
export const supertypes = (game: Game, id: ObjectId): readonly string[] =>
  supertypesOf(registryOf(game), game.state.objects[id]);
export const counters = (game: Game, id: ObjectId, kind = "+1/+1"): number => game.state.objects[id].counters?.[kind] ?? 0;
export const life = (game: Game, player: PlayerId = A): number => game.state.players[player].life;
export const hand = (game: Game, player: PlayerId = A): readonly ObjectId[] => game.state.zones.perPlayer[player].hand;
export const graveyard = (game: Game, player: PlayerId = A): readonly ObjectId[] =>
  game.state.zones.perPlayer[player].graveyard;
/** Tokens on the battlefield named `name` (a token stack counts as each of
 * its tokens), optionally only `player`'s. */
export function tokensNamed(game: Game, name: string, player?: PlayerId): number {
  return game.battlefield
    .map((id) => game.state.objects[id])
    .filter((o) => o.isToken && goesBy(o, name) && (player === undefined || o.controller === player))
    .reduce((n, o) => n + (o.stackCount ?? 1), 0);
}
/** Its card's name, or its up face's: a token copy of a double-faced permanent
 * is that card with its faces (rule 707.8a). */
const goesBy = (o: GameState["objects"][ObjectId], name: string): boolean => o.cardName === name || faceName(o) === name;
/** Battlefield permanents named `name` (`player`'s, if given). */
export const named = (game: Game, name: string, player?: PlayerId): ObjectId[] =>
  game.battlefield.filter(
    (id) => goesBy(game.state.objects[id], name) && (player === undefined || game.state.objects[id].controller === player),
  );

// ------------------------------------------------------------------ effects

/** Destroy `id` as though `by`'s (bob's) spell did — settled. */
export function destroy(game: Game, id: ObjectId, by: PlayerId = B): void {
  game.debugApplyEffect(by, { kind: "destroy", target: 0 }, [ref(id)]);
  // As the game would before anyone next gets priority (rule 704.3): an
  // effect applied from outside a resolution checks nothing by itself, and
  // `settle` stops at once where nothing else is pending, so an Aura stayed
  // on a creature already in its graveyard (batch 208).
  checkStateBased(game);
  settle(game);
}

/** State-based actions checked and waiting triggers put on the stack, as the
 * game does before granting priority: for an effect applied from outside a
 * resolution (`debugApplyEffect`), which checks nothing by itself. */
export function checkStateBased(game: Game): void {
  const holder = game.state.priority.holder;
  if (!game.state.priority.active || holder === null || game.state.result.over) return;
  (game as unknown as { prepareForPriority(player: PlayerId): void }).prepareForPriority(holder);
}

/** `id` gains `keyword` until end of turn. */
export function grant(game: Game, id: ObjectId, keyword: Keyword): void {
  game.debugApplyEffect(controller(game, id), { kind: "grant-keyword", target: 0, keyword, duration: "end-of-turn" }, [
    ref(id),
  ]);
}

export type BlockOffer = Extract<LegalAction, { kind: "declare-blockers" }>;

/** `attackers` (`seat`'s) attack `defender` (bob); the game runs until the
 * defender is asked to block, and returns what they're offered. */
export function blockOffer(game: Game, seat: ScriptedController, attackers: readonly ObjectId[], defender: PlayerId = B): BlockOffer {
  seat.declareAttackersFn = () => attackers.map((attacker) => ({ attacker, defender }));
  game.advanceUntil((s) => s.awaiting?.kind === "blockers");
  const offer = game.legalActions(defender).find((o): o is BlockOffer => o.kind === "declare-blockers");
  if (offer === undefined) throw new Error(`${defender} wasn't asked to block`);
  return offer;
}

/** The journal tallies tests read and set by hand: a count of entries, or
 * the sum of their amounts (life). */
const TURN_TOTALS = {
  "land-played": "count",
  "card-drawn": "count",
  "life-lost": "amount",
  "life-gained": "amount",
  crime: "count",
  cycled: "count",
  "token-created": "count",
} as const satisfies Partial<Record<JournalKind, "count" | "amount">>;
export type TurnTotalKind = keyof typeof TURN_TOTALS;

/** This turn's total of `kind` for `player`, from the journal. */
export function turnTotal(state: GameState, player: PlayerId, kind: TurnTotalKind): number {
  return journalTotal(state, kind, player, TURN_TOTALS[kind]);
}

/** Make this turn's total of `kind` for `player` `value`: this turn's
 * entries of it for them replaced by `value` of them (one of `value` life). */
export function setTurnTotal(state: GameState, player: PlayerId, kind: TurnTotalKind, value: number): void {
  const journal = state.journal;
  if (journal !== undefined) {
    journal.entries = journal.entries.filter(
      (e) => !(e.kind === kind && e.player === player && e.turn === state.turn.number),
    );
  }
  if (value <= 0) return;
  if (TURN_TOTALS[kind] === "amount") appendJournal(state, { kind, player, amount: value });
  else for (let i = 0; i < value; i += 1) appendJournal(state, { kind, player });
}

/** The creatures that died this turn under `players`' control (all players'
 * by default), a token stack as every token in it: the journal's `died`. */
export function diedThisTurn(game: Game, players?: readonly PlayerId[]): number {
  return journalCount(game.state, game.registry, players ?? game.state.turnOrder, "died", undefined, A);
}

/** How many times this turn the abilities of `id` with a per-turn limit
 * ("activate only once each turn", rule 602.5b) were activated, in the stint
 * it's in now: the journal's `activated` entries keyed for those limits. */
export function limitedActivations(game: Game, id: ObjectId): number {
  const stint = game.state.objects[id]?.zoneChangeCount ?? 0;
  return (game.state.journal?.entries ?? []).filter(
    (e) =>
      e.turn === game.state.turn.number &&
      e.kind === "activated" &&
      e.object === id &&
      e.stint === stint &&
      e.ability !== undefined,
  ).length;
}

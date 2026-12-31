/**
 * Combo lines: a known combo, assembled on our board, played to the win.
 *
 * v2 plays a loop out only when every step of it scores on its own — each
 * Goblin Bombardment ping, each drain trigger. A line whose payoff comes at
 * its end it never begins (docs/plans/combo-lines.md, the 66-combo probe):
 * its candidates leave mana abilities out (Ashnod's Altar, Priest of
 * Titania), its planner moves only with the stack empty (Dualcaster Mage in
 * answer to our own Twinflame), and one step of the loop — a Goblin
 * sacrificed for mana, Krenko untapped — scores as a card lost. So, when a
 * combo Commander Spellbook lists (`combos.generated.ts`) has every piece
 * where it can be used, this searches for the line directly:
 *
 * 1. **Find the cycle.** A search over our moves that use a
 *    piece — casts, activations (mana abilities too, each sacrifice a piece
 *    or a token could pay), letting the top of the stack resolve, the
 *    targets a piece asks for and the modes it offers — on a copy of the game
 *    where the opponents pass. A cycle is a return to a position whose pieces
 *    stand as they stood (zone, tapped, the stack's names) with something
 *    gained: an opponent's life or library lower, more of our permanents,
 *    mana or counters, more life. **The position nearest to one already
 *    passed through goes on first** (`promise`), each combo that is ready
 *    taking its turn ({@link SLICE}), and a position reached once is not gone
 *    on from again. Depth first, a Sephiroth deck's search sacrificed Blood
 *    Artist before anything else and spent all its moves on what was left
 *    without it: of the 78 combos in the EDHREC average decks that win, set
 *    up at a table of four, half weren't found (2026-12-16).
 * 2. **Repeat it** on the copy, each step matched by what it does (which
 *    card, which ability, at what by name), until the game ends or it stops
 *    gaining — the "repeat N times" of a shortcut (rule 732.2a), played out
 *    action by action, since the engine has no shortcut to propose.
 * 3. **Keep it only if it wins**: the game ends with us the winner, or an
 *    opponent is out by the end of our turn played on (our attack as v1's).
 *    Infinite mana with nothing to spend it on wins nothing, and isn't
 *    played.
 *
 * The line found is concrete: object ids on the copy are the ids the real
 * game will make, the same actions on the same state making the same
 * objects. `EvalBotController` replays it step by step while each step's
 * board is the one it was found on (`comboKey`), and drops it the moment an
 * opponent's answer changes that.
 *
 * Bounded by a count of simulated moves, never the clock, so a seed replays.
 */

import type { Action, LegalAction } from "../actions.js";
import type { TargetRef } from "../target.js";
import { isManaAbility } from "../abilities.js";
import type { CardRegistry } from "../cards.js";
import { computeCharacteristics, withComputedCache } from "../characteristics.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { permanentCount } from "../state.js";
import { parseManaCost, poolCounts, poolSize, singleUnit, unitCount } from "../mana.js";
import type { ManaUnit } from "../mana.js";
import { candidateActions } from "./candidates.js";
import type { ComboPiece } from "./combo-worth.js";
import { SPELLBOOK_COMBOS } from "./combos.generated.js";
import { killerAmong } from "./mana-outlets.js";
import { offerPolarities, pendingTargetPolarities } from "../target-polarity.js";
import type { Polarity } from "../target-polarity.js";
import { rollout } from "./simulate.js";
import { boardKey, passOut, spendEndless, spendOut } from "./turn-plan.js";

/** One combo as `combos.generated.ts` holds it (Commander Spellbook's). */
export interface SpellbookCombo {
  /** Spellbook's variant id: commanderspellbook.com/combo/<id>. */
  readonly id: string;
  readonly cards: readonly {
    readonly name: string;
    /** Where it may start: any of B(attlefield), H(and), G(raveyard),
     * L(ibrary), E(xile), C(ommand zone). */
    readonly zones: string;
    readonly quantity?: number;
    readonly commander?: boolean;
  }[];
  /** What it makes, in Spellbook's feature names ("Infinite colorless
   * mana", "Win the game"). */
  readonly produces: readonly string[];
  readonly popularity: number;
  /** Read off the whole table, which keeps no feature names (`isDecisive`). */
  readonly decisive?: boolean;
}

const ZONE_OF: Readonly<Record<string, string>> = {
  B: "battlefield",
  H: "hand",
  G: "graveyard",
  E: "exile",
  C: "command",
};

/**
 * Commander Spellbook's combos for any deck: every one all of whose cards the
 * pool has (`data/spellbook-combos.json`, ~116,000, written by `gen:combos`),
 * compact. A room host reads it and hands it to its bots
 * (`EvalBotOptions.comboTable`), and a bot takes out its own deck's
 * (`deckCombos`), so a deck a player imported plays its combos once a bot has
 * the seat. Without one, a bot knows the combos of the bots' own decks
 * (`combos.generated.ts`).
 */
export interface ComboTable {
  readonly names: readonly string[];
  /** Each combo: its popularity, 1 if it is decisive (`DECISIVE`) else 0,
   * then for each card its index in `names` and the zones it may start in
   * (a card used twice is there twice). */
  readonly combos: readonly (readonly (number | string)[])[];
}

/** What Spellbook says a combo makes that wins: the game won, an opponent
 * losing it, infinite damage, life loss, mill or hasty attackers. Infinite
 * mana, enters or tokens alone need something more to finish with. */
const DECISIVE = /^(near-)?infinite(ly)? (damage(?! to creatures)|lifeloss(?! for all)|life loss(?! for all)|combat damage|mill|power|powerful|creature tokens with haste|copies .*with haste|[a-z -]*tokens with haste)|win the game|(target|each) opponents? loses? the game/i;

/** Whether a combo wins by itself (`DECISIVE`), as its features say. */
export function isDecisive(combo: SpellbookCombo): boolean {
  return combo.decisive ?? combo.produces.some((feature) => DECISIVE.test(feature));
}

/**
 * What the game may call the card Spellbook calls `name`: the whole name, a
 * split card's and a Room's, or the front face's alone, which is all another
 * card with two faces goes by (`GameObject.cardName`). Never the back's: it is
 * often a card of its own, and a deck with Brainstorm has no Harmonized Trio //
 * Brainstorm. Everything here that asks whether a card is a piece asks this;
 * for a while some of it wanted the whole name and a deck had to hold both
 * faces, so in a room no combo with a two-faced card was ever known, a quarter
 * of them decisive (1,990 of 8,113, 2026-12-23).
 */
export function pieceNames(name: string): readonly string[] {
  const front = name.split(" // ")[0]!;
  return front === name ? [name] : [name, front];
}

/** Whether a card Spellbook calls `name` is among `cards`, the game's names. */
const isAmong = (name: string, cards: ReadonlySet<string>): boolean => pieceNames(name).some((known) => cards.has(known));

/** The combos each name is a piece of, by every name a card goes by. */
function indexBy<T>(entries: readonly T[], namesOf: (entry: T) => readonly string[]): Map<string, T[]> {
  const index = new Map<string, T[]>();
  for (const entry of entries) {
    for (const full of namesOf(entry)) {
      for (const name of pieceNames(full)) {
        const list = index.get(name);
        if (list === undefined) index.set(name, [entry]);
        else if (list[list.length - 1] !== entry) list.push(entry);
      }
    }
  }
  return index;
}

const listIndexes = new WeakMap<readonly SpellbookCombo[], Map<string, SpellbookCombo[]>>();

/** `combos` indexed by the names of their cards, kept per list. */
function combosByCard(combos: readonly SpellbookCombo[]): Map<string, SpellbookCombo[]> {
  let index = listIndexes.get(combos);
  if (index === undefined) {
    index = indexBy(combos, (combo) => combo.cards.map((card) => card.name));
    listIndexes.set(combos, index);
  }
  return index;
}

const tableIndexes = new WeakMap<ComboTable, Map<string, (readonly (number | string)[])[]>>();

/** The combos of `table` all of whose cards are among `cards` (a deck's
 * names), most popular first. */
export function deckCombos(table: ComboTable, cards: Iterable<string>): SpellbookCombo[] {
  let index = tableIndexes.get(table);
  if (index === undefined) {
    index = indexBy(table.combos, (row) => {
      const names: string[] = [];
      for (let i = 2; i < row.length; i += 2) names.push(table.names[row[i] as number] ?? "");
      return names;
    });
    tableIndexes.set(table, index);
  }
  const deck = new Set(cards);
  const seen = new Set<readonly (number | string)[]>();
  const out: SpellbookCombo[] = [];
  for (const name of deck) {
    for (const row of index.get(name) ?? []) {
      if (seen.has(row)) continue;
      seen.add(row);
      const cards: { name: string; zones: string }[] = [];
      for (let i = 2; i < row.length; i += 2) cards.push({ name: table.names[row[i] as number] ?? "", zones: String(row[i + 1]) });
      if (!cards.every((card) => isAmong(card.name, deck))) continue;
      // A card named twice is one entry asking for two.
      const merged: { name: string; zones: string; quantity?: number }[] = [];
      for (const card of cards) {
        const twin = merged.find((m) => m.name === card.name);
        if (twin !== undefined) twin.quantity = (twin.quantity ?? 1) + 1;
        else merged.push({ ...card });
      }
      out.push({ id: "", cards: merged, produces: [], popularity: Number(row[0]), decisive: row[1] === 1 });
    }
  }
  return out.sort((a, b) => b.popularity - a.popularity);
}

/** The names of every card `me` owns, in any zone: the deck as its player
 * knows it. */
export function ownedCardNames(state: GameState, me: PlayerId): Set<string> {
  const names = new Set<string>();
  for (const object of Object.values(state.objects)) {
    if (object.owner === me && !object.isToken && object.kind !== "ability") names.add(object.cardName);
  }
  return names;
}

/** Our cards we could use now, by zone: our battlefield, hand, graveyard,
 * exile and command zone. Not the library, whose order we don't know. */
function ourUsable(state: GameState, me: PlayerId): { readonly id: ObjectId; readonly name: string; readonly zone: string }[] {
  const out: { id: ObjectId; name: string; zone: string }[] = [];
  const own = state.zones.perPlayer[me];
  const push = (id: ObjectId, zone: string): void => {
    const object = state.objects[id];
    if (object !== undefined && !object.isToken) out.push({ id, name: object.cardName, zone });
  };
  for (const id of state.zones.shared.battlefield) if (state.objects[id]?.controller === me) push(id, "battlefield");
  for (const zone of ["exile", "command"] as const) {
    for (const id of state.zones.shared[zone]) if (state.objects[id]?.owner === me) push(id, zone);
  }
  if (own !== undefined) {
    for (const id of own.hand) push(id, "hand");
    for (const id of own.graveyard) push(id, "graveyard");
  }
  return out;
}

/** The combos of `combos` (the bots' decks' by default) whose every piece is
 * ours and in a zone Spellbook says it may start from (a commander in the
 * command zone counting as castable, and a piece that starts on the
 * battlefield still in hand, to be cast). */
export function readyCombos(
  state: GameState,
  me: PlayerId,
  combos: readonly SpellbookCombo[] = SPELLBOOK_COMBOS,
): readonly SpellbookCombo[] {
  const usable = ourUsable(state, me);
  if (usable.length === 0) return [];
  const index = combosByCard(combos);
  const seen = new Set<SpellbookCombo>();
  const ready: SpellbookCombo[] = [];
  for (const card of usable) {
    for (const combo of index.get(card.name) ?? []) {
      if (seen.has(combo)) continue;
      seen.add(combo);
      if (combo.cards.every((piece) => pieceReady(usable, piece))) ready.push(combo);
    }
  }
  return ready;
}

/** The zones a piece may be used from: Spellbook's, and the hand beside
 * the battlefield — a piece that starts there may still be cast (Pestermite
 * beside Kiki-Jiki), if the mana is there, which the search finds out — with
 * the command zone, for the commander that is one (Kinnan, Bonder Prodigy and
 * Basalt Monolith), and beside exile, where another puts it from there
 * (Isochron Scepter). */
function pieceZones(piece: SpellbookCombo["cards"][number]): string[] {
  const zones = [...piece.zones].map((z) => ZONE_OF[z]).filter((z): z is string => z !== undefined);
  const cast = zones.includes("battlefield") ? ["hand", "command"] : zones.includes("exile") ? ["hand"] : [];
  return [...zones, ...cast.filter((zone) => !zones.includes(zone))];
}

const piecesByCombo = new WeakMap<SpellbookCombo, readonly ComboPiece[]>();

/** `combo`'s pieces as the evaluation counts them (`combo-worth.ts`): where
 * Spellbook says each starts from. */
export function comboPieces(combo: SpellbookCombo): readonly ComboPiece[] {
  let pieces = piecesByCombo.get(combo);
  if (pieces === undefined) {
    pieces = combo.cards.map((card) => ({
      names: pieceNames(card.name),
      zones: new Set([...card.zones].flatMap((z) => ZONE_OF[z] ?? [])),
    }));
    piecesByCombo.set(combo, pieces);
  }
  return pieces;
}

/** Whether `usable` holds enough of `piece` where it may be used. */
function pieceReady(
  usable: readonly { readonly name: string; readonly zone: string }[],
  piece: SpellbookCombo["cards"][number],
): boolean {
  const zones = pieceZones(piece);
  const names = pieceNames(piece.name);
  return usable.filter((u) => names.includes(u.name) && zones.includes(u.zone)).length >= (piece.quantity ?? 1);
}

/**
 * The decisive combos of `combos` (`isDecisive`) exactly one piece short of
 * ready: each with the piece it waits on. What a tutor of ours should find
 * (`EvalBotController.comboTutor`).
 */
export function oneShort(
  state: GameState,
  me: PlayerId,
  combos: readonly SpellbookCombo[] = SPELLBOOK_COMBOS,
  of: (combo: SpellbookCombo) => boolean = isDecisive,
): readonly { readonly combo: SpellbookCombo; readonly missing: string }[] {
  const usable = ourUsable(state, me);
  const index = combosByCard(combos);
  const seen = new Set<SpellbookCombo>();
  const out: { combo: SpellbookCombo; missing: string }[] = [];
  for (const card of usable) {
    for (const combo of index.get(card.name) ?? []) {
      if (seen.has(combo) || !of(combo)) continue;
      seen.add(combo);
      const waiting = combo.cards.filter((piece) => !pieceReady(usable, piece));
      if (waiting.length === 1 && (waiting[0].quantity ?? 1) === 1) out.push({ combo, missing: waiting[0].name });
    }
  }
  return out.sort((a, b) => b.combo.popularity - a.combo.popularity);
}

/** The names of our cards that are pieces of a decisive combo ready or one
 * piece short: worth more than a card of their cost while they are, so a
 * discard keeps them (`EvalBotController.keepPieces`). */
export function piecesInReach(state: GameState, me: PlayerId, combos: readonly SpellbookCombo[] = SPELLBOOK_COMBOS): Set<string> {
  const out = new Set<string>();
  for (const combo of [...readyCombos(state, me, combos).filter(isDecisive), ...oneShort(state, me, combos).map((c) => c.combo)]) {
    for (const piece of combo.cards) for (const name of pieceNames(piece.name)) out.add(name);
  }
  return out;
}

/**
 * The permanents of each opponent that are pieces of a decisive combo all of
 * whose pieces that opponent has on the battlefield — a win waiting for its
 * player's next priority. `combosOf` gives the combos of a set of card names
 * (the room's whole table, or the bots' decks'), most popular first.
 */
export function assembledThreats(
  state: GameState,
  me: PlayerId,
  combosOf: (names: ReadonlySet<string>) => readonly SpellbookCombo[],
): readonly ObjectId[] {
  const out: ObjectId[] = [];
  for (const player of state.turnOrder) {
    if (player === me || state.players[player]?.hasLost === true) continue;
    const theirs = state.zones.shared.battlefield.filter((id) => state.objects[id]?.controller === player);
    const names = new Set(theirs.map((id) => state.objects[id]!.cardName));
    for (const combo of combosOf(names)) {
      if (!isDecisive(combo)) continue;
      const pieces = new Set(combo.cards.flatMap((c) => pieceNames(c.name)));
      if (!combo.cards.every((c) => isAmong(c.name, names) && c.zones.includes("B"))) continue;
      for (const id of theirs) if (pieces.has(state.objects[id]!.cardName) && !out.includes(id)) out.push(id);
    }
  }
  return out;
}

/** The combos of `combos` all of whose cards are among `names`. */
export function combosAmong(combos: readonly SpellbookCombo[], names: ReadonlySet<string>): SpellbookCombo[] {
  const index = combosByCard(combos);
  const seen = new Set<SpellbookCombo>();
  const out: SpellbookCombo[] = [];
  for (const name of names) {
    for (const combo of index.get(name) ?? []) {
      if (seen.has(combo)) continue;
      seen.add(combo);
      if (combo.cards.every((c) => isAmong(c.name, names))) out.push(combo);
    }
  }
  return out;
}

/** A step of a found line: the action, and the board it was found on. */
export interface ComboStep {
  readonly action: Action;
  readonly key: string;
  /** What it does, by name (`describe`): how a repeat finds its match. */
  readonly what: string;
}

export interface ComboLine {
  readonly combo: SpellbookCombo;
  readonly steps: readonly ComboStep[];
  /** Times the cycle was repeated. */
  readonly repeats: number;
  /** Whether it wins (or puts an opponent out) this turn; else it was kept
   * for the board it leaves (`ComboSearchLimits.value`). */
  readonly wins: boolean;
  /** It makes mana and nothing else: `steps` are the cycle once, the times
   * after it a shortcut alone, and what the mana pays for isn't among them. */
  readonly mana?: true;
  /** Then the mana it makes a time round. */
  readonly made?: readonly ManaUnit[];
  /** Where the repeated cycle sits among `steps`: its first time round
   * begins at `start`, is `length` steps long, and goes round `times` times
   * in all. A bot proposes the times after the first as a shortcut
   * (`docs/plans/loop-shortcuts.md`) rather than playing each. */
  readonly cycle?: { readonly start: number; readonly length: number; readonly times: number };
}

/**
 * The board a step of a line is played on: `boardKey`'s, with the stack, the
 * decision waiting and the size of every token stack — what a loop changes
 * that `boardKey` doesn't see — and without our hand or graveyard: a loop that draws
 * (Yawgmoth, Thran Physician) draws other cards at the real table than on the
 * copy, whose library is dealt, and goes round all the same. With the hand in
 * it the line was dropped at its first draw.
 */
export function comboKey(state: GameState, me: PlayerId): string {
  const stack = state.zones.shared.stack.join(",");
  const awaiting = state.awaiting === null ? "" : `${state.awaiting.kind}:${state.awaiting.player}`;
  const tokens = permanentCount(state, state.zones.shared.battlefield);
  return `${boardKey(state, me, false)}|${stack}|${awaiting}|${tokens}|${state.priority.holder ?? ""}`;
}

export interface ComboSearchLimits {
  /** Most moves simulated, across every combo tried: the search, the
   * repeats and wind-downs (one each), and each win check
   * (`WIN_CHECK_COST`). */
  readonly nodes: number;
  /** Most moves in a line before its cycle closes. */
  readonly depth: number;
  /** Most times a cycle is repeated. */
  readonly repeats: number;
  /**
   * Whether the search's time is up, read before each move as `nodes` is:
   * the bot's clock, when it plays on one (`timeBudgetMs`). A node on a board
   * of 40-60 permanents costs a rollout's state-based checks, and 600 of them
   * took 2.7-13.5 s of a 1 s decision (bot:lag, 2026-11-29). Absent, the
   * nodes alone stop it, so a count-budget game replays.
   */
  readonly expired?: () => boolean;
  /** Each move simulated, with the line before it: for a probe. */
  readonly trace?: (line: readonly string[], move: string, outcome: string) => void;
  /**
   * A loop that wins nothing this turn — infinite Goblins with no haste and
   * nothing to throw them with, infinite mana — is still worth playing when
   * the board it leaves is far ahead of not playing it: `value` scores a
   * state where our turn has been played out (the caller's evaluation), and a
   * line whose best repeat count scores `margin` above passing is kept, a win
   * always preferred. Scored once no combo wins, on `valueNodes` moves of
   * its own. Absent, only a win is kept.
   */
  readonly value?: (state: GameState) => number;
  readonly margin?: number;
  readonly valueNodes?: number;
  /** A loop that makes mana is wanted for what the caller means to buy: the
   * first found, nothing asked of it. */
  readonly wanted?: true;
}

/** The most times a loop that doesn't win is repeated for its board. */
const MAX_VALUE_REPEATS = 64;

/** The most loops that win nothing scored for the board they leave. */
const LOOPS_VALUED = 3;

/** The moves each ready combo is searched for before the next has its turn. */
const SLICE = 60;

/** The most permanents of ours a loop is repeated up to. Krenko with Ashnod's
 * Altar doubles the Goblins each time round — 32 times is four billion, and
 * combat wakes a token stack into one object per token. */
const MAX_LOOP_PERMANENTS = 200;

export const COMBO_SEARCH_LIMITS: ComboSearchLimits = { nodes: 600, depth: 12, repeats: 256 };

/** The most variants of one move's targets and sacrifice tried, the most ways
 * to aim it for each thing it could sacrifice, and the most looked through for
 * the one that repeats a step. */
const MAX_VARIANTS = 8;
const MAX_FILLINGS = 4;
const ALL_VARIANTS = 64;

/** How many more moves a line may have where a piece untaps the rest of the
 * board (`untapsTheRest`). */
const SOURCES_DEEPER = 14;

/** The most answers to a choice of modes tried beside v1's. */
const MAX_MODES = 3;

/** The most of our own spells and abilities a line piles on the stack
 * before letting them resolve. */
const MAX_OWN_ON_STACK = 3;

interface Node {
  readonly game: Game;
  readonly steps: readonly ComboStep[];
  readonly marks: readonly Mark[];
  /** What its moves cost, together (`Move.cost`). */
  readonly cost: number;
  /** Its place in the queue, the least first: {@link promise}. */
  readonly rank: number;
}

/**
 * A move of ours, and what it adds to its line's cost. Letting the stack
 * resolve is free, and so is the answer a question is likeliest to want: a
 * loop goes round one activation at a time. One put on top of our own
 * activation, aimed the wrong way (damage at ourselves) or sacrificing a
 * piece costs more: some combos need it (Dualcaster Mage in answer to
 * Twinflame), and most of what there is to try isn't it.
 */
interface Move {
  readonly action: Action;
  readonly cost: number;
}
const ONTO_THE_STACK = 2;
const NOT_A_PIECE = 2;
const PIECE_PAYS = 2;
const WRONG_WAY = 2;
const GIVES_A_PIECE = 1;

/** A position on a line: its pieces' standing, and what we've gained. */
interface Mark {
  readonly signature: string;
  /** The signature's cards, sorted: what {@link apart} counts. */
  readonly standing: readonly string[];
  /** What the signature leaves out of two positions that go on differently:
   * what the stack is aimed at, and which mana is floating. */
  readonly open: string;
  readonly gains: readonly number[];
  /** Our floating mana. */
  readonly pool: readonly ManaUnit[];
  /** What a cost takes besides that runs out: how many cards our hand,
   * graveyard and library hold, and our energy. */
  readonly runsOut: readonly number[];
  /** Steps taken to reach it. */
  readonly at: number;
}

/** One combo being searched for: the positions still to go on from, and every
 * position reached with the fewest steps it took. */
interface Hunt {
  readonly combo: SpellbookCombo;
  readonly pieces: ReadonlySet<string>;
  readonly open: Node[];
  readonly reached: Map<string, number>;
}

/** A loop that makes mana and nothing else: the line that begins it in the
 * fewest moves, the board after its first time round, and what it `made`. */
interface ManaLoop {
  readonly line: ComboLine;
  readonly state: GameState;
  readonly made: readonly ManaUnit[];
  judged: boolean;
}

/** A loop that closed and won nothing, as it stood the first time round. */
interface Closed {
  readonly hunt: Hunt;
  readonly state: GameState;
  readonly steps: readonly ComboStep[];
  readonly from: number;
}

/** How many cards two standings, each sorted, differ by: one that changed
 * zone is in each of them. */
function apart(a: readonly string[], b: readonly string[]): number {
  let i = 0;
  let j = 0;
  let only = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      only += 1;
      if (a[i]! < b[j]!) i += 1;
      else j += 1;
    }
  }
  return only + (a.length - i) + (b.length - j);
}

/** How far down the queue a position goes: what its line has cost, and how far
 * it is from the nearest position the line has been through, which is what is
 * left to do before a cycle could close. A piece given up for good never
 * comes nearer, so those lines wait. */
const promise = (cost: number, here: Mark, before: readonly Mark[]): number =>
  cost + Math.min(...before.map((m) => apart(m.standing, here.standing)));

/**
 * Searches for a line that wins with one of `combos` from `state`, our
 * priority with nothing on the stack in a main phase of our own turn.
 */
export function findComboLine(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  combos: readonly SpellbookCombo[],
  limits: ComboSearchLimits = COMBO_SEARCH_LIMITS,
): ComboLine | null {
  return searchCombos(state, registry, me, combos, limits).line;
}

export interface ComboSearch {
  /** A line that wins, if one was found. */
  readonly line: ComboLine | null;
  /**
   * Moves of ours that start a loop no one can stop which never wins — every
   * step of its cycle a pass, so no player has a choice to end it — and so
   * draw the game (rule 104.4b): Polyraptor cast beside Marauding Raptor.
   * The window's own search would score the board its rollout stops at, a
   * few hundred Dinosaurs, before the draw comes.
   */
  readonly drawing: readonly Action[];
  /** How many cycles the search closed, won or not. */
  readonly cycles: number;
}

/** `findComboLine`, with the moves it found that only draw the game. */
export function searchCombos(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  combos: readonly SpellbookCombo[],
  limits: ComboSearchLimits = COMBO_SEARCH_LIMITS,
): ComboSearch {
  const drawing: Action[] = [];
  const spend: Spend = { left: limits.nodes, ...(limits.expired !== undefined ? { expired: limits.expired } : {}) };
  const outAtStart = outOf(state);
  const closed: Closed[] = [];
  /** The loops that make mana found so far, by what they do and make. */
  const manaLoops = new Map<string, ManaLoop>();
  /** Those of them tried for a win by the creature they grow. */
  const grown = new Set<string>();
  /** The best board a loop that wins nothing leaves. */
  const found: { best: { readonly line: ComboLine; readonly value: number } | null } = { best: null };
  let cycles = 0;

  const hunts = combos.map((combo): Hunt => {
    // Here every name on the card: the copy a prepared creature's controller
    // casts is called by its back (rule 722.3c), and either face's colours are
    // what the search makes mana of (`colorsWanted`).
    const pieces = new Set(combo.cards.flatMap((c) => [c.name, ...c.name.split(" // ")]));
    cardsByPieces.set(pieces, combo.cards);
    const game = Game.fromSnapshot(state, { registry });
    const here = mark(game.state, registry, me, pieces, 0);
    return { combo, pieces, open: [{ game, steps: [], marks: [here], cost: 0, rank: 0 }], reached: new Map([[positionOf(here), 0]]) };
  });

  /** Every move from `node`, each a position to go on from; the line where
   * one of them wins. */
  const goOn = (hunt: Hunt, node: Node): ComboLine | null => {
    const { combo, pieces } = hunt;
    const tried = new Set<string>();
    const children: Node[] = [];
    for (const { action: move, cost } of movesOf(node.game, registry, me, pieces)) {
      // Two moves that do the same thing to the same names are one: which of
      // three opponents a ping starts with is no different loop.
      const what = describe(node.game.state, move, me);
      if (tried.has(what)) continue;
      tried.add(what);
      if (exhausted(spend)) break;
      spend.left -= 1;
      const next = played(node.game, registry, me, move);
      limits.trace?.(
        node.steps.map((s) => s.what),
        what,
        next === null ? "refused" : next.state.result.over ? "over" : mark(next.state, registry, me, pieces, 0).signature + " " + gainsOf(next.state, registry, me).join(","),
      );
      if (next === null) continue;
      let steps: readonly ComboStep[] = [...node.steps, { action: move, key: comboKey(node.game.state, me), what }];
      if (next.state.result.over) {
        if (next.state.result.winner === me) return { combo, steps, repeats: 0, wins: true };
        if (next.state.result.winner === null && steps[0] !== undefined && steps[0].action.type !== "pass-priority") {
          drawing.push(steps[0].action);
        }
        continue;
      }
      let here = mark(next.state, registry, me, pieces, steps.length);
      let loop = node.marks.find((m) => m.signature === here.signature && gained(m.gains, here.gains));
      // Mana for something used up is a step like any other: an artifact token
      // tapped for Urza, Lord High Artificer was a loop closed each time, and
      // the search spent on those never came to Thopter Foundry's.
      const spends = loop !== undefined && onlySpends(loop, here);
      if (spends) loop = undefined;
      let closes = next;
      if (loop === undefined && !spends) {
        // Started off with mana from our lands, and more than it back: what
        // it is worth shows the next time round, which the loop pays for.
        const begun = node.marks.find((m) => m.signature === here.signature && paidBack(m.gains, here.gains));
        const again = begun === undefined ? null : roundAgain(next, registry, me, pieces, steps.slice(begun.at), spend);
        if (again !== null) {
          const after = mark(again.game.state, registry, me, pieces, steps.length + again.steps.length);
          if (after.signature === here.signature && gained(here.gains, after.gains)) {
            loop = here;
            here = after;
            steps = [...steps, ...again.steps];
            closes = again.game;
          }
        }
      }
      if (loop !== undefined) {
        cycles += 1;
        // The repeats are played on `closes` itself: what it was is kept, for
        // the board the loop leaves if nothing wins.
        const first = closes.state;
        const made = manaMade(loop, here);
        if (made !== null) {
          // The same loop closes again from every move made ahead of it: the
          // fewest are the ones to make, as each may cost what it begins with.
          const kind = [JSON.stringify(poolCounts(made)), ...steps.slice(loop.at).map((s) => s.what).sort()].join(";");
          const known = manaLoops.get(kind);
          // And it goes on round with plenty floating: Basalt Monolith tapped
          // to pay for its own untapping comes round only while the mana it
          // made last time isn't there to pay instead.
          const goesOn = (): boolean => {
            const rich = Game.fromSnapshot(withMana(first, me, made, MANA_TO_SPEND), { registry });
            const again = roundAgain(rich, registry, me, pieces, steps.slice(loop!.at), spend);
            if (again === null) return false;
            const more = poolSize(again.game.state.players[me]?.manaPool ?? []) - poolSize(rich.state.players[me]?.manaPool ?? []);
            return more === poolSize(made) && mark(again.game.state, registry, me, pieces, 0).signature === here.signature;
          };
          if ((known === undefined ? manaLoops.size < LOOPS_VALUED : loop.at < known.line.cycle!.start) && goesOn()) {
            const times = Math.min(MOST_ROUNDS, Math.ceil(plentyOfMana(state, registry, me) / poolSize(made)));
            const line: ComboLine = { combo, steps, repeats: times, wins: false, mana: true, made, cycle: { start: loop.at, length: steps.length - loop.at, times } };
            manaLoops.set(kind, { line, state: first, made, judged: known?.judged === true });
          }
          // One that grows a creature each time (Umbral Mantle on Priest of
          // Titania) may win by the attack, mana or no mana.
          if (grown.has(kind) || powerOf(first, registry, me) <= powerOf(state, registry, me)) continue;
          grown.add(kind);
          const from = toAttackFrom(Game.fromSnapshot(first, { registry }), registry, me, pieces, steps, loop.at, spend);
          const attack = repeatedToWin(from.game, registry, me, pieces, from.steps, from.at, limits.repeats, outAtStart, spend, limits.trace).win;
          if (attack === null) continue;
          const cycle = { start: from.at, length: steps.length - loop.at, times: attack.repeats };
          return { combo, steps: attack.steps, repeats: attack.repeats, wins: true, cycle };
        }
        const line = repeatedToWin(Game.fromSnapshot(first, { registry }), registry, me, pieces, steps, loop.at, limits.repeats, outAtStart, spend, limits.trace).win;
        limits.trace?.([], "CYCLE", line === null ? "no win" : `wins after ${line.repeats} repeats`);
        if (line !== null) {
          const cycle = { start: loop.at, length: steps.length - loop.at, times: line.repeats };
          return { combo, steps: line.steps, repeats: line.repeats, wins: true, cycle };
        }
        closed.push({ hunt, state: first, steps, from: loop.at });
        const begins = steps[0]?.action;
        if (begins !== undefined && begins.type !== "pass-priority" && steps.slice(loop.at).every((s) => s.action.type === "pass-priority")) {
          drawing.push(begins);
        }
        continue;
      }
      // Where the rest of the board makes the mana, a source at a time is a
      // step each, and its first time round only begins once a spell or two
      // has been cast.
      const deepest = limits.depth + (untapsTheRest(registry, pieces) ? SOURCES_DEEPER : 0);
      if ((!spends && node.marks.some((m) => m.signature === here.signature)) || steps.length >= deepest) continue;
      // A piece the payment tapped by itself leaves the same board as one
      // tapped for its mana first, and a loop only while no other mana floats
      // (`goesOn`): the two are kept apart, and the move that says it first.
      const itself = paidWithPiece(node.game.state, next.state, registry, move, pieces);
      const position = `${positionOf(here)}${itself ? "|itself" : ""}`;
      const reached = hunt.reached.get(position);
      if (reached !== undefined && reached <= steps.length) continue;
      hunt.reached.set(position, steps.length);
      const total = node.cost + cost + (itself ? PIECE_PAYS : 0);
      children.push({ game: next, steps, marks: [...node.marks, here], cost: total, rank: promise(total, here, node.marks) });
    }
    // Of two as promising the later goes on first, so a line is followed
    // before the next is begun: the likeliest move last.
    hunt.open.push(...children.reverse());
    return null;
  };

  /** What our turn comes to with no loop: passed out, or our mana spent. */
  let plain: number | null = null;
  const without = (value: (state: GameState) => number): number => {
    if (plain === null) {
      const ends = [passOut(state, registry, me), spendOut(state, registry, me)].filter((end): end is GameState => end !== null);
      plain = ends.length === 0 ? Infinity : Math.max(...ends.map(value));
    }
    return plain;
  };
  const worthIt = (it: { readonly value: number }): boolean => limits.value !== undefined && it.value >= without(limits.value) + (limits.margin ?? 0);

  /**
   * The loops that make mana that are still to be judged, as much of it as
   * we like: one turn played out with plenty floating says what no number of
   * repeats would, and costs one. The line of one that wins with it.
   */
  const judge = (): ComboLine | null => {
    const colors = ({ made }: ManaLoop): string => [...new Set(made.map((unit) => unit.type))].sort().join("");
    const rate = ({ line, made }: ManaLoop): number => poolSize(made) / line.cycle!.length;
    const fewest = [...manaLoops.values()].sort((a, b) => a.line.cycle!.start - b.line.cycle!.start || rate(b) - rate(a));
    for (const loop of fewest) {
      if (loop.judged) continue;
      // Two that make the same mana buy the same.
      const again = [...manaLoops.values()].some((other) => other.judged && colors(other) === colors(loop));
      loop.judged = true;
      if (again) continue;
      spend.left -= WIN_CHECK_COST;
      const end = spendEndless(loop.state, registry, me, timesOver(loop.made, loop.line.repeats), limits.expired);
      const won = wins(end, me, outAtStart);
      const worth = end === null || limits.value === undefined ? -Infinity : limits.value(end);
      limits.trace?.([], "MANA", `${poolSize(loop.made)} a time round, ${loop.line.repeats} times: ${won ? "wins" : `leaves ${worth.toFixed(1)}`}`);
      if (won) return { ...loop.line, wins: true };
      if (end !== null && worth > (found.best?.value ?? -Infinity)) found.best = { line: loop.line, value: worth };
    }
    return null;
  };
  /** Whether one is found that begins from the board as it is. */
  const begins = (): boolean => [...manaLoops.values()].some((loop) => !loop.judged && loop.line.cycle?.start === 0);

  while (!exhausted(spend) && hunts.some((hunt) => hunt.open.length > 0)) {
    for (const hunt of hunts) {
      const stop = spend.left - SLICE;
      while (hunt.open.length > 0 && spend.left > stop && !exhausted(spend) && !begins()) {
        const at = hunt.open.reduce((best, node, i) => (node.rank <= hunt.open[best]!.rank ? i : best), 0);
        const line = goOn(hunt, hunt.open.splice(at, 1)[0]!);
        if (line !== null) return { line, drawing, cycles };
      }
      const [loop] = [...manaLoops.values()].sort((a, b) => a.line.cycle!.start - b.line.cycle!.start);
      if (limits.wanted === true && loop !== undefined) return { line: loop.line, drawing, cycles };
      const line = judge();
      if (line !== null) return { line, drawing, cycles };
    }
    // Mana worth having is taken now, unless something ready wins by itself:
    // what it pays for is looked for again on the board it buys.
    if (found.best !== null && !hunts.some((hunt) => hunt.open.length > 0 && isDecisive(hunt.combo)) && worthIt(found.best)) return { line: found.best.line, drawing, cycles };
  }

  // No win: the best board a loop leaves, if it's far enough ahead of
  // passing (our turn played out from here, as the line's was).
  if (limits.value === undefined) return { line: null, drawing, cycles };
  const value = limits.value;
  const scoring: Spend = { left: limits.valueNodes ?? limits.nodes, ...(limits.expired !== undefined ? { expired: limits.expired } : {}) };
  for (const { hunt, state: first, steps, from } of closed.slice(0, LOOPS_VALUED)) {
    if (exhausted(scoring)) break;
    const left = repeatedToWin(Game.fromSnapshot(first, { registry }), registry, me, hunt.pieces, steps, from, MAX_VALUE_REPEATS, outAtStart, scoring, limits.trace, value).best;
    limits.trace?.([], "CYCLE", left === null ? "leaves nothing" : `leaves ${left.value.toFixed(1)} at ${left.repeats}`);
    if (left === null || left.value <= (found.best?.value ?? -Infinity)) continue;
    const cycle = { start: from, length: steps.length - from, times: left.repeats };
    found.best = { line: { combo: hunt.combo, steps: left.steps, repeats: left.repeats, wins: false, cycle }, value: left.value };
  }
  return { line: found.best !== null && worthIt(found.best) ? found.best.line : null, drawing, cycles };
}

/** `cycle` played once more from `game`, on a copy: the game after it and its
 * steps there; `null` where a step has no match or `spend` runs out. */
function roundAgain(
  game: Game,
  registry: CardRegistry,
  me: PlayerId,
  pieces: ReadonlySet<string>,
  cycle: readonly ComboStep[],
  spend: Spend,
): { readonly game: Game; readonly steps: readonly ComboStep[] } | null {
  let sim = Game.fromSnapshot(game.state, { registry });
  const steps: ComboStep[] = [];
  for (const { what, action } of cycle) {
    if (exhausted(spend)) return null;
    spend.left -= 1;
    const move = matching(sim, registry, me, pieces, what, action);
    if (move === null) return null;
    const key = comboKey(sim.state, me);
    const next = played(sim, registry, me, move, true);
    if (next === null || next.state.result.over) return null;
    steps.push({ action: move, key, what });
    sim = next;
  }
  return { game: sim, steps };
}

/** The mana a loop that makes it is gone round for: enough to go on digging
 * with, and with a card that kills for mana in hand or out (`killsWithMana`)
 * enough for a Walking Ballista for everyone else's life, two mana a point.
 * Every player's device goes round as often. */
export function plentyOfMana(state: GameState, registry: CardRegistry, me: PlayerId): number {
  const held = [...(state.zones.perPlayer[me]?.hand ?? []), ...state.zones.shared.battlefield.filter((id) => state.objects[id]?.controller === me)];
  if (killerAmong(state, registry, held) === undefined) return PLENTY_TO_DIG;
  const life = state.turnOrder.filter((p) => p !== me && state.players[p]?.hasLost !== true).reduce((sum, p) => sum + Math.max(0, state.players[p]?.life ?? 0), 0);
  return Math.max(PLENTY_TO_DIG, 2 * life + 30);
}
const PLENTY_TO_DIG = 60;

/** The most times such a loop goes round, whatever it makes a time. */
const MOST_ROUNDS = 900;

/** Whether from `then` to `now` mana was made and nothing else, for something
 * that runs out (`Mark.runsOut`). */
function onlySpends(then: Mark, now: Mark): boolean {
  const MANA = 3;
  const RESERVE = 6;
  return now.gains.every((n, i) => i === MANA || i >= RESERVE || n === then.gains[i]) && now.runsOut.some((n, i) => n < then.runsOut[i]!);
}

/** What a cycle from `then` to `now` adds to our mana a time round, where it
 * adds mana, takes none of any kind and gains nothing else that repeating it
 * would show; `null` for any other cycle. */
function manaMade(then: Mark, now: Mark): readonly ManaUnit[] | null {
  const MANA = 3;
  const RESERVE = 6;
  if (now.gains.some((n, i) => (i >= RESERVE ? n < then.gains[i]! : i !== MANA && n !== then.gains[i]))) return null;
  // Nor cards or energy, which run out: with Skirge Familiar's "discard a card: add {B}"
  // Sol Ring, Demonic Tutor and the rest of a hand went for a mana each, as a
  // loop (a K'rrik deck, 2026-12-31). Nor what is untapped, tokens and all:
  // under Urza, Lord High Artificer three Thopters tapped were three rounds.
  if (now.runsOut.some((n, i) => n < then.runsOut[i]!)) return null;
  const kinds = new Map<string, { readonly unit: ManaUnit; n: number }>();
  const count = (pool: readonly ManaUnit[], sign: number): void => {
    for (const entry of pool) {
      const unit = singleUnit(entry);
      const kind = JSON.stringify({ ...unit, from: undefined });
      const held = kinds.get(kind) ?? { unit, n: 0 };
      held.n += sign * unitCount(entry);
      kinds.set(kind, held);
    }
  };
  count(now.pool, 1);
  count(then.pool, -1);
  const all = [...kinds.values()];
  if (all.some(({ n }) => n < 0) || all.every(({ n }) => n === 0)) return null;
  return all.filter(({ n }) => n > 0).map(({ unit, n }) => ({ ...unit, count: n }));
}

/**
 * The mana `combo` would make without end on our board were `found`, the card
 * of ours it waits on, with the rest of it: every piece that is a permanent
 * out and untapped, the others in hand, and mana for them floating. `null`
 * where it makes none (Isochron Scepter and Dramatic Reversal with a single
 * mana rock), or a piece is nowhere to be had. `state` is our main phase with
 * nothing on the stack.
 */
export function manaWith(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  combo: SpellbookCombo,
  found: ObjectId,
  expired?: () => boolean,
): readonly ManaUnit[] | null {
  const own = state.zones.perPlayer[me];
  if (own === undefined) return null;
  const objects = { ...state.objects };
  const gone = new Set<ObjectId>();
  const out: ObjectId[] = [];
  const held: ObjectId[] = [];
  const isOurs = (id: ObjectId): boolean => objects[id]?.controller === me;
  // One that is exiled from the hand as another enters has that one cast.
  const exiled = combo.cards.some((card) => card.zones === "E");
  for (const card of combo.cards) {
    const names = pieceNames(card.name);
    const among = (ids: readonly ObjectId[]): ObjectId | undefined => ids.find((id) => !gone.has(id) && names.includes(objects[id]?.cardName ?? ""));
    const there = among(state.zones.shared.battlefield.filter(isOurs));
    if (there !== undefined) {
      objects[there] = { ...objects[there]!, tapped: false, summoningSick: false };
      gone.add(there);
      continue;
    }
    if (card.zones.includes("G") && among(own.graveyard) !== undefined) continue;
    const id = among(own.hand) ?? among(state.zones.shared.command.filter((it) => objects[it]?.owner === me)) ?? among([found]);
    const name = id === undefined ? undefined : objects[id]!.cardName;
    if (id === undefined || name === undefined || !registry.has(name)) return null;
    const { types, subtypes } = registry.get(name);
    const stays = !types.includes("instant") && !types.includes("sorcery") && !subtypes.includes("Aura") && card.zones.includes("B") && !exiled;
    gone.add(id);
    (stays ? out : held).push(id);
    objects[id] = { ...objects[id]!, controller: me, zone: stays ? "battlefield" : "hand", ...(stays ? { tapped: false, summoningSick: false } : {}) };
  }
  const moved = new Set([...out, ...held]);
  const left = (ids: readonly ObjectId[]): ObjectId[] => ids.filter((id) => !moved.has(id));
  // What the cards in hand cost, and a little to begin with: with more there
  // is more to try, and the loop was past the last of the moves.
  const pool: ManaUnit[] = Array.from({ length: TO_BEGIN_WITH }, () => ({ type: "C" }));
  for (const id of held) {
    const cost = parseManaCost(registry.get(objects[id]!.cardName).manaCost);
    for (const type of ["W", "U", "B", "R", "G"] as const) for (let i = 0; i < cost.colored[type]; i += 1) pool.push({ type });
    for (let i = 0; i < cost.generic + cost.colorless; i += 1) pool.push({ type: "C" });
  }
  const { shared, perPlayer } = state.zones;
  const board: GameState = {
    ...state,
    objects,
    players: { ...state.players, [me]: { ...state.players[me]!, manaPool: pool } },
    zones: {
      shared: { ...shared, battlefield: [...shared.battlefield, ...out], command: left(shared.command) },
      perPlayer: { ...perPlayer, [me]: { ...own, hand: [...left(own.hand), ...held], library: left(own.library) } },
    },
  };
  const { line } = searchCombos(board, registry, me, [combo], {
    nodes: MANA_WITH_NODES,
    depth: COMBO_SEARCH_LIMITS.depth,
    repeats: 1,
    wanted: true,
    ...(expired !== undefined ? { expired } : {}),
  });
  return line?.made ?? null;
}

/** The moves looked at for whether a combo a piece short makes mana, and the
 * mana floating beside what its cards in hand cost: what Rings of
 * Brighthearth asks for the first time round. */
const MANA_WITH_NODES = 200;
const TO_BEGIN_WITH = 2;

/** Whether as much of `made` as we like would leave us at least `margin`
 * better off this turn, by `value`, than spending what we have. */
export function manaIsWorth(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  made: readonly ManaUnit[],
  value: (state: GameState) => number,
  margin: number,
  expired?: () => boolean,
): boolean {
  const end = spendEndless(state, registry, me, timesOver(made, Math.ceil(plentyOfMana(state, registry, me) / Math.max(1, poolSize(made)))), expired);
  if (end === null) return false;
  if (end.result.over) return end.result.winner === me;
  const plain = [passOut(state, registry, me), spendOut(state, registry, me)].filter((it): it is GameState => it !== null && !it.result.over);
  return plain.length > 0 && value(end) >= Math.max(...plain.map(value)) + margin;
}

/** `state` with what a loop makes, `made`, floating `times` over. */
function withMana(state: GameState, me: PlayerId, made: readonly ManaUnit[], times: number): GameState {
  const player = state.players[me];
  if (player === undefined) return state;
  return { ...state, players: { ...state.players, [me]: { ...player, manaPool: [...player.manaPool, ...timesOver(made, times)] } } };
}

/** What a loop makes, `made`, `times` over. */
const timesOver = (made: readonly ManaUnit[], times: number): readonly ManaUnit[] => made.map((unit) => ({ ...unit, count: unitCount(unit) * times }));

/** Whether `end` — a line's state with our turn played on from it (our
 * attack as v1's) — is won for `me`: the game over with us its winner, or
 * more opponents out than when the line began. */
function wins(end: GameState | null, me: PlayerId, outAtStart: number): end is GameState {
  if (end === null) return false;
  if (end.result.over) return end.result.winner === me;
  return outOf(end) > outAtStart && end.players[me]?.hasLost !== true;
}

/** How many players are out of `state`'s game. */
const outOf = (state: GameState): number => state.turnOrder.filter((p) => state.players[p]?.hasLost === true).length;

/** How many more doublings a loop that has put a player out is given to put
 * out another: the next may have more life, or blockers. */
const DOUBLINGS_FOR_MORE = 2;

/** What a repeat may spend: simulated moves, counted down, and the clock
 * when there is one (`ComboSearchLimits.expired`). */
interface Spend {
  left: number;
  readonly expired?: () => boolean;
}

/** Whether `spend` is used up: its moves, or its time. */
const exhausted = (spend: Spend): boolean => spend.left <= 0 || spend.expired?.() === true;

/** A simulated move's cost in `Spend`, and a win check's: the rest of the
 * turn played out, combat and all. */
const WIN_CHECK_COST = 8;

/** The floating mana of a loop that is worth playing a turn out with. */
const MANA_TO_SPEND = 12;

/**
 * The cycle `steps[from..]` repeated on `game` until it wins: checked after
 * 1, 2, 4, 8… goes round (and once the game is over), each check winding the
 * loop down first (`woundDown`) on a copy, so the line ends the turn it was
 * found in with nothing of the loop left asking. `null` when no count up to
 * `max` wins, a step finds nothing that does what it did, or `spend` runs
 * out.
 *
 * **It goes on past the first opponent out, until the table is**: a count that
 * puts one out is kept, and the loop doubled on for as long as that puts out
 * more ({@link DOUBLINGS_FOR_MORE}). It stopped at the first, and the bot asks
 * for a line once a turn: Deadpool's Dualcaster Mage made sixteen hasty copies
 * of itself, killed one player of three, and lost the game it had won (an
 * EDHREC average deck, 2026-12-16).
 */
function repeatedToWin(
  game: Game,
  registry: CardRegistry,
  me: PlayerId,
  pieces: ReadonlySet<string>,
  steps: readonly ComboStep[],
  from: number,
  max: number,
  outAtStart: number,
  spend: Spend,
  trace?: ComboSearchLimits["trace"],
  value?: (state: GameState) => number,
): Repeated {
  const cycle = steps.slice(from);
  const cycleWhat = new Set(cycle.map((s) => s.what));
  trace?.(steps.slice(0, from).map((s) => s.what), "CHECK", `cycle: ${cycle.map((s) => s.what).join(" > ")}`);
  const all = [...steps];
  let current = game;
  let before = cycle.map((s) => s.action);
  let checkAt = 1;
  /** What we had gained the last time round. */
  let came: string | null = null;
  let best: Repeated["best"] = null;
  /** The count that has put the most opponents out, and the checks since. */
  let won: (NonNullable<Repeated["win"]> & { readonly out: number }) | null = null;
  let since = 0;
  const none = (): Repeated => ({ win: won, best });
  for (let repeats = 1; repeats <= max; repeats += 1) {
    // Enough of it: checked once more, and no further.
    const capped =
      permanentCount(current.state, current.state.zones.shared.battlefield.filter((id) => current.state.objects[id]?.controller === me)) >
      MAX_LOOP_PERMANENTS;
    if (capped) checkAt = repeats;
    if (repeats === checkAt || current.state.result.over) {
      checkAt *= 2;
      const down = woundDown(current, registry, me, pieces, cycleWhat, spend, (m) => trace?.([], "CHECK", m));
      if (down !== null) {
        spend.left -= WIN_CHECK_COST;
        const end = down.game.state.result.over ? down.game.state : passOut(down.game.state, registry, me);
        if (wins(end, me, outAtStart)) {
          const win = { steps: [...all, ...down.steps], repeats, out: outOf(end) };
          if (end.result.over) return { win, best };
          if (won === null || win.out > won.out) {
            won = win;
            since = 0;
          }
        }
        if (won !== null && (since += 1) > DOUBLINGS_FOR_MORE) return none();
        if (value !== undefined && end !== null && !end.result.over && repeats <= MAX_VALUE_REPEATS) {
          // What the loop made may be mana, gone with the phase: spent, where
          // it has made enough to be worth asking.
          const mana = poolSize(down.game.state.players[me]?.manaPool ?? []) >= MANA_TO_SPEND;
          const spent = mana ? spendOut(down.game.state, registry, me) : null;
          const scored = Math.max(value(end), spent === null ? -Infinity : value(spent));
          // Stop once another doubling adds little.
          const flat = best !== null && scored <= best.value + Math.abs(best.value) * 0.02;
          if (best === null || scored > best.value) best = { steps: [...all, ...down.steps], repeats, value: scored };
          if (flat && !(mana && repeats < MAX_VALUE_REPEATS)) return none();
        }
      }
      trace?.([], "CHECK", `${repeats}: ${down === null ? "no wind-down" : "not won"}, ${spend.left} left, gains ${gainsOf(current.state, registry, me).join(",")}`);
      if (current.state.result.over || exhausted(spend) || capped) return none();
    }
    let sim = current;
    const taken: ComboStep[] = [];
    const now: Action[] = [];
    for (const [i, step] of cycle.entries()) {
      if (exhausted(spend)) return none();
      spend.left -= 1;
      const move = matching(sim, registry, me, pieces, step.what, before[i]);
      if (move === null) trace?.([], "CHECK", `no match for ${step.what}`);
      if (move === null) break;
      const key = comboKey(sim.state, me);
      // On `sim` itself: the game at a repeat is the loop's alone (the
      // search hands it over, and each repeat's is the last one's), and a
      // copy a step was 18% of a search's time (bot:lag, 2026-11-29). A
      // refused step ends the repeats, so what it left isn't read.
      const next = played(sim, registry, me, move, true);
      if (next === null) break;
      taken.push({ action: move, key, what: step.what });
      now.push(move);
      sim = next;
      if (sim.state.result.over) break;
    }
    if (taken.length < cycle.length && !sim.state.result.over) return none();
    // Round again and nothing to show for it: what closed the cycle came the
    // once (the change from a Mana Vault tapped for less than it makes).
    const gains = sim.state.result.over ? null : gainsOf(sim.state, registry, me, pieces).join();
    if (gains !== null && gains === came) return none();
    came = gains;
    all.push(...taken);
    current = sim;
    before = now;
  }
  return none();
}

/**
 * `game`, where the cycle of `steps` from `at` has closed, gone on with to
 * where in it nothing is on the stack and none of the pieces is tapped, with
 * the steps to there: what grew can attack once the loop is let go. Valley
 * Floodcaller's with Retraction Helix closed first with its own ability on
 * the stack, and it tapped for it.
 */
function toAttackFrom(
  game: Game,
  registry: CardRegistry,
  me: PlayerId,
  pieces: ReadonlySet<string>,
  steps: readonly ComboStep[],
  at: number,
  spend: Spend,
): { readonly game: Game; readonly steps: readonly ComboStep[]; readonly at: number } {
  const stands = ({ state }: Game): boolean =>
    state.awaiting === null &&
    state.zones.shared.stack.length === 0 &&
    state.zones.shared.battlefield.every((id) => {
      const object = state.objects[id];
      return object?.controller !== me || !object.tapped || !pieces.has(object.cardName) || !computeCharacteristics(state, registry, id).types.includes("creature");
    });
  let on: { readonly game: Game; readonly steps: readonly ComboStep[]; readonly at: number } = { game, steps, at };
  while (!stands(on.game) && on.at < steps.length) {
    const next = roundAgain(on.game, registry, me, pieces, [steps[on.at]!], spend);
    if (next === null) break;
    on = { game: next.game, steps: [...on.steps, ...next.steps], at: on.at + 1 };
  }
  return stands(on.game) ? on : { game, steps, at };
}

/** A cycle repeated: the count that wins, and (when scoring) the best
 * scoring count of those that don't. */
interface Repeated {
  readonly win: { readonly steps: readonly ComboStep[]; readonly repeats: number } | null;
  readonly best: { readonly steps: readonly ComboStep[]; readonly repeats: number; readonly value: number } | null;
}

/** The most moves a loop's wind-down takes. */
const WIND_DOWN_STEPS = 40;

/**
 * The loop on `game` let go: what's on the stack resolved, each target a
 * piece asks for answered with something the cycle never chose — so a
 * Dualcaster Mage's last copy of Twinflame copies the Goblin rather than
 * going round again (an answer naming no piece first, then one the cycle
 * never gave) — and any other question as v1 answers it. `null` when
 * that doesn't settle within `WIND_DOWN_STEPS`.
 */
function woundDown(
  game: Game,
  registry: CardRegistry,
  me: PlayerId,
  pieces: ReadonlySet<string>,
  cycle: ReadonlySet<string>,
  spend: Spend,
  windTrace?: (message: string) => void,
): { readonly game: Game; readonly steps: readonly ComboStep[] } | null {
  let sim = game;
  const steps: ComboStep[] = [];
  for (let i = 0; i < WIND_DOWN_STEPS; i += 1) {
    const state = sim.state;
    if (state.result.over || (state.zones.shared.stack.length === 0 && state.awaiting === null)) return { game: sim, steps };
    let move: Action | null = null;
    if (state.awaiting !== null) {
      const answers = movesOf(sim, registry, me, pieces, true).map((m) => m.action);
      const namesPiece = (a: Action): boolean =>
        idsOf(a).some((id) => {
          const name = state.objects[id]?.cardName;
          return name !== undefined && pieces.has(name);
        });
      const goesRound = (a: Action): boolean => cycle.has(describe(state, a, me));
      move =
        state.awaiting.kind === "choose-modes"
          ? (answers.find((a) => !goesRound(a)) ?? answers[0] ?? null)
          : (answers.find((a) => !namesPiece(a)) ?? answers.find((a) => !goesRound(a)) ?? answers[0] ?? null);
    } else if (state.priority.holder === me) {
      move = { type: "pass-priority", player: me };
    }
    if (move === null) windTrace?.(`wind-down: no move (awaiting ${state.awaiting?.kind ?? "-"} for ${state.awaiting?.player ?? "-"}, holder ${state.priority.holder}, stack ${state.zones.shared.stack.length})`);
    if (move === null || exhausted(spend)) return null;
    spend.left -= 1;
    const next = played(sim, registry, me, move);
    if (next === null) windTrace?.(`wind-down refused ${describe(state, move, me)} (awaiting ${state.awaiting?.kind ?? "-"}, holder ${state.priority.holder})`);
    if (next === null) return null;
    steps.push({ action: move, key: comboKey(state, me), what: describe(state, move, me) });
    sim = next;
  }
  return null;
}

/** The move on `game` that does what `want` says: the same kind, card
 * and ability, at the same things by name — the very objects `last` named
 * where they're still there, else the newest of each name. */
function matching(
  game: Game,
  registry: CardRegistry,
  me: PlayerId,
  pieces: ReadonlySet<string>,
  want: string,
  last: Action,
): Action | null {
  let best: Action | null = null;
  let bestScore = -1;
  for (const { action: move } of movesOf(game, registry, me, pieces, true)) {
    if (describe(game.state, move, me) !== want) continue;
    const score = sharedIds(move, last);
    if (score > bestScore) {
      best = move;
      bestScore = score;
    }
  }
  return best;
}

/** How many of `a`'s object ids `b` names too. */
function sharedIds(a: Action, b: Action): number {
  const mine = new Set(idsOf(a));
  return idsOf(b).filter((id) => mine.has(id)).length;
}

/** The objects an action names: its card, source, sacrifice and targets. */
function idsOf(action: Action): ObjectId[] {
  const out: ObjectId[] = [];
  const a = action as { card?: ObjectId; source?: ObjectId; sacrifice?: ObjectId; targets?: readonly (TargetRef | null)[] };
  if (a.card !== undefined) out.push(a.card);
  if (a.source !== undefined) out.push(a.source);
  if (a.sacrifice !== undefined) out.push(a.sacrifice);
  for (const t of a.targets ?? []) if (t !== null && t.kind === "object") out.push(t.object);
  return out;
}

/** An object as a line remembers it: its name, and whether a token. */
function nameOf(state: GameState, id: ObjectId | undefined): string {
  if (id === undefined) return "";
  const object = state.objects[id];
  if (object === undefined) return `?${id}`;
  return `${object.isToken ? "t:" : ""}${object.cardName}`;
}

/** What an action does, by names rather than ids, on the board it is made
 * on. */
function describe(state: GameState, action: Action, me: PlayerId): string {
  const a = action as {
    type: string;
    card?: ObjectId;
    source?: ObjectId;
    abilityIndex?: number;
    sacrifice?: ObjectId;
    targets?: readonly (TargetRef | null)[];
    modes?: readonly number[];
    manaColors?: readonly string[];
  };
  const targets = (a.targets ?? []).map((t) =>
    t === null ? "-" : t.kind === "object" ? nameOf(state, t.object) : t.player === me ? "p:me" : "p:them",
  );
  return [a.type, nameOf(state, a.card), nameOf(state, a.source), a.abilityIndex ?? "", nameOf(state, a.sacrifice), targets.join("+"), ...(a.modes !== undefined ? [a.modes.join("+")] : []), ...(a.manaColors !== undefined ? [a.manaColors.join("")] : [])].join("|");
}

/** `action` played on a copy of `game` (`inPlace`: on `game` itself, for a
 * caller that holds the only reference), the opponents passing, until we
 * hold priority again or answer a decision; `null` if the engine refused it,
 * the turn moved on, or the game ran away. */
function played(game: Game, registry: CardRegistry, me: PlayerId, action: Action, inPlace = false): Game | null {
  return rollout(() => {
    const sim = inPlace ? game : Game.fromSnapshot(game.state, { registry });
    const turn = sim.state.turn.number;
    const step = sim.state.turn.step;
    sim.dispatch(action);
    let ticks = 0;
    sim.advanceUntil((s) => (ticks += 1) > 500 || s.priority.holder === me || s.awaiting?.player === me);
    if (ticks > 500 || sim.state.turn.number !== turn || sim.state.turn.step !== step) {
      return sim.state.result.over ? sim : null;
    }
    return sim;
  });
}

/** Our moves on `game` that use a piece: a decision's answers, or, at our
 * priority, the casts and activations of a piece (a sacrifice of one, a
 * target that is one) and, with something on the stack, letting it resolve.
 * `all`: every answer to a decision, for matching a step by what it did. */
function movesOf(game: Game, registry: CardRegistry, me: PlayerId, pieces: ReadonlySet<string>, all = false): Move[] {
  const state = game.state;
  const isPiece = (id: ObjectId | undefined): boolean => {
    const object = id === undefined ? undefined : state.objects[id];
    return object !== undefined && pieces.has(object.cardName);
  };
  const awaiting = state.awaiting;
  if (awaiting !== null) {
    if (awaiting.player !== me) return [];
    if (awaiting.kind === "choose-targets") {
      const options = (awaiting as { options: readonly (readonly TargetRef[])[] }).options;
      return targetFillings(state, options, pendingTargetPolarities(state, registry), me, all, isPiece).map(({ targets, wrong }, i) => ({
        action: { type: "choose-targets", player: me, targets } as Action,
        cost: (i === 0 ? 0 : 1) + WRONG_WAY * wrong,
      }));
    }
    // A piece on offer is what the question is there for: Isochron Scepter's
    // imprint, Dramatic Reversal in hand.
    if (awaiting.kind === "choose-from-zone" && awaiting.min <= 1 && awaiting.max >= 1) {
      const offered = awaiting.eligible.filter(isPiece).slice(0, MAX_MODES);
      if (offered.length > 0) return offered.map((id, i) => ({ action: { type: "choose-from-zone", player: me, chosen: [id] }, cost: i === 0 ? 0 : 1 }));
    }
    // Any other question: answered as v1 answers it, polarity and all. A mode
    // or a "you may" is asked the other ways too, v1's first: it turns down
    // the {4} Nim Deathmantle brings a creature back for.
    const usual = new HeuristicBotController(me, registry).act(game.controllerView(me));
    if (awaiting.kind !== "choose-modes" || usual.type !== "choose-modes") return [{ action: usual, cost: 0 }];
    const picks: number[][] = awaiting.minModes === 0 || awaiting.orNone === true ? [[]] : [];
    if (awaiting.minModes <= 1) awaiting.modes.forEach((_, i) => picks.push([i]));
    const others = picks.filter((modes) => modes.join() !== usual.modes.join()).slice(0, MAX_MODES);
    return [usual, ...others.map((modes): Action => ({ type: "choose-modes", player: me, modes }))].map((action, i) => ({ action, cost: i === 0 ? 0 : 1 }));
  }
  if (state.priority.holder !== me) return [];
  // Letting the top resolve comes first: a loop goes round one resolution
  // at a time, and a pile of our own activations on the stack is a line
  // that waits. With `MAX_OWN_ON_STACK` of ours up, it's the only move.
  const out: Move[] = [];
  const stacked = state.zones.shared.stack.length;
  if (stacked > 0) out.push({ action: { type: "pass-priority", player: me }, cost: 0 });
  const ours = state.zones.shared.stack.filter((id) => state.objects[id]?.controller === me).length;
  if (ours >= MAX_OWN_ON_STACK && !all) return out;
  const wanted = all ? null : colorsWanted(registry, pieces);
  const untapped = untapsTheRest(registry, pieces) && (all || inPlace(state, me, pieces));
  const spares: { readonly action: Action; readonly makes: number }[] = [];
  for (const legal of game.legalActions(me)) {
    if (legal.kind !== "cast-spell" && legal.kind !== "activate-ability") continue;
    // "One mana of any color" is offered a colour at a time: those something
    // of the combo's is paid with, or the first.
    const makes = legal.kind === "activate-ability" ? legal.manaColors : undefined;
    if (wanted !== null && makes !== undefined && !makes.every((c) => (wanted.size === 0 ? c === "W" || c === "C" : wanted.has(c) || c === "C"))) continue;
    const base = candidateActions(legal, me)[0];
    if (base === undefined) continue;
    // The mana of the rest of the board, where a piece untaps it all: a
    // source at a time in the order they lie, any order coming to the same.
    if (untapped && legal.kind === "activate-ability" && legal.manaAbility === true && !isPiece(legal.source)) {
      const isLand = registry.has(legal.cardName) && registry.get(legal.cardName).types.includes("land");
      const tapsPiece = state.zones.shared.battlefield.some((id) => isPiece(id) && JSON.stringify(base).includes(`"${id}"`));
      if (!isLand && !tapsPiece) spares.push({ action: base, makes: ownTap(registry, legal) });
      continue;
    }
    for (const { action, cost } of variants(state, registry, legal, base, me, isPiece, all)) {
      if (!idsOf(action).some(isPiece)) continue;
      const thrown = action.type === "cast-spell" && startsInExile(pieces, state.objects[action.card]?.cardName) ? GIVES_A_PIECE * 2 : 0;
      // Mana made over our own activation doesn't use the stack: the loop of
      // Rings of Brighthearth is there, between the copy and what it copied.
      const over = ours > 0 && !(legal.kind === "activate-ability" && legal.manaAbility === true);
      // Nor is another card, aimed at a piece, what Spellbook says goes round:
      // Voltaic Key at Basalt Monolith was half of all there was to try.
      const outside = !isPiece(legal.kind === "activate-ability" ? legal.source : legal.card);
      out.push({ action, cost: 1 + cost + thrown + (over ? ONTO_THE_STACK : 0) + (outside ? NOT_A_PIECE : 0) });
    }
  }
  // The most mana a tap first: Sol Ring for its two, before Urza, Lord High
  // Artificer taps it for one.
  spares.sort((a, b) => b.makes - a.makes);
  for (const { action } of all ? spares : spares.slice(0, 1)) out.push({ action, cost: 0 });
  return out;
}

/** Whether the mana for `move` came of a piece the payment tapped by itself. */
function paidWithPiece(before: GameState, after: GameState, registry: CardRegistry, move: Action, pieces: ReadonlySet<string>): boolean {
  if (move.type !== "cast-spell" && move.type !== "activate-ability") return false;
  return after.zones.shared.battlefield.some((id) => {
    const object = after.objects[id];
    if (object?.tapped !== true || before.objects[id]?.tapped !== false || !pieces.has(object.cardName)) return false;
    // Its own {T} in the cost is no payment.
    const taps = move.type === "activate-ability" && move.source === id && registry.has(object.cardName) && registry.get(object.cardName).activated[move.abilityIndex]?.cost.tap === true;
    return !taps;
  });
}

/** The mana `legal` makes by tapping its own source, the least 1; none where
 * it taps something else. */
function ownTap(registry: CardRegistry, legal: Extract<LegalAction, { kind: "activate-ability" }>): number {
  const ability = registry.has(legal.cardName) ? registry.get(legal.cardName).activated[legal.abilityIndex] : undefined;
  if (ability?.cost.tap !== true) return 0;
  const { mana } = (ability.effect ?? {}) as { readonly mana?: unknown };
  return typeof mana === "string" ? Math.max(1, mana.length) : 1;
}

/** Each combo's cards by its pieces' names, for where they start from. */
const cardsByPieces = new WeakMap<ReadonlySet<string>, SpellbookCombo["cards"]>();

/** Whether `name` is a piece that does its part from exile alone. */
const startsInExile = (pieces: ReadonlySet<string>, name: string | undefined): boolean =>
  name !== undefined && (cardsByPieces.get(pieces) ?? []).some((card) => card.zones === "E" && pieceNames(card.name).includes(name));

/** Whether every piece stands where Spellbook says it starts from. */
function inPlace(state: GameState, me: PlayerId, pieces: ReadonlySet<string>): boolean {
  const usable = ourUsable(state, me);
  return (cardsByPieces.get(pieces) ?? []).every((card) => {
    const zones = [...card.zones].map((z) => ZONE_OF[z]);
    return usable.some((it) => pieceNames(card.name).includes(it.name) && zones.includes(it.zone));
  });
}

const untapsByPieces = new WeakMap<ReadonlySet<string>, boolean>();

/** Whether a combo's pieces untap permanents that aren't among them: every
 * nonland permanent of ours (Dramatic Reversal, Paradox Engine), every
 * creature (Intruder Alarm). Not those of a type or two, itself among them
 * (Valley Floodcaller): with Retraction Helix and Sol Ring it was the rest of
 * the board that the search spent itself on. */
function untapsTheRest(registry: CardRegistry, pieces: ReadonlySet<string>): boolean {
  let found = untapsByPieces.get(pieces);
  if (found === undefined) {
    found = [...pieces].some((name) => {
      if (!registry.has(name)) return false;
      const { effect, activated, triggered } = registry.get(name);
      const untaps = (part: unknown): boolean => {
        if (part === null || typeof part !== "object") return false;
        const { kind, filter } = part as { readonly kind?: unknown; readonly filter?: unknown };
        if (kind === "untap-all") return !JSON.stringify(filter ?? null).includes("ubtype");
        return Object.values(part).some(untaps);
      };
      return untaps([effect, activated, triggered]);
    });
    untapsByPieces.set(pieces, found);
  }
  return found;
}

const colorsByPieces = new WeakMap<ReadonlySet<string>, ReadonlySet<string>>();

/** The colours in anything a combo's pieces cost or ask to be paid: their
 * mana costs, their abilities', a "you may pay {B}". */
function colorsWanted(registry: CardRegistry, pieces: ReadonlySet<string>): ReadonlySet<string> {
  let found = colorsByPieces.get(pieces);
  if (found === undefined) {
    const colors = new Set<string>();
    for (const name of pieces) {
      if (!registry.has(name)) continue;
      const { manaCost, activated, triggered, additionalCost } = registry.get(name);
      const text = JSON.stringify([manaCost, activated, triggered, additionalCost]);
      for (const [, symbol] of text.matchAll(/\{([^{}]+)\}/g)) for (const c of symbol!) if ("WUBRG".includes(c)) colors.add(c);
    }
    found = colors;
    colorsByPieces.set(pieces, found);
  }
  return found;
}

/** `base` with each distinct sacrifice and target filling `legal` offers, by
 * name: the likeliest first, and how much less likely each other is. */
function variants(
  state: GameState,
  registry: CardRegistry,
  legal: Extract<LegalAction, { kind: "cast-spell" | "activate-ability" }>,
  base: Action,
  me: PlayerId,
  isPiece: (id: ObjectId | undefined) => boolean,
  all: boolean,
): Move[] {
  const l = legal as {
    sacrifice?: { readonly choices: readonly ObjectId[] };
    targetOptions?: readonly (readonly TargetRef[])[];
  };
  const sacrifices: (ObjectId | undefined)[] =
    l.sacrifice !== undefined && l.sacrifice.choices.length > 0 ? distinctByName(state, l.sacrifice.choices, isPiece, "fodder") : [undefined];
  const fillings =
    l.targetOptions !== undefined && l.targetOptions.length > 0
      ? targetFillings(state, l.targetOptions, offerPolarities(registry, legal), me, all, isPiece)
      : [undefined];
  const out: Move[] = [];
  for (const sacrifice of sacrifices) {
    for (const filling of all ? fillings : fillings.slice(0, MAX_FILLINGS)) {
      if (out.length >= (all ? ALL_VARIANTS : MAX_VARIANTS)) return out;
      out.push({
        action: {
          ...base,
          ...(sacrifice !== undefined ? { sacrifice } : {}),
          ...(filling !== undefined ? { targets: filling.targets } : {}),
        } as Action,
        cost: (sacrifice !== undefined && isPiece(sacrifice) ? GIVES_A_PIECE : 0) + WRONG_WAY * (filling?.wrong ?? 0),
      });
    }
  }
  return out;
}

/** One id of each name among `ids`, the newest of each: pieces first for a
 * target, and for a sacrifice (`"fodder"`) tokens first and pieces last. */
function distinctByName(
  state: GameState,
  ids: readonly ObjectId[],
  isPiece: (id: ObjectId | undefined) => boolean,
  prefer: "pieces" | "fodder",
): ObjectId[] {
  const newest = new Map<string, ObjectId>();
  for (const id of ids) {
    const name = nameOf(state, id);
    const held = newest.get(name);
    if (held === undefined || idNumber(id) > idNumber(held)) newest.set(name, id);
  }
  const rank = (id: ObjectId): number =>
    prefer === "pieces" ? (isPiece(id) ? 0 : 1) : isPiece(id) ? 2 : state.objects[id]?.isToken === true ? 0 : 1;
  return [...newest.values()].sort((a, b) => rank(a) - rank(b) || idNumber(b) - idNumber(a));
}

const idNumber = (id: ObjectId): number => Number(/(\d+)$/.exec(id)?.[1] ?? 0);

/** A way to fill a spell's or ability's target slots, and how many of them it
 * aims the wrong way. */
interface Filling {
  readonly targets: (TargetRef | null)[];
  readonly wrong: number;
}

/** The fillings of each target slot by distinct name (the newest object of
 * each; each player, the opponents as one unless `all`), the likeliest first
 * by what the slot does to its target (`polarities`). */
function targetFillings(
  state: GameState,
  options: readonly (readonly TargetRef[])[],
  polarities: readonly Polarity[] | null,
  me: PlayerId,
  all: boolean,
  isPiece: (id: ObjectId | undefined) => boolean,
): Filling[] {
  const life = (t: { readonly player: PlayerId }): number => state.players[t.player]?.life ?? 0;
  const perSlot = options.map((slot, i) => {
    const leans = polarities?.[i] ?? "either";
    const objects = slot.filter((t): t is Extract<TargetRef, { kind: "object" }> => t.kind === "object");
    const kept = distinctByName(state, objects.map((t) => t.object), isPiece, "pieces");
    const asRef = (object: ObjectId): TargetRef => ({ kind: "object", object });
    const players = slot.filter((t): t is Extract<TargetRef, { kind: "player" }> => t.kind === "player");
    // The one nearest to out stands for them all: a loop's damage goes to
    // them first, and to the next once they are.
    const opponents = players.filter((t) => t.player !== me).sort((a, b) => life(a) - life(b));
    const isOurs = (ref: TargetRef): boolean => (ref.kind === "player" ? ref.player === me : state.objects[ref.object]?.controller === me);
    const ours = [...kept.filter(isPiece), ...kept.filter((id) => !isPiece(id))].map(asRef);
    // A piece first (what Kiki-Jiki copies, what a copy of Twinflame
    // retargets to), then an opponent (where a loop's damage goes), then
    // anything else, and our own seat last.
    const inOrder: TargetRef[] = [
      ...ours.filter((ref) => ref.kind === "object" && isPiece(ref.object)),
      ...(all ? opponents : opponents.slice(0, 1)),
      ...ours.filter((ref) => ref.kind === "object" && !isPiece(ref.object)),
      ...players.filter((t) => t.player === me),
    ];
    const wrong = (ref: TargetRef): number => ((leans === "harm" && isOurs(ref)) || (leans === "help" && !isOurs(ref)) ? 1 : 0);
    return inOrder.map((ref) => ({ ref, wrong: wrong(ref) })).sort((a, b) => a.wrong - b.wrong);
  });
  const cap = all ? ALL_VARIANTS : MAX_VARIANTS;
  let out: Filling[] = [{ targets: [], wrong: 0 }];
  for (const slot of perSlot) {
    const choices = slot.length > 0 ? slot : [{ ref: null, wrong: 0 }];
    const next: Filling[] = [];
    for (const partial of out) {
      for (const choice of choices) {
        if (next.length < cap) next.push({ targets: [...partial.targets, choice.ref], wrong: partial.wrong + choice.wrong });
      }
    }
    out = next;
  }
  return out;
}

/** A position's mark: the pieces' standing (non-token pieces by zone and
 * tapped, our other non-token permanents by name, the stack and the question
 * waiting by name) and the gains. */
function mark(state: GameState, registry: CardRegistry, me: PlayerId, pieces: ReadonlySet<string>, at: number): Mark {
  const standing: string[] = [];
  for (const card of ourUsable(state, me)) {
    if (!pieces.has(card.name)) continue;
    const object = state.objects[card.id];
    const damage = object?.damageMarked ?? 0;
    standing.push(`${card.name}@${card.zone}${object?.tapped === true ? "T" : ""}${object?.attachedTo != null ? "+" : ""}${damage > 0 ? `d${damage}` : ""}`);
  }
  // Our other cards on the battlefield count too: a cycle that sacrifices
  // the one Raging Goblin Kiki-Jiki copies goes round once. Tapped or not,
  // where a piece untaps them: that is what goes round.
  const untapped = untapsTheRest(registry, pieces);
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object !== undefined && object.controller === me && !object.isToken && !pieces.has(object.cardName)) {
      const isLand = registry.has(object.cardName) && registry.get(object.cardName).types.includes("land");
      standing.push(untapped && object.tapped && !isLand ? `${object.cardName}T` : object.cardName);
    }
  }
  standing.sort();
  const stack = state.zones.shared.stack.map((id) => state.objects[id]?.cardName ?? "?").join(",");
  const awaiting = state.awaiting === null ? "" : state.awaiting.kind;
  return {
    signature: `${standing.join(";")}|${stack}|${awaiting}`,
    standing,
    runsOut: [
      state.zones.perPlayer[me]?.hand.length ?? 0,
      state.zones.perPlayer[me]?.graveyard.length ?? 0,
      state.zones.perPlayer[me]?.library.length ?? 0,
      state.players[me]?.energy ?? 0,
      permanentCount(state, state.zones.shared.battlefield.filter((id) => {
        const object = state.objects[id];
        return object?.controller === me && !object.tapped && !pieces.has(object.cardName);
      })),
    ],
    open: `${state.zones.shared.stack.map((id) => aimOf(state, id)).join()}/${(state.players[me]?.manaPool ?? []).map((unit) => `${unit.type}${unit.count ?? 1}`).sort().join("")}`,
    gains: gainsOf(state, registry, me, pieces),
    pool: state.players[me]?.manaPool ?? [],
    at,
  };
}

/** A position as the search remembers having been there: its standing with
 * what had been gained by then. */
const positionOf = (here: Mark): string => `${here.signature}|${here.gains.join()}|${here.open}`;

/** Which of its card's abilities one on the stack is, and what it or a spell
 * there is aimed at, by name. Freed from the Real's two, "tap" and "untap
 * enchanted creature", were one position by the card alone, and the second
 * was never gone on from. */
function aimOf(state: GameState, id: ObjectId): string {
  const object = state.objects[id];
  const targets = object?.targets ?? [];
  const aims = targets.map((t) => (t === undefined ? "-" : t.kind === "object" ? nameOf(state, t.object) : t.player)).join("+");
  return `${object?.abilityIndex ?? ""}:${aims}`;
}

/** What a loop may gain, each higher when better: the opponents' life and
 * library (negated), our permanents, floating mana, counters, life — and
 * last what a loop may not spend, our untapped permanents that aren't pieces
 * (a cycle that taps a land for its mana runs out). An untapped token that
 * makes mana (a Treasure) is there with them, not among the permanents: the
 * payer taps a Swamp before it spends the Treasure the loop just made, and
 * that cycle goes round as well as the one that spends the Treasure
 * (Gravecrawler, Warren Soultrader and Blood Artist: no loop was seen while
 * there was a land untapped). */
function gainsOf(state: GameState, registry: CardRegistry, me: PlayerId, pieces?: ReadonlySet<string>): number[] {
  const opponents = state.turnOrder.filter((p) => p !== me && state.players[p]?.hasLost !== true);
  const life = opponents.reduce((n, p) => n + (state.players[p]?.life ?? 0), 0);
  const library = opponents.reduce((n, p) => n + (state.zones.perPlayer[p]?.library.length ?? 0), 0);
  const ours = state.zones.shared.battlefield.filter((id) => state.objects[id]?.controller === me);
  let counters = 0;
  for (const id of ours) for (const n of Object.values(state.objects[id]?.counters ?? {})) counters += n ?? 0;
  const paying = new Set(
    ours.filter((id) => {
      const object = state.objects[id];
      return (
        object?.isToken === true && !object.tapped && registry.has(object.cardName) && registry.get(object.cardName).activated.some(isManaAbility)
      );
    }),
  );
  const reserve = ours.filter((id) => {
    const object = state.objects[id];
    return object !== undefined && !object.tapped && !object.isToken && pieces?.has(object.cardName) !== true;
  }).length;
  const mana = permanentCount(state, [...paying]);
  const others = permanentCount(state, ours.filter((id) => !paying.has(id)));
  return [-life, -library, others, poolSize(state.players[me]?.manaPool ?? []), counters, state.players[me]?.life ?? 0, reserve + mana, mana];
}

/** Whether what `now` lost on `then` is lands tapped alone, and there is more
 * mana floating for them than they made: a loop's first round, paid for from
 * outside it. */
function paidBack(then: readonly number[], now: readonly number[]): boolean {
  const MANA = 3;
  const RESERVE = 6;
  if (now.some((n, i) => i !== MANA && i !== RESERVE && n < then[i]!)) return false;
  return now[RESERVE]! < then[RESERVE]! && now[MANA]! - then[MANA]! > then[RESERVE]! - now[RESERVE]!;
}

/** The power of our creatures together. */
function powerOf(state: GameState, registry: CardRegistry, me: PlayerId): number {
  return withComputedCache(() =>
    state.zones.shared.battlefield.reduce((sum, id) => {
      if (state.objects[id]?.controller !== me) return sum;
      const { types, power } = computeCharacteristics(state, registry, id);
      return types.includes("creature") ? sum + Math.max(0, power) * (state.objects[id]!.stackCount ?? 1) : sum;
    }, 0),
  );
}

/** Whether `now` gained on `then`: better in something and worse in
 * nothing — the opponents no better off, none of our reserve spent, nothing
 * of ours given up for something else (Ashnod's Altar turning the Goblins
 * into mana with nothing making more runs out). Untapping what was tapped is
 * no gain by itself; a token more that makes mana is. */
function gained(then: readonly number[], now: readonly number[]): boolean {
  const RESERVE = 6;
  const TOKENS = 7;
  if (now.slice(0, RESERVE + 1).some((n, i) => n < then[i]!)) return false;
  if (now.slice(0, RESERVE).some((n, i) => n > then[i]!)) return true;
  return now[RESERVE]! > then[RESERVE]! && now[TOKENS]! > then[TOKENS]!;
}

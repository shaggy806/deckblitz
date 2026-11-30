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
 * 1. **Find the cycle.** A depth-first search over our moves that use a
 *    piece — casts, activations (mana abilities too, each sacrifice a piece
 *    or a token could pay), letting the top of the stack resolve, and the
 *    targets a piece asks for — on a copy of the game where the opponents
 *    pass. A cycle is a return to a position whose pieces stand as they
 *    stood (zone, tapped, the stack's names) with something gained: an
 *    opponent's life or library lower, more of our permanents, mana or
 *    counters, more life.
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
import type { CardRegistry } from "../cards.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { permanentCount } from "../state.js";
import { poolSize } from "../mana.js";
import { candidateActions } from "./candidates.js";
import { SPELLBOOK_COMBOS } from "./combos.generated.js";
import { rollout } from "./simulate.js";
import { boardKey, passOut } from "./turn-plan.js";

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

/** The combos each name is a piece of, by every name a card goes by. */
function indexBy<T>(entries: readonly T[], namesOf: (entry: T) => readonly string[]): Map<string, T[]> {
  const index = new Map<string, T[]>();
  for (const entry of entries) {
    for (const full of namesOf(entry)) {
      for (const name of new Set([full, ...full.split(" // ")])) {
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
 * names, each face of a double-faced card counting), most popular first. */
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
  const deck = new Set<string>();
  for (const card of cards) for (const name of [card, ...card.split(" // ")]) deck.add(name);
  const has = (name: string): boolean => deck.has(name) || name.split(" // ").every((face) => deck.has(face));
  const seen = new Set<readonly (number | string)[]>();
  const out: SpellbookCombo[] = [];
  for (const name of deck) {
    for (const row of index.get(name) ?? []) {
      if (seen.has(row)) continue;
      seen.add(row);
      const cards: { name: string; zones: string }[] = [];
      for (let i = 2; i < row.length; i += 2) cards.push({ name: table.names[row[i] as number] ?? "", zones: String(row[i + 1]) });
      if (!cards.every((card) => has(card.name))) continue;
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

/** Whether `object` goes by `name`, a double-faced card by either face. */
const goesBy = (objectName: string, name: string): boolean =>
  objectName === name || name.split(" // ").includes(objectName);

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
 * beside Kiki-Jiki), if the mana is there, which the search finds out. */
function pieceZones(piece: SpellbookCombo["cards"][number]): string[] {
  const zones = [...piece.zones].map((z) => ZONE_OF[z]).filter((z): z is string => z !== undefined);
  if (zones.includes("battlefield") && !zones.includes("hand")) zones.push("hand");
  return zones;
}

/** Whether `usable` holds enough of `piece` where it may be used. */
function pieceReady(
  usable: readonly { readonly name: string; readonly zone: string }[],
  piece: SpellbookCombo["cards"][number],
): boolean {
  const zones = pieceZones(piece);
  return usable.filter((u) => goesBy(u.name, piece.name) && zones.includes(u.zone)).length >= (piece.quantity ?? 1);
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
): readonly { readonly combo: SpellbookCombo; readonly missing: string }[] {
  const usable = ourUsable(state, me);
  const index = combosByCard(combos);
  const seen = new Set<SpellbookCombo>();
  const out: { combo: SpellbookCombo; missing: string }[] = [];
  for (const card of usable) {
    for (const combo of index.get(card.name) ?? []) {
      if (seen.has(combo) || !isDecisive(combo)) continue;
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
    for (const piece of combo.cards) out.add(piece.name);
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
      const pieces = new Set(combo.cards.map((c) => c.name));
      if (!combo.cards.every((c) => names.has(c.name) && c.zones.includes("B"))) continue;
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
      if (combo.cards.every((c) => names.has(c.name) || c.name.split(" // ").some((face) => names.has(face)))) out.push(combo);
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
  /** Where the repeated cycle sits among `steps`: its first time round
   * begins at `start`, is `length` steps long, and goes round `times` times
   * in all. A bot proposes the times after the first as a shortcut
   * (`docs/plans/loop-shortcuts.md`) rather than playing each. */
  readonly cycle?: { readonly start: number; readonly length: number; readonly times: number };
}

/**
 * The board a step of a line is played on: `boardKey`'s, with the stack, the
 * decision waiting and the size of every token stack — what a loop changes
 * that `boardKey` doesn't see.
 */
export function comboKey(state: GameState, me: PlayerId): string {
  const stack = state.zones.shared.stack.join(",");
  const awaiting = state.awaiting === null ? "" : `${state.awaiting.kind}:${state.awaiting.player}`;
  const tokens = permanentCount(state, state.zones.shared.battlefield);
  return `${boardKey(state, me)}|${stack}|${awaiting}|${tokens}|${state.priority.holder ?? ""}`;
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
   * nothing to throw them with — is still worth playing when the board it
   * leaves is far ahead of not playing it: `value` scores a state where our
   * turn has been played out (the caller's evaluation), and a line whose
   * best repeat count scores `margin` above passing is kept, a win always
   * preferred. Absent, only a win is kept.
   */
  readonly value?: (state: GameState) => number;
  readonly margin?: number;
}

/** The most times a loop that doesn't win is repeated for its board. */
const MAX_VALUE_REPEATS = 32;

/** The most permanents of ours a loop is repeated up to. Krenko with Ashnod's
 * Altar doubles the Goblins each time round — 32 times is four billion, and
 * combat wakes a token stack into one object per token. */
const MAX_LOOP_PERMANENTS = 200;

export const COMBO_SEARCH_LIMITS: ComboSearchLimits = { nodes: 600, depth: 12, repeats: 256 };

/** The most variants of one move's targets or sacrifice tried. */
const MAX_VARIANTS = 6;

/** The most of our own spells and abilities a line piles on the stack
 * before letting them resolve. */
const MAX_OWN_ON_STACK = 3;

interface Node {
  readonly game: Game;
  readonly steps: readonly ComboStep[];
  readonly marks: readonly Mark[];
}

/** A position on a line: its pieces' standing, and what we've gained. */
interface Mark {
  readonly signature: string;
  readonly gains: readonly number[];
  /** Steps taken to reach it. */
  readonly at: number;
}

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
  let bestValue: {
    combo: SpellbookCombo;
    steps: readonly ComboStep[];
    repeats: number;
    value: number;
    cycle: NonNullable<ComboLine["cycle"]>;
  } | null = null;
  let cycles = 0;
  const outAtStart = state.turnOrder.filter((p) => state.players[p]?.hasLost === true).length;
  for (const combo of combos) {
    if (exhausted(spend)) break;
    const pieces = new Set(combo.cards.flatMap((c) => [c.name, ...c.name.split(" // ")]));
    const root = Game.fromSnapshot(state, { registry });
    const first: Node = { game: root, steps: [], marks: [mark(root.state, me, pieces, 0)] };
    const stack: Node[] = [first];
    while (stack.length > 0 && !exhausted(spend)) {
      const node = stack.pop()!;
      if (node.steps.length >= limits.depth) continue;
      const children: Node[] = [];
      for (const move of movesOf(node.game, registry, me, pieces)) {
        if (exhausted(spend)) break;
        spend.left -= 1;
        const next = played(node.game, registry, me, move);
        limits.trace?.(
          node.steps.map((s) => s.what),
          describe(node.game.state, move, me),
          next === null ? "refused" : next.state.result.over ? "over" : mark(next.state, me, pieces, 0).signature + " " + gainsOf(next.state, me).join(","),
        );
        if (next === null) continue;
        const steps = [...node.steps, { action: move, key: comboKey(node.game.state, me), what: describe(node.game.state, move, me) }];
        if (next.state.result.over) {
          if (next.state.result.winner === me) return { line: { combo, steps, repeats: 0, wins: true }, drawing, cycles };
          if (next.state.result.winner === null && steps[0] !== undefined && steps[0].action.type !== "pass-priority") {
            drawing.push(steps[0].action);
          }
          continue;
        }
        const here = mark(next.state, me, pieces, steps.length);
        const loop = node.marks.find((m) => m.signature === here.signature && gained(m.gains, here.gains));
        if (loop !== undefined) {
          cycles += 1;
          const repeated = repeatedToWin(next, registry, me, pieces, steps, loop.at, limits.repeats, outAtStart, spend, limits.trace, limits.value);
          const line = repeated.win;
          limits.trace?.([], "CYCLE", line === null ? `no win${repeated.best !== null ? `, best ${repeated.best.value.toFixed(1)} at ${repeated.best.repeats}` : ""}` : `wins after ${line.repeats} repeats`);
          if (line !== null) {
            const cycle = { start: loop.at, length: steps.length - loop.at, times: line.repeats };
            return { line: { combo, steps: line.steps, repeats: line.repeats, wins: true, cycle }, drawing, cycles };
          }
          if (repeated.best !== null && (bestValue === null || repeated.best.value > bestValue.value)) {
            bestValue = { combo, ...repeated.best, cycle: { start: loop.at, length: steps.length - loop.at, times: repeated.best.repeats } };
          }
          const first = steps[0]?.action;
          if (first !== undefined && first.type !== "pass-priority" && steps.slice(loop.at).every((s) => s.action.type === "pass-priority")) {
            drawing.push(first);
          }
          continue;
        }
        if (node.marks.some((m) => m.signature === here.signature)) continue;
        children.push({ game: next, steps, marks: [...node.marks, here] });
      }
      // Depth first, the first move tried first.
      for (let i = children.length - 1; i >= 0; i -= 1) stack.push(children[i]);
    }
  }
  // No win: the best board a loop leaves, if it's far enough ahead of
  // passing (our turn played out from here, as the line's was).
  if (bestValue !== null && limits.value !== undefined) {
    const passed = passOut(state, registry, me);
    if (passed !== null && bestValue.value >= limits.value(passed) + (limits.margin ?? 0)) {
      return {
        line: { combo: bestValue.combo, steps: bestValue.steps, repeats: bestValue.repeats, wins: false, cycle: bestValue.cycle },
        drawing,
        cycles,
      };
    }
  }
  return { line: null, drawing, cycles };
}

/** Whether `end` — a line's state with our turn played on from it (our
 * attack as v1's) — is won for `me`: the game over with us its winner, or
 * more opponents out than when the line began. */
function wins(end: GameState | null, me: PlayerId, outAtStart: number): boolean {
  if (end === null) return false;
  if (end.result.over) return end.result.winner === me;
  const out = end.turnOrder.filter((p) => end.players[p]?.hasLost === true).length;
  return out > outAtStart && end.players[me]?.hasLost !== true;
}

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

/**
 * The cycle `steps[from..]` repeated on `game` until it wins: checked after
 * 1, 2, 4, 8… goes round (and once the game is over), each check winding the
 * loop down first (`woundDown`) on a copy, so the line ends the turn it was
 * found in with nothing of the loop left asking. `null` when no count up to
 * `max` wins, a step finds nothing that does what it did, or `spend` runs
 * out.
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
  let best: Repeated["best"] = null;
  const none = (): Repeated => ({ win: null, best });
  for (let repeats = 1; repeats <= max; repeats += 1) {
    // Enough of it: checked once more, and no further.
    const capped = gainsOf(current.state, me)[2] > MAX_LOOP_PERMANENTS;
    if (capped) checkAt = repeats;
    if (repeats === checkAt || current.state.result.over) {
      checkAt *= 2;
      const down = woundDown(current, registry, me, pieces, cycleWhat, spend, (m) => trace?.([], "CHECK", m));
      if (down !== null) {
        spend.left -= WIN_CHECK_COST;
        const end = down.game.state.result.over ? down.game.state : passOut(down.game.state, registry, me);
        if (wins(end, me, outAtStart)) return { win: { steps: [...all, ...down.steps], repeats }, best };
        if (value !== undefined && end !== null && !end.result.over && repeats <= MAX_VALUE_REPEATS) {
          const scored = value(end);
          // Stop once another doubling adds little.
          const flat = best !== null && scored <= best.value + Math.abs(best.value) * 0.02;
          if (best === null || scored > best.value) best = { steps: [...all, ...down.steps], repeats, value: scored };
          if (flat) return none();
        }
      }
      trace?.([], "CHECK", `${repeats}: ${down === null ? "no wind-down" : "not won"}, ${spend.left} left, gains ${gainsOf(current.state, me).join(",")}`);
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
    all.push(...taken);
    current = sim;
    before = now;
  }
  return none();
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
      const answers = movesOf(sim, registry, me, pieces, true);
      const namesPiece = (a: Action): boolean =>
        idsOf(a).some((id) => {
          const name = state.objects[id]?.cardName;
          return name !== undefined && pieces.has(name);
        });
      move =
        answers.find((a) => !namesPiece(a)) ?? answers.find((a) => !cycle.has(describe(state, a, me))) ?? answers[0] ?? null;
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
  for (const move of movesOf(game, registry, me, pieces, true)) {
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
  };
  const targets = (a.targets ?? []).map((t) =>
    t === null ? "-" : t.kind === "object" ? nameOf(state, t.object) : t.player === me ? "p:me" : "p:them",
  );
  return [a.type, nameOf(state, a.card), nameOf(state, a.source), a.abilityIndex ?? "", nameOf(state, a.sacrifice), targets.join("+")].join("|");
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
function movesOf(game: Game, registry: CardRegistry, me: PlayerId, pieces: ReadonlySet<string>, all = false): Action[] {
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
      return targetFillings(state, options, me, all ? 64 : MAX_VARIANTS, isPiece).map(
        (targets) => ({ type: "choose-targets", player: me, targets }) as Action,
      );
    }
    // Any other question: answered as v1 answers it, polarity and all.
    const v1 = new HeuristicBotController(me, registry);
    return [v1.act(game.controllerView(me))];
  }
  if (state.priority.holder !== me) return [];
  // Letting the top resolve comes first: a loop goes round one resolution
  // at a time, and a pile of our own activations on the stack is a line
  // that waits. With `MAX_OWN_ON_STACK` of ours up, it's the only move.
  const out: Action[] = [];
  const stacked = state.zones.shared.stack.length;
  if (stacked > 0) out.push({ type: "pass-priority", player: me });
  const ours = state.zones.shared.stack.filter((id) => state.objects[id]?.controller === me).length;
  if (ours >= MAX_OWN_ON_STACK && !all) return out;
  for (const legal of game.legalActions(me)) {
    if (legal.kind !== "cast-spell" && legal.kind !== "activate-ability") continue;
    const base = candidateActions(legal, me)[0];
    if (base === undefined) continue;
    for (const move of variants(state, legal, base, me, isPiece, all ? 64 : MAX_VARIANTS)) {
      if (idsOf(move).some(isPiece)) out.push(move);
    }
  }
  return out;
}

/** `base` with each distinct sacrifice and target filling `legal` offers, by
 * name: a piece first, then the newest of each name. */
function variants(
  state: GameState,
  legal: LegalAction,
  base: Action,
  me: PlayerId,
  isPiece: (id: ObjectId | undefined) => boolean,
  cap: number,
): Action[] {
  const l = legal as {
    sacrifice?: { readonly choices: readonly ObjectId[] };
    targetOptions?: readonly (readonly TargetRef[])[];
  };
  const sacrifices: (ObjectId | undefined)[] =
    l.sacrifice !== undefined && l.sacrifice.choices.length > 0 ? distinctByName(state, l.sacrifice.choices, isPiece, "fodder") : [undefined];
  const fillings =
    l.targetOptions !== undefined && l.targetOptions.length > 0
      ? targetFillings(state, l.targetOptions, me, cap, isPiece)
      : [undefined];
  const out: Action[] = [];
  for (const sacrifice of sacrifices) {
    for (const targets of fillings) {
      if (out.length >= cap) return out;
      out.push({
        ...base,
        ...(sacrifice !== undefined ? { sacrifice } : {}),
        ...(targets !== undefined ? { targets } : {}),
      } as Action);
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

/** The fillings of each target slot by distinct name (the newest object of
 * each, pieces first; each player), up to `cap` combinations. */
function targetFillings(
  state: GameState,
  options: readonly (readonly TargetRef[])[],
  me: PlayerId,
  cap: number,
  isPiece: (id: ObjectId | undefined) => boolean,
): (TargetRef | null)[][] {
  // A piece first (what Kiki-Jiki copies, what a copy of Twinflame
  // retargets to), then an opponent (where a loop's damage goes), then
  // anything else, and our own seat last.
  const perSlot = options.map((slot) => {
    const objects = slot.filter((t): t is Extract<TargetRef, { kind: "object" }> => t.kind === "object");
    const kept = distinctByName(state, objects.map((t) => t.object), isPiece, "pieces");
    const asRef = (object: ObjectId): TargetRef => ({ kind: "object", object });
    const players = slot.filter((t): t is Extract<TargetRef, { kind: "player" }> => t.kind === "player");
    return [
      ...kept.filter(isPiece).map(asRef),
      ...players.filter((t) => t.player !== me),
      ...kept.filter((id) => !isPiece(id)).map(asRef),
      ...players.filter((t) => t.player === me),
    ];
  });
  let out: (TargetRef | null)[][] = [[]];
  for (const slot of perSlot) {
    const choices: (TargetRef | null)[] = slot.length > 0 ? slot : [null];
    const next: (TargetRef | null)[][] = [];
    for (const partial of out) for (const choice of choices) if (next.length < cap) next.push([...partial, choice]);
    out = next;
  }
  return out;
}

/** A position's mark: the pieces' standing (non-token pieces by zone and
 * tapped, our other non-token permanents by name, the stack and the question
 * waiting by name) and the gains. */
function mark(state: GameState, me: PlayerId, pieces: ReadonlySet<string>, at: number): Mark {
  const standing: string[] = [];
  for (const card of ourUsable(state, me)) {
    if (!pieces.has(card.name)) continue;
    const object = state.objects[card.id];
    const damage = object?.damageMarked ?? 0;
    standing.push(`${card.name}@${card.zone}${object?.tapped === true ? "T" : ""}${object?.attachedTo != null ? "+" : ""}${damage > 0 ? `d${damage}` : ""}`);
  }
  // Our other cards on the battlefield count too: a cycle that sacrifices
  // the one Raging Goblin Kiki-Jiki copies goes round once.
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object !== undefined && object.controller === me && !object.isToken && !pieces.has(object.cardName)) {
      standing.push(object.cardName);
    }
  }
  standing.sort();
  const stack = state.zones.shared.stack.map((id) => state.objects[id]?.cardName ?? "?").join(",");
  const awaiting = state.awaiting === null ? "" : state.awaiting.kind;
  return { signature: `${standing.join(";")}|${stack}|${awaiting}`, gains: gainsOf(state, me, pieces), at };
}

/** What a loop may gain, each higher when better: the opponents' life and
 * library (negated), our permanents, floating mana, counters, life — and
 * last our untapped permanents that are neither pieces nor tokens, which a
 * loop may not spend (a cycle that taps a land for its mana runs out). */
function gainsOf(state: GameState, me: PlayerId, pieces?: ReadonlySet<string>): number[] {
  const opponents = state.turnOrder.filter((p) => p !== me && state.players[p]?.hasLost !== true);
  const life = opponents.reduce((n, p) => n + (state.players[p]?.life ?? 0), 0);
  const library = opponents.reduce((n, p) => n + (state.zones.perPlayer[p]?.library.length ?? 0), 0);
  const ours = state.zones.shared.battlefield.filter((id) => state.objects[id]?.controller === me);
  let counters = 0;
  for (const id of ours) for (const n of Object.values(state.objects[id]?.counters ?? {})) counters += n ?? 0;
  const reserve = ours.filter((id) => {
    const object = state.objects[id];
    return object !== undefined && !object.tapped && !object.isToken && pieces?.has(object.cardName) !== true;
  }).length;
  return [-life, -library, permanentCount(state, ours), poolSize(state.players[me]?.manaPool ?? []), counters, state.players[me]?.life ?? 0, reserve];
}

/** Whether `now` gained on `then`: better in something and worse in
 * nothing — the opponents no better off, none of our reserve spent, nothing
 * of ours given up for something else (Ashnod's Altar turning the Goblins
 * into mana with nothing making more runs out). */
function gained(then: readonly number[], now: readonly number[]): boolean {
  if (now.some((n, i) => n < then[i])) return false;
  return now.slice(0, 6).some((n, i) => n > then[i]);
}

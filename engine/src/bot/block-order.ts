/**
 * Which blocks to try first: every way there is to block, ranked by
 * arithmetic before any of them is played out.
 *
 * v2 used to build its blocks a step at a time from v1's, simulating each
 * step's eight likeliest moves and stopping where none of them helped. It
 * stopped after nine simulations of the two hundred it had, with a better
 * block by its own score left untried in one decision of eight, half of those
 * on boards with sixteen ways to block or fewer: a double block it couldn't
 * take one creature off, a creature it couldn't move onto an attacker already
 * blocked (454 blocks of the kept games, 2026-12-22). On plain boards made at
 * random it lost the game now and then with a block that lives in hand.
 *
 * Most boards have few ways to block at all (half of those had eight), and
 * what a block does is mostly sums: the damage it stops, what dies on each
 * side. So all of them are added up, which takes no simulation, and the best
 * dozen or so are played out in that order. Where there are too many to add
 * up each, the sums alone build whole blocks for the search to start from
 * ({@link blocksBySums}).
 *
 * The sums are an order to look in, never an answer: their own pick,
 * unsimulated, came 2.6 points short of the best block on those boards, where
 * the best of their first dozen played out came 0.03 short and the old
 * search's 0.58, for as many simulations.
 */

import type { BlockerDeclaration, LegalAction } from "../actions.js";
import type { ObjectId } from "../primitives.js";
import { holdsBack } from "./combat-math.js";
import type { CombatCreature } from "./combat-math.js";

type DeclareBlockersLegal = Extract<LegalAction, { kind: "declare-blockers" }>;

/** The most tokens of one stack a declaration is spread over: past it, one
 * more of the same token on the same attackers says nothing new. */
const TOKENS_SPREAD = 8;

/** What a token of ours counts for as a blocker lost, of the same body on a
 * card: the evaluation prices them alike, but what else a card's creature does
 * is lost with it. */
const TOKEN_SHARE = 0.8;

/** What losing our commander costs beside its body: the two more it is to
 * cast again. */
const OUR_COMMANDER = 3;

/** What the sums read of the board. */
export interface BlockBoard {
  readonly creatures: ReadonlyMap<ObjectId, CombatCreature>;
  readonly isToken: (id: ObjectId) => boolean;
  /** No damage destroys it (rule 702.12b). */
  readonly lasts: (creature: CombatCreature) => boolean;
  /** The evaluation's worth of a creature's body. */
  readonly bodyWorth: (creature: CombatCreature) => number;
  /** All that comes at us, unblocked, and what taking so much of it costs. */
  readonly incoming: number;
  readonly taking: (damage: number) => number;
  /** What `damage` more from this attacker costs as commander damage. */
  readonly commanderCost: (attacker: ObjectId, damage: number) => number;
}

/** What blocking one attacker with `group` comes to: the damage held back,
 * and what dies on either side with the commander damage saved. */
interface GroupSum {
  readonly stopped: number;
  readonly worth: number;
}
const NOTHING: GroupSum = { stopped: 0, worth: 0 };
/** A creature named that isn't on the board. */
const UNKNOWN: GroupSum = { stopped: 0, worth: -Infinity };

const strikesFirst = (c: CombatCreature): boolean => c.keywords.has("first-strike") || c.keywords.has("double-strike");

function groupSum(board: BlockBoard, id: ObjectId, blockers: readonly ObjectId[]): GroupSum {
  if (blockers.length === 0) return NOTHING;
  const attacker = board.creatures.get(id);
  const group = blockers.flatMap((b) => board.creatures.get(b) ?? []);
  if (attacker === undefined || group.length < blockers.length) return UNKNOWN;
  const deathtouch = attacker.keywords.has("deathtouch");
  const double = attacker.keywords.has("double-strike");
  const damage = attacker.damage * (double ? 2 : 1);
  // A trampler is held back only by what is lethal to its blockers, one
  // damage each when it has deathtouch (rules 702.19b, 702.2c).
  const stopped = !attacker.keywords.has("trample")
    ? damage
    : Math.min(damage, group.reduce((sum, b) => sum + holdsBack(b, attacker), 0));
  let worth = board.commanderCost(id, damage) - board.commanderCost(id, damage - stopped);

  // Its damage kills what it can of the blockers, the most valuable first, as
  // its controller would assign it.
  const lost = new Set<number>();
  const kill = (amount: number): void => {
    let left = amount;
    const order = group
      .map((creature, i) => ({ creature, i }))
      .filter(({ creature, i }) => !lost.has(i) && !board.lasts(creature))
      .sort((x, y) => board.bodyWorth(y.creature) - board.bodyWorth(x.creature));
    for (const { creature, i } of order) {
      const needs = deathtouch ? 1 : creature.lethal;
      if (left < needs) continue;
      left -= needs;
      lost.add(i);
    }
  };
  const killedBy = (list: readonly CombatCreature[]): boolean =>
    !board.lasts(attacker) &&
    (list.reduce((sum, b) => sum + b.damage * (b.keywords.has("double-strike") ? 2 : 1), 0) >= attacker.lethal ||
      list.some((b) => b.keywords.has("deathtouch") && b.damage > 0));
  const first = strikesFirst(attacker);
  // Struck first, a creature that dies deals nothing back (rule 702.7b).
  if (first) kill(attacker.damage);
  const dies = killedBy(group.filter((b, i) => !lost.has(i) || strikesFirst(b)));
  const diesFirst = !first && killedBy(group.filter(strikesFirst));
  if (dies) worth += board.bodyWorth(attacker);
  if (!first && !diesFirst) kill(attacker.damage);
  if (double && !dies) kill(attacker.damage);
  for (const i of lost) {
    const creature = group[i]!;
    worth -= board.bodyWorth(creature) * (board.isToken(creature.id) ? TOKEN_SHARE : 1) + (creature.isCommander ? OUR_COMMANDER : 0);
  }
  return { stopped, worth };
}

/** The whole of it: the damage stopped is priced together, as the last of
 * what comes in. */
const total = (board: BlockBoard, { stopped, worth }: GroupSum): number =>
  worth + board.taking(board.incoming) - board.taking(Math.max(0, board.incoming - stopped));

/**
 * What a whole declaration comes to by arithmetic: the damage it stops, the
 * attackers it kills and the blockers it loses. `-Infinity` for one naming a
 * creature not on the board.
 */
export function blocksWorth(board: BlockBoard, blocks: readonly BlockerDeclaration[]): number {
  const groups = new Map<ObjectId, ObjectId[]>();
  for (const { attacker, blocker, count } of blocks) {
    const group = groups.get(attacker) ?? [];
    for (let i = 0; i < (count ?? 1); i += 1) group.push(blocker);
    groups.set(attacker, group);
  }
  let stopped = 0;
  let worth = 0;
  for (const [attacker, group] of groups) {
    const sum = groupSum(board, attacker, group);
    stopped += sum.stopped;
    worth += sum.worth;
  }
  return total(board, { stopped, worth });
}

/** Whether an attacker takes that many blockers and no fewer than it needs
 * (menace, "except by three or more"); none is always right. */
function groupAllowed(legal: DeclareBlockersLegal): (attacker: ObjectId, blockers: number) => boolean {
  const single = new Set(legal.singleBlockerAttackers ?? []);
  const menace = new Set(legal.menaceAttackers);
  return (attacker, blockers) =>
    blockers === 0 ||
    (blockers >= (legal.minBlockers?.[attacker] ?? (menace.has(attacker) ? 2 : 1)) && (blockers === 1 || !single.has(attacker)));
}

/**
 * Every way to block `legal` offers, none among them, one of each `shapeOf`
 * (creatures alike in everything a combat reads are one choice), or `null`
 * past `most`. `one` declares a creature, or a single token of a stack, on an
 * attacker. A menace attacker's lone blocker and the like are left out; the
 * engine refuses whatever else it won't take.
 */
export function everyBlock(
  legal: DeclareBlockersLegal,
  one: (blocker: ObjectId, attacker: ObjectId) => BlockerDeclaration,
  shapeOf: (blocks: readonly BlockerDeclaration[]) => string,
  most: number,
): { readonly shape: string; readonly blocks: readonly BlockerDeclaration[] }[] | null {
  const all = new Map<string, readonly BlockerDeclaration[]>([[shapeOf([]), []]]);
  for (const { blocker, canBlock, copies } of legal.eligible) {
    for (let token = 0; token < Math.min(copies ?? 1, TOKENS_SPREAD); token += 1) {
      for (const blocks of [...all.values()]) {
        for (const attacker of canBlock) {
          const next = [...blocks, one(blocker, attacker)];
          const shape = shapeOf(next);
          if (!all.has(shape)) all.set(shape, next);
        }
        if (all.size > most) return null;
      }
    }
  }
  const allowed = groupAllowed(legal);
  return [...all]
    .filter(([, blocks]) => {
      const on = new Map<ObjectId, number>();
      for (const { attacker, count } of blocks) on.set(attacker, (on.get(attacker) ?? 0) + (count ?? 1));
      return [...on].every(([attacker, blockers]) => allowed(attacker, blockers));
    })
    .map(([shape, blocks]) => ({ shape, blocks }));
}

/** The most steps {@link blocksBySums} takes: a block a creature, on the
 * widest boards seen. */
const SUM_STEPS = 40;

/** A creature of ours, or the tokens one entry declares, and where it is. */
interface Unit {
  readonly blocker: ObjectId;
  /** The tokens it stands for. */
  readonly size: number;
  /** The entry that put it there, or `null` for one still free. */
  readonly entry: BlockerDeclaration | null;
}

/**
 * Blocks built by the sums alone from `start`, for a board with too many ways
 * to block to add up each: the step that adds most is taken until none does.
 * A step puts a creature on an attacker, moves one, trades one for another or
 * takes one off, and where none of those helps puts two on an attacker at
 * once, wherever they stood (neither kills it alone, or it has menace). Only
 * the attackers a step touches are added up again. No simulation: what it
 * ends at is a place for the search to start from.
 *
 * `alike` names what a creature is alike to, so that one of ten Soldiers
 * stands for the rest.
 */
export function blocksBySums(
  board: BlockBoard,
  legal: DeclareBlockersLegal,
  one: (blocker: ObjectId, attacker: ObjectId) => BlockerDeclaration,
  alike: (id: ObjectId) => string,
  start: readonly BlockerDeclaration[],
): readonly BlockerDeclaration[] {
  const allowed = groupAllowed(legal);
  const copies = new Map(legal.eligible.map((e) => [e.blocker, e.copies ?? 1]));
  const blockable = new Map(legal.eligible.map((e) => [e.blocker, e.canBlock]));
  const sums = new Map<string, GroupSum>();
  const sumOf = (attacker: ObjectId, units: readonly Unit[]): GroupSum => {
    const blockers = units.flatMap(({ blocker, size }) => Array.from({ length: size }, () => blocker)).sort();
    if (!allowed(attacker, blockers.length)) return UNKNOWN;
    const key = `${attacker}<${blockers.join()}`;
    let sum = sums.get(key);
    if (sum === undefined) sums.set(key, (sum = groupSum(board, attacker, blockers)));
    return sum;
  };

  let current: readonly BlockerDeclaration[] = start;
  for (let step = 0; step < SUM_STEPS; step += 1) {
    const groups = new Map<ObjectId, Unit[]>();
    const used = new Map<ObjectId, number>();
    for (const entry of current) {
      const size = entry.count ?? copies.get(entry.blocker) ?? 1;
      used.set(entry.blocker, (used.get(entry.blocker) ?? 0) + size);
      groups.set(entry.attacker, [...(groups.get(entry.attacker) ?? []), { blocker: entry.blocker, size, entry }]);
    }
    let stopped = 0;
    let worth = 0;
    for (const [attacker, units] of groups) {
      const sum = sumOf(attacker, units);
      stopped += sum.stopped;
      worth += sum.worth;
    }
    // A free creature of each kind, twice where there are two to put together.
    const kinds = new Map<string, number>();
    const free: Unit[] = legal.eligible.flatMap(({ blocker }) => {
      const kind = alike(blocker);
      const seen = kinds.get(kind) ?? 0;
      const take = Math.min(2 - seen, (copies.get(blocker) ?? 1) - (used.get(blocker) ?? 0));
      if (take <= 0) return [];
      kinds.set(kind, seen + take);
      return Array.from({ length: take }, () => ({ blocker, size: 1, entry: null }));
    });

    let best: readonly BlockerDeclaration[] | null = null;
    let bestWorth = total(board, { stopped, worth });
    /** The blocks with each of `moves`' units sent where it says, or nowhere. */
    const consider = (moves: readonly (readonly [Unit, ObjectId | null])[]): void => {
      const touched = new Set(moves.flatMap(([unit, to]) => [unit.entry?.attacker ?? null, to]).filter((id) => id !== null));
      const next = { stopped, worth: Number.isFinite(worth) ? worth : 0 };
      for (const attacker of touched) {
        const units = groups.get(attacker) ?? [];
        const was = sumOf(attacker, units);
        const now = sumOf(attacker, [
          ...units.filter((u) => !moves.some(([unit]) => unit === u)),
          ...moves.filter(([, to]) => to === attacker).map(([unit]) => unit),
        ]);
        next.stopped += now.stopped - was.stopped;
        next.worth += now.worth - (Number.isFinite(was.worth) ? was.worth : 0);
      }
      const value = total(board, next);
      if (!(value > bestWorth + 1e-9)) return;
      const gone = new Set(moves.map(([unit]) => unit.entry));
      bestWorth = value;
      best = [
        ...current.filter((entry) => !gone.has(entry)),
        ...moves.flatMap(([{ blocker, entry }, to]) => (to === null ? [] : [entry === null ? one(blocker, to) : { ...entry, attacker: to }])),
      ];
    };

    const placed = [...groups.values()].flat();
    const can = (unit: Unit): readonly ObjectId[] => blockable.get(unit.blocker) ?? [];
    for (const unit of free) for (const to of can(unit)) consider([[unit, to]]);
    for (const unit of placed) {
      const at = unit.entry!.attacker;
      consider([[unit, null]]);
      for (const to of can(unit)) if (to !== at) consider([[unit, to]]);
      for (const other of free) if (can(other).includes(at)) consider([[unit, null], [other, at]]);
    }
    if (best === null) {
      const all = [...free, ...placed];
      all.forEach((x, i) => {
        for (const to of can(x)) {
          if (x.entry?.attacker === to) continue;
          for (const y of all.slice(i + 1)) if (y.entry?.attacker !== to && can(y).includes(to)) consider([[x, to], [y, to]]);
        }
      });
    }
    if (best === null) break;
    current = best;
  }
  return current;
}

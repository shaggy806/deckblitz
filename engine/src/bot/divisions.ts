/**
 * How a divided amount is shared out among the targets a candidate names.
 *
 * "5 damage divided as you choose among any number of targets" is two
 * choices, the targets and the shares (rules 601.2d and 603.3d). The bots
 * made the first and never the second: an action with no `division` is split
 * as evenly as it goes (`divisionOf`), so Dragonlord Atarka over a 4/4 and a
 * 1/1 dealt 3 and 2, which kills the 1/1 alone, and the search rightly put
 * all 5 on the 4/4 instead (a live game, 2026-11-15; BACKLOG since
 * 2026-10-18). Here each candidate that names two targets or more gets the
 * shares worth trying: every target what is lethal to it, the cheapest kills
 * first, and the same with the dearest first. The search plays them out and
 * keeps the best, as it does any other candidate.
 *
 * Which targets are named together is a search of its own (`killsForDivision`).
 * A group's candidates are the best one, two, three of a ranking
 * (`targetCombos`), and the best creature is often the one the amount can't
 * kill: Inferno Titan's 3 never went 1 + 1 + 1 at three 1/1 tokens of one
 * stack (the user, 2026-10-18).
 */

import type { Action, LegalAction } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import { computeCharacteristics, lethalDamageLeft } from "../characteristics.js";
import type { PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { targetValue } from "../target-polarity.js";
import { groupBounds } from "../target.js";
import type { TargetRef } from "../target.js";

type Divide = {
  readonly total: number;
  readonly slot: number;
  readonly upTo?: true;
  readonly x?: true;
  readonly totalByX?: readonly number[];
};

/** The damage that kills `target`: what's left of a creature's lethal damage
 * (`lethalDamageLeft` — its toughness, or its power under Zilortha, less what
 * it has taken), a planeswalker's loyalty. `Infinity` for what a share can't kill (an
 * indestructible creature, anything else) and for a player, who is where
 * what's left over goes. */
function lethalTo(state: GameState, registry: CardRegistry, target: TargetRef): { readonly lethal: number; readonly player: boolean } {
  if (target.kind === "player") return { lethal: Infinity, player: true };
  const object = state.objects[target.object];
  if (object === undefined || object.zone !== "battlefield") return { lethal: Infinity, player: false };
  const c = computeCharacteristics(state, registry, target.object);
  if (c.types.includes("creature")) {
    return { lethal: c.keywords.has("indestructible") ? Infinity : Math.max(1, lethalDamageLeft(c, object.damageMarked)), player: false };
  }
  if (c.types.includes("planeswalker")) return { lethal: Math.max(1, object.counters.loyalty ?? 1), player: false };
  return { lethal: Infinity, player: false };
}

/** The damage that kills `target` outright, `Infinity` where none does (a
 * player, an indestructible creature): what v1 pays for in life (`lifeX`). */
export function lethalDamageTo(state: GameState, registry: CardRegistry, target: TargetRef): number {
  return lethalTo(state, registry, target).lethal;
}

/**
 * The shares for `members` taken in `order`: one each (the least a target may
 * get), then each in turn made lethal while the amount lasts. What's over
 * goes to a player among them, or toward the first target not yet killed, or
 * on the first; an "up to" amount leaves it undealt.
 */
function shares(
  members: readonly { readonly lethal: number; readonly player: boolean }[],
  divide: Divide,
  order: readonly number[],
): number[] {
  const share = members.map(() => 1);
  let left = divide.total - members.length;
  for (const i of order) {
    const need = members[i].lethal - 1;
    if (Number.isFinite(need) && need <= left) {
      share[i] += need;
      left -= need;
    }
  }
  if (left > 0 && divide.upTo !== true) {
    const sink = order.find((i) => members[i].player) ?? order.find((i) => share[i] < members[i].lethal) ?? order[0];
    share[sink] += left;
  }
  return share;
}

/** The most of an amount, and the most targets, `killsForDivision` looks at. */
const KILLS_TOTAL = 20;
const KILLS_TARGETS = 10;

/**
 * The opponents' permanents among `options` that `total` kills between them,
 * `most` at most, worth the most together (`targetValue`): each takes what is
 * lethal to it, so it is the knapsack of those. A token stack is as many
 * targets as it has tokens, named once for each. Null where that is one
 * permanent or none, which the plain candidates already name.
 */
export function killsForDivision(
  state: GameState,
  registry: CardRegistry,
  options: readonly TargetRef[],
  total: number,
  most: number,
  me: PlayerId,
): TargetRef[] | null {
  const amount = Math.min(total, KILLS_TOTAL);
  const room = Math.min(most, amount, KILLS_TARGETS);
  if (room < 2) return null;
  type Kills = { readonly worth: number; readonly targets: readonly TargetRef[] };
  const none: Kills = { worth: 0, targets: [] };
  // By damage dealt, then by targets named: the best kills within both.
  const best: Kills[][] = Array.from({ length: amount + 1 }, () => Array.from({ length: room + 1 }, () => none));
  for (const ref of options) {
    if (ref.kind !== "object") continue;
    const object = state.objects[ref.object];
    if (object === undefined || object.controller === me) continue;
    const { lethal } = lethalTo(state, registry, ref);
    if (lethal > amount) continue;
    const worth = targetValue(state, registry, ref);
    if (worth <= 0) continue;
    const copies = Math.min(object.stackCount ?? 1, room, Math.floor(amount / lethal));
    for (let copy = 0; copy < copies; copy += 1) {
      for (let dealt = amount; dealt >= lethal; dealt -= 1) {
        for (let named = room; named >= 1; named -= 1) {
          const before = best[dealt - lethal][named - 1];
          if (before.worth + worth > best[dealt][named].worth) {
            best[dealt][named] = { worth: before.worth + worth, targets: [...before.targets, ref] };
          }
        }
      }
    }
  }
  const { targets } = best[amount][room];
  return targets.length < 2 ? null : [...targets];
}

/** The targets named in `refs`, whatever their order. */
const namesOf = (refs: readonly (TargetRef | null | undefined)[]): string =>
  refs
    .filter((ref): ref is TargetRef => ref !== null && ref !== undefined)
    .map((ref) => (ref.kind === "object" ? `o${ref.object}` : `p${ref.player}`))
    .sort()
    .join();

/**
 * `actions` with one that names `killsForDivision` put first, where none of
 * them does already: only for a divided group aimed at the opponents (its
 * first candidate is, `aimOffer` having ranked them), and not where the
 * number of targets has a cost or an X of its own. Anything past the kills
 * goes to the opponent with the least life the group may also name.
 */
function withKillsForDivision(
  state: GameState,
  registry: CardRegistry,
  legal: LegalAction,
  divide: Divide,
  actions: readonly Action[],
): readonly Action[] {
  if (legal.kind !== "cast-spell" && legal.kind !== "activate-ability" && legal.kind !== "choose-targets") return actions;
  if (legal.kind === "cast-spell" && (legal.targetCount !== undefined || legal.xCost?.paidInLife === true)) return actions;
  const specs = legal.kind === "choose-targets" ? legal.specs : legal.targetSpecs;
  const options = (legal.kind === "choose-targets" ? legal.options : legal.targetOptions)?.[divide.slot];
  const spec = specs?.[divide.slot];
  if (specs === undefined || options === undefined || divide.slot !== specs.length - 1) return actions;
  if (typeof spec !== "object" || spec.kind !== "any-number") return actions;
  for (const like of actions) {
    if (like.type !== "cast-spell" && like.type !== "activate-ability" && like.type !== "choose-targets") continue;
    const first = like.targets?.[divide.slot];
    if (like.targets === undefined || first === null || first === undefined) continue;
    const me = like.player;
    if ((first.kind === "player" ? first.player : state.objects[first.object]?.controller) === me) return actions;
    const before = like.targets.slice(0, divide.slot);
    const total = totalOf(divide, like.type === "choose-targets" ? undefined : like.xValue);
    const { min, max } = groupBounds(spec, before);
    const kills = killsForDivision(state, registry, options, total, max, me);
    if (kills === null || kills.length < min) return actions;
    const spent = kills.reduce((sum, ref) => sum + lethalTo(state, registry, ref).lethal, 0);
    if (spent < total && kills.length < max && divide.upTo !== true) {
      const lowest = options
        .flatMap((ref) => (ref.kind === "player" && ref.player !== me ? [ref] : []))
        .sort((a, b) => (state.players[a.player]?.life ?? 0) - (state.players[b.player]?.life ?? 0))[0];
      if (lowest !== undefined) kills.push(lowest);
    }
    const targets = [...before, ...kills];
    const named = namesOf(targets);
    const already = actions.some((action) => action.type === like.type && namesOf(action.targets ?? []) === named);
    return already ? actions : [{ ...like, targets }, ...actions];
  }
  return actions;
}

/** What is shared out: the offer's amount, or the one `x` makes it, where the
 * card says so (rule 601.2d, X chosen first in 601.2b). */
function totalOf(divide: Divide, x: number | undefined): number {
  if (x === undefined) return divide.total;
  if (divide.totalByX !== undefined) return divide.totalByX[x] ?? divide.total;
  return divide.x === true ? x : divide.total;
}

/**
 * `actions`, each that divides an amount over two targets or more replaced by
 * one candidate per way of sharing it worth trying. Any other action, and any
 * offer that divides nothing, comes back as it was.
 */
export function withDivisions(state: GameState, registry: CardRegistry, legal: LegalAction, actions: readonly Action[]): Action[] {
  const divide: Divide | undefined =
    legal.kind === "cast-spell" || legal.kind === "activate-ability" || legal.kind === "choose-targets" ? legal.divide : undefined;
  if (divide === undefined) return [...actions];
  // An X paid in life (Fire Covenant): every point past what kills the
  // targets is life for nothing.
  const lifeX = legal.kind === "cast-spell" && legal.xCost?.paidInLife === true && divide.x === true && divide.totalByX === undefined;
  const trimmed = new Set<string>();
  const out: Action[] = [];
  for (const candidate of withKillsForDivision(state, registry, legal, divide, actions)) {
    if (
      (candidate.type !== "cast-spell" && candidate.type !== "activate-ability" && candidate.type !== "choose-targets") ||
      candidate.targets === undefined ||
      candidate.division !== undefined
    ) {
      out.push(candidate);
      continue;
    }
    const members = candidate.targets
      .slice(divide.slot)
      .filter((t): t is TargetRef => t !== null && t !== undefined)
      .map((t) => lethalTo(state, registry, t));
    // The amount shared out is the X this candidate names, where the card
    // says so (rule 601.2d, X chosen first in 601.2b): read as the offer's
    // `total`, which is the X = 0 one, an X spell was never shared by what
    // kills, only evenly.
    let action = candidate;
    let x = candidate.type === "choose-targets" ? undefined : candidate.xValue;
    if (lifeX && candidate.type === "cast-spell" && x !== undefined && members.length > 0) {
      const kills = members.reduce((sum, member) => sum + member.lethal, 0);
      if (kills < x) {
        x = kills;
        action = { ...candidate, xValue: kills };
      }
      // The ladder's larger X's all come down to this one.
      const key = JSON.stringify([action.targets, x]);
      if (trimmed.has(key)) continue;
      trimmed.add(key);
    }
    const total = totalOf(divide, x);
    if (members.length < 2 || members.length > total) {
      out.push(action);
      continue;
    }
    const split: Divide = { ...divide, total };
    const index = members.map((_, i) => i);
    // The cheapest kills first (the most of them), then the dearest first
    // (the biggest thing dead, whatever is left for the rest).
    const cheapest = shares(members, split, [...index].sort((a, b) => members[a].lethal - members[b].lethal));
    const dearest = shares(
      members,
      split,
      [...index].sort((a, b) => (Number.isFinite(members[b].lethal) ? members[b].lethal : -1) - (Number.isFinite(members[a].lethal) ? members[a].lethal : -1)),
    );
    out.push({ ...action, division: cheapest });
    if (dearest.some((n, i) => n !== cheapest[i])) out.push({ ...action, division: dearest });
  }
  return out;
}

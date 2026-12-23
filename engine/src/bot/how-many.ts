// How many to give up, where "any number" is asked: God-Eternal Bontu's
// sacrifice, Scapeshift's lands, devour. `choose-permanents` lists the ends
// (none, everything) and v1's answer is one more; the counts between are listed
// here, the cheapest first, so the search can weigh them. With 19 lands Bontu
// was asked "none, the Treasure, or all of it" and took none, where five
// lands were worth 103 points played on (docs/bot-misplays.md, 2026-12-16).

import type { Action } from "../actions.js";
import type { CardRegistry } from "../cards/card-registry.js";
import { landsFetchedBack, spareLands } from "../controller.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";

/** The counts tried between none and all, as shares of what could go. */
const SHARES = [0.25, 0.5, 0.75];

/** Whether the pending choice gives up any number of our own permanents. */
export function asksHowMany(state: GameState): boolean {
  const awaiting = state.awaiting;
  return (
    awaiting?.kind === "choose-permanents" &&
    (awaiting.then.kind === "sacrifice-target" || awaiting.devour === true) &&
    awaiting.together === undefined &&
    awaiting.payEach === undefined &&
    awaiting.max - awaiting.min >= 3
  );
}

/**
 * `listed`, with the counts between added where the pending choice gives up any
 * number of our own permanents; `listed` itself for every other choice.
 * `cheapest` orders permanents least valuable first (one entry an object).
 *
 * Spare lands go before anything else that isn't a token: past the lands a
 * turn is played on, a land is the least a board can lose, and a ranking by
 * value has no word for how many there are.
 */
export function withCountsBetween(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  listed: readonly Action[],
  cheapest: (ids: readonly ObjectId[]) => readonly ObjectId[],
): readonly Action[] {
  const awaiting = state.awaiting;
  if (awaiting?.kind !== "choose-permanents" || !asksHowMany(state)) return listed;
  const ours = awaiting.eligible.filter((id) => state.objects[id]?.controller === me);
  const lands = spareLands(state, registry, me, ours, landsFetchedBack(state, registry, me, awaiting.source));
  const spare = new Set(lands);
  const ranked = cheapest(ours).filter((id) => !spare.has(id));
  const tokens = ranked.filter((id) => state.objects[id].isToken === true);
  const order = [...tokens, ...lands, ...ranked.filter((id) => state.objects[id].isToken !== true)].flatMap((id) =>
    Array<ObjectId>(state.objects[id].stackCount ?? 1).fill(id),
  );
  const most = Math.min(awaiting.max, order.length);
  if (most < 4) return listed;
  const spareCount = tokens.reduce((n, id) => n + (state.objects[id].stackCount ?? 1), 0) + lands.length;
  const counts = [...new Set([...SHARES.map((share) => Math.round(share * most)), spareCount])].filter(
    (n) => n > awaiting.min && n < most,
  );
  return [...listed, ...counts.map((n): Action => ({ type: "choose-permanents", player: me, permanents: order.slice(0, n) }))];
}

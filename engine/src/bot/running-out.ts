/**
 * A permanent whose own text takes it off the battlefield after a few turns:
 * a Saga by its chapters (rule 714.4), vanishing (702.63) and fading (702.32)
 * by their counters.
 *
 * It was worth the same on its last turn as on its first, so an opponent's
 * Saga one chapter from done was as good a target for removal as a fresh one,
 * and giving up our own Blastoderm on its last counter cost a whole 5/5
 * (2026-12-21, from changing one thing on a board at a time and reading what
 * the score did).
 */

import type { CardRegistry } from "../cards.js";
import { hasLostAbilities, sagaChapters } from "../characteristics.js";
import type { CardDefinition } from "../cards/define.js";
import { activePlayerOf, rulesTextName } from "../state.js";
import type { GameObject, GameState } from "../state.js";

/** How a definition runs out, `null` for one that stays. */
type RunsOut = { readonly by: "chapters"; readonly last: number } | { readonly by: "vanishing" | "fading" } | null;

const runsOutByDef = new WeakMap<CardDefinition, { readonly how: RunsOut }>();

function readRunsOut(def: CardDefinition): RunsOut {
  if (def.chapters !== null && def.chapters.length > 0) {
    // One whose last chapter turns it into something else (Fable of the
    // Mirror-Breaker) or keeps it is worth more the nearer it is, not less.
    const last = Math.max(...def.chapters.flatMap((chapter) => chapter.at));
    const ends = def.chapters.filter((chapter) => chapter.at.includes(last));
    if (ends.some((chapter) => /"transform|"target":"source"/.test(JSON.stringify(chapter.effect)))) return null;
    return { by: "chapters", last };
  }
  const lastTime = (trigger: { readonly on?: unknown; readonly counter?: unknown; readonly last?: unknown }): boolean =>
    trigger.on === "counters-removed" && trigger.counter === "time" && trigger.last === true;
  if (def.triggered.some((ability) => ability.keywordOf === "vanishing" || lastTime(ability.trigger))) return { by: "vanishing" };
  const entersFading = def.static.some((ability) => {
    const replacement = ability.replacement as { readonly event?: unknown; readonly counters?: { readonly kind?: unknown } } | null | undefined;
    return replacement?.event === "enters-battlefield" && replacement.counters?.kind === "fade";
  });
  return entersFading ? { by: "fading" } : null;
}

/**
 * How many more of its controller's turns `object` will see begin and still
 * be here for the combat of: 0 for one gone before their next, `Infinity` for
 * one that stays, a Saga or a vanishing creature without its abilities among
 * them.
 */
export function turnsLeft(state: GameState, registry: CardRegistry, object: GameObject): number {
  const name = rulesTextName(object);
  if (!registry.has(name)) return Infinity;
  const def = registry.get(name);
  let known = runsOutByDef.get(def);
  if (known === undefined) runsOutByDef.set(def, (known = { how: readRunsOut(def) }));
  const how = known.how;
  if (how === null) return Infinity;
  if (how.by === "chapters" ? sagaChapters(state, registry, object).length === 0 : hasLostAbilities(state, registry, object)) return Infinity;
  // The last chapter comes, and the Saga goes, before that turn's combat.
  if (how.by === "chapters") return Math.max(0, how.last - (object.counters.lore ?? 0) - 1);
  if (how.by === "fading") return object.counters.fade ?? 0;
  // With no time counter left on it, nothing takes the last one off.
  const time = object.counters.time ?? 0;
  return time === 0 ? Infinity : time - 1;
}

/** Whether `object` will be gone by the combat of its controller's next turn.
 * On that turn itself it can still attack. */
export function goneByNextCombat(state: GameState, registry: CardRegistry, object: GameObject): boolean {
  return activePlayerOf(state) !== object.controller && turnsLeft(state, registry, object) === 0;
}

/** The share of a lasting permanent's worth that one with so few turns left
 * still has: a third with none past this one, a half with one, three fifths
 * with two. */
export function lastingShare(state: GameState, registry: CardRegistry, object: GameObject): number {
  const left = turnsLeft(state, registry, object);
  return left === Infinity ? 1 : (left + 1) / (left + 3);
}

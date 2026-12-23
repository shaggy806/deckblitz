/**
 * Which actions are **interaction** — a counterspell, removal, a wipe — and
 * whom each is aimed at. `scoreOutcome` scores those on the opponent they
 * hit, at full weight, and everything else by standings (the bot audit's
 * Q4; `aimedOutcome` in `evaluate.ts`).
 *
 * Read off the action, not the card's name or type:
 *
 * - a spell or ability with a **target an opponent controls**, a permanent
 *   or a spell on the stack, is aimed at that opponent. Nothing here asks
 *   what it does to the target: a spell pointed at an opponent's object is
 *   an answer to it, and one that takes nothing from them changes no score.
 *   A player as a target is not one: burn at a face is a race, and a race is
 *   weighed by standings.
 * - one with no such target that is a **board wipe** (`wipes.ts`), as it is
 *   cast (`cast-text.ts`), is aimed at every opponent, and scored on the one
 *   it takes the most from.
 */
import type { Action } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import { actionTexts } from "../cast-text.js";
import type { PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { rulesTextName } from "../state.js";
import { isWipe } from "./wipes.js";

/** The opponents an action is aimed at; `"all"` for a wipe; `null` when it
 * isn't interaction. */
export type Aimed = readonly PlayerId[] | "all" | null;

/** Whether `action` is a board wipe, by the text its spell has as it is cast
 * or its activated ability's. */
function sweepsBoard(state: GameState, registry: CardRegistry, action: Action): boolean {
  if (action.type === "cast-spell") return actionTexts(state, registry, action).some(({ effect }) => isWipe(effect));
  const source = action.type === "activate-ability" ? state.objects[action.source] : undefined;
  if (action.type !== "activate-ability" || source === undefined || !registry.has(rulesTextName(source))) return false;
  return isWipe(registry.get(rulesTextName(source)).activated[action.abilityIndex]?.effect);
}

/** Whom `action`, taken by `me` on `state`'s board, is aimed at. */
export function aimedAt(state: GameState, registry: CardRegistry, me: PlayerId, action: Action): Aimed {
  if (action.type !== "cast-spell" && action.type !== "activate-ability") return null;
  const aimed: PlayerId[] = [];
  for (const target of action.targets ?? []) {
    if (target === null || target.kind !== "object") continue;
    const object = state.objects[target.object];
    if (object === undefined || (object.zone !== "battlefield" && object.zone !== "stack")) continue;
    if (object.controller !== me && !aimed.includes(object.controller)) aimed.push(object.controller);
  }
  if (aimed.length > 0) return aimed;
  return sweepsBoard(state, registry, action) ? "all" : null;
}

/** Every opponent a line's steps were aimed at, each step read on the board
 * it was taken from. */
export function aimedByLine(
  registry: CardRegistry,
  me: PlayerId,
  steps: readonly (Action | "combat")[],
  before: readonly GameState[],
): Aimed {
  let all: PlayerId[] | null = null;
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    const state = before[i];
    if (step === undefined || step === "combat" || state === undefined) continue;
    const aimed = aimedAt(state, registry, me, step);
    if (aimed === null) continue;
    if (aimed === "all") return "all";
    all ??= [];
    for (const player of aimed) if (!all.includes(player)) all.push(player);
  }
  return all;
}

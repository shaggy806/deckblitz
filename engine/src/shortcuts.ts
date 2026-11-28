/**
 * Loop shortcuts (rule 732.2, `docs/plans/loop-shortcuts.md`): what a marked
 * loop's position and steps are, read off the state, and how a step is
 * played again. `Game` owns the mark, the proposal and the repeat; this is
 * the pure half.
 *
 * - **A position's signature** (`loopSignature`) is what must come round the
 *   same for the loop's moves to be the same moves: the non-token permanents
 *   (name, controller, tapped, attached, damage), the proposer's other
 *   non-token cards by zone, the stack's names and the decision waiting. What
 *   a loop gains — tokens, counters, life, mana, cards milled — isn't in it.
 * - **A step** (`loopStepOf`) is an action of the proposer's, with each object
 *   it named as it then was (`LoopNamed`).
 * - **A repeat of a step** (`remapLoopStep`) names, for each of those objects,
 *   the same object where it's still that card in that zone, else the newest
 *   object of the same name, token or not, controller and zone — the token a
 *   loop made this time round in place of the one it sacrificed last time.
 */

import type { Action } from "./actions.js";
import type { ObjectId, PlayerId } from "./primitives.js";
import type { GameState, LoopNamed, LoopStep } from "./state.js";

/** The most repeats a shortcut may propose. */
export const MAX_SHORTCUT_TIMES = 1000;

/** Every object in a zone, with the zone and (for a player's zone) whose. */
function zoned(state: GameState): { readonly id: ObjectId; readonly zone: string }[] {
  const out: { id: ObjectId; zone: string }[] = [];
  for (const zone of ["battlefield", "stack", "exile", "command"] as const) {
    for (const id of state.zones.shared[zone]) out.push({ id, zone });
  }
  for (const player of state.turnOrder) {
    const own = state.zones.perPlayer[player];
    if (own === undefined) continue;
    for (const zone of ["hand", "graveyard", "library"] as const) for (const id of own[zone]) out.push({ id, zone });
  }
  return out;
}

const zoneOf = (state: GameState, id: ObjectId): string | null => {
  for (const entry of zoned(state)) if (entry.id === id) return entry.zone;
  return null;
};

/** The position a loop must come back to, as `player` marked it. */
export function loopSignature(state: GameState, player: PlayerId): string {
  const parts: string[] = [];
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || object.isToken) continue;
    const damage = object.damageMarked ?? 0;
    parts.push(
      `B:${object.cardName}:${object.controller}${object.tapped ? ":T" : ""}${object.attachedTo != null ? ":A" : ""}${damage > 0 ? `:d${damage}` : ""}`,
    );
  }
  const own = state.zones.perPlayer[player];
  if (own !== undefined) {
    for (const zone of ["hand", "graveyard"] as const) {
      for (const id of own[zone]) {
        const object = state.objects[id];
        if (object !== undefined && !object.isToken) parts.push(`${zone}:${object.cardName}`);
      }
    }
  }
  for (const zone of ["exile", "command"] as const) {
    for (const id of state.zones.shared[zone]) {
      const object = state.objects[id];
      if (object !== undefined && !object.isToken && object.owner === player) parts.push(`${zone}:${object.cardName}`);
    }
  }
  parts.sort();
  const stack = state.zones.shared.stack.map((id) => state.objects[id]?.cardName ?? "?").join(",");
  const awaiting = state.awaiting === null ? "" : `${state.awaiting.kind}:${state.awaiting.player}`;
  return `${parts.join("|")}#${stack}#${awaiting}`;
}

/** Each object id an action names, in the order it names them. */
function idsIn(value: unknown, state: GameState, out: ObjectId[] = []): ObjectId[] {
  if (typeof value === "string") {
    if (state.objects[value as ObjectId] !== undefined && !out.includes(value as ObjectId)) out.push(value as ObjectId);
  } else if (Array.isArray(value)) {
    for (const item of value) idsIn(item, state, out);
  } else if (value !== null && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) if (key !== "player") idsIn(item, state, out);
  }
  return out;
}

/** `action` of `player`'s as a loop step: with each object it names as it
 * now is, and in words. */
export function loopStepOf(state: GameState, action: Action): LoopStep {
  const named: Record<ObjectId, LoopNamed> = {};
  for (const id of idsIn(action, state)) {
    const object = state.objects[id]!;
    named[id] = { name: object.cardName, token: object.isToken, controller: object.controller, zone: zoneOf(state, id) ?? object.zone };
  }
  return { action, named, words: loopWords(state, action) };
}

/** What a step does, in words, for the players asked to accept it. */
function loopWords(state: GameState, action: Action): string {
  const name = (id: ObjectId | undefined): string => (id === undefined ? "?" : (state.objects[id]?.cardName ?? "?"));
  const a = action as { card?: ObjectId; source?: ObjectId; sacrifice?: ObjectId };
  const targets = idsIn((action as { targets?: unknown }).targets ?? [], state).map((id) => name(id));
  const at = targets.length > 0 ? ` → ${targets.join(", ")}` : "";
  switch (action.type) {
    case "pass-priority":
      return "let the top of the stack resolve";
    case "cast-spell":
      return `cast ${name(a.card)}${at}`;
    case "activate-ability":
      return `activate ${name(a.source)}${a.sacrifice !== undefined ? `, sacrificing ${name(a.sacrifice)}` : ""}${at}`;
    case "choose-targets":
      return `choose ${targets.join(", ") || "no target"}`;
    case "choose-modes":
      return "choose a mode";
    default: {
      const named = idsIn(action, state).map((id) => name(id));
      return `${action.type.replace(/-/g, " ")}${named.length > 0 ? ` ${named.join(", ")}` : ""}`;
    }
  }
}

const idNumber = (id: ObjectId): number => Number(/(\d+)$/.exec(id)?.[1] ?? 0);

/**
 * `step` played again on `state`: each object it named mapped to the same
 * object where that is still the card it was, in the zone it was in, else to
 * the newest of that name, token or not, controller and zone — `preferred`'s
 * (the last repeat's choice of it) first — and no object for two. `null`
 * when some object has none.
 */
export function remapLoopStep(state: GameState, step: LoopStep, preferred: ReadonlySet<ObjectId> = new Set()): Action | null {
  const zones = zoned(state);
  const used = new Set<ObjectId>();
  const mapping = new Map<ObjectId, ObjectId>();
  for (const [id, was] of Object.entries(step.named) as [ObjectId, LoopNamed][]) {
    const fits = (candidate: ObjectId, zone: string): boolean => {
      const object = state.objects[candidate];
      return (
        object !== undefined &&
        zone === was.zone &&
        object.cardName === was.name &&
        object.isToken === was.token &&
        object.controller === was.controller &&
        !used.has(candidate)
      );
    };
    const here = zones.find((entry) => entry.id === id);
    let chosen: ObjectId | null = here !== undefined && fits(id, here.zone) ? id : null;
    if (chosen === null) {
      const options = zones.filter((entry) => fits(entry.id, entry.zone)).map((entry) => entry.id);
      options.sort((x, y) => Number(preferred.has(y)) - Number(preferred.has(x)) || idNumber(y) - idNumber(x));
      chosen = options[0] ?? null;
    }
    if (chosen === null) return null;
    used.add(chosen);
    mapping.set(id, chosen);
  }
  const swap = (value: unknown): unknown => {
    if (typeof value === "string") return mapping.get(value as ObjectId) ?? value;
    if (Array.isArray(value)) return value.map(swap);
    if (value !== null && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === "player" ? item : swap(item)]));
    }
    return value;
  };
  return swap(step.action) as Action;
}

/** The object ids an action names: what the next repeat prefers. */
export function loopStepIds(state: GameState, action: Action): Set<ObjectId> {
  return new Set(idsIn(action, state));
}

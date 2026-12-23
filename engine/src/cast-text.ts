/**
 * What a cast does, read one way by everyone who asks: the rules as the spell
 * resolves, and the bots of a cast on offer, of one they weigh and of a spell on
 * the stack.
 *
 * A card prints several texts, and how it is cast says which the spell has: a
 * half, an Adventure or a back face; the modes chosen (rule 700.2); its text
 * overloaded or cleaved (702.96a, 702.148a), or what it does instead once kicked
 * (702.33e); both halves of a fused spell (702.102d); and after its own the text
 * of the cards spliced onto it (702.47b-c). Each reader had some of these and
 * none had all: by the plain text alone an overloaded Cyclonic Rift is a bounce
 * aimed at nothing, and a kicked Burst Lightning 2 damage (2026-12-23).
 */

import type { Action, LegalAction } from "./actions.js";
import type { CardRegistry } from "./cards/card-registry.js";
import type { CardDefinition } from "./cards/define.js";
import type { EffectSpec } from "./effects.js";
import type { GameState } from "./state.js";
import type { TargetSpec } from "./target.js";

/** How a spell was cast, as far as its text turns on it, in the words a spell
 * on the stack keeps it by. */
export interface CastWay {
  readonly overloaded?: boolean;
  readonly kicked?: boolean;
  /** The modes chosen; left out, it could be any of them. */
  readonly chosenModes?: readonly number[];
  /** The cards spliced onto it, by name. */
  readonly spliced?: readonly string[];
}

/** One text of a cast and the target slots it is written for: what it calls
 * target 0 is the first of these. */
export interface CastText {
  readonly effect: EffectSpec;
  readonly targets: readonly TargetSpec[];
}

/** The effect a spell has as it was cast: its overloaded or cleaved text, or
 * the kicked one, in place of its own. No card has both. */
export function castEffect(def: CardDefinition, way: CastWay): EffectSpec | null {
  const instead = way.overloaded === true ? def.overload : way.kicked === true ? def.kicker : null;
  return instead?.effect ?? def.effect;
}

/** The texts a spell of `def` cast `way` follows, in order, each with its own
 * slots: one, but for the modes chosen, the halves of a fused spell and the
 * cards spliced on. None for a spell that only becomes a permanent. */
export function castTexts(registry: CardRegistry, def: CardDefinition, way: CastWay): readonly CastText[] {
  const own = (from: CardDefinition): CastText[] => (from.effect === null ? [] : [{ effect: from.effect, targets: from.targets }]);
  const named = (names: readonly string[]): CastText[] => names.flatMap((name) => (registry.has(name) ? own(registry.get(name)) : []));
  const spliced = named(way.spliced ?? []);
  const modes = def.castModal?.modes;
  if (modes !== undefined) {
    const chosen = way.chosenModes === undefined ? modes : way.chosenModes.flatMap((i) => modes[i] ?? []);
    return [...chosen.map((mode) => ({ effect: mode.effect, targets: mode.targets ?? [] })), ...spliced];
  }
  if (def.fuse) return [...named((def.faces ?? []).slice(1)), ...spliced];
  const effect = castEffect(def, way);
  if (effect === null) return spliced;
  const targets = way.overloaded === true ? (def.overload?.targets ?? []) : ((way.kicked === true ? def.kicker?.targets : undefined) ?? def.targets);
  return [{ effect, targets }, ...spliced];
}

/** The card a cast of `cardName` as `face` is of, or `undefined` for one the
 * registry doesn't know. */
export function definitionCast(registry: CardRegistry, cardName: string, face: number | undefined): CardDefinition | undefined {
  if (!registry.has(cardName)) return undefined;
  const def = registry.get(cardName);
  const name = face === undefined ? undefined : def.faces?.[face];
  if (name === undefined || name === def.name) return def;
  return registry.has(name) ? registry.get(name) : undefined;
}

/** {@link castTexts} of a cast on offer: of a modal one, each mode it could be
 * cast with. */
export function offerTexts(registry: CardRegistry, offer: Extract<LegalAction, { kind: "cast-spell" }>): readonly CastText[] {
  const def = definitionCast(registry, offer.cardName, offer.face);
  if (def === undefined) return [];
  return castTexts(registry, def, { overloaded: offer.overload, kicked: offer.kicked, spliced: offer.splice?.map((card) => card.cardName) });
}

/** {@link castTexts} of a cast a seat weighs, on the board it would make it on. */
export function actionTexts(state: GameState, registry: CardRegistry, action: Extract<Action, { type: "cast-spell" }>): readonly CastText[] {
  const nameOf = (id: typeof action.card): string => state.objects[id]?.cardName ?? "";
  const def = definitionCast(registry, nameOf(action.card), action.face);
  if (def === undefined) return [];
  return castTexts(registry, def, {
    overloaded: action.overload,
    kicked: action.kicked,
    chosenModes: action.modes,
    spliced: action.splice?.map(nameOf),
  });
}

/** Every text the card `name` can be cast with, whichever face and way. */
export function textsOf(registry: CardRegistry, name: string): readonly CastText[] {
  const front = definitionCast(registry, name, undefined);
  if (front === undefined) return [];
  const others = (front.faces ?? []).filter((face) => face !== front.name && registry.has(face));
  return [front, ...others.map((face) => registry.get(face))].flatMap((def) => [
    ...castTexts(registry, def, {}),
    ...(def.overload === null ? [] : castTexts(registry, def, { overloaded: true })),
    ...(def.kicker === null ? [] : castTexts(registry, def, { kicked: true })),
  ]);
}

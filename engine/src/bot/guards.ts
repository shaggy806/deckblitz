/**
 * What guards our creatures for a turn, and whether there is anything to guard
 * them from.
 *
 * Indestructible, hexproof, shroud and protection until end of turn, a creature
 * phased out, regenerated or brought back as it dies: each is worth a creature
 * when one of ours is about to be lost, and nothing at any other
 * time. v1 had no such question: it cast Heroic Intervention in its first main
 * phase and gave up Selfless Spirit in answer to a Divination, each the first
 * time it could, 21 of the 22 most played (2026-12-31). The live bot's search
 * never did, but v1 plays every seat's part in its look-aheads: with Hajar,
 * Loyal Bodyguard out each line it weighed had him sacrificed, and it gave up
 * an 8/8 for real, to match.
 *
 * Read off the cards and the board ({@link keptForDanger}): what is on the
 * stack, and the combat under way once blocks are made.
 */

import type { LegalAction } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import { computeCharacteristics, computedCacheMemo, lethalDamageLeft } from "../characteristics.js";
import { lowersToughness } from "../effect-worth.js";
import type { EffectAmount, EffectSpec } from "../effects.js";
import { matchesFilter } from "../filter.js";
import type { CardFilter } from "../filter.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { damageLands, stackEffectOf, targetValue } from "../target-polarity.js";

/** What takes a creature: damage or a "destroy", which indestructible and
 * regeneration stand up to; an opponent's spell or ability aimed at it, which
 * hexproof does; or a sweep that exiles, returns or shrinks them all, which
 * nothing does but being phased out. */
type Danger = "wounds" | "aim" | "sweep";

interface Guard {
  /** What it keeps a creature from. */
  readonly from: ReadonlySet<Danger>;
  /** Whom: the target slots, the filters of a "creatures you control", the
   * ability's own source, or what that is attached to (Pemmin's Aura). */
  readonly slots: ReadonlySet<number>;
  readonly filters: readonly CardFilter[];
  readonly source: boolean;
  readonly attached: boolean;
  /** It makes them bigger as well, which a fight has a use for. */
  readonly pumps: boolean;
  /** It guards us as well (Flare of Fortitude: our life total can't change). */
  readonly us: boolean;
}

const KEEPS_FROM: Readonly<Record<string, readonly Danger[]>> = { indestructible: ["wounds"], hexproof: ["aim"], shroud: ["aim"] };
/** What a guard does beside guarding that is no reason to use it early. */
const BESIDE_IT: ReadonlySet<string> = new Set(["add-counter", "gain-life", "scry", "the-ring-tempts-you", "untap"]);
const GUARDS_US: ReadonlySet<string> = new Set(["grant-player-hexproof", "prohibit"]);

const guards = new WeakMap<EffectSpec, Guard | null>();

/** `effect` as a guard for the turn, or `null` where it does anything more. */
function guardOf(effect: EffectSpec): Guard | null {
  let known = guards.get(effect);
  if (known !== undefined) return known;
  const from = new Set<Danger>();
  const slots = new Set<number>();
  const filters: CardFilter[] = [];
  let source = false;
  let attached = false;
  let pumps = false;
  let us = false;
  const covers = (target: unknown, filter: unknown): void => {
    if (typeof target === "number") slots.add(target);
    else if (target === "source") source = true;
    else if (target === "attached") attached = true;
    // One it names some other way (Dauntless Bodyguard's chosen creature).
    else if (target !== undefined) filters.push({ controlledBy: "you" });
    if (filter !== undefined) filters.push(filter as CardFilter);
  };
  const read = (part: unknown): boolean => {
    const { kind, duration, filter, keyword, effects, effect: inner, then, else: other, toughness, ability, attachedToSource } = part as Readonly<Record<string, unknown>>;
    const target = attachedToSource === true ? "attached" : (part as { readonly target?: unknown }).target;
    if (kind === "sequence") return (effects as readonly unknown[]).every(read);
    if (kind === "conditional") return read(then) && (other === undefined || read(other));
    if (kind === "for-each-target" || kind === "choose-creature-type") return inner !== undefined && read(inner);
    if (kind === "phase-out" || kind === "regenerate") {
      from.add("wounds");
      if (kind === "phase-out") from.add("aim").add("sweep");
      covers(target, filter);
      return true;
    }
    if (BESIDE_IT.has(kind as string)) return true;
    if (GUARDS_US.has(kind as string)) return (us = true);
    if (duration !== "end-of-turn") return false;
    // "When this creature dies, return it" (Undying Evil).
    if (kind === "grant-triggered") {
      if ((ability as { readonly trigger?: { readonly on?: unknown } } | undefined)?.trigger?.on !== "dies") return false;
      from.add("wounds");
      covers(target, filter);
      return true;
    }
    if (kind === "grant-protection") {
      from.add("wounds").add("aim");
      covers(target, filter);
      return true;
    }
    if (kind === "grant-keyword" || kind === "grant-keyword-all") {
      const kept = KEEPS_FROM[keyword as string] ?? [];
      for (const danger of kept) from.add(danger);
      if (kept.length > 0) covers(target, filter);
      return true;
    }
    if (kind !== "modify-pt" && kind !== "modify-pt-all") return false;
    pumps = true;
    return !lowersToughness(toughness as EffectAmount);
  };
  known = read(effect) && from.size > 0 ? { from, slots, filters, source, attached, pumps, us } : null;
  guards.set(effect, known);
  return known;
}

/** Kinds that take what they are aimed at whether or not it could live
 * through damage. */
const TAKES: ReadonlySet<string> = new Set(["exile", "return-to-hand", "gain-control", "put-on-library", "put-into-library", "modify-pt", "add-counter", "tap", "lose-abilities", "become"]);

/** The creatures of `me`'s that are about to be lost as the board stands, and
 * to what. */
function inDanger(state: GameState, registry: CardRegistry, me: PlayerId): ReadonlyMap<ObjectId, ReadonlySet<Danger>> {
  return computedCacheMemo(`guards:${me}`, () => {
    const found = new Map<ObjectId, Set<Danger>>();
    const note = (id: ObjectId, danger: Danger): void => {
      found.set(id, (found.get(id) ?? new Set<Danger>()).add(danger));
    };
    const ours = state.zones.shared.battlefield.filter(
      (id) => state.objects[id]?.controller === me && computeCharacteristics(state, registry, id).types.includes("creature"),
    );
    const wounds = (id: ObjectId, amount: unknown): boolean =>
      !computeCharacteristics(state, registry, id).keywords.has("indestructible") &&
      (typeof amount !== "number" || damageLands(state, registry, { kind: "object", object: id }, amount));

    for (const on of state.zones.shared.stack) {
      const object = state.objects[on];
      if (object === undefined) continue;
      const theirs = object.controller !== me;
      const effect = stackEffectOf(registry, object);
      const aimed = (object.targets ?? []).flatMap((ref) => (ref?.kind === "object" && ours.includes(ref.object) ? [ref.object] : []));
      // An Aura of theirs, or something unread, is aimed at it for no good.
      if (theirs && effect === undefined) aimed.forEach((id) => note(id, "aim"));
      const read = (part: unknown): void => {
        if (part === null || typeof part !== "object") return;
        if (Array.isArray(part)) return part.forEach(read);
        const { kind, amount, filter, toughness } = part as { readonly kind?: unknown; readonly amount?: unknown; readonly filter?: CardFilter; readonly toughness?: EffectAmount };
        if (kind === "exile-all" || kind === "return-to-hand-all" || (kind === "modify-pt-all" && toughness !== undefined && lowersToughness(toughness))) {
          for (const id of ours) if (filter === undefined || matchesFilter(state, registry, id, filter, { you: object.controller })) note(id, "sweep");
        } else if (kind === "destroy-all" || kind === "damage-all") {
          for (const id of ours) {
            if (filter !== undefined && !matchesFilter(state, registry, id, filter, { you: object.controller })) continue;
            if (wounds(id, kind === "damage-all" ? amount : undefined)) note(id, "wounds");
          }
        } else if (kind === "destroy" || kind === "damage" || kind === "fight") {
          for (const id of aimed) {
            if (!wounds(id, kind === "damage" ? amount : undefined)) continue;
            note(id, "wounds");
            if (theirs) note(id, "aim");
          }
        } else if (theirs && typeof kind === "string" && TAKES.has(kind)) {
          aimed.forEach((id) => note(id, "aim"));
        }
        Object.entries(part).forEach(([key, value]) => {
          if (key !== "filter" && key !== "condition") read(value);
        });
      };
      read(effect);
    }

    // The combat as it is blocked, its damage still to come.
    if (state.turn.step === "declare-blockers") {
      for (const id of ours) {
        const { attacking, blocked, blockedBy, blocking } = state.objects[id]!;
        const facing = attacking !== null && blocked ? blockedBy : blocking !== null ? [blocking] : [];
        const c = computeCharacteristics(state, registry, id);
        if (facing.length === 0 || c.keywords.has("indestructible")) continue;
        let dealt = 0;
        for (const other of facing) {
          if (state.objects[other]?.zone !== "battlefield") continue;
          const against = computeCharacteristics(state, registry, other);
          const power = Math.max(0, against.power ?? 0);
          dealt += power > 0 && against.keywords.has("deathtouch") ? Infinity : power;
        }
        if (dealt >= lethalDamageLeft(c, state.objects[id]!.damageMarked ?? 0)) note(id, "wounds");
      }
    }
    return found;
  });
}

/** Whether what is attacking `me`, blocks made, takes the last of their life. */
function dyingToThisAttack(state: GameState, registry: CardRegistry, me: PlayerId): boolean {
  if (state.turn.step !== "declare-blockers") return false;
  const through = state.zones.shared.battlefield.reduce((sum, id) => {
    const object = state.objects[id];
    if (object?.attacking !== me || object.blocked) return sum;
    return sum + Math.max(0, computeCharacteristics(state, registry, id).power ?? 0) * (object.stackCount ?? 1);
  }, 0);
  return through >= (state.players[me]?.life ?? Infinity);
}

/** Whether a creature of `me`'s that `guard` may cover is fighting, blocks
 * made: what else it gives has its use then. */
function fighting(state: GameState, me: PlayerId): boolean {
  if (state.turn.step !== "declare-blockers") return false;
  return state.zones.shared.battlefield.some((id) => {
    const object = state.objects[id];
    return object?.controller === me && (object.attacking !== null || object.blocking !== null);
  });
}

/**
 * `offer`, whose effect is `effect`, as `me` would have it: itself where it is
 * no guard; aimed only at creatures of ours it would save where it is one;
 * `null` where it saves none worth more than what it `gives` up (its own
 * source sacrificed).
 */
export function keptForDanger<Offer extends LegalAction>(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  offer: Offer,
  effect: EffectSpec | null | undefined,
  gives: ObjectId | null,
): Offer | null {
  const guard = effect === null || effect === undefined ? null : guardOf(effect);
  if (guard === null || (guard.us && dyingToThisAttack(state, registry, me))) return offer;
  const options = (offer as { readonly targetOptions?: readonly (readonly { readonly kind: string; readonly object?: ObjectId }[])[] }).targetOptions ?? [];
  const source = (offer as { readonly source?: ObjectId }).source;
  const covered = (id: ObjectId): boolean =>
    (guard.source && id === source) ||
    (guard.attached && source !== undefined && id === state.objects[source]?.attachedTo) ||
    [...guard.slots].some((slot) => options[slot]?.some((ref) => ref.object === id) === true) ||
    guard.filters.some((filter) => matchesFilter(state, registry, id, filter, { you: me, ...(source === undefined ? {} : { source }) }));
  const saved = [...inDanger(state, registry, me)]
    .filter(([id, dangers]) => id !== gives && [...dangers].some((danger) => guard.from.has(danger)) && covered(id))
    .map(([id]) => id);
  if (saved.length === 0) return guard.pumps && gives === null && fighting(state, me) ? offer : null;
  const worth = (id: ObjectId): number => targetValue(state, registry, { kind: "object", object: id });
  if (gives !== null && saved.reduce((sum, id) => sum + worth(id), 0) <= worth(gives)) return null;
  if (guard.slots.size === 0) return offer;
  // A Flagbearer of theirs is what it has to be aimed at (rule 601.2c).
  const must = (offer as { readonly mustTargetOneOf?: readonly ObjectId[] }).mustTargetOneOf ?? [];
  if (must.length > 0 && !must.some((id) => saved.includes(id))) return null;
  const aimed = options.map((refs, slot) => (guard.slots.has(slot) && refs.some((ref) => ref.object !== undefined && saved.includes(ref.object)) ? refs.filter((ref) => ref.object !== undefined && saved.includes(ref.object)) : refs));
  return { ...offer, targetOptions: aimed };
}

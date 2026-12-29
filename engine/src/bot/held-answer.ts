/**
 * What we hold for a commander on its way back: a spell in hand, with the mana
 * open for it, that counters the commander as it is cast or takes it away
 * before it attacks.
 *
 * The swing back counts a commander its owner can pay for as there already
 * (`commandersCastable` in `combat-math.ts`), and never asked what we would do
 * about it. With Felothar the Steadfast castable every attack but one creature's
 * read as the end of us at 21 life, 15 to 27 coming back where 4 to 7 would
 * without him, with Mystical Dispute in hand and the mana for it: Daredevil
 * attacked alone, for nothing, and the player stayed on 32 (kept game CHU9L-1
 * turn 36, 2026-12-28).
 *
 * Read narrowly, so a board is never called safer than it is: an instant or a
 * card with flash, at its printed cost, one mana a source, and only what it
 * does whatever else is so. The mana has to be open on the board asked about,
 * so a play after the attack that spends it is refused as it was.
 */

import type { CardDefinition } from "../cards/define.js";
import type { CardRegistry } from "../cards.js";
import { invalidateComputedCache, suspendComputedCache } from "../characteristics.js";
import { manaSourceColors, pipsShort } from "../land-colors.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import type { TargetSpec } from "../target.js";
import { cardSource, isLegalTarget } from "../targeting.js";

/** A commander its owner can cast before we untap. */
export interface ComingCommander {
  readonly id: ObjectId;
  /** The face it would be cast as. */
  readonly face: CardDefinition;
  /** The mana its owner would have left, for a counter's "unless its
   * controller pays". */
  readonly spare: number;
}

/** One way a card stops a creature: `"cast"`, on the stack, or `"down"`, on
 * the battlefield. */
interface Stop {
  readonly when: "cast" | "down";
  readonly spec: TargetSpec;
  /** What its controller may pay to keep it, `"x"` the X we paid; 0 for no
   * such thing. */
  readonly unless: number | "x";
  /** The most toughness it kills, for damage and a -N/-N. */
  readonly upTo?: number;
  readonly destroys?: true;
}

const TAKES_AWAY: ReadonlySet<unknown> = new Set(["exile", "return-to-hand", "shuffle-into-library", "put-on-library"]);

/** What `effect` stops, aimed through `specs`: its own steps, and what follows
 * where an "unless" isn't paid. Not what waits on a condition. */
function stopsIn(effect: unknown, specs: readonly TargetSpec[], unless: number | "x" = 0): Stop[] {
  if (effect === null || typeof effect !== "object") return [];
  const node = effect as {
    readonly kind?: unknown;
    readonly target?: unknown;
    readonly effects?: readonly unknown[];
    readonly options?: readonly { readonly pay?: unknown; readonly payGeneric?: unknown }[];
    readonly otherwise?: unknown;
    readonly amount?: unknown;
    readonly toughness?: unknown;
  };
  if (node.kind === "sequence") return (node.effects ?? []).flatMap((step) => stopsIn(step, specs, unless));
  if (node.kind === "unless") {
    const prices = (node.options ?? []).map(({ pay, payGeneric }) =>
      typeof pay === "string" ? manaValue(parseManaCost(pay)) : typeof payGeneric === "number" || payGeneric === "x" ? payGeneric : null,
    );
    // Mana alone: anything else (life, a discard) they can nearly always pay.
    return prices.length === 1 && prices[0] !== null && prices[0] !== undefined ? stopsIn(node.otherwise, specs, prices[0]) : [];
  }
  const spec = typeof node.target === "number" ? specs[node.target] : undefined;
  if (spec === undefined) return [];
  if (node.kind === "counter") return [{ when: "cast", spec, unless }];
  if (TAKES_AWAY.has(node.kind)) return [{ when: "down", spec, unless }];
  if (node.kind === "destroy") return [{ when: "down", spec, unless, destroys: true }];
  if (node.kind === "damage" && typeof node.amount === "number") return [{ when: "down", spec, unless, upTo: node.amount }];
  if (node.kind === "modify-pt" && typeof node.toughness === "number" && node.toughness < 0) {
    return [{ when: "down", spec, unless, upTo: -node.toughness }];
  }
  return [];
}

const stopsByDef = new WeakMap<CardDefinition, readonly Stop[]>();

/** Every way `def` stops a creature in another player's turn. */
function stopsOf(def: CardDefinition): readonly Stop[] {
  let known = stopsByDef.get(def);
  if (known === undefined) {
    const flash = def.keywords.includes("flash");
    known =
      def.manaCost === null || !(def.types.includes("instant") || flash)
        ? []
        : [
            ...stopsIn(def.effect, def.targets),
            ...(def.castModal?.modes ?? []).flatMap((mode) => stopsIn(mode.effect, mode.targets ?? [])),
            ...def.triggered
              .filter((t) => t.trigger.on === "enters-battlefield" && t.trigger.who === "self" && t.condition === undefined)
              .flatMap((t) => stopsIn(t.effect, t.targets)),
          ];
    stopsByDef.set(def, known);
  }
  return known;
}

/** `state` with the commander `id` on the stack or the battlefield. */
function withItThere(state: GameState, id: ObjectId, zone: "stack" | "battlefield"): GameState {
  const object = state.objects[id]!;
  const { shared } = state.zones;
  return {
    ...state,
    objects: { ...state.objects, [id]: { ...object, zone, controller: object.owner } },
    zones: {
      ...state.zones,
      shared: { ...shared, command: shared.command.filter((other) => other !== id), [zone]: [...shared[zone], id] },
    },
  };
}

/** Whether `stop`, of `def` in `me`'s hand with `x` paid, stops `coming`. */
function stops(state: GameState, registry: CardRegistry, me: PlayerId, def: CardDefinition, stop: Stop, x: number, coming: ComingCommander): boolean {
  if ((stop.unless === "x" ? x : stop.unless) <= coming.spare && stop.unless !== 0) return false;
  const { face, id } = coming;
  if (stop.when === "down") {
    // A ward is one more thing to pay for.
    if (face.triggered.some((t) => t.effect?.kind === "ward")) return false;
    if ((stop.destroys === true || stop.upTo !== undefined) && face.keywords.includes("indestructible")) return false;
    if (stop.upTo !== undefined && !(typeof face.toughness === "number" && face.toughness <= stop.upTo)) return false;
  }
  return suspendComputedCache(() => {
    invalidateComputedCache();
    const there = withItThere(state, id, stop.when === "cast" ? "stack" : "battlefield");
    return isLegalTarget(there, registry, stop.spec, { kind: "object", object: id }, me, cardSource(def));
  });
}

const NONE: ReadonlySet<ObjectId> = new Set();

/**
 * Those of `coming`, in the order they would be cast, that `me` has an answer
 * for in hand and the mana open to cast it: a card each, the cheapest that
 * does, out of the mana the ones before it leave.
 */
export function answeredFromHand(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  coming: readonly ComingCommander[],
): ReadonlySet<ObjectId> {
  if (coming.length === 0) return NONE;
  const held = (state.zones.perPlayer[me]?.hand ?? []).flatMap((id) => {
    const name = state.objects[id]?.cardName;
    if (name === undefined || !registry.has(name)) return [];
    const def = registry.get(name);
    if (stopsOf(def).length === 0) return [];
    const cost = parseManaCost(def.manaCost);
    return [{ def, cost: manaValue(cost), hasX: cost.x > 0 }];
  });
  if (held.length === 0) return NONE;
  const sources = manaSourceColors(state, registry, me, true);
  let open = sources.length;
  const able = held.filter(({ def, cost }) => cost <= open && pipsShort(def.manaCost, sources) === 0).sort((a, b) => a.cost - b.cost);
  const answered = new Set<ObjectId>();
  for (const one of coming) {
    // Cast as its other face, what it is on the stack isn't what is asked here.
    if (one.face.name !== state.objects[one.id]?.cardName) continue;
    const with_ = able.findIndex(
      ({ def, cost, hasX }) => cost <= open && stopsOf(def).some((stop) => stops(state, registry, me, def, stop, hasX ? open - cost : 0, one)),
    );
    const [used] = with_ < 0 ? [] : able.splice(with_, 1);
    if (used === undefined) continue;
    open = used.hasX ? 0 : open - used.cost;
    answered.add(one.id);
  }
  return answered;
}

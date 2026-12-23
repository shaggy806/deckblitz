/**
 * What a board wipe is, for every rule and tool that asks: the sweeps in an
 * effect (`sweepsOf`), whether it is a wipe at all (`isWipe`), and whether a
 * card can be cast as one (`castsWipe`). Which of its texts a cast has is
 * `cast-text.ts`'s.
 */

import type { CardRegistry } from "../cards/card-registry.js";
import { textsOf } from "../cast-text.js";
import { lowersToughness } from "../effect-worth.js";
import type { EffectSpec } from "../effects.js";

/** Mass removal whose reach can be read off the board: its `filter`, and what
 * is done to all it matches. */
export type Sweep = Extract<
  EffectSpec,
  {
    readonly kind:
      | "destroy-all"
      | "damage-all"
      | "exile-all"
      | "return-to-hand-all"
      | "sacrifice-all"
      | "modify-pt-all"
      | "add-counter-all"
      | "sacrifice";
  }
>;

/**
 * The mass removal in `effect` — destroy, damage, exile or bounce "all";
 * -X/-X to all (Toxic Deluge) and -1/-1 counters on all (Black Sun's
 * Zenith); each player sacrificing every one (All Is Dust) or several
 * (Blasphemous Edict's thirteen) — through sequences, "may"s, a creature
 * type chosen first (Kindred Dominance), a condition (Martial Coup's X of
 * five) and the modes of one chosen as it resolves (Expel the Interlopers).
 * Until 2026-12-20 only the first four, plainly or in a sequence: 239 of the
 * 561 instants and sorceries Scryfall tags `sweeper` were no wipe to the
 * rules that hold one (`npm run bot:tags -w engine -- --check sweeper`).
 */
export function sweepsOf(effect: EffectSpec | null | undefined): Sweep[] {
  if (effect === null || effect === undefined) return [];
  switch (effect.kind) {
    case "return-to-hand-all":
      // From exile it's cards coming home, not a sweep (Flamewar).
      return effect.from === "exile" ? [] : [effect];
    case "destroy-all":
    case "damage-all":
    case "exile-all":
    case "sacrifice-all":
      return [effect];
    // Shrinking that can take a creature's toughness to 0 (rule 704.5f): not
    // a pump given to some, which raises it, nor one aimed through a player.
    case "modify-pt-all":
      return lowersToughness(effect.toughness) && effect.controlledByPlayer === undefined ? [effect] : [];
    case "add-counter-all":
      return effect.counter === "-1/-1" ? [effect] : [];
    // An edict of one takes a creature its player picks, the least of theirs;
    // of two or more it is a wipe of all but the biggest boards.
    case "sacrifice":
      return effect.who === "each-player" && (typeof effect.count !== "number" || effect.count >= 2) ? [effect] : [];
    case "sequence":
      return effect.effects.flatMap(sweepsOf);
    case "may":
      return sweepsOf(effect.effect);
    case "choose-creature-type":
      return sweepsOf(effect.then);
    case "conditional":
      return [...sweepsOf(effect.then), ...sweepsOf(effect.else)];
    case "modal":
      return effect.modes.flatMap((mode) => sweepsOf(mode.effect));
    default:
      return [];
  }
}

/** The words of a filter that name a target slot. */
const BY_TARGET: ReadonlySet<string> = new Set([
  "sameNameWith",
  "sharesColorWith",
  "sharesCreatureTypeWith",
  "attachedToObject",
  "powerOf",
  "manaValueOf",
  "of",
]);

/** Whether `filter` turns on what the spell is aimed at. */
const readsTarget = (filter: unknown): boolean =>
  typeof filter === "object" &&
  filter !== null &&
  Object.entries(filter).some(([key, value]) => (typeof value === "number" && BY_TARGET.has(key)) || readsTarget(value));

/** Whether one of `sweeps` takes every player's creatures by its wording,
 * ours with theirs (Wrath of God, Toxic Deluge, Blasphemous Edict): not
 * "you don't control", one player's (Flame Wave), the opponents' alone, a
 * sacrifice only they make, or what goes with a target (the others of its name,
 * the Equipment on it). Maelstrom Pulse, read as one that takes nothing yet,
 * was kept in hand from a Shivan Dragon for a fuller board (2026-12-23). */
export function takesEveryones(sweeps: readonly Sweep[]): boolean {
  return sweeps.some((sweep) => {
    if (("controlledByTarget" in sweep && sweep.controlledByTarget !== undefined) || readsTarget(sweep.filter)) return false;
    if (sweep.filter.controlledBy !== undefined || sweep.filter.controllerIn !== undefined) return false;
    if (sweep.kind === "damage-all") return sweep.whose === undefined || sweep.whose === "each-player";
    if (sweep.kind === "sacrifice-all" || sweep.kind === "sacrifice") return sweep.who === "each-player";
    return true;
  });
}

/** Whether `effect` also makes or returns creatures (Martial Coup's seven
 * Soldiers, Living Death, Phyrexian Rebirth's Horror): more than a wipe, and
 * held or turned down by no rule for those. */
export function refills(effect: EffectSpec | null | undefined): boolean {
  if (effect === null || effect === undefined) return false;
  switch (effect.kind) {
    case "create-token":
    case "create-token-copy":
    case "put-onto-battlefield":
    case "put-exiled-this-way-onto-battlefield":
    case "put-arrived-onto-battlefield":
    case "return-from-graveyard":
      return true;
    case "sequence":
      return effect.effects.some(refills);
    case "may":
      return refills(effect.effect);
    case "choose-creature-type":
      return refills(effect.then);
    case "conditional":
      return refills(effect.then) || refills(effect.else);
    case "modal":
      return effect.modes.some((mode) => refills(mode.effect));
    default:
      return false;
  }
}

/** Effects that are mass removal wherever they stand in an effect. */
const MASS: ReadonlySet<unknown> = new Set([
  "destroy-all",
  "exile-all",
  "damage-all",
  "return-to-hand-all",
  "sacrifice-all",
  "sacrifice-all-but",
]);

/** Whether one is anywhere in `node`'s tree. */
function holdsMass(node: unknown): boolean {
  if (node === null || typeof node !== "object") return false;
  if (Array.isArray(node)) return node.some(holdsMass);
  const { kind, from } = node as { readonly kind?: unknown; readonly from?: unknown };
  return (MASS.has(kind) && from !== "exile") || Object.values(node).some(holdsMass);
}

const wipeMemo = new WeakMap<EffectSpec, boolean>();

/** Whether `effect` is a board wipe: a sweep {@link sweepsOf} reads, or mass
 * removal whose reach isn't its to say: all but the one each player keeps
 * (Single Combat, Balance), what a coin, a die or a later step brings (Puppet's
 * Verdict, Arcbond). */
export function isWipe(effect: EffectSpec | null | undefined): boolean {
  if (effect === null || effect === undefined) return false;
  let found = wipeMemo.get(effect);
  if (found === undefined) wipeMemo.set(effect, (found = sweepsOf(effect).length > 0 || holdsMass(effect)));
  return found;
}

/** Whether the card `name` can be cast as a board wipe, whichever way: its
 * plain text, overloaded or kicked, a mode of it, a half or an Adventure. */
export function castsWipe(registry: CardRegistry, name: string): boolean {
  return textsOf(registry, name).some(({ effect }) => isWipe(effect));
}

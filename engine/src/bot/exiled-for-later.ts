/**
 * A card exiled for its source to use later: hideaway's (Mosswort Bridge,
 * Cemetery Tampering), an imprint's (Isochron Scepter, Soul Foundry), an
 * egg's (Summoner's Egg, Clone Shell) — linked abilities, rule 607.2a.
 *
 * The evaluation counts nothing in such a card, so both bots picked it as any
 * other choice of cards is picked. v1 read hideaway's four as cards for its
 * hand: early on, with lands still wanted, it hid the land, and Animar's
 * Mosswort Bridge paid off on turn 35 with Command Tower where it could have
 * had a Dragon (the user's Liliana game, 352VY-1, 2026-12-15). v2, for which
 * the picks all score the same, kept v1's; and where the card comes out of
 * its hand it saw a card lost and nothing back, so it cast Isochron Scepter
 * and put nothing under it.
 *
 * So which card it is depends on what its source will do with it, read off
 * the definition, and v2 takes the answer unsearched (`EvalBotController.decide`).
 */

import type { CardRegistry } from "../cards/card-registry.js";
import type { CardDefinition } from "../cards/define.js";
import { castTexts } from "../cast-text.js";
import type { EffectSpec } from "../effects.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { ObjectId } from "../primitives.js";
import { printedCardName, rulesTextName } from "../state.js";
import type { GameState } from "../state.js";
import { refills, sweepsOf, takesEveryones } from "./wipes.js";

/** What a source does with the card it exiled: casts it, or a copy of it,
 * for nothing; puts it onto the battlefield if it's a creature; makes tokens
 * that are copies of it; or takes mana off the spells that share a type with
 * it (Semblance Anvil). */
export type LaterUse = "cast" | "creature" | "copy" | "discount";

const uses = new WeakMap<CardDefinition, LaterUse | null>();

/** What `def` does later with a card exiled with it, or `null`. */
export function laterUse(def: CardDefinition): LaterUse | null {
  let use = uses.get(def);
  if (use === undefined) {
    use = read([def.triggered, def.activated, def.static]);
    uses.set(def, use);
  }
  return use;
}

function read(node: unknown): LaterUse | null {
  if (node === null || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const part of node) {
      const use = read(part);
      if (use !== null) return use;
    }
    return null;
  }
  const record = node as Readonly<Record<string, unknown>>;
  if (record.kind === "cast-now" && record.from === "exiled-with-source" && record.free === true) return "cast";
  if (record.kind === "create-token-copy" && record.of === "exiled-with-source") return "copy";
  if (record.sharesCardTypeWith === "exiled-with-source") return "discount";
  if (
    record.kind === "return-exiled-by-source" &&
    record.linked === "battlefield" &&
    (record.filter as { readonly type?: unknown } | undefined)?.type === "creature"
  ) {
    return "creature";
  }
  return read(Object.values(record));
}

/** What the decision pending exiles a card for, where it is one that does:
 * the use its source has for it. */
export function exilesForLater(state: GameState, registry: CardRegistry): LaterUse | null {
  const awaiting = state.awaiting;
  if (awaiting?.kind !== "choose-from-zone" || (awaiting.destination !== "exile" && awaiting.destination !== "exile-face-down")) return null;
  const source = state.decisionSource?.object;
  const object = source === undefined ? undefined : state.objects[source];
  if (object === undefined) return null;
  const name = rulesTextName(object);
  return registry.has(name) ? laterUse(registry.get(name)) : null;
}

/** Whether a spell needs something of an opponent's on the stack or attacking
 * (Settle the Wreckage), or is a wipe of our own creatures with theirs,
 * whichever of its modes is chosen: little use to be handed in our own turn,
 * when a hidden card is mostly played. */
function illTimed(registry: CardRegistry, def: CardDefinition): boolean {
  const counters = (effect: EffectSpec): boolean =>
    effect.kind === "counter" || (effect.kind === "sequence" && effect.effects.some((part) => part.kind === "counter"));
  const sweepsUs = (effect: EffectSpec): boolean => {
    const sweeps = sweepsOf(effect);
    return sweeps.some(({ filter }) => filter.attacking === true) || (takesEveryones(sweeps) && !refills(effect));
  };
  const texts = castTexts(registry, def, {});
  return texts.length > 0 && texts.every(({ effect }) => counters(effect) || sweepsUs(effect));
}

/**
 * What the card `id` is worth exiled for `use`, for ranking; 0 or less is a
 * card there is nothing in. The mana a free cast saves, so never a land,
 * which is only a land drop, and little of a card with {X} in its cost, which
 * is 0 (rule 107.3b); a creature's mana value where only a creature comes back;
 * and for a discount, how many cards we have yet to cast it would fall on.
 */
export function worthLater(state: GameState, registry: CardRegistry, id: ObjectId, use: LaterUse): number {
  const object = state.objects[id];
  const name = object === undefined ? undefined : printedCardName(object);
  if (name === undefined || !registry.has(name)) return 0;
  const def = registry.get(name);
  if (def.types.includes("land")) return 0;
  if (use === "creature" && !def.types.includes("creature")) return 0;
  if (use === "discount") {
    const mine = object === undefined ? undefined : state.zones.perPlayer[object.owner];
    return [...(mine?.hand ?? []), ...(mine?.library ?? [])].filter((other) => {
      const card = state.objects[other]?.cardName;
      return other !== id && card !== undefined && registry.has(card) && registry.get(card).types.some((t) => def.types.includes(t));
    }).length;
  }
  const saved = 1 + manaValue(parseManaCost(def.manaCost));
  const fixed = def.manaCost?.includes("{X}") !== true;
  return use === "cast" && (!fixed || illTimed(registry, def)) ? saved / 4 : saved;
}

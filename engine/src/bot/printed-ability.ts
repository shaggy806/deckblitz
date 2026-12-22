/**
 * Which ability of its card an activation offer is of.
 *
 * A granted ability sits past the printed ones on the same `abilityIndex`
 * scale, so the text says which (an offer's text may carry an "(X=n)" after
 * it). A modal ability is offered once for each way of choosing its modes
 * (rule 700.2b), each naming only those: "{2}, Sacrifice two artifacts:
 * Target creature gets -4/-4 until end of turn." It is matched on what comes
 * before "Choose", its cost. Matched whole, it was no ability of the card's to
 * any of the rules that ask here, and Breya, Etherium Shaper gave up four of
 * her six lands in her own upkeep for two -4/-4s, the mana and the lands that
 * would have cast her hand (a game read by eye, 2026-12-22): about forty cards.
 */

import type { ActivatedAbility } from "../abilities.js";
import type { LegalAction } from "../actions.js";
import type { CardRegistry } from "../cards/card-registry.js";
import type { EffectSpec } from "../effects.js";

export type ActivationOffer = Extract<LegalAction, { kind: "activate-ability" }>;

/** The printed activated ability `offer` is of, or `undefined` for one another
 * permanent grants and for a card the registry doesn't know. */
export function printedAbilityOf(registry: CardRegistry, offer: ActivationOffer): ActivatedAbility | undefined {
  const ability = registry.has(offer.cardName) ? registry.get(offer.cardName).activated?.[offer.abilityIndex] : undefined;
  if (ability === undefined || offer.text.startsWith(ability.text)) return ability;
  if (offer.modes === undefined || ability.effect?.kind !== "modal") return undefined;
  const cost = ability.text.split("Choose")[0];
  return cost !== "" && offer.text.startsWith(cost) ? ability : undefined;
}

/** What `offer` does as it resolves: its ability's effect, or for a modal one
 * offered with a single mode that mode's, so it is read as what it does.
 * `undefined` where there's no telling ({@link printedAbilityOf}). */
export function printedEffectOf(registry: CardRegistry, offer: ActivationOffer): EffectSpec | null | undefined {
  const effect = printedAbilityOf(registry, offer)?.effect;
  if (effect?.kind !== "modal" || offer.modes?.length !== 1) return effect;
  return effect.modes[offer.modes[0]!]?.effect ?? effect;
}

/**
 * Which of two cards is the other's payoff, read off their definitions by
 * the deck reading (`deck-reading.ts`): `payoffFirst`'s third kind of
 * payoff, behind `EvalBotOptions.payoffReading`.
 *
 * `payoffFirst` knew two kinds: a cast trigger, and an enters trigger whose
 * filter fits the other card being cast. The EDHREC average-deck survey
 * (2026-12-14, `docs/plans/deck-knowledge-survey.md`) replayed two wrong
 * orders it couldn't see: Caretaker's Talent behind a Hare Apparent (the
 * Hare is no token; the Rabbit its enters ability makes is), and Morbid
 * Opportunist behind Merciless Executioner (the Executioner doesn't die; the
 * creature its enters ability has sacrificed does). The reading already says
 * both: a card's `wants` (an event and what it happens to) and its `makes`.
 *
 * It is a fact about two cards, so it needs no deck: the pair is read as a
 * two-card list, and the answer kept by name.
 */

import type { CardRegistry } from "../cards/card-registry.js";
import { readDeck } from "../deck-reading.js";

const memo = new WeakMap<CardRegistry, Map<string, boolean>>();

/** How a want must be worded for the order of the two casts to matter: an
 * event watched as it happens. A count or a static reads the board whenever
 * it is asked. */
const WATCHES: ReadonlySet<string> = new Set(["trigger", "replacement"]);

/**
 * Whether `enabler`, by being cast or entering (a make at rate `once`),
 * causes an event a trigger or replacement of `payoff` watches for: the
 * payoff must be on the battlefield first to see it. Not for what the
 * enabler *is* (a creature entering under an enters payoff, a spell cast
 * under a cast payoff): `payoffFirst`'s own two kinds ask the live card
 * that. False for a card the registry doesn't hold.
 */
export function readingPays(registry: CardRegistry, payoff: string, enabler: string): boolean {
  if (payoff === enabler) return false;
  let known = memo.get(registry);
  if (known === undefined) memo.set(registry, (known = new Map()));
  const key = `${payoff}\n${enabler}`;
  let pays = known.get(key);
  if (pays === undefined) {
    pays = false;
    if (registry.has(payoff) && registry.has(enabler)) {
      const reading = readDeck(registry, [payoff, enabler]);
      const wants = reading.cards.find((card) => card.name === payoff)?.wants ?? [];
      pays = reading.themes.some(
        (theme) =>
          theme.payoffs.some((p) => p.card === payoff) &&
          theme.enablers.some((e) => e.card === enabler && e.rate === "once") &&
          wants.some((want) => want.self !== true && WATCHES.has(want.via) && theme.channels.includes(want.channel)),
      );
    }
    known.set(key, pays);
  }
  return pays;
}

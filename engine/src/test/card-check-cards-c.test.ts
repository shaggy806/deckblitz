import { describe, expect, it } from "vitest";

import type { TriggeredAbility } from "../abilities.js";
import { BUILTIN_CARDS } from "../cards/generated.js";
import { A, B, destroy, enter, keywords, life, pickTargets, ref, settle, spawn, table, zone } from "./harness.js";

/**
 * More faults in cards' own definitions and in small shared words, found when
 * the most played cards were read against their official text and rulings
 * (2026-12-24).
 */

/** Every triggered ability of the pool, printed or given by another, with the card that has it. */
const TRIGGERS: readonly { readonly card: string; readonly ability: TriggeredAbility }[] = BUILTIN_CARDS.flatMap((def) => {
  const found: { card: string; ability: TriggeredAbility }[] = [];
  const visit = (node: unknown): void => {
    if (node === null || typeof node !== "object") return;
    if ("trigger" in node && "effect" in node) found.push({ card: def.name, ability: node as TriggeredAbility });
    for (const child of Object.values(node)) visit(child);
  };
  visit(def);
  return found;
});

describe("\"Whenever a Dragon you control enters, it deals X damage\" is the Dragon's damage, not the enchantment's", () => {
  it.each(["Scourge of Valkas", "Dragon Tempest"])("%s: Dragonlord Dromoka's lifelink counts, and Dragonlord Silumgar's deathtouch", (name) => {
    const { game, a } = table();
    spawn(game, name);
    pickTargets(a, B);
    enter(game, "Dragonlord Dromoka");
    const dragons = name === "Scourge of Valkas" ? 2 : 1;
    expect([life(game, B), life(game, A)]).toEqual([20 - dragons, 20 + dragons]);
    const dreadmaw = spawn(game, "Colossal Dreadmaw", B);
    pickTargets(a, dreadmaw);
    enter(game, "Dragonlord Silumgar");
    expect(zone(game, dreadmaw)).toBe("graveyard");
  });

  it("a Dragon gone before the ability resolves still deals it (its ruling)", () => {
    const { game, a } = table();
    spawn(game, "Scourge of Valkas");
    pickTargets(a, B);
    const dromoka = enter(game, "Dragonlord Dromoka", A, { settle: false });
    game.advanceUntil((s) => s.zones.shared.stack.length === 1);
    destroy(game, dromoka);
    settle(game);
    // The Scourge is the one Dragon left.
    expect([zone(game, dromoka), life(game, B), life(game, A)]).toEqual(["graveyard", 19, 21]);
  });

  it("nothing in the pool deals for itself what its words have the other permanent deal", () => {
    const wrong = TRIGGERS.filter(({ ability: { trigger, effect, text } }) => {
      const says = /^(?:[^,.]*— )?When(?:ever)? (?![^,.]*\bthis \w+,)[^,.]*, (?:it|that (?:\w+|\w+ \w+)) deals\b/.test(text ?? "");
      const json = JSON.stringify(effect ?? null);
      return says && "who" in trigger && trigger.who !== "self" && json.includes("\"kind\":\"damage") && !json.includes("\"from\":\"trigger-object\"");
    });
    expect(wrong.map(({ card }) => card)).toEqual([]);
  });

  it("Dragon Tempest gives haste to a creature with flying, and none to Smuggler's Copter", () => {
    const { game, a } = table();
    spawn(game, "Dragon Tempest");
    pickTargets(a, B);
    expect(keywords(game, enter(game, "Serra Angel"))).toContain("haste");
    expect(keywords(game, enter(game, "Smuggler's Copter"))).not.toContain("haste");
  });
});

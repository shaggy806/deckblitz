/**
 * The deck reading (`deck-reading.ts`): payoffs and enablers joined into
 * themes, from the cards' definitions alone.
 */
import { describe, expect, it } from "vitest";

import { createDefaultRegistry } from "../cards.js";
import { describeFilter, readDeck } from "../deck-reading.js";
import type { Theme } from "../deck-reading.js";
import { SAMPLE_DECKS } from "../sample-decks.js";

const registry = createDefaultRegistry();
const theme = (themes: readonly Theme[], channel: string, subject: string): Theme => {
  const t = themes.find((x) => x.channel === channel && x.subject === subject);
  if (t === undefined) throw new Error(`no theme ${channel}: ${subject} among ${themes.map((x) => `${x.channel}: ${x.subject}`).join(", ")}`);
  return t;
};
const enablers = (t: Theme) => t.enablers.map((e) => e.card);

describe("deck reading", () => {
  it("joins Hearthhull's drain to the deck's land sacrifices", () => {
    const deck = SAMPLE_DECKS.find((d) => d.name === "World Shaper")!;
    const r = readDeck(registry, [...(deck.commanders ?? []), ...deck.cards]);
    const t = theme(r.themes, "sacrifice", "land");
    expect(t.payoffs).toContain("Hearthhull, the Worldseed");
    // A spell's additional cost, an activated ability's cost, a land that
    // sacrifices itself, and an effect.
    expect(enablers(t)).toEqual(expect.arrayContaining(["Harrow", "Hammer of Purphoros", "Evolving Wilds", "Roiling Regrowth"]));
    expect(t.enablers.find((e) => e.card === "Harrow")?.rate).toBe("once");
    expect(t.enablers.find((e) => e.card === "Hammer of Purphoros")?.rate).not.toBe("once");
    // Szarel wants nontoken permanents sacrificed: a theme of its own.
    expect(theme(r.themes, "sacrifice", "nontoken permanent").payoffs).toContain("Szarel, Genesis Shepherd");
    // Landfall: the lands are members, the ramp is what enables.
    const landfall = theme(r.themes, "enters", "land");
    expect(landfall.payoffs).toContain("Rampaging Baloths");
    expect(landfall.members).toBeGreaterThan(25);
    expect(enablers(landfall)).toContain("Harrow");
  });

  it("reads a replacement effect as a payoff", () => {
    const r = readDeck(registry, ["Parallel Lives", "Dragon Fodder", "Grizzly Bears", "Hardened Scales", "Travel Preparations"]);
    const tokens = theme(r.themes, "token", "any");
    expect(tokens.payoffs).toEqual(["Parallel Lives"]);
    expect(enablers(tokens)).toEqual(["Dragon Fodder"]);
    const counters = r.themes.find((t) => t.channel === "counters")!;
    expect(counters.payoffs).toEqual(["Hardened Scales"]);
    expect(enablers(counters)).toEqual(["Travel Preparations"]);
  });

  it("reads a static ability as a payoff, by creature type", () => {
    const r = readDeck(registry, ["Goblin Chieftain", "Goblin Piker", "Dragon Fodder", "Grizzly Bears", "Goblin Electromancer"]);
    const goblins = theme(r.themes, "bodies", "Goblin creature");
    expect(goblins.payoffs).toEqual(["Goblin Chieftain"]);
    // The token maker enables; the Goblin cards are members; the Bears are neither.
    expect(enablers(goblins)).toEqual(["Dragon Fodder"]);
    expect(goblins.members).toBe(2);
    // A cost reduction is a payoff for the spells it reduces.
    expect(theme(r.themes, "cast", "instant/sorcery spell").payoffs).toEqual(["Goblin Electromancer"]);
  });

  it("lists a payoff nothing feeds, and pairs a death trigger with an outlet", () => {
    const alone = readDeck(registry, ["Scouring Swarm", "Grizzly Bears", "Forest"]);
    // Hearthhull beside a Forest feeds itself: its own ability sacrifices a land.
    expect(enablers(theme(readDeck(registry, ["Hearthhull, the Worldseed", "Forest"]).themes, "sacrifice", "land"))).toEqual(["Hearthhull, the Worldseed"]);
    const t = theme(alone.themes, "sacrifice", "land");
    expect(t.enablers.length + t.members).toBe(0);

    const r = readDeck(registry, ["Blood Artist", "Viscera Seer", "Grizzly Bears"]);
    expect(enablers(theme(r.themes, "dies", "creature"))).toEqual(["Viscera Seer"]);
    expect(enablers(theme(r.themes, "dies", "its own death"))).toEqual(["Viscera Seer"]);
    expect(r.missing).toEqual([]);
    expect(readDeck(registry, ["No Such Card"]).missing).toEqual(["No Such Card"]);
  });

  it("names a filter by what a decklist can see", () => {
    expect(describeFilter({ type: "land", controlledBy: "you" })).toBe("land");
    expect(describeFilter({ token: false })).toBe("nontoken permanent");
    expect(describeFilter({ typesAnyOf: ["sorcery", "instant"] }, "spell")).toBe("instant/sorcery spell");
    expect(describeFilter({ subtype: "Dragon" })).toBe("Dragon");
  });
});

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
const payoffs = (t: Theme) => t.payoffs.map((p) => p.card);
const sizeOf = (t: Theme, card: string) => t.payoffs.find((p) => p.card === card)?.size;

describe("deck reading", () => {
  it("joins Hearthhull's drain to the deck's land sacrifices", () => {
    const deck = SAMPLE_DECKS.find((d) => d.name === "World Shaper")!;
    const r = readDeck(registry, [...(deck.commanders ?? []), ...deck.cards]);
    const t = theme(r.themes, "sacrifice", "land");
    expect(payoffs(t)).toContain("Hearthhull, the Worldseed");
    // Two life from each of three opponents, a quarter a point.
    expect(sizeOf(t, "Hearthhull, the Worldseed")).toBe(1.5);
    // A spell's additional cost, an activated ability's cost, a land that
    // sacrifices itself, and an effect.
    expect(enablers(t)).toEqual(expect.arrayContaining(["Harrow", "Hammer of Purphoros", "Evolving Wilds", "Roiling Regrowth"]));
    expect(t.enablers.find((e) => e.card === "Harrow")?.rate).toBe("once");
    expect(t.enablers.find((e) => e.card === "Hammer of Purphoros")?.rate).not.toBe("once");
    // Szarel wants nontoken permanents sacrificed: a theme of its own.
    expect(payoffs(theme(r.themes, "sacrifice", "nontoken permanent"))).toContain("Szarel, Genesis Shepherd");
    // A payoff's size sorts it: Korvold's card and counter over Mayhem Devil's 1 damage.
    const any = theme(r.themes, "sacrifice", "permanent");
    expect(sizeOf(any, "Korvold, Fae-Cursed King")).toBeGreaterThan(sizeOf(any, "Mayhem Devil")!);
    expect(payoffs(any).indexOf("Korvold, Fae-Cursed King")).toBeLessThan(payoffs(any).indexOf("Mayhem Devil"));
    expect(any.worth).toBe(any.payoffs.reduce((n, p) => n + p.size, 0));
    // Landfall: the lands are members, the ramp is what enables.
    const landfall = theme(r.themes, "enters", "land");
    expect(payoffs(landfall)).toContain("Rampaging Baloths");
    expect(landfall.members).toBeGreaterThan(25);
    expect(enablers(landfall)).toContain("Harrow");
  });

  it("reads a replacement effect as a payoff", () => {
    const r = readDeck(registry, ["Parallel Lives", "Dragon Fodder", "Grizzly Bears", "Hardened Scales", "Travel Preparations"]);
    const tokens = theme(r.themes, "token", "any");
    expect(tokens.payoffs).toEqual([{ card: "Parallel Lives", size: 0, note: "x2" }]);
    expect(enablers(tokens)).toEqual(["Dragon Fodder"]);
    const counters = r.themes.find((t) => t.channel === "counters")!;
    expect(counters.payoffs).toEqual([{ card: "Hardened Scales", size: 0, note: "+1" }]);
    expect(enablers(counters)).toEqual(["Travel Preparations"]);
  });

  it("reads a static ability as a payoff, by creature type", () => {
    const r = readDeck(registry, ["Goblin Chieftain", "Goblin Piker", "Dragon Fodder", "Grizzly Bears", "Goblin Electromancer"]);
    const goblins = theme(r.themes, "bodies", "Goblin creature");
    // +1/+1 and haste, for each Goblin.
    expect(goblins.payoffs).toEqual([{ card: "Goblin Chieftain", size: 0.75, note: "each" }]);
    // The token maker enables; the Goblin cards are members; the Bears are neither.
    expect(enablers(goblins)).toEqual(["Dragon Fodder"]);
    expect(goblins.members).toBe(2);
    // A cost reduction is a payoff for the spells it reduces.
    expect(theme(r.themes, "cast", "instant/sorcery spell").payoffs).toEqual([{ card: "Goblin Electromancer", size: 0.5 }]);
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

  it("merges themes that watch the same cards in this deck", () => {
    // "Whenever a Dragon enters" (Dragon Tempest), "for each Dragon you control"
    // (Scourge of Valkas) and "Dragon creatures you control" (Crucible of Fire).
    const names = ["Dragon Tempest", "Scourge of Valkas", "Crucible of Fire", "Shivan Dragon", "Grizzly Bears", "Storm Crow"];
    const r = readDeck(registry, names);
    const dragons = r.themes.filter((t) => /Dragon/.test(t.subject));
    expect(dragons).toHaveLength(1);
    expect(dragons[0]!.channels).toEqual(["enters", "bodies"]);
    expect(dragons[0]!.subject).toBe("Dragon");
    expect(payoffs(dragons[0]!)).toEqual(expect.arrayContaining(["Dragon Tempest", "Scourge of Valkas", "Crucible of Fire"]));
    // Its other trigger asks for flying, which Storm Crow has and the Bears lack: a theme of its own.
    expect(theme(r.themes, "enters", "permanent with flying").members).toBe(3);
    // Lathliss wants nontoken Dragons and makes Dragon tokens, so hers stays apart.
    const withTokens = readDeck(registry, [...names, "Lathliss, Dragon Queen"]).themes.filter((t) => /Dragon/.test(t.subject));
    expect(withTokens.map((t) => t.subject).sort()).toEqual(["Dragon", "nontoken Dragon"]);
  });

  it("names a filter by what a decklist can see", () => {
    expect(describeFilter({ type: "land", controlledBy: "you" })).toBe("land");
    expect(describeFilter({ token: false })).toBe("nontoken permanent");
    expect(describeFilter({ typesAnyOf: ["sorcery", "instant"] }, "spell")).toBe("instant/sorcery spell");
    expect(describeFilter({ subtype: "Dragon" })).toBe("Dragon");
  });
});

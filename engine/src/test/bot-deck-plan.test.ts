/** A plan read off a deck's own cards (`bot/deck-plan.ts`) and the seat that
 * plays by it (`deck-bias.ts`'s `withOwnPlan`). */

import { describe, expect, it } from "vitest";

import { readDeckPlan } from "../bot/deck-plan.js";
import { evaluateState } from "../bot/index.js";
import { COMMANDER_BIASES, deckBias, polarityBias, withOwnPlan } from "../deck-bias.js";
import { COMMANDER_RULES, Game, createDefaultRegistry } from "../index.js";
import { asPlayerId } from "../primitives.js";
import { SAMPLE_DECKS } from "../sample-decks.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

const MILL = [
  "Maddening Cacophony",
  "Traumatize",
  "Fractured Sanity",
  "Glimpse the Unthinkable",
  "Hedron Crab",
  "Archive Trap",
  "Brain Freeze",
  "Ruin Crab",
];
const planOf = ({ cards, commanders = [] }: { readonly cards: readonly string[]; readonly commanders?: readonly string[] }) =>
  readDeckPlan(registry, new Set([...cards, ...commanders]), commanders);

describe("a deck's plan, read off its cards", () => {
  it("is milling the table for a deck of mill spells, and nothing for a few", () => {
    const plan = readDeckPlan(registry, [...MILL, "Island", "Counterspell"], []);
    expect(plan?.theirWeights?.library).toBeGreaterThan(0.05);
    expect(plan?.polarity).toBeUndefined();
    expect(readDeckPlan(registry, [...MILL.slice(0, 4), "Island", "Counterspell"], [])).toBeNull();
    // Eight in a deck of a hundred others are a theme, not a plan.
    const others = SAMPLE_DECKS[0].cards.filter((name) => !registry.get(name).types.includes("land"));
    expect(readDeckPlan(registry, [...MILL, ...others], [])).toBeNull();
  });

  it("finds by itself the plan written by hand for Teval's deck", () => {
    const sultai = SAMPLE_DECKS.find((deck) => deck.commanders?.includes("Teval, the Balanced Scale") === true)!;
    const plan = planOf(sultai);
    const written = COMMANDER_BIASES["Teval, the Balanced Scale"]!;
    expect(plan?.polarity).toEqual(written.polarity);
    expect(plan?.ownWeights?.graveyard).toBeGreaterThan(0.05);
  });

  it("leaves the starter decks that have no such plan alone", () => {
    const planned = SAMPLE_DECKS.filter((deck) => planOf(deck) !== null).map((deck) => deck.name);
    expect(planned.length).toBeLessThan(SAMPLE_DECKS.length / 4);
  });
});

describe("the seat that plays by it", () => {
  const game = (): Game =>
    Game.create({
      seed: 5,
      registry,
      rules: COMMANDER_RULES,
      decks: [
        { player: A, cards: Array(60).fill("Island"), commanders: ["Teval, the Balanced Scale"] },
        { player: B, cards: Array(60).fill("Island"), commanders: ["Isamaru, Hound of Konda"] },
      ],
    });

  it("is the one deciding, and nobody else", () => {
    const state = game().state;
    const plan = readDeckPlan(registry, MILL, []);
    expect(deckBias(state, B)).toBeNull();
    withOwnPlan(state, B, plan, () => {
      expect(deckBias(state, B)).toBe(plan);
      // Alice's is her commander's entry still, which anyone can see.
      expect(deckBias(state, A)).toBe(COMMANDER_BIASES["Teval, the Balanced Scale"]);
      // A decision inside Bob's rollouts is Bob's.
      withOwnPlan(state, A, plan, () => expect(deckBias(state, A)).toBe(COMMANDER_BIASES["Teval, the Balanced Scale"]));
    });
    expect(deckBias(state, B)).toBeNull();
  });

  it("keeps its commander's entry over what its cards show", () => {
    const state = game().state;
    withOwnPlan(state, A, readDeckPlan(registry, MILL, []), () => {
      expect(polarityBias(state, A)).toEqual({ mill: "help" });
      expect(deckBias(state, A)?.theirWeights?.library).toBeGreaterThan(0.05);
      expect(deckBias(state, A)?.ownWeights).toEqual(COMMANDER_BIASES["Teval, the Balanced Scale"]!.ownWeights);
    });
  });

  it("counts an opponent's library as something to take", () => {
    const g = game();
    const milled = (): number => {
      const before = evaluateState(g.state, registry, B);
      const library = g.state.zones.perPlayer[A].library;
      g.state.zones.perPlayer[A].library = library.slice(0, library.length - 10);
      const after = evaluateState(g.state, registry, B);
      g.state.zones.perPlayer[A].library = library;
      return after - before;
    };
    const plain = milled();
    const planned = withOwnPlan(g.state, B, readDeckPlan(registry, MILL, []), milled);
    expect(planned).toBeGreaterThan(plain + 1);
  });
});

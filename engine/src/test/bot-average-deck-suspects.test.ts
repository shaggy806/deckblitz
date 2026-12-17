// What the five suspects of the top decks' average lists came down to, played
// on over thirty shuffles each way (2026-12-16, docs/bot-misplays.md).
import { describe, expect, it } from "vitest";

import { DEFAULT_WEIGHTS } from "../bot/evaluate.js";
import { playerFeatures } from "../bot/features.js";
import { handQuality } from "../bot/hand-worth.js";
import { createDefaultRegistry } from "../cards.js";
import { leavesCopies } from "../controller.js";
import { asPlayerId } from "../primitives.js";
import { spawn, table } from "./harness.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

/** Alice's features with `mine` out, and `theirs` on Bob's side, at four players. */
const features = (mine: readonly string[], theirs: readonly string[] = []) => {
  const { game } = table({ players: 4, life: 40 });
  for (const name of mine) spawn(game, name, A);
  for (const name of theirs) spawn(game, name, B);
  return playerFeatures(game.state, registry, A, true, DEFAULT_WEIGHTS.landCap);
};

describe("an engine read by what it does", () => {
  it("Sheoldred's drain counts, and Shanid's draw only as often as a legendary card comes", () => {
    expect(features(["Sheoldred, the Apocalypse"]).valueEngines).toBeGreaterThan(1);
    const shanid = features(["Shanid, Sleepers' Scourge"]).drawEngines;
    expect(shanid).toBeGreaterThan(0);
    expect(shanid).toBeLessThan(0.5);
  });

  it("an opponent's Fevered Visions is worth something to whoever punishes drawing", () => {
    const worth = (mine: string): number =>
      features([mine], ["Fevered Visions"]).valueEngines - features([mine]).valueEngines;
    expect(worth("Sheoldred, the Apocalypse")).toBeGreaterThan(0);
    expect(worth("Craw Wurm")).toBe(0);
  });
});

it("a mana rock in hand is a surplus land once there are lands enough", () => {
  const worth = (card: string): number => {
    const { game } = table();
    for (let i = 0; i < 9; i += 1) spawn(game, "Swamp", A);
    game.state.zones.perPlayer[A]!.hand = [];
    game.debugSpawn(card, A, "hand");
    return handQuality(game.state, registry, A, 9, 7, () => 0);
  };
  expect(worth("Thought Vessel")).toBeLessThan(worth("Vampiric Tutor"));
});

it("removal that leaves copies is told from removal", () => {
  expect(leavesCopies(registry.get("Saw in Half"))).toBe(true);
  expect(leavesCopies(registry.get("Murder"))).toBe(false);
});

/**
 * Goblin Flotilla: "At the beginning of each combat, unless you pay {R},
 * whenever this creature blocks or becomes blocked by a creature this combat,
 * that creature gains first strike until end of turn." — an `unless` whose
 * decline sets up a delayed "whenever" lasting this combat.
 */

import { describe, expect, it } from "vitest";

import { A, B, keywords, lands, nextTurn, pickModes, quiet, spawn, table } from "./harness.js";

describe("Goblin Flotilla", () => {
  it("unpaid: the creature blocking it gains first strike", () => {
    const { game, a, b } = table();
    const flotilla = spawn(game, "Goblin Flotilla");
    const bears = spawn(game, "Grizzly Bears", B);
    pickModes(a);
    a.declareAttackersFn = () => [{ attacker: flotilla, defender: B }];
    b.declareBlockersFn = () => [{ blocker: bears, attacker: flotilla }];
    game.advanceUntil((s) => s.turn.step === "declare-blockers" && quiet(s));
    expect(keywords(game, bears).has("first-strike")).toBe(true);
    expect(keywords(game, flotilla).has("first-strike")).toBe(false);
  });

  it("unpaid, in the opponent's combat: the creature it blocks gains first strike", () => {
    const { game, a, b } = table();
    const flotilla = spawn(game, "Goblin Flotilla");
    const bears = spawn(game, "Grizzly Bears", B);
    pickModes(a);
    nextTurn(game);
    b.declareAttackersFn = () => [{ attacker: bears, defender: A }];
    a.declareBlockersFn = () => [{ blocker: flotilla, attacker: bears }];
    game.advanceUntil((s) => s.turn.step === "declare-blockers" && quiet(s));
    expect(keywords(game, bears).has("first-strike")).toBe(true);
    expect(keywords(game, flotilla).has("first-strike")).toBe(false);
  });

  it("paid {R}: nothing is set up", () => {
    const { game, a, b } = table();
    lands(game, "Mountain", 1);
    const flotilla = spawn(game, "Goblin Flotilla");
    const bears = spawn(game, "Grizzly Bears", B);
    pickModes(a, 0);
    a.declareAttackersFn = () => [{ attacker: flotilla, defender: B }];
    b.declareBlockersFn = () => [{ blocker: bears, attacker: flotilla }];
    game.advanceUntil((s) => s.turn.step === "declare-blockers" && quiet(s));
    expect(keywords(game, bears).has("first-strike")).toBe(false);
  });
});

// Cards the bots held whatever the board was (the card census's second look,
// 2026-12-16): what each was read as, and is read as now.
import { describe, expect, it } from "vitest";

import { cashesIn } from "../bot/cash-in.js";
import { evaluateState } from "../bot/evaluate.js";
import { withCountsBetween } from "../bot/how-many.js";
import { createDefaultRegistry } from "../cards.js";
import { HeuristicBotController, spareLands } from "../controller.js";
import { countsColorsSpent } from "../colors-spent.js";
import { asPlayerId } from "../primitives.js";
import { cast, spawn, table } from "./harness.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

describe("what phases out comes back", () => {
  it("a creature phased out still counts as ours", () => {
    const { game } = table();
    for (let i = 0; i < 3; i += 1) spawn(game, "Plains", A);
    const titan = spawn(game, "Sun Titan", A);
    const before = evaluateState(game.state, registry, A);
    const card = game.debugSpawn("Slip Out the Back", A, "hand");
    spawn(game, "Island", A);
    const home = evaluateState(game.state, registry, A);
    cast(game, card, { targets: [{ kind: "object", object: titan }] });
    game.advanceUntil((s) => s.zones.shared.stack.length === 0);
    expect(game.state.objects[titan]?.zone).toBe("phased-out");
    // The card and nothing like the 6/6.
    expect(home - evaluateState(game.state, registry, A)).toBeLessThan(5);
    expect(before).toBeLessThan(home);
  });
});

describe("any number to give up", () => {
  it("the stand-in gives spare lands, tapped first, and keeps seven", () => {
    const { game } = table();
    const ids = Array.from({ length: 10 }, () => spawn(game, "Forest", A));
    game.state.objects[ids[4]!]!.tapped = true;
    const given = spareLands(game.state, registry, A, ids);
    expect(given).toHaveLength(3);
    expect(given[0]).toBe(ids[4]);
    expect(spareLands(game.state, registry, A, ids.slice(0, 1))).toHaveLength(1);
  });

  it("the search is offered counts between none and all", () => {
    const { game } = table();
    for (let i = 0; i < 12; i += 1) spawn(game, "Forest", A);
    cast(game, game.debugSpawn("Scapeshift", A, "hand"), { settle: false });
    game.advanceUntil((s) => s.awaiting?.kind === "choose-permanents");
    const listed = withCountsBetween(game.state, registry, A, [], (ids) => ids);
    const counts = listed.map((a) => (a.type === "choose-permanents" ? a.permanents.length : -1));
    expect(counts).toContain(6);
    expect(counts).toContain(5);
    expect(counts.every((n) => n > 0 && n < 12)).toBe(true);
  });
});

describe("a type named as a spell resolves", () => {
  it("is the one our own creatures are, not the library's", () => {
    const { game } = table();
    for (let i = 0; i < 4; i += 1) spawn(game, "Island", A);
    for (let i = 0; i < 3; i += 1) spawn(game, "Hill Giant", A);
    for (let i = 0; i < 9; i += 1) spawn(game, "Grizzly Bears", B);
    cast(game, game.debugSpawn("Distant Melody", A, "hand"), { settle: false });
    game.advanceUntil((s) => s.awaiting?.kind === "choose-creature-type");
    const answer = new HeuristicBotController(A, registry).act(game.controllerView(A));
    expect(answer).toMatchObject({ type: "choose-creature-type", creatureType: "Giant" });
  });
});

describe("colours spent", () => {
  it("converge is paid with as many as there are", () => {
    const { game } = table();
    for (const land of ["Swamp", "Swamp", "Swamp", "Island", "Forest"]) spawn(game, land, A);
    const life = game.state.players[A]!.life;
    cast(game, game.debugSpawn("Painful Truths", A, "hand"));
    game.advanceUntil((s) => s.zones.shared.stack.length === 0);
    expect(life - game.state.players[A]!.life).toBe(3);
  });

  it("is read off converge and sunburst alone", () => {
      expect(countsColorsSpent(registry.get("Bring to Light"))).toBe(true);
    expect(countsColorsSpent(registry.get("Grizzly Bears"))).toBe(false);
  });
});

it("a permanent that is only a card to cash in is told from one that stays", () => {
  expect(cashesIn(registry.get("Mishra's Bauble"))).toBe(true);
  expect(cashesIn(registry.get("Expedition Map"))).toBe(true);
  expect(cashesIn(registry.get("Mind Stone"))).toBe(false);
  expect(cashesIn(registry.get("Sol Ring"))).toBe(false);
});

/**
 * Planechase (rule 901, `docs/plans/planechase.md`): the planes pinned against Scryfall's Oracle
 * text (`data/oracle/planes.json`); the starting plane passing phenomena by (901.5); the planar
 * controller following the active player (311.5) and passing on when they leave; the planar die
 * as a special action costing {N} (901.9), its faces — chaos (311.7), the planeswalking ability
 * (901.8) — and its being a die rolled with no result to read (706.7); planeswalking (701.31) and
 * its triggers; a phenomenon's encounter and the planeswalk away after it (312.5, 312.7); and the
 * pool cards that planeswalk or make chaos ensue, which do nothing outside Planechase.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { defineCard } from "../cards/define.js";
import { validateCommanderDeck } from "../deck-validation.js";
import { PHENOMENON_NAMES } from "../cards/generated-plane-names.js";
import { PLANE_DEFINITIONS, PLANE_NAMES, communalPlanarDeck, isPhenomenon, planarDeckProblems } from "../cards/planes.js";
import { PLAYTEST_PLANE_NAMES } from "../cards/playtest-planes.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { matchingDice, type PlanarFace } from "../random-results.js";

import { A, B, C, cast, hand, lands, loyalty, nextTurn, pickModes, pt, ref, registryOf, settle, spawn, table, toHand, tokensNamed } from "./harness.js";

interface PlaneRecord {
  readonly name: string;
  readonly set: string;
  readonly type_line: string;
  readonly oracle_text: string;
}
const PLANES: readonly PlaneRecord[] = (
  JSON.parse(readFileSync(new URL("../../data/oracle/planes.json", import.meta.url), "utf8")) as { cards: PlaneRecord[] }
).cards;

const faceUpNames = (game: Game): string[] =>
  (game.state.planechase?.faceUp ?? []).map(({ object }) => game.state.objects[object].cardName);

const rollCost = (game: Game): string | undefined => {
  const offer = game.legalActions(A).find((a) => a.kind === "roll-planar-die");
  return offer?.kind === "roll-planar-die" ? offer.cost : undefined;
};

const lastPlanarFace = (game: Game): PlanarFace | undefined => {
  for (let i = game.state.eventLog.length - 1; i >= 0; i -= 1) {
    const e = game.state.eventLog[i];
    if (e.type === "dice-rolled" && e.planar !== undefined) return e.planar;
  }
  return undefined;
};

/** A Planechase table, alice's turn 1 main phase, whose first roll of the planar die comes up
 * `face`: the seed is searched for (the die is the game's own random stream). */
function tableRolling(face: PlanarFace, planarDeck: readonly string[], opts: { ownRegistry?: boolean } = {}) {
  for (let seed = 1; seed < 200; seed += 1) {
    const t = table({ seed, planarDeck, ...opts });
    const probe = table({ seed, planarDeck, ...opts });
    probe.game.dispatch({ type: "roll-planar-die", player: A });
    if (lastPlanarFace(probe.game) === face) return t;
  }
  throw new Error(`no seed under 200 rolls ${face}`);
}

describe("Planechase", () => {
  it("pins every authored plane and phenomenon to its Oracle text and type line", () => {
    const byName = new Map(PLANES.map((p) => [p.name, p]));
    for (const def of PLANE_DEFINITIONS) {
      const printed = byName.get(def.name);
      expect(printed, `${def.name} is in planes.json`).toBeDefined();
      expect(def.text).toBe(printed!.oracle_text);
      const kindred = def.types.includes("kindred") ? "Kindred " : "";
      const typeLine = def.types.includes("phenomenon") ? "Phenomenon" : `${kindred}Plane — ${def.subtypes.join(" ")}`;
      // sAnS mERcY's is printed in the odd case of its name: the same words.
      const cased = (line: string): string => (def.name === "sAnS mERcY" ? line.toLowerCase() : line);
      expect(cased(typeLine), def.name).toBe(cased(printed!.type_line));
      // No mana cost, so colorless (202.2); no supertype; a plane or a
      // phenomenon and nothing else (311.1, 312.1), but for the one Kindred
      // plane, a playtest card (New Coopenna).
      expect([def.manaCost ?? null, def.colors, def.supertypes ?? []], def.name).toEqual([null, [], []]);
      expect(def.types.filter((type) => type !== "kindred").length, def.name).toBe(1);
    }
  });

  it("refuses a plane or phenomenon in a player's deck (901.3)", () => {
    const registry = registryOf(table().game);
    const result = validateCommanderDeck({ commanders: ["Atraxa, Praetors' Voice"], cards: ["Krosa", "Mutual Epiphany"], size: 3 }, registry);
    expect(result.violations.join("; ")).toMatch(/"Krosa" is a plane .*planar deck.*"Mutual Epiphany" is a phenomenon/);
  });

  it("says what's wrong with a communal planar deck (901.15a)", () => {
    expect(planarDeckProblems(["Krosa", "Krosa"], 2).join(" ")).toMatch(/at least 20.*different name/);
    expect(planarDeckProblems(["Krosa", "Nowhere"], 2).join(" ")).toMatch(/not a plane or phenomenon the engine plays: Nowhere/);
  });

  it("keeps the lists of names a page and a room read by the cards themselves", () => {
    expect(PLANE_NAMES).toEqual(PLANE_DEFINITIONS.map((d) => d.name));
    expect(PHENOMENON_NAMES).toEqual(PLANE_DEFINITIONS.filter(isPhenomenon).map((d) => d.name));
    const playtest = PLANES.filter((p) => p.set === "ounk").map((p) => p.name);
    expect([...PLAYTEST_PLANE_NAMES].sort()).toEqual(playtest.sort());
  });

  it("deals a room a legal communal deck, the same one from the same seed, the playtest cards only when asked for (901.15a)", () => {
    const playtest = new Set(PLAYTEST_PLANE_NAMES);
    const planesOf = (deck: readonly string[]) => deck.filter((name) => !PHENOMENON_NAMES.includes(name));
    for (const players of [2, 3, 4]) {
      const deck = communalPlanarDeck(players, 7);
      expect(planarDeckProblems(deck, players)).toEqual([]);
      expect(communalPlanarDeck(players, 7)).toEqual(deck);
      expect(deck.filter((name) => playtest.has(name))).toEqual([]);
      const all = communalPlanarDeck(players, 7, { playtest: true });
      expect(planarDeckProblems(all, players)).toEqual([]);
      expect(planesOf(all)).toEqual(planesOf(PLANE_NAMES));
    }
  });

  it("turns up the starting plane once hands are kept, passing a phenomenon to the bottom (901.5)", () => {
    const { game } = table({ planarDeck: ["Mutual Epiphany", "Krosa", "Tazeem"] });
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    expect(game.state.planechase?.deck).toEqual(["Tazeem", "Mutual Epiphany"]);
    expect(game.state.planechase?.controller).toBe(A);
    // Nothing turned up this way triggers: nobody drew four.
    expect(hand(game, A).length).toBe(hand(table().game, A).length);
    // Its static ability affects the game from the command zone (901.7).
    const bear = spawn(game, "Grizzly Bears", B);
    expect(pt(game, bear)).toEqual({ power: 4, toughness: 4 });
  });

  it("gives the planar controller the face-up plane, following the active player (311.5)", () => {
    const { game } = table({ planarDeck: ["Krosa", "Tazeem"] });
    nextTurn(game);
    expect(game.state.planechase?.controller).toBe(B);
    const plane = game.state.planechase!.faceUp[0].object;
    expect(game.state.objects[plane].controller).toBe(B);
  });

  it("passes the planar controller to the next player when theirs leaves the game (311.5)", () => {
    const { game } = table({ players: 3, planarDeck: ["Krosa", "Tazeem"] });
    game.debugApplyEffect(B, { kind: "lose-game", target: 0 }, [ref(A)]);
    settle(game);
    expect(game.state.players[A].hasLost).toBe(true);
    expect(game.state.planechase?.controller).toBe(B);
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    expect(game.state.objects[game.state.planechase!.faceUp[0].object].controller).toBe(B);
    void C;
  });

  it("rolls the planar die as a special action: {0}, then {1}, only in your main phase with the stack empty (901.9)", () => {
    const { game } = table({ planarDeck: ["Gavony", "Tazeem"] });
    expect(rollCost(game)).toBe("{0}");
    game.dispatch({ type: "roll-planar-die", player: A });
    settle(game);
    expect(lastPlanarFace(game)).toBeDefined();
    // No mana for the second roll.
    expect(rollCost(game)).toBeUndefined();
    lands(game, "Wastes", 3);
    expect(rollCost(game)).toBe("{1}");
    // Never in someone else's turn.
    expect(game.canDispatch({ type: "roll-planar-die", player: B })).not.toBeNull();
  });

  it("has no planar die outside a Planechase game (901.3)", () => {
    const { game } = table();
    expect(rollCost(game)).toBeUndefined();
    expect(game.state.planechase).toBeUndefined();
  });

  it("planeswalks on the Planeswalker symbol: the plane to the bottom, the next one up (701.31, 901.8)", () => {
    const { game } = tableRolling("planeswalker", ["Krosa", "Panopticon", "Tazeem"]);
    const before = game.state.planechase!.faceUp[0].object;
    const drawn = hand(game, A).length;
    game.dispatch({ type: "roll-planar-die", player: A });
    settle(game);
    expect(faceUpNames(game)).toEqual(["Panopticon"]);
    expect(game.state.planechase?.deck).toEqual(["Tazeem", "Krosa"]);
    // Panopticon's "when you planeswalk to" drew a card; Krosa's +2/+2 is gone.
    expect(hand(game, A).length).toBe(drawn + 1);
    expect(game.state.planechase!.faceUp[0].object).not.toBe(before);
    expect(pt(game, spawn(game, "Grizzly Bears"))).toEqual({ power: 2, toughness: 2 });
  });

  it("makes chaos ensue on the chaos symbol: the plane's chaos ability (311.7)", () => {
    const { game } = tableRolling("chaos", ["Tazeem", "Krosa"]);
    lands(game, "Wastes", 3);
    const drawn = hand(game, A).length;
    game.dispatch({ type: "roll-planar-die", player: A });
    settle(game);
    // "Draw a card for each land you control."
    expect(hand(game, A).length).toBe(drawn + 3);
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
  });

  it("triggers \"whenever you roll the planar die\" on every roll (Ten Wizards Mountain)", () => {
    const { game, a } = tableRolling("blank", ["Ten Wizards Mountain", "Krosa"]);
    const bear = spawn(game, "Grizzly Bears");
    a.chooseTargetsFn = () => [ref(bear)];
    game.dispatch({ type: "roll-planar-die", player: A });
    settle(game);
    expect(pt(game, bear)).toEqual({ power: 3, toughness: 3 });
  });

  it("encounters a phenomenon, then planeswalks away once its ability has left the stack (312.5, 312.7)", () => {
    const { game } = tableRolling("planeswalker", ["Krosa", "Mutual Epiphany", "Tazeem"]);
    const drawn = { a: hand(game, A).length, b: hand(game, B).length };
    game.dispatch({ type: "roll-planar-die", player: A });
    settle(game);
    expect(hand(game, A).length).toBe(drawn.a + 4);
    expect(hand(game, B).length).toBe(drawn.b + 4);
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    expect(game.state.planechase?.deck).toEqual(["Krosa", "Mutual Epiphany"]);
  });

  it("fires \"when you planeswalk away from\" off the plane turned face down (Sanctum of Serra)", () => {
    const { game } = tableRolling("planeswalker", ["Sanctum of Serra", "Tazeem"]);
    const bear = spawn(game, "Grizzly Bears", B);
    game.dispatch({ type: "roll-planar-die", player: A });
    settle(game);
    expect(game.state.objects[bear].zone).toBe("graveyard");
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
  });

  it("lets a spell planeswalk and make chaos ensue — only the planar controller planeswalks (701.31a)", () => {
    const { game } = table({ ownRegistry: true, planarDeck: ["Tazeem", "Panopticon"] });
    game.registry.register(
      defineCard({ name: "Test Planeswalk", manaCost: "{0}", colors: [], types: ["instant"], text: "Planeswalk.", effect: { kind: "planeswalk" } }),
    );
    // Bob's planeswalk on Alice's turn does nothing: she is the planar controller.
    const bobs = toHand(game, "Test Planeswalk", B);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, bobs, { player: B });
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    cast(game, toHand(game, "Test Planeswalk"));
    expect(faceUpNames(game)).toEqual(["Panopticon"]);
  });

  it("plays Will of the Planeswalkers: more votes for planeswalk planeswalks, a tie makes chaos ensue (Path of the Ghosthunter)", () => {
    const walked = table({ planarDeck: ["Tazeem", "Panopticon"] });
    lands(walked.game, "Plains", 4);
    pickModes(walked.a, 0);
    pickModes(walked.b, 0);
    cast(walked.game, toHand(walked.game, "Path of the Ghosthunter"), { x: 2 });
    settle(walked.game);
    expect(faceUpNames(walked.game)).toEqual(["Panopticon"]);
    expect(tokensNamed(walked.game, "Spirit Token", A)).toBe(2);

    const tied = table({ planarDeck: ["Tazeem", "Panopticon"] });
    lands(tied.game, "Plains", 3);
    pickModes(tied.a, 0);
    pickModes(tied.b, 1);
    const drawn = hand(tied.game, A).length;
    cast(tied.game, toHand(tied.game, "Path of the Ghosthunter"), { x: 1 });
    settle(tied.game);
    // Tazeem's chaos ability: a card for each of her three lands.
    expect(faceUpNames(tied.game)).toEqual(["Tazeem"]);
    expect(hand(tied.game, A).length).toBe(drawn + 3);
  });

  it("brings the whole planar deck into a restarted game, and turns up a new starting plane (727.2, 901.5)", () => {
    const { game } = table({ planarDeck: ["Krosa", "Tazeem", "Gavony"] });
    const karn = spawn(game, "Karn Liberated");
    loyalty(game, karn, -14, { atLeast: 14 });
    expect(game.state.restarts).toBe(1);
    const pc = game.state.planechase!;
    expect(pc.faceUp).toHaveLength(1);
    expect([...faceUpNames(game), ...pc.deck].sort()).toEqual(["Gavony", "Krosa", "Tazeem"]);
    expect(pc.controller).toBe(A);
  });

  it("has a planar roll trigger \"whenever you roll one or more dice\" but no result to test (706.7)", () => {
    const planar = { player: A, sides: 6, results: [], modifier: 0, total: 0, planar: "chaos" as const };
    expect(matchingDice(planar, undefined)).toEqual([0]);
    expect(matchingDice(planar, { atLeast: 1 })).toEqual([]);
    expect(matchingDice(planar, { natural: "highest" })).toEqual([]);
  });

  it("makes the Path sorceries' and TARDIS's planeswalk do nothing outside Planechase", () => {
    const { game } = table();
    lands(game, "Island", 5);
    const drawn = hand(game, A).length;
    const path = toHand(game, "Path of the Enigma");
    cast(game, path, { targets: [{ kind: "player", player: A }] });
    expect(game.state.planechase).toBeUndefined();
    expect(game.state.objects[path].zone).toBe("graveyard");
    expect(hand(game, A).length).toBe(drawn + 4);
  });
});

void ({} as ObjectId);

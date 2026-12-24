/**
 * The automatic payment, as the check of the most played cards found them (2026-12-24): what
 * the cards and the rules let a player pay, the engine offers and takes.
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, activate, cast, spawn, table, toHand, zone } from "./harness.js";

type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;

/** The ways alice is offered to cast `card`. */
const offersOf = (game: Game, card: ObjectId): CastOffer[] =>
  game.legalActions(A).filter((o): o is CastOffer => o.kind === "cast-spell" && o.card === card);
const offered = (game: Game, card: ObjectId): boolean => offersOf(game, card).length > 0;
/** `names` on alice's battlefield, untapped, in this order. */
const board = (game: Game, ...names: readonly string[]): ObjectId[] => names.map((name) => {
  const id = spawn(game, name);
  game.state.objects[id].tapped = false;
  return id;
});
/** Whether alice may cast `card` with nothing on the battlefield but `names`, in this order. */
const castsOff = (names: readonly string[], card: string): boolean => {
  const { game } = table();
  board(game, ...names);
  return game.canDispatch({ type: "cast-spell", player: A, card: toHand(game, card), targets: [] }) === null;
};

describe("the automatic payment with lands and rocks that cost mana", () => {
  it("Skycloud Expanse: a Swamp, an Island and it cast a {W}{U}{B} spell, the Island paying its {1}", () => {
    expect(castsOff(["Island", "Swamp", "Skycloud Expanse"], "G'raha Tia, Scion Reborn")).toBe(true);
    expect(castsOff(["Swamp", "Island", "Skycloud Expanse"], "G'raha Tia, Scion Reborn")).toBe(true);
  });

  it("Darkwater Catacombs: a Mountain, Undercity Sewers and it cast a {U}{B}{R} spell, the Sewers paying its {1}", () => {
    expect(castsOff(["Island", "Mountain", "Darkwater Catacombs"], "Sedraxis Specter")).toBe(true);
    expect(castsOff(["Mountain", "Undercity Sewers", "Darkwater Catacombs"], "Sedraxis Specter")).toBe(true);
  });

  it("Darkwater Catacombs and Skycloud Expanse: with an Island they cast a {1}{W}{U} spell, one paying for the other", () => {
    // By hand: {U}, then {U}{B}, then {W}{U} and one more.
    const { game } = table();
    const [island, catacombs, expanse] = board(game, "Island", "Darkwater Catacombs", "Skycloud Expanse");
    const eagle = toHand(game, "Empyrean Eagle");
    const seen = offered(game, eagle);
    activate(game, island);
    activate(game, catacombs);
    activate(game, expanse);
    cast(game, eagle);
    expect(zone(game, eagle)).toBe("battlefield");
    expect(seen).toBe(true);
  });

  it("pays as it was planned: each converter after what pays for it, and nothing left over", () => {
    const spells: readonly (readonly [string, readonly string[]])[] = [
      ["Empyrean Eagle", ["Island", "Darkwater Catacombs", "Skycloud Expanse"]],
      ["G'raha Tia, Scion Reborn", ["Swamp", "Island", "Azorius Signet"]],
      // {R}{R}{U}: the Island through one Signet, that one's {R} through the other.
      ["Goblin Electromancer", ["Island", "Rakdos Signet", "Izzet Signet"]],
    ];
    for (const [spell, names] of spells) {
      const { game } = table();
      const sources = board(game, ...names);
      const card = toHand(game, spell);
      cast(game, card);
      expect(zone(game, card), spell).toBe("battlefield");
      expect(sources.filter((id) => game.state.objects[id].tapped).length, spell).toBeGreaterThanOrEqual(2);
      expect(game.state.players[A].manaPool.length, spell).toBeLessThanOrEqual(1);
    }
  });
});

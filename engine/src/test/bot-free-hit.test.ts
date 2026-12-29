import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { A, B, spawn, table } from "./harness.js";

/**
 * In a duel a point of damage scores just what a creature that could hold off
 * an attack does, however few there are to hold off, and the tie stayed home:
 * a Ledger Shredder and four Faeries in six turns of 301 (kept games,
 * 2026-12-28).
 */
const sent = (mine: readonly string[], theirs: readonly string[], life = 40): readonly string[] => {
  const { game } = table({ life: 40 });
  game.state.players[A].life = life;
  for (const name of mine) spawn(game, name);
  for (const name of theirs) spawn(game, name, B);
  game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
  return new EvalBotController(A, game.registry)
    .declareAttackers(game.controllerView(A))
    .map((d) => game.state.objects[d.attacker]!.cardName)
    .sort();
};

describe("a one-power creature nothing over there can block", () => {
  const BLADES = ["Slither Blade", "Slither Blade", "Slither Blade"];

  it("attacks where those at home still stop their one creature, and one more", () => {
    expect(sent(BLADES, ["Eager Cadet"])).toEqual(["Slither Blade"]);
  });

  it("joins the attack there is", () => {
    expect(sent([...BLADES, "Wind Drake"], ["Eager Cadet"])).toEqual(["Slither Blade", "Wind Drake"]);
  });

  it("stays home with nothing to spare for a creature still to come", () => {
    expect(sent(["Slither Blade", "Slither Blade"], ["Eager Cadet"])).toEqual([]);
    expect(sent(BLADES, ["Eager Cadet", "Eager Cadet"])).toEqual([]);
  });

  it("stays home on the last of our life", () => {
    expect(sent(BLADES, ["Eager Cadet"], 14)).toEqual([]);
  });

  it("stays home with a {T} ability of its own", () => {
    // Thornwind Faeries: "{T}: This creature deals 1 damage to any target."
    expect(sent(["Thornwind Faeries", "Thornwind Faeries", "Thornwind Faeries"], ["Eager Cadet"])).toEqual([]);
  });
});

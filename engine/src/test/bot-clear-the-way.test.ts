import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import type { Action } from "../actions.js";
import { A, B, spawn, table } from "./harness.js";
import { asPlayerId } from "../primitives.js";

const C = asPlayerId("carol");

/**
 * Blockers cleared before combat because the attack behind it kills, on
 * boards where something held the spell back (2026-12-17, after a win a
 * person made and the bot missed): what v2 plays first in its main phase,
 * two Craw Wurms ready and Bob dead if nothing blocks them.
 */
function first(card: string, lands: number, life: number, opts: { mine?: string[]; carol?: string[] } = {}) {
  const { game } = table({ players: 3, life: 40, deck: "Mountain" });
  for (let i = 0; i < lands; i += 1) spawn(game, "Mountain", A);
  for (const name of ["Craw Wurm", "Craw Wurm", ...(opts.mine ?? [])]) game.state.objects[spawn(game, name, A)]!.summoningSick = false;
  for (let i = 0; i < 3; i += 1) spawn(game, "Grizzly Bears", B);
  for (const name of opts.carol ?? ["Craw Wurm", "Craw Wurm"]) spawn(game, name, C);
  game.state.players[B]!.life = life;
  game.state.zones.perPlayer[A]!.hand = [];
  game.debugSpawn(card, A, "hand");
  const act = (): Action => new EvalBotController(A, game.registry, {}).act(game.controllerView(A));
  return { game, act };
}

describe("the way cleared for an attack that kills", () => {
  it("by a sweep of one player's creatures, at the player it kills", () => {
    const action = first("Flame Wave", 7, 16).act();
    expect(action).toMatchObject({ type: "cast-spell", targets: [{ kind: "player", player: B }] });
  });

  it("by an X that kills the blockers and not our attackers", () => {
    const action = first("Earthquake", 5, 14).act();
    expect(action.type).toBe("cast-spell");
    expect((action as { xValue?: number }).xValue).toBeGreaterThanOrEqual(2);
    expect((action as { xValue?: number }).xValue).toBeLessThan(4);
  });

  it("by a sweep that takes a small attacker of ours too", () => {
    expect(first("Pyroclasm", 2, 12, { mine: ["Grizzly Bears"] }).act().type).toBe("cast-spell");
  });

  it("by a sweep paid for with our least creature", () => {
    const { game, act } = first("Soul Immolation", 5, 16, { mine: ["Grizzly Bears"] });
    const cast = act();
    expect(cast.type).toBe("cast-spell");
    game.dispatch(cast);
    expect(game.state.awaiting?.kind).toBe("choose-permanents");
    const paid = act() as { permanents?: readonly string[] };
    expect(paid.permanents?.map((id) => game.state.objects[id as never]?.cardName)).toEqual(["Grizzly Bears"]);
  });
});

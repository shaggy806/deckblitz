import { describe, expect, it } from "vitest";

import { HeuristicBotController } from "../controller.js";
import type { LegalAction } from "../actions.js";
import type { GameState } from "../state.js";
import { A, B, spawn, table } from "./harness.js";

class Asked extends HeuristicBotController {
  holds(state: GameState, offer: LegalAction): boolean {
    return this.holdsCommanderFromPinger(state, offer);
  }
}

/** Thalia, cast once already, with `card` on Bob's side and three Mountains. */
function held(card: string, life = 40): boolean {
  const { game } = table({ life: 40, commanders: ["Thalia, Guardian of Thraben"] });
  game.state.players[A]!.commanderCastCounts["Thalia, Guardian of Thraben"] = 1;
  game.state.players[B]!.life = life;
  for (let i = 0; i < 3; i += 1) spawn(game, "Mountain", B);
  spawn(game, card, B);
  const thalia = Object.values(game.state.objects).find((o) => o?.isCommander === true && o.owner === A)!.id;
  return new Asked(A, game.registry).holds(game.state, { kind: "cast-spell", card: thalia, cardName: "Thalia, Guardian of Thraben" } as unknown as LegalAction);
}

describe("a commander kept from an opponent's damage ability", () => {
  it("is kept from one that costs nothing", () => {
    expect(held("Prodigal Pyromancer")).toBe(true);
  });
  it("isn't from one that costs life or a card", () => {
    expect(held("Aetherflux Reservoir", 30)).toBe(false);
    expect(held("Seismic Assault")).toBe(false);
  });
});

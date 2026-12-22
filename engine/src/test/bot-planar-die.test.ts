import { describe, expect, it } from "vitest";
import { EvalBotController } from "../bot/eval-bot.js";
import { withHiddenCards } from "../bot/determinize.js";
import { withPlanarFace } from "../planechase.js";
import type { Game } from "../game.js";
import { A, lands, spawn, table } from "./harness.js";

/** What the bot does with its main phase, `rngState` the real game's: its
 * land for the turn played, so what it does isn't that. */
function plays(game: Game, rngState?: number) {
  if (rngState !== undefined) game.state.rngState = rngState;
  game.state.zones.perPlayer[A].hand = game.state.zones.perPlayer[A].hand.filter((id) => game.state.objects[id].cardName !== "Wastes");
  const bot = new EvalBotController(A, game.registry, { maxSimulations: 40, timeBudgetMs: Infinity });
  return bot.act(game.controllerView(A));
}

describe("a bot and the planar die (rule 901.9)", () => {
  it("rolls for free where chaos is good for it, whatever the real die would show", () => {
    // Goldmeadow's chaos makes a Goat; the next plane is as good for one
    // player as for another.
    const { game } = table({ planarDeck: ["Goldmeadow", "Krosa", "Tazeem", "Lethe Lake"], life: 40 });
    for (const face of ["blank", "chaos", "planeswalker"] as const) {
      const real = withPlanarFace(game.state, face).rngState;
      expect(plays(game, real).type, face).toBe("roll-planar-die");
    }
  });

  it("casts what its mana is for before it pays for another roll", () => {
    const { game } = table({ planarDeck: ["Goldmeadow", "Krosa", "Tazeem", "Lethe Lake"], life: 40 });
    game.dispatch({ type: "roll-planar-die", player: A });
    game.advanceUntil((s) => s.priority.holder === A && s.zones.shared.stack.length === 0 && s.awaiting === null);
    lands(game, "Forest", 3);
    spawn(game, "Grizzly Bears", A);
    const wurm = game.debugSpawn("Trained Armodon", A, "hand");
    const action = plays(game);
    expect(action).toMatchObject({ type: "cast-spell", card: wurm });
  });

  it("can't tell which plane is next", () => {
    const { game } = table({ planarDeck: ["Krosa", "Tazeem", "Goldmeadow", "Lethe Lake", "Gavony", "Panopticon"] });
    const seen = (state: typeof game.state) => withHiddenCards(state, game.registry, A).planechase?.deck;
    const turned = { ...game.state, planechase: { ...game.state.planechase!, deck: [...game.state.planechase!.deck].reverse() } };
    expect(seen(turned)).toEqual(seen(game.state));
    expect([...(seen(game.state) ?? [])].sort()).toEqual([...game.state.planechase!.deck].sort());
  });
});

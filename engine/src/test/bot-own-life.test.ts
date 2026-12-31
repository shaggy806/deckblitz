/**
 * The quick bot with little life left (`LightActingController.propose`): it
 * plays nothing that loses it the game by itself. The full bot is asked the
 * same, whose search has always seen it.
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { LightActingController } from "../bot/simulate.js";
import type { PlayerController } from "../controller.js";
import type { CardRegistry } from "../cards.js";
import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";
import { A, B, table } from "./harness.js";

type Bot = new (player: PlayerId, registry: CardRegistry) => PlayerController;
const BOTS: readonly (readonly [string, Bot])[] = [["the quick bot", LightActingController], ["the full bot", EvalBotController]];

/** Alice's main phase at `life`, `mine` out for her and `hand` in hand. */
function at(life: number, mine: readonly string[], hand: readonly string[]): Game {
  const { game } = table({ life: 40, players: 4 });
  const own = game.state.zones.perPlayer[A];
  for (const id of own.hand) game.state.objects[id]!.zone = "library";
  own.library.push(...own.hand);
  own.hand.length = 0;
  for (const name of mine) game.debugSpawn(name, A, "battlefield", { summoningSick: false });
  for (const name of hand) game.debugSpawn(name, A, "hand");
  game.state.players[A].life = life;
  return game;
}
const asked = (game: Game, Bot: Bot): string => {
  const action = new Bot(A, game.registry).act(game.controllerView(A)) as { readonly type: string; readonly card?: number; readonly source?: number };
  const id = (action.card ?? action.source) as never;
  return id === undefined ? action.type : game.state.objects[id].cardName;
};

describe("a play that would lose us the game", () => {
  const swamps = Array<string>(4).fill("Swamp");

  it.each(BOTS)("isn't a creature back for more life than there is (%s)", (_name, Bot) => {
    // Razaketh, the Foulblooded costs 8.
    const game = (life: number): Game => {
      const board = at(life, swamps, ["Reanimate"]);
      board.debugSpawn("Razaketh, the Foulblooded", B, "graveyard");
      return board;
    };
    expect(asked(game(8), Bot)).toBe("pass-priority");
    expect(asked(game(10), Bot)).toBe("Reanimate");
  });

  it.each(BOTS)("isn't The One Ring's next counter where the upkeep takes them all (%s)", (_name, Bot) => {
    const game = (life: number): Game => {
      const board = at(life, ["The One Ring"], []);
      const ring = Object.values(board.state.objects).find((o) => o.cardName === "The One Ring")!;
      ring.counters = { burden: 4 };
      return board;
    };
    expect(asked(game(5), Bot)).toBe("pass-priority");
    expect(asked(game(40), Bot)).toBe("The One Ring");
  });
});

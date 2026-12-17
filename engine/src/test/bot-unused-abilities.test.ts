// Abilities the bots never used whatever the board (the ability census,
// 2026-12-16), each on a board where a player uses it.
import { describe, expect, it } from "vitest";

import { cashesInRock } from "../bot/cash-in.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { relevantXsOn } from "../bot/relevant-x.js";
import { createDefaultRegistry } from "../cards.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import { spawn, table } from "./harness.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

/** What v2 activates at once, by the source's name; `null` for anything else. */
function activates(game: Game): string | null {
  game.state.zones.perPlayer[A]!.hand = [];
  const action = new EvalBotController(A, registry, {}).act(game.controllerView(A));
  return action.type === "activate-ability" ? (game.state.objects[action.source]?.cardName ?? null) : null;
}

const lands = (game: Game, name: string, count: number): void => {
  for (let i = 0; i < count; i += 1) spawn(game, name, A);
};

describe("a look at the next cards", () => {
  it("is taken with mana to spare", () => {
    const { game } = table({ life: 40, deck: "Craw Wurm" });
    lands(game, "Plains", 4);
    spawn(game, "Crystal Ball", A);
    expect(activates(game)).toBe("Crystal Ball");
  });
});

describe("a free draw and discard", () => {
  /** What v2 does in its `step` with a card in hand and `name` out. */
  const uses = (name: string, step: "precombat-main" | "postcombat-main"): string | null => {
    const { game } = table({ life: 40, deck: "Craw Wurm", step });
    spawn(game, name, A);
    game.debugSpawn("Craw Wurm", A, "hand");
    const action = new EvalBotController(A, registry, {}).act(game.controllerView(A));
    return action.type === "activate-ability" ? (game.state.objects[action.source]?.cardName ?? null) : null;
  };
  it("is taken once the turn has nothing else for it", () => {
    expect(uses("Matzalantli, the Great Door", "postcombat-main")).toBe("Matzalantli, the Great Door");
  });
  it("is not a creature's that could block", () => {
    expect(uses("Merfolk Looter", "postcombat-main")).toBeNull();
  });
});

describe("a mana rock that can be a card", () => {
  it("is cashed in past the lands a turn spends, and kept before", () => {
    const cashed = (count: number): string | null => {
      const { game } = table({ life: 40, deck: "Craw Wurm" });
      lands(game, "Forest", count);
      spawn(game, "Mind Stone", A);
      return activates(game);
    };
    expect(cashed(13)).toBe("Mind Stone");
    expect(cashed(4)).toBeNull();
  });
  it("is told from one that isn't", () => {
    expect(cashesInRock(registry.get("Mind Stone"))).toBe(true);
    expect(cashesInRock(registry.get("Sol Ring"))).toBe(false);
  });
});

describe("a land that becomes an X/X", () => {
  it("is offered the X it needn't pay for itself first", () => {
    const { game } = table();
    lands(game, "Forest", 7);
    const lair = spawn(game, "Lair of the Hydra", A);
    game.state.objects[lair]!.tapped = false;
    const legal = game
      .controllerView(A)
      .legalActions()
      .find((l) => l.kind === "activate-ability" && l.source === lair && l.xCost !== undefined);
    if (legal?.kind !== "activate-ability") throw new Error("not offered");
    expect(relevantXsOn(game.state, registry, A)(legal, [])).toEqual([6, 7]);
  });
});

describe("\"you may … when you do\"", () => {
  it("is weighed with what follows it", () => {
    const answer = (foe: boolean) => {
      const { game } = table();
      const grist = spawn(game, "Grist, the Hunger Tide", A);
      game.state.objects[grist]!.counters = { loyalty: 4 };
      spawn(game, "Llanowar Elves", A);
      if (foe) spawn(game, "Craw Wurm", B);
      game.dispatch({ type: "activate-ability", player: A, source: grist, abilityIndex: 1, targets: [] });
      game.advanceUntil((s) => s.awaiting !== null);
      return new HeuristicBotController(A, registry).act(game.controllerView(A));
    };
    expect(answer(true)).toMatchObject({ type: "choose-modes", modes: [0] });
    expect(answer(false)).toMatchObject({ type: "choose-modes", modes: [] });
  });
});

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { laterUse } from "../bot/exiled-for-later.js";
import { createDefaultRegistry } from "../cards.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import { A, lands, table, toHand, toLibrary } from "./harness.js";

/**
 * A card exiled for its source to use later (`bot/exiled-for-later.ts`) is
 * picked for that use. Animar's bot hid Command Tower under Mosswort Bridge
 * with a Dragon beside it (the user's Liliana game, 352VY-1, 2026-12-15).
 */
const registry = createDefaultRegistry();

describe("a card exiled for later", () => {
  it("is read by what its source does with it", () => {
    const uses = (names: readonly string[]) => names.map((name) => laterUse(registry.get(name)));
    expect(uses(["Mosswort Bridge", "Cemetery Tampering", "Evercoat Ursine", "Isochron Scepter"])).toEqual(Array(4).fill("cast"));
    expect(uses(["Summoner's Egg", "Clone Shell"])).toEqual(["creature", "creature"]);
    expect(uses(["Soul Foundry", "Semblance Anvil"])).toEqual(["copy", "discount"]);
    // To a hand, for a colour, and nothing exiled at all.
    expect(uses(["Watcher for Tomorrow", "Chrome Mox", "Divination"])).toEqual([null, null, null]);
  });

  /** What each bot takes when `source` enters with `cards` on top of Alice's library, or in her hand, two lands out. */
  const picks = (source: string, cards: readonly string[], from: "library" | "hand"): string[][] => {
    const game: Game = table({ players: 4 }).game;
    const zones = game.state.zones.perPlayer[A];
    zones.hand = [];
    lands(game, "Forest", 2);
    const ids = cards.map((name) => (from === "library" ? toLibrary(game, name) : toHand(game, name)));
    if (from === "library") zones.library = [...ids, ...zones.library.filter((id) => !ids.includes(id))];
    game.debugSpawn(source, A, "battlefield", { announceEntry: true });
    game.advanceUntil((s) => s.awaiting?.kind === "choose-from-zone" && s.awaiting.player === A);
    return [new HeuristicBotController(A, game.registry), new EvalBotController(A, game.registry)].map((bot) => {
      const action = bot.act(game.controllerView(A));
      return action.type === "choose-from-zone" ? action.chosen.map((id) => game.state.objects[id].cardName) : [];
    });
  };
  const both = (name: string | null): string[][] => (name === null ? [[], []] : [[name], [name]]);

  it("is the dearest spell to be cast for nothing, never a land or an {X}", () => {
    expect(picks("Mosswort Bridge", ["Farseek", "Command Tower", "Shivan Dragon", "Llanowar Elves"], "library")).toEqual(both("Shivan Dragon"));
    expect(picks("Cemetery Tampering", ["Counterspell", "Fireball", "Hill Giant", "Island", "Swamp"], "library")).toEqual(both("Hill Giant"));
  });

  it("is a creature where only a creature comes back, and nothing with none", () => {
    expect(picks("Summoner's Egg", ["Farseek", "Craw Wurm", "Forest"], "hand")).toEqual(both("Craw Wurm"));
    expect(picks("Summoner's Egg", ["Farseek", "Forest"], "hand")).toEqual(both(null));
  });

  it("goes under an Isochron Scepter, and a spare creature under a Semblance Anvil in a creature deck", () => {
    expect(picks("Isochron Scepter", ["Opt", "Lightning Helix", "Forest"], "hand")).toEqual(both("Lightning Helix"));
    const under = picks("Semblance Anvil", ["Llanowar Elves", "Shivan Dragon", "Hill Giant", "Farseek"], "hand");
    expect(under[0]).toEqual(under[1]);
    expect(registry.get(under[0]![0]!).types).toContain("creature");
  });
});

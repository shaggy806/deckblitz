import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { LightActingController } from "../bot/simulate.js";
import type { PlayerController } from "../controller.js";
import type { CardRegistry } from "../cards.js";
import type { PlayerId } from "../primitives.js";
import { A, table } from "./harness.js";

/**
 * The game's first land with one untapped land in hand: a one-drop that does
 * nothing by itself yet costs the two-drop its turn, as the land that enters
 * tapped then comes down on turn two. Hardened Scales went before the Temple
 * with Farseek in hand, 2 points of win chance worse, and Peter Parker's Camera
 * before a Bridge with two Signets (kept games 7B4CR-1 turn 3 and K2C24-1 turn
 * 2, 2026-12-28).
 */
const firstLand = (
  hand: readonly string[],
  Bot: new (player: PlayerId, registry: CardRegistry) => PlayerController = EvalBotController,
  out: readonly string[] = [],
): string => {
  const { game } = table({ life: 40, players: 4 });
  const own = game.state.zones.perPlayer[A];
  for (const id of own.hand) game.state.objects[id]!.zone = "library";
  own.library.push(...own.hand);
  own.hand.length = 0;
  for (const name of hand) game.debugSpawn(name, A, "hand");
  for (const name of out) game.debugSpawn(name, A);
  const action = new Bot(A, game.registry).act(game.controllerView(A));
  return action.type === "play-land" ? game.state.objects[action.card]!.cardName : action.type;
};

describe("the first land, with one that enters tapped in hand", () => {
  it("is the tapped one before a card that does nothing yet", () => {
    expect(firstLand(["Forest", "Hardened Scales", "Temple of Enlightenment", "Farseek", "Lyra Dawnbringer"])).toBe("Temple of Enlightenment");
    expect(firstLand(["Forest", "Peter Parker's Camera", "Thornglint Bridge", "Simic Signet"])).toBe("Thornglint Bridge");
  });

  it("is the untapped one for a card that works from turn one", () => {
    expect(firstLand(["Forest", "Elvish Mystic", "Temple of Enlightenment", "Farseek"])).toBe("Forest");
    expect(firstLand(["Forest", "Sol Ring", "Temple of Enlightenment", "Farseek"])).toBe("Forest");
    expect(firstLand(["Plains", "Land Tax", "Temple of Enlightenment", "Selesnya Signet"])).toBe("Plains");
  });

  it("is the untapped one with another for turn two, or nothing to cast then", () => {
    expect(firstLand(["Forest", "Forest", "Hardened Scales", "Temple of Enlightenment", "Farseek"])).toBe("Forest");
    expect(firstLand(["Forest", "Hardened Scales", "Temple of Enlightenment", "Lyra Dawnbringer"])).toBe("Forest");
  });

  // It enters tapped, and with no other land out it returns itself: laid first,
  // every turn, a seat with a Forest in hand had no land for the whole game (an
  // average Chatterfang deck, 2026-12-30).
  it("is never one that would return itself", () => {
    const hand = ["Golgari Rot Farm", "Grizzly Bears", "Scurry Oak", "Forest", "Putrefy"];
    for (const Bot of [EvalBotController, LightActingController]) {
      expect(firstLand(hand, Bot)).toBe("Forest");
      expect(firstLand(["Forest", "Swamp", ...hand.slice(0, 3)], Bot)).not.toBe("Golgari Rot Farm");
    }
    expect(firstLand(["Golgari Rot Farm", "Lyra Dawnbringer", "Forest"], LightActingController, ["Forest"])).toBe("Golgari Rot Farm");
  });
});

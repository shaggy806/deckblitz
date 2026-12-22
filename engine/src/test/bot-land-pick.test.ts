/**
 * Which land v1 lays between lands that cast the same this turn (`bestLand`),
 * the pick v2 keeps on every tie: by the colours the hand wants, Command
 * Tower's among them, a land that is a spell in hand last, and one that can
 * enter tapped for nothing first. From games read by eye, 2026-12-22: Command
 * Tower was read as making no colour at all, so it went down last of every tie.
 */

import { describe, expect, it } from "vitest";

import { HeuristicBotController } from "../controller.js";
import { cardManaColors } from "../land-colors.js";
import type { Color } from "../mana.js";
import { A, lands, table, toHand } from "./harness.js";

/** The land v1 lays with `out` on the battlefield and `hand` in hand. */
function laid(out: readonly string[], hand: readonly string[], identity: readonly Color[] = ["W", "U", "B"]): string {
  const { game } = table({ players: 2 });
  game.state.players[A].commanderIdentity = [...identity];
  for (const land of out) lands(game, land, 1);
  game.state.zones.perPlayer[A].hand = [];
  for (const card of hand) toHand(game, card);
  const action = new HeuristicBotController(A, game.registry).act(game.controllerView(A));
  return action.type === "play-land" ? game.state.objects[action.card].cardName : action.type;
}

describe("the land laid among equals", () => {
  it("counts Command Tower as every colour of the commander's", () => {
    expect(laid(["Island"], ["Island", "Command Tower", "Elesh Norn, Grand Cenobite", "Sheoldred, Whispering One"])).toBe("Command Tower");
    // And one on the battlefield as having them all.
    expect(laid(["Command Tower"], ["Otawara, Soaring City", "Command Tower", "Elesh Norn, Grand Cenobite"])).toBe("Command Tower");
  });

  it("and a fetch land as what it finds", () => {
    expect(laid(["Island"], ["Island", "Polluted Delta", "Sheoldred, Whispering One"])).toBe("Polluted Delta");
  });

  it("but not a land whose search finds something else, or for someone else", () => {
    const colors = (name: string): string => [...cardManaColors(table().game.registry.get(name))].sort().join("");
    expect(["Inventors' Fair", "Eye of Ugin", "Ghost Quarter", "Boseiju, Who Endures", "Flagstones of Trokair", "Fabled Passage"].map(colors)).toEqual([
      "",
      "",
      "",
      "G",
      "W",
      "BGRUW",
    ]);
    expect(laid(["Island"], ["Inventors' Fair", "Ancient Den", "Elesh Norn, Grand Cenobite"])).toBe("Ancient Den");
  });

  it("lays a shock land tapped on a turn with nothing to cast", () => {
    expect(laid(["Swamp"], ["Swamp", "Hallowed Fountain", "Sheoldred, Whispering One"])).toBe("Hallowed Fountain");
    expect(laid(["Swamp"], ["Swamp", "Hallowed Fountain", "Sign in Blood"])).toBe("Swamp");
  });
});

/**
 * Which spell the quick bot casts first (`bot/cast-order.ts`). It was the
 * dearest, hardly better than any of them by the search's own scores over
 * 1,500 choices in games with real decks (2026-12-30).
 */
import { describe, expect, it } from "vitest";

import { invalidateComputedCache } from "../characteristics.js";
import { HeuristicBotController } from "../controller.js";
import { A, B, lands, spawn, table, toHand } from "./harness.js";

/** The first spell Alice's quick bot casts from `hand`, with `mana` lands of any colour, in the `round`th round. */
function first(hand: readonly string[], mana: number, { round = 2, theirs = [], life = 40, commander }: { round?: number; theirs?: readonly string[]; life?: number; commander?: string } = {}): string | undefined {
  const { game } = table({ life: 40, ...(commander === undefined ? {} : { commanders: [commander] }) });
  const own = game.state.zones.perPlayer[A];
  for (const id of own.hand) game.state.objects[id]!.zone = "library";
  own.library.push(...own.hand);
  own.hand = [];
  game.state.turn.number = 2 * round - 1;
  game.state.players[A]!.life = life;
  lands(game, "City of Brass", mana);
  for (const name of theirs) spawn(game, name, B);
  for (const name of hand) toHand(game, name);
  invalidateComputedCache();
  const action = new HeuristicBotController(A, game.registry).act(game.controllerView(A));
  return action.type === "cast-spell" ? game.state.objects[action.card]!.cardName : undefined;
}

describe("the first spell of several", () => {
  it("is the mana rock early on, and the bigger body later", () => {
    expect(first(["Arcane Signet", "Centaur Courser"], 3)).toBe("Arcane Signet");
    expect(first(["Arcane Signet", "Centaur Courser"], 3, { round: 9 })).toBe("Centaur Courser");
  });

  it("is a creature by what it is, not by its price", () => {
    // A 2/2 for three, a 3/3 for two.
    expect(first(["Scathe Zombies", "Watchwolf"], 3, { round: 6 })).toBe("Watchwolf");
    expect(first(["Hill Giant", "Serra Angel"], 5, { round: 6 })).toBe("Serra Angel");
  });

  it("is the commander over another like it", () => {
    expect(first(["Hill Giant"], 4, { round: 5, commander: "Isamaru, Hound of Konda" })).toBe("Isamaru, Hound of Konda");
  });

  it("is not an Equipment with nothing to carry it", () => {
    expect(first(["Vulshok Morningstar", "Grizzly Bears"], 2, { round: 5 })).toBe("Grizzly Bears");
  });

  it("is the removal where their creatures are a danger, and not where they aren't", () => {
    expect(first(["Murder", "Centaur Courser"], 3, { round: 9, life: 9, theirs: ["Colossal Dreadmaw", "Colossal Dreadmaw"] })).toBe("Murder");
    expect(first(["Murder", "Centaur Courser"], 3, { round: 9, theirs: ["Grizzly Bears"] })).toBe("Centaur Courser");
  });
});

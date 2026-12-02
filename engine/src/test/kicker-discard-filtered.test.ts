/**
 * A kicker cost of mana and a discard of a kind (rule 702.33a — "Kicker
 * [cost]" is any cost; 601.2h, its card chosen as it's paid): Dralnu's Pet's
 * "Kicker—{2}{B}, Discard a creature card", read back as "the discarded
 * card's mana value" (`{ paid: "discarded" }`).
 */

import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, cast, counters, keywords, lands, table, toHand, zone } from "./harness.js";

const kickedOffer = (game: Game, card: ObjectId) =>
  game
    .legalActions(A)
    .find((a): a is Extract<LegalAction, { kind: "cast-spell" }> => a.kind === "cast-spell" && a.card === card && a.kicked === true);

describe("Dralnu's Pet — Kicker—{2}{B}, Discard a creature card", () => {
  it("is offered kicked only with a creature card in hand besides it", () => {
    const { game } = table();
    lands(game, "Island", 3);
    lands(game, "Swamp", 3);
    const pet = toHand(game, "Dralnu's Pet");
    toHand(game, "Lightning Bolt");
    expect(kickedOffer(game, pet)).toBeUndefined();
    toHand(game, "Grizzly Bears");
    expect(kickedOffer(game, pet)).toBeDefined();
  });

  it("kicked: discards the creature card picked, enters with flying and counters equal to its mana value", () => {
    const { game, a } = table();
    lands(game, "Island", 3);
    lands(game, "Swamp", 3);
    const pet = toHand(game, "Dralnu's Pet");
    const bolt = toHand(game, "Lightning Bolt");
    const bears = toHand(game, "Grizzly Bears");
    const giant = toHand(game, "Hill Giant");
    let offered: readonly ObjectId[] = [];
    a.chooseDiscardsFn = (hand) => {
      offered = hand.map((card) => card.id);
      return [giant];
    };
    cast(game, pet, { kicked: true });
    expect([...offered].sort()).toEqual([bears, giant].sort());
    expect(zone(game, giant)).toBe("graveyard");
    expect(zone(game, bolt)).toBe("hand");
    expect(zone(game, bears)).toBe("hand");
    expect(zone(game, pet)).toBe("battlefield");
    expect(counters(game, pet)).toBe(4);
    expect(keywords(game, pet)).toContain("flying");
  });

  it("unkicked: no discard, no flying, no counters", () => {
    const { game } = table();
    lands(game, "Island", 3);
    const pet = toHand(game, "Dralnu's Pet");
    const bears = toHand(game, "Grizzly Bears");
    cast(game, pet);
    expect(zone(game, bears)).toBe("hand");
    expect(counters(game, pet)).toBe(0);
    expect(keywords(game, pet)).not.toContain("flying");
  });
});

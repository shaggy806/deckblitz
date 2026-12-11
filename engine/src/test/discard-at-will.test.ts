/**
 * "You may discard this card any time you could cast an instant" (Circling
 * Vultures): a special action (rule 116.2e) any time its owner has priority —
 * no stack, priority kept (116.3) — and a discard like any other.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";
import { A, B, cast, lands, nextTurn, toHand, zone } from "./harness.js";
import { table } from "./harness.js";

const offers = (game: Game, player: PlayerId) =>
  game.legalActions(player).flatMap((a) => (a.kind === "discard-at-will" ? [a] : []));

describe("Circling Vultures: discard at will (rule 116.2e)", () => {
  it("is discarded with priority kept and nothing on the stack", () => {
    const { game } = table();
    const vultures = toHand(game, "Circling Vultures");
    expect(offers(game, A)).toEqual([{ kind: "discard-at-will", card: vultures, cardName: "Circling Vultures" }]);
    game.dispatch({ type: "discard-at-will", player: A, card: vultures });
    expect(zone(game, vultures)).toBe("graveyard");
    expect(game.state.zones.shared.stack).toHaveLength(0);
    expect(game.state.priority.holder).toBe(A);
    expect(game.events.some((e) => e.type === "cards-discarded" && e.objects.includes(vultures))).toBe(true);
  });

  it("may be done with a spell on the stack, on another player's turn", () => {
    const { game } = table();
    const vultures = toHand(game, "Circling Vultures");
    nextTurn(game);
    lands(game, "Mountain", 1, B);
    cast(game, toHand(game, "Shock", B), { player: B, targets: [{ kind: "player", player: A }], settle: false });
    // The bolt waits on the stack; A gets priority.
    if (game.state.priority.holder !== A) game.dispatch({ type: "pass-priority", player: B });
    expect(game.state.zones.shared.stack).toHaveLength(1);
    expect(offers(game, A)).toHaveLength(1);
    game.dispatch({ type: "discard-at-will", player: A, card: vultures });
    expect(zone(game, vultures)).toBe("graveyard");
    expect(game.state.zones.shared.stack).toHaveLength(1);
  });

  it("isn't offered for a card without it, nor to anyone but its holder", () => {
    const { game } = table();
    toHand(game, "Barrow Ghoul");
    toHand(game, "Circling Vultures");
    expect(offers(game, A)).toHaveLength(1);
    expect(offers(game, B)).toHaveLength(0);
  });
});

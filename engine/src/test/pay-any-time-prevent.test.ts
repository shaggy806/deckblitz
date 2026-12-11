/**
 * "Until end of turn, you may pay {1} any time you could cast an instant. If
 * you do, prevent the next 1 damage that would be dealt to that permanent or
 * player this turn" (Guardian Angel): the `pay-any-time` effect. A special
 * action any time its player has priority (rule 116.2c), so it doesn't use
 * the stack and they keep priority (116.3); as often as they can pay, until
 * end of turn; each payment's shield is on the spell's target, none once that
 * permanent has left the battlefield (400.7).
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, cast, lands, life, nextTurn, ref, spawn, table, toHand, zone } from "./harness.js";

const offers = (game: Game, player: PlayerId) =>
  game.legalActions(player).flatMap((a) => (a.kind === "pay-any-time" ? [a] : []));

const pay = (game: Game, player: PlayerId = A): void => {
  const offer = offers(game, player)[0];
  if (offer === undefined) throw new Error("no pay-any-time offer");
  game.dispatch({ type: "pay-any-time", player, payment: offer.payment });
};

const damage = (game: Game, amount: number, to: ObjectId | PlayerId): void =>
  game.debugApplyEffect(B, { kind: "damage", target: 0, amount }, [ref(to)]);

describe("Guardian Angel", () => {
  it("prevents X, then 1 more for each {1} paid", () => {
    const { game } = table();
    lands(game, "Plains", 5);
    const angel = toHand(game, "Guardian Angel");
    cast(game, angel, { x: 1, targets: [ref(A)] });
    expect(offers(game, A)).toHaveLength(1);
    expect(offers(game, A)[0]).toMatchObject({ cardName: "Guardian Angel", cost: "{1}" });
    pay(game);
    pay(game);
    damage(game, 5, A);
    expect(life(game, A)).toBe(18);
  });

  it("is a special action: nothing goes on the stack, and the player keeps priority", () => {
    const { game } = table();
    lands(game, "Plains", 3);
    cast(game, toHand(game, "Guardian Angel"), { x: 0, targets: [ref(A)] });
    pay(game);
    expect(game.state.zones.shared.stack).toHaveLength(0);
    expect(game.state.priority.holder).toBe(A);
  });

  it("is offered only to its controller, and only while the cost can be paid", () => {
    const { game } = table();
    lands(game, "Plains", 2);
    lands(game, "Plains", 2, B);
    cast(game, toHand(game, "Guardian Angel"), { x: 0, targets: [ref(A)] });
    expect(offers(game, B)).toHaveLength(0);
    pay(game);
    expect(offers(game, A)).toHaveLength(0);
  });

  it("ends with the turn", () => {
    const { game } = table();
    lands(game, "Plains", 3);
    cast(game, toHand(game, "Guardian Angel"), { x: 0, targets: [ref(A)] });
    expect(offers(game, A)).toHaveLength(1);
    nextTurn(game);
    expect(offers(game, A)).toHaveLength(0);
  });

  it("shields the creature it targeted", () => {
    const { game } = table();
    lands(game, "Plains", 4);
    const bears = spawn(game, "Grizzly Bears");
    cast(game, toHand(game, "Guardian Angel"), { x: 1, targets: [ref(bears)] });
    pay(game);
    pay(game);
    damage(game, 4, bears);
    expect(zone(game, bears)).toBe("battlefield");
    expect(game.state.objects[bears].damageMarked).toBe(1);
  });

  it("shields nothing once the creature has left and come back", () => {
    const { game } = table();
    lands(game, "Plains", 3);
    const bears = spawn(game, "Grizzly Bears");
    cast(game, toHand(game, "Guardian Angel"), { x: 0, targets: [ref(bears)] });
    game.debugMove(bears, "hand");
    game.debugMove(bears, "battlefield");
    expect(zone(game, bears)).toBe("battlefield");
    pay(game);
    damage(game, 2, bears);
    expect(game.state.objects[bears].damageMarked).toBe(2);
  });
});

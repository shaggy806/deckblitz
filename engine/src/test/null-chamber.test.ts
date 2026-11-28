/**
 * "As this enchantment enters, you and an opponent each choose a card name
 * other than a basic land card name. Spells with the chosen names can't be
 * cast and lands with the chosen names can't be played." (Null Chamber —
 * need key decision:opponent-chooses-card-name): `chooseCardNameOnEnter`'s
 * `alsoAnOpponent`. Which opponent is its controller's pick among two or
 * more; the two name in APNAP order (rule 101.4); both names are its
 * `chosenNames`.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, C, D, cast, lands, settle, table, toHand } from "./harness.js";

function castChamber(game: Game): ObjectId {
  lands(game, "Plains", 4);
  const chamber = toHand(game, "Null Chamber");
  cast(game, chamber);
  return chamber;
}

const canCast = (game: Game, card: ObjectId, player: PlayerId): boolean =>
  game.legalActions(player).some((a) => a.kind === "cast-spell" && a.card === card);
const canPlay = (game: Game, card: ObjectId, player: PlayerId): boolean =>
  game.legalActions(player).some((a) => a.kind === "play-land" && a.card === card);

describe("Null Chamber", () => {
  it("its controller names first on its own turn, then the opponent, knowing the first name", () => {
    const { game, a, b } = table();
    const order: string[] = [];
    a.chooseCardNameFn = () => {
      order.push(A);
      return "Lightning Bolt";
    };
    let firstNameAnnounced = false;
    b.chooseCardNameFn = () => {
      order.push(B);
      firstNameAnnounced = game.state.eventLog.some((e) => e.type === "card-name-chosen" && e.name === "Lightning Bolt");
      return "Wasteland";
    };
    const chamber = castChamber(game);
    expect(order).toEqual([A, B]);
    expect(firstNameAnnounced).toBe(true);
    expect(game.state.objects[chamber].chosenNames).toEqual(["Lightning Bolt", "Wasteland"]);
  });

  it("spells with either name can't be cast and lands with either name can't be played, by anyone", () => {
    const { game, a, b } = table();
    a.chooseCardNameFn = () => "Lightning Bolt";
    b.chooseCardNameFn = () => "Wasteland";
    castChamber(game);
    lands(game, "Mountain", 1, B);
    const bolt = toHand(game, "Lightning Bolt", B);
    const shock = toHand(game, "Shock", B);
    const myBolt = toHand(game, "Lightning Bolt", A);
    lands(game, "Mountain", 1, A);
    const waste = toHand(game, "Wasteland", A);
    const forest = toHand(game, "Forest", A);
    game.state.priority.holder = B;
    expect(canCast(game, bolt, B)).toBe(false);
    expect(canCast(game, shock, B)).toBe(true);
    game.state.priority.holder = A;
    expect(canCast(game, myBolt, A)).toBe(false);
    expect(canPlay(game, waste, A)).toBe(false);
    expect(canPlay(game, forest, A)).toBe(true);
  });

  it("offers no basic land name", () => {
    const { game, a } = table();
    let offered: readonly string[] = [];
    a.chooseCardNameFn = (_view, _source, options) => {
      offered = options;
      return "Shock";
    };
    castChamber(game);
    expect(offered).not.toContain("Forest");
    expect(offered).toContain("Wasteland");
  });

  it("in a 4-player game its controller picks the opponent, who alone names the second", () => {
    const { game, a, b, c, d } = table({ players: 4 });
    const asked: string[] = [];
    a.chooseCreatureTypeFn = (_view, _source, options) => {
      expect([...options]).toEqual([B, C, D]);
      return C;
    };
    a.chooseCardNameFn = () => (asked.push(A), "Shock");
    b.chooseCardNameFn = () => (asked.push(B), "Opt");
    c.chooseCardNameFn = () => (asked.push(C), "Counterspell");
    d.chooseCardNameFn = () => (asked.push(D), "Opt");
    const chamber = castChamber(game);
    expect(asked).toEqual([A, C]);
    expect(game.state.objects[chamber].chosenNames).toEqual(["Shock", "Counterspell"]);
  });

  it("entering on an opponent's turn, that opponent names first (APNAP)", () => {
    const { game, a, b } = table();
    const order: string[] = [];
    a.chooseCardNameFn = () => (order.push(A), "Shock");
    b.chooseCardNameFn = () => (order.push(B), "Opt");
    game.state.turn.activePlayerIndex = game.state.turnOrder.indexOf(B);
    const chamber = toHand(game, "Null Chamber");
    // Put onto the battlefield from Alice's hand during Bob's turn.
    game.debugApplyEffect(A, {
      kind: "look-and-choose",
      zone: "hand",
      min: 1,
      max: 1,
      destination: "battlefield",
      leftover: "stay",
      filter: { hasName: "Null Chamber" },
    });
    settle(game);
    expect(game.state.objects[chamber].zone).toBe("battlefield");
    expect(order).toEqual([B, A]);
    expect(game.state.objects[chamber].chosenNames).toEqual(["Opt", "Shock"]);
  });
});

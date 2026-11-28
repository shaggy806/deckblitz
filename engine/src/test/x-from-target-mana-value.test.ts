/**
 * An activated ability's X defined by its target (rule 107.3c): Reflecting
 * Mirror's "X is twice the mana value of that spell" — `xIs: {
 * manaValueOfTarget: 0, times: 2 }`. The target is chosen before the total
 * cost is determined (601.2c, 601.2f, by 602.2b), so the ability is offered
 * once per X a legal target makes, with that X's targets alone, and an X that
 * isn't the chosen target's is refused.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, activate, cast, lands, life, ref, spawn, table, toHand, zone } from "./harness.js";

/** Alice's Reflecting Mirror and `islands` Islands, her Grizzly Bears; Bob
 * casts each spell at what `aim` names, so Alice holds priority with them on
 * the stack. */
const setUp = (islands: number, spells: readonly { name: string; aim: (bears: ObjectId) => ObjectId | PlayerId }[]) => {
  const t = table();
  lands(t.game, "Island", islands);
  lands(t.game, "Mountain", 6, B);
  const mirror = spawn(t.game, "Reflecting Mirror");
  const bears = spawn(t.game, "Grizzly Bears");
  t.game.dispatch({ type: "pass-priority", player: A });
  const cards = spells.map(({ name, aim }) => {
    const card = toHand(t.game, name, B);
    cast(t.game, card, { player: B, targets: [ref(aim(bears))], settle: false });
    return card;
  });
  t.game.dispatch({ type: "pass-priority", player: B });
  expect(t.game.state.priority.holder).toBe(A);
  return { ...t, mirror, bears, cards };
};

const offers = (game: Game, mirror: ObjectId) =>
  game
    .legalActions(A)
    .flatMap((a) => (a.kind === "activate-ability" && a.source === mirror ? [a] : []))
    .map((a) => ({ x: a.xCost?.minX, maxX: a.xCost?.maxX, targets: a.targetOptions[0]?.map((t) => (t.kind === "object" ? t.object : t.player)) }));

describe("Reflecting Mirror", () => {
  it("is offered at twice the spell's mana value, and turns a Shock aimed at you onto another player", () => {
    const { game, mirror, cards } = setUp(2, [{ name: "Shock", aim: () => A }]);
    expect(offers(game, mirror)).toEqual([{ x: 2, maxX: 2, targets: [cards[0]] }]);
    activate(game, mirror, 0, { x: 2, targets: [ref(cards[0])] });
    expect(life(game, A)).toBe(20);
    expect(life(game, B)).toBe(18);
  });

  it("isn't offered when twice the mana value can't be paid", () => {
    const { game, mirror } = setUp(1, [{ name: "Shock", aim: () => A }]);
    expect(offers(game, mirror)).toEqual([]);
  });

  it("refuses an X that isn't twice its target's mana value", () => {
    const { game, mirror, cards } = setUp(4, [{ name: "Shock", aim: () => A }]);
    expect(
      game.canDispatch({ type: "activate-ability", player: A, source: mirror, abilityIndex: 0, xValue: 3, targets: [ref(cards[0])] }),
    ).toMatch(/activated with X = 2/);
  });

  it("is offered once per X, each with the spells that make it", () => {
    const { game, mirror, cards } = setUp(8, [
      { name: "Shock", aim: () => A },
      { name: "Lightning Bolt", aim: () => A },
      { name: "Searing Spear", aim: () => A },
    ]);
    // Lightning Bolt and Searing Spear: mana values 1 and 2.
    expect(offers(game, mirror)).toEqual([
      { x: 2, maxX: 2, targets: expect.arrayContaining([cards[0], cards[1]]) },
      { x: 4, maxX: 4, targets: [cards[2]] },
    ]);
  });

  it("does nothing to a spell whose single target isn't you", () => {
    const { game, mirror, bears, cards } = setUp(2, [{ name: "Shock", aim: (b) => b }]);
    activate(game, mirror, 0, { x: 2, targets: [ref(cards[0])] });
    expect(zone(game, bears)).toBe("graveyard");
    expect(life(game, B)).toBe(20);
  });
});

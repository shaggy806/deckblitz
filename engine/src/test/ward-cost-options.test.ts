/**
 * "Ward—Discard a card or pay {2}" (rule 702.21a; Titania, Rugged Rumbler —
 * need key decision:ward-cost-options): `WardCost.or`. Each cost the
 * targeting player can pay in full (rule 118.3) is its own mode of the
 * ward's question, the {2} on its mode (`ModeOption.cost`) and so paid only
 * when that way is chosen; declining counters the spell. With one way
 * payable, the one-cost question is asked.
 */
import { describe, expect, it } from "vitest";

import { HeuristicBotController } from "../controller.js";
import { wardCostText } from "../effects.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, cast, hand, lands, ref, registryOf, spawn, table, toHand, zone } from "./harness.js";

/** Alice's starting hand (Wastes) put onto her library, out of the way. */
function emptyHand(game: Game): void {
  const zones = game.state.zones.perPlayer[A];
  for (const id of zones.hand.splice(0)) {
    game.state.objects[id].zone = "library";
    zones.library.push(id);
  }
}

/** Alice's Shock at Bob's Titania, off `mountains` Mountains. */
function shockTitania(game: Game, mountains: number): { titania: ObjectId; shock: ObjectId } {
  const titania = spawn(game, "Titania, Rugged Rumbler", B);
  lands(game, "Mountain", mountains);
  const shock = toHand(game, "Shock");
  cast(game, shock, { targets: [ref(titania)] });
  return { titania, shock };
}

const untapped = (game: Game, player = A): number =>
  game.state.zones.shared.battlefield.filter((id) => {
    const o = game.state.objects[id];
    return o.controller === player && o.cardName === "Mountain" && !o.tapped;
  }).length;

describe("Ward—Discard a card or pay {2} (Titania, Rugged Rumbler)", () => {
  it("reads as printed", () => {
    expect(wardCostText({ discard: 1, or: [{ mana: "{2}" }] })).toBe("—Discard a card or pay {2}.");
  });

  it("offers both ways; paying {2} keeps the hand, and the spell resolves", () => {
    const { game, a } = table();
    emptyHand(game);
    const asked: string[][] = [];
    a.chooseModesFn = (_view, _min, _max, texts) => {
      asked.push([...texts]);
      return [1];
    };
    const card = toHand(game, "Grizzly Bears");
    const { titania, shock } = shockTitania(game, 3);
    expect(asked).toEqual([["Discard a card for ward, or Shock is countered", "Pay {2} for ward, or Shock is countered"]]);
    expect(hand(game, A)).toContain(card);
    expect(untapped(game)).toBe(0);
    expect(zone(game, shock)).toBe("graveyard");
    expect(game.state.objects[titania].damageMarked).toBe(2);
  });

  it("discarding pays no mana", () => {
    const { game, a } = table();
    emptyHand(game);
    a.chooseModesFn = () => [0];
    const card = toHand(game, "Grizzly Bears");
    const { titania } = shockTitania(game, 3);
    expect(zone(game, card)).toBe("graveyard");
    expect(untapped(game)).toBe(2);
    expect(game.state.objects[titania].damageMarked).toBe(2);
  });

  it("declined: countered, and nothing paid", () => {
    const { game, a } = table();
    emptyHand(game);
    a.chooseModesFn = () => [];
    const card = toHand(game, "Grizzly Bears");
    const { titania, shock } = shockTitania(game, 3);
    expect(hand(game, A)).toContain(card);
    expect(untapped(game)).toBe(2);
    expect(zone(game, shock)).toBe("graveyard");
    expect(game.state.objects[titania].damageMarked).toBe(0);
  });

  it("with only one way payable, only that one is offered", () => {
    const { game, a } = table();
    emptyHand(game);
    const asked: string[][] = [];
    a.chooseModesFn = (_view, _min, _max, texts) => {
      asked.push([...texts]);
      return [0];
    };
    // No mana left after Shock, a card in hand: only the discard.
    const card = toHand(game, "Grizzly Bears");
    shockTitania(game, 1);
    expect(asked).toEqual([["Discard a card for ward, or Shock is countered"]]);
    expect(zone(game, card)).toBe("graveyard");
  });

  it("with neither payable, the spell is countered unasked", () => {
    const { game, a } = table();
    emptyHand(game);
    const asked: string[][] = [];
    a.chooseModesFn = (_view, _min, _max, texts) => {
      asked.push([...texts]);
      return [0];
    };
    const { titania, shock } = shockTitania(game, 1);
    expect(asked).toEqual([]);
    expect(zone(game, shock)).toBe("graveyard");
    expect(game.state.objects[titania].damageMarked).toBe(0);
  });

  it("v1 pays the mana way and keeps its card", () => {
    const { game, a } = table();
    emptyHand(game);
    const bot = new HeuristicBotController(A, registryOf(game));
    a.chooseModesFn = (view, min, max, texts) => bot.chooseModes(view, min, max, texts);
    const card = toHand(game, "Grizzly Bears");
    const { titania } = shockTitania(game, 3);
    expect(hand(game, A)).toContain(card);
    expect(untapped(game)).toBe(0);
    expect(game.state.objects[titania].damageMarked).toBe(2);
  });

  it("only an opponent's spell triggers it", () => {
    const { game, b } = table();
    const asked: string[][] = [];
    b.chooseModesFn = (_view, _min, _max, texts) => {
      asked.push([...texts]);
      return [];
    };
    const titania = spawn(game, "Titania, Rugged Rumbler", B);
    lands(game, "Mountain", 1, B);
    const shock = toHand(game, "Shock", B);
    game.state.priority.holder = B;
    cast(game, shock, { targets: [ref(titania)], player: B });
    expect(asked).toEqual([]);
    expect(game.state.objects[titania].damageMarked).toBe(2);
  });
});

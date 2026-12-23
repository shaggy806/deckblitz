/**
 * The bots aim past a ward they can't pay (`ward-price.ts`), and choose a
 * trigger's mode by what it could be aimed at (rule 603.3c). Hullbreaker
 * Horror's free bounce was turned down twice in a turn, its look-ahead aimed
 * at a Sauron whose ward countered it (a game read by eye, 2026-12-22).
 */

import { describe, expect, it } from "vitest";

import { openForWard } from "../bot/enough-x.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import type { TargetRef } from "../target.js";
import { rankTargets, targetValue } from "../target-polarity.js";
import { wardPrice } from "../ward-price.js";
import { A, B, cast, lands, spawn, table, toHand } from "./harness.js";

const object = (id: ObjectId): TargetRef => ({ kind: "object", object: id });
const price = (game: Game, id: ObjectId, spent = 0): number =>
  wardPrice(game.state, game.registry, A, id, () => openForWard(game.state, game.registry, A, spent), (own) => targetValue(game.state, game.registry, object(own)));
/** Bob's permanents `ids`, as a harmful slot of Alice's tries them. */
const order = (game: Game, ids: readonly ObjectId[]): string[] =>
  rankTargets(game.state, game.registry, A, ids.map(object), "harm", targetValue, undefined, () => openForWard(game.state, game.registry, A)).map(
    (ref) => (ref.kind === "object" ? game.state.objects[ref.object].cardName : ref.player),
  );

describe("a ward", () => {
  it("costs what it asks, and can't be paid without it", () => {
    const { game } = table();
    game.state.zones.perPlayer[A].hand = [];
    const mana = spawn(game, "Adrix and Nev, Twincasters", B); // ward {2}
    const legend = spawn(game, "Sauron, the Dark Lord", B); // a legendary artifact or creature
    const none = spawn(game, "Craw Wurm", B);
    expect(price(game, none)).toBe(0);
    expect(price(game, mana)).toBe(Infinity);
    expect(price(game, legend)).toBe(Infinity);
    lands(game, "Island", 3);
    expect(price(game, mana)).toBe(2);
    // The spell itself takes two of the three.
    expect(price(game, mana, 2)).toBe(Infinity);
    const kynaios = spawn(game, "Isamaru, Hound of Konda");
    expect(price(game, legend)).toBe(targetValue(game.state, game.registry, object(kynaios)));
    // Our own never asks us.
    expect(price(game, spawn(game, "Sauron, the Dark Lord", A))).toBe(0);
  });

  it("puts what can't be paid for after the rest", () => {
    const { game } = table();
    const sauron = spawn(game, "Sauron, the Dark Lord", B);
    const bears = spawn(game, "Grizzly Bears", B);
    const wurm = spawn(game, "Craw Wurm", B);
    expect(order(game, [sauron, bears, wurm])).toEqual(["Craw Wurm", "Grizzly Bears", "Sauron, the Dark Lord"]);
  });
});

describe("a trigger's mode, chosen before its target", () => {
  /** What Hullbreaker Horror's trigger from a Divination returns, v1 answering. */
  const returned = (...theirs: readonly string[]): string[] => {
    const { game } = table();
    const v1 = new HeuristicBotController(A, game.registry);
    spawn(game, "Hullbreaker Horror");
    lands(game, "Island", 3);
    const ids = theirs.map((name) => spawn(game, name, B));
    const spell = toHand(game, "Divination");
    cast(game, spell, { settle: false });
    for (let i = 0; i < 40 && game.state.zones.shared.stack.length > 0; i += 1) {
      const seat = game.state.awaiting?.player ?? game.state.priority.holder;
      if (seat === A) game.dispatch(v1.act(game.controllerView(A)));
      else game.dispatch({ type: "pass-priority", player: seat! });
    }
    return ids.filter((id) => game.state.objects[id].zone === "hand").map((id) => game.state.objects[id].cardName);
  };

  it("is taken where there is something to aim it at", () => {
    expect(returned("Craw Wurm")).toEqual(["Craw Wurm"]);
    expect(returned("Sauron, the Dark Lord", "Craw Wurm")).toEqual(["Craw Wurm"]);
    expect(returned()).toEqual([]);
  });
});

/**
 * A loss waiting at our next upkeep (`bot/next-upkeep.ts`): a Pact's bill,
 * Demonic Pact's last mode, Archfiend of the Dross's last oil counter.
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { DEFAULT_WEIGHTS, evaluateState } from "../bot/evaluate.js";
import { losesByNextUpkeep } from "../bot/next-upkeep.js";
import { leavesUnpayableBill, owedNextUpkeep } from "../bot/upkeep-bill.js";
import { createDefaultRegistry } from "../cards.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

/** Alice in her first main phase with `out` on her battlefield and nothing in
 * either hand; Bob across the table. */
function board(out: readonly string[]): Game {
  const game = Game.create({
    seed: 3,
    registry,
    decks: [A, B].map((player) => ({ player, cards: Array<string>(40).fill("Forest") })),
  });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  for (const player of [A, B]) game.state.zones.perPlayer[player].hand = [];
  for (const name of out) game.debugSpawn(name, A, "battlefield");
  return game;
}

/** `board` with Alice's `pact` resolved. */
function afterCasting(out: readonly string[], ...pacts: readonly string[]): Game {
  const game = board(out);
  for (const name of pacts) {
    const card = game.debugSpawn(name, A, "hand");
    game.dispatch({ type: "cast-spell", player: A, card, targets: [] });
    game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.awaiting === null && s.pendingTriggers.length === 0);
  }
  return game;
}

const loses = (game: Game): boolean => losesByNextUpkeep(game.state, registry, A);
const mountains = (count: number): string[] => Array<string>(count).fill("Mountain");

describe("a Pact's bill at the next upkeep", () => {
  it("loses the game with too few lands to pay it", () => {
    expect(loses(afterCasting(mountains(4), "Pact of the Titan"))).toBe(true);
  });

  it("is paid with enough, tapped now or not", () => {
    const game = afterCasting(mountains(5), "Pact of the Titan");
    for (const id of game.state.zones.shared.battlefield) game.state.objects[id]!.tapped = true;
    expect(loses(game)).toBe(false);
  });

  it("counts a Sol Ring for two and a tapped Mana Vault for none", () => {
    expect(loses(afterCasting([...mountains(3), "Sol Ring"], "Pact of the Titan"))).toBe(false);
    const vault = afterCasting([...mountains(3), "Mana Vault"], "Pact of the Titan");
    for (const id of vault.state.zones.shared.battlefield) vault.state.objects[id]!.tapped = true;
    expect(loses(vault)).toBe(true);
  });

  it("wants the colour as well as the count", () => {
    expect(loses(afterCasting(Array<string>(6).fill("Plains"), "Pact of the Titan"))).toBe(true);
  });

  it("is asked for twice by two of them", () => {
    expect(loses(afterCasting(mountains(8), "Pact of the Titan", "Pact of the Titan"))).toBe(true);
    expect(loses(afterCasting(mountains(10), "Pact of the Titan", "Pact of the Titan"))).toBe(false);
  });

  it("leaves the real game where it was", () => {
    const game = afterCasting(mountains(4), "Pact of the Titan");
    const before = JSON.stringify(game.state);
    loses(game);
    expect(JSON.stringify(game.state)).toBe(before);
  });

  it("scores as out of the game unpaid, and as the mana when it can be paid", () => {
    const score = (game: Game): number => evaluateState(game.state, registry, A, DEFAULT_WEIGHTS);
    expect(score(afterCasting(mountains(4), "Pact of the Titan"))).toBeLessThan(score(board(mountains(4))) - 500);
    expect(owedNextUpkeep(afterCasting(mountains(5), "Pact of the Titan").state, A)).toBe(5);
    expect(owedNextUpkeep(board(mountains(5)).state, A)).toBe(0);
  });

  it("is read off the card for v1", () => {
    const bill = (out: readonly string[], name: string): boolean =>
      leavesUnpayableBill(board(out).state, registry, A, registry.get(name));
    expect(bill(mountains(4), "Pact of the Titan")).toBe(true);
    expect(bill(mountains(5), "Pact of the Titan")).toBe(false);
    expect(bill(mountains(9), "Pact of Negation")).toBe(true);
    expect(bill(mountains(0), "Lightning Bolt")).toBe(false);
  });
});

describe("a permanent that loses us the game at our upkeep", () => {
  it("does with Archfiend of the Dross on its last oil counter, and not before", () => {
    const game = board(["Archfiend of the Dross"]);
    const archfiend = game.state.zones.shared.battlefield.find((id) => game.state.objects[id]!.cardName === "Archfiend of the Dross")!;
    game.state.objects[archfiend]!.counters = { oil: 2 };
    expect(loses(game)).toBe(false);
    game.state.objects[archfiend]!.counters = { oil: 1 };
    expect(loses(game)).toBe(true);
  });

  it("doesn't with Demonic Pact while another mode is left", () => {
    expect(loses(board(["Demonic Pact"]))).toBe(false);
  });
});

describe("Glorious End", () => {
  it("is a loss at our end step, with nothing to pay", () => {
    expect(loses(afterCasting(mountains(8), "Glorious End"))).toBe(true);
  });
});

describe("a bot with a Pact in hand", () => {
  /** What v2 does with Pact of Negation as Bob casts Craw Wurm, with `lands`
   * Islands out. */
  function answer(lands: number): string {
    const game = board(Array<string>(lands).fill("Island"));
    game.debugSpawn("Pact of Negation", A, "hand");
    game.advanceUntil((s) => s.priority.holder === B && s.turn.step === "precombat-main" && s.turnOrder[s.turn.activePlayerIndex] === B);
    for (let i = 0; i < 8; i += 1) game.debugSpawn("Forest", B, "battlefield");
    const spell = game.debugSpawn("Gigantosaurus", B, "hand");
    game.dispatch({ type: "cast-spell", player: B, card: spell, targets: [] });
    game.advanceUntil((s) => s.priority.holder === A);
    return new EvalBotController(A, registry).act(game.controllerView(A)).type;
  }

  it("keeps it on four lands and counters with it on six", () => {
    expect(answer(4)).toBe("pass-priority");
    expect(answer(6)).toBe("cast-spell");
  });
});

describe("a permanent that takes life at our upkeep", () => {
  /** What v2 does with four Swamps and `life` left, holding `card` or with
   * The One Ring out on `burden` counters. */
  function play(life: number, card: string | null, burden = 0): string {
    const game = board([...Array<string>(4).fill("Swamp"), ...(card === null ? ["The One Ring"] : [])]);
    if (card !== null) game.debugSpawn(card, A, "hand");
    const ring = game.state.zones.shared.battlefield.find((id) => game.state.objects[id]!.cardName === "The One Ring");
    if (ring !== undefined) game.state.objects[ring]!.counters = { burden };
    game.state.players[A]!.life = life;
    return new EvalBotController(A, registry, { maxSimulations: 60 }).act(game.controllerView(A)).type;
  }

  it("isn't cast on the last point of life, and is on two", () => {
    for (const card of ["Phyrexian Arena", "Bitterblossom"]) {
      expect(play(1, card)).toBe("pass-priority");
      expect(play(2, card)).toBe("cast-spell");
    }
  });

  it("leaves The One Ring alone when its next counter would be the last", () => {
    expect(play(5, null, 4)).toBe("pass-priority");
    expect(play(6, null, 4)).toBe("activate-ability");
  });

  it("still draws with it where the upkeep is lost either way", () => {
    expect(play(3, null, 4)).toBe("activate-ability");
  });

  it("adds up two of them", () => {
    const game = board(["Phyrexian Arena", "Bitterblossom"]);
    game.state.players[A]!.life = 3;
    expect(loses(game)).toBe(false);
    game.state.players[A]!.life = 2;
    expect(loses(game)).toBe(true);
  });
});

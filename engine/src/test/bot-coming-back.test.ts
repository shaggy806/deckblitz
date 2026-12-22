/**
 * A bounced permanent isn't gone (`bot/coming-back.ts`): what returning an
 * opponent's permanent to hand is worth beside killing it, and what killing a
 * commander is worth beside killing another creature.
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { DEFAULT_WEIGHTS, evaluateState } from "../bot/evaluate.js";
import { invalidateComputedCache } from "../characteristics.js";
import type { Game } from "../game.js";
import { A, B, cast, settle, spawn, table } from "./harness.js";

const score = (game: Game): number => {
  invalidateComputedCache();
  return evaluateState(game.state, game.registry, A, DEFAULT_WEIGHTS);
};

/** What casting `spell` at Bob's `name` is worth to Alice, Bob on `lands`. */
function worthOf(spell: string, name: string, lands = 6): number {
  const { game } = table({ players: 4, life: 40 });
  for (const player of game.state.turnOrder) game.state.zones.perPlayer[player].hand = [];
  for (let i = 0; i < lands; i++) spawn(game, "Forest", B);
  for (const land of ["Island", "Swamp", "Swamp"]) spawn(game, land, A);
  const target = spawn(game, name, B);
  const before = score(game);
  cast(game, game.debugSpawn(spell, A, "hand"), { player: A, targets: [{ kind: "object", object: target }] });
  settle(game);
  return score(game) - before;
}

describe("a permanent returned to its owner's hand", () => {
  it("is worth about half of killing it", () => {
    for (const name of ["Grizzly Bears", "Serra Angel", "Craw Wurm", "Gigantosaurus"]) {
      const share = worthOf("Unsummon", name) / worthOf("Murder", name);
      expect(share, name).toBeGreaterThan(0.35);
      expect(share, name).toBeLessThan(0.65);
    }
  });

  it("is worth less when it does something as it enters", () => {
    expect(worthOf("Unsummon", "Mulldrifter") / worthOf("Murder", "Mulldrifter")).toBeLessThan(0.45);
  });

  it("is worth nearly a kill when they can't cast it again soon", () => {
    expect(worthOf("Unsummon", "Craw Wurm", 1)).toBeGreaterThan(worthOf("Unsummon", "Craw Wurm", 6) + 2);
  });
});

describe("a commander killed", () => {
  /** What Murder on Bob's `name` is worth to Alice, Bob on `lands` with
   * `beside` out too: his commander, cast `casts` times, or, at `null`, a
   * creature of his deck. */
  function killing(name: string, casts: number | null, lands = 8, beside: readonly string[] = []): number {
    const { game } = table({ players: 4, life: 40 });
    for (const player of game.state.turnOrder) game.state.zones.perPlayer[player].hand = [];
    for (let i = 0; i < lands; i++) spawn(game, "Forest", B);
    for (const each of beside) spawn(game, each, B);
    for (let i = 0; i < 3; i++) spawn(game, "Swamp", A);
    const target = spawn(game, name, B);
    if (casts !== null) {
      game.state.objects[target].isCommander = true;
      game.state.players[B].commanderCastCounts = { [name]: casts };
    }
    const before = score(game);
    cast(game, game.debugSpawn("Murder", A, "hand"), { player: A, targets: [{ kind: "object", object: target }] });
    settle(game);
    expect(game.state.objects[target].zone).toBe(casts === null ? "graveyard" : "command");
    return score(game) - before;
  }

  it("is worth less than killing the same creature of the deck, the more so the bigger it is", () => {
    // 0.90, 0.78, 0.71 and 0.68 of it (2026-12-22), `commanderOnBoard` in it.
    let last = 1;
    for (const name of ["Grizzly Bears", "Serra Angel", "Craw Wurm", "Gigantosaurus"]) {
      const share = killing(name, 1) / killing(name, null);
      expect(share, name).toBeLessThan(last);
      expect(share, name).toBeGreaterThan(0.5);
      last = share;
    }
  });

  it("is worth nearly a kill once the tax is past two turns of their mana", () => {
    expect(killing("Craw Wurm", 6, 6)).toBeGreaterThan(killing("Craw Wurm", 1, 6) + 2);
  });

  it("is cast again for less when it takes something off its own cost", () => {
    // Ghalta, Primal Hunger: {10}{G}{G} less the total power of its
    // controller's creatures, so 14 on six lands alone and 8 beside a 6/4.
    expect(killing("Ghalta, Primal Hunger", 1, 6, ["Craw Wurm"])).toBeLessThan(
      killing("Ghalta, Primal Hunger", 1, 6) - 3,
    );
  });
});

describe("what v2 does with a creature that bounces as it enters", () => {
  function board(islands: number, theirs: readonly string[], hand: readonly string[]): Game {
    const { game } = table({ players: 4, life: 40 });
    for (const player of game.state.turnOrder) game.state.zones.perPlayer[player].hand = [];
    for (let i = 0; i < 6; i++) spawn(game, "Forest", B);
    for (let i = 0; i < islands; i++) spawn(game, "Island", A);
    for (const name of theirs) spawn(game, name, B);
    for (const name of hand) game.debugSpawn(name, A, "hand");
    return game;
  }
  const v2 = (game: Game): EvalBotController => new EvalBotController(A, game.registry, { maxSimulations: 60 });

  it("returns the vanilla creature, not the one that draws again", () => {
    const game = board(3, ["Mulldrifter", "Hill Giant"], ["Man-o'-War"]);
    const bot = v2(game);
    const back = (): string[] => game.state.zones.perPlayer[B].hand.map((id) => game.state.objects[id]!.cardName);
    for (let i = 0; i < 20 && back().length === 0; i++) {
      if (game.state.awaiting !== null || game.state.priority.holder === A) game.dispatch(bot.act(game.controllerView(A)));
      else game.advanceUntil((s) => s.awaiting !== null || s.priority.holder === A || s.zones.shared.stack.length === 0);
    }
    expect(back()).toEqual(["Hill Giant"]);
  });

  it("casts the bigger body when only a Mulldrifter would go back", () => {
    const game = board(5, ["Mulldrifter"], ["Man-o'-War", "Air Elemental"]);
    const action = v2(game).act(game.controllerView(A));
    expect(action.type === "cast-spell" ? game.state.objects[action.card]!.cardName : action.type).toBe("Air Elemental");
  });
});

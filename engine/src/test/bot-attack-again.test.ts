import { describe, expect, it } from "vitest";

import { attacksAgain, damageAgainBy, extraCombatsOf } from "../bot/attack-again.js";
import { opponentsLethalAlone, swingFrom } from "../bot/combat-math.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { DEFAULT_WEIGHTS, evaluateState } from "../bot/evaluate.js";
import { engineScore } from "../bot/features.js";
import { POOL_CARDS } from "../cards.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, lands, spawn, table, toHand } from "./harness.js";

/**
 * A combat more every turn was worth nothing to the bots: a rollout ends with
 * the turn, so Aurelia, the Warleader was Air Elemental, and her bot cast
 * Aurelia, the Law Above beside a team in her place (kept game ZN2K6-5 turn
 * 16, 2026-12-28).
 */
const board = (names: readonly string[], whose: PlayerId = A): { readonly game: Game; readonly ids: readonly ObjectId[] } => {
  const { game } = table({ life: 40 });
  return { game, ids: names.map((name) => spawn(game, name, whose)) };
};
const times = (names: readonly string[]): readonly number[] => {
  const { game, ids } = board(names);
  const again = attacksAgain(game.state, game.registry, A);
  return ids.map((id) => again?.get(id) ?? 0);
};
const score = (names: readonly string[], theirs: readonly string[] = []): number => {
  const { game } = board(names);
  for (const name of theirs) spawn(game, name, B);
  return evaluateState(game.state, game.registry, A, DEFAULT_WEIGHTS);
};

describe("what attacks again in a turn", () => {
  it("is the team beside Aurelia, the Warleader, and nobody without her", () => {
    expect(times(["Aurelia, the Warleader", "Hill Giant", "Wall of Stone"])).toEqual([1, 1, 0]);
    expect(times(["Air Elemental", "Hill Giant"])).toEqual([0, 0]);
  });

  it("is what the text untaps, and whatever has vigilance", () => {
    expect(times(["Godo, Bandit Warlord", "Hill Giant", "Serra Angel"])).toEqual([1, 0, 1]);
    // Combat Celebrant is exerted for it, and stays tapped herself.
    expect(times(["Combat Celebrant", "Hill Giant"])).toEqual([0, 0.5]);
  });

  it("takes the creature wearing Genji Glove", () => {
    const { game, ids } = board(["Genji Glove", "Hill Giant", "Craw Wurm"]);
    expect(damageAgainBy(game.state, game.registry, ids[0]!)).toBe(0);
    game.state.objects[ids[0]!]!.attachedTo = ids[2]!;
    expect(damageAgainBy(game.state, game.registry, ids[0]!)).toBe(6);
  });

  it("waits on the mana, the power or the creature it asks for", () => {
    const { game } = board(["Aggravated Assault", "Hill Giant"]);
    expect([...attacksAgain(game.state, game.registry, A)!.values()]).toEqual([]);
    lands(game, "Mountain", 5);
    expect([...attacksAgain(game.state, game.registry, A)!.values()]).toEqual([0.5]);
    expect(times(["Desert Were-Worm", "Grizzly Bears"]).some((n) => n > 0)).toBe(
      times(["Desert Were-Worm", "Craw Wurm", "Craw Wurm"]).some((n) => n > 0) === false,
    );
  });

  it("is read off every card of the pool that lasts", () => {
    const makes = (value: unknown): boolean => JSON.stringify(value ?? null).includes('"additional-combat"');
    const missed = POOL_CARDS.filter(
      (def) => (makes(def.triggered) || makes(def.activated)) && extraCombatsOf(def).length === 0,
    ).map((def) => def.name);
    // Once, as it enters; and a planeswalker's last ability.
    expect([...new Set(missed)].sort()).toEqual(["All-Out Assault", "Grim Reaper's Sprint", "Zariel, Archduke of Avernus"]);
  });
});

/** Alice at `life` on her first turn with nothing in hand. */
const emptyHanded = (life: number): Game => {
  const { game } = table({ life: 40 });
  const own = game.state.zones.perPlayer[A];
  for (const id of own.hand) game.state.objects[id]!.zone = "library";
  own.library.push(...own.hand);
  own.hand.length = 0;
  game.state.players[A].life = life;
  return game;
};

describe("a swing at us in two combats", () => {
  const facing = (flier: string, life: number, mine: readonly string[]): Game => {
    const game = emptyHanded(life);
    for (const name of mine) spawn(game, name);
    for (const name of [flier, "Craw Wurm", "Hill Giant"]) spawn(game, name, B);
    game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
    return game;
  };

  it("is counted twice, past the blockers the first leaves", () => {
    // Twelve a combat: the Giant blocks the Wurm once and dies of it.
    const swing = (flier: string): number => {
      const { state, registry } = facing(flier, 18, ["Hill Giant"]);
      return swingFrom(state, registry, A, B).damage;
    };
    expect(swing("Air Elemental")).toBe(7);
    expect(swing("Aurelia, the Warleader")).toBe(6 + 12);
  });

  it("is lethal at a life one combat isn't", () => {
    // With nobody left home.
    const lethal = (flier: string): readonly PlayerId[] => {
      const { state, registry } = facing(flier, 24, ["Hill Giant"]);
      return opponentsLethalAlone(state, registry, A, "all");
    };
    expect(lethal("Aurelia, the Warleader")).toEqual([B]);
    expect(lethal("Air Elemental")).toEqual([]);
  });

  it("isn't counted twice for a combat that has to be paid for", () => {
    const { game } = table({ life: 40 });
    lands(game, "Command Tower", 10, B);
    for (const name of ["Najeela, the Blade-Blossom", "Craw Wurm"]) spawn(game, name, B);
    expect(attacksAgain(game.state, game.registry, B)?.size).toBe(2);
    expect(swingFrom(game.state, game.registry, A, B).damage).toBe(3 + 6);
  });

  it("keeps home what lives through both", () => {
    const sent = (flier: string): number => {
      const game = facing(flier, 15, ["Craw Wurm", "Craw Wurm", "Hill Giant"]);
      const act = new EvalBotController(A, game.registry).act(game.controllerView(A));
      return act.type === "declare-attackers" ? act.attackers.length : -1;
    };
    expect(sent("Air Elemental")).toBe(2);
    expect(sent("Aurelia, the Warleader")).toBe(0);
  });
});

describe("a combat more every turn", () => {
  const team = ["Hill Giant", "Craw Wurm", "Trained Armodon"];

  it("is worth what the team deals in it", () => {
    const alone = score(["Aurelia, the Warleader"]) - score([]);
    const beside = score([...team, "Aurelia, the Warleader"]) - score(team);
    expect(beside - alone).toBeGreaterThan(10);
  });

  it("is twice the threat across the table", () => {
    const one = score([], ["Air Elemental", ...team]);
    const again = score([], ["Aurelia, the Warleader", ...team]);
    expect(one - again).toBeGreaterThan(15);
  });

  it("makes the permanent that brings it one to answer", () => {
    const { game, ids } = board(["Aurelia, the Warleader", "Air Elemental", ...team], B);
    expect(engineScore(game.state, game.registry, ids[0]!)).toBeGreaterThan(engineScore(game.state, game.registry, ids[1]!) + 3);
  });

  it("is cast after combat too, before a better body for this turn", () => {
    const game = emptyHanded(40);
    lands(game, "Mountain", 3);
    lands(game, "Plains", 3);
    for (const name of team) spawn(game, name);
    const warleader = toHand(game, "Aurelia, the Warleader");
    toHand(game, "Aurelia, the Law Above");
    game.advanceUntil((s) => s.turn.step === "postcombat-main" && s.priority.holder === A);
    const bot = new EvalBotController(A, game.registry);
    for (let i = 0; i < 20 && game.state.zones.shared.stack.length === 0; i += 1) game.dispatch(bot.act(game.controllerView(A)));
    expect(game.state.zones.shared.stack).toEqual([warleader]);
  });
});

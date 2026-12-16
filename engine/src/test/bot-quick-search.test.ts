/**
 * What makes the bots' search quick (2026-12-15, the user: a whole bot game in
 * a minute or two): searches left unmade because they could change nothing,
 * shortcuts behind options, and a clock that counts the engine's own work, so
 * that a game played on it replays.
 */

import { describe, expect, it } from "vitest";

import { EvalBotController, type EvalBotOptions } from "../bot/eval-bot.js";
import { wonThisTurn } from "../bot/evaluate.js";
import { LightActingController } from "../bot/simulate.js";
import type { ControllerView } from "../controller.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { SAMPLE_DECKS } from "../sample-decks.js";
import { stateDigest } from "../state-digest.js";
import { keepComputedValues } from "../characteristics.js";
import { workClock } from "../work-meter.js";
import { A, B, enter, lands, registryOf, spawn, table, toHand, toStep } from "./harness.js";

/** Alice's main phase, the next priority hers and these cards all her hand. */
const herMove = (game: Game, ...cards: readonly string[]): ControllerView => {
  game.advanceUntil((s) => s.priority.holder === A && s.awaiting === null && s.turn.step === "precombat-main");
  game.state.zones.perPlayer[A].hand = [];
  for (const card of cards) toHand(game, card);
  return game.controllerView(A);
};

describe("a spell lent flash waits for the stack to resolve", () => {
  const board = (): Game => {
    const { game } = table();
    lands(game, "Forest", 6);
    spawn(game, "Leyline of Anticipation");
    return game;
  };

  it("in our own main phase: nothing is cast over our own spell, and the creature after it", () => {
    for (const Bot of [HeuristicBotController, EvalBotController]) {
      const game = board();
      const offer = herMove(game, "Llanowar Elves", "Grizzly Bears")
        .legalActions()
        .find((a) => a.kind === "cast-spell" && a.cardName === "Llanowar Elves");
      if (offer?.kind !== "cast-spell") throw new Error("Llanowar Elves isn't offered");
      game.dispatch({ type: "cast-spell", player: A, card: offer.card, targets: [] });
      expect(game.state.zones.shared.stack).toHaveLength(1);
      const over = game.controllerView(A);
      // The Leyline does offer it.
      expect(over.legalActions().some((a) => a.kind === "cast-spell" && a.cardName === "Grizzly Bears")).toBe(true);
      expect(new Bot(A, registryOf(game)).act(over).type).toBe("pass-priority");
      game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.priority.holder === A);
      expect(new Bot(A, registryOf(game)).act(game.controllerView(A)).type).toBe("cast-spell");
    }
  });
});

describe("a won turn is searched no further", () => {
  it("reads a win this turn off a score", () => {
    expect(wonThisTurn(1e6 - 7, 7)).toBe(true);
    // A way out of certain death is a big score and no win.
    expect(wonThisTurn(5e5, 7)).toBe(false);
  });

  it("once passing wins, no other move is played out", () => {
    const search = (bobsLife: number): number => {
      const { game } = table();
      lands(game, "Forest", 6);
      spawn(game, "Grizzly Bears");
      const view = herMove(game, "Giant Growth", "Elvish Visionary", "Llanowar Elves");
      game.state.players[B].life = bobsLife;
      const bot = new EvalBotController(A, registryOf(game));
      bot.act(view);
      return bot.lastDecision?.simulations ?? 0;
    };
    expect(search(20)).toBeGreaterThan(3);
    expect(search(2)).toBeLessThanOrEqual(1);
  });
});

describe("the same question from the same card", () => {
  // Ob Nixilis, the Fallen: "you may have target player lose 3 life" at every
  // land, for three counters each.
  const asked = (options: EvalBotOptions): (string | null)[] => {
    // In another's turn, where an answer isn't priced by the rest of ours.
    const { game } = table({ life: 400, openingHandSize: 0 });
    lands(game, "Swamp", 4);
    spawn(game, "Ob Nixilis, the Fallen");
    toStep(game, "upkeep", B);
    const bot = new EvalBotController(A, registryOf(game), options);
    const via: (string | null)[] = [];
    for (let i = 0; i < 9; i += 1) {
      enter(game, "Swamp", A, { settle: false });
      for (let step = 0; step < 40 && (step === 0 || game.state.awaiting !== null || game.state.zones.shared.stack.length > 0); step += 1) {
        const { awaiting } = game.state;
        if (awaiting !== null) {
          const action = bot.act(game.controllerView(A));
          if (awaiting.kind === "choose-modes") via.push(bot.lastDecision?.via ?? null);
          game.dispatch(action);
        } else game.dispatch({ type: "pass-priority", player: game.state.priority.holder ?? A });
      }
    }
    return via;
  };

  it("is answered unsearched once two searches agreed with v1, and searched again after four", () => {
    const every = asked({ repeats: false });
    expect(every.filter((via) => via === "asked again")).toHaveLength(0);
    const spared = asked({ repeats: true });
    expect(spared).toHaveLength(every.length);
    expect(spared.slice(0, 7).map((via) => via === "asked again")).toEqual([false, false, true, true, true, true, false]);
  });
});

describe("one plan of the turn for a question's answers", () => {
  // Lotus Cobra: one mana of any color at each land, each color planned for.
  const colors = (options: EvalBotOptions): { readonly answers: string[]; readonly simulations: number[] } => {
    const { game } = table();
    lands(game, "Forest", 2);
    lands(game, "Island", 1);
    spawn(game, "Lotus Cobra");
    herMove(game, "Elvish Visionary", "Divination", "Llanowar Elves", "Grizzly Bears");
    const bot = new EvalBotController(A, registryOf(game), options);
    const answers: string[] = [];
    const simulations: number[] = [];
    for (let i = 0; i < 2; i += 1) {
      enter(game, "Forest", A, { settle: false });
      game.advanceUntil((s) => s.awaiting !== null);
      const action = bot.act(game.controllerView(A));
      answers.push(JSON.stringify(action));
      simulations.push(bot.lastDecision?.simulations ?? 0);
      game.dispatch(action);
      game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.awaiting === null && s.priority.holder === A);
    }
    return { answers, simulations };
  };

  it("comes to the same colors for less, and the turn's next question starts from it", () => {
    const each = colors({ sharedPlan: false });
    const shared = colors({ sharedPlan: true });
    expect(shared.answers).toEqual(each.answers);
    expect(shared.simulations[0]).toBeLessThan(each.simulations[0]);
    expect(shared.simulations[1]).toBeLessThan(each.simulations[1] / 2);
  });
});

describe("the stand-in that plays the rest of our turn in a rollout, lightly", () => {
  it("passes over our own trigger without reading what it could do", () => {
    const { game } = table();
    lands(game, "Forest", 3);
    toHand(game, "Giant Growth");
    enter(game, "Elvish Visionary", A, { settle: false });
    game.advanceUntil((s) => s.zones.shared.stack.length > 0 && s.priority.holder === A);
    const view = game.controllerView(A);
    const quiet = { ...view, legalActions: () => { throw new Error("it asked"); } };
    expect(new LightActingController(A, registryOf(game)).act(quiet).type).toBe("pass-priority");
  });

  it("picks a land without playing one out on a copy", () => {
    const { game } = table();
    const view = herMove(game, "Swamp", "Forest", "Grizzly Bears");
    let copies = 0;
    const counted = { ...view, viewAfter: (...args: Parameters<NonNullable<ControllerView["viewAfter"]>>) => { copies += 1; return view.viewAfter?.(...args) ?? null; } };
    expect(new LightActingController(A, registryOf(game)).act(counted).type).toBe("play-land");
    expect(copies).toBe(0);
    expect(new HeuristicBotController(A, registryOf(game)).act(counted).type).toBe("play-land");
    expect(copies).toBeGreaterThan(0);
  });
});

describe("a clock that counts work", () => {
  const play = (options: EvalBotOptions, turns: number): { digest: string; simulations: number } => {
    const registry = registryOf(table().game);
    let simulations = 0;
    const seats = [A, B].map((player, i) => {
      const bot = new EvalBotController(player, registry, options);
      const act = bot.act.bind(bot);
      bot.act = (view) => {
        const action = act(view);
        simulations += bot.lastDecision?.simulations ?? 0;
        return action;
      };
      return { player, bot, cards: SAMPLE_DECKS[i]?.cards ?? [] };
    });
    const game = Game.create({
      seed: 11,
      registry,
      controllers: Object.fromEntries(seats.map(({ player, bot }) => [player, bot])),
      decks: seats.map(({ player, cards }) => ({ player, cards })),
    });
    game.advanceUntil((s) => s.result.over || s.turn.number > turns);
    return { digest: stateDigest(game.state), simulations };
  };

  it("goes on with the engine's work and not with time", () => {
    const { game } = table();
    const before = workClock();
    expect(workClock()).toBe(before);
    Game.fromSnapshot(game.state, { registry: registryOf(game) });
    expect(workClock()).toBeGreaterThan(before);
  });

  it("stops a search, and the game it was played on replays", () => {
    const counted = play({}, 12);
    const first = play({ timeBudgetMs: 3, now: workClock }, 12);
    expect(first.simulations).toBeLessThan(counted.simulations);
    expect(play({ timeBudgetMs: 3, now: workClock }, 12)).toEqual(first);
  });

  it("gives a turn's decisions an allowance between them", () => {
    const free = play({ timeBudgetMs: 1000, now: workClock }, 12);
    const held = play({ timeBudgetMs: 1000, now: workClock, turnBudgetMs: { own: 300, others: 0 } }, 12);
    expect(held.simulations).toBeLessThanOrEqual(free.simulations);
    const tight = play({ timeBudgetMs: 3, now: workClock, turnBudgetMs: { own: 6, others: 3 } }, 12);
    expect(play({ timeBudgetMs: 3, now: workClock, turnBudgetMs: { own: 6, others: 3 } }, 12)).toEqual(tight);
  });

  // Ashling's seat recast Greenwarden of Murasa 432 times in one turn, each
  // worth a little more than stopping.
  it("ends a turn that has taken its allowance twice over, but for an answer to an opponent's spell", () => {
    const { game } = table();
    lands(game, "Mountain", 4);
    lands(game, "Mountain", 2, B);
    let clock = 0;
    const bot = new EvalBotController(A, registryOf(game), {
      timeBudgetMs: 1e6,
      now: () => (clock += 1),
      turnBudgetMs: { own: 1, others: 1 },
    });
    const view = herMove(game, "Hill Giant");
    expect(bot.act(view).type).toBe("cast-spell");
    expect(bot.act(view).type).toBe("pass-priority");
    expect(bot.lastDecision?.via).toBe("turn is up");

    // Bob's Shock on the stack is hers to answer all the same.
    const shock = toHand(game, "Shock", B);
    game.dispatch({ type: "pass-priority", player: A });
    game.dispatch({ type: "cast-spell", player: B, card: shock, targets: [{ kind: "player", player: A }] });
    game.dispatch({ type: "pass-priority", player: B });
    expect(game.state.priority.holder).toBe(A);
    bot.act(game.controllerView(A));
    expect(bot.lastDecision?.via).not.toBe("turn is up");
  });
});

describe("computed values kept from one change to the next", () => {
  it("leave a game as it was without them", () => {
    const play = (kept: boolean): string => {
      const registry = registryOf(table().game);
      const game = Game.create({
        seed: 5,
        registry,
        controllers: Object.fromEntries([A, B].map((p) => [p, new HeuristicBotController(p, registry)])),
        decks: [A, B].map((player, i) => ({ player, cards: SAMPLE_DECKS[i + 2]?.cards ?? [] })),
      });
      const was = keepComputedValues(kept);
      try {
        game.advanceUntil((s) => s.result.over || s.turn.number > 14);
      } finally {
        keepComputedValues(was);
      }
      return stateDigest(game.state);
    };
    expect(play(true)).toBe(play(false));
  });
});

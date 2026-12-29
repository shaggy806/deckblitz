import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { CombatRolloutController } from "../bot/simulate.js";
import type { Keyword } from "../cards/define.js";
import { A, B, grant, lands, spawn, table, toHand } from "./harness.js";

/**
 * v1's blocks stand in for every defender in a look-ahead, and for our own seat
 * when the opponents' next turn is played out. They read neither first nor
 * double strike, so a creature dead before it dealt its damage was a trade.
 * With three lands and two creatures to cast a bot passed: in its look-ahead
 * whatever it cast blocked Tonberry and died (kept game R5UWA-14 turn 5,
 * 2026-12-28).
 */
const blocks = (mine: readonly string[], attacker: string, ...keywords: readonly Keyword[]): readonly string[] => {
  const { game } = table({ life: 40 });
  for (const name of mine) spawn(game, name);
  const id = spawn(game, attacker, B);
  game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === B);
  for (const keyword of keywords) grant(game, id, keyword);
  game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: id, defender: A }] });
  game.advanceUntil((s) => s.awaiting?.kind === "blockers" && s.awaiting.player === A);
  return new CombatRolloutController(A, game.registry)
    .declareBlockers(game.controllerView(A))
    .map((b) => game.state.objects[b.blocker]!.cardName)
    .sort();
};

describe("a stand-in's blocks against what strikes first", () => {
  it("trades with a creature like its own", () => {
    expect(blocks(["Hill Giant"], "Trained Armodon")).toEqual(["Hill Giant"]);
  });

  it("doesn't call it a trade to die before dealing damage", () => {
    expect(blocks(["Hill Giant"], "Trained Armodon", "first-strike")).toEqual([]);
    expect(blocks(["Hill Giant"], "Grizzly Bears", "first-strike", "deathtouch")).toEqual([]);
  });

  it("still blocks a first striker it lives through", () => {
    expect(blocks(["Hill Giant"], "Grizzly Bears", "first-strike")).toEqual(["Hill Giant"]);
  });

  it("counts a double striker's damage twice", () => {
    // Four of damage to a creature with three toughness, the attacker dying to
    // the three it deals between them: a trade, and nothing for Guardian Lions
    // to fear.
    expect(blocks(["Guardian Lions"], "Hill Giant")).toEqual(["Guardian Lions"]);
    expect(blocks(["Guardian Lions"], "Hill Giant", "double-strike")).toEqual([]);
  });

  it("doesn't pair up where one of the two dies before it deals damage", () => {
    expect(blocks(["Grizzly Bears", "Grizzly Bears"], "Hill Giant")).toHaveLength(2);
    expect(blocks(["Grizzly Bears", "Grizzly Bears"], "Hill Giant", "first-strike")).toEqual([]);
  });
});

describe("a creature in hand with a first striker across the table", () => {
  it("is cast", () => {
    const { game } = table({ life: 40 });
    lands(game, "Forest", 3);
    toHand(game, "Maester Seymour");
    // Past the stun counter it enters with: ready to attack, with first strike
    // and deathtouch on its own turn.
    const tonberry = game.state.objects[spawn(game, "Tonberry", B)]!;
    tonberry.tapped = false;
    tonberry.counters = {};
    spawn(game, "Dwarven Castle Guard", B);
    const bot = new EvalBotController(A, game.registry);
    const cast: string[] = [];
    for (let i = 0; i < 40; i += 1) {
      game.advanceUntil((s) => s.result.over || s.awaiting?.player === A || (s.awaiting === null && s.priority.holder === A) || s.turn.number > 1);
      if (game.state.result.over || game.state.turn.number > 1) break;
      const action = bot.act(game.controllerView(A));
      if (action.type === "cast-spell") cast.push(game.state.objects[action.card]!.cardName);
      game.dispatch(action);
    }
    expect(cast).toEqual(["Maester Seymour"]);
  });
});

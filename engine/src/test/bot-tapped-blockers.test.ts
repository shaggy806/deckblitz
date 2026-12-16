import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { DEFAULT_WEIGHTS, evaluateState } from "../bot/evaluate.js";
import { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, C, D, lands, spawn, table } from "./harness.js";

/** The same game, to be played on without changing the one it came from. */
const structuredCopy = (game: Game): Game => Game.fromSnapshot(game.snapshot(), { registry: game.registry });

/**
 * A creature tapped for a cost (station, "tap three untapped Zombies you
 * control") is a blocker gone until we untap: v2 charges for the attacks
 * that lets in (`EvalBotController.blocksGivenUp`) and says which creature it
 * taps (`withTapChoices`). The bot playing the user's seat stationed its
 * whole team two counters short and took 12 (the user's Liliana game,
 * 352VY-1 turn 25, 2026-12-15).
 */
describe("creatures tapped for a cost", () => {
  const boards: readonly (readonly [PlayerId, readonly string[]])[] = [
    [B, ["Hill Giant", "Grizzly Bears"]],
    [C, ["Hill Giant", "Hill Giant"]],
    [D, ["Hill Giant", "Grizzly Bears", "Grizzly Bears"]],
  ];
  /** Alice at 26 life with `source` and `team`, three boards across from her, with priority at `step` of `active`'s turn. */
  const position = (source: string, team: readonly string[], active: PlayerId, step: "postcombat-main" | "end") => {
    const { game } = table({ players: 4 });
    game.advanceUntil((s) => s.turnOrder[s.turn.activePlayerIndex] === active && s.turn.step === step && s.priority.holder === A);
    game.state.zones.perPlayer[A].hand = [];
    game.state.players[A].life = 26;
    lands(game, "Swamp", 2);
    const from = spawn(game, source);
    const ids = team.map((name) => spawn(game, name));
    for (const [player, names] of boards) for (const name of names) spawn(game, name, player);
    return { game, from, ids };
  };
  /** What v2 activates of `from`'s here, in order, each as the creatures it taps. */
  const taps = (game: Game, from: ObjectId): string[][] => {
    const bot = new EvalBotController(A, game.registry);
    const out: string[][] = [];
    for (let asked = 0; asked < 10; asked += 1) {
      const action = bot.act(game.controllerView(A));
      if (action.type !== "activate-ability" || action.source !== from) break;
      out.push((action.tap ?? []).map((id) => game.state.objects[id].cardName));
      game.dispatch(action);
      game.advanceUntil((s) => s.priority.holder === A && s.zones.shared.stack.length === 0);
    }
    return out;
  };

  it("station with the creatures the best blocker can cover for, and not with it", () => {
    const { game, from, ids } = position("Susur Secundi, Void Altar", ["Craw Wurm", "Hill Giant", "Grizzly Bears"], A, "postcombat-main");
    expect(taps(game, from)[0]).toEqual(["Hill Giant"]);
    expect(ids.filter((id) => !game.state.objects[id].tapped).map((id) => game.state.objects[id].cardName)).toContain("Craw Wurm");
  });

  it("attack first, and station after it, where no tap can light anything this turn", () => {
    const { game, from } = position("Susur Secundi, Void Altar", ["Craw Wurm", "Hill Giant", "Grizzly Bears"], A, "postcombat-main");
    const stations = (step: "precombat-main" | "postcombat-main", charge: number): number => {
      game.state.turn.step = step;
      game.state.objects[from].counters.charge = charge;
      return taps(structuredCopy(game), from).length;
    };
    expect(stations("precombat-main", 0)).toBe(0);
    expect(stations("postcombat-main", 0)).toBeGreaterThan(0);
    // Nine on it, and the Giant makes twelve.
    expect(stations("precombat-main", 9)).toBeGreaterThan(0);
  });

  it("wait for the end of the turn before ours where the ability can", () => {
    const zombies = ["Scathe Zombies", "Scathe Zombies", "Diregraf Ghoul", "Gravedigger"];
    const drawn = (active: PlayerId, step: "postcombat-main" | "end"): number => {
      const { game, from } = position("Cryptbreaker", zombies, active, step);
      return taps(game, from).filter((tapped) => tapped.length === 3).length;
    };
    expect(drawn(A, "postcombat-main")).toBe(0);
    expect(drawn(D, "end")).toBeGreaterThan(0);
  });
});

describe("a station card's counters", () => {
  it("are worth more at the threshold they reach than on the way, and nothing past the last", () => {
    const { game } = table();
    const altar = spawn(game, "Susur Secundi, Void Altar");
    const at = (n: number): number => {
      game.state.objects[altar].counters.charge = n;
      return evaluateState(structuredClone(game.state), game.registry, A, DEFAULT_WEIGHTS);
    };
    expect(at(12) - at(11)).toBeGreaterThan(at(11) - at(10));
    expect(at(15)).toBeCloseTo(at(12), 6);
  });
});

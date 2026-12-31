import { describe, expect, it } from "vitest";

import { attackKills, combatCreatures, damageThrough, hitsFor, opponentsLethalAlone, swingFrom } from "../bot/combat-math.js";
import { damageTimesBy } from "../bot/damage-times.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, C, spawn, table } from "./harness.js";

/**
 * What doubles combat damage, in the arithmetic of what an attack kills. The
 * evaluation has counted it since 2026-11-22, and this hadn't: in 181 kept
 * games with a doubler in some deck, seven turns of a bot's ended dead to one
 * opponent only once their damage is doubled, and five of them were its last
 * (2026-12-30).
 */
describe("a damage doubler in the arithmetic of an attack", () => {
  const board = (mine: readonly string[], theirs: readonly string[] = [], life = 40): { game: Game; ours: ObjectId[]; blockers: ObjectId[] } => {
    const { game } = table({ life, players: 3 });
    return { game, ours: mine.map((name) => spawn(game, name)), blockers: theirs.map((name) => spawn(game, name, B)) };
  };
  /** What `attackers` get through `blocks` in the engine, and by the arithmetic. */
  const dealt = (mine: readonly string[], theirs: readonly string[], sent: readonly number[], blocks: readonly (readonly [number, number])[]) => {
    const { game, ours, blockers } = board(mine, theirs);
    const attacking = sent.map((i) => ours[i]!);
    const creatures = combatCreatures(game.state, game.registry, A, false).filter((c) => attacking.includes(c.id));
    const home = combatCreatures(game.state, game.registry, B, true).filter((c) => blocks.some(([b]) => blockers[b] === c.id));
    const told = damageThrough(creatures, home).damage;
    game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
    game.dispatch({ type: "declare-attackers", player: A, attackers: attacking.map((attacker) => ({ attacker, defender: B })) });
    if (blocks.length > 0) {
      game.advanceUntil((s) => s.awaiting?.kind === "blockers" && s.awaiting.player === B);
      game.dispatch({ type: "declare-blockers", player: B, blocks: blocks.map(([b, a]) => ({ blocker: blockers[b]!, attacker: attacking[a]! })) });
    }
    game.advanceUntil((s) => s.turn.step === "postcombat-main" || s.turn.step === "end");
    return { told, engine: 40 - game.state.players[B].life };
  };

  it("is what the engine deals, blocked or not", () => {
    expect(dealt(["Twinflame Tyrant", "Craw Wurm"], [], [0, 1], [])).toEqual({ told: 18, engine: 18 });
    // Trample's excess is told before it is doubled (rule 702.19b): 6 at a 2/2 is 4, twice.
    expect(dealt(["Twinflame Tyrant", "Colossal Dreadmaw"], ["Grizzly Bears"], [1], [[0, 0]])).toEqual({ told: 8, engine: 8 });
    expect(dealt(["Craw Wurm", "Fiery Emancipation"], [], [0], [])).toEqual({ told: 18, engine: 18 });
    expect(dealt(["Craw Wurm", "Dictate of the Twin Gods"], [], [0], [])).toEqual({ told: 12, engine: 12 });
    expect(dealt(["Craw Wurm", "Gisela, Blade of Goldnight"], [], [0], [])).toEqual({ told: 12, engine: 12 });
  });

  it("is its controller's alone, but for one that doubles everyone's", () => {
    const by = (name: string): readonly number[] => {
      const { game } = board([name]);
      return [A, B, C].map((player: PlayerId) => damageTimesBy(game.state, game.registry, player));
    };
    expect(by("Twinflame Tyrant")).toEqual([2, 1, 1]);
    expect(by("Dictate of the Twin Gods")).toEqual([2, 2, 2]);
    expect(by("Fiery Emancipation")).toEqual([3, 1, 1]);
  });

  it("tells a swing back that kills, and an attack that does", () => {
    const { game } = board([], ["Twinflame Tyrant", "Craw Wurm", "Craw Wurm"], 25);
    // 15 a turn, 30 dealt.
    expect(swingFrom(game.state, game.registry, A, B).damage).toBe(30);
    expect(opponentsLethalAlone(game.state, game.registry, A)).not.toEqual([]);
    const attackers = combatCreatures(game.state, game.registry, B, false);
    expect(attackKills(game.state, game.registry, A, attackers, [])).toBe(true);
    expect(attackers.reduce((sum, c) => sum + hitsFor(game.state, game.registry, c.id), 0)).toBe(30);
  });
});

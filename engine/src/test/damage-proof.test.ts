/**
 * `bot/damage-proof.ts` and v1's combat read through it. Kept game Y9RMC
 * (2026-11-30): Prossh's bot attacked Multani into Alice's creatures under
 * Vigor, Vigor itself shielded by Kurbis, Harvest Celebrant; every blocker
 * was safe, Alice blocked with five and Multani died. v1's blocks, which
 * every attack search predicts its defenders with, had none of them block,
 * and v1's attacks, which every rollout plays its opponents with, made the
 * shields a trap that works on bots and not on people.
 */
import { describe, expect, it } from "vitest";

import { damageProof } from "../bot/damage-proof.js";
import { invalidateComputedCache } from "../characteristics.js";
import type { PlayerController } from "../controller.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, activate, spawn, table } from "./harness.js";

describe("damage no source can deal", () => {
  it("is Vigor's other creatures, not Vigor, and Vigor once Kurbis shields it", () => {
    const { game } = table();
    const vigor = spawn(game, "Vigor", A);
    const bears = spawn(game, "Grizzly Bears", A);
    const theirs = spawn(game, "Grizzly Bears", B);
    expect(damageProof(game.state, game.registry, bears)).toBe(true);
    expect(damageProof(game.state, game.registry, vigor)).toBe(false);
    expect(damageProof(game.state, game.registry, theirs)).toBe(false);
    const kurbis = spawn(game, "Kurbis, Harvest Celebrant", A);
    game.state.objects[kurbis].counters = { "+1/+1": 3 };
    game.state.objects[vigor].counters = { "+1/+1": 1 };
    invalidateComputedCache();
    activate(game, kurbis, 0, { targets: [{ kind: "object", object: vigor }] });
    expect(damageProof(game.state, game.registry, vigor)).toBe(true);
  });
});

// --- v1's combat ----------------------------------------------------------

const deck = (player: PlayerId) => ({ player, cards: Array<string>(40).fill("Forest") });

/** A two-player game at `kind`'s declaration, Bob's v1 attacking with
 * everything for the blockers, after `setup`. */
function at(kind: "attackers" | "blockers", setup: (game: Game) => void): Game {
  const controllers: Partial<Record<PlayerId, PlayerController>> =
    kind === "blockers" ? { [B]: new HeuristicBotController(B, game0Registry()) } : {};
  const game = Game.create({ seed: 3, registry: game0Registry(), controllers, decks: [deck(A), deck(B)] });
  game.advanceUntil((s) => s.priority.holder !== null);
  setup(game);
  game.advanceUntil((s) => (s.awaiting?.kind === kind && s.awaiting.player === A) || s.result.over);
  return game;
}

let registryMemo: Game["registry"] | null = null;
const game0Registry = (): Game["registry"] => (registryMemo ??= table().game.registry);

const viewOf = (game: Game) => ({ state: game.state, player: A, legalActions: () => game.legalActions(A) });

describe("v1 reads a blocker no damage reaches", () => {
  it("blocks for nothing with one", () => {
    const blocks = (withVigor: boolean) => {
      let bear: ObjectId | null = null;
      const game = at("blockers", (g) => {
        if (withVigor) g.debugSpawn("Vigor", A, "battlefield", { summoningSick: false, tapped: true });
        bear = g.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
        g.debugSpawn("Craw Wurm", B, "battlefield", { summoningSick: false });
      });
      expect(game.state.awaiting?.kind).toBe("blockers");
      return new HeuristicBotController(A, game.registry).declareBlockers(viewOf(game)).filter((b) => b.blocker === bear);
    };
    // A 2/2 in front of a 6/4 at 20 life: a chump, not worth it — unless the
    // Wurm's damage to it is prevented.
    expect(blocks(false)).toHaveLength(0);
    expect(blocks(true)).toHaveLength(1);
  });

  it("blocks a lethal attacker with an indestructible creature, not a chump", () => {
    // Kept game 745Q7-1 t25: a 14/14 indestructible Hero token beside Cid
    // before a 33/31 double striker at 35 life. The token survives the block
    // (rule 702.12b); read as dying to its toughness, Cid chumped instead.
    let colossus: ObjectId | null = null;
    let bear: ObjectId | null = null;
    const game = at("blockers", (g) => {
      g.state.players[A].life = 15;
      colossus = g.debugSpawn("Darksteel Colossus", A, "battlefield", { summoningSick: false });
      bear = g.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
      g.debugSpawn("Impervious Greatwurm", B, "battlefield", { summoningSick: false });
    });
    expect(game.state.awaiting?.kind).toBe("blockers");
    const blockers = new HeuristicBotController(A, game.registry).declareBlockers(viewOf(game)).map((b) => b.blocker);
    expect(blockers).toContain(colossus);
    expect(blockers).not.toContain(bear);
  });

  it("doesn't attack into a gang of them that kills it", () => {
    const attacks = (withVigor: boolean) => {
      const game = at("attackers", (g) => {
        g.debugSpawn("Ancient Brontodon", A, "battlefield", { summoningSick: false });
        if (withVigor) g.debugSpawn("Vigor", B, "battlefield", { summoningSick: false, tapped: true });
        for (let i = 0; i < 5; i += 1) g.debugSpawn("Grizzly Bears", B, "battlefield", { summoningSick: false });
      });
      expect(game.state.awaiting?.kind).toBe("attackers");
      return new HeuristicBotController(A, game.registry).declareAttackers(viewOf(game)).length;
    };
    // A 9/9 into five 2/2s: no pair of them kills it. Under Vigor all five
    // block it for nothing, and their 10 does.
    expect(attacks(false)).toBe(1);
    expect(attacks(true)).toBe(0);
  });
});

/**
 * "If a spell or ability that targets that creature would cause a source to
 * deal damage to that creature this turn, prevent that damage" (Silhouette —
 * `would-deal-damage` `byTargetingRecipient`, rule 615): the spell or
 * ability resolving as the damage is dealt (`GameState.resolvingTargets`),
 * whatever source it has deal it.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { B, activate, attack, cast, lands, nextTurn, ref, spawn, table, toHand, zone } from "./harness.js";

const damage = (game: Game, id: ObjectId): number => game.state.objects[id].damageMarked;

const silhouette = (game: Game, creature: ObjectId): void => {
  lands(game, "Island", 2);
  cast(game, toHand(game, "Silhouette"), { targets: [ref(creature)] });
};

describe("Silhouette", () => {
  it("prevents a spell's damage to the creature it targets", () => {
    const { game } = table();
    const giant = spawn(game, "Hill Giant", B);
    silhouette(game, giant);
    lands(game, "Mountain", 1);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(giant)] });
    expect(zone(game, giant)).toBe("battlefield");
    expect(damage(game, giant)).toBe(0);
  });

  it("prevents an ability's damage to it, but not that of a spell that doesn't target it", () => {
    const { game } = table();
    const giant = spawn(game, "Hill Giant", B);
    const pyromancer = spawn(game, "Prodigal Pyromancer");
    nextTurn(game);
    nextTurn(game);
    silhouette(game, giant);
    activate(game, pyromancer, 0, { targets: [ref(giant)] });
    expect(damage(game, giant)).toBe(0);
    lands(game, "Mountain", 2);
    cast(game, toHand(game, "Pyroclasm"));
    expect(damage(game, giant)).toBe(2);
  });

  it("prevents the damage a fight spell targeting it has the other creature deal", () => {
    const { game } = table();
    const giant = spawn(game, "Hill Giant", B);
    const bears = spawn(game, "Grizzly Bears");
    silhouette(game, giant);
    lands(game, "Forest", 1);
    cast(game, toHand(game, "Prey Upon"), { targets: [ref(bears), ref(giant)] });
    expect(damage(game, giant)).toBe(0);
    expect(zone(game, bears)).toBe("graveyard");
  });

  it("prevents no combat damage", () => {
    const { game, a, b } = table();
    const giant = spawn(game, "Hill Giant", B);
    const bears = spawn(game, "Grizzly Bears");
    nextTurn(game);
    nextTurn(game);
    silhouette(game, giant);
    b.declareBlockersFn = () => [{ blocker: giant, attacker: bears }];
    attack(game, a, [bears]);
    expect(damage(game, giant)).toBe(2);
  });
});

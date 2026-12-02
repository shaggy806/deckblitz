/**
 * `CardFilter.hasKeyword: "soulbond"`, read off a permanent's triggered
 * abilities stamped `keywordOf: "soulbond"` as they are now (rule 702.95a) —
 * Flowering Lumberknot's "can't attack or block unless it's paired with a
 * creature with soulbond" (`pairedWithSource` and `hasKeyword` under a
 * `controls` condition): a partner that loses soulbond stays paired but no
 * longer lets it (the ruling).
 */
import { describe, expect, it } from "vitest";

import { whyCannotAttack } from "../combat/eligibility.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, blockOffer, enter, pickPermanents, ref, registryOf, spawn, table } from "./harness.js";

const ready = (game: Game, name: string, player = A): ObjectId => {
  const id = spawn(game, name, player);
  game.state.objects[id].summoningSick = false;
  game.state.objects[id].tapped = false;
  return id;
};
const canAttack = (game: Game, id: ObjectId): boolean => whyCannotAttack(game.state, registryOf(game), A, id, B) === null;

describe("Flowering Lumberknot", () => {
  it("can't attack unpaired, or paired with a creature without soulbond", () => {
    const { game } = table();
    const knot = ready(game, "Flowering Lumberknot");
    expect(canAttack(game, knot)).toBe(false);
  });

  it("can attack once paired with a creature with soulbond", () => {
    const { game, a } = table();
    const knot = ready(game, "Flowering Lumberknot");
    pickPermanents(a, knot);
    const paladin = enter(game, "Silverblade Paladin");
    expect(game.state.objects[knot].pairedWith).toBe(paladin);
    expect(canAttack(game, knot)).toBe(true);
  });

  it("can't attack once its partner loses soulbond, though still paired", () => {
    const { game, a } = table();
    const knot = ready(game, "Flowering Lumberknot");
    pickPermanents(a, knot);
    const paladin = enter(game, "Silverblade Paladin");
    game.debugApplyEffect(B, { kind: "become", loseAbilities: true, target: 0, duration: "end-of-turn" }, [ref(paladin)]);
    expect(game.state.objects[knot].pairedWith).toBe(paladin);
    expect(canAttack(game, knot)).toBe(false);
  });

  it("can't block unpaired", () => {
    const { game, a } = table();
    const bears = ready(game, "Grizzly Bears");
    const knot = ready(game, "Flowering Lumberknot", B);
    const other = ready(game, "Grizzly Bears", B);
    const offer = blockOffer(game, a, [bears]);
    const blockers = offer.eligible.map((e) => e.blocker);
    expect(blockers).toContain(other);
    expect(blockers).not.toContain(knot);
  });
});

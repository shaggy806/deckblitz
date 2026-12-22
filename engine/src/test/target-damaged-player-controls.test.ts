/**
 * An `other` target slot's `controllerDamagedThisCombat`: its controller was dealt combat damage
 * this combat by the earlier slot's object (rule 506.1's combat phase, the journal's damage by
 * stint — 400.7) — Glen Elendra's "target creature you control that dealt combat damage to a player
 * this combat and target creature that player controls" (`planes-G.test.ts` plays the plane). And
 * the first slot's filter, `journaled` with `thisCombat`, in a turn with two combats.
 */
import { describe, expect, it } from "vitest";

import { defineCard } from "../cards/define.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { describeTargetSpec, type TargetSpec } from "../target.js";
import { matchesFilter } from "../filter.js";
import { A, B, C, attack, cast, destroy, ref, settle, spawn, table, toHand, toStep, zone } from "./harness.js";

const DEALT = { what: "dealt-combat-damage-to-player", thisCombat: true } as const;
const TARGETS: readonly TargetSpec[] = [
  { kind: "permanent", whose: "you", filter: { type: "creature", journaled: DEALT } },
  { kind: "optional", of: { kind: "other", of: "creature", than: { slot: 0 }, controllerDamagedThisCombat: true } },
];

/** Alice's bear hits bob and her giant hits carol; on to the end of combat, with an instant in her
 * hand that destroys its second target. */
function afterDamage(): { game: Game; bear: ObjectId; giant: ObjectId; bobs: ObjectId; carols: ObjectId; reprisal: ObjectId } {
  const { game, a } = table({ players: 3, ownRegistry: true });
  game.registry.register(
    defineCard({
      name: "Test Reprisal",
      manaCost: "{0}",
      colors: [],
      types: ["instant"],
      text: "Choose target creature you control that dealt combat damage to a player this combat and up to one target creature that player controls. Destroy the second creature.",
      targets: TARGETS,
      effect: { kind: "destroy", target: 1 },
    }),
  );
  const [bear, giant] = [spawn(game, "Grizzly Bears"), spawn(game, "Hill Giant")];
  const bobs = spawn(game, "Craw Wurm", B);
  const carols = spawn(game, "Craw Wurm", C);
  const reprisal = toHand(game, "Test Reprisal");
  a.declareAttackersFn = () => [
    { attacker: bear, defender: B },
    { attacker: giant, defender: C },
  ];
  toStep(game, "end-combat");
  return { game, bear, giant, bobs, carols, reprisal };
}

const steal = (game: Game, object: ObjectId, player: PlayerId): void =>
  game.debugApplyEffect(player, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(object)]);

describe("target creature that player controls, dealt combat damage by an earlier target", () => {
  it("takes that player's creature, not another damaged player's nor your own", () => {
    const { game, bear, giant, bobs, carols, reprisal } = afterDamage();
    const refused = (first: ObjectId, second: ObjectId): boolean =>
      game.canDispatch({ type: "cast-spell", player: A, card: reprisal, targets: [ref(first), ref(second)] }) !== null;
    expect(refused(bear, carols)).toBe(true);
    expect(refused(giant, bobs)).toBe(true);
    expect(refused(bear, giant)).toBe(true);
    expect(refused(giant, carols)).toBe(false);
    cast(game, reprisal, { targets: [ref(bear), ref(bobs)] });
    expect([bobs, carols].map((id) => zone(game, id))).toEqual(["graveyard", "battlefield"]);
    // The prompt says whose.
    expect(describeTargetSpec(TARGETS[1])).toBe(
      "creature other than target 1, controlled by a player target 1 dealt combat damage this combat (optional)",
    );
  });

  it("is illegal once that player no longer controls it (608.2b)", () => {
    const { game, bear, bobs, reprisal } = afterDamage();
    cast(game, reprisal, { targets: [ref(bear), ref(bobs)], settle: false });
    steal(game, bobs, C);
    settle(game);
    expect(zone(game, bobs)).toBe("battlefield");
  });

  it("stands though the creature that dealt the damage has left since", () => {
    const { game, bear, bobs, reprisal } = afterDamage();
    cast(game, reprisal, { targets: [ref(bear), ref(bobs)], settle: false });
    destroy(game, bear);
    settle(game);
    expect([bear, bobs].map((id) => zone(game, id))).toEqual(["graveyard", "graveyard"]);
  });

  it("the damage of an earlier combat this turn isn't this combat's", () => {
    const { game, a } = table();
    const [once, twice] = [spawn(game, "Grizzly Bears"), spawn(game, "Hill Giant")];
    const dealt = (thisCombat: boolean): boolean[] =>
      [once, twice].map((id) =>
        matchesFilter(game.state, game.registry, id, { journaled: thisCombat ? DEALT : { what: DEALT.what } }, { you: A }),
      );
    attack(game, a, [once, twice]);
    expect(dealt(true)).toEqual([true, true]);
    game.debugApplyEffect(A, { kind: "untap-all", filter: { type: "creature" } });
    game.debugApplyEffect(A, { kind: "additional-combat", afterThisPhase: true });
    a.declareAttackersFn = () => [{ attacker: twice, defender: B }];
    game.advanceUntil((s) => s.turn.step === "end-combat" && s.priority.holder === A);
    expect(game.state.turn.number).toBe(1);
    // The Giant dealt it in both, the Bears in the first alone.
    expect(dealt(true)).toEqual([false, true]);
    expect(dealt(false)).toEqual([true, true]);
  });
});

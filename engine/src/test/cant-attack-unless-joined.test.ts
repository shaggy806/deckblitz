/**
 * "Can't attack unless a black or green creature also attacks" (Scarred
 * Puma): `CantAttack.unlessJoinedBy`, a restriction on the whole declaration
 * (rule 508.1c) — `combat/eligibility.ts`'s `attackCompanyFor` names the
 * creatures matching the filter its controller could declare beside it, Okk's
 * `joinedBy`, so the offer, the validator, the requirements (508.1d) and the
 * drivers' fix-ups all read it.
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import { attackCompanyViolations, withinAttackCompany } from "../combat/attacking.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";

import { A, B, spawn, table, toStep } from "./harness.js";

type AttackOffer = Extract<LegalAction, { kind: "declare-attackers" }>;

const attackOffer = (game: Game): AttackOffer | undefined => {
  toStep(game, "declare-attackers");
  return game.legalActions(A).find((o): o is AttackOffer => o.kind === "declare-attackers");
};
const atBob = (...ids: readonly ObjectId[]): { attacker: ObjectId; defender: PlayerId }[] =>
  ids.map((attacker) => ({ attacker, defender: B }));
const attackWhy = (game: Game, ...ids: readonly ObjectId[]): string | null =>
  game.canDispatch({ type: "declare-attackers", player: A, attackers: atBob(...ids) });
const ids = (declared: readonly { attacker: ObjectId }[]): ObjectId[] => declared.map((d) => d.attacker).sort();

describe("Scarred Puma: can't attack unless a black or green creature also attacks", () => {
  it("isn't offered beside only red creatures", () => {
    const { game } = table();
    const puma = spawn(game, "Scarred Puma");
    const giant = spawn(game, "Hill Giant");
    const offer = attackOffer(game);
    expect(offer?.eligible).toEqual([giant]);
    expect(offer?.eligible).not.toContain(puma);
  });

  it("attacks beside a green or a black creature; not beside a red one", () => {
    const { game, a } = table();
    const puma = spawn(game, "Scarred Puma");
    const giant = spawn(game, "Hill Giant");
    const bears = spawn(game, "Grizzly Bears");
    const corpse = spawn(game, "Walking Corpse");
    const offer = attackOffer(game);
    if (offer === undefined) throw new Error("offered");
    expect([...offer.eligible].sort()).toEqual([puma, giant, bears, corpse].sort());
    expect(attackWhy(game, puma)).toMatch(/black creature or green creature/);
    expect(attackWhy(game, puma, giant)).toMatch(/black creature or green creature/);
    expect(attackWhy(game, puma, bears)).toBeNull();
    expect(attackWhy(game, puma, corpse)).toBeNull();
    expect(attackCompanyViolations(atBob(puma, giant), offer)).toEqual([
      { kind: "needs-companion", attacker: puma, companion: "a black creature or green creature" },
    ]);
    // A driver's fix-up sends the Puma home rather than bring a companion.
    expect(ids(withinAttackCompany(atBob(puma, giant), offer))).toEqual([giant]);
    a.declareAttackersFn = () => atBob(puma, corpse);
    toStep(game, "postcombat-main");
    expect(game.state.players[B].life).toBe(20 - 2 - 2);
  });

  it("must attack: it brings a black or green creature with it (508.1d)", () => {
    const { game } = table();
    const puma = spawn(game, "Scarred Puma");
    const giant = spawn(game, "Hill Giant");
    const bears = spawn(game, "Grizzly Bears");
    (game.state.playerEffects ??= []).push({
      owner: A,
      expires: "end-of-turn",
      combat: { rules: ["must-attack"], filter: { name: "Scarred Puma" }, side: A },
    });
    const offer = attackOffer(game);
    if (offer === undefined) throw new Error("offered");
    expect(offer.mustAttack).toEqual([puma]);
    expect(attackWhy(game, puma, giant)).toMatch(/black creature or green creature/);
    expect(attackWhy(game, puma, bears)).toBeNull();
    const fixed = withinAttackCompany([], offer);
    expect(ids(fixed)).toEqual(expect.arrayContaining([puma, bears]));
    expect(attackCompanyViolations(fixed, offer)).toEqual([]);
  });
});

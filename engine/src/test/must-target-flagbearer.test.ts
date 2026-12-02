import { describe, expect, it } from "vitest";
import type { Action, LegalAction } from "../actions.js";
import { candidateActions } from "../bot/candidates.js";
import { HeuristicBotController, RandomController, fitCastTargets } from "../controller.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { withRequiredTarget } from "../target.js";
import type { TargetRef } from "../target.js";
import { A, B, enter, grant, lands, nextTurn, pickTargets, spawn, subtypes, table, toHand, zone } from "./harness.js";

// Standard Bearer, Coalition Honor Guard, Coalition Flag: "While an opponent
// is choosing targets as part of casting a spell they control or activating
// an ability they control, that player must choose at least one Flagbearer on
// the battlefield if able" (rules 601.2c, 602.2b).

const obj = (object: ObjectId): TargetRef => ({ kind: "object", object });
const player = (p: PlayerId): TargetRef => ({ kind: "player", player: p });

/** Bob's turn, alice holding `alice` and bob `bob` on the battlefield. */
function bobsTurn(alice: readonly string[], bob: readonly string[] = [], players: 2 | 3 = 2) {
  const t = table({ players });
  const aliceIds = alice.map((name) => spawn(t.game, name, A));
  const bobIds = bob.map((name) => spawn(t.game, name, B));
  nextTurn(t.game);
  return { ...t, aliceIds, bobIds };
}

const castBy = (who: PlayerId, card: ObjectId, targets: readonly (TargetRef | null)[]): Action => ({
  type: "cast-spell",
  player: who,
  card,
  targets,
});

function offerFor(game: Game, who: PlayerId, card: ObjectId): Extract<LegalAction, { kind: "cast-spell" }> {
  const offer = game.legalActions(who).find((a) => a.kind === "cast-spell" && a.card === card);
  if (offer?.kind !== "cast-spell") throw new Error("no cast offer");
  return offer;
}

describe("Standard Bearer: an opponent must target a Flagbearer if able", () => {
  it("refuses an opponent's Murder at another creature, and takes it at the Flagbearer", () => {
    const { game, aliceIds } = bobsTurn(["Standard Bearer", "Grizzly Bears"]);
    const [bearer, bears] = aliceIds;
    lands(game, "Swamp", 3, B);
    const murder = toHand(game, "Murder", B);
    expect(offerFor(game, B, murder).mustTargetOneOf).toEqual([bearer]);
    expect(game.canDispatch(castBy(B, murder, [obj(bears)]))).toMatch(/must target Standard Bearer/);
    expect(game.canDispatch(castBy(B, murder, [obj(bearer)]))).toBeNull();
  });

  it("asks nothing of its own controller", () => {
    const t = table();
    spawn(t.game, "Standard Bearer", A);
    const bears = spawn(t.game, "Grizzly Bears", A);
    lands(t.game, "Swamp", 3, A);
    const murder = toHand(t.game, "Murder", A);
    expect(offerFor(t.game, A, murder).mustTargetOneOf).toBeUndefined();
    expect(t.game.canDispatch(castBy(A, murder, [obj(bears)]))).toBeNull();
  });

  it("covers a player target too: Lightning Bolt can't go at a player while a Flagbearer can be targeted", () => {
    const { game, aliceIds } = bobsTurn(["Standard Bearer"]);
    lands(game, "Mountain", 1, B);
    const bolt = toHand(game, "Lightning Bolt", B);
    expect(game.canDispatch(castBy(B, bolt, [player(A)]))).toMatch(/must target/);
    expect(game.canDispatch(castBy(B, bolt, [obj(aliceIds[0])]))).toBeNull();
  });

  it("asks nothing when no Flagbearer can be targeted (hexproof), or the spell can't target one", () => {
    const { game, aliceIds } = bobsTurn(["Standard Bearer", "Grizzly Bears"]);
    lands(game, "Swamp", 3, B);
    lands(game, "Mountain", 1, B);
    const spike = toHand(game, "Lava Spike", B);
    expect(game.canDispatch(castBy(B, spike, [player(A)]))).toBeNull();
    grant(game, aliceIds[0], "hexproof");
    const murder = toHand(game, "Murder", B);
    expect(offerFor(game, B, murder).mustTargetOneOf).toBeUndefined();
    expect(game.canDispatch(castBy(B, murder, [obj(aliceIds[1])]))).toBeNull();
  });

  it("needs only one Flagbearer among several targets (Arc Trail)", () => {
    const { game, aliceIds } = bobsTurn(["Standard Bearer", "Grizzly Bears"]);
    const [bearer, bears] = aliceIds;
    lands(game, "Mountain", 2, B);
    const trail = toHand(game, "Arc Trail", B);
    expect(game.canDispatch(castBy(B, trail, [player(A), obj(bears)]))).toMatch(/must target/);
    expect(game.canDispatch(castBy(B, trail, [obj(bears), obj(bearer)]))).toBeNull();
    expect(game.canDispatch(castBy(B, trail, [obj(bearer), player(A)]))).toBeNull();
  });

  it("counts the caster's own Flagbearer: Coalition Flag makes bob's creature one", () => {
    const { game, aliceIds, bobIds } = bobsTurn(["Coalition Honor Guard", "Grizzly Bears"], ["Grizzly Bears"]);
    const [guard, bears] = aliceIds;
    const [own] = bobIds;
    lands(game, "Plains", 1, B);
    lands(game, "Swamp", 3, B);
    const flag = toHand(game, "Coalition Flag", B);
    // Bob's Aura targets too: the Honor Guard is no creature he controls, so
    // it can't be a target, and nothing is asked of him.
    expect(game.canDispatch(castBy(B, flag, [obj(own)]))).toBeNull();
    game.dispatch(castBy(B, flag, [obj(own)]));
    game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.priority.holder === B);
    // "Is a Flagbearer" sets its creature types (rule 205.1a): no Bear now.
    expect(subtypes(game, own)).toEqual(["Flagbearer"]);
    const murder = toHand(game, "Murder", B);
    expect(offerFor(game, B, murder).mustTargetOneOf).toEqual(expect.arrayContaining([guard, own]));
    expect(game.canDispatch(castBy(B, murder, [obj(bears)]))).toMatch(/must target/);
    expect(game.canDispatch(castBy(B, murder, [obj(own)]))).toBeNull();
  });

  it("Coalition Flag's own rule binds its controller's opponents", () => {
    const t = table();
    const bears = spawn(t.game, "Grizzly Bears", A);
    const other = spawn(t.game, "Grizzly Bears", A);
    lands(t.game, "Plains", 1, A);
    const flag = toHand(t.game, "Coalition Flag", A);
    t.game.dispatch(castBy(A, flag, [obj(bears)]));
    t.game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.priority.holder === A);
    nextTurn(t.game);
    lands(t.game, "Swamp", 3, B);
    const murder = toHand(t.game, "Murder", B);
    expect(t.game.canDispatch(castBy(B, murder, [obj(other)]))).toMatch(/must target Grizzly Bears/);
    expect(t.game.canDispatch(castBy(B, murder, [obj(bears)]))).toBeNull();
  });

  it("covers an activated ability (Prodigal Sorcerer)", () => {
    const { game, aliceIds, bobIds } = bobsTurn(["Standard Bearer", "Grizzly Bears"], ["Prodigal Sorcerer"]);
    const [bearer, bears] = aliceIds;
    const offer = game.legalActions(B).find((a) => a.kind === "activate-ability" && a.source === bobIds[0]);
    expect(offer?.kind === "activate-ability" ? offer.mustTargetOneOf : undefined).toEqual([bearer]);
    const ping = (target: TargetRef): Action => ({
      type: "activate-ability",
      player: B,
      source: bobIds[0],
      abilityIndex: 0,
      targets: [target],
    });
    expect(game.canDispatch(ping(obj(bears)))).toMatch(/must target/);
    expect(game.canDispatch(ping(player(A)))).toMatch(/must target/);
    expect(game.canDispatch(ping(obj(bearer)))).toBeNull();
  });

  it("leaves a triggered ability's targets alone (Flametongue Kavu)", () => {
    const { game, b, aliceIds } = bobsTurn(["Standard Bearer", "Grizzly Bears"]);
    pickTargets(b, aliceIds[1]);
    enter(game, "Flametongue Kavu", B);
    expect(zone(game, aliceIds[1])).toBe("graveyard");
    expect(zone(game, aliceIds[0])).toBe("battlefield");
  });

  it("binds every opponent at a table of three", () => {
    const { game, aliceIds } = bobsTurn(["Standard Bearer", "Grizzly Bears"], [], 3);
    lands(game, "Swamp", 3, B);
    const murder = toHand(game, "Murder", B);
    expect(game.canDispatch(castBy(B, murder, [obj(aliceIds[1])]))).toMatch(/must target/);
  });
});

describe("the bots and the target picker meet it", () => {
  it("withRequiredTarget fills an empty optional slot first, then replaces a target", () => {
    const f = obj("f" as ObjectId);
    const x = obj("x" as ObjectId);
    const y = obj("y" as ObjectId);
    const optional = { kind: "optional", of: "creature" } as const;
    expect(withRequiredTarget(["creature", optional], [[x, f], [x, y, f]], [x, null], ["f" as ObjectId])).toEqual([x, f]);
    expect(withRequiredTarget(["creature"], [[x, f]], [x], ["f" as ObjectId])).toEqual([f]);
    expect(withRequiredTarget(["creature"], [[x]], [x], ["f" as ObjectId])).toBeNull();
    expect(withRequiredTarget(["creature"], [[x, f]], [f], ["f" as ObjectId])).toEqual([f]);
  });

  it("fitCastTargets (v1 and the fuzzer) and v2's candidates aim a Murder at the Flagbearer", () => {
    const { game, aliceIds } = bobsTurn(["Standard Bearer", "Grizzly Bears"]);
    const [bearer, bears] = aliceIds;
    lands(game, "Swamp", 3, B);
    const murder = toHand(game, "Murder", B);
    const offer = offerFor(game, B, murder);
    const fitted = fitCastTargets(offer, [obj(bears)], offer.targetOptions, offer.targetSpecs);
    expect(fitted).toEqual([obj(bearer)]);
    const candidates = candidateActions(offer, B);
    expect(candidates.length).toBeGreaterThan(0);
    for (const action of candidates) expect(game.canDispatch(action)).toBeNull();
  });

  it("a v1 bot's Murder and a random cast go at the Flagbearer", () => {
    class Probe extends HeuristicBotController {
      castFor(game: Game, offer: Extract<LegalAction, { kind: "cast-spell" }>): Action {
        return this.toCastSpell(game.state, offer);
      }
    }
    const { game, aliceIds } = bobsTurn(["Grizzly Bears", "Standard Bearer", "Grizzly Bears"]);
    lands(game, "Swamp", 3, B);
    const murder = toHand(game, "Murder", B);
    const offer = offerFor(game, B, murder);
    const action = new Probe(B, game.registry).castFor(game, offer);
    expect(action.type === "cast-spell" ? action.targets : []).toEqual([obj(aliceIds[1])]);
    for (let seed = 0; seed < 8; seed += 1) {
      const random = new RandomController(B, () => (seed + 0.5) / 8).actionFor(offer);
      expect(game.canDispatch(random)).toBeNull();
    }
  });
});

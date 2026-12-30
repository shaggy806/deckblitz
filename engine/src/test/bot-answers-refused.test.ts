/**
 * Answers of the bots' the engine refused, each stopping a game of the
 * card-strength runs (2026-12-29, `docs/plans/card-strength.md`): a payment
 * for more targets than were chosen, a copy's new targets one short, and an X
 * the offer named and the cast couldn't have (2026-12-30): more than the
 * permission allows, or than a Treasure given up for the spell leaves to pay,
 * or fewer sacrificed than pay for it without the creatures that convoke it.
 */
import { describe, expect, it } from "vitest";

import { type Action, convokeProofFor, type LegalAction } from "../actions.js";
import { candidateActions } from "../bot/candidates.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import type { GameState } from "../state.js";

import { castGiving } from "../target-count.js";
import { A, activate, B, C, cast, lands, ref, spawn, table, toGraveyard, toHand, zone } from "./harness.js";

/** v1, saying how it would cast one offer. */
class Probe extends HeuristicBotController {
  castOf(state: GameState, offer: Extract<LegalAction, { kind: "cast-spell" }>): Action {
    return this.toCastSpell(state, offer);
  }
}

describe("a spell that costs more for each target, paid for by tapping artifacts", () => {
  it("is paid for as many targets as the quick bot chose, not as many as it could have", () => {
    // Inspiring Statuary: nonartifact spells have improvise. Twinflame costs
    // {2}{R} more for each target beyond the first, so the payment proved for
    // three creatures taps more artifacts than the one it copies can use.
    const { game } = table();
    lands(game, "Mountain", 5);
    for (const name of ["Inspiring Statuary", "Mind Stone", "Fellwar Stone", "Star Compass", "Fire Diamond", "Marble Diamond", "Sky Diamond"]) spawn(game, name);
    for (const name of ["Craw Wurm", "Hill Giant", "Serra Angel"]) spawn(game, name);
    const twinflame = toHand(game, "Twinflame");
    const offer = game.legalActions(A).find((l) => l.kind === "cast-spell" && l.card === twinflame);
    if (offer?.kind !== "cast-spell") throw new Error("Twinflame isn't offered");
    const forOne = { ...offer, targetOptions: offer.targetOptions.map((slot, i) => (i === 0 ? slot : [])) };
    const bot = new Probe(A, game.registry);
    for (const legal of [offer, forOne]) {
      const action = bot.castOf(game.state, legal);
      expect(action.type).toBe("cast-spell");
      const sim = Game.fromSnapshot(game.snapshot(), { registry: game.registry });
      expect(() => sim.dispatch(action), JSON.stringify(action)).not.toThrow();
    }
  });
});

describe("new targets for a copy of a spell with up to two", () => {
  it("are as many as it had (rule 707.10c)", () => {
    // Carol's Force of Vigor on two artifacts of Bob's, copied by Alice: one
    // more permanent worth destroying, so one of the two could move there and
    // the other has nowhere better to go.
    const { game } = table({ players: 4 });
    const bot = new HeuristicBotController(A, game.registry);
    const targets = ["Sol Ring", "Mind Stone"].map((name) => spawn(game, name, B));
    spawn(game, "Rhystic Study", C);
    lands(game, "Mountain", 4);
    lands(game, "Forest", 4);
    const force = toHand(game, "Force of Vigor");
    const flare = toHand(game, "Flare of Duplication");
    cast(game, force, { targets: targets.map((id) => ref(id)), settle: false });
    cast(game, flare, { targets: [ref(force)], settle: false });
    for (let i = 0; i < 16 && game.state.awaiting?.kind !== "choose-targets"; i += 1) {
      const holder = game.state.priority.holder;
      // "You may choose new targets": yes.
      if (game.state.awaiting?.kind === "choose-modes") game.dispatch({ type: "choose-modes", player: game.state.awaiting.player, modes: [0] });
      else if (holder !== null) game.dispatch({ type: "pass-priority", player: holder });
    }
    const awaiting = game.state.awaiting;
    if (awaiting?.kind !== "choose-targets") throw new Error(`no new targets asked for: ${awaiting?.kind}`);
    expect(awaiting.current).toHaveLength(2);
    const action = bot.act(game.controllerView(A));
    if (action.type !== "choose-targets") throw new Error(action.type);
    expect(action.targets.filter((t) => t !== null && t !== undefined)).toHaveLength(2);
    expect(() => game.dispatch(action)).not.toThrow();
  });
});

describe("an attacker that takes two blockers or none, and no more than one", () => {
  it("is offered to no blocker (509.1b), and the quick bot takes the hit", () => {
    // Boggart Brute has menace; Alpha Authority: "can't be blocked by more
    // than one creature".
    const { game } = table({ life: 3 });
    const brute = spawn(game, "Boggart Brute");
    const authority = spawn(game, "Alpha Authority");
    game.state.objects[authority]!.attachedTo = brute;
    const bears = [0, 1].map(() => spawn(game, "Grizzly Bears", B));
    game.state.objects[brute]!.summoningSick = false;
    game.advanceUntil((s) => s.awaiting?.kind === "attackers");
    game.dispatch({ type: "declare-attackers", player: A, attackers: [{ attacker: brute, defender: B }] });
    game.advanceUntil((s) => s.awaiting?.kind === "blockers" || s.turn.step === "postcombat-main");
    if (game.state.awaiting?.kind === "blockers") {
      const offer = game.legalActions(B).find((l) => l.kind === "declare-blockers");
      expect(offer?.kind === "declare-blockers" && offer.eligible).toEqual([]);
      const action = new HeuristicBotController(B, game.registry).act(game.controllerView(B));
      expect(action).toMatchObject({ type: "declare-blockers", blocks: [] });
      game.dispatch(action);
    }
    expect(() =>
      Game.fromSnapshot(game.snapshot(), { registry: game.registry }).dispatch({ type: "declare-blockers", player: B, blocks: bears.map((blocker) => ({ blocker, attacker: brute })) }),
    ).toThrow();
  });
});

const castOf = (game: Game, card: string): Extract<LegalAction, { kind: "cast-spell" }> => {
  const offer = game.legalActions(A).find((l) => l.kind === "cast-spell" && l.card === card);
  if (offer?.kind !== "cast-spell") throw new Error(`${card} isn't offered`);
  return offer;
};
const answers = (game: Game, action: Action): void => {
  const sim = Game.fromSnapshot(game.snapshot(), { registry: game.registry });
  expect(() => sim.dispatch(action), JSON.stringify(action)).not.toThrow();
};

describe("an {X} spell a permission lets be cast up to a mana value (601.3e)", () => {
  it.each([
    ["Serra Paragon", "Hangarback Walker", 1],
    ["Lurrus of the Dream-Den", "Walking Ballista", 1],
    ["Serra Paragon", "Stonecoil Serpent", 3],
  ])("under %s, %s is offered at no more than X %i", (keeper, name, most) => {
    const { game } = table();
    lands(game, "Wastes", 8);
    spawn(game, keeper);
    const card = toGraveyard(game, name);
    const offer = castOf(game, card);
    expect(offer.xCost).toMatchObject({ maxX: most });
    const action = new Probe(A, game.registry).castOf(game.state, offer);
    expect(action).toMatchObject({ type: "cast-spell", xValue: most });
    answers(game, action);
    expect(zone(game, card)).toBe("graveyard");
  });

  it("is offered at all the mana pays for where the permission asks nothing of it", () => {
    const { game } = table();
    lands(game, "Wastes", 8);
    spawn(game, "Muldrotha, the Gravetide");
    expect(castOf(game, toGraveyard(game, "Hangarback Walker")).xCost).toMatchObject({ maxX: 4 });
  });
});

describe("an {X} spell that sacrifices what would have paid for it (601.2g)", () => {
  /** Reshape ({X}{U}{U}, sacrifice an artifact) on two Islands and two Treasures. */
  const board = (...more: string[]) => {
    const { game } = table();
    lands(game, "Island", 2);
    const treasures = [0, 1].map(() => spawn(game, "Treasure Token"));
    const others = more.map((name) => spawn(game, name));
    return { game, treasures, others, reshape: toHand(game, "Reshape") };
  };

  it("says how much X each Treasure given up leaves, and is offered at the most", () => {
    const { game, treasures, others, reshape } = board("Ornithopter");
    const offer = castOf(game, reshape);
    expect(offer.xCost).toMatchObject({ maxX: 2 });
    expect([...(offer.sacrifice?.choices ?? [])].sort()).toEqual([...treasures, ...others].sort());
    expect(offer.sacrifice?.maxX).toEqual(Object.fromEntries(treasures.map((id) => [id, 1])));
    expect(castGiving(offer, treasures[0]).xCost?.maxX).toBe(1);
    expect(castGiving(offer, others[0])).toBe(offer);
    for (const [sacrifice, xValue] of [[treasures[0], 1], [others[0], 2]] as const) answers(game, { type: "cast-spell", player: A, card: reshape, targets: [], sacrifice, xValue });
  });

  it("is offered at no more than any of them leaves", () => {
    const { game, reshape } = board();
    const offer = castOf(game, reshape);
    expect(offer.xCost).toMatchObject({ maxX: 1 });
    expect(offer.sacrifice?.maxX).toBeUndefined();
  });

  it("is cast by the quick bot, and listed by the search, with something that leaves its X", () => {
    const { game, others, reshape } = board("Ornithopter");
    const offer = castOf(game, reshape);
    const quick = new Probe(A, game.registry).castOf(game.state, offer);
    expect(quick).toMatchObject({ xValue: 2, sacrifice: others[0] });
    for (const action of [quick, ...candidateActions(offer, A)]) answers(game, action);
  });
});

describe("a spell cheaper for each permanent sacrificed, with convoke (601.2f, 702.51a)", () => {
  /** Rottenmouth Viper ({5}{B}, {1} less for each nonland permanent) with one Swamp, `creatures` out and a Wand that gives it convoke. */
  const board = (...creatures: string[]) => {
    const { game } = table();
    lands(game, "Swamp", 1);
    const wand = spawn(game, "Wand of the Worldsoul");
    game.state.objects[wand]!.tapped = false;
    for (const name of creatures) spawn(game, name);
    const viper = toHand(game, "Rottenmouth Viper");
    activate(game, wand, 1);
    return { game, viper, offer: castOf(game, viper) };
  };

  it("says which creatures pay beside each number given up", () => {
    const { game, viper, offer } = board("Grizzly Bears", "Grizzly Bears", "Grizzly Bears");
    // Two given up leave {3}{B}: the three Bears and the Swamp.
    expect(offer.xCost).toMatchObject({ minX: 2, maxX: 4 });
    expect(offer.convoke).toMatchObject({ manaAffordable: false });
    for (const [xValue, taps] of [[2, 3], [3, 2], [4, 1]] as const) {
      const convoke = convokeProofFor(offer.convoke!, xValue);
      expect(convoke, `X=${xValue}`).toHaveLength(taps);
      answers(game, { type: "cast-spell", player: A, card: viper, targets: [], xValue, convoke });
    }
  });

  it("is cast by the quick bot with what it can spare, not with its board", () => {
    const spare = board("Goblin Token", "Goblin Token", "Goblin Token");
    const action = new Probe(A, spare.game.registry).castOf(spare.game.state, spare.offer);
    expect(action).toMatchObject({ type: "cast-spell", xValue: 2 });
    answers(spare.game, action);
    const good = board("Serra Angel", "Serra Angel", "Serra Angel");
    expect(new Probe(A, good.game.registry).castOf(good.game.state, good.offer).type).toBe("pass-priority");
  });
});

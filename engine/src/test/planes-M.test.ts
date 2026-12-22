/**
 * The "Unknown Planechase" playtest planes about clashes, votes, dice and commanders: every
 * ability played through the turn structure or the planar die (rule 901.9), "you" being the
 * planar controller (901.6), and each choice the text gives a player made by that player.
 */
import { describe, expect, it } from "vitest";

import { whyCannotAttack } from "../combat/eligibility.js";
import type { ScriptedController } from "../controller.js";
import type { Game } from "../game.js";
import { createRng, type ObjectId, type PlayerId, type Rng } from "../primitives.js";
import { planarFace, type PlanarFace } from "../random-results.js";
import { activePlayerOf } from "../state.js";

import {
  A,
  B,
  C,
  cast,
  controller,
  hand,
  lands,
  life,
  named,
  nextTurn,
  pickTargets,
  ref,
  registryOf,
  settle,
  spawn,
  table,
  toHand,
  toLibrary,
  toStep,
  tokensNamed,
  zone,
} from "./harness.js";

const faceUpNames = (game: Game): string[] =>
  (game.state.planechase?.faceUp ?? []).map(({ object }) => game.state.objects[object].cardName);

/** Set the game's random stream to a place where its next draws are dice of these sides coming up
 * these numbers: a planar die is one of 6, read as a face. */
function nextRolls(game: Game, rolls: readonly { readonly sides: number; readonly comesUp: (n: number) => boolean }[]): void {
  const fits = (seed: number): boolean => {
    const rng = createRng(seed);
    return rolls.every(({ sides, comesUp }) => comesUp(1 + Math.floor(rng.next() * sides)));
  };
  let seed = 1;
  while (!fits(seed)) seed += 1;
  (game as unknown as { rng: Rng }).rng = createRng(seed);
}
const face = (f: PlanarFace) => ({ sides: 6, comesUp: (n: number) => planarFace(n) === f });

/** `player` rolls the planar die as the special action (rule 901.9), to come up `f`. */
function roll(game: Game, f: PlanarFace, player: PlayerId = A, opts: { settle?: boolean } = {}): void {
  nextRolls(game, [face(f)]);
  const why = game.canDispatch({ type: "roll-planar-die", player });
  if (why !== null) throw new Error(`the roll was refused: ${why}`);
  game.dispatch({ type: "roll-planar-die", player });
  if (opts.settle !== false) settle(game);
}

const canAttack = (game: Game, attacker: ObjectId, defender: PlayerId | ObjectId): boolean =>
  whyCannotAttack(game.state, registryOf(game), controller(game, attacker), attacker, defender) === null;

/** `seat` answers every yes-or-no `yes`, and leaves each card it clashed with on top. */
function answers(seat: ScriptedController, yes: boolean): { asked: number } {
  const seen = { asked: 0 };
  seat.chooseModesFn = (_view, _min, _max, texts) => {
    const top = texts.findIndex((t) => t.startsWith("Leave it on top"));
    if (top >= 0) return [top];
    seen.asked += 1;
    return yes ? [0] : [];
  };
  return seen;
}

describe("Lorwyn Arena", () => {
  it("clashes with a target opponent as you planeswalk there and at your upkeep, whoever's turn it is", () => {
    const { game, a, b } = table({ players: 3, planarDeck: ["Tazeem", "Lorwyn Arena"] });
    const mine = toLibrary(game, "Hill Giant", A); // mana value 4
    toLibrary(game, "Craw Wurm", B); // 6: a clash with bob would lose
    toLibrary(game, "Wastes", C); // 0
    pickTargets(a, C);
    const before = hand(game, A).length;
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Lorwyn Arena"]);
    // Won against carol, the Giant left on top and drawn.
    expect(hand(game, A).length).toBe(before + 1);
    expect(zone(game, mine)).toBe("hand");

    // Bob's upkeep: he controls the plane, so he clashes, and draws for his win.
    pickTargets(b, A);
    const bobs = hand(game, B).length;
    nextTurn(game, "upkeep");
    settle(game);
    expect(activePlayerOf(game.state)).toBe(B);
    expect(hand(game, B).length).toBe(bobs + 1);
    expect(named(game, "Craw Wurm")).toEqual([]);
  });

  it("a win draws first, then may cast a spell from hand free: the card just drawn, or nothing", () => {
    const { game, a } = table({ planarDeck: ["Lorwyn Arena"] });
    const wurm = toLibrary(game, "Craw Wurm", A);
    pickTargets(a, B);
    let offered: readonly ObjectId[] = [];
    a.chooseCastNowFn = (_view, offer) => {
      offered = offer.cards;
      return { type: "cast-spell", player: A, card: wurm, targets: [], via: "effect", free: true };
    };
    roll(game, "chaos");
    expect(offered).toContain(wurm);
    expect(zone(game, wurm)).toBe("battlefield");

    // Declined: the card drawn stays in hand.
    const second = table({ planarDeck: ["Lorwyn Arena"] });
    const giant = toLibrary(second.game, "Hill Giant", A);
    pickTargets(second.a, B);
    roll(second.game, "chaos");
    expect(zone(second.game, giant)).toBe("hand");
  });

  it("losing or tying draws nothing, and an opponent winning your clash gets nothing", () => {
    const { game, a } = table({ planarDeck: ["Lorwyn Arena"] });
    toLibrary(game, "Hill Giant", B);
    pickTargets(a, B);
    const [mine, theirs] = [hand(game, A).length, hand(game, B).length];
    roll(game, "chaos");
    expect([hand(game, A).length, hand(game, B).length]).toEqual([mine, theirs]);

    const tie = table({ planarDeck: ["Lorwyn Arena"] });
    pickTargets(tie.a, B);
    const before = hand(tie.game, A).length;
    roll(tie.game, "chaos");
    expect(hand(tie.game, A).length).toBe(before);
  });

  it("a clash an opponent starts and you win counts too", () => {
    const { game, b } = table({ planarDeck: ["Lorwyn Arena"] });
    toLibrary(game, "Hill Giant", A);
    toLibrary(game, "Wastes", B);
    const before = hand(game, A).length;
    pickTargets(b);
    game.debugApplyEffect(B, { kind: "clash" });
    settle(game);
    expect(hand(game, A).length).toBe(before + 1);
  });
});

describe("City Hall", () => {
  it("makes you the monarch as you planeswalk there, not as the starting plane", () => {
    const { game } = table({ planarDeck: ["City Hall"] });
    expect(game.state.monarch ?? null).toBeNull();
    const walked = table({ planarDeck: ["Tazeem", "City Hall"] });
    roll(walked.game, "planeswalker");
    expect(walked.game.state.monarch).toBe(A);
  });

  it("chaos: each player may take two tapped Treasures, and an opponent who does can't attack you next turn, only then", () => {
    const { game, a, b, c } = table({ players: 3, planarDeck: ["City Hall", "Tazeem"] });
    const bobs = spawn(game, "Grizzly Bears", B);
    const carols = spawn(game, "Grizzly Bears", C);
    const walker = spawn(game, "Ajani, Caller of the Pride", A);
    const [asked, , declined] = [answers(a, true), answers(b, true), answers(c, false)];
    roll(game, "chaos");
    expect([asked.asked, declined.asked]).toEqual([1, 1]);
    expect([A, B, C].map((p) => tokensNamed(game, "Treasure Token", p))).toEqual([2, 2, 0]);
    expect(named(game, "Treasure Token").every((id) => game.state.objects[id].tapped)).toBe(true);

    // Bob's next turn: not alice, though her planeswalker and carol are fair game.
    toStep(game, "precombat-main", B);
    const late = spawn(game, "Hill Giant", B);
    expect([bobs, late].map((id) => canAttack(game, id, A))).toEqual([false, false]);
    expect([canAttack(game, bobs, walker), canAttack(game, bobs, C)]).toEqual([true, true]);
    // Carol declined.
    toStep(game, "precombat-main", C);
    expect(canAttack(game, carols, A)).toBe(true);
    // Bob's turn after that one: over.
    toStep(game, "precombat-main", B);
    expect(canAttack(game, bobs, A)).toBe(true);
  });

  it("chaos: taking the Treasures yourself keeps you from attacking nobody", () => {
    const { game, a, b } = table({ planarDeck: ["City Hall", "Tazeem"] });
    const mine = spawn(game, "Grizzly Bears", A);
    answers(a, true);
    answers(b, false);
    roll(game, "chaos");
    expect(tokensNamed(game, "Treasure Token", A)).toBe(2);
    expect(canAttack(game, mine, B)).toBe(true);
    nextTurn(game);
    toStep(game, "precombat-main", A);
    expect(canAttack(game, mine, B)).toBe(true);
  });
});

describe("Tarnation", () => {
  const bolt = (game: Game, target: PlayerId | ObjectId, player: PlayerId): void => {
    lands(game, "Mountain", 1, player);
    cast(game, toHand(game, "Lightning Bolt", player), { player, targets: [ref(target)] });
  };

  it("asks whoever commits a crime, once for each one, and nobody for a spell that isn't", () => {
    const { game, a, b } = table({ planarDeck: ["Tarnation"] });
    const [alice, bob] = [answers(a, true), answers(b, true)];
    const [mine, theirs] = [hand(game, A).length, hand(game, B).length];
    bolt(game, B, A);
    expect([hand(game, A).length, alice.asked]).toEqual([mine + 1, 1]);
    // Aimed at yourself: no crime.
    bolt(game, A, A);
    expect([hand(game, A).length, alice.asked]).toEqual([mine + 1, 1]);
    // An opponent's crime, on your turn: theirs to draw for.
    game.advanceUntil((s) => s.priority.holder === B);
    bolt(game, spawn(game, "Hill Giant", A), B);
    expect([hand(game, B).length, bob.asked]).toEqual([theirs + 1, 1]);
    expect(hand(game, A).length).toBe(mine + 1);
  });

  it("may be declined", () => {
    const { game, a } = table({ planarDeck: ["Tarnation"] });
    const seen = answers(a, false);
    const before = hand(game, A).length;
    bolt(game, B, A);
    expect([hand(game, A).length, seen.asked]).toEqual([before, 1]);
  });

  it("chaos deals 1 damage to any target, a crime of yours when it's an opponent", () => {
    const { game, a } = table({ planarDeck: ["Tarnation"] });
    const seen = answers(a, true);
    const before = hand(game, A).length;
    pickTargets(a, B);
    roll(game, "chaos");
    expect(life(game, B)).toBe(19);
    expect([hand(game, A).length, seen.asked]).toEqual([before + 1, 1]);

    const own = table({ planarDeck: ["Tarnation"] });
    const elf = spawn(own.game, "Llanowar Elves", A);
    const none = answers(own.a, true);
    pickTargets(own.a, elf);
    roll(own.game, "chaos");
    expect(zone(own.game, elf)).toBe("graveyard");
    expect(none.asked).toBe(0);
  });
});

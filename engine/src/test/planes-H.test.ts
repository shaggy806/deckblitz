/**
 * Planechase planes and phenomena about copies, votes and each player's
 * choices, each played through the planar die or the turn structure: a
 * phenomenon encountered as its table planeswalks (rule 312.5), a plane's
 * "when you planeswalk to" and upkeep triggers, and its chaos ability (311.7).
 * "You" is the planar controller (901.6). What "each player chooses" is chosen
 * in turn order from the active player and then happens at once (101.4).
 */
import { describe, expect, it } from "vitest";

import { defineCard } from "../cards/define.js";
import type { ScriptedController } from "../controller.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { PlanarFace } from "../random-results.js";
import { printedCardName } from "../state.js";

import {
  A,
  B,
  C,
  activate,
  controller,
  counters,
  destroy,
  enter,
  graveyard,
  hand,
  keywords,
  lands,
  life,
  named,
  nextTurn,
  pickModes,
  pickPermanents,
  pickTargets,
  pt,
  ref,
  settle,
  spawn,
  supertypes,
  table,
  toHand,
  toLibrary,
  toStep,
  tokensNamed,
  watchTargets,
  zone,
} from "./harness.js";

const faceUpNames = (game: Game): string[] =>
  (game.state.planechase?.faceUp ?? []).map(({ object }) => game.state.objects[object].cardName);

const lastPlanarFace = (game: Game): PlanarFace | undefined => {
  for (let i = game.state.eventLog.length - 1; i >= 0; i -= 1) {
    const e = game.state.eventLog[i];
    if (e.type === "dice-rolled" && e.planar !== undefined) return e.planar;
  }
  return undefined;
};

type TableOptions = NonNullable<Parameters<typeof table>[0]>;

/** Alice rolls the planar die, and everything it sets off resolves. */
function roll(game: Game): void {
  game.dispatch({ type: "roll-planar-die", player: A });
  settle(game);
}

/** A Planechase table, alice's turn 1 main phase, whose first roll of the
 * planar die comes up `face` (the die is the game's own random stream, so the
 * seed is searched for). */
function tableRolling(face: PlanarFace, planarDeck: readonly string[], opts: TableOptions = {}) {
  for (let seed = 1; seed < 200; seed += 1) {
    const probe = table({ ...opts, seed, planarDeck });
    probe.game.dispatch({ type: "roll-planar-die", player: A });
    if (lastPlanarFace(probe.game) === face) return table({ ...opts, seed, planarDeck });
  }
  throw new Error(`no seed under 200 rolls ${face}`);
}

/** Every time the seat is asked to pick permanents, `name` is noted in
 * `order` and what it was offered in the record it gives back. */
function notePicks(seat: ScriptedController, name: string, order: string[], pick: (offered: readonly ObjectId[]) => readonly ObjectId[]) {
  const seen: { offered: readonly ObjectId[][] } = { offered: [] };
  seat.choosePermanentsFn = (_view, eligible) => {
    order.push(name);
    seen.offered = [...seen.offered, [...eligible]];
    return pick(eligible);
  };
  return seen;
}

const isToken = (game: Game, id: ObjectId): boolean => game.state.objects[id].isToken === true;
const library = (game: Game, player: PlayerId = A): readonly ObjectId[] => game.state.zones.perPlayer[player].library;

describe("Caught in a Parallel Universe", () => {
  const DECK = ["Tazeem", "Caught in a Parallel Universe", "Panopticon"];

  it("gives each player a token copy, with menace, of a creature of the player to their left", () => {
    const { game, a, b, c } = tableRolling("planeswalker", DECK, { players: 3 });
    const bear = spawn(game, "Grizzly Bears", A);
    const elves = spawn(game, "Llanowar Elves", A);
    const giant = spawn(game, "Hill Giant", B);
    const orc = spawn(game, "Gray Ogre", B);
    const dreadmaw = spawn(game, "Colossal Dreadmaw", C);
    const angel = spawn(game, "Serra Angel", C);
    const order: string[] = [];
    const alice = notePicks(a, "alice", order, () => [giant]);
    const bob = notePicks(b, "bob", order, () => [angel]);
    const carol = notePicks(c, "carol", order, () => [bear]);
    roll(game);
    // In turn order from the active player, the last asked before any token is made.
    expect(order).toEqual(["alice", "bob", "carol"]);
    expect([...alice.offered[0]].sort()).toEqual([giant, orc].sort());
    expect([...bob.offered[0]].sort()).toEqual([dreadmaw, angel].sort());
    expect([...carol.offered[0]].sort()).toEqual([bear, elves].sort());
    const copies: readonly [string, PlayerId][] = [["Hill Giant", A], ["Serra Angel", B], ["Grizzly Bears", C]];
    for (const [name, player] of copies) {
      expect(tokensNamed(game, name, player), name).toBe(1);
      const token = named(game, name, player).find((id) => isToken(game, id))!;
      expect(keywords(game, token).has("menace"), name).toBe(true);
    }
    expect(keywords(game, giant).has("menace")).toBe(false);
    // The Angel's copy flies: the rest of what it copies is there too.
    expect(keywords(game, named(game, "Serra Angel", B)[0]).has("flying")).toBe(true);
    expect(faceUpNames(game)).toEqual(["Panopticon"]);
  });

  it("gives nothing to a player whose left has no creature", () => {
    const { game } = tableRolling("planeswalker", DECK);
    spawn(game, "Grizzly Bears", A);
    roll(game);
    expect(tokensNamed(game, "Grizzly Bears", B)).toBe(1);
    expect(game.battlefield.filter((id) => isToken(game, id) && controller(game, id) === A)).toEqual([]);
    expect(faceUpNames(game)).toEqual(["Panopticon"]);
  });
});

describe("Prime Minister's Cabinet Room", () => {
  const DECK = ["Prime Minister's Cabinet Room", "Tazeem"];

  it("makes a creature of yours a copy of an opponent's at the beginning of your combat, for good", () => {
    const { game, a } = table({ planarDeck: DECK });
    const bear = spawn(game, "Grizzly Bears", A);
    const angel = spawn(game, "Serra Angel", B);
    const seen = watchTargets(a, () => [bear, angel]);
    toStep(game, "begin-combat");
    settle(game);
    expect(seen.offered).toEqual([[bear], [angel]]);
    expect(pt(game, bear)).toEqual({ power: 4, toughness: 4 });
    expect(keywords(game, bear).has("flying")).toBe(true);
    expect(controller(game, bear)).toBe(A);
    // No duration: still the Angel next turn.
    nextTurn(game);
    expect(pt(game, bear)).toEqual({ power: 4, toughness: 4 });
  });

  it("may leave your own creature out", () => {
    const { game, a } = table({ planarDeck: DECK });
    const bear = spawn(game, "Grizzly Bears", A);
    const angel = spawn(game, "Serra Angel", B);
    pickTargets(a, null, angel);
    toStep(game, "begin-combat");
    settle(game);
    expect(pt(game, bear)).toEqual({ power: 2, toughness: 2 });
  });

  it("does nothing if the creature to copy is gone by the time it resolves", () => {
    const { game, a } = table({ planarDeck: DECK });
    const bear = spawn(game, "Grizzly Bears", A);
    const angel = spawn(game, "Serra Angel", B);
    pickTargets(a, bear, angel);
    toStep(game, "begin-combat");
    game.advanceUntil((s) => s.zones.shared.stack.length > 0);
    game.debugApplyEffect(B, { kind: "destroy", target: 0 }, [ref(angel)]);
    settle(game);
    expect(zone(game, angel)).toBe("graveyard");
    expect(pt(game, bear)).toEqual({ power: 2, toughness: 2 });
  });

  it("exiles the creature with the most votes, starting with you, none of yours up for it", () => {
    const { game, a, b, c } = tableRolling("chaos", DECK, { players: 3 });
    const bear = spawn(game, "Grizzly Bears", A);
    const giant = spawn(game, "Hill Giant", B);
    const angel = spawn(game, "Serra Angel", C);
    const order: string[] = [];
    const alice = notePicks(a, "alice", order, () => [giant]);
    const bob = notePicks(b, "bob", order, () => [angel]);
    const carol = notePicks(c, "carol", order, () => [giant]);
    roll(game);
    expect(order).toEqual(["alice", "bob", "carol"]);
    for (const seen of [alice, bob, carol]) expect([...seen.offered[0]].sort()).toEqual([giant, angel].sort());
    expect([zone(game, bear), zone(game, giant), zone(game, angel)]).toEqual(["battlefield", "exile", "battlefield"]);
  });

  it("exiles every creature tied for the most votes", () => {
    const { game, a, b } = tableRolling("chaos", DECK);
    const giant = spawn(game, "Hill Giant", B);
    const angel = spawn(game, "Serra Angel", B);
    const elves = spawn(game, "Llanowar Elves", B);
    pickPermanents(a, giant);
    pickPermanents(b, angel);
    roll(game);
    expect([zone(game, giant), zone(game, angel), zone(game, elves)]).toEqual(["exile", "exile", "battlefield"]);
  });
});

describe("Morphic Tide", () => {
  const DECK = ["Tazeem", "Morphic Tide", "Krosa"];
  const emptyLibraries = (game: Game, players: readonly PlayerId[] = [A, B]): void => {
    for (const p of players) for (const id of [...library(game, p)]) game.debugMove(id, "exile");
  };

  it("shuffles each player's permanents in and puts down as many cards: planeswalkers too, then enchantments", () => {
    const { game } = tableRolling("planeswalker", DECK, { players: 3 });
    emptyLibraries(game, [A, B, C]);
    const bear = spawn(game, "Grizzly Bears", A);
    const ring = spawn(game, "Sol Ring", A);
    const anthem = spawn(game, "Glorious Anthem", A);
    // Bob's own creature, which alice controls: it's his to shuffle in.
    const giant = spawn(game, "Hill Giant", B);
    game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(giant)]);
    expect(controller(game, giant)).toBe(A);
    // Three permanents of alice's, a token of hers making a fourth card
    // revealed: the planeswalker in her library.
    game.debugApplyEffect(A, { kind: "create-token", token: "Soldier Token", count: 1 }, []);
    const ajani = toLibrary(game, "Ajani Goldmane");
    // Carol's creature and token are two: her library's land comes too.
    const elves = spawn(game, "Llanowar Elves", C);
    game.debugApplyEffect(C, { kind: "create-token", token: "Soldier Token", count: 1 }, []);
    const forest = toLibrary(game, "Forest", C);
    roll(game);
    for (const id of [bear, ring, anthem, ajani, giant, elves, forest]) expect(zone(game, id)).toBe("battlefield");
    expect([giant, elves, forest].map((id) => controller(game, id))).toEqual([B, C, C]);
    expect(counters(game, ajani, "loyalty")).toBe(4);
    expect(tokensNamed(game, "Soldier Token")).toBe(0);
    expect(faceUpNames(game)).toEqual(["Krosa"]);
  });

  it("puts what isn't put onto the battlefield on the bottom of the library", () => {
    const { game } = tableRolling("planeswalker", DECK);
    emptyLibraries(game);
    const shocks = [toLibrary(game, "Shock"), toLibrary(game, "Shock")];
    game.debugApplyEffect(A, { kind: "create-token", token: "Soldier Token", count: 2 }, []);
    roll(game);
    expect([...library(game)].sort()).toEqual([...shocks].sort());
    expect(game.battlefield).toEqual([]);
  });
});

describe("The Pit", () => {
  const DEMON = "6/6 Black Demon Token (Flying, Trample, Upkeep Sacrifice)";

  it("has each player create an Angel or a Demon, their choice, all at once", () => {
    const { game, a, b, c } = tableRolling("planeswalker", ["Tazeem", "The Pit"], { players: 3, ownRegistry: true });
    game.registry.register(
      defineCard({
        name: "Test Token Watcher",
        manaCost: "{0}",
        colors: [],
        types: ["enchantment"],
        text: "Whenever one or more tokens enter, draw a card.",
        triggered: [
          {
            trigger: { on: "enters-battlefield", who: "any", filter: { token: true }, batched: true },
            targets: [],
            effect: { kind: "draw", amount: 1 },
            resolve: null,
            text: "Whenever one or more tokens enter, draw a card.",
          },
        ],
      }),
    );
    spawn(game, "Test Token Watcher");
    const drawn = hand(game).length;
    pickModes(a, 0);
    pickModes(b, 1);
    pickModes(c, 0);
    roll(game);
    expect([A, B, C].map((p) => tokensNamed(game, "3/3 White Angel Token", p))).toEqual([1, 0, 1]);
    expect([A, B, C].map((p) => tokensNamed(game, DEMON, p))).toEqual([0, 1, 0]);
    const demon = named(game, DEMON, B)[0];
    expect(pt(game, demon)).toEqual({ power: 6, toughness: 6 });
    // One event, so one trigger.
    expect(hand(game).length).toBe(drawn + 1);
  });

  it("has the Demon sacrifice another creature each upkeep, or deal 6 damage to its controller", () => {
    const { game, a, b } = tableRolling("planeswalker", ["Tazeem", "The Pit"]);
    pickModes(a, 0);
    pickModes(b, 1);
    const bear = spawn(game, "Grizzly Bears", B);
    roll(game);
    nextTurn(game);
    expect(zone(game, bear)).toBe("graveyard");
    expect(life(game, B)).toBe(20);
    nextTurn(game);
    nextTurn(game);
    expect(life(game, B)).toBe(14);
  });

  it("has each player sacrifice a nonartifact creature on chaos", () => {
    const { game, b } = tableRolling("chaos", ["The Pit", "Tazeem"], { players: 3 });
    const ornithopter = spawn(game, "Ornithopter", A);
    const bear = spawn(game, "Grizzly Bears", A);
    const giant = spawn(game, "Hill Giant", B);
    const elves = spawn(game, "Llanowar Elves", B);
    const thopter = spawn(game, "Ornithopter", C);
    b.chooseSacrificesFn = () => [elves];
    roll(game);
    expect([ornithopter, bear, giant, elves, thopter].map((id) => zone(game, id))).toEqual([
      "battlefield",
      "graveyard",
      "battlefield",
      "graveyard",
      "battlefield",
    ]);
  });
});

describe("The Wilds", () => {
  it("creates a Food when you planeswalk to it and at the beginning of your upkeep", () => {
    const { game } = tableRolling("planeswalker", ["Tazeem", "The Wilds"]);
    roll(game);
    expect(tokensNamed(game, "Food Token", A)).toBe(1);
    // Bob's upkeep: he's the planar controller now.
    nextTurn(game);
    expect([tokensNamed(game, "Food Token", A), tokensNamed(game, "Food Token", B)]).toEqual([1, 1]);
    nextTurn(game);
    expect([tokensNamed(game, "Food Token", A), tokensNamed(game, "Food Token", B)]).toEqual([2, 1]);
  });

  /** Chaos ensues with bob the target: the Foods it made [alice, bob], the
   * one the starting plane made in alice's first upkeep left out. */
  const chaos = (setUp: (t: ReturnType<typeof table>) => ObjectId | undefined): number[] => {
    const t = tableRolling("chaos", ["The Wilds", "Tazeem"]);
    const sacrificed = setUp(t);
    expect([A, B].map((p) => tokensNamed(t.game, "Food Token", p))).toEqual([1, 0]);
    pickTargets(t.a, B);
    roll(t.game);
    if (sacrificed !== undefined) expect(zone(t.game, sacrificed)).toBe("graveyard");
    return [tokensNamed(t.game, "Food Token", A) - 1, tokensNamed(t.game, "Food Token", B)];
  };

  it("has target player sacrifice a creature of their choice on chaos, for a Food of yours", () => {
    const made = chaos(({ game, b }) => {
      spawn(game, "Colossal Dreadmaw", B);
      const bear = spawn(game, "Grizzly Bears", B);
      b.chooseSacrificesFn = () => [bear];
      return bear;
    });
    expect(made).toEqual([1, 0]);
  });

  it("makes two if its toughness was 4 or greater, counters and all", () => {
    const made = chaos(({ game }) => {
      const bear = spawn(game, "Grizzly Bears", B);
      game.debugApplyEffect(B, { kind: "add-counter", target: 0, counter: "+1/+1", amount: 2 }, [ref(bear)]);
      return bear;
    });
    expect(made).toEqual([2, 0]);
  });

  it("makes none if they sacrifice nothing", () => {
    expect(chaos(() => undefined)).toEqual([0, 0]);
  });
});

describe("Cliffside Market", () => {
  it("may exchange your life total with target player's as you planeswalk to it and in your upkeep", () => {
    const { game, a, b } = tableRolling("planeswalker", ["Tazeem", "Cliffside Market"]);
    game.debugApplyEffect(A, { kind: "lose-life", amount: 15, who: "you" }, []);
    pickTargets(a, B);
    pickModes(a, 0);
    roll(game);
    expect([life(game, A), life(game, B)]).toEqual([20, 5]);
    // Bob's upkeep is his to exchange in: he declines.
    pickTargets(b, A);
    pickModes(b);
    nextTurn(game);
    expect([life(game, A), life(game, B)]).toEqual([20, 5]);
    nextTurn(game);
    expect([life(game, A), life(game, B)]).toEqual([5, 20]);
  });

  it("exchanges control of two target permanents that share a card type on chaos", () => {
    const { game, a } = tableRolling("chaos", ["Cliffside Market", "Tazeem"]);
    const bear = spawn(game, "Grizzly Bears", A);
    const anthem = spawn(game, "Glorious Anthem", A);
    const thopter = spawn(game, "Ornithopter", B);
    pickTargets(a, bear, thopter);
    roll(game);
    expect([controller(game, bear), controller(game, thopter), controller(game, anthem)]).toEqual([B, A, A]);
  });

  it("refuses two that share none", () => {
    const { game, a } = tableRolling("chaos", ["Cliffside Market", "Tazeem"]);
    const bear = spawn(game, "Grizzly Bears", A);
    const anthem = spawn(game, "Glorious Anthem", B);
    const seen = watchTargets(a, () => [bear, anthem]);
    game.dispatch({ type: "roll-planar-die", player: A });
    settle(game);
    // Nothing legal to pair: the ability is removed (rule 603.3d), unasked.
    expect(seen.asked).toBe(0);
    expect([controller(game, bear), controller(game, anthem)]).toEqual([A, B]);
  });
});

describe("Immersturm", () => {
  it("has the entering creature's controller choose the target, and whether it's dealt", () => {
    const { game, a, b } = table({ planarDeck: ["Immersturm", "Tazeem"] });
    const alice = watchTargets(a);
    pickTargets(b, A);
    pickModes(b, 0);
    enter(game, "Hill Giant", B);
    expect(alice.asked).toBe(0);
    expect(life(game, A)).toBe(17);
    pickModes(b);
    enter(game, "Hill Giant", B);
    expect(life(game, A)).toBe(17);
  });

  it("blinks a creature back under its owner's control on chaos, which enters anew", () => {
    const { game, a, b } = tableRolling("chaos", ["Immersturm", "Tazeem"]);
    const giant = spawn(game, "Hill Giant", B);
    game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(giant)]);
    pickTargets(a, giant);
    pickTargets(b, A);
    pickModes(b, 0);
    roll(game);
    expect([zone(game, giant), controller(game, giant)]).toEqual(["battlefield", B]);
    expect(life(game, A)).toBe(17);
  });
});

/** A table whose rolls of the planar die, alice making each with everything
 * the one before set off resolved and `between` done, come up `faces` in
 * order. She has the mana for them (rule 901.9). */
function tableRollingEach(
  faces: readonly PlanarFace[],
  planarDeck: readonly string[],
  opts: TableOptions = {},
  between: (game: Game) => void = () => undefined,
) {
  const start = (seed: number) => {
    const t = table({ ...opts, seed, planarDeck });
    lands(t.game, "Wastes", 3);
    return t;
  };
  for (let seed = 1; seed < 2000; seed += 1) {
    const { game } = start(seed);
    const came = faces.every((face, i) => {
      if (i > 0) between(game);
      roll(game);
      return lastPlanarFace(game) === face;
    });
    if (came) return start(seed);
  }
  throw new Error(`no seed under 2000 rolls ${faces.join(", ")}`);
}

describe("Grand Ossuary", () => {
  const DECK = ["Grand Ossuary", "Tazeem"];

  /** Runs until a player is choosing a trigger's targets: who, among what,
   * and how many counters they divide. */
  const choosing = (game: Game) => {
    game.advanceUntil((s) => s.awaiting?.kind === "choose-targets");
    const { awaiting } = game.state;
    if (awaiting?.kind !== "choose-targets") throw new Error("nobody is choosing targets");
    return {
      player: awaiting.player,
      total: awaiting.divide?.total,
      offered: awaiting.options.flat().map((t) => (t.kind === "object" ? t.object : t.player)).sort(),
    };
  };
  const dies = (game: Game, id: ObjectId): void => {
    game.debugApplyEffect(C, { kind: "destroy", target: 0 }, [ref(id)]);
  };

  it("has the dead creature's controller divide its power in counters among creatures of theirs alone", () => {
    const { game } = table({ planarDeck: DECK, players: 3 });
    const giant = spawn(game, "Hill Giant", B);
    const bear = spawn(game, "Grizzly Bears", B);
    const elves = spawn(game, "Llanowar Elves", B);
    const alices = spawn(game, "Serra Angel", A);
    const carols = spawn(game, "Gray Ogre", C);
    dies(game, giant);
    expect(choosing(game)).toEqual({ player: B, total: 3, offered: [bear, elves].sort() });
    // At least one each, and all of them (rule 601.2d); never another player's.
    const answer = (targets: readonly ObjectId[], division: number[]) =>
      ({ type: "choose-targets", player: B, targets: targets.map(ref), division }) as const;
    expect(game.canDispatch(answer([bear, elves], [3, 0]))).not.toBeNull();
    expect(game.canDispatch(answer([bear, elves], [1, 1]))).not.toBeNull();
    expect(game.canDispatch(answer([alices], [3]))).not.toBeNull();
    game.dispatch(answer([bear, elves], [2, 1]));
    settle(game);
    expect([bear, elves, alices, carols].map((id) => counters(game, id))).toEqual([2, 1, 0, 0]);
  });

  it("has a dead token's controller divide them too", () => {
    const { game } = table({ planarDeck: DECK, players: 3 });
    game.debugApplyEffect(B, { kind: "create-token", token: "3/3 White Angel Token", count: 1 });
    settle(game);
    const bear = spawn(game, "Grizzly Bears", B);
    spawn(game, "Serra Angel", A);
    dies(game, named(game, "3/3 White Angel Token", B)[0]);
    expect(choosing(game)).toEqual({ player: B, total: 3, offered: [bear] });
    game.dispatch({ type: "choose-targets", player: B, targets: [ref(bear)], division: [3] });
    settle(game);
    expect(counters(game, bear)).toBe(3);
  });

  it("is the planar controller's to divide when the creature was theirs, its power as it last existed", () => {
    const { game } = table({ planarDeck: DECK, players: 3 });
    const elves = spawn(game, "Llanowar Elves", A);
    const bear = spawn(game, "Grizzly Bears", A);
    spawn(game, "Hill Giant", B);
    game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "+1/+1", amount: 3 }, [ref(elves)]);
    dies(game, elves);
    expect(choosing(game)).toEqual({ player: A, total: 4, offered: [bear] });
    game.dispatch({ type: "choose-targets", player: A, targets: [ref(bear)], division: [4] });
    settle(game);
    expect(pt(game, bear)).toEqual({ power: 6, toughness: 6 });
  });

  it("puts the counters as that player's own doing", () => {
    const { game, a, b } = table({ planarDeck: DECK });
    spawn(game, "All Will Be One", A);
    spawn(game, "All Will Be One", B);
    const giant = spawn(game, "Hill Giant", B);
    const bear = spawn(game, "Grizzly Bears", B);
    const alice = watchTargets(a);
    pickTargets(b, A);
    dies(game, giant);
    choosing(game);
    game.dispatch({ type: "choose-targets", player: B, targets: [ref(bear)], division: [3] });
    settle(game);
    expect(counters(game, bear)).toBe(3);
    // Bob put them, so his All Will Be One deals 3 to alice and hers nothing.
    expect([life(game, A), life(game, B)]).toEqual([17, 20]);
    expect(alice.asked).toBe(0);
  });

  it("gives no counter to a target that's gone, or no longer that player's, as it resolves", () => {
    const { game } = table({ planarDeck: DECK });
    const giant = spawn(game, "Hill Giant", B);
    const [bear, elves, ogre] = ["Grizzly Bears", "Llanowar Elves", "Gray Ogre"].map((n) => spawn(game, n, B));
    dies(game, giant);
    choosing(game);
    game.dispatch({ type: "choose-targets", player: B, targets: [bear, elves, ogre].map(ref), division: [1, 1, 1] });
    game.debugApplyEffect(A, { kind: "exile", target: 0 }, [ref(elves)]);
    game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(ogre)]);
    settle(game);
    expect(zone(game, elves)).toBe("exile");
    expect([controller(game, ogre), counters(game, ogre), counters(game, bear)]).toEqual([A, 0, 1]);
  });

  it("asks nobody anything for a creature with no power, or with none left to put counters on", () => {
    const { game, b } = table({ planarDeck: DECK });
    const bob = watchTargets(b);
    const thopter = spawn(game, "Ornithopter", B);
    const bear = spawn(game, "Grizzly Bears", B);
    dies(game, thopter);
    settle(game);
    expect(zone(game, thopter)).toBe("graveyard");
    expect(counters(game, bear)).toBe(0);
    dies(game, bear);
    settle(game);
    expect(zone(game, bear)).toBe("graveyard");
    expect(bob.asked).toBe(0);
  });

  it("a copy of it may be given new targets, still among that player's creatures (707.10c)", () => {
    const { game } = table({ planarDeck: DECK });
    lands(game, "Wastes", 2);
    const resonator = spawn(game, "Strionic Resonator", A);
    const giant = spawn(game, "Hill Giant", A);
    const [bear, elves] = ["Grizzly Bears", "Llanowar Elves"].map((n) => spawn(game, n, A));
    spawn(game, "Serra Angel", B);
    dies(game, giant);
    choosing(game);
    game.dispatch({ type: "choose-targets", player: A, targets: [ref(bear)], division: [3] });
    game.advanceUntil((s) => s.zones.shared.stack.length === 1 && s.awaiting === null && s.priority.holder === A);
    game.dispatch({
      type: "activate-ability",
      player: A,
      source: resonator,
      abilityIndex: 0,
      targets: [ref(game.state.zones.shared.stack[0])],
    });
    expect(choosing(game)).toMatchObject({ player: A, offered: [bear, elves].sort() });
    game.dispatch({ type: "choose-targets", player: A, targets: [ref(elves)] });
    settle(game);
    expect([counters(game, bear), counters(game, elves)]).toEqual([3, 3]);
  });

  it("exiles every creature on chaos, each player's total power in Saprolings, then planeswalks", () => {
    const { game } = tableRolling("chaos", DECK, { players: 3 });
    const mine = ["Grizzly Bears", "Llanowar Elves"].map((n) => spawn(game, n, A));
    const angel = spawn(game, "Serra Angel", B);
    game.debugApplyEffect(B, { kind: "add-counter", target: 0, counter: "+1/+1", amount: 1 }, [ref(angel)]);
    roll(game);
    expect([...mine, angel].map((id) => zone(game, id))).toEqual(["exile", "exile", "exile"]);
    expect([A, B, C].map((p) => tokensNamed(game, "Saproling Token", p))).toEqual([3, 5, 0]);
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
  });
});

describe("The Doctor's Tomb", () => {
  const DECK = ["The Doctor's Tomb", "Tazeem"];

  it("exiles a creature that would die, and its controller loses 2 life, whoever owns it", () => {
    const { game } = table({ planarDeck: DECK, players: 3 });
    const traveler = spawn(game, "Doomed Traveler", B);
    destroy(game, traveler);
    expect(zone(game, traveler)).toBe("exile");
    // It never died: no Spirit.
    expect(tokensNamed(game, "Spirit Token")).toBe(0);
    expect([A, B, C].map((p) => life(game, p))).toEqual([20, 18, 20]);
    const stolen = spawn(game, "Grizzly Bears", B);
    game.debugApplyEffect(C, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(stolen)]);
    destroy(game, stolen);
    expect(zone(game, stolen)).toBe("exile");
    expect([A, B, C].map((p) => life(game, p))).toEqual([20, 18, 18]);
  });

  it("does so once for each of several, tokens too, sacrificed or not", () => {
    const { game } = table({ planarDeck: DECK });
    game.debugApplyEffect(B, { kind: "create-token", token: "Saproling Token", count: 3 }, []);
    spawn(game, "Grizzly Bears", B);
    spawn(game, "Hill Giant", A);
    game.debugApplyEffect(A, { kind: "destroy-all", filter: { type: "creature" } }, []);
    settle(game);
    expect(tokensNamed(game, "Saproling Token")).toBe(0);
    expect([life(game, A), life(game, B)]).toEqual([18, 12]);
    const pet = spawn(game, "Blood Pet", A);
    activate(game, pet);
    expect(zone(game, pet)).toBe("exile");
    expect(life(game, A)).toBe(16);
  });

  it("leaves alone what isn't a creature dying", () => {
    const { game } = table({ planarDeck: DECK });
    const anthem = spawn(game, "Glorious Anthem", B);
    destroy(game, anthem);
    const bear = toLibrary(game, "Grizzly Bears", B);
    game.debugApplyEffect(B, { kind: "mill", target: "you", amount: 1 }, []);
    expect([zone(game, anthem), zone(game, bear)]).toEqual(["graveyard", "graveyard"]);
    expect(life(game, B)).toBe(20);
  });

  it("stops once the plane is turned face down", () => {
    const { game } = tableRolling("planeswalker", DECK);
    const bear = spawn(game, "Grizzly Bears", B);
    roll(game);
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    destroy(game, bear);
    expect(zone(game, bear)).toBe("graveyard");
    expect(life(game, B)).toBe(20);
  });

  it("gives way to another exile, its controller's choice, that costs them nothing (616.1)", () => {
    const { game } = table({ planarDeck: DECK });
    spawn(game, "Rest in Peace", A);
    const bear = spawn(game, "Grizzly Bears", A);
    destroy(game, bear);
    expect(zone(game, bear)).toBe("exile");
    expect(life(game, A)).toBe(20);
  });

  it("redistributes life totals on chaos", () => {
    const { game, a } = tableRolling("chaos", DECK, { players: 3 });
    game.debugApplyEffect(A, { kind: "lose-life", amount: 15, who: "you" }, []);
    game.debugApplyEffect(C, { kind: "lose-life", amount: 8, who: "you" }, []);
    a.chooseModesFn = (_view, _min, _max, texts) => [
      Math.max(texts.indexOf(`${A} gets 20 life (has 5)`), texts.indexOf(`${B} gets 5 life (has 20)`)),
    ];
    roll(game);
    expect([A, B, C].map((p) => life(game, p))).toEqual([20, 5, 12]);
  });
});

describe("sAnS mERcY", () => {
  it("has each player choose a nonblack creature of theirs, then destroys those creatures", () => {
    const { game, a, b, c } = tableRolling("planeswalker", ["Tazeem", "sAnS mERcY"], { players: 3 });
    const [bear, giant] = ["Grizzly Bears", "Hill Giant"].map((n) => spawn(game, n, A));
    const [angel, bat] = ["Serra Angel", "Vampire Nighthawk"].map((n) => spawn(game, n, B));
    const carols = spawn(game, "Vampire Nighthawk", C);
    const order: string[] = [];
    const alice = notePicks(a, "alice", order, () => [giant]);
    const bob = notePicks(b, "bob", order, () => [angel]);
    notePicks(c, "carol", order, () => [carols]);
    roll(game);
    // Carol has only a black one: she chooses nothing.
    expect(order).toEqual(["alice", "bob"]);
    expect([...alice.offered[0]].sort()).toEqual([bear, giant].sort());
    expect(bob.offered[0]).toEqual([angel]);
    expect([bear, giant, angel, bat, carols].map((id) => zone(game, id))).toEqual([
      "battlefield",
      "graveyard",
      "graveyard",
      "battlefield",
      "battlefield",
    ]);
    expect(faceUpNames(game)).toEqual(["sAnS mERcY"]);
  });

  it("puts each opponent through it once for each roll of the planar die this turn, the chaos one included", () => {
    const { game, a, b, c } = tableRollingEach(["blank", "chaos"], ["sAnS mERcY", "Tazeem"], { players: 3 });
    a.chooseModesFn = () => {
      throw new Error("alice is nobody's opponent here");
    };
    const giant = spawn(game, "Hill Giant", B);
    const bolt = toHand(game, "Lightning Bolt", B);
    // Bob sacrifices the first time and discards the second; carol does neither.
    const bobs: string[] = [];
    b.chooseModesFn = (_view, _min, _max, texts) => {
      bobs.push(bobs.length === 0 ? "Sacrifice a nonland permanent" : "Discard a card");
      return [texts.indexOf(bobs[bobs.length - 1])];
    };
    b.chooseSacrificesFn = () => [giant];
    b.chooseDiscardsFn = () => [bolt];
    pickModes(c);
    roll(game);
    expect([A, B, C].map((p) => life(game, p))).toEqual([20, 20, 20]);
    roll(game);
    expect(bobs).toHaveLength(2);
    expect([zone(game, giant), zone(game, bolt)]).toEqual(["graveyard", "graveyard"]);
    expect([A, B, C].map((p) => life(game, p))).toEqual([20, 20, 14]);
  });

  it("counts only this turn's rolls", () => {
    const nextOfAlices = (game: Game): void => {
      nextTurn(game);
      nextTurn(game);
    };
    const { game, b } = tableRollingEach(["blank", "chaos"], ["sAnS mERcY", "Tazeem"], {}, nextOfAlices);
    pickModes(b);
    roll(game);
    nextOfAlices(game);
    roll(game);
    expect(lastPlanarFace(game)).toBe("chaos");
    expect(life(game, B)).toBe(17);
  });
});

describe("Happy Yargle Day!", () => {
  const YARGLE = "Yargle, Glutton of Urborg";
  const DECK = ["Happy Yargle Day!", "Tazeem"];
  const yargles = (game: Game, player: PlayerId): ObjectId[] =>
    game.battlefield.filter((id) => printedCardName(game.state.objects[id]) === YARGLE && controller(game, id) === player);

  it("makes a creature of each player's choice a nonlegendary Yargle at their end step, for good", () => {
    const { game, a, b, c } = table({ planarDeck: DECK, players: 3 });
    const bear = spawn(game, "Grizzly Bears", A);
    const angel = spawn(game, "Serra Angel", A);
    const giant = spawn(game, "Hill Giant", B);
    const elves = spawn(game, "Llanowar Elves", C);
    const alice = pickPermanents(a, angel);
    const bob = pickPermanents(b, giant);
    pickPermanents(c, elves);
    nextTurn(game);
    expect([...alice.offered].sort()).toEqual([bear, angel].sort());
    expect(counters(game, angel, "bargle")).toBe(1);
    expect(pt(game, angel)).toEqual({ power: 9, toughness: 3 });
    expect(keywords(game, angel).has("flying")).toBe(false);
    expect(supertypes(game, angel).includes("legendary")).toBe(false);
    expect(yargles(game, A)).toEqual([angel]);
    // Bob's own end step is his: alice's Yargle isn't one he controls.
    nextTurn(game);
    expect(bob.offered).toEqual([giant]);
    expect([yargles(game, B), yargles(game, C)]).toEqual([[giant], []]);
    nextTurn(game);
    expect(yargles(game, C)).toEqual([elves]);
    // Alice has a Yargle now, so her next end step asks for nothing.
    nextTurn(game);
    expect([counters(game, bear, "bargle"), counters(game, angel, "bargle")]).toEqual([0, 1]);
    expect(yargles(game, A)).toEqual([angel]);
  });

  it("does nothing if that player has a Yargle by the time it resolves (603.4)", () => {
    const { game, a } = table({ planarDeck: DECK });
    const bear = spawn(game, "Grizzly Bears", A);
    const alice = pickPermanents(a, bear);
    game.advanceUntil((s) => s.turn.step === "end" && s.zones.shared.stack.length === 1);
    spawn(game, YARGLE, A);
    settle(game);
    expect(alice.offered).toEqual([]);
    expect(pt(game, bear)).toEqual({ power: 2, toughness: 2 });
  });

  it("does nothing for a player with no creature", () => {
    const { game } = table({ planarDeck: DECK });
    const giant = spawn(game, "Hill Giant", B);
    toStep(game, "end");
    settle(game);
    expect(pt(game, giant)).toEqual({ power: 3, toughness: 3 });
  });

  it("copies one of the five at random on chaos, to be cast free or not", () => {
    const CARDS = ["Swords to Plowshares", "Opt", "Fatal Push", "Anger of the Gods", "Explore"];
    const seen = new Map<string, number>();
    for (let seed = 1; seed < 600 && seen.size < CARDS.length; seed += 1) {
      const { game, a, b } = table({ seed, planarDeck: DECK });
      const bear = spawn(game, "Grizzly Bears", B);
      const offers: string[] = [];
      a.chooseCastNowFn = (_view, offer) => {
        offers.push(offer.casts[0].cardName);
        return null;
      };
      b.chooseCastNowFn = () => {
        throw new Error("bob isn't offered it");
      };
      roll(game);
      if (lastPlanarFace(game) !== "chaos") continue;
      expect(offers).toHaveLength(1);
      expect(CARDS).toContain(offers[0]);
      seen.set(offers[0], seed);
      // Declined, the copy is nowhere.
      expect(zone(game, bear)).toBe("battlefield");
      expect([...graveyard(game, A), ...hand(game, A)].filter((id) => CARDS.includes(game.state.objects[id].cardName))).toEqual([]);
    }
    expect([...seen.keys()].sort()).toEqual([...CARDS].sort());

    // Explore and Anger of the Gods, cast: no mana, no target.
    const casting = (name: string) => {
      const t = table({ seed: seen.get(name), planarDeck: DECK });
      t.a.chooseCastNowFn = (_view, offer) => {
        const { card, via } = offer.casts[0];
        return { type: "cast-spell", player: A, card, targets: [], via, free: true };
      };
      return t;
    };
    const explore = casting("Explore");
    const before = hand(explore.game, A).length;
    roll(explore.game);
    expect(hand(explore.game, A)).toHaveLength(before + 1);
    expect(graveyard(explore.game, A)).toEqual([]);
    const anger = casting("Anger of the Gods");
    const bear = spawn(anger.game, "Grizzly Bears", B);
    roll(anger.game);
    expect(zone(anger.game, bear)).toBe("exile");
  });
});

describe("Human—Time Lord Meta-Crisis", () => {
  const DECK = ["Tazeem", "Human—Time Lord Meta-Crisis", "Panopticon"];

  it("copies each player's first creature, with counters for the second one's power", () => {
    const { game, a, b, c } = tableRolling("planeswalker", DECK, { players: 3 });
    const [hound, angel, elves] = ["Isamaru, Hound of Konda", "Serra Angel", "Llanowar Elves"].map((n) => spawn(game, n, A));
    const [giant, ogre] = ["Hill Giant", "Gray Ogre"].map((n) => spawn(game, n, B));
    const order: string[] = [];
    const alices = [hound, angel];
    const alice: ReturnType<typeof notePicks> = notePicks(a, "alice", order, () => [alices[alice.offered.length - 1]]);
    const bob: ReturnType<typeof notePicks> = notePicks(b, "bob", order, () => (bob.offered.length === 1 ? [giant] : []));
    notePicks(c, "carol", order, () => []);
    roll(game);
    // Each player's one or two, in turn order; carol has none to choose.
    expect(order).toEqual(["alice", "alice", "bob", "bob"]);
    expect([...alice.offered[0]].sort()).toEqual([hound, angel, elves].sort());
    expect([...alice.offered[1]].sort()).toEqual([angel, elves].sort());
    expect(bob.offered[1]).toEqual([ogre]);
    const copyOf = (name: string, player: PlayerId): ObjectId => named(game, name, player).find((id) => isToken(game, id))!;
    // Not legendary, so alice keeps both (rule 704.5j).
    const second = copyOf("Isamaru, Hound of Konda", A);
    expect(zone(game, hound)).toBe("battlefield");
    expect(supertypes(game, second).includes("legendary")).toBe(false);
    expect([counters(game, second), pt(game, second)]).toEqual([4, { power: 6, toughness: 6 }]);
    // Bob chose only one.
    const his = copyOf("Hill Giant", B);
    expect([counters(game, his), pt(game, his)]).toEqual([0, { power: 3, toughness: 3 }]);
    // Nothing else changed: the chosen creatures get no counter, carol no token.
    expect([hound, angel, elves, giant, ogre].map((id) => counters(game, id))).toEqual([0, 0, 0, 0, 0]);
    expect(game.battlefield.filter((id) => controller(game, id) === C)).toEqual([]);
    expect(faceUpNames(game)).toEqual(["Panopticon"]);
  });

  it("asks a player with one creature for no second, and must be given a first", () => {
    const { game, a } = tableRolling("planeswalker", DECK);
    spawn(game, "Grizzly Bears", A);
    const mins: number[] = [];
    a.choosePermanentsFn = (_view, eligible, min) => {
      mins.push(min);
      return eligible.slice(0, 1);
    };
    roll(game);
    expect(mins).toEqual([1]);
    expect(tokensNamed(game, "Grizzly Bears", A)).toBe(1);
  });

  it("lets the two be tokens alike, never the same one twice", () => {
    const { game, a } = tableRolling("planeswalker", DECK);
    game.debugApplyEffect(A, { kind: "create-token", token: "Saproling Token", count: 2 }, []);
    const picked: ObjectId[] = [];
    a.choosePermanentsFn = (_view, eligible) => {
      picked.push(eligible[0]);
      return [eligible[0]];
    };
    roll(game);
    expect(picked).toHaveLength(2);
    expect(tokensNamed(game, "Saproling Token", A)).toBe(3);
    const grown = named(game, "Saproling Token", A).filter((id) => counters(game, id) > 0);
    expect(grown.map((id) => pt(game, id))).toEqual([{ power: 2, toughness: 2 }]);
  });

  it("puts the counters on each token where a replacement made more than one", () => {
    const { game, a } = tableRolling("planeswalker", DECK);
    spawn(game, "Parallel Lives", A);
    const [bear, giant] = ["Grizzly Bears", "Hill Giant"].map((n) => spawn(game, n, A));
    const picks = [bear, giant];
    a.choosePermanentsFn = () => [picks.shift()!];
    roll(game);
    const tokens = named(game, "Grizzly Bears", A).filter((id) => isToken(game, id));
    expect(tokensNamed(game, "Grizzly Bears", A)).toBe(2);
    expect(tokens.every((id) => counters(game, id) === 3)).toBe(true);
  });
});

/** The question Grand Ossuary doesn't ask, on an ordinary card's trigger. */
describe("Quirion Beastcaller", () => {
  it("asks for targets only when it died with counters to distribute (601.2d)", () => {
    for (const had of [0, 1]) {
      const { game, a } = table();
      const bear = spawn(game, "Grizzly Bears", A);
      const caller = spawn(game, "Quirion Beastcaller", A);
      if (had > 0) game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "+1/+1", amount: had }, [ref(caller)]);
      const seen = watchTargets(a, () => [bear]);
      destroy(game, caller);
      expect(zone(game, caller)).toBe("graveyard");
      expect([seen.asked, counters(game, bear)]).toEqual([had, had]);
    }
  });
});

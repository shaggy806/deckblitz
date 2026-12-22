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
  counters,
  hand,
  keywords,
  lands,
  life,
  named,
  nextTurn,
  pickPermanents,
  pickTargets,
  pt,
  ref,
  registryOf,
  settle,
  spawn,
  table,
  toHand,
  toLibrary,
  toStep,
  tokensNamed,
  types,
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
const die = (sides: number, ...numbers: readonly number[]) => ({ sides, comesUp: (n: number) => numbers.includes(n) });

/** `player` rolls the planar die as the special action (rule 901.9), to come
 * up `f`, the dice `then` thrown after it coming up as given. */
function roll(
  game: Game,
  f: PlanarFace,
  player: PlayerId = A,
  opts: { settle?: boolean; then?: readonly ReturnType<typeof die>[] } = {},
): void {
  nextRolls(game, [face(f), ...(opts.then ?? [])]);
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

/** `name` as `player`'s commander, where it's told. */
function commander(game: Game, name: string, player: PlayerId, where: "battlefield" | "command"): ObjectId {
  const id = game.debugSpawn(name, player, where, { summoningSick: false });
  game.state.objects[id].isCommander = true;
  return id;
}
const take = (game: Game, id: ObjectId, player: PlayerId): void =>
  game.debugApplyEffect(player, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(id)]);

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

describe("Crime Scene", () => {
  it("destroys the creature with the most votes and puts two counters on each other one voted for", () => {
    const { game, a, b, c } = table({ players: 3, planarDeck: ["Tazeem", "Crime Scene"] });
    const [bears, giant, elves, warden] = [
      spawn(game, "Grizzly Bears", B),
      spawn(game, "Hill Giant", C),
      spawn(game, "Llanowar Elves", A),
      spawn(game, "Soul Warden", A),
    ];
    // Alice votes for the Bears, and again with her additional vote.
    pickPermanents(a, bears);
    pickPermanents(b, giant);
    pickPermanents(c, elves);
    roll(game, "planeswalker");
    expect(zone(game, bears)).toBe("graveyard");
    expect([giant, elves, warden].map((id) => counters(game, id))).toEqual([2, 2, 0]);
  });

  it("chaos: only you get the additional vote, and may leave it; a tie destroys them all", () => {
    const { game, a, b } = table({ planarDeck: ["Crime Scene"] });
    const [bears, giant] = [spawn(game, "Grizzly Bears", B), spawn(game, "Hill Giant", A)];
    const asked = { a: 0, b: 0 };
    a.choosePermanentsFn = () => (asked.a++ === 0 ? [bears] : []);
    b.choosePermanentsFn = () => (asked.b++ === 0 ? [giant] : []);
    roll(game, "chaos");
    expect(asked).toEqual({ a: 2, b: 1 });
    expect([zone(game, bears), zone(game, giant)]).toEqual(["graveyard", "graveyard"]);
  });

  it("one that got the most votes and wasn't destroyed isn't another creature: no counters", () => {
    const { game, a, b } = table({ planarDeck: ["Crime Scene"] });
    const [myr, bears] = [spawn(game, "Darksteel Myr", B), spawn(game, "Grizzly Bears", A)];
    pickPermanents(a, myr);
    pickPermanents(b, bears);
    roll(game, "chaos");
    expect(zone(game, myr)).toBe("battlefield");
    expect([counters(game, myr), counters(game, bears)]).toEqual([0, 2]);
  });

  it("the additional vote is for any vote while it's face up, and gone once you planeswalk away", () => {
    const judged = (away: boolean): number => {
      const { game, a, b } = table({ planarDeck: ["Crime Scene", "Tazeem"] });
      const bears = spawn(game, "Grizzly Bears", B);
      if (away) roll(game, "planeswalker");
      let asked = 0;
      a.choosePermanentsFn = () => {
        asked += 1;
        return [bears];
      };
      pickPermanents(b, bears);
      lands(game, "Plains", 3);
      cast(game, toHand(game, "Council's Judgment"));
      expect(zone(game, bears)).toBe("exile");
      return asked;
    };
    expect([judged(false), judged(true)]).toEqual([2, 1]);
  });
});

describe("You Encounter a Beholder!", () => {
  const DECK = ["Tazeem", "You Encounter a Beholder!", "Naar Isle"];
  const rolls = (game: Game) => game.state.eventLog.flatMap((e) => (e.type === "dice-rolled" && e.sides === 20 ? [e] : []));

  it("each player rolls for themselves, two dice with the lower ignored for one who controls their commander", () => {
    const { game } = table({ players: 3, planarDeck: DECK });
    commander(game, "Isamaru, Hound of Konda", A, "battlefield");
    // Alice has taken bob's: he doesn't control it, and it isn't hers.
    take(game, commander(game, "Krenko, Mob Boss", B, "battlefield"), A);
    const before = [A, B, C].map((p) => hand(game, p).length);
    roll(game, "planeswalker", A, { then: [die(20, 4), die(20, 12), die(20, 9), die(20, 19)] });
    expect(rolls(game).map((e) => [e.player, e.results, e.ignored ?? []])).toEqual([
      [A, [12], [4]],
      [B, [9], []],
      [C, [19], []],
    ]);
    expect([A, B, C].map((p) => tokensNamed(game, "Treasure Token", p))).toEqual([0, 1, 0]);
    expect([A, B, C].map((p, i) => hand(game, p).length - before[i])).toEqual([1, 0, 1]);
    expect(faceUpNames(game)).toEqual(["Naar Isle"]);
  });

  it("a 20: a Treasure, a card, then a spell from hand free, which may be the card drawn", () => {
    const { game, b } = table({ planarDeck: DECK });
    const wurm = toLibrary(game, "Craw Wurm", B);
    b.chooseCastNowFn = (_view, offer) =>
      offer.cards.includes(wurm) ? { type: "cast-spell", player: B, card: wurm, targets: [], via: "effect", free: true } : null;
    roll(game, "planeswalker", A, { then: [die(20, 1), die(20, 20)] });
    expect([A, B].map((p) => tokensNamed(game, "Treasure Token", p))).toEqual([1, 1]);
    expect([zone(game, wurm), controller(game, wurm)]).toEqual(["battlefield", B]);
  });
});

describe("High and Dry Black Market", () => {
  it("each player, starting with you, chooses modes worth up to 5, the same one more than once if they like", () => {
    const { game, a, b, c } = table({ players: 3, planarDeck: ["Tazeem", "High and Dry Black Market", "Naar Isle"] });
    const asked: string[] = [];
    let offered: readonly string[] = [];
    const picks = (seat: ScriptedController, who: string, start: string): void => {
      seat.chooseModesFn = (_view, _min, _max, texts) => {
        asked.push(`${who}, ${tokensNamed(game, "Treasure Token")} Treasures made`);
        offered = texts;
        return [texts.findIndex((t) => t.startsWith(start))];
      };
    };
    picks(a, "alice", "Choose ♦♦♦♦♦ — Create a Treasure token, draw 2 cards");
    picks(b, "bob", "Choose no modes");
    picks(c, "carol", "Choose ♦♦♦♦♦ — Create a 3/2 Shapeshifter token, draw a card");
    const before = [A, B, C].map((p) => hand(game, p).length);
    roll(game, "planeswalker");
    // Everyone chooses, and only then is anything done (rule 101.4).
    expect(asked).toEqual(["alice", "bob", "carol"].map((who) => `${who}, 0 Treasures made`));
    expect(offered).toHaveLength(16);
    expect(new Set(offered).size).toBe(16);
    expect(offered[0]).toBe("Choose ♦♦♦♦♦ — Create 5 Treasure tokens");
    expect([A, B, C].map((p) => tokensNamed(game, "Treasure Token", p))).toEqual([1, 0, 0]);
    expect([A, B, C].map((p, i) => hand(game, p).length - before[i])).toEqual([2, 0, 1]);
    const [shifter] = named(game, "3/2 Shapeshifter Token");
    expect(controller(game, shifter)).toBe(C);
    expect(pt(game, shifter)).toEqual({ power: 3, toughness: 2 });
    expect(keywords(game, shifter).has("changeling")).toBe(true);
    expect(faceUpNames(game)).toEqual(["Naar Isle"]);
  });
});

describe("Probability Flux", () => {
  const asks = (game: Game): { player: PlayerId; dice: readonly number[] } | undefined => {
    const awaiting = game.state.awaiting;
    return awaiting?.kind === "choose-modes" && awaiting.ignoreRoll !== undefined
      ? { player: awaiting.player, dice: awaiting.ignoreRoll.dice }
      : undefined;
  };
  const encountered = () => {
    const t = table({ players: 3, planarDeck: ["Tazeem", "Probability Flux", "Naar Isle", "Krosa"] });
    roll(t.game, "planeswalker");
    expect(faceUpNames(t.game)).toEqual(["Naar Isle"]);
    return t;
  };
  const d20 = (game: Game, player: PlayerId, ...comeUp: readonly number[]): void => {
    nextRolls(game, comeUp.map((n) => die(20, n)));
    game.debugApplyEffect(player, { kind: "roll-dice", sides: 20 });
  };
  const last = (game: Game) => game.state.eventLog.filter((e) => e.type === "dice-rolled").at(-1);

  it("every player's roll takes one more die, and the one rolling chooses which to ignore", () => {
    const { game } = encountered();
    d20(game, B, 3, 17);
    expect(asks(game)).toEqual({ player: B, dice: [3, 17] });
    game.dispatch({ type: "choose-modes", player: B, modes: [1] });
    expect(last(game)).toMatchObject({ player: B, results: [3], ignored: [17] });
    // Alice, who encountered it, chooses only for her own.
    d20(game, A, 2, 9);
    expect(asks(game)?.player).toBe(A);
    game.dispatch({ type: "choose-modes", player: A, modes: [0] });
    expect(last(game)).toMatchObject({ player: A, results: [9], ignored: [2] });
  });

  it("the planar die too: the face ignored never came up", () => {
    const { game } = encountered();
    nextRolls(game, [face("planeswalker"), face("blank")]);
    game.debugApplyEffect(A, { kind: "roll-dice", sides: "planar" });
    expect(asks(game)?.player).toBe(A);
    game.dispatch({ type: "choose-modes", player: A, modes: [0] });
    settle(game);
    expect(faceUpNames(game)).toEqual(["Naar Isle"]);
  });

  it("lasts until your next turn, through each other player's", () => {
    const { game } = encountered();
    toStep(game, "precombat-main", C);
    d20(game, C, 5, 6);
    expect(asks(game)?.player).toBe(C);
    game.dispatch({ type: "choose-modes", player: C, modes: [0] });
    toStep(game, "upkeep", A);
    d20(game, A, 5);
    expect(asks(game)).toBeUndefined();
    expect(last(game)).toMatchObject({ player: A, results: [5] });
  });
});

describe("Mad Labs", () => {
  const encountering = (players: 2 | 3) => table({ players, planarDeck: ["Tazeem", "Mad Labs", "Naar Isle"] });
  const answering = (asked: string[], seat: ScriptedController, who: string, start: string): void => {
    seat.chooseModesFn = (_view, _min, _max, texts) => {
      asked.push(`${who}: ${texts.length}`);
      return [texts.findIndex((t) => t.startsWith(start))];
    };
  };

  it("the next player names a type, the one after a number, the one after a keyword; then everyone copies one", () => {
    const { game, a, b, c } = encountering(3);
    const forest = spawn(game, "Forest", B);
    const vault = spawn(game, "Temple of Silence", C);
    const asked: string[] = [];
    answering(asked, b, "bob", "Land");
    c.chooseNumberFn = (_view, offer) => {
      asked.push(`carol: ${offer.min}-${offer.max}`);
      return 4;
    };
    answering(asked, a, "alice", "Trample");
    pickPermanents(a, forest);
    pickPermanents(b, vault);
    pickPermanents(c, forest);
    roll(game, "planeswalker");
    expect(asked).toEqual(["bob: 6", "carol: 1-10", "alice: 15"]);
    const copies = (name: string, player: PlayerId): ObjectId[] =>
      named(game, name, player).filter((id) => game.state.objects[id].isToken);
    const made = [...copies("Forest", A), ...copies("Temple of Silence", B), ...copies("Forest", C)];
    expect(made).toHaveLength(3);
    for (const id of made) {
      expect(pt(game, id)).toEqual({ power: 4, toughness: 4 });
      expect(keywords(game, id).has("trample")).toBe(true);
      expect([counters(game, id), counters(game, id, "trample")]).toEqual([4, 1]);
      expect([...types(game, id)].sort()).toEqual(["creature", "land"]);
    }
    expect(faceUpNames(game)).toEqual(["Naar Isle"]);
  });

  it("two players: the other answers first and last; a creature copied stays what it was", () => {
    const { game, a, b } = encountering(2);
    const giant = spawn(game, "Hill Giant", B);
    const asked: string[] = [];
    b.chooseModesFn = (_view, _min, _max, texts) => {
      asked.push(`bob: ${texts.length}`);
      return [texts.findIndex((t) => t.startsWith(texts.length === 6 ? "Creature" : "First strike"))];
    };
    a.chooseNumberFn = () => {
      asked.push("alice");
      return 1;
    };
    pickPermanents(a, giant);
    pickPermanents(b, giant);
    roll(game, "planeswalker");
    expect(asked).toEqual(["bob: 6", "alice", "bob: 15"]);
    for (const player of [A, B]) {
      const [copy] = named(game, "Hill Giant", player).filter((id) => id !== giant);
      expect(pt(game, copy)).toEqual({ power: 4, toughness: 4 });
      expect(keywords(game, copy).has("first-strike")).toBe(true);
    }
  });

  it("nothing of the type to copy: no tokens", () => {
    const { game, a, b } = encountering(2);
    b.chooseModesFn = (_view, _min, _max, texts) => [texts.length === 6 ? texts.indexOf("Battle") : 0];
    a.chooseNumberFn = () => 10;
    roll(game, "planeswalker");
    expect(Object.values(game.state.objects).filter((o) => o.isToken)).toEqual([]);
    expect(faceUpNames(game)).toEqual(["Naar Isle"]);
  });

  it("copies that ask something as they enter: each player answers for their own", () => {
    const { game, a, b } = encountering(2);
    const automaton = spawn(game, "Adaptive Automaton", B);
    b.chooseModesFn = (_view, _min, _max, texts) => [texts.length === 6 ? texts.indexOf("Creature") : 0];
    a.chooseNumberFn = () => 2;
    pickPermanents(a, automaton);
    pickPermanents(b, automaton);
    a.chooseCreatureTypeFn = () => "Elf";
    b.chooseCreatureTypeFn = () => "Goblin";
    roll(game, "planeswalker");
    const made = [A, B].flatMap((p) => named(game, "Adaptive Automaton", p).filter((id) => id !== automaton));
    expect(made.map((id) => game.state.objects[id].chosenCreatureType)).toEqual(["Elf", "Goblin"]);
    expect(made.map((id) => [counters(game, id), counters(game, id, "flying")])).toEqual([
      [2, 1],
      [2, 1],
    ]);
  });
});

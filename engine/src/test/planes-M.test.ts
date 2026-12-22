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
  activate,
  attack,
  blockOffer,
  cast,
  checkStateBased,
  controller,
  counters,
  destroy,
  enter,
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
  subtypes,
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

describe("The Command Zone", () => {
  /** What a creature of alice's dying costs bob, a Syr Konrad of hers watching. */
  const costsBob = (game: Game): number => {
    const before = life(game, B);
    destroy(game, spawn(game, "Grizzly Bears", A));
    settle(game);
    return before - life(game, B);
  };

  it("whoever controls their commander draws; the others may put theirs onto the battlefield, all at once", () => {
    const { game, b, c } = table({ players: 3, planarDeck: ["Tazeem", "The Command Zone"] });
    commander(game, "Isamaru, Hound of Konda", A, "battlefield");
    const bobs = commander(game, "Krenko, Mob Boss", B, "command");
    const carols = commander(game, "Syr Konrad, the Grim", C, "command");
    game.state.players[B].commanderCastCounts = { "Krenko, Mob Boss": 1 };
    const before = [A, B, C].map((p) => hand(game, p).length);
    b.chooseFromZoneFn = () => [bobs];
    let waiting = "";
    c.chooseFromZoneFn = (_view, eligible, min) => {
      waiting = zone(game, bobs);
      expect([...eligible]).toEqual([carols]);
      expect(min).toBe(0);
      return [carols];
    };
    roll(game, "planeswalker");
    expect([A, B, C].map((p, i) => hand(game, p).length - before[i])).toEqual([1, 0, 0]);
    // Bob had chosen, and his waited in the command zone for carol's choice.
    expect(waiting).toBe("command");
    expect([bobs, carols].map((id) => [zone(game, id), controller(game, id)])).toEqual([
      ["battlefield", B],
      ["battlefield", C],
    ]);
    // Not cast: its tax is what it was.
    expect(game.state.players[B].commanderCastCounts).toEqual({ "Krenko, Mob Boss": 1 });
  });

  it("may be declined, and a commander someone else controls isn't one its owner controls", () => {
    const { game, a, b } = table({ planarDeck: ["Tazeem", "The Command Zone"] });
    const mine = commander(game, "Isamaru, Hound of Konda", A, "command");
    take(game, commander(game, "Krenko, Mob Boss", B, "battlefield"), A);
    const before = [A, B].map((p) => hand(game, p).length);
    let asked = 0;
    a.chooseFromZoneFn = () => {
      asked += 1;
      return [];
    };
    b.chooseFromZoneFn = () => {
      throw new Error("bob has no commander in the command zone");
    };
    roll(game, "planeswalker");
    expect(asked).toBe(1);
    expect(zone(game, mine)).toBe("command");
    expect([A, B].map((p, i) => hand(game, p).length - before[i])).toEqual([0, 0]);
  });

  it("your commander's abilities trigger twice in your turn: on the battlefield, and eminence from the command zone", () => {
    const { game } = table({ planarDeck: ["The Command Zone", "Tazeem"] });
    const edgar = commander(game, "Edgar Markov", A, "command");
    lands(game, "Swamp", 4);
    cast(game, toHand(game, "Vampire Interloper"));
    expect(tokensNamed(game, "1/1 Vampire Token", A)).toBe(2);
    expect(zone(game, edgar)).toBe("command");

    // Syr Konrad, not a commander, once; as one, twice.
    const konrad = spawn(game, "Syr Konrad, the Grim", A);
    expect(costsBob(game)).toBe(1);
    game.state.objects[konrad].isCommander = true;
    expect(costsBob(game)).toBe(2);
  });

  it("an opponent's commander isn't yours, nor does taking it make it yours", () => {
    const { game } = table({ planarDeck: ["The Command Zone", "Tazeem"] });
    take(game, commander(game, "Syr Konrad, the Grim", B, "battlefield"), A);
    expect(costsBob(game)).toBe(1);
  });

  it("whoever controls it, and only in your turn", () => {
    const { game } = table({ planarDeck: ["The Command Zone", "Tazeem"] });
    const warden = commander(game, "Soul Warden", A, "battlefield");
    take(game, warden, B);
    enter(game, "Grizzly Bears", A);
    // Bob's ability, of alice's commander, in alice's turn.
    expect([life(game, A), life(game, B)]).toEqual([20, 22]);
    // In bob's turn the plane is his, and that commander isn't.
    toStep(game, "precombat-main", B);
    enter(game, "Grizzly Bears", A);
    expect([life(game, A), life(game, B)]).toEqual([20, 23]);
  });

  it("a commander dying looks back to being yours; planeswalking away ends it", () => {
    const { game } = table({ planarDeck: ["The Command Zone", "Tazeem"] });
    destroy(game, commander(game, "Kokusho, the Evening Star", A, "battlefield"));
    settle(game);
    expect(life(game, B)).toBe(10);
    roll(game, "planeswalker");
    destroy(game, commander(game, "Kokusho, the Evening Star", A, "battlefield"));
    settle(game);
    expect(life(game, B)).toBe(5);
  });

  it("a commander's chapter too, and the upkeep trigger of one suspended", () => {
    const { game, a } = table({ planarDeck: ["The Command Zone", "Tazeem"] });
    // Its first chapters destroy up to one permanent: none, here.
    pickTargets(a, null);
    const bahamut = commander(game, "Summon: Bahamut", A, "battlefield");
    settle(game);
    game.state.objects[bahamut].counters.lore = 2;
    const giant = game.debugSpawn("Hill Giant", A, "exile");
    Object.assign(game.state.objects[giant], { isCommander: true, suspended: true, counters: { time: 3 } });
    toStep(game, "draw", A);
    expect(counters(game, giant, "time")).toBe(1);
    const before = hand(game, A).length;
    // "III — Draw two cards."
    toStep(game, "precombat-main", A);
    settle(game);
    expect(hand(game, A).length - before).toBe(4);
  });

  it("chaos: every commander's casts from the command zone are forgotten, so the next is taxed nothing", () => {
    const { game } = table({ planarDeck: ["The Command Zone", "Tazeem"], commanders: ["Isamaru, Hound of Konda"] });
    const isamaru = named(game, "Isamaru, Hound of Konda")[0] ?? game.state.zones.shared.command[0];
    game.state.players[A].commanderCastCounts = { "Isamaru, Hound of Konda": 2 };
    game.state.players[B].commanderCastCounts = { "Krenko, Mob Boss": 1 };
    lands(game, "Plains", 1);
    const castable = (): boolean => game.legalActions(A).some((x) => x.kind === "cast-spell" && x.card === isamaru);
    expect(castable()).toBe(false);
    roll(game, "chaos");
    expect([A, B].map((p) => game.state.players[p].commanderCastCounts)).toEqual([{}, {}]);
    expect(castable()).toBe(true);
    cast(game, isamaru);
    expect(zone(game, isamaru)).toBe("battlefield");
    expect(game.state.players[A].commanderCastCounts).toEqual({ "Isamaru, Hound of Konda": 1 });
  });
});

describe("Gravitational Capture", () => {
  const DECK = ["Tazeem", "Gravitational Capture", "Naar Isle"];
  const library = (game: Game, player: PlayerId): readonly ObjectId[] => game.state.zones.perPlayer[player].library;

  it("each player's first nonland permanent card of mana value 5 or less goes to the player on their left", () => {
    const { game } = table({ players: 3, planarDeck: DECK });
    const giant = toLibrary(game, "Hill Giant", A);
    const wurm = toLibrary(game, "Craw Wurm", A); // mana value 6
    const land = toLibrary(game, "Forest", A);
    const bears = toLibrary(game, "Grizzly Bears", B);
    const ring = toLibrary(game, "Sol Ring", C);
    const bolt = toLibrary(game, "Lightning Bolt", C); // no permanent card
    const seq = game.state.eventSeq;
    roll(game, "planeswalker");
    expect([giant, bears, ring].map((id) => [zone(game, id), game.state.objects[id].owner, controller(game, id)])).toEqual([
      ["battlefield", A, B],
      ["battlefield", B, C],
      ["battlefield", C, A],
    ]);
    // One entry for all of them (rule 101.4).
    const entered = game.state.eventLog.filter((e) => e.seq >= seq && e.type === "permanent-entered-battlefield").map((e) => e.seq);
    expect(entered[2] - entered[0]).toBe(2);
    // The others are on the bottom of their owner's library.
    expect(new Set(library(game, A).slice(-2))).toEqual(new Set([wurm, land]));
    expect(library(game, C).at(-1)).toBe(bolt);
    expect(faceUpNames(game)).toEqual(["Naar Isle"]);
  });

  it("two players swap; one with nothing to find puts the whole library back", () => {
    const { game } = table({ planarDeck: DECK });
    const giant = toLibrary(game, "Hill Giant", A);
    const size = library(game, B).length;
    roll(game, "planeswalker");
    expect([zone(game, giant), controller(game, giant)]).toEqual(["battlefield", B]);
    expect(library(game, B)).toHaveLength(size);
  });

  it("past a player who has left the game, to the next one round the table", () => {
    const { game } = table({ players: 3, planarDeck: DECK });
    const giant = toLibrary(game, "Hill Giant", A);
    game.state.players[B].life = 0;
    checkStateBased(game);
    expect(game.state.players[B].hasLost).toBe(true);
    roll(game, "planeswalker");
    expect([zone(game, giant), controller(game, giant)]).toEqual(["battlefield", C]);
  });
});

/** Each clash so far as it ended: who clashed, and who won it. */
const clashes = (game: Game): string[] => {
  const each = game.state.eventLog.flatMap((e) => (e.type === "clashed" ? [`${e.player}${e.won ? " wins" : ""}`] : []));
  return each.flatMap((one, i) => (i % 2 === 0 ? [`${one}, ${each[i + 1]}`] : []));
};

describe("Clash Me Outside", () => {
  const OMENPATH = "Omenpath Token (Planeswalk or Chaos)";
  /** Every seat puts each card it clashes with on the bottom. */
  const bottoms = (...seats: readonly ScriptedController[]): void => {
    for (const seat of seats) seat.chooseModesFn = (_view, _min, _max, texts) => [texts.findIndex((t) => t.includes("bottom"))];
  };

  it("one clash with each opponent, in turn order, and an Omenpath for whoever wins each", () => {
    const { game, a, b, c } = table({ players: 3, planarDeck: ["Tazeem", "Clash Me Outside"] });
    // Alice's Bears beat bob's land; carol's Giant beats alice's next card.
    toLibrary(game, "Llanowar Elves", A);
    toLibrary(game, "Grizzly Bears", A);
    toLibrary(game, "Hill Giant", C);
    bottoms(a, b, c);
    roll(game, "planeswalker");
    expect(clashes(game)).toEqual(["alice wins, bob", "alice, carol wins"]);
    expect([A, B, C].map((p) => tokensNamed(game, OMENPATH, p))).toEqual([1, 0, 1]);
  });

  it("a tie has no winner, and nobody gets one", () => {
    const { game } = table({ planarDeck: ["Tazeem", "Clash Me Outside"] });
    toLibrary(game, "Grizzly Bears", A);
    toLibrary(game, "Grizzly Bears", B);
    roll(game, "planeswalker");
    expect(clashes(game)).toEqual(["alice, bob"]);
    expect(tokensNamed(game, OMENPATH)).toBe(0);
  });

  it("at your upkeep too, and the token planeswalks, on your own turn alone", () => {
    const { game } = table({ planarDeck: ["Clash Me Outside", "Naar Isle", "Krosa"] });
    toLibrary(game, "Hill Giant", A);
    // Bob's upkeep: he clashes, and alice wins.
    toStep(game, "precombat-main", B);
    expect(clashes(game).at(-1)).toBe("bob, alice wins");
    const [path] = named(game, OMENPATH, A);
    const offered = (): boolean => game.legalActions(A).some((x) => x.kind === "activate-ability" && x.source === path);
    expect(offered()).toBe(false);
    toStep(game, "precombat-main", A);
    expect(faceUpNames(game)).toEqual(["Clash Me Outside"]);
    expect(offered()).toBe(true);
    activate(game, path, 0, { modes: [0] });
    expect(faceUpNames(game)).toEqual(["Naar Isle"]);
  });

  it("the token's other mode: chaos ensues", () => {
    const { game } = table({ planarDeck: ["Tazeem", "Clash Me Outside"] });
    const path = spawn(game, OMENPATH, A);
    lands(game, "Wastes", 2);
    const before = hand(game).length;
    // Tazeem's: draw a card for each land you control.
    activate(game, path, 0, { modes: [1] });
    expect(hand(game).length - before).toBe(2);
    expect(tokensNamed(game, OMENPATH, A)).toBe(0);
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
  });

  it("chaos: the winner of each may cast the card they revealed free, wherever they put it", () => {
    const { game, a, b, c } = table({ players: 3, planarDeck: ["Clash Me Outside", "Tazeem"] });
    const bears = toLibrary(game, "Grizzly Bears", A);
    const giant = toLibrary(game, "Hill Giant", C);
    bottoms(a, b, c);
    const offers: string[] = [];
    const taking = (seat: ScriptedController, player: PlayerId, card: ObjectId): void => {
      seat.chooseCastNowFn = (_view, offer) => {
        offers.push(`${player}: ${offer.cards.map((id) => game.state.objects[id].cardName).join()}`);
        return { type: "cast-spell", player, card, targets: [], via: "effect", free: true };
      };
    };
    taking(a, A, bears);
    taking(c, C, giant);
    b.chooseCastNowFn = () => {
      throw new Error("bob won nothing");
    };
    roll(game, "chaos");
    expect(offers).toEqual(["alice: Grizzly Bears", "carol: Hill Giant"]);
    expect([bears, giant].map((id) => [zone(game, id), controller(game, id)])).toEqual([
      ["battlefield", A],
      ["battlefield", C],
    ]);
  });

  it("chaos: declined, it stays where it was put", () => {
    const { game, a, b } = table({ planarDeck: ["Clash Me Outside", "Tazeem"] });
    const bears = toLibrary(game, "Grizzly Bears", A);
    bottoms(a, b);
    a.chooseCastNowFn = () => null;
    roll(game, "chaos");
    expect(game.state.zones.perPlayer[A].library.at(-1)).toBe(bears);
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

describe("Game Knights Live", () => {
  const isKnight = (game: Game, id: ObjectId): boolean => subtypes(game, id).includes("Knight");
  const ISAMARU = "Isamaru, Hound of Konda";
  /** A table on the plane with Isamaru alice's commander, and a Plains to cast it with. */
  const withIsamaru = (...planarDeck: readonly string[]) => {
    const t = table({ planarDeck: ["Game Knights Live", ...planarDeck], commanders: [ISAMARU] });
    lands(t.game, "Plains", 1);
    const isamaru = t.game.state.zones.shared.command.find((id) => t.game.state.objects[id].cardName === ISAMARU);
    if (isamaru === undefined) throw new Error("no Isamaru in the command zone");
    return { ...t, isamaru };
  };

  it("casting your commander: say the words and it's a Knight from the stack on, until a player planeswalks away", () => {
    const { game, a, isamaru } = withIsamaru("Tazeem");
    const said = answers(a, true);
    cast(game, isamaru);
    expect(said.asked).toBe(1);
    expect(zone(game, isamaru)).toBe("battlefield");
    expect(isKnight(game, isamaru)).toBe(true);
    expect(subtypes(game, isamaru)).toContain("Dog");
    expect((["double-strike", "trample"] as const).map((k) => keywords(game, isamaru).has(k))).toEqual([true, true]);
    // Still one in bob's turn, when the plane's "you" is him.
    toStep(game, "precombat-main", B);
    expect(isKnight(game, isamaru)).toBe(true);
    expect(keywords(game, isamaru).has("trample")).toBe(false);
    roll(game, "planeswalker", B);
    expect(isKnight(game, isamaru)).toBe(false);
  });

  it("Knights you control, and no one else's, have double strike and trample", () => {
    const { game } = table({ planarDeck: ["Game Knights Live", "Tazeem"] });
    const [knight, bears, theirs] = [
      spawn(game, "White Knight", A),
      spawn(game, "Grizzly Bears", A),
      spawn(game, "White Knight", B),
    ];
    const has = (id: ObjectId): boolean[] => (["double-strike", "trample"] as const).map((k) => keywords(game, id).has(k));
    expect([knight, bears, theirs].map(has)).toEqual([
      [true, true],
      [false, false],
      [false, false],
    ]);
    roll(game, "planeswalker");
    expect(has(knight)).toEqual([false, false]);
  });

  it("declined, or a spell that isn't their commander: no Knight", () => {
    const { game, a, isamaru } = withIsamaru("Tazeem");
    const said = answers(a, false);
    cast(game, isamaru);
    expect(said.asked).toBe(1);
    expect(isKnight(game, isamaru)).toBe(false);
    lands(game, "Plains", 1);
    cast(game, toHand(game, "Soul Warden"));
    expect(said.asked).toBe(1);
  });

  it("any player attacking with their commander, not with another's or a creature that isn't one", () => {
    const { game, a, b } = table({ planarDeck: ["Game Knights Live", "Tazeem"] });
    const asked = [answers(a, true), answers(b, true)];
    const theirs = commander(game, "Krenko, Mob Boss", A, "battlefield");
    take(game, theirs, B);
    const own = commander(game, ISAMARU, B, "battlefield");
    const bears = spawn(game, "Grizzly Bears", B);
    attack(game, b, [theirs, own, bears], A);
    expect(asked.map((x) => x.asked)).toEqual([0, 1]);
    expect([theirs, own, bears].map((id) => isKnight(game, id))).toEqual([false, true, false]);
    // Krenko's 3, the Bears' 2, and Isamaru's 2 twice: a Knight before blocks.
    expect(life(game, A)).toBe(20 - 3 - 2 - 4);
  });

  it("with the plane left before the ability resolves, it does nothing", () => {
    const { game, a, isamaru } = withIsamaru("Tazeem", "Krosa");
    answers(a, true);
    cast(game, isamaru, { settle: false });
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    expect(zone(game, isamaru)).toBe("battlefield");
    expect(isKnight(game, isamaru)).toBe(false);
  });

  it("chaos: every commander you control can't be blocked and draws, whoever's it is, until end of turn", () => {
    const { game, a } = table({ planarDeck: ["Game Knights Live", "Tazeem"] });
    const own = commander(game, ISAMARU, A, "battlefield");
    const taken = commander(game, "Krenko, Mob Boss", B, "battlefield");
    take(game, taken, A);
    toStep(game, "precombat-main", A); // Its summoning sickness over.
    const bears = spawn(game, "Grizzly Bears", A);
    const wall = spawn(game, "Wall of Omens", B);
    roll(game, "chaos");
    // One that arrives after: it can't be blocked either, which changes no
    // characteristics, but it doesn't draw (rule 611.2c).
    const late = commander(game, "Zurgo Bellstriker", A, "battlefield");
    const before = hand(game).length;
    const offer = blockOffer(game, a, [own, taken, late, bears]);
    expect(offer.eligible.find((e) => e.blocker === wall)?.canBlock).toEqual([bears]);
    toStep(game, "postcombat-main", A);
    expect(hand(game).length - before).toBe(2);
    toStep(game, "precombat-main", B);
    expect(game.state.objects[own].modifiers).toEqual([]);
  });
});

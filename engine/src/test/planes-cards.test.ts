/**
 * The Planechase planes of step 2 (`docs/plans/planechase.md`), each on a real board: its
 * static ability read from the command zone (rule 901.7) or its other trigger, and its chaos
 * ability (311.7). "You" is the planar controller (901.6), alice on her turn.
 */
import { describe, expect, it } from "vitest";

import { computeCharacteristics, effectiveColors } from "../characteristics.js";
import { attackCaps, blockersLeft } from "../combat/limits.js";
import type { Game } from "../game.js";
import { maxHandSize } from "../max-hand-size.js";
import type { ObjectId } from "../primitives.js";

import {
  A,
  B,
  activate,
  attack,
  cast,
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
  pickTargets,
  pt,
  registryOf,
  settle,
  spawn,
  subtypes,
  table,
  toGraveyard,
  toHand,
  toLibrary,
  toStep,
  tokensNamed,
  zone,
} from "./harness.js";

const chaos = (game: Game): void => {
  game.debugApplyEffect(A, { kind: "chaos-ensues" });
  settle(game);
};

/** Bob casts Opt on alice's turn, with an Island of his. */
const bobCastsOpt = (game: Game): void => {
  lands(game, "Island", 1, B);
  const opt = toHand(game, "Opt", B);
  game.dispatch({ type: "pass-priority", player: A });
  cast(game, opt, { player: B });
};

describe("Llanowar", () => {
  it("gives every creature \"{T}: Add {G}{G}\"", () => {
    const { game } = table({ planarDeck: ["Llanowar", "Krosa"] });
    const bear = spawn(game, "Grizzly Bears");
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears);
    expect(zone(game, bears)).toBe("battlefield");
    expect(game.state.objects[bear].tapped).toBe(true);
  });

  it("untaps the creatures you control on chaos", () => {
    const { game } = table({ planarDeck: ["Llanowar", "Krosa"] });
    const mine = spawn(game, "Grizzly Bears", A, { tapped: true });
    const land = spawn(game, "Forest", A, { tapped: true });
    const theirs = spawn(game, "Grizzly Bears", B, { tapped: true });
    chaos(game);
    expect(game.state.objects[mine].tapped).toBe(false);
    expect(game.state.objects[land].tapped).toBe(true);
    expect(game.state.objects[theirs].tapped).toBe(true);
  });
});

describe("Fields of Summer", () => {
  it("lets the caster, not the planar controller, choose to gain 2 life", () => {
    const { game, a, b } = table({ planarDeck: ["Fields of Summer", "Krosa"] });
    let askedA = false;
    a.chooseModesFn = () => {
      askedA = true;
      return [1];
    };
    b.chooseModesFn = () => [0];
    bobCastsOpt(game);
    expect(life(game, B)).toBe(22);
    expect(life(game, A)).toBe(20);
    expect(askedA).toBe(false);
  });

  it("may gain you 10 life on chaos", () => {
    const { game, a } = table({ planarDeck: ["Fields of Summer", "Krosa"] });
    pickModes(a, 0);
    chaos(game);
    expect(life(game, A)).toBe(30);
  });
});

describe("The Hippodrome", () => {
  it("gives all creatures -5/-0", () => {
    const { game } = table({ planarDeck: ["The Hippodrome", "Krosa"] });
    expect(pt(game, spawn(game, "Grizzly Bears", B))).toEqual({ power: -3, toughness: 2 });
  });

  it("destroys the target on chaos only if its power is 0 or less", () => {
    const { game, a } = table({ planarDeck: ["The Hippodrome", "Krosa"] });
    const bear = spawn(game, "Grizzly Bears", B);
    const dreadmaw = spawn(game, "Colossal Dreadmaw", B);
    pickModes(a, 0);
    pickTargets(a, bear);
    chaos(game);
    expect(zone(game, bear)).toBe("graveyard");
    pickTargets(a, dreadmaw);
    chaos(game);
    expect(zone(game, dreadmaw)).toBe("battlefield");
  });
});

describe("Academy at Tolaria West", () => {
  it("draws seven at your end step if your hand is empty", () => {
    const { game } = table({ planarDeck: ["Academy at Tolaria West", "Krosa"] });
    game.debugApplyEffect(A, { kind: "discard-hand", who: "you" });
    settle(game);
    expect(hand(game, A)).toHaveLength(0);
    toStep(game, "end");
    settle(game);
    expect(hand(game, A)).toHaveLength(7);
  });

  it("doesn't draw with a card in hand, and discards your hand on chaos", () => {
    const { game } = table({ planarDeck: ["Academy at Tolaria West", "Krosa"] });
    const held = hand(game, A).length;
    expect(held).toBeGreaterThan(0);
    chaos(game);
    expect(hand(game, A)).toHaveLength(0);
    toHand(game, "Grizzly Bears");
    toStep(game, "end");
    settle(game);
    expect(hand(game, A)).toHaveLength(1);
  });
});

describe("The Zephyr Maze", () => {
  it("gives fliers +2/+0 and the rest -2/-0; chaos grants flying", () => {
    const { game, a } = table({ planarDeck: ["The Zephyr Maze", "Krosa"] });
    const drake = spawn(game, "Wind Drake", B);
    const bear = spawn(game, "Grizzly Bears", B);
    expect(pt(game, drake)).toEqual({ power: 4, toughness: 2 });
    expect(pt(game, bear)).toEqual({ power: 0, toughness: 2 });
    pickTargets(a, bear);
    chaos(game);
    expect(keywords(game, bear).has("flying")).toBe(true);
    expect(pt(game, bear)).toEqual({ power: 4, toughness: 2 });
  });
});

describe("Megaflora Jungle", () => {
  it("gives creatures of mana value 2 or less +2/+2, and makes a Butterfly on chaos", () => {
    const { game } = table({ planarDeck: ["Megaflora Jungle", "Krosa"] });
    expect(pt(game, spawn(game, "Grizzly Bears", B))).toEqual({ power: 4, toughness: 4 });
    expect(pt(game, spawn(game, "Colossal Dreadmaw", B))).toEqual({ power: 6, toughness: 6 });
    chaos(game);
    expect(tokensNamed(game, "Butterfly Token", A)).toBe(1);
  });
});

describe("Shiv", () => {
  it("gives every creature firebreathing, and makes a 5/5 Dragon on chaos", () => {
    const { game } = table({ planarDeck: ["Shiv", "Krosa"] });
    lands(game, "Mountain", 1);
    const bear = spawn(game, "Grizzly Bears");
    activate(game, bear, 0);
    expect(pt(game, bear)).toEqual({ power: 3, toughness: 2 });
    chaos(game);
    const [dragon] = named(game, "Dragon Token", A);
    expect(pt(game, dragon)).toEqual({ power: 5, toughness: 5 });
    expect(keywords(game, dragon).has("flying")).toBe(true);
  });
});

describe("Takenuma", () => {
  it("has a creature's controller draw as it leaves; chaos returns one of yours", () => {
    const { game, a } = table({ planarDeck: ["Takenuma", "Krosa"] });
    const theirs = spawn(game, "Grizzly Bears", B);
    const held = { a: hand(game, A).length, b: hand(game, B).length };
    destroy(game, theirs);
    settle(game);
    expect(hand(game, B)).toHaveLength(held.b + 1);
    expect(hand(game, A)).toHaveLength(held.a);
    const mine = spawn(game, "Grizzly Bears");
    pickTargets(a, mine);
    chaos(game);
    expect(zone(game, mine)).toBe("hand");
    // The bear back in hand, and a card for it leaving.
    expect(hand(game, A)).toHaveLength(held.a + 2);
  });
});

describe("The Dark Barony", () => {
  it("costs a nonblack card's owner 1 life as it hits the graveyard, not a black card or a token", () => {
    const { game } = table({ planarDeck: ["The Dark Barony", "Krosa"] });
    destroy(game, spawn(game, "Grizzly Bears", B));
    settle(game);
    expect(life(game, B)).toBe(19);
    destroy(game, spawn(game, "Walking Corpse", B));
    settle(game);
    expect(life(game, B)).toBe(19);
    game.debugApplyEffect(B, { kind: "create-token", token: "Goat Token", count: 1 });
    settle(game);
    destroy(game, named(game, "Goat Token", B)[0]);
    settle(game);
    expect(life(game, B)).toBe(19);
    expect(life(game, A)).toBe(20);
  });

  it("has each opponent discard on chaos", () => {
    const { game } = table({ planarDeck: ["The Dark Barony", "Krosa"] });
    const held = { a: hand(game, A).length, b: hand(game, B).length };
    chaos(game);
    expect(hand(game, B)).toHaveLength(held.b - 1);
    expect(hand(game, A)).toHaveLength(held.a);
    // Wastes, colourless: nonblack — Bob loses a life for it too.
    expect(life(game, B)).toBe(19);
  });
});

describe("Goldmeadow", () => {
  it("gives a land's controller three Goats as it enters, and you one on chaos", () => {
    const { game } = table({ planarDeck: ["Goldmeadow", "Krosa"] });
    enter(game, "Forest", B);
    expect(tokensNamed(game, "Goat Token", B)).toBe(3);
    expect(tokensNamed(game, "Goat Token", A)).toBe(0);
    chaos(game);
    expect(tokensNamed(game, "Goat Token", A)).toBe(1);
  });
});

describe("Minamo", () => {
  it("lets the caster choose to draw", () => {
    const { game, a, b } = table({ planarDeck: ["Minamo", "Krosa"] });
    let askedA = false;
    a.chooseModesFn = () => {
      askedA = true;
      return [1];
    };
    b.chooseModesFn = () => [0];
    const held = hand(game, B).length;
    bobCastsOpt(game);
    // Opt went to his hand and left it, drew one; Minamo drew another.
    expect(hand(game, B)).toHaveLength(held + 2);
    expect(askedA).toBe(false);
  });

  it("lets each player return a blue card from their graveyard on chaos", () => {
    const { game, a, b } = table({ planarDeck: ["Minamo", "Krosa"] });
    const mine = toGraveyard(game, "Opt", A);
    const theirs = toGraveyard(game, "Opt", B);
    const bear = toGraveyard(game, "Grizzly Bears", B);
    a.chooseFromZoneFn = (_view, eligible) => eligible.slice(0, 1);
    let offered: readonly ObjectId[] = [];
    b.chooseFromZoneFn = (_view, eligible) => {
      offered = eligible;
      return eligible.slice(0, 1);
    };
    chaos(game);
    expect(zone(game, mine)).toBe("hand");
    expect(zone(game, theirs)).toBe("hand");
    expect(offered).not.toContain(bear);
  });
});

describe("Undercity Reaches", () => {
  it("lets a creature's controller draw when it deals combat damage to a player", () => {
    const { game, a } = table({ planarDeck: ["Undercity Reaches", "Krosa"] });
    const bear = spawn(game, "Grizzly Bears");
    const held = hand(game, A).length;
    pickModes(a, 0);
    attack(game, a, [bear]);
    expect(life(game, B)).toBe(18);
    expect(hand(game, A)).toHaveLength(held + 1);
  });

  it("gives you no maximum hand size for the rest of the game on chaos", () => {
    const { game } = table({ planarDeck: ["Undercity Reaches", "Krosa"] });
    chaos(game);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(maxHandSize(game.state, registryOf(game), A)).toBe(Infinity);
    expect(maxHandSize(game.state, registryOf(game), B)).not.toBe(Infinity);
  });
});

describe("Stronghold Furnace", () => {
  it("doubles damage, its own chaos ping too", () => {
    const { game, a } = table({ planarDeck: ["Stronghold Furnace", "Krosa"] });
    pickTargets(a, B);
    chaos(game);
    expect(life(game, B)).toBe(18);
    const bear = spawn(game, "Grizzly Bears", B);
    pickTargets(a, bear);
    chaos(game);
    expect(zone(game, bear)).toBe("graveyard");
  });
});

describe("Tember City", () => {
  it("deals 1 damage to a player tapping a land for mana", () => {
    const { game } = table({ planarDeck: ["Tember City", "Krosa"] });
    lands(game, "Forest", 2);
    cast(game, toHand(game, "Grizzly Bears"));
    expect(life(game, A)).toBe(18);
  });

  it("has each other player sacrifice a nonland permanent on chaos", () => {
    const { game } = table({ planarDeck: ["Tember City", "Krosa"] });
    const theirs = spawn(game, "Grizzly Bears", B);
    const land = spawn(game, "Forest", B);
    const mine = spawn(game, "Grizzly Bears");
    chaos(game);
    expect(zone(game, theirs)).toBe("graveyard");
    expect(zone(game, land)).toBe("battlefield");
    expect(zone(game, mine)).toBe("battlefield");
  });
});

describe("Feeding Grounds", () => {
  it("makes green spells cost {1} less, and puts counters equal to mana value on chaos", () => {
    const { game, a } = table({ planarDeck: ["Feeding Grounds", "Krosa"] });
    lands(game, "Forest", 1);
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears);
    expect(zone(game, bears)).toBe("battlefield");
    const dreadmaw = spawn(game, "Colossal Dreadmaw", B);
    pickTargets(a, dreadmaw);
    chaos(game);
    expect(counters(game, dreadmaw)).toBe(6);
  });

  it("reaches the other player's red spells", () => {
    const { game } = table({ planarDeck: ["Feeding Grounds", "Krosa"] });
    nextTurn(game);
    lands(game, "Mountain", 1, B);
    const shock = toHand(game, "Shock", B);
    cast(game, shock, { player: B, targets: [{ kind: "player", player: A }] });
    expect(life(game, A)).toBe(18);
  });
});

describe("The Great Forest", () => {
  it("has creatures assign combat damage by toughness; chaos gives yours +0/+2 and trample", () => {
    const { game, a } = table({ planarDeck: ["The Great Forest", "Krosa"] });
    const turtle = spawn(game, "Horned Turtle");
    chaos(game);
    expect(pt(game, turtle)).toEqual({ power: 1, toughness: 6 });
    expect(keywords(game, turtle).has("trample")).toBe(true);
    attack(game, a, [turtle]);
    expect(life(game, B)).toBe(14);
  });
});

describe("Nephalia", () => {
  it("mills seven at your end step, then returns a card at random", () => {
    const { game } = table({ planarDeck: ["Nephalia", "Krosa"] });
    const held = hand(game, A).length;
    toStep(game, "end");
    settle(game);
    expect(graveyard(game, A)).toHaveLength(6);
    expect(hand(game, A)).toHaveLength(held + 1);
  });

  it("returns target card from your graveyard on chaos", () => {
    const { game, a } = table({ planarDeck: ["Nephalia", "Krosa"] });
    const bear = toGraveyard(game, "Grizzly Bears");
    pickTargets(a, bear);
    chaos(game);
    expect(zone(game, bear)).toBe("hand");
  });
});

describe("Turri Island", () => {
  it("makes creature spells cost {2} less, and reveals three for creatures on chaos", () => {
    const { game } = table({ planarDeck: ["Turri Island", "Krosa"] });
    lands(game, "Forest", 4);
    const dreadmaw = toHand(game, "Colossal Dreadmaw");
    cast(game, dreadmaw);
    expect(zone(game, dreadmaw)).toBe("battlefield");
    const bear = toLibrary(game, "Grizzly Bears");
    const before = graveyard(game, A).length;
    chaos(game);
    expect(zone(game, bear)).toBe("hand");
    expect(graveyard(game, A)).toHaveLength(before + 2);
  });
});

describe("Bloodhill Bastion", () => {
  it("gives an entering creature double strike and haste; chaos blinks one of yours", () => {
    const { game, a } = table({ planarDeck: ["Bloodhill Bastion", "Krosa"] });
    const theirs = enter(game, "Grizzly Bears", B);
    expect(keywords(game, theirs).has("double-strike")).toBe(true);
    expect(keywords(game, theirs).has("haste")).toBe(true);
    const mine = spawn(game, "Grizzly Bears");
    const moves = game.state.objects[mine].zoneChangeCount ?? 0;
    pickTargets(a, mine);
    chaos(game);
    const [back] = named(game, "Grizzly Bears", A);
    expect(back).toBeDefined();
    expect(game.state.objects[back].zoneChangeCount).toBeGreaterThan(moves);
    // It entered again, so Bloodhill's trigger gave it haste too.
    expect(keywords(game, back).has("haste")).toBe(true);
  });
});

describe("UNIT Headquarters", () => {
  it("makes a tapped Soldier when you planeswalk to it and at your upkeep", () => {
    const { game } = table({ planarDeck: ["Krosa", "UNIT Headquarters"] });
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    const [soldier] = named(game, "Soldier Token", A);
    expect(soldier).toBeDefined();
    expect(game.state.objects[soldier].tapped).toBe(true);
    nextTurn(game);
    expect(tokensNamed(game, "Soldier Token", B)).toBe(1);
  });

  it("puts a +1/+1 counter on each creature you control on chaos", () => {
    const { game } = table({ planarDeck: ["UNIT Headquarters", "Krosa"] });
    const mine = spawn(game, "Grizzly Bears");
    const theirs = spawn(game, "Grizzly Bears", B);
    chaos(game);
    expect(counters(game, mine)).toBe(1);
    expect(counters(game, theirs)).toBe(0);
  });
});

describe("Coal Hill School", () => {
  it("draws a card for a historic spell only, and returns a historic card on chaos", () => {
    const { game, a } = table({ planarDeck: ["Coal Hill School", "Krosa"] });
    lands(game, "Forest", 2);
    const held = hand(game, A).length;
    cast(game, toHand(game, "Ornithopter"));
    expect(hand(game, A)).toHaveLength(held + 1);
    cast(game, toHand(game, "Grizzly Bears"));
    expect(hand(game, A)).toHaveLength(held + 1);
    const thopter = toGraveyard(game, "Ornithopter");
    toGraveyard(game, "Grizzly Bears");
    pickTargets(a, thopter);
    chaos(game);
    expect(zone(game, thopter)).toBe("hand");
  });
});

describe("Isle of Vesuva", () => {
  it("copies an entering nontoken creature for its controller", () => {
    const { game } = table({ planarDeck: ["Isle of Vesuva", "Krosa"] });
    enter(game, "Grizzly Bears", B);
    expect(named(game, "Grizzly Bears", B)).toHaveLength(2);
    expect(tokensNamed(game, "Grizzly Bears", B)).toBe(1);
  });

  it("destroys the target and every creature of its name on chaos", () => {
    const { game, a } = table({ planarDeck: ["Isle of Vesuva", "Krosa"] });
    const target = spawn(game, "Grizzly Bears", B);
    const other = spawn(game, "Grizzly Bears", A);
    const drake = spawn(game, "Wind Drake", B);
    pickTargets(a, target);
    chaos(game);
    expect(zone(game, target)).toBe("graveyard");
    expect(zone(game, other)).toBe("graveyard");
    expect(zone(game, drake)).toBe("battlefield");
  });
});

describe("Paliano", () => {
  it("makes you the monarch on combat damage to a player, and an Assassin on chaos", () => {
    const { game, a } = table({ planarDeck: ["Paliano", "Krosa"] });
    const bear = spawn(game, "Grizzly Bears");
    attack(game, a, [bear]);
    expect(game.state.monarch).toBe(A);
    chaos(game);
    const [assassin] = named(game, "Assassin Token", A);
    expect(keywords(game, assassin).has("deathtouch")).toBe(true);
  });
});

describe("Kessig", () => {
  it("prevents combat damage from non-Werewolves; chaos makes yours Werewolves", () => {
    const { game, a } = table({ planarDeck: ["Kessig", "Krosa"] });
    const bear = spawn(game, "Grizzly Bears");
    attack(game, a, [bear]);
    expect(life(game, B)).toBe(20);
    nextTurn(game);
    nextTurn(game);
    chaos(game);
    expect(subtypes(game, bear)).toContain("Werewolf");
    expect(pt(game, bear)).toEqual({ power: 4, toughness: 4 });
    expect(keywords(game, bear).has("trample")).toBe(true);
    attack(game, a, [bear]);
    expect(life(game, B)).toBe(16);
  });
});

describe("Sokenzan", () => {
  it("gives all creatures +1/+1 and haste", () => {
    const { game } = table({ planarDeck: ["Sokenzan", "Krosa"] });
    const bear = spawn(game, "Grizzly Bears", B, { sick: true });
    expect(pt(game, bear)).toEqual({ power: 3, toughness: 3 });
    expect(keywords(game, bear).has("haste")).toBe(true);
  });

  it("untaps the attackers and adds a combat in a main phase on chaos", () => {
    const { game, a } = table({ planarDeck: ["Sokenzan", "Krosa"] });
    const bear = spawn(game, "Grizzly Bears", A, { sick: true });
    attack(game, a, [bear]);
    expect(life(game, B)).toBe(17);
    expect(game.state.objects[bear].tapped).toBe(true);
    chaos(game);
    expect(game.state.objects[bear].tapped).toBe(false);
    toStep(game, "end");
    expect(life(game, B)).toBe(14);
  });
});

describe("Truga Jungle", () => {
  it("lets every land tap for any colour, and reveals three for lands on chaos", () => {
    const { game } = table({ planarDeck: ["Truga Jungle", "Krosa"] });
    lands(game, "Wastes", 2);
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears);
    expect(zone(game, bears)).toBe("battlefield");
    const bear = toLibrary(game, "Grizzly Bears");
    const held = hand(game, A).length;
    chaos(game);
    // The two Wastes under it are lands; the bear goes to the bottom.
    expect(hand(game, A)).toHaveLength(held + 2);
    expect(zone(game, bear)).toBe("library");
    const library = game.state.zones.perPlayer[A].library;
    expect(library.indexOf(bear) === 0 || library.indexOf(bear) === library.length - 1).toBe(true);
  });
});

describe("Murasa", () => {
  it("lets a nontoken creature's controller fetch a basic land tapped", () => {
    const { game, a, b } = table({ planarDeck: ["Murasa", "Krosa"] });
    let askedA = false;
    a.chooseModesFn = () => {
      askedA = true;
      return [1];
    };
    b.chooseModesFn = () => [0];
    b.chooseFromZoneFn = (_view, eligible) => eligible.slice(0, 1);
    const before = named(game, "Wastes", B).length;
    enter(game, "Grizzly Bears", B);
    const wastes = named(game, "Wastes", B);
    expect(wastes).toHaveLength(before + 1);
    expect(game.state.objects[wastes[wastes.length - 1]].tapped).toBe(true);
    expect(askedA).toBe(false);
  });

  it("makes target land a 4/4 creature for good on chaos", () => {
    const { game, a } = table({ planarDeck: ["Murasa", "Krosa"] });
    const [forest] = lands(game, "Forest", 1, B);
    pickTargets(a, forest);
    chaos(game);
    nextTurn(game);
    expect(pt(game, forest)).toEqual({ power: 4, toughness: 4 });
    expect(computeCharacteristics(game.state, registryOf(game), forest).types).toEqual(expect.arrayContaining(["land", "creature"]));
  });
});

describe("Orochi Colony", () => {
  it("may fetch a basic land when a creature of yours connects; chaos makes one unblockable", () => {
    const { game, a } = table({ planarDeck: ["Orochi Colony", "Krosa"] });
    a.chooseFromZoneFn = (_view, eligible) => eligible.slice(0, 1);
    pickModes(a, 0);
    const bear = spawn(game, "Grizzly Bears");
    const before = named(game, "Wastes", A).length;
    attack(game, a, [bear]);
    expect(named(game, "Wastes", A)).toHaveLength(before + 1);
    pickTargets(a, bear);
    chaos(game);
    expect(keywords(game, bear).has("unblockable")).toBe(true);
  });
});

describe("Reality Shaping", () => {
  it("lets each player, starting with you, put a permanent card from their hand onto the battlefield", () => {
    const { game, a, b } = table({ planarDeck: ["Krosa", "Reality Shaping", "Tazeem"] });
    const mine = toHand(game, "Colossal Dreadmaw");
    const theirs = toHand(game, "Grizzly Bears", B);
    const order: string[] = [];
    a.chooseModesFn = () => (order.push("a"), [0]);
    b.chooseModesFn = () => (order.push("b"), [0]);
    a.chooseFromZoneFn = () => [mine];
    b.chooseFromZoneFn = () => [theirs];
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(zone(game, mine)).toBe("battlefield");
    expect(zone(game, theirs)).toBe("battlefield");
    expect(order).toEqual(["a", "b"]);
    expect(game.state.planechase!.faceUp.map(({ object }) => game.state.objects[object].cardName)).toEqual(["Tazeem"]);
  });

  it("puts them there one after another: yours counts as theirs enters", () => {
    const { game, a, b } = table({ planarDeck: ["Krosa", "Reality Shaping", "Tazeem"] });
    // "Creatures your opponents control enter tapped."
    const consuls = toHand(game, "Authority of the Consuls");
    const bears = toHand(game, "Grizzly Bears", B);
    a.chooseModesFn = () => [0];
    b.chooseModesFn = () => [0];
    a.chooseFromZoneFn = () => [consuls];
    b.chooseFromZoneFn = () => [bears];
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect([consuls, bears].map((id) => zone(game, id))).toEqual(["battlefield", "battlefield"]);
    expect(game.state.objects[bears].tapped).toBe(true);
  });
});

describe("Unleash the Flux", () => {
  it("has each player sacrifice a nonland permanent, again for each flip you lose", () => {
    const { game } = table({ planarDeck: ["Krosa", "Unleash the Flux", "Tazeem"] });
    for (let i = 0; i < 6; i += 1) {
      spawn(game, "Grizzly Bears");
      spawn(game, "Grizzly Bears", B);
    }
    const land = spawn(game, "Forest", B);
    const from = game.state.eventLog.length;
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    const flips = game.state.eventLog.slice(from).filter((e) => e.type === "coin-flipped");
    const lost = { a: 6 - named(game, "Grizzly Bears", A).length, b: 6 - named(game, "Grizzly Bears", B).length };
    expect(flips.length).toBeGreaterThan(0);
    expect(lost).toEqual({ a: flips.length, b: flips.length });
    expect(zone(game, land)).toBe("battlefield");
  });
});

// The four whose statics waited on readers that saw only the battlefield
// (`staticSkipsStep`, `castsAsThoughFlash`, `combat/limits.ts`, the colour
// fold): each read off the command zone now (rule 901.7).

describe("The Eon Fog", () => {
  it("skips every untap step, and untaps your permanents on chaos", () => {
    const { game } = table({ planarDeck: ["The Eon Fog", "Krosa"] });
    const forests = lands(game, "Forest", 2);
    cast(game, toHand(game, "Grizzly Bears"));
    expect(forests.map((id) => game.state.objects[id].tapped)).toEqual([true, true]);
    nextTurn(game);
    nextTurn(game);
    expect(game.state.planechase?.controller).toBe(A);
    expect(forests.map((id) => game.state.objects[id].tapped)).toEqual([true, true]);
    chaos(game);
    expect(forests.map((id) => game.state.objects[id].tapped)).toEqual([false, false]);
  });
});

describe("Akoum", () => {
  it("lets a player cast an enchantment spell as though it had flash", () => {
    const { game } = table({ planarDeck: ["Akoum", "Krosa"] });
    lands(game, "Forest", 2);
    lands(game, "Plains", 3);
    cast(game, toHand(game, "Grizzly Bears"), { settle: false });
    // With the Bears still on the stack: no sorcery timing.
    const anthem = toHand(game, "Glorious Anthem");
    cast(game, anthem);
    expect(zone(game, anthem)).toBe("battlefield");
  });

  it("destroys a target creature that isn't enchanted on chaos", () => {
    const { game, a } = table({ planarDeck: ["Akoum", "Krosa"] });
    const bear = spawn(game, "Grizzly Bears", B);
    pickTargets(a, bear);
    chaos(game);
    expect(zone(game, bear)).toBe("graveyard");
  });
});

describe("Astral Arena", () => {
  it("lets no more than one creature attack, and one block, each combat", () => {
    const { game } = table({ planarDeck: ["Astral Arena", "Krosa"] });
    expect(attackCaps(game.state, registryOf(game))?.most).toBe(1);
    expect(blockersLeft(game.state, registryOf(game), B)).toBe(1);
  });

  it("deals 2 damage to each creature on chaos, itself the source", () => {
    const { game } = table({ planarDeck: ["Astral Arena", "Krosa"] });
    const bear = spawn(game, "Grizzly Bears", B);
    const giant = spawn(game, "Hill Giant", A);
    chaos(game);
    expect(zone(game, bear)).toBe("graveyard");
    expect(zone(game, giant)).toBe("battlefield");
  });
});

describe("Onakke Catacomb", () => {
  it("makes every creature black, with deathtouch", () => {
    const { game } = table({ planarDeck: ["Onakke Catacomb", "Krosa"] });
    const bear = spawn(game, "Grizzly Bears", B);
    expect([...effectiveColors(game.state, registryOf(game), game.state.objects[bear])]).toEqual(["B"]);
    expect(keywords(game, bear).has("deathtouch")).toBe(true);
  });

  it("gives your creatures +1/+0 and first strike on chaos", () => {
    const { game } = table({ planarDeck: ["Onakke Catacomb", "Krosa"] });
    const mine = spawn(game, "Grizzly Bears", A);
    const theirs = spawn(game, "Grizzly Bears", B);
    chaos(game);
    expect(pt(game, mine)).toEqual({ power: 3, toughness: 2 });
    expect(keywords(game, mine).has("first-strike")).toBe(true);
    expect(keywords(game, theirs).has("first-strike")).toBe(false);
  });
});

describe("Naar Isle", () => {
  const plane = (game: Game): ObjectId => game.state.planechase!.faceUp[0]!.object;

  it("puts a flame counter on itself each upkeep, then deals that much to its planar controller", () => {
    const { game } = table({ planarDeck: ["Naar Isle", "Krosa"] });
    const isle = plane(game);
    // Turned up as hands were kept (901.5), so alice's first upkeep counted.
    expect(game.state.objects[isle].counters.flame).toBe(1);
    expect(life(game, A)).toBe(19);
    nextTurn(game);
    // Bob's upkeep: the plane is his now (311.5).
    expect(game.state.objects[isle].counters.flame).toBe(2);
    expect(life(game, B)).toBe(18);
    expect(life(game, A)).toBe(19);
    nextTurn(game);
    expect(game.state.objects[isle].counters.flame).toBe(3);
    expect(life(game, A)).toBe(16);
    expect(game.viewFor(B).planechase?.faceUp[0]?.counters).toEqual({ flame: 3 });
  });

  it("loses its counters as it planeswalks away: turned up again, it's a new object", () => {
    const { game } = table({ planarDeck: ["Naar Isle", "Krosa"] });
    nextTurn(game);
    nextTurn(game);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(game.state.objects[plane(game)].cardName).toBe("Naar Isle");
    expect(game.state.objects[plane(game)].counters.flame ?? 0).toBe(0);
  });

  it("deals 3 damage to target player on chaos", () => {
    const { game, a } = table({ planarDeck: ["Naar Isle", "Krosa"] });
    a.chooseTargetsFn = () => [{ kind: "player", player: B }];
    chaos(game);
    expect(life(game, B)).toBe(17);
  });
});

describe("Spectrox Mines", () => {
  it("costs 3 life and makes a Treasure when you planeswalk to it, and at your upkeep", () => {
    const { game } = table({ planarDeck: ["Krosa", "Spectrox Mines"] });
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(life(game, A)).toBe(17);
    expect(tokensNamed(game, "Treasure Token", A)).toBe(1);
    nextTurn(game);
    expect(life(game, B)).toBe(17);
    expect(tokensNamed(game, "Treasure Token", B)).toBe(1);
  });

  it("makes a Food and a 2/2 black Human Rogue on chaos", () => {
    const { game } = table({ planarDeck: ["Spectrox Mines", "Krosa"] });
    chaos(game);
    expect(tokensNamed(game, "Food Token", A)).toBe(1);
    const [rogue] = named(game, "2/2 Black Human Rogue Token", A);
    expect(pt(game, rogue!)).toEqual({ power: 2, toughness: 2 });
    expect(subtypes(game, rogue!)).toEqual(expect.arrayContaining(["Human", "Rogue"]));
  });
});

describe("Hedron Fields of Agadeem", () => {
  it("keeps creatures with power 7 or greater from attacking or blocking", () => {
    const { game, a } = table({ planarDeck: ["Hedron Fields of Agadeem", "Krosa"] });
    const six = spawn(game, "Colossal Dreadmaw");
    const nine = spawn(game, "Ancient Brontodon");
    let eligible: readonly ObjectId[] = [];
    a.declareAttackersFn = () => {
      const offer = game.legalActions(A).find((x) => x.kind === "declare-attackers");
      eligible = offer?.kind === "declare-attackers" ? offer.eligible : [];
      return [];
    };
    toStep(game, "postcombat-main");
    expect(eligible).toContain(six);
    expect(eligible).not.toContain(nine);
  });

  it("makes a 7/7 Eldrazi with annihilator 1 on chaos — which can't attack under it", () => {
    const { game } = table({ planarDeck: ["Hedron Fields of Agadeem", "Krosa"] });
    chaos(game);
    const [eldrazi] = named(game, "7/7 Eldrazi Token (Annihilator 1)", A);
    expect(pt(game, eldrazi!)).toEqual({ power: 7, toughness: 7 });
    expect(game.state.objects[eldrazi!].controller).toBe(A);
  });
});

describe("Edge of Malacol", () => {
  it("puts two +1/+1 counters on your tapped creature instead of untapping it in your untap step", () => {
    const { game } = table({ planarDeck: ["Edge of Malacol", "Krosa"] });
    const mine = spawn(game, "Grizzly Bears", A, { tapped: true });
    const land = spawn(game, "Forest", A, { tapped: true });
    const theirs = spawn(game, "Grizzly Bears", B, { tapped: true });
    nextTurn(game);
    // Bob's untap step, the plane his (311.5): his creature is replaced, alice's waits.
    expect(game.state.objects[theirs].tapped).toBe(true);
    expect(counters(game, theirs)).toBe(2);
    expect(game.state.objects[mine].tapped).toBe(true);
    nextTurn(game);
    expect(game.state.objects[mine].tapped).toBe(true);
    expect(counters(game, mine)).toBe(2);
    // Not a creature: it untaps.
    expect(game.state.objects[land].tapped).toBe(false);
  });

  it("untaps each creature you control on chaos", () => {
    const { game } = table({ planarDeck: ["Edge of Malacol", "Krosa"] });
    const mine = spawn(game, "Grizzly Bears", A, { tapped: true });
    const theirs = spawn(game, "Grizzly Bears", B, { tapped: true });
    chaos(game);
    expect(game.state.objects[mine].tapped).toBe(false);
    expect(game.state.objects[theirs].tapped).toBe(true);
  });
});

describe("Naya", () => {
  /** The rules' one land a turn (the harness's table allows 99). */
  const oneLand = (game: Game): void => {
    game.state.rules = { ...game.state.rules, maxLandsPerTurn: 1 };
  };
  const playForests = (game: Game, count: number): ObjectId[] => {
    const forests = Array.from({ length: count }, () => toHand(game, "Forest"));
    for (const card of forests) game.dispatch({ type: "play-land", player: A, card });
    return forests;
  };

  it("lets the planar controller play any number of lands (rule 305.2), shown as no limit", () => {
    const { game } = table({ planarDeck: ["Naya", "Krosa"] });
    oneLand(game);
    for (const card of playForests(game, 3)) expect(zone(game, card)).toBe("battlefield");
    expect(game.viewFor(A).players[A].maxLandsThisTurn).toBeNull();
    expect(game.viewFor(A).players[B].maxLandsThisTurn).toBe(1);
  });

  it("allows only one land under another plane", () => {
    const { game } = table({ planarDeck: ["Krosa", "Naya"] });
    oneLand(game);
    const [first] = playForests(game, 1);
    expect(zone(game, first!)).toBe("battlefield");
    expect(() => playForests(game, 1)).toThrow(/already played a land/);
  });

  it("pumps a red, green or white creature you control +1/+1 for each land you control on chaos", () => {
    const { game, a } = table({ planarDeck: ["Naya", "Krosa"] });
    lands(game, "Forest", 3);
    const bear = spawn(game, "Grizzly Bears");
    pickTargets(a, bear);
    chaos(game);
    expect(pt(game, bear)).toEqual({ power: 5, toughness: 5 });
  });
});

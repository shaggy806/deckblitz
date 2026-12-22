/**
 * Planechase planes that make tokens, Daleks and Vehicles (Doctor Who, March of the Machine
 * Commander, Secret Lair), each played for real: its upkeep, combat and cast triggers through the
 * turn, "when you planeswalk to" and "whenever chaos ensues" from the planar die (rule 901.9).
 * "You" is the planar controller, whoever's turn it is (311.5).
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { PlanarFace } from "../random-results.js";
import {
  A,
  B,
  C,
  activate,
  attack,
  cast,
  counters,
  destroy,
  graveyard,
  hand,
  keywords,
  lands,
  life,
  named,
  nextTurn,
  pickTargets,
  pt,
  ref,
  settle,
  spawn,
  subtypes,
  supertypes,
  table,
  toExile,
  toGraveyard,
  toHand,
  toStep,
  tokensNamed,
  types,
  watchTargets,
  zone,
  type Table,
} from "./harness.js";

/** The faces the planar die has come up this game, in order. */
const facesRolled = (game: Game): PlanarFace[] =>
  game.eventsOfType("dice-rolled").flatMap((e) => (e.planar === undefined ? [] : [e.planar]));

/** Alice rolls the planar die, and what it sets off resolves. */
const roll = (game: Game): void => {
  game.dispatch({ type: "roll-planar-die", player: A });
  settle(game);
};

/** A Planechase table, alice's turn 1 main phase, whose planar die comes up `faces` in order as
 * she rolls it: the seed is searched for, the die being the game's own random stream. */
function tableRolling(
  faces: PlanarFace | readonly PlanarFace[],
  planarDeck: readonly string[],
  opts: { players?: 2 | 3 | 4; ownRegistry?: boolean } = {},
): Table {
  const wanted = typeof faces === "string" ? [faces] : faces;
  for (let seed = 1; seed < 2000; seed += 1) {
    const probe = table({ seed, planarDeck, ...opts });
    // The second roll of a turn costs {1}, the third {2} (901.9).
    lands(probe.game, "Wastes", 6);
    if (wanted.every((face, i) => (roll(probe.game), facesRolled(probe.game)[i] === face))) {
      return table({ seed, planarDeck, ...opts });
    }
  }
  throw new Error(`no seed under 2000 rolls ${wanted.join(", ")}`);
}

const faceUp = (game: Game): string => game.state.objects[game.state.planechase!.faceUp[0]!.object]!.cardName;
const plane = (game: Game): ObjectId => game.state.planechase!.faceUp[0]!.object;

type Activation = Extract<LegalAction, { kind: "activate-ability" }>;
/** The abilities of `source` alice is offered whose text matches. */
const offers = (game: Game, source: ObjectId, text: RegExp, player: PlayerId = A): Activation[] =>
  game
    .legalActions(player)
    .filter((o): o is Activation => o.kind === "activate-ability" && o.source === source && text.test(o.text));

describe("Aplan Mortarium", () => {
  it("counts an exposure counter each upkeep, and its planar controller loses that much life", () => {
    const { game } = table({ planarDeck: ["Aplan Mortarium", "Krosa"] });
    // Turned up as hands were kept (901.5): alice's first upkeep has been.
    expect(counters(game, plane(game), "exposure")).toBe(1);
    expect(life(game, A)).toBe(19);
    nextTurn(game);
    expect(counters(game, plane(game), "exposure")).toBe(2);
    expect([life(game, A), life(game, B)]).toEqual([19, 18]);
    nextTurn(game);
    expect([life(game, A), life(game, B)]).toEqual([16, 18]);
    // Lost, not dealt as damage.
    expect(game.eventsOfType("damage-dealt")).toHaveLength(0);
  });

  it("makes two Alien Angels on chaos, no creatures for a turn once an opponent casts one", () => {
    const { game } = tableRolling("chaos", ["Aplan Mortarium", "Krosa"]);
    roll(game);
    expect(tokensNamed(game, "Alien Angel Token", A)).toBe(2);
    const angel = named(game, "Alien Angel Token", A)[0]!;
    expect(pt(game, angel)).toEqual({ power: 2, toughness: 2 });
    expect([...keywords(game, angel)].sort()).toEqual(["first-strike", "vigilance"]);
    // Alice's own creature spell doesn't bother them; bob's does.
    lands(game, "Forest", 2);
    cast(game, toHand(game, "Grizzly Bears"));
    expect(types(game, angel)).toEqual(["artifact", "creature"]);
    nextTurn(game);
    lands(game, "Forest", 2, B);
    cast(game, toHand(game, "Grizzly Bears", B), { player: B });
    for (const id of named(game, "Alien Angel Token", A)) expect(types(game, id)).toEqual(["artifact"]);
    nextTurn(game);
    for (const id of named(game, "Alien Angel Token", A)) expect(types(game, id)).toEqual(["artifact", "creature"]);
  });
});

describe("City of the Daleks", () => {
  it("drains target opponent for your artifacts whenever you attack, whoever is attacked", () => {
    const { game, a } = table({ players: 3, planarDeck: ["City of the Daleks", "Krosa"] });
    const bear = spawn(game, "Grizzly Bears");
    const other = spawn(game, "Grizzly Bears");
    spawn(game, "Sol Ring");
    spawn(game, "Ornithopter");
    spawn(game, "Sol Ring", B);
    const seen = watchTargets(a, () => [C]);
    attack(game, a, [bear, other], B);
    // Once for the attack, not for each attacker; bob's artifact isn't counted.
    expect(seen.asked).toBe(1);
    expect([...seen.offered[0]!].sort()).toEqual([B, C]);
    expect([life(game, A), life(game, B), life(game, C)]).toEqual([20, 16, 18]);
  });

  it("makes a hasty Dalek for each opponent on chaos, each bound to attack its own, sacrificed at the end step", () => {
    const { game, a } = tableRolling("chaos", ["City of the Daleks", "Krosa"], { players: 3 });
    pickTargets(a, B);
    roll(game);
    const daleks = named(game, "Dalek Token", A);
    expect(tokensNamed(game, "Dalek Token", A)).toBe(2);
    expect(daleks).toHaveLength(2);
    for (const id of daleks) expect([...keywords(game, id)].sort()).toEqual(["haste", "menace"]);
    let bound: readonly ObjectId[] = [];
    const aims: (PlayerId | ObjectId)[][] = [];
    a.declareAttackersFn = () => {
      const offer = game.legalActions(A).find((o) => o.kind === "declare-attackers");
      if (offer?.kind !== "declare-attackers") return [];
      bound = offer.mustAttack;
      for (const id of daleks) aims.push([...offer.defendersFor[id]!] as (PlayerId | ObjectId)[]);
      return daleks.map((attacker) => ({ attacker, defender: offer.defendersFor[attacker]![0]! }));
    };
    toStep(game, "postcombat-main");
    expect([...bound].sort()).toEqual([...daleks].sort());
    expect(aims.map((d) => d.join()).sort()).toEqual([B, C].sort());
    // Two Daleks are the artifacts bob loses 2 for, over the 3 each deals.
    expect([life(game, B), life(game, C)]).toEqual([15, 17]);
    toStep(game, "end");
    settle(game);
    expect(tokensNamed(game, "Dalek Token")).toBe(0);
    expect(game.eventsOfType("permanent-sacrificed").filter((e) => e.player === A)).toHaveLength(2);
  });
});

describe("Dalek Intensive Care", () => {
  it("exiles a non-Dalek creature of yours as you planeswalk to it, for a Dalek hasty this turn", () => {
    const { game, a } = tableRolling("planeswalker", ["Krosa", "Dalek Intensive Care", "Tazeem"]);
    const bear = spawn(game, "Grizzly Bears");
    const elf = spawn(game, "Elvish Mystic");
    const drone = spawn(game, "Dalek Drone");
    const theirs = spawn(game, "Grizzly Bears", B);
    let atLeast = 0;
    let offered: readonly ObjectId[] = [];
    a.choosePermanentsFn = (_view, eligible, min) => {
      offered = eligible;
      atLeast = min;
      return [bear];
    };
    roll(game);
    expect(faceUp(game)).toBe("Dalek Intensive Care");
    expect([...offered].sort()).toEqual([bear, elf].sort());
    // Not a "may".
    expect(atLeast).toBe(1);
    expect([bear, elf, drone, theirs].map((id) => zone(game, id))).toEqual(["exile", "battlefield", "battlefield", "battlefield"]);
    const dalek = named(game, "Dalek Token", A)[0]!;
    expect(tokensNamed(game, "Dalek Token", A)).toBe(1);
    expect(pt(game, dalek)).toEqual({ power: 3, toughness: 3 });
    expect([...keywords(game, dalek)].sort()).toEqual(["haste", "menace"]);
    nextTurn(game);
    expect([...keywords(game, dalek)]).toEqual(["menace"]);
  });

  it("asks each planar controller at their upkeep; with only Daleks to exile, makes nothing", () => {
    const { game } = table({ planarDeck: ["Dalek Intensive Care", "Krosa"] });
    const drone = spawn(game, "Dalek Drone", B);
    const bear = spawn(game, "Grizzly Bears");
    nextTurn(game);
    expect(zone(game, drone)).toBe("battlefield");
    expect(tokensNamed(game, "Dalek Token")).toBe(0);
    expect(zone(game, bear)).toBe("battlefield");
    nextTurn(game);
    expect(zone(game, bear)).toBe("exile");
    expect(tokensNamed(game, "Dalek Token", A)).toBe(1);
  });

  it("makes the Dalek for an exiled token too", () => {
    const { game } = table({ planarDeck: ["Dalek Intensive Care", "Krosa"] });
    game.debugApplyEffect(B, { kind: "create-token", token: "Squirrel Token", count: 1 });
    nextTurn(game);
    expect(tokensNamed(game, "Squirrel Token")).toBe(0);
    expect(tokensNamed(game, "Dalek Token", B)).toBe(1);
  });

  it("has a Dalek of yours deal its power to a creature you don't control on chaos", () => {
    const { game, a } = tableRolling("chaos", ["Dalek Intensive Care", "Krosa"]);
    const drone = spawn(game, "Dalek Drone");
    const bear = spawn(game, "Grizzly Bears");
    const dreadmaw = spawn(game, "Colossal Dreadmaw", B);
    spawn(game, "Dalek Drone", B);
    const seen = watchTargets(a, () => [drone, dreadmaw]);
    roll(game);
    expect(seen.offered[0]).toEqual([drone]);
    expect(seen.offered[1]).toContain(dreadmaw);
    expect(seen.offered[1]).not.toContain(bear);
    expect(game.state.objects[dreadmaw]!.damageMarked).toBe(3);
    // It isn't a fight.
    expect(game.state.objects[drone]!.damageMarked).toBe(0);
  });
});

describe("Gardens of Tranquil Repose", () => {
  const GARDENS = "Gardens of Tranquil Repose";
  const scried = (game: Game): PlayerId[] => game.eventsOfType("scried").map((e) => e.player);

  it("exiles each creature that dies, and its controller scries", () => {
    const { game } = table({ planarDeck: [GARDENS, "Krosa"] });
    const mine = spawn(game, "Grizzly Bears");
    const theirs = spawn(game, "Grizzly Bears", B);
    const ring = spawn(game, "Sol Ring");
    lands(game, "Mountain", 1);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(theirs)] });
    expect([zone(game, theirs), scried(game)]).toEqual(["exile", [B]]);
    destroy(game, mine);
    expect([zone(game, mine), scried(game)]).toEqual(["exile", [B, A]]);
    destroy(game, ring);
    expect([zone(game, ring), scried(game)]).toEqual(["graveyard", [B, A]]);
  });

  it("has whoever controlled the creature scry, not its owner", () => {
    const { game } = table({ players: 3, planarDeck: [GARDENS, "Krosa"] });
    const stolen = spawn(game, "Grizzly Bears", C);
    lands(game, "Mountain", 4);
    cast(game, toHand(game, "Act of Treason"), { targets: [ref(stolen)] });
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(stolen)] });
    expect([zone(game, stolen), scried(game)]).toEqual(["exile", [A]]);
  });

  it("makes a Dalek on chaos for each card exiled with it and in exile still, and one more", () => {
    const { game } = tableRolling("chaos", [GARDENS, "Krosa"]);
    const bears = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears", B), spawn(game, "Grizzly Bears", B)];
    game.debugApplyEffect(B, { kind: "create-token", token: "Squirrel Token", count: 1 });
    // Exiled by something else.
    toExile(game, "Grizzly Bears");
    lands(game, "Plains", 5);
    cast(game, toHand(game, "Day of Judgment"));
    for (const id of bears) expect(zone(game, id)).toBe("exile");
    // The token's controller scries for it too, and it leaves no card.
    expect(scried(game).sort()).toEqual([A, B, B, B]);
    cast(game, toHand(game, "Pull from Eternity"), { targets: [ref(bears[0]!)] });
    expect(zone(game, bears[0]!)).toBe("graveyard");
    roll(game);
    expect(tokensNamed(game, "Dalek Token", A)).toBe(3);
    const dalek = named(game, "Dalek Token", A)[0]!;
    expect(pt(game, dalek)).toEqual({ power: 3, toughness: 3 });
    expect([...types(game, dalek)].sort()).toEqual(["artifact", "creature"]);
    expect([...keywords(game, dalek)]).toEqual(["menace"]);
  });

  it("counts none exiled the last time it was face up, and exiles nothing while it's down", () => {
    const { game } = tableRolling(["planeswalker", "planeswalker", "chaos"], [GARDENS, "Krosa"]);
    lands(game, "Wastes", 3);
    const before = plane(game);
    const [first, second] = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")];
    destroy(game, first);
    expect(zone(game, first)).toBe("exile");
    roll(game);
    expect(faceUp(game)).toBe("Krosa");
    destroy(game, second);
    expect(zone(game, second)).toBe("graveyard");
    // A new object each time it's turned up (901.7a).
    roll(game);
    expect(faceUp(game)).toBe(GARDENS);
    expect(plane(game)).not.toBe(before);
    roll(game);
    expect(tokensNamed(game, "Dalek Token", A)).toBe(1);
  });
});

describe("Ghirapur", () => {
  it("makes a noncreature, non-Vehicle artifact of yours a 5/3 Vehicle with trample, haste and crew 2 for the turn", () => {
    const { game, a } = table({ planarDeck: ["Ghirapur", "Krosa"] });
    // Under alice's control since this turn: only haste lets it attack.
    const stone = spawn(game, "Mind Stone", A, { sick: true });
    const copter = spawn(game, "Smuggler's Copter");
    const thopter = spawn(game, "Ornithopter");
    const theirs = spawn(game, "Mind Stone", B);
    const bear = spawn(game, "Grizzly Bears");
    toStep(game, "begin-combat");
    settle(game);
    expect(subtypes(game, stone)).toEqual(["Vehicle"]);
    // Not a creature until it's crewed.
    expect(types(game, stone)).toEqual(["artifact"]);
    expect([...keywords(game, stone)].sort()).toEqual(["haste", "trample"]);
    // A Vehicle already, an artifact creature and bob's artifact are left alone.
    expect(keywords(game, copter).has("trample")).toBe(false);
    expect(offers(game, copter, /^Crew/)).toHaveLength(1);
    expect(subtypes(game, thopter)).toEqual(["Thopter"]);
    expect(subtypes(game, theirs)).toEqual([]);
    const [crew] = offers(game, stone, /^Crew 2/);
    activate(game, stone, crew!.abilityIndex);
    expect(game.state.objects[bear]!.tapped).toBe(true);
    expect(types(game, stone)).toEqual(["artifact", "creature"]);
    expect(pt(game, stone)).toEqual({ power: 5, toughness: 3 });
    const blocker = spawn(game, "Grizzly Bears", B);
    game.state.objects[blocker]!.tapped = false;
    attack(game, a, [stone]);
    expect(life(game, B)).toBe(15);
    nextTurn(game);
    expect([types(game, stone), subtypes(game, stone), [...keywords(game, stone)]]).toEqual([["artifact"], [], []]);
  });

  it("doesn't reach an artifact that comes once combat has begun", () => {
    const { game } = table({ planarDeck: ["Ghirapur", "Krosa"] });
    toStep(game, "begin-combat");
    settle(game);
    const late = spawn(game, "Mind Stone");
    expect(subtypes(game, late)).toEqual([]);
  });

  it("returns a noncreature artifact card from your graveyard to your hand on chaos", () => {
    const { game, a } = tableRolling("chaos", ["Ghirapur", "Krosa"]);
    const ring = toGraveyard(game, "Sol Ring");
    const stone = toGraveyard(game, "Mind Stone");
    toGraveyard(game, "Ornithopter");
    toGraveyard(game, "Grizzly Bears");
    toGraveyard(game, "Sol Ring", B);
    const seen = watchTargets(a, () => [ring]);
    roll(game);
    expect([...seen.offered[0]!].sort()).toEqual([ring, stone].sort());
    expect(zone(game, ring)).toBe("hand");
    expect(graveyard(game, A)).toHaveLength(3);
  });
});

describe("New New York", () => {
  it("makes every noncreature artifact of yours a 3/3 with flying, haste and crew 1 — a Vehicle too", () => {
    const { game } = table({ planarDeck: ["New New York", "Krosa"] });
    const stone = spawn(game, "Mind Stone");
    const heart = spawn(game, "Heart of Kiran");
    const thopter = spawn(game, "Ornithopter");
    // Heart of Kiran's own crew 3 is past this one creature.
    const elf = spawn(game, "Elvish Mystic");
    toStep(game, "begin-combat");
    settle(game);
    for (const id of [stone, heart]) {
      expect(subtypes(game, id)).toEqual(["Vehicle"]);
      expect(types(game, id)).toEqual(["artifact"]);
      expect(keywords(game, id).has("flying") && keywords(game, id).has("haste")).toBe(true);
    }
    expect(keywords(game, thopter).has("haste")).toBe(false);
    expect(subtypes(game, thopter)).toEqual(["Thopter"]);
    const crews = offers(game, heart, /^Crew/);
    expect(crews.map((o) => o.text)).toEqual(["Crew 1"]);
    activate(game, heart, crews[0]!.abilityIndex);
    expect(types(game, heart)).toEqual(["artifact", "creature"]);
    // Printed 4/4.
    expect(pt(game, heart)).toEqual({ power: 3, toughness: 3 });
    expect(game.state.objects[elf]!.tapped || game.state.objects[thopter]!.tapped).toBe(true);
    nextTurn(game);
    expect(subtypes(game, stone)).toEqual([]);
    expect(offers(game, heart, /^Crew 1$/)).toHaveLength(0);
  });

  it("makes a Treasure and a 2/2 white Alien on chaos", () => {
    const { game } = tableRolling("chaos", ["New New York", "Krosa"]);
    roll(game);
    expect(tokensNamed(game, "Treasure Token", A)).toBe(1);
    const aliens = named(game, "Alien Token (Adipose Offspring)", A);
    expect(aliens).toHaveLength(1);
    expect(pt(game, aliens[0]!)).toEqual({ power: 2, toughness: 2 });
    expect(subtypes(game, aliens[0]!)).toEqual(["Alien"]);
  });
});

describe("North Pole Research Base", () => {
  it("has target opponent draw a card and make a Treasure at your upkeep", () => {
    const { game, b } = table({ players: 3, planarDeck: ["North Pole Research Base", "Krosa"] });
    const seen = watchTargets(b, () => [C]);
    const before = [A, B, C].map((p) => tokensNamed(game, "Treasure Token", p));
    const cards = hand(game, C).length;
    nextTurn(game);
    // Bob's upkeep: alice and carol are the opponents.
    expect([...seen.offered[0]!].sort()).toEqual([A, C]);
    expect(hand(game, C).length).toBe(cards + 1);
    expect([A, B, C].map((p) => tokensNamed(game, "Treasure Token", p))).toEqual([before[0], before[1], before[2]! + 1]);
  });

  it("makes an Alien on chaos, then taps and stuns an opponent's nontoken creature", () => {
    const { game, a } = tableRolling("chaos", ["North Pole Research Base", "Krosa"], { players: 3 });
    const mine = spawn(game, "Grizzly Bears");
    const bobs = spawn(game, "Grizzly Bears", B);
    const carols = spawn(game, "Grizzly Bears", C);
    game.debugApplyEffect(B, { kind: "create-token", token: "Squirrel Token", count: 1 });
    const seen = watchTargets(a, () => [bobs]);
    roll(game);
    expect(tokensNamed(game, "Alien Token (Adipose Offspring)", A)).toBe(1);
    expect([...seen.offered[0]!].sort()).toEqual([bobs, carols].sort());
    expect(game.state.objects[mine]!.tapped).toBe(false);
    expect([game.state.objects[bobs]!.tapped, counters(game, bobs, "stun")]).toEqual([true, 1]);
    // His untap step takes the counter instead.
    nextTurn(game);
    expect([game.state.objects[bobs]!.tapped, counters(game, bobs, "stun")]).toEqual([true, 0]);
  });

  it("still makes the Alien with nothing to stun", () => {
    const { game } = tableRolling("chaos", ["North Pole Research Base", "Krosa"]);
    roll(game);
    expect(tokensNamed(game, "Alien Token (Adipose Offspring)", A)).toBe(1);
  });
});

describe("Kerblam! Warehouse", () => {
  it("makes one Treasure for each player your creatures deal combat damage to", () => {
    const { game, a } = table({ players: 3, planarDeck: ["Kerblam! Warehouse", "Krosa"] });
    const [one, two, three] = [1, 2, 3].map(() => spawn(game, "Grizzly Bears"));
    a.declareAttackersFn = () => [
      { attacker: one!, defender: B },
      { attacker: two!, defender: B },
      { attacker: three!, defender: C },
    ];
    toStep(game, "postcombat-main");
    expect([life(game, B), life(game, C)]).toEqual([16, 18]);
    expect(tokensNamed(game, "Treasure Token", A)).toBe(2);
  });

  const FLIP = /Flip a coin/;

  it("gives the noncreature artifacts you control the ability until your next turn, no later one", () => {
    const { game } = tableRolling("chaos", ["Kerblam! Warehouse", "Krosa"]);
    const ring = spawn(game, "Sol Ring");
    const thopter = spawn(game, "Ornithopter");
    const theirs = spawn(game, "Sol Ring", B);
    roll(game);
    const late = spawn(game, "Mind Stone");
    expect(offers(game, ring, FLIP)).toHaveLength(1);
    expect(offers(game, thopter, FLIP)).toHaveLength(0);
    expect(offers(game, late, FLIP)).toHaveLength(0);
    nextTurn(game);
    expect(offers(game, theirs, FLIP, B)).toHaveLength(0);
    // Alice still has it on bob's turn.
    game.dispatch({ type: "pass-priority", player: B });
    expect(offers(game, ring, FLIP)).toHaveLength(1);
    nextTurn(game);
    expect(offers(game, ring, FLIP)).toHaveLength(0);
  });

  it("flips a coin for the artifact sacrificed: 3 damage to any target if won, nothing if lost", () => {
    const seen = new Map<boolean, { life: number; ring: string }>();
    for (let seed = 1; seed < 500 && seen.size < 2; seed += 1) {
      const { game } = table({ seed, planarDeck: ["Kerblam! Warehouse", "Krosa"] });
      const ring = spawn(game, "Sol Ring");
      roll(game);
      if (facesRolled(game)[0] !== "chaos") continue;
      activate(game, ring, offers(game, ring, FLIP)[0]!.abilityIndex, { targets: [ref(B)] });
      const [flip] = game.eventsOfType("coin-flipped");
      seen.set(flip!.won === true, { life: life(game, B), ring: zone(game, ring) });
    }
    expect(seen.get(true)).toEqual({ life: 17, ring: "graveyard" });
    expect(seen.get(false)).toEqual({ life: 20, ring: "graveyard" });
  });
});

describe("Antarctic Research Base", () => {
  it("investigates as you planeswalk to it, and at your upkeep", () => {
    const { game } = tableRolling("planeswalker", ["Krosa", "Antarctic Research Base", "Tazeem"]);
    roll(game);
    expect(tokensNamed(game, "Clue Token", A)).toBe(1);
    expect(game.eventsOfType("investigated")).toHaveLength(1);
    nextTurn(game);
    expect([tokensNamed(game, "Clue Token", A), tokensNamed(game, "Clue Token", B)]).toEqual([1, 1]);
  });

  it("puts a +1/+1 counter for each artifact you control on your creature on chaos, a Plant from then on", () => {
    const { game, a } = tableRolling("chaos", ["Antarctic Research Base", "Krosa"]);
    // With the Clue of alice's first upkeep, two artifacts; bob's isn't counted.
    expect(tokensNamed(game, "Clue Token", A)).toBe(1);
    spawn(game, "Sol Ring");
    spawn(game, "Sol Ring", B);
    const bear = spawn(game, "Grizzly Bears");
    const elf = spawn(game, "Elvish Mystic");
    spawn(game, "Grizzly Bears", B);
    const seen = watchTargets(a, () => [bear]);
    roll(game);
    expect([...seen.offered[0]!].sort()).toEqual([bear, elf].sort());
    expect([counters(game, bear), counters(game, elf)]).toEqual([2, 0]);
    expect([...subtypes(game, bear)].sort()).toEqual(["Bear", "Plant"]);
    nextTurn(game);
    expect([...subtypes(game, bear)].sort()).toEqual(["Bear", "Plant"]);
  });
});

describe("Littjara", () => {
  it("makes a 2/2 changeling as you planeswalk to it, and at your upkeep", () => {
    const { game } = tableRolling("planeswalker", ["Krosa", "Littjara", "Tazeem"]);
    roll(game);
    const [shifter] = named(game, "Shapeshifter Token (Blue)", A);
    expect(tokensNamed(game, "Shapeshifter Token (Blue)", A)).toBe(1);
    expect(pt(game, shifter!)).toEqual({ power: 2, toughness: 2 });
    expect(keywords(game, shifter!).has("changeling")).toBe(true);
    nextTurn(game);
    expect(tokensNamed(game, "Shapeshifter Token (Blue)", B)).toBe(1);
  });

  it("puts a +1/+1 counter on each creature you control of the chosen type on chaos", () => {
    const { game, a } = tableRolling("chaos", ["Littjara", "Krosa"]);
    const bear = spawn(game, "Grizzly Bears");
    const elf = spawn(game, "Elvish Mystic");
    const theirs = spawn(game, "Grizzly Bears", B);
    const shifter = named(game, "Shapeshifter Token (Blue)", A)[0]!;
    a.chooseCreatureTypeFn = () => "Bear";
    roll(game);
    expect([bear, shifter, elf, theirs].map((id) => counters(game, id))).toEqual([1, 1, 0, 0]);
  });
});

describe("Riptide Island", () => {
  it("makes two 1/1 Slivers as you planeswalk to it, and at your upkeep", () => {
    const { game } = tableRolling("planeswalker", ["Tazeem", "Riptide Island", "Krosa"]);
    roll(game);
    expect(tokensNamed(game, "Sliver Token", A)).toBe(2);
    expect(pt(game, named(game, "Sliver Token", A)[0]!)).toEqual({ power: 1, toughness: 1 });
    nextTurn(game);
    expect([tokensNamed(game, "Sliver Token", A), tokensNamed(game, "Sliver Token", B)]).toEqual([2, 2]);
  });

  it("gives your Slivers haste and +X/+X for the turn on chaos, X the Slivers you control", () => {
    const { game } = tableRolling("chaos", ["Riptide Island", "Tazeem"]);
    // Two tokens from alice's first upkeep and a changeling: three.
    const changeling = spawn(game, "Woodland Changeling");
    const bear = spawn(game, "Grizzly Bears");
    const theirs = spawn(game, "Woodland Changeling", B);
    roll(game);
    const tokens = named(game, "Sliver Token", A);
    for (const id of tokens) expect(pt(game, id)).toEqual({ power: 4, toughness: 4 });
    expect(pt(game, changeling)).toEqual({ power: 5, toughness: 5 });
    for (const id of [...tokens, changeling]) expect(keywords(game, id).has("haste")).toBe(true);
    expect([pt(game, bear), pt(game, theirs)]).toEqual([{ power: 2, toughness: 2 }, { power: 2, toughness: 2 }]);
    expect(keywords(game, theirs).has("haste")).toBe(false);
    nextTurn(game);
    expect(pt(game, changeling)).toEqual({ power: 2, toughness: 2 });
    expect(keywords(game, changeling).has("haste")).toBe(false);
  });
});

describe("Li'l Giri Saves the Day", () => {
  const SAVES = "Li'l Giri Saves the Day";
  const guarded = (game: Game, id: ObjectId): boolean[] =>
    (["hexproof", "indestructible"] as const).map((k) => keywords(game, id).has(k));

  it("makes Li'l Giri as you planeswalk to it, safe while you're the one the plane speaks to", () => {
    const { game } = tableRolling("planeswalker", ["Krosa", SAVES, "Tazeem"]);
    roll(game);
    expect(faceUp(game)).toBe(SAVES);
    const [giri] = named(game, "Li'l Giri", A);
    expect(tokensNamed(game, "Li'l Giri")).toBe(1);
    expect(pt(game, giri!)).toEqual({ power: 1, toughness: 1 });
    expect([...types(game, giri!)].sort()).toEqual(["artifact", "creature"]);
    expect([...subtypes(game, giri!)].sort()).toEqual(["Food", "Warrior"]);
    expect([...supertypes(game, giri!)]).toEqual(["legendary"]);
    // It has what its text lists alone: no "{2}, {T}, Sacrifice" (111.9).
    lands(game, "Wastes", 2);
    expect(offers(game, giri!, /./)).toHaveLength(0);
    expect(guarded(game, giri!)).toEqual([true, true]);
    destroy(game, giri!, A);
    expect(tokensNamed(game, "Li'l Giri", A)).toBe(1);
    // On bob's turn "you" is bob (311.5), so alice's is as it is.
    nextTurn(game);
    expect(guarded(game, giri!)).toEqual([false, false]);
    nextTurn(game);
    expect(guarded(game, giri!)).toEqual([true, true]);
  });

  it("guards your legendary Food tokens alone, until you planeswalk away", () => {
    const { game } = tableRolling("planeswalker", [SAVES, "Krosa"]);
    // Neither a Food token that isn't legendary nor a legendary Food that isn't a token.
    game.debugApplyEffect(A, { kind: "create-token", token: "Food Token", count: 1 });
    const ginger = spawn(game, "Syr Ginger, the Meal Ender");
    game.debugApplyEffect(A, { kind: "create-token", token: "Li'l Giri", count: 1 });
    game.debugApplyEffect(B, { kind: "create-token", token: "Li'l Giri", count: 1 });
    const guardedNow = (): boolean[][] =>
      [
        named(game, "Li'l Giri", A)[0]!,
        named(game, "Li'l Giri", B)[0]!,
        named(game, "Food Token", A)[0]!,
        ginger,
      ].map((id) => guarded(game, id));
    expect(guardedNow()).toEqual([[true, true], [false, false], [false, false], [false, false]]);
    roll(game);
    expect(faceUp(game)).toBe("Krosa");
    expect(guardedNow()).toEqual([[false, false], [false, false], [false, false], [false, false]]);
  });

  it("puts a counter for each time you've rolled the planar die this turn on chaos, blanks and all", () => {
    const { game, a } = tableRolling(["blank", "chaos"], [SAVES, "Krosa"]);
    lands(game, "Wastes", 1);
    const ginger = spawn(game, "Syr Ginger, the Meal Ender");
    const traxos = spawn(game, "Traxos, Scourge of Kroog");
    // Neither a legendary creature that isn't an artifact nor bob's.
    spawn(game, "Isamaru, Hound of Konda");
    spawn(game, "Syr Ginger, the Meal Ender", B);
    const seen = watchTargets(a, () => [ginger]);
    roll(game);
    expect(seen.asked).toBe(0);
    roll(game);
    expect([...seen.offered[0]!].sort()).toEqual([ginger, traxos].sort());
    expect([counters(game, ginger), counters(game, traxos)]).toEqual([2, 0]);
  });

  it("counts a roll an effect had you make, and neither last turn's nor another player's", () => {
    // Bob rolls on his turn, then alice has Fractured Powerstone roll on hers.
    let found: Game | undefined;
    for (let seed = 1; seed < 500 && found === undefined; seed += 1) {
      const { game } = table({ seed, planarDeck: [SAVES, "Krosa"] });
      const stone = spawn(game, "Fractured Powerstone");
      spawn(game, "Traxos, Scourge of Kroog");
      roll(game);
      nextTurn(game);
      game.dispatch({ type: "roll-planar-die", player: B });
      settle(game);
      nextTurn(game);
      activate(game, stone, 1);
      settle(game);
      roll(game);
      if (facesRolled(game).join() === "blank,blank,blank,chaos") found = game;
    }
    // Two this turn: the Powerstone's, and the roll that brought chaos.
    expect(counters(found!, named(found!, "Traxos, Scourge of Kroog", A)[0]!)).toBe(2);
  });
});

describe("We Hope You Like Squirrels", () => {
  const squirrels = (game: Game): number[] => [A, B, C].map((p) => tokensNamed(game, "Squirrel Token", p));

  it("gives each player a Squirrel at their own upkeep", () => {
    const { game } = table({ players: 3, planarDeck: ["We Hope You Like Squirrels", "Krosa"] });
    expect(squirrels(game)).toEqual([1, 0, 0]);
    nextTurn(game);
    expect(squirrels(game)).toEqual([1, 1, 0]);
    nextTurn(game);
    expect(squirrels(game)).toEqual([1, 1, 1]);
  });

  it("gives whoever casts a spell a Squirrel, on anyone's turn", () => {
    const { game } = table({ players: 3, planarDeck: ["We Hope You Like Squirrels", "Krosa"] });
    lands(game, "Forest", 2);
    cast(game, toHand(game, "Grizzly Bears"));
    expect(squirrels(game)).toEqual([2, 0, 0]);
    lands(game, "Island", 1, C);
    const opt = toHand(game, "Opt", C);
    game.dispatch({ type: "pass-priority", player: A });
    game.dispatch({ type: "pass-priority", player: B });
    cast(game, opt, { player: C });
    expect(squirrels(game)).toEqual([2, 0, 1]);
  });

  it("puts a +1/+1 counter on each Squirrel you control on chaos", () => {
    const { game } = tableRolling("chaos", ["We Hope You Like Squirrels", "Krosa"]);
    game.debugApplyEffect(B, { kind: "create-token", token: "Squirrel Token", count: 1 });
    const changeling = spawn(game, "Woodland Changeling");
    const bear = spawn(game, "Grizzly Bears");
    const mine = named(game, "Squirrel Token", A)[0]!;
    const theirs = named(game, "Squirrel Token", B)[0]!;
    roll(game);
    expect([mine, changeling, bear, theirs].map((id) => counters(game, id))).toEqual([1, 1, 0, 0]);
    expect(pt(game, mine)).toEqual({ power: 2, toughness: 2 });
  });
});

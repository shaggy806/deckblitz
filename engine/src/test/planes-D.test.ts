/**
 * Planes that give spells something, or do something to them (Planechase, rule
 * 901). Each chaos ability is reached by rolling the planar die, each "every
 * player's spells" by a player who isn't the planar controller too.
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { ScriptedController } from "../controller.js";
import type { Game } from "../game.js";
import { goadersOf } from "../goad.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { PlanarFace } from "../random-results.js";
import type { TargetRef } from "../target.js";
import {
  A,
  B,
  C,
  activate,
  attack,
  cast,
  controller,
  counters,
  enter,
  graveyard,
  hand,
  lands,
  life,
  named,
  nextTurn,
  pickFromZone,
  pickModes,
  pickPermanents,
  pickTargets,
  pt,
  quiet,
  ref,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  toLibrary,
  toStep,
  tokensNamed,
  types,
  watchTargets,
  zone,
  type Table,
} from "./harness.js";

type TableOptions = NonNullable<Parameters<typeof table>[0]>;
type CastNowOffer = Extract<LegalAction, { kind: "cast-now" }>;

const faceUp = (game: Game): string[] =>
  (game.state.planechase?.faceUp ?? []).map(({ object }) => game.state.objects[object].cardName);

const lastFace = (game: Game): PlanarFace | undefined =>
  game.eventsOfType("dice-rolled").reduce<PlanarFace | undefined>((last, e) => e.planar ?? last, undefined);

const roll = (game: Game, player: PlayerId = A): void => {
  game.dispatch({ type: "roll-planar-die", player });
};

/** A Planechase table on alice's turn 1 whose first roll comes up `face`: the
 * seed is searched for, as `planes.test.ts` does. */
function rolling(face: PlanarFace, planarDeck: readonly string[], opts: TableOptions = {}): Table {
  for (let seed = 1; seed < 200; seed += 1) {
    const probe = table({ ...opts, seed, planarDeck });
    roll(probe.game);
    if (lastFace(probe.game) === face) return table({ ...opts, seed, planarDeck });
  }
  throw new Error(`no seed under 200 rolls ${face}`);
}

/** The seat casts the card it's offered as something resolves, at `target`,
 * recording what it was offered. */
function castsOffered(seat: ScriptedController, target?: PlayerId | ObjectId): { offers: CastNowOffer[] } {
  const seen: { offers: CastNowOffer[] } = { offers: [] };
  seat.chooseCastNowFn = (_view, offer) => {
    seen.offers.push(offer);
    const way = offer.casts[0];
    if (way === undefined) return null;
    return {
      type: "cast-spell",
      player: seat.playerId,
      card: way.card,
      targets: target === undefined ? [] : [ref(target)],
      via: "effect",
      ...(offer.free ? { free: true } : {}),
    };
  };
  return seen;
}

const copiesOnStack = (game: Game, player: PlayerId): ObjectId[] =>
  game.state.zones.shared.stack.filter((id) => game.state.objects[id].isCopy === true && game.state.objects[id].controller === player);

describe("Izzet Steam Maze", () => {
  it("copies each instant and sorcery for whoever cast it, with new targets of their choosing", () => {
    const { game, b } = table({ planarDeck: ["Izzet Steam Maze", "Krosa"] });
    const angel = spawn(game, "Serra Angel");
    lands(game, "Mountain", 1, B);
    pickTargets(b, angel);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, toHand(game, "Lightning Bolt", B), { player: B, targets: [ref(A)] });
    // Bob's copy at the Angel, his Bolt at Alice, and no copy of the copy.
    expect(life(game, A)).toBe(17);
    expect(game.state.objects[angel].damageMarked).toBe(3);
    expect(life(game, B)).toBe(20);
  });

  it("copies nothing for a creature spell", () => {
    const { game } = table({ planarDeck: ["Izzet Steam Maze", "Krosa"] });
    lands(game, "Forest", 2);
    cast(game, toHand(game, "Grizzly Bears"), { settle: false });
    expect(game.state.zones.shared.stack).toHaveLength(1);
  });

  it("on chaos, makes the roller's instants and sorceries cost {3} less for the turn", () => {
    const { game } = rolling("chaos", ["Izzet Steam Maze", "Krosa"]);
    roll(game);
    settle(game);
    const offered = (card: ObjectId, player: PlayerId = A): boolean =>
      game.legalActions(player).some((x) => x.kind === "cast-spell" && x.card === card);
    lands(game, "Island", 1);
    lands(game, "Island", 1, B);
    const mine = toHand(game, "Opportunity");
    const four = toHand(game, "Concentrate");
    const giant = toHand(game, "Hill Giant");
    // {4}{U}{U} is {1}{U}{U}, out of reach of one Island; {2}{U}{U} is {U}{U}.
    expect(offered(mine)).toBe(false);
    expect(offered(four)).toBe(false);
    lands(game, "Island", 1);
    expect(offered(four)).toBe(true);
    lands(game, "Island", 1);
    expect(offered(mine)).toBe(true);
    // A creature spell costs what it did: three lands are no {3}{R}.
    expect(offered(giant)).toBe(false);
    // Bob's cost what they cost.
    const theirs = toHand(game, "Think Twice", B);
    game.dispatch({ type: "pass-priority", player: A });
    expect(offered(theirs, B)).toBe(false);
    toStep(game, "precombat-main", B);
    toStep(game, "precombat-main", A);
    expect(offered(mine)).toBe(false);
  });
});

describe("Mirrored Depths", () => {
  it("has whoever casts a spell flip a coin, and counters it on a lost flip", () => {
    const seen = new Set<boolean>();
    for (let seed = 1; seed < 40 && seen.size < 2; seed += 1) {
      const { game } = table({ seed, planarDeck: ["Mirrored Depths", "Krosa"] });
      lands(game, "Mountain", 1, B);
      game.dispatch({ type: "pass-priority", player: A });
      const bolt = toHand(game, "Lightning Bolt", B);
      cast(game, bolt, { player: B, targets: [ref(A)] });
      const [flip] = game.eventsOfType("coin-flipped");
      expect(flip.player).toBe(B);
      expect(life(game, A)).toBe(flip.won === true ? 17 : 20);
      expect(zone(game, bolt)).toBe("graveyard");
      seen.add(flip.won === true);
    }
    expect(seen.size).toBe(2);
  });

  it("on chaos, lets the roller cast the top card of the target player's library free", () => {
    const { game, a } = rolling("chaos", ["Mirrored Depths", "Krosa"]);
    const bears = toLibrary(game, "Grizzly Bears", B);
    pickTargets(a, B);
    const offers = castsOffered(a);
    roll(game);
    settle(game);
    expect(offers.offers).toHaveLength(1);
    expect(offers.offers[0].cards).toEqual([bears]);
    // The cast flips the coin too: a win and Alice has Bob's Bears, a loss and
    // they're in his graveyard.
    const [flip] = game.eventsOfType("coin-flipped");
    expect(flip.player).toBe(A);
    if (flip.won === true) expect([zone(game, bears), controller(game, bears)]).toEqual(["battlefield", A]);
    else expect(graveyard(game, B)).toContain(bears);
  });

  it("offers no land, and leaves a card not cast on top of the library", () => {
    const land = rolling("chaos", ["Mirrored Depths", "Krosa"]);
    const forest = toLibrary(land.game, "Forest", B);
    pickTargets(land.a, B);
    const offers = castsOffered(land.a);
    roll(land.game);
    settle(land.game);
    expect(offers.offers.flatMap((o) => o.casts)).toEqual([]);
    expect(zone(land.game, forest)).toBe("library");

    const declined = rolling("chaos", ["Mirrored Depths", "Krosa"]);
    const bears = toLibrary(declined.game, "Grizzly Bears", B);
    pickTargets(declined.a, B);
    declined.a.chooseCastNowFn = () => null;
    roll(declined.game);
    settle(declined.game);
    expect(declined.game.state.zones.perPlayer[B].library[0]).toBe(bears);
  });
});

describe("Quicksilver Sea", () => {
  it("scries 4 on planeswalking there and at the beginning of each planar controller's upkeep", () => {
    const { game, a, b } = rolling("planeswalker", ["Krosa", "Quicksilver Sea"]);
    const scries: [PlayerId, number][] = [];
    a.chooseScryFn = (_view, cards) => {
      scries.push([A, cards.length]);
      return [];
    };
    b.chooseScryFn = (_view, cards) => {
      scries.push([B, cards.length]);
      return [];
    };
    roll(game);
    settle(game);
    expect(faceUp(game)).toEqual(["Quicksilver Sea"]);
    expect(scries).toEqual([[A, 4]]);
    nextTurn(game);
    expect(scries).toEqual([
      [A, 4],
      [B, 4],
    ]);
  });

  it("on chaos, casts the revealed spell without paying its mana cost", () => {
    const { game, a } = rolling("chaos", ["Quicksilver Sea", "Krosa"]);
    const angel = toLibrary(game, "Serra Angel");
    castsOffered(a);
    roll(game);
    settle(game);
    expect(zone(game, angel)).toBe("battlefield");
  });

  it("on chaos, plays a revealed land only with a land play left, and leaves a card not played on top", () => {
    for (const landPlays of [1, 0]) {
      const { game, a } = rolling("chaos", ["Quicksilver Sea", "Krosa"]);
      game.state.rules.maxLandsPerTurn = landPlays;
      const forest = toLibrary(game, "Forest");
      a.chooseCastNowFn = (_view, offer) =>
        offer.lands?.some((land) => land.card === forest) === true ? { type: "play-land", player: A, card: forest } : null;
      roll(game);
      settle(game);
      expect(zone(game, forest)).toBe(landPlays === 1 ? "battlefield" : "library");
      if (landPlays === 0) expect(game.state.zones.perPlayer[A].library[0]).toBe(forest);
    }
  });
});

describe("TARDIS Bay", () => {
  /** Alice's library with `top` on it, and mana for anything here. */
  const board = (): Table => {
    const t = table({ planarDeck: ["TARDIS Bay", "Krosa"] });
    lands(t.game, "Forest", 9);
    lands(t.game, "Mountain", 3);
    return t;
  };

  it("gives cascade to the first spell of mana value 2 or greater, a cheaper one before it not counting", () => {
    const { game, a } = board();
    const offers = castsOffered(a);
    const elves = toLibrary(game, "Llanowar Elves");
    cast(game, toHand(game, "Llanowar Elves"));
    expect(offers.offers).toHaveLength(0);
    expect(zone(game, elves)).toBe("library");
    cast(game, toHand(game, "Grizzly Bears"));
    expect(offers.offers).toHaveLength(1);
    expect(zone(game, elves)).toBe("battlefield");
    // The second such spell has none.
    const next = toLibrary(game, "Llanowar Elves");
    cast(game, toHand(game, "Grizzly Bears"));
    expect(offers.offers).toHaveLength(1);
    expect(zone(game, next)).toBe("library");
  });

  it("gives it only on the caster's own turn", () => {
    const { game, a, b } = board();
    lands(game, "Mountain", 3, B);
    const mine = castsOffered(a, B);
    const theirs = castsOffered(b, A);
    toLibrary(game, "Shock", B);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, toHand(game, "Searing Spear", B), { player: B, targets: [ref(A)] });
    expect(theirs.offers).toHaveLength(0);
    expect(life(game, A)).toBe(17);
    // Bob's turn: he is the planar controller, and Alice isn't.
    toStep(game, "precombat-main", B);
    toLibrary(game, "Shock", A);
    toLibrary(game, "Shock", B);
    game.dispatch({ type: "pass-priority", player: B });
    cast(game, toHand(game, "Searing Spear"), { targets: [ref(B)] });
    expect(mine.offers).toHaveLength(0);
    cast(game, toHand(game, "Searing Spear", B), { player: B, targets: [ref(A)] });
    expect(theirs.offers).toHaveLength(1);
    expect(life(game, A)).toBe(17 - 2 - 3);
  });

  it("gives nothing once the plane is face down", () => {
    const { game, a } = board();
    const offers = castsOffered(a);
    toLibrary(game, "Llanowar Elves");
    game.debugApplyEffect(A, { kind: "planeswalk" });
    cast(game, toHand(game, "Grizzly Bears"));
    expect(offers.offers).toHaveLength(0);
  });

  it("on chaos, takes the target artifact for good and planeswalks", () => {
    const { game, a } = rolling("chaos", ["TARDIS Bay", "Krosa"]);
    const ring = spawn(game, "Sol Ring", B);
    pickTargets(a, ring);
    roll(game);
    settle(game);
    expect(controller(game, ring)).toBe(A);
    expect(faceUp(game)).toEqual(["Krosa"]);
    nextTurn(game);
    expect(controller(game, ring)).toBe(A);
  });

  it("stays put with no artifact to target, or when the one it targeted has gone", () => {
    const none = rolling("chaos", ["TARDIS Bay", "Krosa"]);
    roll(none.game);
    settle(none.game);
    expect(faceUp(none.game)).toEqual(["TARDIS Bay"]);

    const { game, a } = rolling("chaos", ["TARDIS Bay", "Krosa"]);
    const ring = spawn(game, "Sol Ring", B);
    const spare = spawn(game, "Sol Ring", B);
    pickTargets(a, ring);
    lands(game, "Mountain", 2);
    roll(game);
    game.advanceUntil((s) => s.zones.shared.stack.length === 1 && s.priority.holder === A && s.awaiting === null);
    cast(game, toHand(game, "Smash to Smithereens"), { targets: [ref(ring)] });
    expect(zone(game, ring)).toBe("graveyard");
    expect(controller(game, spare)).toBe(B);
    expect(faceUp(game)).toEqual(["TARDIS Bay"]);
  });
});

describe("Strixhaven", () => {
  it("lets whoever casts an instant or sorcery copy it, and an opponent of theirs copy it too", () => {
    const { game, b, c } = table({ players: 3, planarDeck: ["Strixhaven", "Krosa"] });
    lands(game, "Mountain", 1, B);
    b.chooseModesFn = (_view, min) => (min === 0 ? [0] : [1]);
    // His copy at Carol, hers at Alice; the Bolt itself at Alice.
    pickTargets(b, C);
    pickTargets(c, A);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, toHand(game, "Lightning Bolt", B), { player: B, targets: [ref(A)], settle: false });
    let most = 0;
    let chooser: PlayerId | undefined;
    while (!quiet(game.state)) {
      for (const p of [A, B, C]) {
        const n = copiesOnStack(game, p).length;
        if (n > 0 && p !== B) chooser = p;
        most = Math.max(most, copiesOnStack(game, A).length + copiesOnStack(game, B).length + copiesOnStack(game, C).length);
      }
      const before = game.state.eventLog.length;
      game.advanceUntil((s) => s.eventLog.length > before || quiet(s));
    }
    expect(most).toBe(2);
    expect(chooser).toBeDefined();
    expect(life(game, A) + life(game, B) + life(game, C)).toBe(60 - 9);
  });

  it("copies nothing when its caster declines, and nothing at all for a creature spell", () => {
    const { game, a } = table({ players: 3, planarDeck: ["Strixhaven", "Krosa"] });
    lands(game, "Mountain", 1);
    lands(game, "Forest", 2);
    pickModes(a);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(B)] });
    expect([life(game, B), life(game, C)]).toEqual([17, 20]);
    cast(game, toHand(game, "Grizzly Bears"), { settle: false });
    expect(game.state.zones.shared.stack).toHaveLength(1);
    settle(game);
    // Nor for a Bolt cast after the plane is turned face down.
    game.debugApplyEffect(A, { kind: "planeswalk" });
    lands(game, "Mountain", 1);
    pickModes(a, 0);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(B)] });
    expect([life(game, B), life(game, C)]).toEqual([14, 20]);
  });

  it("on chaos, returns an instant or sorcery card from any graveyard to its owner's hand, or none", () => {
    const { game, a } = rolling("chaos", ["Strixhaven", "Krosa"]);
    const bolt = toGraveyard(game, "Lightning Bolt", B);
    const bears = toGraveyard(game, "Grizzly Bears", B);
    const seen = watchTargets(a, () => [bolt]);
    roll(game);
    settle(game);
    expect(seen.offered[0]).toContain(bolt);
    expect(seen.offered[0]).not.toContain(bears);
    expect(hand(game, B)).toContain(bolt);

    const none = rolling("chaos", ["Strixhaven", "Krosa"]);
    const stays = toGraveyard(none.game, "Lightning Bolt", B);
    pickTargets(none.a, null);
    roll(none.game);
    settle(none.game);
    expect(zone(none.game, stays)).toBe("graveyard");
  });
});

describe("Trail of the Mage-Rings", () => {
  it("rebounds every player's instants and sorceries cast from hand, on their own next upkeep, wherever the game is by then", () => {
    const { game, b } = rolling("planeswalker", ["Trail of the Mage-Rings", "Krosa"]);
    lands(game, "Mountain", 1, B);
    const bolt = toHand(game, "Lightning Bolt", B);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, bolt, { player: B, targets: [ref(A)] });
    expect(life(game, A)).toBe(17);
    expect(zone(game, bolt)).toBe("exile");
    roll(game);
    settle(game);
    expect(faceUp(game)).toEqual(["Krosa"]);
    const offers = castsOffered(b, A);
    nextTurn(game);
    expect(offers.offers).toHaveLength(1);
    expect(life(game, A)).toBe(14);
    // Cast from exile, it goes to the graveyard for good.
    expect(zone(game, bolt)).toBe("graveyard");
    // And one cast now, with the Trail face down, has no rebound.
    lands(game, "Mountain", 1, B);
    toStep(game, "precombat-main", B);
    const later = toHand(game, "Lightning Bolt", B);
    cast(game, later, { player: B, targets: [ref(A)] });
    expect(zone(game, later)).toBe("graveyard");
  });

  it("leaves a creature spell alone, and one cast from a graveyard", () => {
    const { game, a } = table({ planarDeck: ["Trail of the Mage-Rings", "Krosa"] });
    lands(game, "Island", 3);
    lands(game, "Forest", 2);
    const twice = toGraveyard(game, "Think Twice");
    const bears = toHand(game, "Grizzly Bears");
    cast(game, twice, { via: "flashback" });
    cast(game, bears);
    expect(zone(game, twice)).toBe("exile");
    expect(zone(game, bears)).toBe("battlefield");
    const offers = castsOffered(a);
    nextTurn(game);
    nextTurn(game);
    toStep(game, "precombat-main", A);
    expect(offers.offers).toEqual([]);
    expect(zone(game, twice)).toBe("exile");
  });

  it("on chaos, may search for an instant or sorcery card", () => {
    const { game, a } = rolling("chaos", ["Trail of the Mage-Rings", "Krosa"]);
    const bolt = toLibrary(game, "Lightning Bolt");
    const bears = toLibrary(game, "Grizzly Bears");
    pickModes(a, 0);
    const seen = pickFromZone(a, bolt);
    roll(game);
    settle(game);
    expect(seen.offered).toEqual([bolt]);
    expect(zone(game, bears)).toBe("library");
    expect(hand(game)).toContain(bolt);

    const no = rolling("chaos", ["Trail of the Mage-Rings", "Krosa"]);
    toLibrary(no.game, "Lightning Bolt");
    const order = [...no.game.state.zones.perPlayer[A].library];
    pickModes(no.a);
    roll(no.game);
    settle(no.game);
    // Declined, nothing is searched and nothing shuffled.
    expect(no.game.state.zones.perPlayer[A].library).toEqual(order);
  });
});

describe("Lake Silencio", () => {
  it("gives every player's spells split second: no spell or ability in response, mana abilities still", () => {
    const { game } = table({ planarDeck: ["Lake Silencio", "Krosa"] });
    lands(game, "Mountain", 2);
    lands(game, "Island", 3, B);
    const mox = spawn(game, "Rod of Ruin", B);
    const counter = toHand(game, "Counterspell", B);
    const cantrip = toHand(game, "Think Twice");
    lands(game, "Island", 2);
    const offered = (player: PlayerId, id: ObjectId): boolean =>
      game
        .legalActions(player)
        .some((x) => (x.kind === "cast-spell" && x.card === id) || (x.kind === "activate-ability" && x.source === id));
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(B)], settle: false });
    expect(offered(A, cantrip)).toBe(false);
    game.dispatch({ type: "pass-priority", player: A });
    expect(offered(B, counter)).toBe(false);
    expect(offered(B, mox)).toBe(false);
    settle(game);
    expect(life(game, B)).toBe(17);
    // Bob's own spell on Alice's turn has it too.
    lands(game, "Mountain", 1, B);
    game.dispatch({ type: "pass-priority", player: A });
    expect(offered(B, mox)).toBe(true);
    cast(game, toHand(game, "Lightning Bolt", B), { player: B, targets: [ref(A)], settle: false });
    game.dispatch({ type: "pass-priority", player: B });
    expect(game.state.priority.holder).toBe(A);
    expect(offered(A, cantrip)).toBe(false);
  });

  it("takes split second with it when the game planeswalks away (its ruling)", () => {
    const { game } = table({ planarDeck: ["Lake Silencio", "Krosa"] });
    lands(game, "Mountain", 1);
    lands(game, "Island", 2);
    const cantrip = toHand(game, "Think Twice");
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(B)], settle: false });
    const can = (): boolean => game.legalActions(A).some((x) => x.kind === "cast-spell" && x.card === cantrip);
    expect(can()).toBe(false);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    expect(faceUp(game)).toEqual(["Krosa"]);
    expect(can()).toBe(true);
  });

  it("on chaos, deals 6 to an opponent's creature and exiles it if it would die this turn", () => {
    const { game, a } = rolling("chaos", ["Lake Silencio", "Krosa"]);
    const angel = spawn(game, "Serra Angel", B);
    const giant = spawn(game, "Hill Giant", B);
    spawn(game, "Grizzly Bears");
    const seen = watchTargets(a, () => [angel]);
    roll(game);
    settle(game);
    // Never Alice's own Bears.
    expect(seen.offered[0]).toEqual([angel, giant]);
    expect(zone(game, angel)).toBe("exile");
    expect(zone(game, giant)).toBe("battlefield");

    // Surviving the damage, it's still exiled when it would die later that turn.
    const late = rolling("chaos", ["Lake Silencio", "Krosa"]);
    const wurm = spawn(late.game, "Colossal Dreadmaw", B);
    late.game.debugApplyEffect(B, { kind: "modify-pt", target: 0, power: 0, toughness: 3, duration: "end-of-turn" }, [ref(wurm)]);
    pickTargets(late.a, wurm);
    roll(late.game);
    settle(late.game);
    expect(zone(late.game, wurm)).toBe("battlefield");
    lands(late.game, "Mountain", 1);
    cast(late.game, toHand(late.game, "Lightning Bolt"), { targets: [ref(wurm)] });
    expect(zone(late.game, wurm)).toBe("exile");
  });
});

const colorsOf = (game: Game, id: ObjectId): string[] => [...game.characteristics(id).colors].sort();

const canCast = (game: Game, card: ObjectId, player: PlayerId = A): boolean =>
  game.legalActions(player).some((x) => x.kind === "cast-spell" && x.card === card);

describe("Mycosynthwave", () => {
  it("makes every permanent an artifact, everything colourless and all mana any colour, until it's face down", () => {
    const { game } = table({ planarDeck: ["Mycosynthwave", "Krosa"] });
    const bears = spawn(game, "Grizzly Bears", B);
    const forest = spawn(game, "Forest", B);
    const inHand = toHand(game, "Lightning Bolt", B);
    const buried = toGraveyard(game, "Serra Angel", B);
    const cantrip = toHand(game, "Shock");
    lands(game, "Forest", 1);
    expect([...types(game, bears)].sort()).toEqual(["artifact", "creature"]);
    expect([...types(game, forest)].sort()).toEqual(["artifact", "land"]);
    // Off the battlefield a card keeps its types and loses its colour.
    expect([...types(game, inHand)]).toEqual(["instant"]);
    for (const id of [bears, inHand, buried]) expect(colorsOf(game, id)).toEqual([]);
    // Green mana pays for a red spell, for Bob too, who isn't the planar controller.
    game.dispatch({ type: "pass-priority", player: A });
    expect(canCast(game, inHand, B)).toBe(true);
    cast(game, inHand, { player: B, targets: [ref(A)], settle: false });
    expect(colorsOf(game, inHand)).toEqual([]);
    settle(game);
    expect(life(game, A)).toBe(17);

    game.debugApplyEffect(A, { kind: "planeswalk" });
    expect([...types(game, bears)]).toEqual(["creature"]);
    expect([bears, buried, inHand].map((id) => colorsOf(game, id))).toEqual([["G"], ["W"], ["R"]]);
    expect(canCast(game, cantrip)).toBe(false);
  });

  it("pays no {C} with coloured mana (rule 609.4b), and lives beside a Blood Moon", () => {
    const { game } = table({ planarDeck: ["Mycosynthwave", "Krosa"] });
    lands(game, "Forest", 4);
    const seer = toHand(game, "Thought-Knot Seer");
    expect(canCast(game, seer)).toBe(false);
    lands(game, "Wastes", 1);
    expect(canCast(game, seer)).toBe(true);
    const tomb = spawn(game, "Ancient Tomb", B);
    spawn(game, "Blood Moon", B);
    expect(game.characteristics(tomb).subtypes).toContain("Mountain");
    expect([...types(game, tomb)].sort()).toEqual(["artifact", "land"]);
  });

  it("on chaos, gives the roller's next spell alone affinity for artifacts", () => {
    const { game } = rolling("chaos", ["Mycosynthwave", "Krosa"]);
    spawn(game, "Grizzly Bears");
    spawn(game, "Grizzly Bears");
    lands(game, "Mountain", 2);
    const giant = toHand(game, "Hill Giant");
    const second = toHand(game, "Hill Giant");
    const theirs = toHand(game, "Hill Giant", B);
    expect(canCast(game, giant)).toBe(false);
    roll(game);
    settle(game);
    // Four artifacts: {3}{R} is {R}.
    expect(canCast(game, giant)).toBe(true);
    cast(game, giant);
    expect(zone(game, giant)).toBe("battlefield");
    expect(canCast(game, second)).toBe(false);
    expect(game.legalActions(B).some((x) => x.kind === "cast-spell" && x.card === theirs)).toBe(false);
  });
});

describe("Glimmervoid Basin", () => {
  /** The seat orders its copies in the order offered, recording each offer. */
  const orders = (seat: ScriptedController): TargetRef[][] => {
    const offers: TargetRef[][] = [];
    seat.choosePermanentOrPlayerFn = (_view, offer) => {
      offers.push([...offer.eligible]);
      return offer.eligible[0];
    };
    return offers;
  };

  it("copies a Bolt for its caster at each other permanent and player it could target", () => {
    const { game, b } = table({ planarDeck: ["Glimmervoid Basin", "Krosa"] });
    const mine = spawn(game, "Serra Angel");
    const theirs = spawn(game, "Serra Angel", B);
    lands(game, "Mountain", 1, B);
    toGraveyard(game, "Grizzly Bears", B);
    const offers = orders(b);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, toHand(game, "Lightning Bolt", B), { player: B, targets: [ref(A)] });
    // Alice is the one it targets; no land, and no card in a graveyard.
    expect(offers[0]).toHaveLength(3);
    expect(offers[0]).toEqual(expect.arrayContaining([ref(mine), ref(theirs), ref(B)]));
    expect([life(game, A), life(game, B)]).toEqual([17, 17]);
    expect([mine, theirs].map((id) => game.state.objects[id].damageMarked)).toEqual([3, 3]);
  });

  it("copies a counterspell for each other spell, itself left out (rule 115.5)", () => {
    const { game, b } = table({ planarDeck: ["Glimmervoid Basin", "Krosa"] });
    lands(game, "Forest", 6);
    lands(game, "Island", 2, B);
    const bears = [1, 2, 3].map(() => toHand(game, "Ashcoat Bear"));
    for (const bear of bears) cast(game, bear, { settle: false });
    game.dispatch({ type: "pass-priority", player: A });
    const offers = orders(b);
    const counter = toHand(game, "Counterspell", B);
    cast(game, counter, { player: B, targets: [ref(bears[2])] });
    expect(offers).toEqual([[ref(bears[0]), ref(bears[1])]]);
    expect(bears.map((id) => zone(game, id))).toEqual(["graveyard", "graveyard", "graveyard"]);
    expect(zone(game, counter)).toBe("graveyard");
  });

  it("copies a Regrowth for each other card in its caster's graveyard, and a Pull from Eternity for each in exile", () => {
    const { game, a } = table({ planarDeck: ["Glimmervoid Basin", "Krosa"] });
    lands(game, "Forest", 2);
    const cards = ["Grizzly Bears", "Hill Giant", "Serra Angel"].map((name) => toGraveyard(game, name));
    const theirs = toGraveyard(game, "Shock", B);
    const offers = orders(a);
    cast(game, toHand(game, "Regrowth"), { targets: [ref(cards[0])] });
    expect(offers).toEqual([[ref(cards[1]), ref(cards[2])]]);
    expect(cards.map((id) => zone(game, id))).toEqual(["hand", "hand", "hand"]);
    expect(zone(game, theirs)).toBe("graveyard");

    lands(game, "Plains", 1);
    const exiled = [A, B, B].map((player) => toGraveyard(game, "Llanowar Elves", player));
    for (const id of exiled) game.debugApplyEffect(A, { kind: "exile", target: 0 }, [ref(id)]);
    cast(game, toHand(game, "Pull from Eternity"), { targets: [ref(exiled[0])] });
    expect(exiled.map((id) => zone(game, id))).toEqual(["graveyard", "graveyard", "graveyard"]);
  });

  it("copies nothing for two targets, one target chosen twice, or none (its rulings, rule 115.9a)", () => {
    const { game } = table({ planarDeck: ["Glimmervoid Basin", "Krosa"] });
    const bears = spawn(game, "Grizzly Bears");
    const giant = spawn(game, "Hill Giant");
    lands(game, "Forest", 1);
    lands(game, "Plains", 1);
    lands(game, "Island", 3);
    cast(game, toHand(game, "Seeds of Strength"), { targets: [ref(bears), ref(bears), ref(bears)], settle: false });
    expect(game.state.zones.shared.stack).toHaveLength(1);
    settle(game);
    expect([pt(game, bears).power, pt(game, giant).power]).toEqual([5, 3]);
    cast(game, toHand(game, "Divination"), { settle: false });
    expect(game.state.zones.shared.stack).toHaveLength(1);
  });

  it("copies nothing once the plane is face down", () => {
    const { game } = table({ planarDeck: ["Glimmervoid Basin", "Krosa"] });
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Mountain", 1);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    cast(game, toHand(game, "Shock"), { targets: [ref(B)] });
    expect([life(game, B), life(game, A), zone(game, bears)]).toEqual([18, 20, "battlefield"]);
  });

  it("on chaos, gives each player but the target's controller a copy of it, none if it has gone", () => {
    const { game, a } = rolling("chaos", ["Glimmervoid Basin", "Krosa"], { players: 3 });
    const angel = spawn(game, "Serra Angel", B);
    spawn(game, "Grizzly Bears");
    pickTargets(a, angel);
    roll(game);
    settle(game);
    const copies = named(game, "Serra Angel").filter((id) => game.state.objects[id].isToken === true);
    expect(copies.map((id) => controller(game, id)).sort()).toEqual([A, C].sort());

    const gone = rolling("chaos", ["Glimmervoid Basin", "Krosa"], { players: 3 });
    const elves = spawn(gone.game, "Llanowar Elves", B);
    spawn(gone.game, "Grizzly Bears");
    lands(gone.game, "Mountain", 1);
    pickTargets(gone.a, elves);
    roll(gone.game);
    gone.game.advanceUntil((s) => s.zones.shared.stack.length === 1 && s.priority.holder === A && s.awaiting === null);
    gone.game.debugApplyEffect(A, { kind: "destroy", target: 0 }, [ref(elves)]);
    settle(gone.game);
    expect(tokensNamed(gone.game, "Llanowar Elves")).toBe(0);
  });
});

describe("Jund", () => {
  /** The seat gives up these permanents at each question in turn, recording
   * what it was offered. */
  const gives = (seat: ScriptedController, ...answers: (readonly ObjectId[])[]): (readonly ObjectId[])[] => {
    const offers: (readonly ObjectId[])[] = [];
    seat.choosePermanentsFn = (_view, eligible) => {
      offers.push(eligible);
      return answers[offers.length - 1] ?? [];
    };
    return offers;
  };

  it("gives devour 5 to any player's black, red or green creature spell", () => {
    const { game, b } = table({ planarDeck: ["Jund", "Krosa"] });
    const fodder = [spawn(game, "Llanowar Elves", B), spawn(game, "Llanowar Elves", B)];
    const kept = spawn(game, "Serra Angel", B);
    const mine = spawn(game, "Grizzly Bears");
    lands(game, "Forest", 2, B);
    const offers = gives(b, fodder);
    game.dispatch({ type: "pass-priority", player: A });
    const bear = toHand(game, "Ashcoat Bear", B);
    cast(game, bear, { player: B });
    expect(offers).toHaveLength(1);
    expect([...offers[0]].sort()).toEqual([...fodder, kept].sort());
    expect(offers[0]).not.toContain(mine);
    expect(fodder.map((id) => zone(game, id))).toEqual(["graveyard", "graveyard"]);
    expect(counters(game, bear)).toBe(10);
  });

  it("lets it devour nothing, and gives none to a white creature or a red instant", () => {
    const { game, a } = table({ planarDeck: ["Jund", "Krosa"] });
    const elves = spawn(game, "Llanowar Elves");
    lands(game, "Forest", 2);
    lands(game, "Plains", 5);
    lands(game, "Mountain", 1);
    const offers = gives(a);
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears);
    expect(offers).toHaveLength(1);
    expect([counters(game, bears), zone(game, elves)]).toEqual([0, "battlefield"]);
    cast(game, toHand(game, "Serra Angel"), { settle: false });
    expect(game.state.zones.shared.stack).toHaveLength(1);
    settle(game);
    cast(game, toHand(game, "Shock"), { targets: [ref(B)], settle: false });
    expect(game.state.zones.shared.stack).toHaveLength(1);
    expect(offers).toHaveLength(1);
  });

  it("asks a creature's own devour and the gained one apart, each creature counting for one (its ruling)", () => {
    const { game, a } = table({ planarDeck: ["Jund", "Krosa"] });
    const one = spawn(game, "Grizzly Bears");
    const two = spawn(game, "Llanowar Elves");
    const three = spawn(game, "Hill Giant");
    lands(game, "Forest", 5);
    const offers = gives(a, [one], [two, three]);
    const myco = toHand(game, "Mycoloth");
    cast(game, myco);
    expect(offers).toHaveLength(2);
    expect(offers[1]).not.toContain(one);
    // Devour 2 of its own, and devour 5.
    expect(counters(game, myco)).toBe(2 + 10);
  });

  it("counts what the gained devour ate as devoured (rule 702.82b)", () => {
    const { game, a } = table({ planarDeck: ["Jund", "Krosa"] });
    const one = spawn(game, "Grizzly Bears");
    const two = spawn(game, "Llanowar Elves");
    lands(game, "Swamp", 4);
    lands(game, "Forest", 1);
    gives(a, [one], [two]);
    const chomper = toHand(game, "Marrow Chomper");
    cast(game, chomper);
    expect(counters(game, chomper)).toBe(2 + 5);
    // "You gain 2 life for each creature it devoured."
    expect(life(game, A)).toBe(24);
  });

  it("keeps the devour once gained, whatever plane it is by the time it enters", () => {
    const { game, a } = table({ planarDeck: ["Jund", "Krosa"] });
    const elves = spawn(game, "Llanowar Elves");
    lands(game, "Forest", 4);
    gives(a, [elves]);
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears, { settle: false });
    // Jund's trigger resolves; the Bears wait below it.
    game.advanceUntil((s) => s.zones.shared.stack.length === 1 && s.priority.holder === A && s.awaiting === null);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(counters(game, bears)).toBe(5);
    // The next one, cast after, has none.
    const later = toHand(game, "Grizzly Bears");
    cast(game, later);
    expect([counters(game, later), zone(game, bears)]).toEqual([0, "battlefield"]);
  });

  it("on chaos, creates two 1/1 red Goblins", () => {
    const { game } = rolling("chaos", ["Jund", "Krosa"]);
    roll(game);
    settle(game);
    expect(tokensNamed(game, "Goblin Token", A)).toBe(2);
  });
});

const isTapped = (game: Game, id: ObjectId): boolean => game.state.objects[id].tapped;
const goadedBy = (game: Game, id: ObjectId): readonly PlayerId[] => goadersOf(game.state, game.registry, id);

describe("Ood Sphere", () => {
  it("gives any player's noncreature spells convoke, each creature paying {1} or a mana of its colour", () => {
    const { game } = table({ planarDeck: ["Ood Sphere", "Krosa"] });
    const goblin = spawn(game, "Goblin Piker", B);
    const bears = [spawn(game, "Grizzly Bears", B), spawn(game, "Grizzly Bears", B)];
    const strike = toHand(game, "Lightning Strike", B);
    const convoke = (...creatures: ObjectId[]) => ({
      player: B,
      targets: [ref(A)],
      convoke: creatures.map((creature) => ({ creature })),
    });
    game.dispatch({ type: "pass-priority", player: A });
    // {1}{R}: two green creatures pay no {R}.
    expect(() => cast(game, strike, convoke(...bears))).toThrow(/nothing left to pay for by convoking/);
    expect(zone(game, strike)).toBe("hand");
    cast(game, strike, convoke(goblin, bears[0]));
    expect(life(game, A)).toBe(17);
    expect([goblin, ...bears].map((id) => isTapped(game, id))).toEqual([true, true, false]);
  });

  it("gives it to no creature spell, and to nothing once the plane is face down", () => {
    const { game } = table({ planarDeck: ["Ood Sphere", "Krosa"] });
    spawn(game, "Goblin Piker");
    const shock = toHand(game, "Shock");
    const goblin = toHand(game, "Raging Goblin");
    expect([canCast(game, shock), canCast(game, goblin)]).toEqual([true, false]);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    expect(canCast(game, shock)).toBe(false);
  });

  it("on chaos, goads up to one creature of each opponent, which only an attack taps until the roller's next turn", () => {
    const { game, a, b } = rolling("chaos", ["Ood Sphere", "Krosa"], { players: 3 });
    const elves = spawn(game, "Llanowar Elves", B);
    const wall = spawn(game, "Wall of Omens", C);
    const other = spawn(game, "Grizzly Bears", C);
    const icy = [spawn(game, "Icy Manipulator"), spawn(game, "Icy Manipulator"), spawn(game, "Icy Manipulator")];
    lands(game, "Wastes", 3);
    pickTargets(a, elves, wall);
    roll(game);
    settle(game);
    expect([elves, wall, other].map((id) => goadedBy(game, id))).toEqual([[A], [A], []]);
    // No effect taps either; the creature beside them it does.
    [elves, wall, other].forEach((id, i) => activate(game, icy[i], 0, { targets: [ref(id)] }));
    expect([elves, wall, other].map((id) => isTapped(game, id))).toEqual([false, false, true]);
    // Declared as an attacker, it taps.
    b.declareAttackersFn = () => [{ attacker: elves, defender: C }];
    toStep(game, "postcombat-main", B);
    expect(life(game, C)).toBe(19);
    expect(isTapped(game, elves)).toBe(true);
    // Carol's turn is still before the roller's next one.
    toStep(game, "postcombat-main", C);
    expect(goadedBy(game, wall)).toEqual([A]);
    game.debugApplyEffect(A, { kind: "tap", target: 0 }, [ref(wall)]);
    expect(isTapped(game, wall)).toBe(false);
    toStep(game, "precombat-main", A);
    expect(goadedBy(game, wall)).toEqual([]);
    activate(game, icy[0], 0, { targets: [ref(wall)] });
    expect(isTapped(game, wall)).toBe(true);
  });

  it("passes over an opponent the roller names nothing of, and one whose creature has gone", () => {
    const passed = rolling("chaos", ["Ood Sphere", "Krosa"], { players: 3 });
    const elves = spawn(passed.game, "Llanowar Elves", B);
    const wall = spawn(passed.game, "Wall of Omens", C);
    pickTargets(passed.a, null, wall);
    roll(passed.game);
    settle(passed.game);
    expect([elves, wall].map((id) => goadedBy(passed.game, id))).toEqual([[], [A]]);
    for (const id of [elves, wall]) passed.game.debugApplyEffect(A, { kind: "tap", target: 0 }, [ref(id)]);
    expect([elves, wall].map((id) => isTapped(passed.game, id))).toEqual([true, false]);

    const gone = rolling("chaos", ["Ood Sphere", "Krosa"], { players: 3 });
    const bobs = spawn(gone.game, "Llanowar Elves", B);
    const carols = spawn(gone.game, "Wall of Omens", C);
    pickTargets(gone.a, bobs, carols);
    roll(gone.game);
    gone.game.advanceUntil((s) => s.zones.shared.stack.length === 1 && s.priority.holder === A && s.awaiting === null);
    gone.game.debugApplyEffect(A, { kind: "destroy", target: 0 }, [ref(bobs)]);
    settle(gone.game);
    expect(zone(gone.game, bobs)).toBe("graveyard");
    expect(goadedBy(gone.game, carols)).toEqual([A]);
    gone.game.debugApplyEffect(A, { kind: "tap", target: 0 }, [ref(carols)]);
    expect(isTapped(gone.game, carols)).toBe(false);
  });
});

// "Can't become tapped unless they're being declared as attackers": "can't be
// tapped by effects or tapped to pay any costs of abilities" (Ood Sphere's
// ruling), each way the pool taps something.
describe("a creature that can't become tapped", () => {
  const bar = (game: Game, id: ObjectId): void =>
    game.debugApplyEffect(
      B,
      { kind: "prohibit", prohibits: [{ act: "become-tapped", target: 0 }], duration: "until-your-next-turn" },
      [ref(id)],
    );
  const offered = (game: Game, source: ObjectId): boolean =>
    game.legalActions(A).some((x) => x.kind === "activate-ability" && x.source === source);

  it("pays no {T} of its own, for mana or anything else", () => {
    const { game } = table();
    const elves = spawn(game, "Llanowar Elves");
    const sorcerer = spawn(game, "Prodigal Sorcerer");
    const mystic = toHand(game, "Elvish Mystic");
    expect([canCast(game, mystic), offered(game, sorcerer)]).toEqual([true, true]);
    bar(game, elves);
    bar(game, sorcerer);
    expect([canCast(game, mystic), offered(game, sorcerer)]).toEqual([false, false]);
    expect(() => activate(game, elves)).toThrow(/can't become tapped/);
    expect(() => activate(game, sorcerer, 0, { targets: [ref(B)] })).toThrow(/can't become tapped/);
  });

  it("is tapped for nothing else's cost: a Vehicle, a Drum, a creature paying mana, convoke, harmonize", () => {
    const { game } = table();
    const giant = spawn(game, "Hill Giant");
    const copter = spawn(game, "Smuggler's Copter");
    const drum = spawn(game, "Springleaf Drum");
    const epic = spawn(game, "Heirloom Epic");
    const festival = toGraveyard(game, "Zenith Festival");
    const wurm = toHand(game, "Siege Wurm");
    lands(game, "Mountain", 2);
    const harmonizing = (): boolean =>
      game.legalActions(A).some((x) => x.kind === "cast-spell" && x.card === festival && x.harmonizeTap?.object === giant);
    const crewing = { type: "activate-ability", player: A, source: copter, abilityIndex: 0, targets: [], tap: [giant] } as const;
    expect(game.canDispatch(crewing)).toBeNull();
    expect([offered(game, copter), offered(game, drum), harmonizing()]).toEqual([true, true, true]);
    bar(game, giant);
    expect(game.canDispatch(crewing)).not.toBeNull();
    expect([offered(game, copter), offered(game, drum), harmonizing()]).toEqual([false, false, false]);
    expect(() => activate(game, epic, 0, { waterbend: [giant] })).toThrow(/can't become tapped/);
    lands(game, "Forest", 6);
    expect(() => cast(game, wurm, { convoke: [{ creature: giant }] })).toThrow(/can't become tapped/);
    expect(isTapped(game, giant)).toBe(false);
  });

  it("isn't one of the two creatures conspire taps, nor one an attacker enlists", () => {
    const conspiring = (barred: boolean): boolean => {
      const { game, a } = table();
      lands(game, "Mountain", 4);
      const goblins = [spawn(game, "Raging Goblin"), spawn(game, "Goblin Piker")];
      if (barred) bar(game, goblins[0]);
      let asked = false;
      a.chooseModesFn = () => {
        asked = true;
        return [];
      };
      cast(game, toHand(game, "Burn Trail"), { targets: [ref(B)] });
      return asked;
    };
    expect([conspiring(false), conspiring(true)]).toEqual([true, false]);

    const enlisted = (barred: boolean): readonly ObjectId[] | undefined => {
      const { game, a } = table();
      const brute = spawn(game, "Coalition Warbrute");
      const bears = spawn(game, "Grizzly Bears");
      if (barred) bar(game, bears);
      const seen: (readonly ObjectId[])[] = [];
      a.choosePermanentsFn = (_view, eligible) => {
        seen.push(eligible);
        return [];
      };
      attack(game, a, [brute]);
      return seen[0]?.map((id) => (id === bears ? id : brute));
    };
    expect(enlisted(false)).toHaveLength(1);
    expect(enlisted(true)).toBeUndefined();
  });

  it("is tapped by no effect: a target, a sweep, a choice of what to tap, or a regeneration", () => {
    const { game, a } = table();
    const skeletons = spawn(game, "Drudge Skeletons");
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Swamp", 1);
    bar(game, skeletons);
    game.debugApplyEffect(B, { kind: "tap", target: 0 }, [ref(skeletons)]);
    expect(isTapped(game, skeletons)).toBe(false);
    const seen = pickPermanents(a);
    const lifestrider = enter(game, "Jaddi Lifestrider");
    expect([...seen.offered].sort()).toEqual([bears, lifestrider].sort());
    game.debugApplyEffect(B, { kind: "tap-all", filter: { type: "creature" } });
    expect([skeletons, bears, lifestrider].map((id) => isTapped(game, id))).toEqual([false, true, true]);
    activate(game, skeletons);
    game.debugApplyEffect(B, { kind: "destroy", target: 0 }, [ref(skeletons)]);
    expect([zone(game, skeletons), isTapped(game, skeletons)]).toEqual(["battlefield", false]);
  });

  it("doesn't answer \"unless you tap an untapped permanent you control\"", () => {
    const { game, a } = table();
    const bears = spawn(game, "Grizzly Bears");
    pickModes(a, 0);
    const kept = enter(game, "Command Bridge");
    expect([zone(game, kept), isTapped(game, bears)]).toEqual(["battlefield", true]);
    const barred = spawn(game, "Grizzly Bears");
    bar(game, barred);
    const lost = enter(game, "Command Bridge");
    expect([zone(game, lost), isTapped(game, barred)]).toEqual(["graveyard", false]);
  });
});

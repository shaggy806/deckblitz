import { describe, expect, it } from "vitest";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { invalidateComputedCache } from "../characteristics.js";
import {
  A, B, activate, cast, hand, lands, life, pt, ref, settle, spawn, table, toGraveyard, toHand, toLibrary, tokensNamed, watchTargets, zone,
} from "./harness.js";

// The last of what the card check found in casting: each a failing test of the finder's, taken over.

const castOffer = (game: Game, id: ObjectId) => {
  const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === id);
  if (offer?.kind !== "cast-spell") throw new Error("not offered");
  return offer;
};
const offered = (game: Game, card: ObjectId): string[] =>
  game.legalActions(A).flatMap((o) => (o.kind === "cast-spell" && o.card === card ? [o.costOptionText ?? ""] : []));

describe("Bolas's Citadel: pay life equal to its mana value", () => {
  // Rules 119.4, 601.2h: no more life can be paid, all together, than the player has.
  it("Toxic Deluge off the top at 10 life: 3 for the Citadel leaves 7 for X", () => {
    const { game } = table({ life: 10 });
    spawn(game, "Bolas's Citadel");
    const deluge = toLibrary(game, "Toxic Deluge");
    const action = (xValue: number) =>
      ({ type: "cast-spell", player: A, card: deluge, targets: [], via: "library-top", altCost: true, xValue }) as const;
    expect(game.canDispatch(action(7))).toBeNull();
    expect(castOffer(game, deluge).xCost?.maxX).toBe(7);
    expect(game.canDispatch(action(8))).not.toBeNull();
  });

  it("Final Payment off the top at 6 life: 2 for the Citadel and its 5 are more than 6", () => {
    const { game } = table({ life: 6 });
    spawn(game, "Bolas's Citadel");
    spawn(game, "Grizzly Bears", B); // A target; alice has no creature or enchantment to sacrifice.
    const payment = toLibrary(game, "Final Payment");
    expect(game.legalActions(A).some((x) => x.kind === "cast-spell" && x.card === payment)).toBe(false);
  });
});

/** Alice's hand empty: no opening hand, and the one Wastes she drew played. */
const emptyHanded = () => {
  const t = table({ openingHandSize: 0 });
  for (const card of [...hand(t.game)]) t.game.dispatch({ type: "play-land", player: A, card });
  settle(t.game);
  expect(hand(t.game)).toHaveLength(0);
  return t;
};

describe("the life a cast asks for in several places is paid together (rules 118.3, 119.4)", () => {
  // Life pays a colored symbol by itself only where at least 1 is left after it.
  it("Toxic Deluge from hand, K'rrik's 2 life for its {B}: X is what is left", () => {
    const { game } = table({ life: 6 });
    spawn(game, "K'rrik, Son of Yawgmoth");
    lands(game, "Wastes", 2);
    const deluge = toHand(game, "Toxic Deluge");
    expect(castOffer(game, deluge).xCost?.maxX).toBe(3);
    cast(game, deluge, { x: 3 });
    expect(life(game)).toBe(1);
  });

  it("Phyrexian Reclamation beside K'rrik at 3 life: 2 for the {B} and 2 more are too much", () => {
    for (const [total, may] of [[3, false], [5, true]] as const) {
      const { game } = table({ life: total });
      spawn(game, "K'rrik, Son of Yawgmoth");
      const reclamation = spawn(game, "Phyrexian Reclamation");
      toGraveyard(game, "Grizzly Bears");
      lands(game, "Wastes", 1);
      expect(game.legalActions(A).some((o) => o.kind === "activate-ability" && o.source === reclamation)).toBe(may);
    }
  });

  it("Bitter Triumph for 3 life isn't offered Terror of the Peaks at 5 life, and is at 6", () => {
    for (const [total, may] of [[5, false], [6, true]] as const) {
      const { game } = table({ life: total });
      lands(game, "Swamp", 2);
      const terror = spawn(game, "Terror of the Peaks", B);
      spawn(game, "Hill Giant", B);
      const triumph = toHand(game, "Bitter Triumph");
      const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === triumph && o.costOption === 1);
      const targets = offer?.kind === "cast-spell" ? offer.targetOptions.flat() : [];
      expect(targets).toHaveLength(may ? 2 : 1);
      expect(targets.some((t) => t.kind === "object" && t.object === terror)).toBe(may);
    }
  });

  it("Bitter Triumph for 3 life off the top with Bolas's Citadel takes 5 life", () => {
    for (const [total, may] of [[4, false], [5, true]] as const) {
      const { game } = table({ life: total, openingHandSize: 0 });
      spawn(game, "Bolas's Citadel");
      const bears = spawn(game, "Grizzly Bears", B);
      const triumph = toLibrary(game, "Bitter Triumph");
      const action = { type: "cast-spell", player: A, card: triumph, targets: [ref(bears)], via: "library-top", altCost: true, costOption: 1 } as const;
      expect(game.canDispatch(action) === null).toBe(may);
      expect(game.legalActions(A).some((o) => o.kind === "cast-spell" && o.card === triumph && o.costOption === 1)).toBe(may);
    }
  });
});

describe("what a cast asks for in two places is paid twice", () => {
  // The alternative cost's discard and the spell's own additional cost are each checked against the whole hand.
  it("Thrill of Possibility under Dream Halls: one other card isn't both discards (rules 118.3, 118.9d)", () => {
    const board = (reds: number) => {
      const { game } = emptyHanded();
      spawn(game, "Dream Halls");
      const thrill = toHand(game, "Thrill of Possibility");
      for (let i = 0; i < reds; i += 1) toHand(game, "Shock");
      return { game, thrill };
    };
    const two = board(2);
    expect(offered(two.game, two.thrill)).toEqual([""]);
    const one = board(1);
    expect(offered(one.game, one.thrill)).toEqual([]);
  });

  it("Thrill of Possibility retraced under Wrenn and Six's emblem: the one land isn't both discards", () => {
    for (const shocks of [0, 1]) {
      const { game } = emptyHanded();
      lands(game, "Mountain", 5);
      const wrenn = spawn(game, "Wrenn and Six");
      game.state.objects[wrenn].counters.loyalty = 7;
      invalidateComputedCache();
      activate(game, wrenn, 2);
      const thrill = toGraveyard(game, "Thrill of Possibility");
      toHand(game, "Forest");
      expect(offered(game, thrill)).toEqual([]);
      for (let i = 0; i < shocks; i += 1) toHand(game, "Shock");
      if (shocks > 0) {
        expect(offered(game, thrill)).toEqual([""]);
        cast(game, thrill, { via: "retrace" });
        expect(hand(game)).toHaveLength(2); // both discarded, two drawn
      }
    }
  });

  // The life a cast asks for in two places is each time checked alone.
  it("Bitter Triumph on Terror of the Peaks: 3 life and 3 life can't be paid with 5 (rules 119.4, 601.2h)", () => {
    const board = (lifeTotal: number) => {
      const { game } = table();
      lands(game, "Swamp", 2);
      lands(game, "Mountain", 1);
      const terror = spawn(game, "Terror of the Peaks", B);
      const triumph = toHand(game, "Bitter Triumph");
      const shock = toHand(game, "Shock");
      game.state.players[A].life = lifeTotal;
      return { game, terror, triumph, shock };
    };
    // The 3 life for targeting is refused to a player with 2, and 3 and 3 are paid by one with 7.
    const poor = board(2);
    expect(() => cast(poor.game, poor.shock, { targets: [ref(poor.terror)] })).toThrow();
    const rich = board(7);
    cast(rich.game, rich.triumph, { targets: [ref(rich.terror)], costOption: 1 });
    expect(life(rich.game)).toBe(1);
    expect(zone(rich.game, rich.terror)).toBe("graveyard");
    // Today the cast is taken at 5 and leaves its caster at -1.
    const { game, terror, triumph } = board(5);
    expect(() => cast(game, triumph, { targets: [ref(terror)], costOption: 1, settle: false })).toThrow();
  });

  // Trinisphere applies last, once what the exiled cards take off is off (601.2f, its ruling); `reduceCostByDelve` takes it off after.
  it("March of Swirling Mist under Trinisphere costs three mana however many cards were exiled for it (rule 601.2f)", () => {
    const board = (islands: number, tapped: boolean) => {
      const { game } = table();
      spawn(game, "Trinisphere", B, { tapped });
      lands(game, "Island", islands);
      const giant = spawn(game, "Hill Giant", B);
      const ponder = toHand(game, "Ponder");
      const march = toHand(game, "March of Swirling Mist");
      return { game, go: () => cast(game, march, { x: 1, targets: [ref(giant)], delve: [ponder] }), giant };
    };
    // {1}{U} less {2} is {U} with Trinisphere tapped, and three lands pay for it untapped.
    const off = board(1, true);
    off.go();
    expect(off.game.state.objects[off.giant].zone).toBe("phased-out");
    expect(() => board(3, false).go()).not.toThrow();
    expect(() => board(1, false).go()).toThrow();
  });

  it("March of Reckless Joy under Trinisphere: what isn't payable isn't offered, and more cards buy no more than X", () => {
    const { game } = table({ openingHandSize: 0 });
    spawn(game, "Trinisphere", B);
    lands(game, "Mountain", 3);
    const march = toHand(game, "March of Reckless Joy");
    toHand(game, "Shock");
    // {X}{R} with X = 4 is five mana, less two for Shock.
    expect(castOffer(game, march).xCost?.maxX).toBe(4);
    cast(game, march, { x: 4, delve: hand(game).filter((id) => game.state.objects[id].cardName === "Shock"), settle: false });
    expect(game.state.players[A].manaPool).toEqual([]);
  });

  // `placeRevealed` moves the rest to exile one by one, where the graveyard's case beside it is one move.
});

describe("harmonize takes off the tapped creature's power as it is with the spell on the stack", () => {
  const refuses = (game: Game, card: any, tapped: any, xValue?: number): boolean =>
    game.canDispatch({ type: "cast-spell", player: A, card, targets: [], via: "harmonize", ...(xValue !== undefined ? { xValue } : {}), tap: [tapped] } as any) !== null;

  /** Four Forests, `creature` (a 3/3), and Nature's Rhythm in a graveyard beside two lands. */
  const rhythmWith = (creature: string) => {
    const { game } = table();
    lands(game, "Forest", 4);
    const tapped = spawn(game, creature);
    const rhythm = toGraveyard(game, "Nature's Rhythm");
    toGraveyard(game, "Forest");
    toGraveyard(game, "Forest", B);
    expect(pt(game, tapped).power).toBe(3);
    const offer: any = game.legalActions(A).find((o: any) => o.card === rhythm && o.harmonizeTap?.object === tapped);
    return { game, rhythm, tapped, offered: offer.xCost.maxX as number };
  };

  it("(control, passes) Nature's Rhythm with Hill Giant's 3 and four Forests: X = 3", () => {
    const { game, rhythm, tapped, offered } = rhythmWith("Hill Giant");
    expect(offered).toBe(3);
    expect([2, 3, 4].map((x) => refuses(game, rhythm, tapped, x))).toEqual([false, false, true]);
  });

  it("Nature's Rhythm with Lord of Extinction, which counts three cards with the Rhythm among them and two once it's cast: X = 2", () => {
    const cast2 = rhythmWith("Lord of Extinction");
    cast(cast2.game, cast2.rhythm, { via: "harmonize", x: 2, tap: [cast2.tapped], settle: false } as any);
    expect(pt(cast2.game, cast2.tapped).power).toBe(2);
    // So X = 3 would be {3}{G}{G}{G}{G} less 2, five mana.
    const { game, rhythm, tapped, offered } = rhythmWith("Lord of Extinction");
    expect([2, 3].map((x) => refuses(game, rhythm, tapped, x))).toEqual([false, true]);
    expect(offered).toBe(2);
  });

  it("Unending Whisper with Haughty Djinn: {5}{U} less {1} and the three other cards is {1}{U}, not {U}", () => {
    const { game } = table();
    lands(game, "Island", 1);
    const djinn = spawn(game, "Haughty Djinn");
    const whisper = toGraveyard(game, "Unending Whisper");
    for (let i = 0; i < 3; i += 1) toGraveyard(game, "Shock");
    expect(refuses(game, whisper, djinn)).toBe(true);
    lands(game, "Island", 1);
    expect(refuses(game, whisper, djinn)).toBe(false);
  });
});

describe("Murder", () => {
  /** Whether alice may cast Murder on bob's `name`, with `other` out (its chosen color `color`). */
  const mayMurder = (name: string, other?: string, color?: string): boolean => {
    const { game } = table();
    lands(game, "Swamp", 3);
    const target = spawn(game, name, B);
    if (other !== undefined) {
      const id = spawn(game, other, B);
      if (color !== undefined) game.state.objects[id].chosenOnEnter = color;
      invalidateComputedCache();
    }
    return game.canDispatch({ type: "cast-spell", player: A, card: toHand(game, "Murder"), targets: [ref(target)] }) === null;
  };

  // "All cards that aren't on the battlefield, spells, and permanents are colorless" (rules 105.2c, 702.16b).
  it("Murder: a colorless spell under Mycosynth Lattice, it can target a creature with protection from black", () => {
    expect(mayMurder("White Knight")).toBe(false);
    expect(mayMurder("White Knight", "Mycosynth Lattice")).toBe(true);
  });

  it("Murder: a red spell too under Painter's Servant naming red, it can't target a creature with protection from red", () => {
    expect(mayMurder("Kor Firewalker")).toBe(true);
    expect(mayMurder("Kor Firewalker", "Painter's Servant", "R")).toBe(false);
  });

  // "Copy target instant or sorcery spell, except that the copy is red."
  it("Murder: the copy Fork makes is red and not black, and is offered targets as such", () => {
    const { game, a } = table();
    lands(game, "Swamp", 3);
    lands(game, "Mountain", 2);
    const [giant, knight, firewalker] = ["Hill Giant", "White Knight", "Kor Firewalker"].map((name) => spawn(game, name, B));
    const murder = toHand(game, "Murder");
    cast(game, murder, { targets: [ref(giant)], settle: false });
    a.chooseModesFn = () => [0];
    const seen = watchTargets(a, (offered) => [offered[0][0]]);
    cast(game, toHand(game, "Fork"), { targets: [ref(murder)] });
    expect(seen.asked).toBe(1);
    // Protection from black doesn't stop it, protection from red does.
    expect([giant, knight, firewalker].filter((id) => seen.offered[0].includes(id))).toEqual([giant, knight]);
  });
});

describe("Vexing Bauble", () => {
  it("Vexing Bauble: sacrificed to cast a spell for no mana, it has left before the spell becomes cast and doesn't counter it (rules 601.2h-i)", () => {
    /** Alice sacrifices three artifacts rather than pay for Salvage Titan. */
    const titanCast = (baubleAmongThem: boolean): { bauble: string; titan: string } => {
      const { game, a } = table();
      const bauble = spawn(game, "Vexing Bauble");
      const others = ["Sol Ring", "Mind Stone", "Ornithopter"].map((name) => spawn(game, name, A, { tapped: true }));
      const titan = toHand(game, "Salvage Titan");
      a.chooseSacrificesFn = () => (baubleAmongThem ? [bauble, others[0], others[1]] : others);
      cast(game, titan, { altCost: true });
      return { bauble: zone(game, bauble), titan: zone(game, titan) };
    };
    expect(titanCast(false)).toEqual({ bauble: "battlefield", titan: "graveyard" }); // there to see it, it counters it
    expect(titanCast(true)).toEqual({ bauble: "graveyard", titan: "battlefield" });
  });
});

it("a spell whose sacrifices are asked for is announced as it goes on the stack, and cast once they're made", () => {
  const { game, a } = table();
  const others = ["Sol Ring", "Mind Stone", "Ornithopter"].map((name) => spawn(game, name));
  const titan = toHand(game, "Salvage Titan");
  a.chooseSacrificesFn = () => others;
  const from = game.state.eventLog.length;
  cast(game, titan, { altCost: true, settle: false });
  settle(game);
  const all = game.state.eventLog.slice(from).filter((e) => e.type === "spell-announced" || e.type === "spell-cast");
  expect(all).toMatchObject([
    { type: "spell-announced", object: titan, from: "hand" },
    { type: "spell-cast", object: titan, announced: true },
  ]);
});

describe("Aetherflux Reservoir", () => {
  it("Aetherflux Reservoir: sacrificed to bargain a spell, it has left before the spell becomes cast and gains no life for it (rules 601.2h-i)", () => {
    // A spell's one plain sacrifice is paid in time.
    const dispute = table();
    const first = spawn(dispute.game, "Aetherflux Reservoir");
    lands(dispute.game, "Swamp", 2);
    cast(dispute.game, toHand(dispute.game, "Deadly Dispute"), { sacrifice: first });
    expect(zone(dispute.game, first)).toBe("graveyard");
    expect(life(dispute.game)).toBe(20);

    const { game, a } = table();
    const reservoir = spawn(game, "Aetherflux Reservoir");
    const bears = spawn(game, "Grizzly Bears", B);
    lands(game, "Mountain", 1);
    a.chooseSacrificesFn = () => [reservoir];
    cast(game, toHand(game, "Torch the Tower"), { kicked: true, targets: [ref(bears)] }); // kicked: bargained
    expect(zone(game, reservoir)).toBe("graveyard");
    expect(life(game)).toBe(20);
  });
});

describe("Thousand-Year Storm", () => {
  /** Alice has cast a Shock; then a Lightning Bolt at bob, the card or a copy of it cast with Isochron Scepter, is countered with the
   * Storm's ability above it on the stack. What bob lost to the copy. */
  function boltCountered(how: "card" | "cast copy"): number {
    const { game, a } = table({ life: 40 });
    lands(game, "Mountain", 3);
    lands(game, "Wastes", 4);
    lands(game, "Island", 2, B);
    const bolt = toHand(game, "Lightning Bolt");
    let scepter: ObjectId | undefined;
    if (how === "cast copy") {
      a.chooseModesFn = () => [0]; // "you may exile an instant card", "you may cast the copy"
      a.chooseFromZoneFn = (_view, eligible) => eligible.filter((id) => id === bolt);
      a.chooseCastNowFn = (_view, offer) => ({
        type: "cast-spell", player: A, card: offer.casts[0].card, targets: [ref(B)], via: offer.casts[0].via, ...(offer.free ? { free: true } : {}),
      });
      scepter = toHand(game, "Isochron Scepter");
      cast(game, scepter);
      expect(zone(game, bolt)).toBe("exile");
    }
    a.chooseTargetsFn = (_view, _name, _specs, legal) => legal.map((slot) => slot.find((t) => t.kind === "player" && t.player === B) ?? null);
    spawn(game, "Thousand-Year Storm");
    cast(game, toHand(game, "Shock"), { targets: [ref(B)] });
    const before = life(game, B);
    if (scepter !== undefined) activate(game, scepter, 0, { settle: false });
    else cast(game, bolt, { targets: [ref(B)], settle: false });
    const kind = (id: ObjectId): string => game.state.objects[id].kind ?? "card";
    const spell = (): ObjectId | undefined =>
      game.state.zones.shared.stack.find((id) => game.state.objects[id].cardName === "Lightning Bolt" && kind(id) === "card");
    game.advanceUntil((s) => s.priority.holder === B && spell() !== undefined);
    expect(game.state.zones.shared.stack.map((id) => `${game.state.objects[id].cardName} (${kind(id)})`)).toEqual([
      "Lightning Bolt (card)",
      "Thousand-Year Storm (ability)",
    ]);
    cast(game, toHand(game, "Counterspell", B), { player: B, targets: [ref(spell()!)], settle: false });
    settle(game);
    return before - life(game, B);
  }

  // Rules 608.2h and 707.12: a copy of a card that was cast is a spell like another, copied as it last was on the stack.
  it("ruling: the copies are created though the spell has been countered, also when it was a copy of a card, cast (Isochron Scepter)", () => {
    expect(boltCountered("card")).toBe(3);
    expect(boltCountered("cast copy")).toBe(3); // 0 today: nothing is copied
  });
});

describe("Brain Freeze cast as a copy with Isochron Scepter", () => {
  it("countered in response to its storm, it is copied all the same (its ruling)", () => {
    const { game, a } = table({ life: 40 });
    lands(game, "Mountain", 2);
    lands(game, "Wastes", 4);
    lands(game, "Island", 2, B);
    const freeze = toHand(game, "Brain Freeze");
    a.chooseModesFn = () => [0];
    a.chooseFromZoneFn = (_view, eligible) => eligible.filter((id) => id === freeze);
    a.chooseCastNowFn = (_view, offer) => ({
      type: "cast-spell", player: A, card: offer.casts[0].card, targets: [ref(B)], via: offer.casts[0].via, ...(offer.free ? { free: true } : {}),
    });
    const scepter = toHand(game, "Isochron Scepter");
    cast(game, scepter);
    a.chooseTargetsFn = (_view, _name, _specs, legal) => legal.map((slot) => slot.find((t) => t.kind === "player" && t.player === B) ?? null);
    cast(game, toHand(game, "Shock"), { targets: [ref(B)] });
    const before = game.state.zones.perPlayer[B].library.length;
    activate(game, scepter, 0, { settle: false });
    const spell = (): ObjectId | undefined =>
      game.state.zones.shared.stack.find((id) => game.state.objects[id].cardName === "Brain Freeze" && game.state.objects[id].kind === "card");
    game.advanceUntil((s) => s.priority.holder === B && spell() !== undefined);
    cast(game, toHand(game, "Counterspell", B), { player: B, targets: [ref(spell()!)], settle: false });
    settle(game);
    // The Scepter and the Shock before it: two copies of three cards each.
    expect(before - game.state.zones.perPlayer[B].library.length).toBe(6);
  });
});

describe("Young Pyromancer sacrificed to a kicked Vicious Offering", () => {
  it("makes no Elemental for it, and makes one when another creature is sacrificed", () => {
    for (const given of ["Young Pyromancer", "Grizzly Bears"]) {
      const { game, a } = table();
      lands(game, "Swamp", 2);
      const creatures = ["Young Pyromancer", "Grizzly Bears"].map((name) => spawn(game, name));
      const giant = spawn(game, "Hill Giant", B);
      a.chooseSacrificesFn = (_view, eligible) => eligible.filter((id) => game.state.objects[id].cardName === given);
      cast(game, toHand(game, "Vicious Offering"), { kicked: true, targets: [ref(giant)] });
      expect(creatures.filter((id) => zone(game, id) === "graveyard").map((id) => game.state.objects[id].cardName)).toEqual([given]);
      expect(tokensNamed(game, "1/1 Red Elemental Token")).toBe(given === "Young Pyromancer" ? 0 : 1);
    }
  });
});

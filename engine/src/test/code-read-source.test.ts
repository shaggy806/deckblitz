/**
 * What a read of the whole code found on 2026-12-23 about where an ability or
 * a spell came from: what it remembers of its source once that has left, or
 * has come back as a new object (rules 400.7, 608.2h), and small faults near
 * it.
 */
import { describe, expect, it } from "vitest";

import { answersAPermanent, isRemoval } from "../bot/features.js";
import type { ReplacementOrderOffer } from "../controller.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { printedCardName } from "../state.js";
import {
  A,
  activate,
  B,
  cast,
  controller,
  counters,
  destroy,
  enter,
  hand,
  lands,
  life,
  pickFromZone,
  pickModes,
  pickPermanents,
  pickTargets,
  pt,
  ref,
  settle,
  spawn,
  subtypes,
  table,
  toGraveyard,
  toHand,
  tokensNamed,
  toLibrary,
  toStep,
  types,
  zone,
} from "./harness.js";

/** Runs until `source` is on the battlefield with an ability on the stack and
 * alice may respond. */
const withItsAbility = (game: Game, source: ObjectId): void =>
  game.advanceUntil(
    (s) =>
      s.objects[source]?.zone === "battlefield" &&
      s.priority.holder === A &&
      s.zones.shared.stack.some((id) => s.objects[id].kind === "ability"),
  );

/** `id` leaves and comes straight back, a new object (rule 400.7), with nothing
 * seeing it: its own enters ability would only go off again. */
const asNewObject = (game: Game, id: ObjectId): void => {
  game.debugMove(id, "exile");
  game.debugMove(id, "battlefield");
};

/** Alice blinks `id` in response to what is on the stack. */
const blink = (game: Game, id: ObjectId): void => {
  lands(game, "Plains", 1);
  const stint = game.state.objects[id].zoneChangeCount ?? 0;
  cast(game, toHand(game, "Cloudshift"), { targets: [ref(id)], settle: false });
  game.advanceUntil((s) => (s.objects[id].zoneChangeCount ?? 0) > stint && s.objects[id].zone === "battlefield");
};

const playable = (game: Game, card: ObjectId): boolean =>
  game.legalActions(A).some((l) => (l.kind === "cast-spell" || l.kind === "play-land") && l.card === card);

describe("an ability asks about the permanent it came from, not the one there now (rules 400.7, 608.2h)", () => {
  const responses: Record<string, (game: Game, source: ObjectId) => void> = {
    blinked: blink,
    destroyed: (game, source) => {
      lands(game, "Swamp", 3);
      cast(game, toHand(game, "Murder"), { targets: [ref(source)], settle: false });
      game.advanceUntil((s) => s.objects[source].zone === "graveyard");
    },
  };
  for (const [how, respond] of Object.entries(responses)) {
    it(`how many times its spell was kicked, the permanent ${how} in response (Wolfbriar Elemental)`, () => {
      const { game } = table();
      lands(game, "Forest", 7);
      const elemental = toHand(game, "Wolfbriar Elemental");
      cast(game, elemental, { kicked: true, kickCount: 3, settle: false });
      withItsAbility(game, elemental);
      respond(game, elemental);
      settle(game);
      expect(tokensNamed(game, "Wolf Token", A)).toBe(3);
    });

    it(`how many times its squad cost was paid, the permanent ${how} in response (Galadhrim Brigade)`, () => {
      const { game } = table();
      lands(game, "Forest", 7);
      const brigade = toHand(game, "Galadhrim Brigade");
      cast(game, brigade, { kicked: true, kickCount: 2, settle: false });
      withItsAbility(game, brigade);
      respond(game, brigade);
      settle(game);
      expect(tokensNamed(game, "Galadhrim Brigade", A)).toBe(2);
    });

    it(`which creatures convoked its spell, the permanent ${how} in response (Venerated Loxodon)`, () => {
      const { game } = table();
      const bears = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")];
      lands(game, "Plains", 3);
      const loxodon = toHand(game, "Venerated Loxodon");
      cast(game, loxodon, { convoke: bears.map((creature) => ({ creature, pays: "generic" as const })), settle: false });
      withItsAbility(game, loxodon);
      respond(game, loxodon);
      settle(game);
      expect(bears.map((id) => counters(game, id))).toEqual([1, 1]);
    });

    it(`how many creatures did, the permanent ${how} in response (Knight-Errant of Eos)`, () => {
      const { game, a } = table();
      const helpers = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")];
      lands(game, "Plains", 3);
      const knight = toHand(game, "Knight-Errant of Eos");
      cast(game, knight, { convoke: helpers.map((creature) => ({ creature, pays: "generic" as const })), settle: false });
      withItsAbility(game, knight);
      respond(game, knight);
      // The one that came back has looked, for creature cards of mana value 0, and shuffled.
      game.advanceUntil((s) => s.zones.shared.stack.length === 1 && s.pendingTriggers.length === 0);
      const [bear, giant] = [toLibrary(game, "Grizzly Bears"), toLibrary(game, "Hill Giant")];
      const seen = pickFromZone(a, bear);
      settle(game);
      expect([seen.offered.includes(bear), seen.offered.includes(giant)]).toEqual([true, false]);
      expect(zone(game, bear)).toBe("hand");
    });

    it(`how many times it had mutated, the permanent ${how} in response (Insatiable Hemophage)`, () => {
      const { game, a } = table();
      const bears = spawn(game, "Grizzly Bears");
      lands(game, "Swamp", 3);
      pickModes(a, 0);
      cast(game, toHand(game, "Insatiable Hemophage"), { overload: true, targets: [ref(bears)], settle: false });
      withItsAbility(game, bears);
      expect(game.state.objects[bears].merged?.timesMutated).toBe(1);
      respond(game, bears);
      settle(game);
      expect([life(game, A), life(game, B)]).toEqual([21, 19]);
    });
  }
});

describe('"for as long as you control this" is about the permanent the ability came from (rules 400.7, 611.2b)', () => {
  it("Lightning, Security Sergeant blinked with her ability on the stack: the card is exiled, and can't be played", () => {
    const { game, a } = table();
    lands(game, "Mountain", 1);
    const sergeant = spawn(game, "Lightning, Security Sergeant");
    const bolt = toLibrary(game, "Lightning Bolt");
    a.declareAttackersFn = () => [{ attacker: sergeant, defender: B }];
    withItsAbility(game, sergeant);
    blink(game, sergeant);
    toStep(game, "postcombat-main");
    expect(zone(game, bolt)).toBe("exile");
    expect(zone(game, sergeant)).toBe("battlefield");
    expect(playable(game, bolt)).toBe(false);
  });

  /** Each way an ability gives a card a permission: the board its enters
   * ability needs, and the card it exiles. */
  const givers: Record<string, (t: ReturnType<typeof table>) => ObjectId> = {
    "Victor Mancha, Runaway": ({ game, a }) => {
      const land = toGraveyard(game, "Mountain");
      pickTargets(a, land);
      return land;
    },
    "Taster of Wares": ({ game, a }) => {
      lands(game, "Mountain", 1);
      const shock = toHand(game, "Shock", B);
      pickTargets(a, B);
      a.chooseFromZoneFn = (_view, eligible) => eligible.slice(0, 1);
      return shock;
    },
    "Hama, the Bloodbender": ({ game, a }) => {
      lands(game, "Wastes", 3);
      const divination = toLibrary(game, "Divination", B);
      pickTargets(a, B);
      pickFromZone(a, divination);
      return divination;
    },
    "Kotose, the Silent Spider": ({ game, a }) => {
      lands(game, "Island", 4);
      const giant = toGraveyard(game, "Hill Giant", B);
      pickTargets(a, giant);
      pickFromZone(a);
      return giant;
    },
    // "Cards exiled with Maralen": an ability of hers, once each turn.
    "Maralen, Fae Ascendant": ({ game, a }) => {
      const elves = toLibrary(game, "Llanowar Elves", B);
      pickTargets(a, B);
      return elves;
    },
  };
  for (const [name, setUp] of Object.entries(givers)) {
    it(`${name}: the card can't be played once the source is a new object`, () => {
      for (const again of [false, true]) {
        const t = table({ openingHandSize: 0 });
        const { game } = t;
        const card = setUp(t);
        const source = enter(game, name, A, { settle: false });
        withItsAbility(game, source);
        if (again) asNewObject(game, source);
        settle(game);
        expect(zone(game, card)).toBe("exile");
        expect(playable(game, card)).toBe(!again);
      }
    });
  }

  it("nor does the new object hold the card (Intet, the Dreamer)", () => {
    for (const again of [false, true]) {
      const { game, a } = table();
      lands(game, "Island", 3);
      const intet = spawn(game, "Intet, the Dreamer");
      const bolt = toLibrary(game, "Lightning Bolt");
      pickModes(a, 0);
      a.declareAttackersFn = () => [{ attacker: intet, defender: B }];
      withItsAbility(game, intet);
      if (again) asNewObject(game, intet);
      settle(game);
      expect(zone(game, bolt)).toBe("exile");
      expect(playable(game, bolt)).toBe(!again);
      expect(game.viewFor(A).objects[intet]?.holding).toEqual(again ? undefined : [bolt]);
    }
  });

  it("Goblin Researcher: a turn the new object attacked isn't a turn you attacked with this creature", () => {
    for (const again of [false, true]) {
      const { game, a } = table();
      lands(game, "Mountain", 1);
      const bolt = toLibrary(game, "Lightning Bolt");
      const goblin = enter(game, "Goblin Researcher", A, { settle: false });
      withItsAbility(game, goblin);
      if (again) asNewObject(game, goblin);
      settle(game);
      expect(zone(game, bolt)).toBe("exile");
      a.declareAttackersFn = (view) => (view.state.turn.number === 3 ? [{ attacker: goblin, defender: B }] : []);
      game.advanceUntil((s) => s.turn.number === 3 && s.turn.step === "postcombat-main" && s.priority.holder === A);
      expect(life(game, B)).toBe(17);
      expect(playable(game, bolt)).toBe(!again);
    }
  });

  it("Furious Rise: only that Furious Rise exiling another card ends it, not the one that came back (its ruling)", () => {
    const { game } = table();
    lands(game, "Mountain", 1);
    spawn(game, "Craw Wurm");
    const rise = spawn(game, "Furious Rise");
    const first = toLibrary(game, "Lightning Bolt");
    withItsAbility(game, rise);
    asNewObject(game, rise);
    settle(game);
    expect(zone(game, first)).toBe("exile");
    const second = toLibrary(game, "Shock");
    toLibrary(game, "Wastes"); // drawn on turn 3
    game.advanceUntil((s) => s.turn.number === 4 && s.turn.step === "upkeep" && s.priority.holder === A);
    expect(zone(game, second)).toBe("exile");
    expect([first, second].map((id) => playable(game, id))).toEqual([true, true]);
  });

  it("Old Fat Spider Can't See Me: chapter II prevents nothing for a Saga that has left", () => {
    for (const again of [false, true]) {
      const { game, a } = table();
      const bears = spawn(game, "Grizzly Bears");
      const goblin = spawn(game, "Raging Goblin", B);
      // Chapter I's creature of alice's, chapter II's any creature.
      a.chooseTargetsFn = (_view, _name, _specs, options) =>
        options.map((slot) => [goblin, bears].map(ref).find((want) => slot.some((t) => JSON.stringify(t) === JSON.stringify(want))) ?? null);
      const saga = enter(game, "Old Fat Spider Can't See Me");
      game.advanceUntil((s) => s.turn.number === 3);
      withItsAbility(game, saga);
      if (again) asNewObject(game, saga);
      settle(game);
      game.debugApplyEffect(B, { kind: "damage", target: 0, amount: 1 }, [ref(A)], { source: goblin });
      expect(life(game, A)).toBe(again ? 19 : 20);
    }
  });

  it("Shapeshifter: a number chosen for the one that left isn't the new one's", () => {
    for (const again of [false, true]) {
      const { game, a } = table();
      const shifter = spawn(game, "Shapeshifter");
      pickModes(a, 0);
      a.chooseNumberFn = () => 6;
      game.advanceUntil((s) => s.turn.number === 3);
      withItsAbility(game, shifter);
      if (again) asNewObject(game, shifter);
      settle(game);
      expect(pt(game, shifter)).toEqual(again ? { power: 0, toughness: 7 } : { power: 6, toughness: 1 });
    }
  });

  it("The Toymaker's Trap: the one that left doesn't offer its numbers again, and the new one has none (its ruling)", () => {
    const { game, a, b } = table();
    const trap = spawn(game, "The Toymaker's Trap");
    const offered: (readonly number[])[] = [];
    a.chooseNumberFn = (_view, offer) => {
      offered.push(offer.except ?? []);
      return offered.length;
    };
    b.chooseNumberFn = () => 5;
    for (const turn of [3, 5, 7]) {
      game.advanceUntil((s) => s.turn.number === turn);
      withItsAbility(game, trap);
      if (turn === 5) asNewObject(game, trap);
      settle(game);
    }
    expect(offered).toEqual([[], [1], []]);
  });

  it('Havengul Lich: "this creature" that gains the card\'s abilities isn\'t the one that came back', () => {
    for (const again of [false, true]) {
      const { game } = table();
      const lich = spawn(game, "Havengul Lich");
      lands(game, "Island", 4);
      const sorcerer = toGraveyard(game, "Prodigal Sorcerer", B);
      activate(game, lich, 0, { targets: [ref(sorcerer)], settle: false });
      if (again) asNewObject(game, lich);
      settle(game);
      cast(game, sorcerer, { via: "graveyard-permission" });
      expect(zone(game, sorcerer)).toBe("battlefield");
      expect(game.state.objects[lich].modifiers.flatMap((m) => m.grantsActivated ?? [])).toHaveLength(again ? 0 : 1);
    }
  });
});

it("a spell put back onto the stack keeps the additional cost it was cast for (Ertai's Meddling, rule 707.10)", () => {
  for (const costOption of [0, 1]) {
    const { game } = table();
    const victim = spawn(game, "Hill Giant", B);
    const fodder = spawn(game, "Grizzly Bears");
    game.state.objects[fodder].counters = { "+1/+1": 1 };
    lands(game, "Swamp", 1);
    lands(game, "Island", 2);
    const throwdown = toHand(game, "Lethal Throwdown");
    cast(game, throwdown, { targets: [ref(victim)], costOption, sacrifice: fodder, settle: false });
    cast(game, toHand(game, "Ertai's Meddling"), { targets: [ref(throwdown)], x: 1 });
    expect(zone(game, throwdown)).toBe("exile");
    toStep(game, "upkeep");
    const before = hand(game).length;
    settle(game);
    expect(zone(game, victim)).toBe("graveyard");
    // "If the modified creature was sacrificed, draw a card."
    expect(hand(game).length - before).toBe(costOption);
  }
});

describe("who puts a land onto the battlefield under Land Equilibrium (rule 614.1a)", () => {
  const landsOf = (game: Game, player: PlayerId): number =>
    game.battlefield.filter((id) => game.state.objects[id].controller === player && types(game, id).includes("land")).length;

  it("the player an instruction tells to, whoever cast the spell (Show and Tell)", () => {
    const { game, a, b } = table();
    spawn(game, "Land Equilibrium");
    lands(game, "Island", 3);
    lands(game, "Forest", 3, B);
    const plains = toHand(game, "Plains", B);
    pickModes(a);
    pickModes(b, 0);
    pickFromZone(b, plains);
    cast(game, toHand(game, "Show and Tell"));
    expect(landsOf(game, B)).toBe(3);
  });

  it("the player playing it, not its owner (Siphon Insight)", () => {
    const { game, a } = table();
    spawn(game, "Land Equilibrium");
    lands(game, "Island", 2);
    lands(game, "Swamp", 1);
    lands(game, "Forest", 3, B);
    const plains = toLibrary(game, "Plains", B);
    pickFromZone(a, plains);
    cast(game, toHand(game, "Siphon Insight"), { targets: [ref(B)] });
    game.dispatch({ type: "play-land", player: A, card: plains });
    settle(game);
    expect([landsOf(game, A), landsOf(game, B)]).toEqual([4, 3]);
  });

  it("and that player sacrifices, though its owner has the enchantment (Siphon Insight)", () => {
    const { game, b } = table();
    spawn(game, "Land Equilibrium");
    lands(game, "Forest", 3);
    lands(game, "Island", 2, B);
    lands(game, "Swamp", 1, B);
    game.advanceUntil((s) => s.turn.number === 2 && s.turn.step === "precombat-main" && s.priority.holder === B);
    const plains = toLibrary(game, "Plains");
    pickFromZone(b, plains);
    cast(game, toHand(game, "Siphon Insight", B), { player: B, targets: [ref(A)] });
    game.dispatch({ type: "play-land", player: B, card: plains });
    settle(game);
    expect([landsOf(game, A), landsOf(game, B)]).toEqual([3, 3]);
  });

  it("the player told to search for it, with more of the spell to come (Fertilid's Favor)", () => {
    const { game, b } = table();
    lands(game, "Forest", 4);
    lands(game, "Forest", 4, B);
    spawn(game, "Land Equilibrium");
    const plains = toLibrary(game, "Plains", B);
    pickFromZone(b, plains);
    cast(game, toHand(game, "Fertilid's Favor"), { targets: [ref(B), null] });
    expect(zone(game, plains)).not.toBe("library");
    expect(landsOf(game, B)).toBe(4);
  });

  it("counting the lands there were before any entered, a player's own two (Harrow)", () => {
    const { game, b } = table();
    lands(game, "Island", 4);
    const forests = lands(game, "Forest", 4, B);
    spawn(game, "Land Equilibrium");
    const found = [toLibrary(game, "Plains", B), toLibrary(game, "Swamp", B)];
    pickFromZone(b, ...found);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, toHand(game, "Harrow", B), { player: B, sacrifice: forests[0] });
    expect(found.map((id) => zone(game, id))).toEqual(["battlefield", "battlefield"]);
    expect(landsOf(game, B)).toBe(5);
  });

  it("or the other's, put there with it (Show and Tell)", () => {
    const { game, a, b } = table();
    lands(game, "Island", 3);
    lands(game, "Forest", 3, B);
    spawn(game, "Land Equilibrium");
    for (const [seat, player] of [[a, A], [b, B]] as const) {
      pickModes(seat, 0);
      pickFromZone(seat, toHand(game, "Plains", player));
    }
    cast(game, toHand(game, "Show and Tell"));
    expect([landsOf(game, A), landsOf(game, B)]).toEqual([4, 3]);
  });

  it("nobody for one that enters with it, whoever cast the spell (Show and Tell, rule 614.4)", () => {
    for (const caster of [A, B]) {
      const { game, a, b } = table();
      lands(game, "Island", 3);
      lands(game, "Island", 3, B);
      // On alice's turn, so the enchantment is put there before the land is.
      spawn(game, "Leyline of Anticipation", B);
      const equilibrium = toHand(game, "Land Equilibrium");
      const plains = toHand(game, "Plains", B);
      for (const [seat, card] of [[a, equilibrium], [b, plains]] as const) {
        pickModes(seat, 0);
        pickFromZone(seat, card);
      }
      if (caster === B) game.dispatch({ type: "pass-priority", player: A });
      cast(game, toHand(game, "Show and Tell", caster), { player: caster });
      expect([equilibrium, plains].map((id) => zone(game, id))).toEqual(["battlefield", "battlefield"]);
      expect(landsOf(game, B)).toBe(4);
    }
  });
});

describe("what a prevention shield does, in the question of which effect applies first (rule 616.1)", () => {
  const recorded = (a: ReturnType<typeof table>["a"]): ReplacementOrderOffer[] => {
    const asked: ReplacementOrderOffer[] = [];
    a.chooseReplacementOrderFn = (_view, offer) => {
      asked.push(offer);
      return offer.best;
    };
    return asked;
  };
  const wordsOf = (asked: readonly ReplacementOrderOffer[], name: string): string[] =>
    asked.flatMap((offer) => offer.options.filter((o) => o.name === name).map((o) => o.text));

  it('"the next time": all of it (Reverse Damage, under Furnace of Rath)', () => {
    const { game, a } = table();
    spawn(game, "Furnace of Rath", B);
    const sorcerer = spawn(game, "Prodigal Sorcerer");
    lands(game, "Plains", 3);
    pickPermanents(a, sorcerer);
    cast(game, toHand(game, "Reverse Damage"));
    const asked = recorded(a);
    activate(game, sorcerer, 0, { targets: [ref(A)] });
    expect(wordsOf(asked, "Reverse Damage")).toEqual(["prevents all of it"]);
  });

  it('"all damage this turn": all of it (Shielded Passage, on Phantom Centaur)', () => {
    const { game, a } = table();
    lands(game, "Forest", 4);
    lands(game, "Plains", 1);
    lands(game, "Mountain", 1);
    const centaur = toHand(game, "Phantom Centaur");
    cast(game, centaur);
    cast(game, toHand(game, "Shielded Passage"), { targets: [ref(centaur)] });
    const asked = recorded(a);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(centaur)] });
    expect(wordsOf(asked, "Shielded Passage")).toEqual(["prevents all of it"]);
  });
});

it('"that many" is how many there were, those that can\'t cause a trigger among them (Voracious Brood, Hushbringer)', () => {
  const { game } = table();
  const brood = spawn(game, "Voracious Brood");
  spawn(game, "Hushbringer");
  const bears = spawn(game, "Grizzly Bears");
  const blades = spawn(game, "Lizard Blades");
  const thopter = spawn(game, "Ornithopter");
  lands(game, "Forest", 6);
  activate(game, blades, 0, { targets: [ref(bears)] });
  expect([types(game, blades), types(game, thopter)].map((t) => t.includes("creature"))).toEqual([false, true]);
  const before = counters(game, brood);
  // Two creature cards at once. The Ornithopter's death can't cause the
  // trigger; the Blades, attached and no creature, can.
  cast(game, toHand(game, "Creeping Corrosion"));
  expect([blades, thopter].map((id) => zone(game, id))).toEqual(["graveyard", "graveyard"]);
  expect(counters(game, brood) - before).toBe(2);
});

describe("a permanent put on the bottom of its owner's library", () => {
  it("is several cards if it was mutated, in their owner's order (Condemn; rules 730.3a, 401.4)", () => {
    const { game, a } = table();
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Forest", 4);
    lands(game, "Plains", 1);
    pickModes(a, 0);
    cast(game, toHand(game, "Glowstone Recluse"), { overload: true, targets: [ref(bears)] });
    const { toughness } = pt(game, bears);
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    game.advanceUntil((s) => s.objects[bears].attacking !== null && s.priority.holder === A);
    const nameOf = (id: ObjectId): string => game.state.objects[id].cardName;
    let offered: readonly string[] = [];
    a.chooseFromZoneFn = (_view, eligible) => {
      offered = eligible.map(nameOf).sort();
      return eligible;
    };
    cast(game, toHand(game, "Condemn"), { targets: [ref(bears)] });
    expect(offered).toEqual(["Glowstone Recluse", "Grizzly Bears"]);
    expect(game.state.zones.perPlayer[A].library.slice(-2).map(nameOf).sort()).toEqual(["Glowstone Recluse", "Grizzly Bears"]);
    expect(life(game, A)).toBe(20 + toughness);
  });

  it("is removed, to the bots, as if it had been destroyed", () => {
    const { registry } = table().game;
    for (const name of ["Condemn", "Bant Charm", "Eternal Isolation"]) expect(isRemoval(registry.get(name)), name).toBe(true);
    expect(answersAPermanent(registry.get("Mystic Repeal"))).toBe(true);
    // "Target permanent you own" is no opponent's.
    expect([isRemoval, answersAPermanent].map((is) => is(registry.get("Reality Scramble")))).toEqual([false, false]);
  });
});

describe("what is exiled until a permanent leaves (rule 610.3)", () => {
  it("comes back with no ability of the permanent's, whichever face is up (Brutal Cathar // Moonrage Brute)", () => {
    const { game, a } = table();
    const giant = spawn(game, "Hill Giant", B);
    pickTargets(a, giant);
    const cathar = enter(game, "Brutal Cathar");
    expect(zone(game, giant)).toBe("exile");
    game.debugApplyEffect(A, { kind: "day-night", value: "night" });
    expect(printedCardName(game.state.objects[cathar])).toBe("Moonrage Brute");
    game.debugApplyEffect(B, { kind: "destroy", target: 0 }, [ref(cathar)]);
    expect(zone(game, giant)).toBe("battlefield");
    expect([...game.state.pendingTriggers, ...game.state.zones.shared.stack]).toEqual([]);
  });

  it("is shown with it, a card from a hand too (Kitesail Freebooter)", () => {
    const { game, a } = table({ openingHandSize: 0 });
    const card = toHand(game, "Divination", B);
    pickTargets(a, B);
    pickFromZone(a, card);
    const freebooter = enter(game, "Kitesail Freebooter");
    expect(zone(game, card)).toBe("exile");
    expect(game.viewFor(B).objects[freebooter]?.holding).toEqual([card]);
  });
});

describe("an ability does nothing to the permanent that came back (rule 400.7)", () => {
  it("Spellskite: no targets are changed (its ruling)", () => {
    for (const again of [false, true]) {
      const { game } = table();
      lands(game, "Mountain", 1);
      lands(game, "Island", 1);
      const bears = spawn(game, "Grizzly Bears");
      const skite = spawn(game, "Spellskite");
      const bolt = toHand(game, "Lightning Bolt");
      cast(game, bolt, { targets: [ref(bears)], settle: false });
      activate(game, skite, 0, { targets: [ref(bolt)], settle: false });
      if (again) asNewObject(game, skite);
      settle(game);
      expect([zone(game, bears), game.state.objects[skite].damageMarked]).toEqual(again ? ["graveyard", 0] : ["battlefield", 3]);
    }
  });

  it("Silverblade Paladin: neither creature becomes paired (rule 702.95c)", () => {
    for (const again of [false, true]) {
      const { game, a } = table();
      const bears = spawn(game, "Grizzly Bears");
      pickPermanents(a, bears);
      const paladin = enter(game, "Silverblade Paladin", A, { settle: false });
      withItsAbility(game, paladin);
      if (again) asNewObject(game, paladin);
      settle(game);
      expect(game.state.objects[bears].pairedWith ?? null).toBe(again ? null : paladin);
    }
  });

  it("Mobilizer Mech: it hasn't become crewed (rule 702.122e)", () => {
    for (const again of [false, true]) {
      const { game, a } = table();
      const [mech, other] = [spawn(game, "Mobilizer Mech"), spawn(game, "Mobilizer Mech")];
      const crew = spawn(game, "Hill Giant");
      pickTargets(a, other);
      game.dispatch({ type: "activate-ability", player: A, source: mech, abilityIndex: 0, targets: [], tap: [crew] });
      if (again) asNewObject(game, mech);
      settle(game);
      expect([mech, other].map((id) => types(game, id).includes("creature"))).toEqual([!again, !again]);
    }
  });

  it("Cloudform: it doesn't become an Aura, though the card is manifested (its ruling)", () => {
    for (const again of [false, true]) {
      const { game } = table();
      const top = toLibrary(game, "Hill Giant");
      const form = enter(game, "Cloudform", A, { settle: false });
      withItsAbility(game, form);
      if (again) asNewObject(game, form);
      settle(game);
      expect(zone(game, top)).toBe("battlefield");
      expect([zone(game, form), game.state.objects[form].attachedTo]).toEqual(["battlefield", again ? null : top]);
    }
  });

  // What each does to its own permanent once somebody has chosen something as
  // it resolves, or in the "when you do" that sets up.
  const chosen: readonly [card: string, read: (game: Game, id: ObjectId) => unknown, own: unknown, another: unknown][] = [
    ["Terrapact Intimidator", (game, id) => counters(game, id), 2, 0],
    ["Torrent Sculptor", (game, id) => counters(game, id), 1, 0],
    ["Bloodthirsty Adversary", (game, id) => counters(game, id), 1, 0],
    ["Puca's Eye", (game, id) => [...game.characteristics(id).colors].length, 1, 0],
    ["Conductive Machete", (game, id) => game.state.objects[id].attachedTo !== null, true, false],
    // "Scry 1, then reveal the top card … This creature gets -X/-X".
    ["Putrid Cyclops", (game, id) => pt(game, id).power, 1, 3],
  ];
  for (const [card, read, own, another] of chosen) {
    it(`${card}, after a choice made as its ability resolves`, () => {
      for (const again of [false, true]) {
        const { game, a, b } = table();
        lands(game, "Mountain", 3);
        toGraveyard(game, "Shock");
        toLibrary(game, "Grizzly Bears");
        a.chooseFromZoneFn = (_view, eligible) => eligible.slice(0, 1);
        pickModes(a, 0);
        pickModes(b, 1);
        const source = enter(game, card, A, { settle: false });
        withItsAbility(game, source);
        if (again) asNewObject(game, source);
        settle(game);
        expect(read(game, source)).toEqual(again ? another : own);
      }
    });
  }

  it("Mistform Dreamer: the type chosen isn't for the one that came back", () => {
    for (const again of [false, true]) {
      const { game, a } = table();
      lands(game, "Island", 1);
      a.chooseCreatureTypeFn = () => "Goblin";
      const dreamer = spawn(game, "Mistform Dreamer");
      activate(game, dreamer, 0, { settle: false });
      if (again) asNewObject(game, dreamer);
      settle(game);
      expect(subtypes(game, dreamer)).toEqual([again ? "Illusion" : "Goblin"]);
    }
  });

  it("Fog Elemental: the one that came back isn't sacrificed at end of combat (rule 603.7c)", () => {
    for (const again of [false, true]) {
      const { game, a } = table();
      const elemental = spawn(game, "Fog Elemental");
      a.declareAttackersFn = () => [{ attacker: elemental, defender: B }];
      game.advanceUntil((s) => s.turn.step === "declare-blockers" && s.priority.holder === A);
      if (again) asNewObject(game, elemental);
      toStep(game, "postcombat-main");
      expect(zone(game, elemental)).toBe(again ? "battlefield" : "graveyard");
    }
  });

  it("Phelia, Exuberant Shepherd: the counter at the end step isn't for the one that came back", () => {
    for (const again of [false, true]) {
      const { game, a } = table();
      const phelia = spawn(game, "Phelia, Exuberant Shepherd");
      const memnite = spawn(game, "Memnite");
      pickTargets(a, memnite);
      a.declareAttackersFn = () => [{ attacker: phelia, defender: B }];
      withItsAbility(game, phelia);
      if (again) asNewObject(game, phelia);
      toStep(game, "upkeep", B);
      expect([zone(game, memnite), counters(game, phelia)]).toEqual(["battlefield", again ? 0 : 1]);
    }
  });

  it("Wolverine, Best There Is: the one that came back hasn't dealt the damage the one before did", () => {
    for (const again of [false, true]) {
      const { game } = table();
      lands(game, "Wastes", 3);
      const wolverine = spawn(game, "Wolverine, Best There Is");
      const giant = spawn(game, "Hill Giant", B);
      activate(game, spawn(game, "Viridian Longbow"), 0, { targets: [ref(wolverine)] });
      activate(game, wolverine, 1, { targets: [ref(giant)], settle: false });
      if (again) asNewObject(game, wolverine);
      settle(game);
      expect(game.state.objects[giant].damageMarked).toBe(2);
      toStep(game, "upkeep", B);
      expect(counters(game, wolverine)).toBe(again ? 0 : 1);
    }
  });
});

describe("an ability asks what its source was attached to, or had chosen, of the permanent it came from (rule 608.2h)", () => {
  const lost: Record<string, (game: Game, id: ObjectId) => void> = {
    "still there": () => {},
    gone: (game, id) => void game.debugMove(id, "graveyard"),
    "back as a new object": asNewObject,
  };
  for (const [how, leave] of Object.entries(lost)) {
    it(`the creature Robe of Stars equipped phases out, the Robe ${how}`, () => {
      const { game } = table();
      lands(game, "Plains", 3);
      const bears = spawn(game, "Grizzly Bears");
      const robe = spawn(game, "Robe of Stars");
      activate(game, robe, 1, { targets: [ref(bears)] });
      expect(game.state.objects[robe].attachedTo).toBe(bears);
      activate(game, robe, 0, { settle: false });
      leave(game, robe);
      settle(game);
      expect(zone(game, bears)).toBe("phased-out");
    });
  }

  it("the type chosen for the Progenitor's Icon that left, not for the one that came back", () => {
    const { game } = table();
    lands(game, "Forest", 2);
    const icon = spawn(game, "Progenitor's Icon");
    game.state.objects[icon].chosenCreatureType = "Bear";
    activate(game, icon, 1, { settle: false });
    asNewObject(game, icon);
    game.state.objects[icon].chosenCreatureType = "Elf";
    settle(game);
    const [bear, elf] = [toHand(game, "Grizzly Bears"), toHand(game, "Llanowar Elves")];
    toStep(game, "end");
    expect([bear, elf].map((id) => playable(game, id))).toEqual([true, false]);
  });
});

describe('"other creatures" are all but the permanent the ability came from: the one that came back is another (rule 400.7)', () => {
  // What each says of the permanent with the source's id, still there and back as a new object.
  const after: readonly [card: string, read: (game: Game, id: ObjectId) => unknown, own: unknown, another: unknown][] = [
    ["End-Raze Forerunners", (game, id) => pt(game, id).power, 7, 9],
    ["Chaos Maw", (game, id) => game.state.objects[id].damageMarked, 0, 3],
    ["Desolation Giant", zone, "battlefield", "graveyard"],
    ["Denizen of the Deep", zone, "battlefield", "hand"],
    ["Sky Swallower", controller, A, B],
    ["Disciple of Bolas", zone, "battlefield", "graveyard"],
    ["Aviary Mechanic", zone, "battlefield", "hand"],
    ["Graven Dominator", (game, id) => pt(game, id).power, 4, 1],
    ["God-Eternal Rhonas", (game, id) => pt(game, id).power, 5, 10],
    ["Goldnight Redeemer", (game) => life(game), 20, 22],
  ];
  for (const [card, read, own, another] of after) {
    it(card, () => {
      for (const again of [false, true]) {
        const { game, a } = table();
        pickModes(a, 0);
        pickTargets(a, B);
        a.choosePermanentsFn = (_view, eligible) => eligible.slice(0, 1);
        const source = enter(game, card, A, { settle: false });
        withItsAbility(game, source);
        if (again) asNewObject(game, source);
        settle(game);
        expect(read(game, source)).toEqual(again ? another : own);
      }
    });
  }

  it("Worldgorger Dragon: the first one's ability exiles the second, for good", () => {
    const { game } = table();
    const bears = spawn(game, "Grizzly Bears");
    const dragon = enter(game, "Worldgorger Dragon", A, { settle: false });
    withItsAbility(game, dragon);
    blink(game, dragon);
    settle(game);
    // The second one's own ability had exiled the Bears, which its leaving returns.
    expect([zone(game, dragon), zone(game, bears)]).toEqual(["exile", "battlefield"]);
  });

  it("Apothecary Geist: the one that came back is another Spirit you control", () => {
    for (const again of [false, true]) {
      const { game } = table();
      const kami = spawn(game, "Kami of Ancient Law");
      const geist = enter(game, "Apothecary Geist", A, { settle: false });
      withItsAbility(game, geist);
      game.debugMove(kami, "graveyard");
      if (again) asNewObject(game, geist);
      settle(game);
      expect(life(game)).toBe(again ? 23 : 20);
    }
  });
});

describe('Teysa Karlov: a creature dying causes "put into your graveyard from anywhere" to trigger too', () => {
  it("Voracious Brood: twice for one that died, once for one milled", () => {
    const { game } = table();
    spawn(game, "Teysa Karlov");
    const brood = spawn(game, "Voracious Brood");
    destroy(game, spawn(game, "Grizzly Bears"));
    settle(game);
    expect(counters(game, brood)).toBe(2);
    toLibrary(game, "Grizzly Bears");
    game.debugApplyEffect(A, { kind: "mill", target: "you", amount: 1 });
    settle(game);
    expect(counters(game, brood)).toBe(3);
  });

  it("Countryside Crusher: twice for the Dryad Arbor, once for the Plains that went with it", () => {
    const { game } = table();
    spawn(game, "Teysa Karlov");
    const crusher = spawn(game, "Countryside Crusher");
    spawn(game, "Dryad Arbor");
    lands(game, "Plains", 4);
    lands(game, "Mountain", 4, B);
    cast(game, toHand(game, "Armageddon"));
    // Four Plains, and the Arbor twice.
    expect(counters(game, crusher)).toBe(6);
  });

  it("Serra Avatar's own ability, which triggers in the graveyard, is no permanent's: once", () => {
    const { game } = table();
    spawn(game, "Teysa Karlov");
    const avatar = spawn(game, "Serra Avatar");
    const from = game.state.eventLog.length;
    destroy(game, avatar);
    settle(game);
    expect(zone(game, avatar)).toBe("library");
    expect(game.state.eventLog.slice(from).filter((e) => e.type === "ability-triggered")).toHaveLength(1);
  });
});

it('"for the first time each turn" is of all of them at once, those that can\'t cause a trigger among them (Crawling Sensation, Hushbringer)', () => {
  const { game } = table();
  spawn(game, "Crawling Sensation");
  spawn(game, "Hushbringer");
  const arbor = spawn(game, "Dryad Arbor");
  lands(game, "Plains", 4);
  cast(game, toHand(game, "Armageddon"));
  expect(zone(game, arbor)).toBe("graveyard");
  expect(tokensNamed(game, "Insect Token", A)).toBe(1);
});

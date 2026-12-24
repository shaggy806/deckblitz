/**
 * The last of what a check of the most played cards against their text and
 * rulings found (2026-12-24): tokens created instead of others, one token of a
 * stack, one damage event, one search, and what isn't a target.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { viewFor } from "../view.js";
import {
  A, activate, B, C, cast, counters, D, hand, keywords, lands, life, named, nextTurn, pickFromZone, pickModes, pickPermanents, pt, ref, settle, spawn, table, toGraveyard, toHand, toLibrary, tokensNamed, toStep, types, zone,
} from "./harness.js";

const emptyHand = (game: Game, player = A): void => {
  for (const id of [...hand(game, player)]) game.debugMove(id, "library");
};
/** Plenty of blue, red and colorless mana floating. */
const mana = (game: Game): void => {
  for (const type of ["U", "R", "C"] as const) game.debugApplyEffect(A, { kind: "add-mana", mana: type, amount: 12 }, []);
};
const copies = (game: Game): number => game.eventsOfType("spell-copied").length;
/** Alice aims whatever new targets she's asked for at Bob. */
const newTargetsAtBob = (seat: ReturnType<typeof table>["a"]): void => {
  seat.chooseTargetsFn = (_view, _name, _specs, legal) =>
    legal.map((slot) => slot.find((t) => t.kind === "player" && t.player === B) ?? slot[0] ?? null);
};
const first = (_view: unknown, eligible: readonly string[]): readonly string[] => eligible.slice(0, 1);
const top = (game: Game): ObjectId => game.state.zones.shared.stack.at(-1)!;
/** What alice may aim `card`'s mode `mode` at. */
const aims = (game: Game, card: ObjectId, mode: number): string[] => {
  const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === card) as any;
  return offer.castModal.modes[mode].targetOptions[0].map((t: any) => t.object ?? t.player);
};

describe("\"create that many tokens\" of a `create-token-copy` of `{ each }`", () => {
  it("Second Harvest over three Goblins under Moonlit Meditation makes three copies of the enchanted creature", () => {
    const { game, a } = table();
    lands(game, "Forest", 4);
    const giant = spawn(game, "Hill Giant");
    game.debugApplyEffect(A, { kind: "create-token", token: "Goblin Token", count: 3 }, []);
    // Her next turn: its first tokens are Second Harvest's.
    nextTurn(game);
    nextTurn(game);
    game.state.objects[spawn(game, "Moonlit Meditation")].attachedTo = giant;
    a.chooseModesFn = () => [1];
    cast(game, toHand(game, "Second Harvest"));
    expect(tokensNamed(game, "Hill Giant", A)).toBe(3);
  });
});

describe("Tokens created instead: what else the effect says of its tokens still applies to them", () => {
  const YES = 1;
  /** Alice, on her turn, with a Hill Giant to copy in the place of the first tokens she would create, and lands for anything here. */
  const board = (by: "Esix, Fractal Bloom" | "Moonlit Meditation"): { game: Game; giant: ObjectId } => {
    const { game, a } = table();
    for (const land of ["Island", "Swamp", "Mountain", "Forest"]) lands(game, land, 8);
    const giant = spawn(game, "Hill Giant");
    if (by === "Moonlit Meditation") cast(game, toHand(game, by), { targets: [ref(giant)] });
    else spawn(game, by);
    pickModes(a, YES);
    pickPermanents(a, giant);
    return { game, giant };
  };
  /** The copies of Hill Giant made: how many, and what was said of them besides. */
  const made = (game: Game): readonly string[] => [
    ...new Set(
      named(game, "Hill Giant", A)
        .filter((id) => game.state.objects[id].isToken)
        .map((id) => `${game.state.objects[id].tapped ? "tapped" : "untapped"} ${pt(game, id).power}/${pt(game, id).toughness} ${[...keywords(game, id)].join(" ")}`.trim()),
    ),
  ];
  const copies = (game: Game): number => tokensNamed(game, "Hill Giant", A);

  for (const by of ["Moonlit Meditation", "Esix, Fractal Bloom"] as const) {
    const control = by === "Moonlit Meditation" ? "control: " : "";

    it(`${control}Army of the Damned, "thirteen tapped" tokens: tapped under ${by} too`, () => {
      const { game } = board(by);
      cast(game, toHand(game, "Army of the Damned"));
      expect(copies(game)).toBe(13);
      expect(made(game)).toEqual(["tapped 3/3"]);
    });

    it(`${control}Molten Duplication, "It gains haste until end of turn. Sacrifice it at the beginning of the next end step": ${by}`, () => {
      const { game } = board(by);
      cast(game, toHand(game, "Molten Duplication"), { targets: [ref(spawn(game, "Sol Ring"))] });
      expect(made(game)).toEqual(["untapped 3/3 haste"]);
      toStep(game, "end");
      settle(game);
      expect(copies(game)).toBe(0);
    });

    it(`${control}Fractal Summoning, "Put X +1/+1 counters on it": ${by}`, () => {
      const { game } = board(by);
      cast(game, toHand(game, "Fractal Summoning"), { x: 3 });
      expect(copies(game)).toBe(1);
      expect(made(game)).toEqual(["untapped 6/6"]);
    });
  }
});

describe("a copy another player's effect has you create is your token event (rule 614.1a)", () => {
  /** Alice, on her turn, casts `name` on her own Hill Giant beside `by`, taking its copies of bob's Craw Wurm wherever she is asked. */
  const beside = (name: string, who: typeof A): { asked: number; copies: number } => {
    const { game, a } = table();
    lands(game, "Swamp", 3);
    lands(game, "Island", 1);
    spawn(game, "Esix, Fractal Bloom", A);
    const giant = spawn(game, "Hill Giant", who);
    pickPermanents(a, spawn(game, "Craw Wurm", B));
    let asked = 0;
    a.chooseModesFn = () => {
      asked += 1;
      return [1];
    };
    cast(game, toHand(game, name), { targets: [ref(giant)] });
    return { asked, copies: tokensNamed(game, "Craw Wurm", A) };
  };

  it("Saw in Half, \"its controller creates two tokens\": asked of their own Esix, as by Pongify's Ape", () => {
    expect(beside("Pongify", A)).toEqual({ asked: 1, copies: 1 });
    expect(beside("Saw in Half", A)).toEqual({ asked: 1, copies: 2 });
  });

  it("Saw in Half on bob's creature: bob creates them, so alice isn't asked", () => {
    expect(beside("Saw in Half", B)).toEqual({ asked: 0, copies: 0 });
  });
});

describe("Return the Favor: \"Change the target of target spell or ability with a single target.\"", () => {
  it("Sneak Attack's \"sacrifice it at the beginning of the next end step\" has no target, so it can't be aimed at", () => {
    const { game, a } = table();
    lands(game, "Mountain", 4);
    const giant = toHand(game, "Hill Giant");
    pickFromZone(a, giant);
    pickModes(a, 0);
    activate(game, spawn(game, "Sneak Attack"), 0);
    const favor = toHand(game, "Return the Favor");
    game.advanceUntil((s) => s.turn.step === "end" && s.zones.shared.stack.length === 1 && s.priority.holder === A);
    expect(aims(game, favor, 0)).toContain(top(game)); // the first mode may copy it
    expect(aims(game, favor, 1)).not.toContain(top(game));
  });

  it("(the same cause) Great Train Heist's Treasure ability has none either: Siren Stormtamer can't counter it as one that targets bob", () => {
    const { game, a } = table();
    lands(game, "Mountain", 2);
    lands(game, "Island", 1, B);
    const siren = spawn(game, "Siren Stormtamer", B);
    const bears = spawn(game, "Grizzly Bears");
    cast(game, toHand(game, "Great Train Heist"), { modes: [2], targets: [ref(B)] });
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }] as any;
    // The Bears have hit bob, and the ability is on the stack.
    game.advanceUntil((s) => s.turn.step === "combat-damage" && s.zones.shared.stack.length === 1 && s.priority.holder === B && s.awaiting === null);
    expect(game.legalActions(B).filter((o: any) => o.kind === "activate-ability" && o.source === siren)).toHaveLength(0);
  });
});


// "If you would copy a spell one or more times, instead copy it that many times plus an additional time": once for the instruction.
describe("Twinning Staff: one additional copy for one instruction to copy, however its copies are aimed", () => {
  const boltUnderZevlor = (permanents: boolean): number => {
    const { game, a, players } = table({ players: 4, life: 40 });
    for (const p of players) emptyHand(game, p);
    spawn(game, "Twinning Staff");
    const zevlor = spawn(game, "Zevlor, Elturel Exile");
    if (permanents) for (const p of [C, D]) spawn(game, "Grizzly Bears", p);
    mana(game);
    activate(game, zevlor, 0);
    a.choosePermanentOrPlayerFn = (_view, offer) => offer.eligible.find((t) => t.kind === "player") ?? offer.eligible[0];
    newTargetsAtBob(a);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(B)] });
    return copies(game);
  };

  it("Twinning Staff with Zevlor: a copy for each of two other opponents and one more is three", () => {
    // Right where the second opponent has nothing but themself to be chosen, so nothing is asked for the second copy.
    expect(boltUnderZevlor(false)).toBe(3);
    expect(boltUnderZevlor(true)).toBe(3);
  });

  it("Twinning Staff with Radiate: a copy for each other permanent or player and one more", () => {
    const radiated = (staff: boolean): number => {
      const { game, a } = table({ life: 40 });
      for (const p of [A, B]) emptyHand(game, p);
      if (staff) spawn(game, "Twinning Staff");
      const giant = spawn(game, "Hill Giant", B);
      spawn(game, "Hill Giant", B);
      mana(game);
      const bolt = toHand(game, "Lightning Bolt");
      cast(game, bolt, { targets: [ref(giant)], settle: false });
      a.choosePermanentOrPlayerFn = (_view, offer) => offer.eligible[0];
      newTargetsAtBob(a);
      cast(game, toHand(game, "Radiate"), { targets: [ref(bolt)] });
      return copies(game);
    };
    // The other Giant, Alice and Bob.
    expect(radiated(false)).toBe(3);
    expect(radiated(true)).toBe(4);
  });

  it("Twinning Staff with Finale of Promise: 'copy each of those spells twice' is three copies of the one spell", () => {
    const finale = (staff: boolean): number => {
      const { game, a } = table({ life: 80 });
      emptyHand(game);
      if (staff) spawn(game, "Twinning Staff");
      mana(game);
      const bolt = toGraveyard(game, "Lightning Bolt");
      a.chooseCastNowFn = (_view, offer) => {
        const way = offer.casts.find((c) => c.card === bolt);
        return way === undefined || way.kind !== "cast-spell"
          ? null
          : { type: "cast-spell", player: A, card: bolt, targets: [ref(B)], via: way.via, free: true };
      };
      newTargetsAtBob(a);
      cast(game, toHand(game, "Finale of Promise"), { x: 10, targets: [ref(bolt), null] });
      return copies(game);
    };
    expect(finale(false)).toBe(2);
    expect(finale(true)).toBe(3);
  });
});

describe("Tempt with Discovery", () => {
  it("Tempt with Discovery: told to search more than once before the one shuffle, its caster searches once (rule 701.23h): an opponent's Archivist of Oghma", () => {
    const { game, a, b, c } = table({ players: 3 });
    spawn(game, "Archivist of Oghma", B); // "Whenever an opponent searches their library, you gain 1 life and draw a card."
    lands(game, "Forest", 4);
    pickModes(b);
    pickModes(c, 0);
    a.chooseFromZoneFn = first as never;
    c.chooseFromZoneFn = first as never;
    cast(game, toHand(game, "Tempt with Discovery"));
    expect(named(game, "Wastes", A)).toHaveLength(2);
    expect(named(game, "Wastes", C)).toHaveLength(1);
    // Alice searched, and Carol.
    expect(life(game, B)).toBe(22);
  });

  it("Tempt with Discovery: 'each player who searched a library this way shuffles', so not a caster who can't search (Ashiok, Dream Render)", () => {
    const { game, b } = table();
    spawn(game, "Ashiok, Dream Render", B); // "Spells and abilities your opponents control can't cause their controller to search their library."
    lands(game, "Forest", 4);
    pickModes(b, 0);
    b.chooseFromZoneFn = first as never;
    cast(game, toHand(game, "Tempt with Discovery"));
    const shuffles = (player: string): number => game.eventsOfType("library-shuffled").filter((e) => e.player === player).length;
    expect(named(game, "Wastes", A)).toHaveLength(0);
    expect(named(game, "Wastes", B)).toHaveLength(1);
    expect(shuffles(B)).toBe(1);
    expect(shuffles(A)).toBe(0);
  });

  it.each(["Firemind's Foresight", "Verdant Crescendo"])("%s: one search and one shuffle", (name) => {
    const { game, a } = table();
    spawn(game, "Archivist of Oghma", B);
    for (const land of ["Island", "Mountain", "Forest"]) lands(game, land, 4);
    a.chooseFromZoneFn = first as never;
    cast(game, toHand(game, name));
    expect(life(game, B)).toBe(21);
    expect(game.eventsOfType("library-shuffled").filter((e) => e.player === A)).toHaveLength(1);
  });

  it("Firemind's Foresight, \"then shuffle\": its caster shuffles even where they can't search (Ashiok, Dream Render)", () => {
    const { game } = table();
    spawn(game, "Ashiok, Dream Render", B);
    for (const land of ["Island", "Mountain"]) lands(game, land, 4);
    cast(game, toHand(game, "Firemind's Foresight"));
    expect(game.eventsOfType("library-shuffled").filter((e) => e.player === A)).toHaveLength(1);
  });
});

describe("Season of Gathering: \"Put a +1/+1 counter on a creature you control. It gains vigilance and trample until end of turn\"", () => {
  /** What alice's Soldiers are once she has cast it for one {P}, on the first creature she is offered: how many, power, keywords. */
  const seasoned = (soldiers: number): readonly string[] => {
    const { game, a } = table();
    lands(game, "Forest", 6);
    game.debugApplyEffect(A, { kind: "create-token", token: "Soldier Token", count: soldiers });
    settle(game);
    a.choosePermanentsFn = (_view, eligible) => [eligible[0]];
    cast(game, toHand(game, "Season of Gathering"), { modes: [0] });
    return named(game, "Soldier Token", A)
      .map((id) => `${game.state.objects[id].stackCount ?? 1} x ${pt(game, id).power}/${pt(game, id).toughness} ${counters(game, id)} ${[...keywords(game, id)].sort().join(" ")}`.trim())
      .sort();
  };

  it("control: of two Soldiers, one gets the counter and both keywords", () => {
    expect(seasoned(2)).toEqual(["1 x 1/1 0", "1 x 2/2 1 trample vigilance"]);
  });

  it("of ten Soldiers made at once too, and not the counter on one, vigilance on a second and trample on a third", () => {
    expect(seasoned(10)).toEqual(["1 x 2/2 1 trample vigilance", "9 x 1/1 0"]);
  });

  it("Urge to Feed: the Vampires it taps get the counters", () => {
    const { game, a } = table();
    lands(game, "Swamp", 2);
    game.debugApplyEffect(A, { kind: "create-token", token: "Lifelink Vampire Token", count: 10 });
    settle(game);
    a.choosePermanentsFn = (_view, eligible) => [eligible[0], eligible[0]];
    cast(game, toHand(game, "Urge to Feed"), { targets: [ref(spawn(game, "Hill Giant", B))] });
    const vampires = game.battlefield.map((id) => game.state.objects[id]).filter((o) => o.isToken);
    expect(vampires.map((o) => `${o.tapped ? "tapped" : "untapped"} ${counters(game, o.id)} x${o.stackCount ?? 1}`).sort()).toEqual([
      "tapped 1 x2",
      "untapped 0 x8",
    ]);
  });
});

/** Alice answers every riot with the +1/+1 counter; how often she was asked. */
const answersCounter = (seat: any): { asked: number } => {
  const seen = { asked: 0 };
  seat.chooseCreatureTypeFn = (_view: any, _source: any, options: readonly string[]) => {
    if (options.includes("Haste")) seen.asked += 1;
    return options.find((o) => o.includes("counter")) ?? options[0];
  };
  return seen;
};
/** What riot did as `id` entered. */
const riot = (game: any, id: any, seen: { asked: number }): { asked: number; counters: number; haste: boolean } => ({
  asked: seen.asked,
  counters: counters(game, id),
  haste: keywords(game, id).has("haste"),
});

const COUNTER = { asked: 1, counters: 1, haste: false };

const rhythm = (): any => {
  const t = table();
  const seen = answersCounter(t.a);
  return { ...t, seen, enchantment: spawn(t.game, "Rhythm of the Wild") };
};
describe("Rhythm of the Wild: every nontoken creature that enters has riot, its choice asked", () => {
  it("Rhythm of the Wild: a manifested card and a melded permanent have riot, its choice asked, as a card cast face down has", () => {
    // The board is right: the same face-down 2/2, cast.
    const morph = rhythm();
    lands(morph.game, "Forest", 3);
    const angel = toHand(morph.game, "Exalted Angel");
    cast(morph.game, angel, { via: "face-down" } as any);
    expect(riot(morph.game, angel, morph.seen)).toEqual(COUNTER);

    const manifest = rhythm();
    lands(manifest.game, "Plains", 2);
    const top = toLibrary(manifest.game, "Island");
    cast(manifest.game, toHand(manifest.game, "Soul Summons"));
    expect(zone(manifest.game, top)).toBe("battlefield");

    const meld = table();
    spawn(meld.game, "Gisela, the Broken Blade");
    spawn(meld.game, "Bruna, the Fading Light");
    spawn(meld.game, "Rhythm of the Wild");
    const meldSeen = answersCounter(meld.a);
    toStep(meld.game, "end");
    settle(meld.game);
    const creatures = meld.game.battlefield.filter((id: any) => types(meld.game, id).includes("creature"));
    expect(creatures).toHaveLength(1);

    expect({
      manifest: riot(manifest.game, top, manifest.seen),
      meld: riot(meld.game, creatures[0], meldSeen),
    }).toEqual({ manifest: COUNTER, meld: COUNTER });
  });

  it("two manifested by one instruction each choose, one after the other, and bob isn't told what either is", () => {
    const { game, seen } = rhythm();
    const second = toLibrary(game, "Forest");
    const first = toLibrary(game, "Island");
    game.debugApplyEffect(A, { kind: "manifest", who: "you", count: 2 }, []);
    expect(game.state.awaiting?.kind).toBe("choose-creature-type");
    expect(JSON.stringify(viewFor(game.state, game.registry, B).awaiting)).not.toContain("Island");
    settle(game);
    expect(seen.asked).toBe(2);
    for (const id of [first, second]) expect([zone(game, id), counters(game, id), keywords(game, id).has("haste")]).toEqual(["battlefield", 1, false]);
  });

  it("control: without it, a manifested land asks nothing", () => {
    const { game, a } = table();
    const seen = answersCounter(a);
    const top = toLibrary(game, "Island");
    game.debugApplyEffect(A, { kind: "manifest", who: "you" }, []);
    settle(game);
    expect(riot(game, top, seen)).toEqual({ asked: 0, counters: 0, haste: false });
  });
});

describe("Crackle with Power: 'deals five times X damage to each of up to X targets'", () => {
  it("Crackle with Power: one damage event, asked about whole (rules 608.2f, 616.1, 702.15e), as Boltwave's 'each opponent' is on the same board", () => {
    const { game, b, c } = table({ players: 3, life: 200 });
    spawn(game, "Soulfire Grand Master"); // instant and sorcery spells you control have lifelink
    const mate = spawn(game, "Ajani's Pridemate"); // a +1/+1 counter whenever you gain life
    spawn(game, "Torbran, Thane of Red Fell"); // plus 2
    spawn(game, "Fiery Emancipation"); // triple: the order of the two is the damaged player's to choose
    const asked: string[] = [];
    b.chooseReplacementOrderFn = (_view, offer) => {
      asked.push("bob");
      return offer.best;
    };
    c.chooseReplacementOrderFn = (_view, offer) => {
      asked.push("carol");
      return offer.best;
    };
    lands(game, "Mountain", 9);
    cast(game, toHand(game, "Boltwave"));
    expect(asked).toEqual(["bob", "carol"]);
    expect(counters(game, mate)).toBe(1);
    asked.length = 0;
    cast(game, toHand(game, "Crackle with Power"), { x: 2, targets: [ref(B), ref(C)] });
    // Alice gained life once more, not twice.
    expect(counters(game, mate)).toBe(2);
    expect(asked).toEqual(["bob", "carol"]);
  });

  it("Crackle with Power: a shield that covers two of the targets is shared out as its player says (rule 615.7), as it is against Earthquake", () => {
    const against = (spell: "Earthquake" | "Crackle with Power"): string => {
      const { game, b } = table({ life: 60 });
      const giant = spawn(game, "Hill Giant", B);
      lands(game, "Mountain", 11);
      lands(game, "Plains", 11, B);
      // Of the 10 it can prevent, none of the damage to him: all of it for his Giant.
      b.chooseNumberFn = (_view, offer) => offer.min;
      cast(
        game,
        toHand(game, spell),
        spell === "Earthquake" ? { x: 10, settle: false } : { x: 2, targets: [ref(B), ref(giant)], settle: false },
      );
      game.advanceUntil((s) => s.priority.holder === B);
      // "Prevent the next X damage that would be dealt to you and/or permanents you control this turn."
      cast(game, toHand(game, "Divine Deflection", B), { player: B, x: 10, targets: [ref(A)] });
      return zone(game, giant);
    };
    expect(against("Earthquake")).toBe("battlefield");
    expect(against("Crackle with Power")).toBe("battlefield");
  });
});

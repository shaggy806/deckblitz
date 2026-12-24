/**
 * What a read of the whole code found on 2026-12-23 about how things enter,
 * trigger and leave: one rule asked in several places, and one of them
 * forgetting something.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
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
  hand,
  lands,
  life,
  loyalty,
  named,
  nextTurn,
  pickFromZone,
  pickModes,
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
  tokensNamed,
  turnTotal,
  zone,
} from "./harness.js";

const nameOf = (game: Game, id: ObjectId): string => game.state.objects[id].copyOf ?? game.state.objects[id].cardName;

describe("cascade is for less than the spell's mana value as it is on the stack (rule 702.85a)", () => {
  it("an X spell's counts the X chosen (202.3e), countered in response to the cascade or not (Imoti)", () => {
    for (const countered of [false, true]) {
      const { game } = table();
      lands(game, "Wastes", 6);
      spawn(game, "Imoti, Celebrant of Bounty", A);
      // The Titan's mana value isn't less than 6; the Angel's 5 is.
      const angel = toLibrary(game, "Baneslayer Angel");
      const titan = toLibrary(game, "Primeval Titan");
      const one = toHand(game, "Endless One");
      cast(game, one, { x: 6, settle: false });
      if (countered) game.debugApplyEffect(B, { kind: "counter", target: 0 }, [ref(one)]);
      game.advanceUntil((s) => s.awaiting?.kind === "cast-now" || quiet(s));
      expect(game.state.awaiting).toMatchObject({ kind: "cast-now", player: A, cards: [angel] });
      expect(zone(game, titan)).toBe("exile");
      expect(zone(game, one)).toBe(countered ? "graveyard" : "stack");
    }
  });

  it("a prototyped one's is the cost it was cast for (718.3b; Maelstrom Nexus)", () => {
    const { game } = table();
    lands(game, "Swamp", 3);
    spawn(game, "Maelstrom Nexus", A);
    const bears = toLibrary(game, "Grizzly Bears");
    toLibrary(game, "Hill Giant"); // 4 isn't less than {1}{B}{B}'s 3, though it is than {7}'s
    cast(game, toHand(game, "Phyrexian Fleshgorger"), { prototype: true, settle: false });
    game.advanceUntil((s) => s.awaiting?.kind === "cast-now" || quiet(s));
    expect(game.state.awaiting).toMatchObject({ kind: "cast-now", cards: [bears] });
  });
});

describe("a permanent that enters under another player's control changed no hands (rule 110.2)", () => {
  /** Bob's Grizzly Bears, which alice has taken. */
  const stolenBears = (game: Game): ObjectId => {
    const bears = spawn(game, "Grizzly Bears", B);
    game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(bears)]);
    settle(game);
    return bears;
  };
  /** Each way onto the battlefield under a player who doesn't own the card:
   * what alice does with bob's. Returns the permanent. */
  const ways: Record<string, (t: ReturnType<typeof table>) => ObjectId> = {
    "a spell puts it there (Beacon of Unrest)": ({ game }) => {
      lands(game, "Swamp", 5);
      const bears = toGraveyard(game, "Grizzly Bears", B);
      cast(game, toHand(game, "Beacon of Unrest"), { targets: [ref(bears)] });
      return bears;
    },
    "an opponent's pick (Scrounge)": ({ game, b }) => {
      lands(game, "Swamp", 3);
      const ring = toGraveyard(game, "Sol Ring", B);
      pickFromZone(b, ring);
      cast(game, toHand(game, "Scrounge"), { targets: [ref(B)] });
      return ring;
    },
    "every graveyard's (Rise of the Dark Realms)": ({ game }) => {
      lands(game, "Swamp", 9);
      const bears = toGraveyard(game, "Grizzly Bears", B);
      cast(game, toHand(game, "Rise of the Dark Realms"));
      return bears;
    },
    "each opponent's pick (Dredge the Mire)": ({ game, b }) => {
      lands(game, "Swamp", 4);
      const bears = toGraveyard(game, "Grizzly Bears", B);
      pickFromZone(b, bears);
      cast(game, toHand(game, "Dredge the Mire"));
      return bears;
    },
    "a pile (Boneyard Parley)": ({ game, a, b }) => {
      lands(game, "Swamp", 7);
      const bears = toGraveyard(game, "Grizzly Bears", B);
      b.separatePilesFn = () => [[bears], []];
      a.choosePileFn = () => 0;
      cast(game, toHand(game, "Boneyard Parley"), { targets: [ref(bears)] });
      return bears;
    },
    "a land played (Siphon Insight)": ({ game, a }) => {
      lands(game, "Island", 1);
      lands(game, "Swamp", 1);
      const forest = toLibrary(game, "Forest", B);
      pickFromZone(a, forest);
      cast(game, toHand(game, "Siphon Insight"), { targets: [ref(B)] });
      game.dispatch({ type: "play-land", player: A, card: forest });
      settle(game);
      return forest;
    },
    "a spell cast (Siphon Insight)": ({ game, a }) => {
      lands(game, "Island", 1);
      lands(game, "Swamp", 1);
      lands(game, "Wastes", 2);
      const bears = toLibrary(game, "Grizzly Bears", B);
      pickFromZone(a, bears);
      cast(game, toHand(game, "Siphon Insight"), { targets: [ref(B)] });
      cast(game, bears, { via: "impulse" });
      return bears;
    },
    "manifested (Thieving Amalgam)": ({ game }) => {
      spawn(game, "Thieving Amalgam", A);
      const top = game.state.zones.perPlayer[B].library[0];
      nextTurn(game, "draw");
      return top;
    },
    "blinked, once stolen (Cloudshift)": ({ game }) => {
      lands(game, "Plains", 1);
      const bears = stolenBears(game);
      cast(game, toHand(game, "Cloudshift"), { targets: [ref(bears)] });
      return bears;
    },
    "returned from exile, once stolen (Cold Storage)": ({ game }) => {
      lands(game, "Wastes", 3);
      const bears = stolenBears(game);
      const storage = spawn(game, "Cold Storage", A);
      activate(game, storage, 0, { targets: [ref(bears)] });
      activate(game, storage, 1);
      return bears;
    },
    "after a restart (Karn Liberated)": ({ game }) => {
      const karn = spawn(game, "Karn Liberated", A);
      const bears = spawn(game, "Grizzly Bears", B);
      loyalty(game, karn, -3, { targets: [ref(bears)] });
      nextTurn(game);
      nextTurn(game);
      loyalty(game, karn, -14, { atLeast: 14 });
      return named(game, "Grizzly Bears")[0];
    },
  };
  for (const [way, put] of Object.entries(ways)) {
    it(way, () => {
      const t = table();
      const { game } = t;
      spawn(game, "Zidane, Tantalus Thief", B);
      const id = put(t);
      expect(zone(game, id)).toBe("battlefield");
      expect(controller(game, id)).toBe(A);
      // Taken from bob once where it was stolen first, and never as it entered.
      const taken = way.includes("once stolen") ? 1 : 0;
      expect(game.eventsOfType("control-changed").filter((e) => e.object === id).length).toBe(taken);
      expect(tokensNamed(game, "Treasure Token", B)).toBe(taken);
      // And hers it stays, turn after turn.
      nextTurn(game);
      expect(controller(game, id)).toBe(A);
    });
  }

  it("so Khârn the Betrayer, reanimated from bob's graveyard, draws him nothing", () => {
    const { game } = table();
    lands(game, "Swamp", 5);
    const kharn = toGraveyard(game, "Khârn the Betrayer", B);
    const before = hand(game, B).length;
    cast(game, toHand(game, "Beacon of Unrest"), { targets: [ref(kharn)] });
    expect(controller(game, kharn)).toBe(A);
    expect(hand(game, B).length).toBe(before);
  });

  it("a spell taken on the stack, its permanent entering under a third player (Xantcha, Sleeper Agent)", () => {
    const { game, b } = table({ players: 3 });
    lands(game, "Swamp", 2);
    lands(game, "Mountain", 1);
    spawn(game, "Zidane, Tantalus Thief", B);
    b.chooseCreatureTypeFn = (_view, _source, options) => options.find((o) => o === C) ?? options[0];
    const xantcha = toHand(game, "Xantcha, Sleeper Agent");
    cast(game, xantcha, { settle: false });
    game.debugApplyEffect(B, { kind: "gain-control-spell", target: 0 }, [ref(xantcha)]);
    settle(game);
    expect([zone(game, xantcha), controller(game, xantcha)]).toEqual(["battlefield", C]);
    expect(game.eventsOfType("control-changed").filter((e) => e.controller === C)).toEqual([]);
    expect(tokensNamed(game, "Treasure Token", B)).toBe(0);
  });
});

describe("the player a permanent enters under makes its choices as it enters (rules 110.2a, 614.12a)", () => {
  it("Drana, the Last Bloodchief: the defending player picks your Clone, you what it copies, and the counter is yours", () => {
    const { game, a, b } = table();
    const drana = spawn(game, "Drana, the Last Bloodchief", A);
    spawn(game, "Vorinclex, Monstrous Raider", A);
    const angel = spawn(game, "Baneslayer Angel", B);
    const elves = spawn(game, "Llanowar Elves", B);
    const clone = toGraveyard(game, "Clone", A);
    pickFromZone(b, clone);
    a.chooseCopyFn = () => angel;
    b.chooseCopyFn = () => elves;
    attack(game, a, [drana]);
    expect(nameOf(game, clone)).toBe("Baneslayer Angel");
    expect(controller(game, clone)).toBe(A);
    // Vorinclex doubles what its controller puts (rule 122.6a).
    expect(counters(game, clone)).toBe(2);
  });

  it("Scrounge: the opponent picks their Sculpting Steel, you what it copies", () => {
    const { game, a, b } = table();
    lands(game, "Swamp", 3);
    const ring = spawn(game, "Sol Ring", A);
    const orb = spawn(game, "Torpor Orb", B);
    const steel = toGraveyard(game, "Sculpting Steel", B);
    pickFromZone(b, steel);
    a.chooseCopyFn = () => ring;
    b.chooseCopyFn = () => orb;
    cast(game, toHand(game, "Scrounge"), { targets: [ref(B)] });
    expect(controller(game, steel)).toBe(A);
    expect(nameOf(game, steel)).toBe("Sol Ring");
  });

  it("Yavimaya Dryad: you find Murmuring Bosk, the player it enters under may reveal their Treefolk", () => {
    const { game, a, b } = table();
    const bosk = toLibrary(game, "Murmuring Bosk", A);
    toHand(game, "Treefolk Harbinger", A);
    toHand(game, "Treefolk Harbinger", B);
    const asked: PlayerId[] = [];
    a.revealForUntappedFn = (_view, _source, options) => (asked.push(A), options[0]);
    b.revealForUntappedFn = (_view, _source, options) => (asked.push(B), options[0]);
    pickTargets(a, B);
    pickModes(a, 0);
    pickFromZone(a, bosk);
    enter(game, "Yavimaya Dryad", A);
    expect(controller(game, bosk)).toBe(B);
    expect(asked).toEqual([B]);
  });

  it("Elemental Teachings: what the opponent leaves you is yours to choose for (Cavern of Souls)", () => {
    const { game, a, b } = table();
    lands(game, "Forest", 5);
    const cavern = toLibrary(game, "Cavern of Souls");
    const others = ["Island", "Swamp", "Mountain"].map((name) => toLibrary(game, name));
    pickFromZone(a, cavern, ...others);
    pickFromZone(b, others[0], others[1]);
    a.chooseCreatureTypeFn = () => "Elf";
    b.chooseCreatureTypeFn = () => "Goblin";
    cast(game, toHand(game, "Elemental Teachings"));
    expect(others.map((id) => zone(game, id))).toEqual(["graveyard", "graveyard", "battlefield"]);
    expect(controller(game, cavern)).toBe(A);
    expect(game.state.objects[cavern].chosenOnEnter).toBe("Elf");
  });

  it("Rinoa, Angel Wing: an opponent's creature returned under its owner's control asks its owner, who puts the counter", () => {
    const { game, a, b } = table();
    spawn(game, "Rinoa, Angel Wing", A);
    spawn(game, "Vorinclex, Monstrous Raider", A);
    const automaton = spawn(game, "Adaptive Automaton", B);
    game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(automaton)]);
    game.state.objects[automaton].summoningSick = false;
    const wall = spawn(game, "Hill Giant", B);
    b.declareBlockersFn = () => [{ blocker: wall, attacker: automaton }];
    a.chooseCreatureTypeFn = () => "Goblin";
    b.chooseCreatureTypeFn = () => "Elf";
    pickModes(a, 0);
    attack(game, a, [automaton]);
    expect(zone(game, automaton)).toBe("battlefield");
    expect(controller(game, automaton)).toBe(B);
    expect(game.state.objects[automaton].chosenOnEnter).toBe("Elf");
    // Alice's Vorinclex halves what an opponent puts: half of one is none.
    expect(counters(game, automaton, "flying")).toBe(0);
  });

  it("Death or Glory: a Clone in the pile that returns copies something, the other pile exiled first", () => {
    const { game, a, b } = table();
    lands(game, "Plains", 5);
    const angel = spawn(game, "Baneslayer Angel", B);
    const clone = toGraveyard(game, "Clone", A);
    const double = toGraveyard(game, "Body Double", A);
    const giant = toGraveyard(game, "Hill Giant", A);
    const wurm = toGraveyard(game, "Craw Wurm", B);
    a.separatePilesFn = () => [[clone, double], [giant]];
    b.choosePileFn = () => 1;
    a.chooseCopyFn = () => angel;
    // Body Double copies a card in a graveyard, where the Giant no longer is.
    const body = pickFromZone(a, wurm);
    cast(game, toHand(game, "Death or Glory"));
    expect(zone(game, giant)).toBe("exile");
    expect([clone, double].map((id) => nameOf(game, id))).toEqual(["Baneslayer Angel", "Craw Wurm"]);
    expect(body.offered).toContain(wurm);
    expect(body.offered).not.toContain(giant);
  });

  it("Boneyard Parley: you choose for an opponent's Clone, and the rest goes to graveyards once it's in", () => {
    const { game, a, b } = table();
    lands(game, "Swamp", 7);
    const angel = spawn(game, "Baneslayer Angel", B);
    const elves = spawn(game, "Llanowar Elves", B);
    const clone = toGraveyard(game, "Clone", B);
    const giant = toGraveyard(game, "Hill Giant", A);
    b.separatePilesFn = () => [[clone], [giant]];
    a.choosePileFn = () => 0;
    a.chooseCopyFn = () => {
      expect(zone(game, giant)).toBe("exile");
      return angel;
    };
    b.chooseCopyFn = () => elves;
    cast(game, toHand(game, "Boneyard Parley"), { targets: [ref(clone), ref(giant)] });
    expect(nameOf(game, clone)).toBe("Baneslayer Angel");
    expect(controller(game, clone)).toBe(A);
    expect(zone(game, giant)).toBe("graveyard");
  });
});

describe("a card entering at the same time can't be chosen to go elsewhere (rule 614.13a)", () => {
  it("Death or Glory: The Mimeoplasm is offered bob's graveyard, not the cards returning beside it", () => {
    const { game, a, b } = table();
    lands(game, "Plains", 5);
    const ooze = toGraveyard(game, "The Mimeoplasm", A);
    const beside = [toGraveyard(game, "Craw Wurm", A), toGraveyard(game, "Hill Giant", A)];
    const his = [toGraveyard(game, "Serra Angel", B), toGraveyard(game, "Grizzly Bears", B)];
    a.separatePilesFn = () => [[ooze, ...beside], []];
    b.choosePileFn = () => 1;
    const asked: (readonly ObjectId[])[] = [];
    a.chooseFromZoneFn = (_view, eligible) => (asked.push(eligible), asked.length === 1 ? eligible.slice(0, 2) : [eligible[0]]);
    cast(game, toHand(game, "Death or Glory"));
    expect(asked[0]).toEqual(his);
    expect(beside.map((id) => zone(game, id))).toEqual(["battlefield", "battlefield"]);
    expect(his.map((id) => zone(game, id))).toEqual(["exile", "exile"]);
    expect([nameOf(game, ooze), counters(game, ooze)]).toEqual(["Serra Angel", 2]);
  });

  it("Rise of the Dark Realms: Sutured Ghoul is offered nothing where everything rises", () => {
    const { game, a } = table();
    lands(game, "Swamp", 9);
    const ghoul = toGraveyard(game, "Sutured Ghoul", A);
    const giant = toGraveyard(game, "Hill Giant", A);
    const asked = pickFromZone(a, giant);
    cast(game, toHand(game, "Rise of the Dark Realms"));
    expect(asked.offered).toEqual([]);
    expect(zone(game, giant)).toBe("battlefield");
    expect(zone(game, ghoul)).toBe("graveyard"); // a 0/0
  });

  it("Exhume: The Mimeoplasm can't exile the creature bob puts there with it", () => {
    const { game, a, b } = table();
    lands(game, "Swamp", 2);
    const ooze = toGraveyard(game, "The Mimeoplasm", A);
    const bears = toGraveyard(game, "Grizzly Bears", A);
    const wurm = toGraveyard(game, "Craw Wurm", B);
    const angel = toGraveyard(game, "Serra Angel", B);
    const asked: (readonly ObjectId[])[] = [];
    a.chooseFromZoneFn = (_view, eligible) => (asked.push(eligible), [[ooze], eligible.slice(0, 2), [angel]][asked.length - 1]);
    pickFromZone(b, wurm);
    cast(game, toHand(game, "Exhume"));
    expect(asked[1]).toEqual([bears, angel]);
    expect(controller(game, wurm)).toBe(B);
    expect([nameOf(game, ooze), counters(game, ooze)]).toEqual(["Serra Angel", 2]);
  });

  it("Living Death: Ulamog's Despoiler can't process the cards returning with it", () => {
    const { game, a } = table();
    lands(game, "Swamp", 5);
    const despoiler = toGraveyard(game, "Ulamog's Despoiler", A);
    const his = [toGraveyard(game, "Hill Giant", B), toGraveyard(game, "Grizzly Bears", B)];
    const asked = pickFromZone(a, ...his);
    cast(game, toHand(game, "Living Death"));
    expect(asked.offered).toEqual([]);
    expect([despoiler, ...his].map((id) => zone(game, id))).toEqual(["battlefield", "battlefield", "battlefield"]);
  });

  it("Tooth and Nail: nor is one discarded to Indominus Rex, or revealed for amplify (702.38a)", () => {
    for (const [first, second, third] of [
      ["Indominus Rex, Alpha", "Grizzly Bears", "Hill Giant"],
      ["Kilnmouth Dragon", "Shivan Dragon", "Shivan Dragon"],
    ]) {
      const { game, a } = table();
      lands(game, "Forest", 7);
      const both = [toHand(game, first), toHand(game, second)];
      const left = toHand(game, third);
      const asked: (readonly ObjectId[])[] = [];
      a.chooseFromZoneFn = (_view, eligible) => (asked.push(eligible), asked.length === 1 ? both : eligible);
      cast(game, toHand(game, "Tooth and Nail"), { modes: [1] });
      expect(asked[1]).toEqual([left]);
      expect(both.map((id) => zone(game, id))).toEqual(["battlefield", "battlefield"]);
    }
  });

  it("Boneyard Parley: an Ulamog's Despoiler may take the other pile's cards, which then aren't put away again (400.7)", () => {
    for (const together of [false, true]) {
      const { game, a, b } = table();
      lands(game, "Swamp", 7);
      const despoiler = toGraveyard(game, "Ulamog's Despoiler", B);
      const his = [toGraveyard(game, "Hill Giant", B), toGraveyard(game, "Grizzly Bears", B)];
      spawn(game, "Syr Konrad, the Grim", A);
      b.separatePilesFn = () => (together ? [[despoiler, ...his], []] : [[despoiler], his]);
      a.choosePileFn = () => 0;
      const asked = pickFromZone(a, ...his);
      cast(game, toHand(game, "Boneyard Parley"), { targets: [despoiler, ...his].map(ref) });
      expect(asked.offered).toEqual(together ? [] : his);
      expect(his.map((id) => zone(game, id))).toEqual(together ? ["battlefield", "battlefield"] : ["graveyard", "graveyard"]);
      expect(counters(game, despoiler)).toBe(together ? 0 : 4);
      // Syr Konrad: 1 damage for each creature card put into a graveyard.
      expect(life(game, B)).toBe(together ? 20 : 18);
    }
  });
});

describe("a delayed 'whenever that creature deals damage' is one trigger for all it hits at once (rule 603.2c)", () => {
  it("Tamiyo, Field Researcher: one card for a creature blocked by two, and one for each creature", () => {
    const { game, a, b } = table();
    const tamiyo = spawn(game, "Tamiyo, Field Researcher", A);
    const wurm = spawn(game, "Craw Wurm", A);
    const giant = spawn(game, "Hill Giant", A);
    const blockers = [spawn(game, "Grizzly Bears", B), spawn(game, "Grizzly Bears", B)];
    loyalty(game, tamiyo, 1, { targets: [ref(wurm), ref(giant)] });
    b.declareBlockersFn = () => blockers.map((blocker) => ({ blocker, attacker: wurm }));
    const before = hand(game).length;
    attack(game, a, [wurm, giant]);
    expect(blockers.map((id) => zone(game, id))).toEqual(["graveyard", "graveyard"]);
    expect(hand(game).length).toBe(before + 2);
  });

  it("Vigorous Charge: a blocked trampler's whole damage is one gain", () => {
    const { game, a, b } = table();
    lands(game, "Forest", 1);
    lands(game, "Plains", 1);
    const wurm = spawn(game, "Craw Wurm", A);
    const pridemate = spawn(game, "Ajani's Pridemate", A);
    const bears = spawn(game, "Grizzly Bears", B);
    cast(game, toHand(game, "Vigorous Charge"), { targets: [ref(wurm)], kicked: true });
    b.declareBlockersFn = () => [{ blocker: bears, attacker: wurm }];
    attack(game, a, [wurm]);
    expect(life(game, B)).toBe(16);
    expect(life(game, A)).toBe(26);
    expect(counters(game, pridemate)).toBe(1);
  });
});

describe("'each creature deals 1 damage to its controller' is one event (rule 120.1; Rakdos Charm)", () => {
  /** Alice casts the Charm's third mode with bob controlling three creatures. */
  const charm = (game: Game): void => {
    lands(game, "Swamp", 1);
    lands(game, "Mountain", 1);
    for (let i = 0; i < 3; i += 1) spawn(game, "Grizzly Bears", B);
    cast(game, toHand(game, "Rakdos Charm"), { modes: [2] });
  };

  it("bob lost 3 at once, never exactly 1 (Ob Nixilis, Captive Kingpin)", () => {
    const { game } = table();
    const nixilis = spawn(game, "Ob Nixilis, Captive Kingpin", A);
    charm(game);
    expect([life(game, A), life(game, B)]).toEqual([19, 17]);
    expect(counters(game, nixilis)).toBe(0);
  });

  it("he was dealt damage once (Grievous Wound, Chandra's Spitfire)", () => {
    const { game } = table();
    lands(game, "Swamp", 5);
    cast(game, toHand(game, "Grievous Wound"), { targets: [ref(B)] });
    const spitfire = spawn(game, "Chandra's Spitfire", A);
    charm(game);
    expect(life(game, B)).toBe(8); // 20, 17, then half of 17 rounded up
    expect(pt(game, spitfire).power).toBe(4);
  });

  it("nor three times by his three enchantments (Aura Barbs)", () => {
    const { game } = table();
    lands(game, "Mountain", 3);
    for (let i = 0; i < 3; i += 1) spawn(game, "Glorious Anthem", B);
    const spitfire = spawn(game, "Chandra's Spitfire", A);
    cast(game, toHand(game, "Aura Barbs"));
    expect(life(game, B)).toBe(14);
    expect(pt(game, spitfire).power).toBe(4);
  });
});

describe("a stack of tokens deals damage as its tokens would one by one (Rakdos Charm)", () => {
  /** `count` tokens made at once: eight or more are kept as one stack. */
  const made = (game: Game, name: string, count: number, player: PlayerId): ObjectId => {
    game.debugApplyEffect(player, { kind: "create-token", token: name, count });
    const [first] = named(game, name, player);
    expect(game.state.objects[first].stackCount ?? 1).toBe(count < 8 ? 1 : count);
    return first;
  };
  /** Each creature deals 1 damage to its controller, bob controlling `count`
   * of a token. `cards` are there too, each under its player, and a shield
   * over bob for the next `shield` damage. */
  const charm = (
    cards: Readonly<Record<string, PlayerId>>,
    token: string,
    count: number,
    shield = 0,
    before: (t: ReturnType<typeof table>) => void = () => {},
  ): { game: Game; ids: readonly ObjectId[]; lost: number; gained: readonly number[] } => {
    const t = table({ life: 40 });
    const { game } = t;
    lands(game, "Swamp", 1);
    lands(game, "Mountain", 1);
    made(game, token, count, B);
    const ids = Object.entries(cards).map(([name, player]) => spawn(game, name, player));
    if (shield > 0) game.debugApplyEffect(B, { kind: "prevent-damage", target: 0, amount: shield }, [ref(B)]);
    before(t);
    cast(game, toHand(game, "Rakdos Charm"), { modes: [2] });
    const gained = game.eventsOfType("life-changed").flatMap((e) => (e.player === B && e.delta > 0 ? [e.delta] : []));
    return { game, ids, lost: 40 - life(game, B), gained };
  };
  /** 120 of a token attack bob, more than attack token by token, with the
   * creatures of `beside`; alice's `cards` watch. */
  const swing = (
    cards: readonly string[],
    token: string,
    opts: { shield?: number; beside?: string; before?: (t: ReturnType<typeof table>) => void } = {},
  ): { game: Game; ids: readonly ObjectId[]; dealt: number; gained: readonly number[] } => {
    const t = table({ life: 200 });
    const { game, a } = t;
    const ids = cards.map((name) => spawn(game, name, A));
    const attackers = [made(game, token, 120, A), ...(opts.beside === undefined ? [] : [spawn(game, opts.beside, A)])];
    for (const id of attackers) game.state.objects[id].summoningSick = false;
    if (opts.shield !== undefined) game.debugApplyEffect(B, { kind: "prevent-damage", target: 0, amount: opts.shield }, [ref(B)]);
    opts.before?.(t);
    attack(game, a, attackers);
    const gained = game.eventsOfType("life-changed").flatMap((e) => (e.player === A && e.delta > 0 ? [e.delta] : []));
    return { game, ids, dealt: 200 - life(game, B), gained };
  };
  const each = (amount: number, times: number): readonly number[] => Array<number>(times).fill(amount);

  it("'that much' is one token's, once for each (Justice, Essence Sliver)", () => {
    for (const count of [7, 12]) {
      expect(charm({ Justice: A }, "Goblin Token", count).lost).toBe(2 * count);
      expect(charm({ "Essence Sliver": A }, "Sliver Token", count).gained).toEqual(each(1, count));
    }
  });

  it("so too for a stack too big to attack token by token (Noble Purpose)", () => {
    const { game, ids, dealt, gained } = swing(["Noble Purpose", "Ajani's Pridemate"], "Goblin Token");
    expect([dealt, gained]).toEqual([120, each(1, 120)]);
    expect(counters(game, ids[1])).toBe(120);
  });

  it("a shield too small for all of them covers some, whose damage is nothing (rule 615.7)", () => {
    for (const count of [7, 12]) {
      expect(charm({ "Essence Sliver": A }, "Sliver Token", count, 3).gained).toEqual(each(1, count - 3));
      // The three it covered dealt bob none, and stay (Dissipation Field).
      expect(tokensNamed(charm({ "Dissipation Field": B }, "Goblin Token", count, 3).game, "Goblin Token", B)).toBe(3);
      // The rest is doubled, or 1 more, and what was all prevented isn't.
      expect(charm({ "Essence Sliver": A, "Dictate of the Twin Gods": A }, "Sliver Token", count, 3).gained).toEqual(each(2, count - 3));
      expect(charm({ "Embermaw Hellion": B }, "Goblin Token", count, 3).lost).toBe(2 * (count - 3) + 1);
    }
    const { dealt, gained } = swing(["Noble Purpose"], "Goblin Token", { shield: 3 });
    expect([dealt, gained]).toEqual([117, each(1, 117)]);
  });

  it("as many of them as its player has it cover", () => {
    const asked: (readonly (number | undefined)[])[] = [];
    const { dealt, gained } = swing(["Noble Purpose"], "Goblin Token", {
      shield: 3,
      beside: "Grizzly Bears",
      before: ({ b }) => (b.chooseNumberFn = (_view, offer) => (asked.push([offer.min, offer.max]), 2)),
    });
    // Two of the Goblins' 120, and so 1 of the Bears' 2.
    expect(asked).toEqual([[1, 3]]);
    expect([dealt, gained]).toEqual([119, each(1, 119)]);
  });

  it("a lifelinker's gain is its own (702.15e): Ajani's Pridemate grows for each", () => {
    for (const count of [7, 12]) {
      const { game, ids, gained } = charm({ "Ajani's Pridemate": B }, "Lifelink Vampire Token", count);
      expect(gained).toEqual(each(1, count));
      expect(counters(game, ids[0])).toBe(count);
      expect(charm({}, "Lifelink Vampire Token", count, 3).gained).toEqual(each(1, count - 3));
    }
    const { game, ids, gained } = swing(["Ajani's Pridemate"], "Lifelink Vampire Token");
    expect(gained).toEqual(each(1, 120));
    expect(counters(game, ids[0])).toBe(120);
  });

  it("wherever the damage is moved to (Palisade Giant)", () => {
    for (const count of [7, 12]) {
      const { lost, gained } = charm({ "Palisade Giant": B }, "Lifelink Vampire Token", count);
      expect([lost, gained]).toEqual([-count, each(1, count)]);
    }
  });

  it("and to several players, a gain for all each token deals (Lukka, Coppercoat Outcast)", () => {
    for (const count of [7, 12]) {
      const { game } = table({ players: 3 });
      const lukka = spawn(game, "Lukka, Coppercoat Outcast", A);
      made(game, "Lifelink Vampire Token", count, A);
      game.debugApplyEffect(B, { kind: "prevent-damage", target: 0, amount: 3 }, [ref(B)]);
      loyalty(game, lukka, -7, { atLeast: 7 });
      expect([life(game, B), life(game, C)]).toEqual([23 - count, 20 - count]);
      const gained = game.eventsOfType("life-changed").flatMap((e) => (e.player === A ? [e.delta] : []));
      // Three of them dealt bob nothing.
      expect([...gained].sort()).toEqual([...each(1, 3), ...each(2, count - 3)]);
    }
  });

  it("with first strike, one split off meanwhile has dealt its damage (rule 510.4)", () => {
    expect(swing(["Stensia Masquerade"], "Goblin Token", { shield: 3 }).dealt).toBe(117);
    // Each Vampire gets a +1/+1 counter between the two steps.
    expect(swing(["Stensia Masquerade"], "Lifelink Vampire Token").dealt).toBe(120);
  });

  it("a source of bob's choice is one of them (Circle of Protection: Red)", () => {
    for (const count of [7, 12]) {
      const { lost } = charm({ "Circle of Protection: Red": B }, "Goblin Token", count, 0, ({ game, b }) => {
        lands(game, "Plains", 1, B);
        b.choosePermanentsFn = (_view, eligible) => [named(game, "Goblin Token", B).find((id) => eligible.includes(id))!];
        game.dispatch({ type: "pass-priority", player: A });
        activate(game, named(game, "Circle of Protection: Red", B)[0], 0, { player: B });
      });
      expect(lost).toBe(count - 1);
    }
  });

  it("what comes with preventing it is done for each (Nine Lives, Comeuppance)", () => {
    for (const count of [7, 8]) {
      const { game, ids, lost } = charm({ "Nine Lives": B }, "Goblin Token", count);
      expect([lost, counters(game, ids[0], "incarnation")]).toEqual([0, count]);
    }
    const { game, dealt } = swing([], "Goblin Token", {
      before: ({ game }) => {
        lands(game, "Plains", 4, B);
        game.dispatch({ type: "pass-priority", player: A });
        cast(game, toHand(game, "Comeuppance", B), { player: B });
      },
    });
    expect([dealt, tokensNamed(game, "Goblin Token", A)]).toEqual([0, 0]); // each is dealt its 1
  });

  it("so are infect's counters given (rule 120.3b), each one halved to none by Vorinclex", () => {
    for (const count of [7, 12]) {
      const { game } = charm({ "Vorinclex, Monstrous Raider": A }, "Phyrexian Insect Token", count);
      expect(game.state.players[B].counters.poison ?? 0).toBe(0);
    }
  });

  it("the life it costs is a loss for each (Exquisite Blood)", () => {
    for (const count of [7, 12]) {
      const { game } = charm({ "Exquisite Blood": A }, "Goblin Token", count);
      expect(game.eventsOfType("life-changed").flatMap((e) => (e.player === A ? [e.delta] : []))).toEqual(each(1, count));
    }
  });
});

describe("damage several sources deal at once is prevented as one event, in combat or not (the Phantoms' ruling)", () => {
  it("Moonlight Hunt takes one counter from Phantom Nantuko, or one shield counter", () => {
    for (const [name, counter] of [["Phantom Nantuko", "+1/+1"], ["Grizzly Bears", "shield"]]) {
      for (const wolves of [3, 12]) {
        const { game } = table();
        lands(game, "Forest", 2);
        const it = enter(game, name, B);
        game.state.objects[it].counters[counter] = 2;
        game.debugApplyEffect(A, { kind: "create-token", token: "Wolf Token", count: wolves });
        cast(game, toHand(game, "Moonlight Hunt"), { targets: [ref(it)] });
        expect([zone(game, it), counters(game, it, counter)]).toEqual(["battlefield", 1]);
      }
    }
  });

  it("Purity gains life for it once", () => {
    for (const count of [3, 12]) {
      const { game } = table();
      lands(game, "Swamp", 1);
      lands(game, "Mountain", 1);
      spawn(game, "Purity", B);
      game.debugApplyEffect(B, { kind: "create-token", token: "Goblin Token", count });
      cast(game, toHand(game, "Rakdos Charm"), { modes: [2] });
      expect(game.eventsOfType("life-changed").map((e) => [e.player, e.delta])).toEqual([[B, count + 1]]);
    }
  });
});

describe("a harmonized spell is exiled any time it would leave the stack (rule 702.180a)", () => {
  it("whatever would send it to a hand or a library (Remand, Unsubstantiate, Memory Lapse)", () => {
    for (const answer of ["Remand", "Unsubstantiate", "Memory Lapse"]) {
      const { game } = table();
      lands(game, "Forest", 4);
      lands(game, "Island", 2, B);
      const rhythm = toGraveyard(game, "Nature's Rhythm", A);
      cast(game, rhythm, { via: "harmonize", x: 0, settle: false });
      game.advanceUntil((s) => s.priority.holder === B);
      cast(game, toHand(game, answer, B), { player: B, targets: [ref(rhythm)] });
      expect(`${answer}: ${zone(game, rhythm)}`).toBe(`${answer}: exile`);
    }
  });

  it("bought back too (Songcrafter Mage and Capsize)", () => {
    const { game, a } = table();
    lands(game, "Island", 6);
    const bears = spawn(game, "Grizzly Bears", B);
    const capsize = toGraveyard(game, "Capsize", A);
    pickTargets(a, capsize);
    enter(game, "Songcrafter Mage", A);
    cast(game, capsize, { via: "harmonize", kicked: true, targets: [ref(bears)] });
    expect(zone(game, bears)).toBe("hand");
    expect(zone(game, capsize)).toBe("exile");
  });

  it("so nothing is asked where a library would have it instead of the graveyard (Wheel of Sun and Moon)", () => {
    const { game, a } = table();
    lands(game, "Forest", 6);
    const rhythm = toGraveyard(game, "Nature's Rhythm", A);
    cast(game, toHand(game, "Wheel of Sun and Moon"), { targets: [ref(A)] });
    let asked = 0;
    a.chooseModesFn = () => ((asked += 1), [0]);
    cast(game, rhythm, { via: "harmonize", x: 0 });
    expect(asked).toBe(0);
    expect(zone(game, rhythm)).toBe("exile");
  });
});

describe("'whenever one or more … enter' is caused by every one of them (rule 603.2d)", () => {
  it("Gandalf the White doubles it for the Food, though the Human was announced first (Vault 101, Marneus Calgar)", () => {
    const { game } = table();
    lands(game, "Plains", 4);
    spawn(game, "Gandalf the White", A);
    spawn(game, "Marneus Calgar", A);
    const drawn = turnTotal(game.state, A, "card-drawn");
    cast(game, toHand(game, "Vault 101: Birthday Party"));
    expect([tokensNamed(game, "Human Soldier Token"), tokensNamed(game, "Food Token")]).toEqual([1, 1]);
    expect(turnTotal(game.state, A, "card-drawn") - drawn).toBe(2);
  });

  it("but not for one that causes nothing to trigger: a legendary creature under Torpor Orb", () => {
    for (const orb of [false, true]) {
      const { game } = table();
      spawn(game, "Gandalf the White", A);
      spawn(game, "Marneus Calgar", A);
      if (orb) spawn(game, "Torpor Orb", B);
      const drawn = turnTotal(game.state, A, "card-drawn");
      game.debugApplyEffect(A, {
        kind: "sequence",
        simultaneous: true,
        effects: (["Shard Token", "Marit Lage Token"] as const).map((token) => ({ kind: "create-token", token, count: 1 })),
      });
      settle(game);
      expect(turnTotal(game.state, A, "card-drawn") - drawn).toBe(orb ? 1 : 2);
    }
  });
});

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

// The last faults of the check of the 2,000 most played cards against their text and rulings (2026-12-24): each rare, or left before
// because it had grown. Every test here failed before its fix.
import { describe, expect, it } from "vitest";
import { BUILTIN_CARDS } from "../cards/generated.js";
import {
  A, B, C, activate, attack, cast, controller, counters, enter, hand, keywords, lands, life, loyalty, named, nextTurn, pickFromZone,
  pickPermanents, pickTargets, pt, ref, settle, spawn, table, toGraveyard, toHand, toLibrary, toStep, zone,
} from "./harness.js";

type Game = ReturnType<typeof table>["game"];
type ObjectId = ReturnType<typeof spawn>;

describe("Inspiring Call: \"those creatures\" are the ones a card was drawn for", () => {
  it("not a Bear that came with counters in place of the draw (Words of Wilding beside Master Biomancer)", () => {
    const { game } = table();
    const words = spawn(game, "Words of Wilding");
    spawn(game, "Master Biomancer");
    const wall = spawn(game, "Grizzly Bears");
    game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "+1/+1", amount: 1 }, [ref(wall)]);
    lands(game, "Forest", 4);
    activate(game, words, 0);
    cast(game, toHand(game, "Inspiring Call"));
    const [bear] = named(game, "Bear Token", A);
    expect(counters(game, bear)).toBe(2);
    expect(keywords(game, wall).has("indestructible")).toBe(true);
    expect(keywords(game, bear).has("indestructible")).toBe(false);
  });
});

describe("Necromancy", () => {
  /** Bob's upkeep, alice with priority; a Grizzly Bears waits in his graveyard. */
  function bobsUpkeep(game: Game): ObjectId {
    const bears = toGraveyard(game, "Grizzly Bears", B);
    lands(game, "Swamp", 3);
    game.advanceUntil((s) => s.turn.number === 2 && s.turn.step === "upkeep" && s.priority.holder === A);
    return bears;
  }

  // Its ruling (2022-12-08): "The sacrifice occurs only if you cast it using its own ability. If you cast it using some other effect (for
  // example, if another effect allowed you to cast it as though it had flash), then it won't be sacrificed." Leyline of Anticipation is right.
  it("ruling: not sacrificed when another effect let it be cast as though it had flash (Elsha of the Infinite, off the library)", () => {
    const { game } = table();
    spawn(game, "Elsha of the Infinite"); // "… from the top of your library. If you cast a spell this way, you may cast it as though it had flash."
    const necromancy = toLibrary(game, "Necromancy");
    const bears = bobsUpkeep(game);
    cast(game, necromancy, { via: "library-top" });
    expect(controller(game, bears)).toBe(A);
    nextTurn(game);
    expect([zone(game, necromancy), zone(game, bears)]).toEqual(["battlefield", "battlefield"]); // both in graveyards today
  });

  it("the CONTROLLER OF THE PERMANENT IT BECOMES sacrifices it at the next cleanup step, whoever that is by then", () => {
    const { game } = table();
    const necromancy = toHand(game, "Necromancy");
    const bears = bobsUpkeep(game);
    cast(game, necromancy); // by its own flash
    expect(controller(game, bears)).toBe(A);
    // Bob takes it in his main phase; the cleanup step of this turn is the next one.
    toStep(game, "precombat-main", B);
    lands(game, "Island", 2, B);
    cast(game, toHand(game, "Steal Enchantment", B), { player: B, targets: [ref(necromancy)] });
    expect([zone(game, necromancy), controller(game, necromancy)]).toEqual(["battlefield", B]);
    nextTurn(game);
    // Sacrificed by bob, and the Bears by alice as it leaves: with nobody having taken it, it goes (aura-enchants-graveyard-card.test.ts).
    expect([zone(game, necromancy), zone(game, bears)]).toEqual(["graveyard", "graveyard"]);
  });
});

describe("Whip of Erebos: exile it at the beginning of the next end step", () => {
  // "It" is the creature the ability returned, expected on the battlefield; one that isn't there as the delayed
  // ability resolves isn't affected (rule 603.7c). Grafdigger's Cage kept this one in the graveyard.
  it("a card that never entered the battlefield stays in the graveyard (Grafdigger's Cage)", () => {
    const { game } = table();
    const whip = spawn(game, "Whip of Erebos");
    spawn(game, "Grafdigger's Cage", B);
    lands(game, "Swamp", 4);
    const giant = toGraveyard(game, "Hill Giant");
    activate(game, whip, 0, { targets: [ref(giant)] });
    expect(zone(game, giant)).toBe("graveyard");
    nextTurn(game);
    expect(zone(game, giant)).toBe("graveyard");
  });

  it("an unearthed card that never entered stays too, and one that did is exiled", () => {
    const after = (cage: boolean): string => {
      const { game } = table();
      if (cage) spawn(game, "Grafdigger's Cage", B);
      lands(game, "Swamp", 1);
      const zombie = toGraveyard(game, "Dregscape Zombie");
      activate(game, zombie, 0);
      expect(zone(game, zombie)).toBe(cage ? "graveyard" : "battlefield");
      nextTurn(game);
      return zone(game, zombie);
    };
    expect(after(false)).toBe("exile");
    expect(after(true)).toBe("graveyard");
  });

  it("one that asks something as it enters is exiled all the same (Clone)", () => {
    const { game, a } = table();
    const whip = spawn(game, "Whip of Erebos");
    const giant = spawn(game, "Hill Giant", B);
    lands(game, "Swamp", 4);
    const clone = toGraveyard(game, "Clone");
    a.chooseCopyFn = () => giant;
    activate(game, whip, 0, { targets: [ref(clone)] });
    expect([zone(game, clone), pt(game, clone).power]).toEqual(["battlefield", 3]);
    nextTurn(game);
    expect(zone(game, clone)).toBe("exile");
  });

  it("a card exiled instead of entering isn't returned to its owner's hand (Ilharg, the Raze-Boar beside Containment Priest)", () => {
    const after = (priest: boolean): string => {
      const { game, a } = table();
      const boar = spawn(game, "Ilharg, the Raze-Boar");
      if (priest) spawn(game, "Containment Priest", B);
      const giant = toHand(game, "Hill Giant");
      pickFromZone(a, giant);
      attack(game, a, [boar]);
      expect(zone(game, giant)).toBe(priest ? "exile" : "battlefield");
      nextTurn(game);
      return zone(game, giant);
    };
    expect(after(false)).toBe("hand");
    expect(after(true)).toBe("exile");
  });

  // "It" is what this resolution put there: every such ability says so (`about`), so that one which put nothing there isn't set up.
  it("every ability that puts a card onto the battlefield and later exiles, returns or sacrifices it means the one it put there", () => {
    const wrong: string[] = [];
    for (const def of BUILTIN_CARDS) {
      const walk = (node: unknown): void => {
        if (node === null || typeof node !== "object") return;
        const spec = node as { kind?: string; effects?: { kind?: string; target?: unknown; about?: unknown; effect?: { target?: unknown } }[] };
        if (spec.kind === "sequence" && Array.isArray(spec.effects)) {
          const put = spec.effects.findIndex((e) => e.kind === "put-onto-battlefield");
          if (put >= 0) {
            for (const e of spec.effects.slice(put + 1)) {
              if (e.kind === "delayed-trigger" && e.about === undefined && e.effect?.target === spec.effects[put].target) wrong.push(def.name);
            }
          }
        }
        for (const value of Object.values(node)) walk(value);
      };
      walk(def);
    }
    expect(wrong).toEqual([]);
  });
});

/** Alice's ability of `id` has resolved and what it triggered is alone on the stack, waiting. */
const triggerWaiting = (game: Game): void =>
  game.advanceUntil(
    (s) => s.zones.shared.stack.length === 1 && s.objects[s.zones.shared.stack[0]].abilityKind === "triggered" && s.priority.holder === A,
  );
/** Alice blinks `id` with Flicker of Fate, over what is on the stack, and everything resolves. */
const flicker = (game: Game, id: ObjectId): void => {
  lands(game, "Plains", 2);
  cast(game, toHand(game, "Flicker of Fate"), { targets: [ref(id)] });
};

describe("a Class blinked with a trigger of its level waiting", () => {
  // Rule 113.7a: the ability no longer needs its source; the text has no "if" (603.4).
  it("Wizard Class: 'When this Class becomes level 2, draw two cards'", () => {
    const { game } = table();
    const wizard = spawn(game, "Wizard Class");
    lands(game, "Island", 3);
    activate(game, wizard, 0, { settle: false });
    triggerWaiting(game);
    const before = hand(game).length;
    flicker(game, wizard);
    expect(zone(game, wizard)).toBe("battlefield");
    expect(hand(game).length - before).toBe(2);
  });

  it("Cleric Class: 'Whenever you gain life, put a +1/+1 counter on target creature you control'", () => {
    const { game, a } = table();
    const cleric = spawn(game, "Cleric Class");
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Plains", 4);
    activate(game, cleric);
    pickTargets(a, bears);
    lands(game, "Plains", 1);
    cast(game, toHand(game, "Healing Salve"), { modes: [0], targets: [ref(A)], settle: false });
    triggerWaiting(game);
    flicker(game, cleric);
    expect(counters(game, bears)).toBe(1);
  });
});

describe("Fell the Mighty", () => {
  it("Fell the Mighty: \"power greater than target creature's power\" takes a power below 0 as it is (rule 107.1b)", () => {
    const { game } = table();
    lands(game, "Plains", 5, A);
    const ids = ["Char-Rumbler", "Wall of Omens", "Grizzly Bears"].map((name) => spawn(game, name, B));
    expect(ids.map((id) => pt(game, id).power)).toEqual([-1, 0, 2]);
    cast(game, toHand(game, "Fell the Mighty", A), { targets: [ref(ids[0])] });
    expect(ids.map((id) => zone(game, id))).toEqual(["battlefield", "graveyard", "graveyard"]);
  });

  it("Pelt Collector, the same comparison: with its power below 0 a creature with power 0 entering triggers it (its ruling)", () => {
    const { game } = table();
    const collector = spawn(game, "Pelt Collector", A);
    game.debugApplyEffect(A, { kind: "modify-pt", target: 0, power: -2, toughness: 0, duration: "end-of-turn" }, [ref(collector)]);
    expect(pt(game, collector).power).toBe(-1);
    enter(game, "Wall of Omens", A);
    expect(counters(game, collector)).toBe(1);
  });
});

describe("Ripples of Potential: \"those permanents phase out\" is one event", () => {
  it("Ripples of Potential beside The War Doctor: \"whenever one or more other permanents phase out\" is one time counter for two creatures, not two", () => {
    const timeCounters = (name: string): number => {
      const { game, a } = table();
      lands(game, "Plains", 4);
      lands(game, "Island", 2);
      const doctor = spawn(game, "The War Doctor");
      const both = [spawn(game, "Grizzly Bears"), spawn(game, "Hill Giant")];
      for (const id of both) game.state.objects[id].counters["+1/+1"] = 1;
      a.chooseProliferateFn = () => both.map(ref);
      a.choosePermanentsFn = () => both;
      cast(game, toHand(game, name), name === "Clever Concealment" ? { targets: both.map(ref) } : {});
      expect(both.map((id) => zone(game, id))).toEqual(["phased-out", "phased-out"]);
      return counters(game, doctor, "time");
    };
    expect(timeCounters("Clever Concealment")).toBe(1);
    expect(timeCounters("Ripples of Potential")).toBe(1);
  });

  it("Ripples of Potential on Sower of Temptation and the creature it holds: that creature phases out under your control, and is back in your untap step", () => {
    const { game, a } = table();
    lands(game, "Island", 2);
    const giant = spawn(game, "Hill Giant", B);
    a.chooseTargetsFn = () => [ref(giant)];
    const sower = enter(game, "Sower of Temptation");
    expect(controller(game, giant)).toBe(A);
    for (const id of [sower, giant]) game.state.objects[id].counters["+1/+1"] = 1;
    a.chooseProliferateFn = () => [ref(sower), ref(giant)];
    a.choosePermanentsFn = () => [sower, giant];
    cast(game, toHand(game, "Ripples of Potential"));
    expect([zone(game, sower), zone(game, giant)]).toEqual(["phased-out", "phased-out"]);
    // Bob's turn: what alice controlled as it phased out waits for her untap step (rule 502.1).
    nextTurn(game);
    expect(zone(game, giant)).toBe("phased-out");
  });
});

describe("Clever Concealment", () => {
  it("Clever Concealment: a creature held \"for as long as\" another of them phases out under its caster's control, whichever was named first", () => {
    /** Alice's Sower of Temptation has bob's Serra Angel. Both phase out: where the Angel is in bob's next turn, and in alice's. */
    const angel = (first: "Angel" | "Sower"): string[] => {
      const { game, a } = table();
      lands(game, "Plains", 4);
      const taken = spawn(game, "Serra Angel", B);
      pickTargets(a, taken);
      const sower = enter(game, "Sower of Temptation");
      expect(controller(game, taken)).toBe(A);
      cast(game, toHand(game, "Clever Concealment"), { targets: (first === "Angel" ? [taken, sower] : [sower, taken]).map((id) => ref(id)) });
      expect([zone(game, taken), zone(game, sower)]).toEqual(["phased-out", "phased-out"]);
      nextTurn(game);
      const bobs = zone(game, taken);
      nextTurn(game);
      return [bobs, zone(game, taken), controller(game, taken)];
    };
    // It phases in in alice's untap step, as what phased out under her control does (rule 702.26a); Sower's effect is over by then (702.26f).
    expect(angel("Angel")).toEqual(["phased-out", "battlefield", B]); // the board is right
    expect(angel("Sower")).toEqual(["phased-out", "battlefield", B]);
  });

  it("Clever Concealment: an Equipment named along with the creature it's on phases out indirectly (rule 702.26h), whichever was named first", () => {
    /** Where the two are once Time and Tide ("all phased-out creatures phase in") has brought the creature back. */
    const back = (first: "creature" | "Boots"): string[] => {
      const { game } = table();
      lands(game, "Plains", 4);
      lands(game, "Island", 2);
      const bears = spawn(game, "Grizzly Bears");
      const boots = spawn(game, "Swiftfoot Boots");
      game.state.objects[boots].attachedTo = bears;
      cast(game, toHand(game, "Clever Concealment"), { targets: (first === "creature" ? [bears, boots] : [boots, bears]).map((id) => ref(id)) });
      cast(game, toHand(game, "Time and Tide"));
      return [zone(game, bears), zone(game, boots)];
    };
    expect(back("creature")).toEqual(["battlefield", "battlefield"]); // the board is right
    expect(back("Boots")).toEqual(["battlefield", "battlefield"]);
  });
});

describe("Dream Fighter", () => {
  it("it and the creature blocking it phase out at once: The War Doctor gets one time counter", () => {
    const { game, a, b } = table();
    const doctor = spawn(game, "The War Doctor");
    const fighter = spawn(game, "Dream Fighter");
    const bears = spawn(game, "Grizzly Bears", B);
    b.declareBlockersFn = () => [{ blocker: bears, attacker: fighter }];
    attack(game, a, [fighter]);
    expect([zone(game, fighter), zone(game, bears)]).toEqual(["phased-out", "phased-out"]);
    expect(counters(game, doctor, "time")).toBe(1);
  });
});

describe("Seize the Spotlight", () => {
  it("Seize the Spotlight: control is gained of all the creatures at once, so the Angel that bob's Dragonlord Silumgar held isn't there to take from carol", () => {
    const { game, a, b, c } = table({ players: 3 });
    lands(game, "Mountain", 3);
    const angel = spawn(game, "Serra Angel", C);
    const bears = spawn(game, "Grizzly Bears", C);
    b.chooseTargetsFn = (_view, _source, _specs, legal) => legal.map((o) => o.find((t) => t.kind === "object" && t.object === angel) ?? o[0]);
    const silumgar = enter(game, "Dragonlord Silumgar", B);
    // Bob controls the Dragonlord and the Angel, carol the Bears alone.
    expect([silumgar, angel, bears].map((id) => controller(game, id))).toEqual([B, B, C]);
    // Alice takes the Dragonlord from bob, and the Angel from carol if she may.
    a.choosePermanentsFn = (_view, eligible) => [[silumgar, angel].find((id) => eligible.includes(id)) ?? eligible[0]];
    b.chooseModesFn = () => [0];
    c.chooseModesFn = () => [0];
    cast(game, toHand(game, "Seize the Spotlight"));
    expect([silumgar, angel, bears].map((id) => controller(game, id))).toEqual([A, C, A]);
  });
});

describe("Ram Through: \"excess damage is dealt to that creature's controller instead\"", () => {
  it("6 trample damage to a 6/6 Gideon Jura with two loyalty counters: 4 of it is excess (rule 120.4a)", () => {
    const { game } = table();
    lands(game, "Forest", 2);
    const dreadmaw = spawn(game, "Colossal Dreadmaw");
    const gideon = spawn(game, "Gideon Jura", B);
    nextTurn(game);
    game.state.objects[gideon].counters.loyalty = 2;
    loyalty(game, gideon, 0, { player: B }); // a 6/6 creature that's still a planeswalker
    game.dispatch({ type: "pass-priority", player: B });
    cast(game, toHand(game, "Ram Through"), { targets: [ref(dreadmaw), ref(gideon)] });
    expect(life(game, B)).toBe(16);
  });
});

describe("Promise of Loyalty", () => {
  it("Promise of Loyalty: a player puts the counter 'on a creature they control if able', so bob can't keep Tatterkite, which can't have one, instead", () => {
    const { game, b } = table();
    lands(game, "Plains", 5);
    const tatterkite = spawn(game, "Tatterkite", B);
    const bears = spawn(game, "Grizzly Bears", B);
    pickPermanents(b, tatterkite);
    cast(game, toHand(game, "Promise of Loyalty"));
    expect(counters(game, bears, "vow")).toBe(1);
    expect(zone(game, bears)).toBe("battlefield");
    expect(zone(game, tatterkite)).toBe("graveyard");
  });
});

const pass = (game: Game, player: typeof A): void => void game.dispatch({ type: "pass-priority", player });

describe("Hunter's Insight", () => {
  // "Whenever that creature deals combat damage to a player or planeswalker this turn, draw that many cards" is a delayed triggered ability
  // the spell creates: its source is the spell, its controller whoever cast it (rule 603.7d), and nothing is given to the creature.

  /** The cards alice draws in the combat her Grizzly Bears deal bob damage in, Hunter's Insight cast on it, and the damage. */
  const drawn = (also: (game: Game, bears: ObjectId) => void): { cards: number; damage: number } => {
    const { game, a } = table();
    lands(game, "Forest", 3);
    const bears = spawn(game, "Grizzly Bears");
    cast(game, toHand(game, "Hunter's Insight"), { targets: [ref(bears)] });
    also(game, bears);
    const before = hand(game, A).length;
    attack(game, a, [bears]);
    return { cards: hand(game, A).length - before, damage: 20 - life(game, B) };
  };

  it("Hunter's Insight: the creature losing its abilities takes nothing away from \"whenever that creature deals combat damage\"", () => {
    expect(drawn(() => {})).toEqual({ cards: 2, damage: 2 }); // the board is right
    expect(
      drawn((game, bears) => {
        lands(game, "Island", 2, B);
        const frog = toHand(game, "Turn to Frog", B);
        pass(game, A);
        cast(game, frog, { player: B, targets: [ref(bears)] });
      }),
    ).toEqual({ cards: 1, damage: 1 });
  });

  it("Hunter's Insight: \"that creature deals combat damage\" is no ability of the creature, so Delney, Streetwise Lookout doesn't double it", () => {
    expect(drawn((game) => void spawn(game, "Delney, Streetwise Lookout"))).toEqual({ cards: 2, damage: 2 });
  });

  it("Hunter's Insight: \"draw that many cards\" is whoever cast it, though another player has the creature by then", () => {
    const { game, b } = table({ players: 3 });
    lands(game, "Forest", 3);
    lands(game, "Mountain", 3, B);
    const bears = spawn(game, "Grizzly Bears");
    const insight = toHand(game, "Hunter's Insight");
    const treason = toHand(game, "Act of Treason", B);
    // In bob's upkeep alice casts it; in his main phase he takes the creature, and attacks carol with it.
    toStep(game, "upkeep", B);
    pass(game, B);
    pass(game, C);
    cast(game, insight, { targets: [ref(bears)] });
    toStep(game, "precombat-main", B);
    cast(game, treason, { player: B, targets: [ref(bears)] });
    expect(controller(game, bears)).toBe(B);
    const before = { alice: hand(game, A).length, bob: hand(game, B).length };
    b.declareAttackersFn = () => [{ attacker: bears, defender: C }];
    toStep(game, "postcombat-main", B);
    expect(life(game, C)).toBe(18);
    expect({ alice: hand(game, A).length - before.alice, bob: hand(game, B).length - before.bob }).toEqual({ alice: 2, bob: 0 });
  });

  it("Hunter's Insight: damage to a planeswalker draws too", () => {
    const { game, a } = table();
    lands(game, "Forest", 3);
    const bears = spawn(game, "Grizzly Bears");
    const gideon = spawn(game, "Gideon Jura", B);
    game.state.objects[gideon].counters.loyalty = 6;
    cast(game, toHand(game, "Hunter's Insight"), { targets: [ref(bears)] });
    const before = hand(game, A).length;
    a.declareAttackersFn = () => [{ attacker: bears, defender: gideon }];
    toStep(game, "postcombat-main");
    expect(game.state.objects[gideon].counters.loyalty).toBe(4);
    expect(hand(game, A).length - before).toBe(2);
  });
});

describe("Lethal Scheme", () => {
  // "When multiple creatures are instructed to connive simultaneously, they connive one at a time in the order of their controller's choice."
  // (The ruling; rule 701.50c, "the first player in APNAP order who controls … one or more of those permanents chooses one of them".)
  it("Lethal Scheme: the order the creatures connive in is their controller's choice, not the one's whose spell it is", () => {
    /** Who is asked which of alice's two creatures connives first, for her own spell or for bob's copy of it. */
    const asked = (copied: boolean): string[] => {
      const { game, a, b } = table();
      lands(game, "Swamp", 2);
      lands(game, "Island", 2, B);
      const convokers = [spawn(game, "Grizzly Bears"), spawn(game, "Hill Giant")];
      const angel = spawn(game, "Serra Angel", B);
      const scheme = toHand(game, "Lethal Scheme");
      const twincast = toHand(game, "Twincast", B);
      const seen: string[] = [];
      a.chooseModesFn = () => (seen.push("alice"), [0]);
      b.chooseModesFn = () => (seen.push("bob"), [0]);
      b.chooseTargetsFn = () => [ref(angel)];
      cast(game, scheme, { targets: [ref(angel)], convoke: convokers.map((creature) => ({ creature })), settle: false });
      if (copied) {
        game.dispatch({ type: "pass-priority", player: A });
        cast(game, twincast, { player: B, targets: [ref(scheme)], settle: false }); // the copy kills the Angel, and the Scheme itself then does nothing
      }
      settle(game);
      expect(zone(game, angel)).toBe("graveyard");
      return seen;
    };
    expect(asked(false)).toEqual(["alice"]); // the board is right
    expect(asked(true)).toEqual(["alice"]);
  });

  it("the active player's convokers connive before another player's", () => {
    const { game, a, b } = table();
    lands(game, "Swamp", 2);
    lands(game, "Mountain", 4, B);
    const convokers = [spawn(game, "Grizzly Bears"), spawn(game, "Hill Giant")];
    const angel = spawn(game, "Serra Angel", B);
    const scheme = toHand(game, "Lethal Scheme");
    const grab = toHand(game, "Ray of Command", B);
    lands(game, "Island", 4, B);
    a.chooseModesFn = b.chooseModesFn = () => {
      throw new Error("each has one, so nobody is asked");
    };
    toStep(game, "precombat-main", B);
    game.dispatch({ type: "pass-priority", player: B });
    cast(game, scheme, { targets: [ref(angel)], convoke: convokers.map((creature) => ({ creature })), settle: false });
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, grab, { player: B, targets: [ref(convokers[1])], settle: false });
    settle(game);
    expect(controller(game, convokers[1])).toBe(B);
    const order = game.state.eventLog.flatMap((e) => (e.type === "connived" ? [e.object] : []));
    expect(order).toEqual([convokers[1], convokers[0]]);
  });
});

/** Top of alice's library, first to last. */
const stackTop = (game: Game, ...names: readonly string[]): ObjectId[] => [...names].reverse().map((name) => toLibrary(game, name)).reverse();

describe("Hit the Mother Lode", () => {
  it("Hit the Mother Lode: 'Discover 10' is discovering, so Curator of Sun's Creation discovers again for 10", () => {
    const { game } = table();
    spawn(game, "Curator of Sun's Creation");
    lands(game, "Mountain", 7);
    const [bears, elves] = stackTop(game, "Grizzly Bears", "Llanowar Elves");
    // Nobody casts anything (the seat declines), so each discovered card goes to the hand.
    cast(game, toHand(game, "Hit the Mother Lode"));
    expect(zone(game, bears)).toBe("hand");
    expect(zone(game, elves)).toBe("hand");
  });

  it("Franklin Richards, Ascendant: 'discover 6' is too", () => {
    const { game } = table();
    spawn(game, "Curator of Sun's Creation");
    spawn(game, "Franklin Richards, Ascendant");
    lands(game, "Mountain", 1);
    const [bears, elves] = stackTop(game, "Grizzly Bears", "Llanowar Elves");
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(B)] }); // a noncreature spell this turn
    toStep(game, "declare-attackers");
    expect([zone(game, bears), zone(game, elves)]).toEqual(["hand", "hand"]);
  });
});

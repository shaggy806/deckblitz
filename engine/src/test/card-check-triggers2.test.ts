/**
 * What a check of the most played cards against their text and rulings found
 * (2026-12-23) about triggers that go off more than once, targets that are
 * changed, and what an effect offers.
 */
import { describe, expect, it } from "vitest";

import { invalidateComputedCache } from "../characteristics.js";
import type { ScriptedController } from "../controller.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { TargetRef } from "../target.js";
import {
  A,
  activate,
  attack,
  B,
  C,
  cast,
  counters,
  destroy,
  enter,
  hand,
  keywords,
  lands,
  life,
  named,
  nextTurn,
  pickModes,
  pickTargets,
  pt,
  ref,
  setTurnTotal,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  toLibrary,
  tokensNamed,
  toStep,
  zone,
} from "./harness.js";

/** A Roaming Throne of alice's, `type` chosen for it: her other creatures of
 * that type have their triggers doubled. */
const throne = (game: Game, type: string): void => {
  game.state.objects[spawn(game, "Roaming Throne")].chosenCreatureType = type;
};

describe("a trigger that goes off twice and makes tokens is two abilities, one resolving after the other (rule 603.2d)", () => {
  it("the second's Angel counts the first's (Giada, Font of Hope beside Resplendent Angel)", () => {
    const { game } = table();
    spawn(game, "Giada, Font of Hope");
    spawn(game, "Resplendent Angel");
    throne(game, "Angel");
    setTurnTotal(game.state, A, "life-gained", 5);
    game.advanceUntil((s) => s.turn.step === "end" && s.zones.shared.stack.length > 0);
    settle(game);
    const angels = game.battlefield.filter((id) => game.state.objects[id].isToken);
    // Giada, Resplendent Angel and the Throne, an Angel too: three, then four.
    expect(angels.map((id) => counters(game, id)).sort()).toEqual([3, 4]);
  });

  it("and so where the ability asks nothing itself (Giada, Urbis Protector beside Panharmonicon)", () => {
    const { game } = table();
    spawn(game, "Panharmonicon");
    spawn(game, "Giada, Font of Hope");
    enter(game, "Urbis Protector");
    expect(named(game, "4/4 Angel Token").map((id) => counters(game, id)).sort()).toEqual([1, 2]);
  });

  it("each counts for itself how many to make (Myrel, Shield of Argive under Isshin)", () => {
    const { game, a } = table();
    spawn(game, "Isshin, Two Heavens as One");
    const myrel = spawn(game, "Myrel, Shield of Argive");
    a.declareAttackersFn = () => [{ attacker: myrel, defender: B }];
    toStep(game, "declare-blockers");
    // One for Myrel, then two, for her and the first Soldier.
    expect(tokensNamed(game, "Soldier Artifact Token", A)).toBe(3);
  });

  it("each is a creation of its own to what triggers on one (Rampaging Baloths beside Staff of the Storyteller)", () => {
    const { game } = table();
    spawn(game, "Rampaging Baloths");
    spawn(game, "Ancient Greenwarden");
    const staff = spawn(game, "Staff of the Storyteller");
    enter(game, "Forest");
    expect(tokensNamed(game, "Beast Token")).toBe(2);
    expect(counters(game, staff, "story")).toBe(2);
  });

  it("each has a token added to it (Tendershoot Dryad beside Peregrin Took)", () => {
    const tokensOf = (type: string) => {
      const { game } = table({ step: "upkeep" });
      throne(game, type);
      spawn(game, "Tendershoot Dryad");
      spawn(game, "Peregrin Took");
      toStep(game, "upkeep", B);
      settle(game);
      return { saprolings: tokensNamed(game, "Saproling Token", A), foods: tokensNamed(game, "Food Token", A) };
    };
    expect(tokensOf("Goblin")).toEqual({ saprolings: 1, foods: 1 });
    expect(tokensOf("Dryad")).toEqual({ saprolings: 2, foods: 2 });
  });

  it("each asks its \"if\" for itself (Ophiomancer, Jadar, Keeper of the Accord; rule 603.4)", () => {
    const ophiomancer = table().game;
    spawn(ophiomancer, "Delney, Streetwise Lookout");
    spawn(ophiomancer, "Ophiomancer");
    toStep(ophiomancer, "upkeep", B);
    settle(ophiomancer);
    expect(tokensNamed(ophiomancer, "Black Deathtouch Snake Token")).toBe(1);

    const jadar = table().game;
    spawn(jadar, "Delney, Streetwise Lookout");
    spawn(jadar, "Jadar, Ghoulcaller of Nephalia");
    toStep(jadar, "end");
    settle(jadar);
    expect(tokensNamed(jadar, "Zombie Token (Jadar, Ghoulcaller of Nephalia)")).toBe(1);

    const keeper = table().game;
    throne(keeper, "Soldier");
    spawn(keeper, "Keeper of the Accord");
    for (let i = 0; i < 3; i += 1) spawn(keeper, "Grizzly Bears", B);
    toStep(keeper, "end", B);
    settle(keeper);
    expect(tokensNamed(keeper, "Soldier Token")).toBe(1);
  });

  it("a Stifle counters one of the two (Beledros Witherbloom)", () => {
    const { game } = table();
    throne(game, "Dragon");
    spawn(game, "Beledros Witherbloom");
    lands(game, "Island", 1, B);
    const stifle = toHand(game, "Stifle", B);
    game.advanceUntil((s) => s.turn.step === "upkeep" && s.zones.shared.stack.length > 0 && s.priority.holder === B);
    cast(game, stifle, { player: B, targets: [ref(game.state.zones.shared.stack[0])] });
    expect(tokensNamed(game, "Pest Token")).toBe(1);
  });

  it("one resolves, and the other is still there to answer, though nothing else tells them apart (Rampaging Baloths)", () => {
    const { game } = table();
    spawn(game, "Rampaging Baloths");
    spawn(game, "Ancient Greenwarden");
    enter(game, "Forest", A, { settle: false });
    game.advanceUntil((s) => tokensNamed(game, "Beast Token") === 1 && s.priority.holder === B);
    expect(game.state.zones.shared.stack).toHaveLength(1);
    settle(game);
    expect(tokensNamed(game, "Beast Token")).toBe(2);
  });

  it("a player may answer the first before the second resolves (Ophiomancer beside Carrion Feeder)", () => {
    const { game } = table();
    const snake = "Black Deathtouch Snake Token";
    spawn(game, "Delney, Streetwise Lookout");
    spawn(game, "Ophiomancer");
    const feeder = spawn(game, "Carrion Feeder");
    game.advanceUntil((s) => s.turn.step === "upkeep" && tokensNamed(game, snake) === 1 && s.priority.holder === A);
    // Its Snake sacrificed, there is none as the second asks.
    expect(game.state.zones.shared.stack).toHaveLength(1);
    activate(game, feeder, 0, { sacrifice: named(game, snake)[0] });
    expect(tokensNamed(game, snake)).toBe(1);
    expect(counters(game, feeder)).toBe(1);
  });
});

describe("many of them at once, a token stack's own, make all their tokens together only where it comes out the same", () => {
  /** `n` tokens of alice's that are copies of `name`, sharing one object, and
   * the card itself. */
  const stackOf = (game: Game, name: string, n: number): void => {
    const card = spawn(game, name);
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: n, who: "you" }, [ref(card)]);
    settle(game);
    expect(named(game, name)).toHaveLength(2);
  };
  /** A land for a Scute Swarm and nine tokens of it, five lands out: ten
   * Insects, each by a trigger of its own. */
  const landfall = (beside?: string): Game => {
    const { game } = table();
    stackOf(game, "Scute Swarm", 9);
    if (beside !== undefined) spawn(game, beside);
    enter(game, "Forest");
    expect(tokensNamed(game, "Insect Token")).toBe(10);
    return game;
  };
  /** How many Insects entered at each entry of any. */
  const entries = (game: Game): number[] =>
    game.events.flatMap((e) =>
      e.type === "permanent-entered-battlefield" && game.state.objects[e.object]?.cardName === "Insect Token" ? [e.count ?? 1] : [],
    );

  it("nine tokens' \"if\" is asked nine times (Ophiomancer)", () => {
    const { game } = table();
    stackOf(game, "Ophiomancer", 9);
    toStep(game, "upkeep", B);
    settle(game);
    expect(tokensNamed(game, "Black Deathtouch Snake Token")).toBe(1);
  });

  it("nothing tells the ten Insects of ten Scute Swarms apart", () => {
    expect(entries(landfall()).sort()).toEqual([1, 9]);
  });

  it("a token is added to each, and each is a creation of its own (Peregrin Took, Staff of the Storyteller)", () => {
    expect(tokensNamed(landfall("Peregrin Took"), "Food Token")).toBe(10);
    const staffed = landfall("Staff of the Storyteller");
    expect(counters(staffed, named(staffed, "Staff of the Storyteller")[0], "story")).toBe(10);
  });

  it("each counts those before it for the counters it enters with (Giada, nine Urbis Protectors made at once)", () => {
    const { game } = table();
    const giada = spawn(game, "Giada, Font of Hope");
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 9, who: "you" }, [ref(spawn(game, "Urbis Protector"))]);
    settle(game);
    const angels = named(game, "4/4 Angel Token").map((id) => counters(game, id));
    expect(angels.sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(counters(game, giada)).toBe(0);
  });

  it("each reads afresh how many counters its token enters with (ten Printlifter Oozes, one creature turned face up)", () => {
    const { game } = table();
    stackOf(game, "Printlifter Ooze", 9);
    const memnite = toLibrary(game, "Memnite");
    game.debugApplyEffect(A, { kind: "manifest", who: "you" });
    settle(game);
    game.dispatch({ type: "turn-face-up", player: A, permanent: memnite });
    settle(game);
    // The ten and Memnite, then those and the new ones.
    const oozes = named(game, "0/0 Trample Ooze Token").map((id) => counters(game, id));
    expect(oozes.sort((x, y) => x - y)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  });

  it("each has a counter for the ones that entered after it too (Cathars' Crusade)", () => {
    const game = landfall("Cathars' Crusade");
    const each = named(game, "Insect Token").map((id) => counters(game, id));
    expect(each.sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});

/** The holder passes until `player` has priority, the stack as it is. */
const passTo = (game: Game, player: PlayerId): void => {
  for (let i = 0; i < 8 && game.state.priority.holder !== player; i += 1) {
    game.dispatch({ type: "pass-priority", player: game.state.priority.holder as PlayerId });
  }
};
/** Everyone passes until the top of the stack has resolved, or a decision is up. */
const resolveTop = (game: Game): void => {
  const top = game.state.zones.shared.stack.at(-1) as ObjectId;
  for (let i = 0; i < 12; i += 1) {
    if (game.state.awaiting !== null || !game.state.zones.shared.stack.includes(top)) return;
    game.dispatch({ type: "pass-priority", player: game.state.priority.holder as PlayerId });
  }
};
const targetsOf = (game: Game, id: ObjectId): readonly (TargetRef | undefined)[] => game.state.objects[id].targets ?? [];
const answerTargets = (...ids: readonly (PlayerId | ObjectId)[]) => ({ type: "choose-targets", player: B, targets: ids.map(ref) }) as const;

describe("one target of a spell changed: the targets it would then have are what must be legal (rules 115.7b, 115.7e)", () => {
  /** Bob activates his Spellskite at `at`, and the ability resolves, or asks. */
  const skiteAt = (game: Game, skite: ObjectId, at: ObjectId): void => {
    passTo(game, B);
    activate(game, skite, 0, { player: B, targets: [ref(at)], settle: false });
    resolveTop(game);
  };

  it("Spellskite isn't both targets of one \"target\" (its ruling; Force of Vigor, activated twice)", () => {
    const { game } = table();
    lands(game, "Forest", 4);
    lands(game, "Island", 2, B);
    const skite = spawn(game, "Spellskite", B);
    const ring = spawn(game, "Sol Ring", B);
    const study = spawn(game, "Rhystic Study", B);
    const vigor = toHand(game, "Force of Vigor");
    cast(game, vigor, { targets: [ref(ring), ref(study)], settle: false });
    // The first time, Bob is asked which of the two it takes.
    skiteAt(game, skite, vigor);
    game.dispatch(answerTargets(skite, study));
    expect(targetsOf(game, vigor)).toEqual([ref(skite), ref(study)]);
    skiteAt(game, skite, vigor);
    expect(game.state.awaiting).toBeNull();
    expect(targetsOf(game, vigor)).toEqual([ref(skite), ref(study)]);
    settle(game);
    expect([zone(game, skite), zone(game, ring), zone(game, study)]).toEqual(["graveyard", "battlefield", "graveyard"]);
  });

  it("nor a target that makes another illegal (its ruling; Goblin Welder's \"that player's graveyard\")", () => {
    const weld = (whose: PlayerId): readonly string[] => {
      const { game } = table({ players: 3 });
      lands(game, "Island", 1, B);
      const skite = spawn(game, "Spellskite", B);
      const welder = spawn(game, "Goblin Welder");
      const ring = spawn(game, "Sol Ring", whose);
      const thopter = toGraveyard(game, "Ornithopter", whose);
      activate(game, welder, 0, { targets: [ref(ring), ref(thopter)], settle: false });
      skiteAt(game, skite, game.state.zones.shared.stack.at(-1)!);
      settle(game);
      return [zone(game, skite), zone(game, ring), zone(game, thopter)];
    };
    // Bob's own artifact and graveyard: Spellskite is an artifact of his too.
    expect(weld(B)).toEqual(["graveyard", "battlefield", "battlefield"]);
    // Carol's: with Spellskite the artifact, the card wouldn't be in "that
    // player's graveyard", so nothing changes and Carol's are swapped.
    expect(weld(C)).toEqual(["battlefield", "graveyard", "battlefield"]);
  });

  it("with none it could take, nothing is asked (Barrin's Spite, \"controlled by the same player\")", () => {
    const { game } = table({ players: 3 });
    lands(game, "Island", 2);
    lands(game, "Swamp", 2);
    lands(game, "Island", 1, B);
    const skite = spawn(game, "Spellskite", B);
    const bears = spawn(game, "Grizzly Bears", C);
    const giant = spawn(game, "Hill Giant", C);
    const spite = toHand(game, "Barrin's Spite");
    cast(game, spite, { targets: [ref(bears), ref(giant)], settle: false });
    skiteAt(game, skite, spite);
    expect(game.state.awaiting).toBeNull();
    expect(targetsOf(game, spite)).toEqual([ref(bears), ref(giant)]);
  });

  it("the other target gone is no reason against it (Barrin's Spite)", () => {
    const { game } = table({ players: 3 });
    lands(game, "Island", 2);
    lands(game, "Swamp", 2);
    lands(game, "Island", 1, B);
    const skite = spawn(game, "Spellskite", B);
    const bears = spawn(game, "Grizzly Bears", C);
    const giant = spawn(game, "Hill Giant", C);
    const spite = toHand(game, "Barrin's Spite");
    cast(game, spite, { targets: [ref(bears), ref(giant)], settle: false });
    game.debugMove(giant, "graveyard");
    skiteAt(game, skite, spite);
    expect(targetsOf(game, spite)).toEqual([ref(skite), ref(giant)]);
  });

  it("\"you may change a target\" changes one or none (Mizzium Meddler; Seeds of Strength's three)", () => {
    const { game } = table();
    lands(game, "Forest", 1);
    lands(game, "Plains", 1);
    lands(game, "Island", 3, B);
    const bears = spawn(game, "Grizzly Bears");
    const seeds = toHand(game, "Seeds of Strength");
    cast(game, seeds, { targets: [ref(bears), ref(bears), ref(bears)], settle: false });
    passTo(game, B);
    const meddler = toHand(game, "Mizzium Meddler", B);
    cast(game, meddler, { player: B, settle: false });
    resolveTop(game);
    if (game.state.awaiting?.kind === "choose-targets") game.dispatch(answerTargets(seeds));
    resolveTop(game);
    expect(game.canDispatch(answerTargets(meddler, meddler, bears))).not.toBeNull();
    expect(game.canDispatch(answerTargets(bears, bears, bears))).toBeNull();
    game.dispatch(answerTargets(bears, meddler, bears));
    settle(game);
    expect([pt(game, bears), pt(game, meddler)]).toEqual([
      { power: 4, toughness: 4 },
      { power: 2, toughness: 5 },
    ]);
  });
});

describe("new targets chosen for a spell or its copy: each new one goes with every other there (rule 115.7d)", () => {
  /** Alice casts Arc Trail at Bob and his Bears, and Bob, who also has a Hill
   * Giant, answers with `name`: why he can't choose these for it, or null. */
  const answering = (name: string) => {
    const { game } = table();
    lands(game, "Mountain", 2);
    for (const land of ["Mountain", "Island"]) lands(game, land, 3, B);
    const bears = spawn(game, "Grizzly Bears", B);
    const giant = spawn(game, "Hill Giant", B);
    const trail = toHand(game, "Arc Trail");
    cast(game, trail, { targets: [ref(B), ref(bears)], settle: false });
    passTo(game, B);
    cast(game, toHand(game, name, B), { player: B, targets: [ref(trail)], settle: false });
    resolveTop(game);
    return { game, bears, giant, why: (...ids: (PlayerId | ObjectId)[]) => game.canDispatch(answerTargets(...ids)) };
  };

  it("the first changed to the one kept beside it is no other target (Arc Trail)", () => {
    for (const name of ["Deflecting Swat", "Twincast"]) {
      const { bears, giant, why } = answering(name);
      expect(why(bears, bears)).not.toBeNull();
      expect(why(giant, giant)).not.toBeNull();
      // Its own example: the two swapped.
      expect(why(bears, B)).toBeNull();
      expect(why(giant, bears)).toBeNull();
      expect(why(B, bears)).toBeNull();
    }
  });

  it("one kept though it is gone says nothing of the other, and two that no longer go together may both be kept", () => {
    const { game } = table({ players: 3 });
    lands(game, "Island", 2);
    lands(game, "Swamp", 2);
    lands(game, "Mountain", 3, B);
    const bears = spawn(game, "Grizzly Bears", C);
    const giant = spawn(game, "Hill Giant", C);
    const elves = spawn(game, "Llanowar Elves", C);
    const spite = toHand(game, "Barrin's Spite");
    cast(game, spite, { targets: [ref(bears), ref(giant)], settle: false });
    passTo(game, B);
    // The Bears are Bob's by now.
    game.debugApplyEffect(B, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(bears)]);
    cast(game, toHand(game, "Deflecting Swat", B), { player: B, targets: [ref(spite)], settle: false });
    resolveTop(game);
    const why = (...ids: ObjectId[]): string | null => game.canDispatch(answerTargets(...ids));
    expect(why(bears, giant)).toBeNull();
    expect(why(bears, elves)).not.toBeNull();
    expect(why(elves, giant)).toBeNull();
  });
});

describe("a creature connives: the discard waits for what a draw asks (rule 701.50a)", () => {
  /** Spymaster's Vault has alice's Bears connive for the `died` creatures that
   * died this turn, Stinkweed Imp in her graveyard to dredge for a draw. */
  const connive = (died: number, held: readonly string[], dredge: readonly boolean[]) => {
    const { game, a } = table();
    for (let i = 0; i < died; i += 1) destroy(game, spawn(game, "Memnite"));
    const bears = spawn(game, "Grizzly Bears");
    const imp = toGraveyard(game, "Stinkweed Imp");
    for (const id of [...hand(game)]) game.debugMove(id, "exile");
    for (const name of held) toHand(game, name);
    lands(game, "Swamp", 1);
    let asked = 0;
    // "Draw a card", or dredge the Imp for it.
    a.chooseModesFn = () => [dredge[asked++] === true ? 1 : 0];
    a.chooseDiscardsFn = (cards, count) => {
      // The draw is done, whichever way.
      expect(cards).toHaveLength(held.length + died);
      return cards.filter((c) => c.cardName !== "Wastes").slice(0, count).map((c) => c.id);
    };
    activate(game, spawn(game, "Spymaster's Vault"), 1, { targets: [ref(bears)] });
    expect(asked).toBe(dredge.length);
    const connived = game.events.flatMap((e) => (e.type === "connived" ? [e.nonland] : []));
    return { counters: counters(game, bears), hand: hand(game).length, connived, imp: zone(game, imp) };
  };

  it("a card dredged, then one discarded, and a counter for it (Spymaster's Vault, Stinkweed Imp)", () => {
    const cards = ["Murder", "Duress", "Cancel"];
    expect(connive(1, cards, [true])).toEqual({ counters: 1, hand: 3, connived: [1], imp: "hand" });
    expect(connive(1, cards, [false])).toEqual({ counters: 1, hand: 3, connived: [1], imp: "graveyard" });
    // Two draws, the second a question of its own once the first is a plain draw.
    expect(connive(2, cards, [false, true])).toEqual({ counters: 2, hand: 3, connived: [2], imp: "hand" });
  });

  it("the card dredged is the one to discard, with none in hand before", () => {
    expect(connive(1, [], [true])).toEqual({ counters: 1, hand: 0, connived: [1], imp: "graveyard" });
  });

  it("the card a draw's replacement looks for is there to discard (Underrealm Lich)", () => {
    const { game, a } = table();
    spawn(game, "Underrealm Lich");
    const bears = spawn(game, "Grizzly Bears");
    for (const id of [...hand(game)]) game.debugMove(id, "exile");
    toHand(game, "Wastes");
    toLibrary(game, "Murder");
    const murder = (cards: readonly ObjectId[]): ObjectId[] => cards.filter((id) => game.state.objects[id].cardName === "Murder");
    a.chooseFromZoneFn = (_view, eligible) => murder(eligible);
    a.chooseDiscardsFn = (cards) => murder(cards.map((c) => c.id));
    game.debugApplyEffect(A, { kind: "connive", target: 0 }, [ref(bears)]);
    settle(game);
    expect(counters(game, bears)).toBe(1);
    expect(hand(game).map((id) => game.state.objects[id].cardName)).toEqual(["Wastes"]);
  });
});

describe("\"you may have that player lose life. If you do, …\", said of one who can't (rules 119.8, 608.2d)", () => {
  it("isn't a choice to make, so there is no \"if you do\" (Ob Nixilis, the Fallen; Flare of Fortitude in answer)", () => {
    const landfall = (flare: boolean): { asked: number; counters: number; bob: number } => {
      const { game, a } = table();
      const ob = spawn(game, "Ob Nixilis, the Fallen");
      lands(game, "Plains", 4, B);
      const spell = toHand(game, "Flare of Fortitude", B);
      pickTargets(a, B);
      let asked = 0;
      a.chooseModesFn = () => {
        asked += 1;
        return [0];
      };
      enter(game, "Swamp", A, { settle: false });
      game.advanceUntil((s) => s.zones.shared.stack.length > 0 && s.awaiting === null && s.priority.holder === B);
      if (flare) cast(game, spell, { player: B });
      settle(game);
      return { asked, counters: counters(game, ob), bob: life(game, B) };
    };
    expect(landfall(false)).toEqual({ asked: 1, counters: 3, bob: 17 });
    expect(landfall(true)).toEqual({ asked: 0, counters: 0, bob: 20 });
  });

  it("nor is there life gained for it (Bloodchief Ascension under Platinum Emperion)", () => {
    const gained = (emperion: boolean): number => {
      const { game, a } = table();
      game.state.objects[spawn(game, "Bloodchief Ascension")].counters.quest = 3;
      if (emperion) spawn(game, "Platinum Emperion", B);
      pickModes(a, 0);
      destroy(game, spawn(game, "Grizzly Bears", B));
      settle(game);
      return life(game) - 20;
    };
    expect(gained(false)).toBe(2);
    expect(gained(true)).toBe(0);
  });

  it("nor is \"you may gain life. If you do, …\" for a player who can't gain any (Skyfisher Spider under Erebos, God of the Dead)", () => {
    const dies = (erebos: boolean) => {
      const { game, a } = table();
      if (erebos) spawn(game, "Erebos, God of the Dead", B);
      toGraveyard(game, "Grizzly Bears");
      const spider = spawn(game, "Skyfisher Spider");
      pickModes(a, 0);
      destroy(game, spider);
      settle(game);
      return [life(game), zone(game, spider)];
    };
    expect(dies(false)).toEqual([22, "exile"]);
    expect(dies(true)).toEqual([20, "graveyard"]);
  });

  it("but what is chosen to be paid can still be paid (extort)", () => {
    const { game, a } = table({ players: 3 });
    spawn(game, "Basilica Guards");
    for (const player of [B, C]) spawn(game, "Platinum Emperion", player);
    const [land] = lands(game, "Swamp", 1);
    pickModes(a, 0);
    cast(game, toHand(game, "Memnite"));
    expect(game.state.objects[land].tapped).toBe(true);
    expect(life(game)).toBe(20);
  });
});

it("the option to sacrifice isn't one for a player an opponent can't cause to (Braids, Arisen Nightmare; Sigarda, Host of Herons's ruling)", () => {
  const { game, a, b } = table();
  spawn(game, "Sigarda, Host of Herons", B);
  const theirs = spawn(game, "Grizzly Bears", B);
  spawn(game, "Braids, Arisen Nightmare");
  const mine = spawn(game, "Grizzly Bears");
  pickModes(a, 0);
  a.chooseSacrificesFn = () => [mine];
  pickModes(b, 0);
  b.chooseSacrificesFn = () => [theirs];
  toStep(game, "end");
  settle(game);
  expect(zone(game, mine)).toBe("graveyard");
  expect([zone(game, theirs), life(game, B)]).toEqual(["battlefield", 18]);
});

it("the counters on each of several creatures doubled are put on at once, one event (Bristly Bill, Kalonian Hydra; rule 603.2c)", () => {
  /** How often "whenever you put one or more +1/+1 counters on one or more
   * other Heroes you control" triggers as `doubling` doubles two Heroes'. */
  const walls = (doubling: (game: Game, a: ScriptedController) => void): number => {
    const { game, a } = table();
    spawn(game, "Invisible Woman, Sue Storm");
    const heroes = [spawn(game, "Spider-Man, Brooklyn Visionary"), spawn(game, "Captain America, First Avenger")];
    for (const hero of heroes) game.state.objects[hero].counters["+1/+1"] = 1;
    let asked = 0;
    a.chooseModesFn = () => {
      asked += 1;
      return [0];
    };
    doubling(game, a);
    settle(game);
    expect(heroes.map((hero) => counters(game, hero))).toEqual([2, 2]);
    return asked;
  };
  expect(
    walls((game) => {
      lands(game, "Forest", 5);
      activate(game, spawn(game, "Bristly Bill, Spine Sower"), 0);
    }),
  ).toBe(1);
  expect(
    walls((game, a) => {
      const hydra = spawn(game, "Kalonian Hydra");
      game.state.objects[hydra].counters["+1/+1"] = 4;
      attack(game, a, [hydra]);
    }),
  ).toBe(1);
});

it("the counters put on a token are put on the one a replacement adds to it too (Chatterfang's, Peregrin Took's rulings; Fractal Summoning)", () => {
  for (const [also, added] of [["Chatterfang, Squirrel General", "Squirrel Token"], ["Peregrin Took", "Food Token"]] as const) {
    const { game } = table();
    spawn(game, also);
    lands(game, "Forest", 5);
    cast(game, toHand(game, "Fractal Summoning"), { x: 3 });
    for (const name of ["Fractal Token", added]) expect(named(game, name).map((id) => counters(game, id))).toEqual([3]);
  }
});

describe("a triggered ability a creature has, whatever sets it off, is doubled as its others are (rule 603.2d)", () => {
  it("enlist's (Keldon Flamesage beside Harmonic Prodigy; rule 702.154a)", () => {
    const gets = (doubler: string | undefined): number => {
      const { game, a } = table({ deck: "Grizzly Bears" });
      if (doubler !== undefined) spawn(game, doubler);
      const flamesage = spawn(game, "Keldon Flamesage");
      const giant = spawn(game, "Hill Giant");
      const base = pt(game, flamesage).power;
      a.choosePermanentsFn = (_view, eligible) => eligible.filter((id) => id === giant);
      a.declareAttackersFn = () => [{ attacker: flamesage, defender: B }];
      toStep(game, "declare-blockers");
      expect(game.state.objects[giant].tapped).toBe(true);
      return pt(game, flamesage).power - base;
    };
    // The Giant's power, 3.
    expect(gets(undefined)).toBe(3);
    expect(gets("Harmonic Prodigy")).toBe(6);
  });

  it("\"when a Faerie is championed with this creature\", each with its own target (Mistbind Clique)", () => {
    const { game, a } = table({ players: 3 });
    spawn(game, "Harmonic Prodigy");
    spawn(game, "Cloud Sprite");
    lands(game, "Island", 4);
    const theirs = [B, C].map((player) => lands(game, "Forest", 2, player));
    // Champion itself triggers twice as well: the second finds no Faerie.
    a.chooseModesFn = () => [0];
    a.choosePermanentsFn = (_view, eligible) => [eligible[0]];
    const wants = [B, C];
    a.chooseTargetsFn = () => [ref(wants.shift()!)];
    cast(game, toHand(game, "Mistbind Clique"));
    expect(wants).toEqual([]);
    expect(theirs.flat().every((id) => game.state.objects[id].tapped)).toBe(true);
  });
});

describe("what is remembered of an ability stays with it once a creature has mutated on top: the same object (rule 730.2c)", () => {
  /** `name` mutates onto alice's `onto`, on top of it. */
  const mutate = (game: Game, a: ScriptedController, name: string, onto: ObjectId): void => {
    for (const land of ["Forest", "Island"]) lands(game, land, 4);
    pickModes(a, 0);
    cast(game, toHand(game, name), { overload: true, targets: [ref(onto)] });
    expect(game.state.objects[onto].merged?.components[0]).toMatchObject({ cardName: name });
  };

  it("a mode chosen (Silent Hallcreeper under Glowstone Recluse)", () => {
    const { game, a } = table();
    const creeper = spawn(game, "Silent Hallcreeper");
    const asked: (readonly string[])[] = [];
    const first = (): void => {
      a.chooseModesFn = (_view, _min, _max, modes) => {
        asked.push(modes as readonly string[]);
        return [0];
      };
    };
    a.declareAttackersFn = () => [{ attacker: creeper, defender: B }];
    first();
    toStep(game, "postcombat-main");
    expect(asked.map((modes) => modes.length)).toEqual([2]);
    mutate(game, a, "Glowstone Recluse", creeper);
    first();
    nextTurn(game);
    nextTurn(game);
    toStep(game, "postcombat-main");
    expect(asked).toHaveLength(2);
    expect(asked[1]).toEqual(asked[0].slice(1));
  });

  it("that it has triggered this turn (Welcoming Vampire under Glowstone Recluse)", () => {
    const { game, a } = table();
    const vampire = spawn(game, "Welcoming Vampire");
    const held = hand(game).length;
    enter(game, "Memnite");
    expect(hand(game)).toHaveLength(held + 1);
    mutate(game, a, "Glowstone Recluse", vampire);
    enter(game, "Memnite");
    expect(hand(game)).toHaveLength(held + 1);
    // The next turn's one, whatever is on top.
    nextTurn(game);
    const later = hand(game).length;
    enter(game, "Memnite");
    expect(hand(game)).toHaveLength(later + 1);
  });

  it("that it has been activated this turn (Basking Rootwalla under Parcelbeast)", () => {
    const { game, a } = table();
    const rootwalla = spawn(game, "Basking Rootwalla");
    const pump = (): boolean =>
      game.legalActions(A).some((o) => o.kind === "activate-ability" && o.source === rootwalla && o.text.includes("+2/+2"));
    lands(game, "Forest", 6);
    expect(pump()).toBe(true);
    activate(game, rootwalla, 0);
    expect(pump()).toBe(false);
    mutate(game, a, "Parcelbeast", rootwalla);
    expect(pump()).toBe(false);
  });
});

describe("Marvin, Murderous Mimic has the activated abilities of the other creatures", () => {
  /** The abilities Marvin is offered, by their words. */
  const offered = (game: Game, marvin: ObjectId, words: string): boolean =>
    game.legalActions(A).some((o) => o.kind === "activate-ability" && o.source === marvin && o.text.includes(words));
  const use = (game: Game, marvin: ObjectId, words: string): void => {
    const offer = game.legalActions(A).find((o) => o.kind === "activate-ability" && o.source === marvin && o.text.includes(words));
    if (offer?.kind !== "activate-ability") throw new Error(`Marvin isn't offered "${words}"`);
    activate(game, marvin, offer.abilityIndex);
    game.state.objects[marvin].tapped = false;
  };

  it("one that is used up is that creature's one, whichever others leave (rule 602.5c; Loot, the Pathfinder's exhaust)", () => {
    const { game } = table();
    for (const land of ["Forest", "Island", "Mountain"]) lands(game, land, 4);
    const elves = spawn(game, "Llanowar Elves");
    spawn(game, "Loot, the Pathfinder");
    const marvin = spawn(game, "Marvin, Murderous Mimic");
    use(game, marvin, "Draw three cards");
    expect(offered(game, marvin, "Draw three cards")).toBe(false);
    game.debugMove(elves, "graveyard");
    expect(offered(game, marvin, "Draw three cards")).toBe(false);
    expect(offered(game, marvin, "3 damage")).toBe(true);
  });

  it("and so with one to use once each turn, until that creature is another object (Basking Rootwalla)", () => {
    const { game } = table();
    lands(game, "Forest", 12);
    const elves = spawn(game, "Llanowar Elves");
    const rootwalla = spawn(game, "Basking Rootwalla");
    const marvin = spawn(game, "Marvin, Murderous Mimic");
    use(game, marvin, "+2/+2");
    game.debugMove(elves, "graveyard");
    expect(offered(game, marvin, "+2/+2")).toBe(false);
    game.debugMove(rootwalla, "exile");
    game.debugMove(rootwalla, "battlefield");
    expect(offered(game, marvin, "+2/+2")).toBe(true);
  });

  it("one a leveler has at its level, when the leveler is at it, whatever Marvin's own (rule 711.2a; Joraga Treespeaker)", () => {
    const { game } = table();
    const speaker = spawn(game, "Joraga Treespeaker");
    const marvin = spawn(game, "Marvin, Murderous Mimic");
    const taps = (speakers: number, marvins: number): boolean => {
      game.state.objects[speaker].counters.level = speakers;
      game.state.objects[marvin].counters.level = marvins;
      invalidateComputedCache();
      return offered(game, marvin, "Add {G}{G}");
    };
    expect(taps(0, 0)).toBe(false);
    expect(taps(1, 0)).toBe(true);
    expect(taps(0, 1)).toBe(false);
    expect(taps(4, 7)).toBe(true);
    // Level 5 gives it to every Elf, which Marvin isn't, and has none of its own.
    expect(taps(5, 1)).toBe(true);
  });
});

it("a leveler's card in a graveyard has no level, so gives level up alone (Necrotic Ooze, Joraga Treespeaker)", () => {
  const { game } = table();
  toGraveyard(game, "Joraga Treespeaker");
  lands(game, "Forest", 2);
  const ooze = spawn(game, "Necrotic Ooze");
  const offered = (): string[] =>
    game.legalActions(A).flatMap((o) => (o.kind === "activate-ability" && o.source === ooze ? [o.text.slice(0, 8)] : []));
  expect(offered()).toEqual(["Level up"]);
  activate(game, ooze, 0);
  expect(counters(game, ooze, "level")).toBe(1);
  lands(game, "Forest", 2);
  expect(offered()).toEqual(["Level up"]);
});

describe("\"X is the mana value of the exiled card\", two exiled by an ability that triggered twice: the sum (rule 607.3; Delney's ruling)", () => {
  /** What `source`'s ability is offered with, for X. */
  const xs = (game: Game, source: ObjectId): string[] =>
    game.legalActions(A).flatMap((o) => (o.kind === "activate-ability" && o.source === source ? [/\(X=(\d+)\)/.exec(o.text)?.[1] ?? "none"] : []));

  it("and copies of both are there to cast (Elite Arcanist beside Roaming Throne)", () => {
    const enters = (type: string) => {
      const { game, a } = table();
      throne(game, type);
      lands(game, "Island", 7);
      for (const name of ["Lightning Bolt", "Counterspell"]) toHand(game, name);
      a.chooseFromZoneFn = (_view, eligible) => eligible.slice(0, 1);
      const arcanist = toHand(game, "Elite Arcanist");
      cast(game, arcanist);
      game.state.objects[arcanist].summoningSick = false;
      return { game, arcanist };
    };
    const once = enters("Goblin");
    expect(xs(once.game, once.arcanist)).toEqual(["1"]);
    const { game, arcanist } = enters("Wizard");
    expect(xs(game, arcanist)).toEqual(["3"]);
    activate(game, arcanist, 0, { x: 3, settle: false });
    resolveTop(game);
    expect(game.state.awaiting?.kind).toBe("cast-now");
    const names = game.legalActions(A).flatMap((o) => (o.kind === "cast-now" ? o.casts.map((c) => c.cardName) : []));
    expect(names).toContain("Lightning Bolt");
  });

  it("and a token is a copy of each (Soul Foundry beside Panharmonicon)", () => {
    const { game, a } = table();
    spawn(game, "Panharmonicon");
    lands(game, "Wastes", 9);
    for (const name of ["Memnite", "Grizzly Bears"]) toHand(game, name);
    a.chooseFromZoneFn = (_view, eligible) => eligible.slice(0, 1);
    const foundry = toHand(game, "Soul Foundry");
    cast(game, foundry);
    expect(xs(game, foundry)).toEqual(["2"]);
    activate(game, foundry, 0, { x: 2 });
    expect([tokensNamed(game, "Memnite"), tokensNamed(game, "Grizzly Bears")]).toEqual([1, 1]);
  });
});

describe("\"can't be blocked\", said of a creature, gives it no ability (rule 113.12; Muraganda Petroglyphs's ruling)", () => {
  it("by an ability, this turn (Escape Tunnel, Ruxa, Patient Professor)", () => {
    const { game } = table();
    spawn(game, "Ruxa, Patient Professor");
    const memnite = spawn(game, "Memnite");
    expect(pt(game, memnite)).toEqual({ power: 2, toughness: 2 });
    activate(game, spawn(game, "Escape Tunnel"), 1, { targets: [ref(memnite)] });
    expect(keywords(game, memnite).has("unblockable")).toBe(true);
    expect(pt(game, memnite)).toEqual({ power: 2, toughness: 2 });
  });

  it("by an Aura on it (Aqueous Form, Muraganda Petroglyphs); its own is one (Slither Blade)", () => {
    const { game } = table();
    spawn(game, "Muraganda Petroglyphs");
    lands(game, "Island", 1);
    const kobolds = spawn(game, "Kobolds of Kher Keep");
    cast(game, toHand(game, "Aqueous Form"), { targets: [ref(kobolds)] });
    expect(keywords(game, kobolds).has("unblockable")).toBe(true);
    expect(pt(game, kobolds)).toEqual({ power: 2, toughness: 3 });
    expect(pt(game, spawn(game, "Slither Blade"))).toEqual({ power: 1, toughness: 2 });
  });
});

it("a card is a permanent card or not as it is put into the graveyard, whatever it is played as after (rule 700.11; Brass's Tunnel-Grinder)", () => {
  const bored = (milled: string, face: number): number => {
    const { game } = table();
    const grinder = spawn(game, "Brass's Tunnel-Grinder");
    spawn(game, "Crucible of Worlds");
    const card = toLibrary(game, milled);
    game.debugApplyEffect(A, { kind: "mill", target: "you", amount: 1 }, []);
    game.dispatch({ type: "play-land", player: A, card, face });
    settle(game);
    expect(zone(game, card)).toBe("battlefield");
    toStep(game, "end");
    settle(game);
    return counters(game, grinder, "bore");
  };
  // An instant with a land on its back, and a land.
  expect(bored("Razorgrass Ambush", 1)).toBe(0);
  expect(bored("Wastes", 0)).toBe(1);
});

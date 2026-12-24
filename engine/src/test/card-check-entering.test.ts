/**
 * What the check of the most played cards found about how things enter: token
 * copies of double-faced permanents, life paid and counters put as a permanent
 * enters, copies that copy again, and what a token made attacking attacks.
 */
import { describe, expect, it } from "vitest";

import { manaValueOfObject } from "../filter.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { printedCardName } from "../state.js";
import {
  A,
  activate,
  B,
  C,
  cast,
  counters,
  D,
  destroy,
  hand,
  keywords,
  lands,
  life,
  named,
  nextTurn,
  pickFromZone,
  pickPermanents,
  pickTargets,
  pt,
  ref,
  registryOf,
  settle,
  spawn,
  subtypes,
  supertypes,
  table,
  toGraveyard,
  toHand,
  tokensNamed,
  toLibrary,
  toStep,
  types,
  zone,
} from "./harness.js";

const tokens = (game: Game): readonly ObjectId[] => game.battlefield.filter((id) => game.state.objects[id].isToken);
/** The name a permanent goes by: its up face's, or what it's a copy of. */
const shown = (game: Game, id: ObjectId): string => printedCardName(game.state.objects[id]);
const manaValue = (game: Game, id: ObjectId): number => manaValueOfObject(registryOf(game), game.state.objects[id]);

describe("a token copy of a double-faced permanent has both its faces (rule 707.8a)", () => {
  /** `id` told to transform by an effect that isn't its own. */
  const transform = (game: Game, id: ObjectId): void => {
    game.debugApplyEffect(A, { kind: "transform", target: 0 }, [ref(id)]);
    settle(game);
  };
  /** A token that's a copy of `id`, made by an effect of no card in particular. */
  const copyOf = (game: Game, id: ObjectId): ObjectId => {
    const before = new Set(tokens(game));
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 1, who: "you" }, [ref(id)]);
    settle(game);
    const made = tokens(game).filter((token) => !before.has(token));
    expect(made).toHaveLength(1);
    return made[0];
  };

  it("Reflection of Kiki-Jiki: the copy of Bloodline Keeper turns into Lord of Lineage", () => {
    const { game } = table();
    const fable = spawn(game, "Fable of the Mirror-Breaker");
    transform(game, fable);
    expect(shown(game, fable)).toBe("Reflection of Kiki-Jiki");
    const keeper = spawn(game, "Bloodline Keeper");
    const vampires = [1, 2, 3, 4].map(() => spawn(game, "Vampire Noble"));
    lands(game, "Swamp", 2);
    activate(game, fable, 0, { targets: [ref(keeper)] });
    const token = named(game, "Bloodline Keeper").find((id) => id !== keeper)!;
    expect(shown(game, token)).toBe("Bloodline Keeper");
    expect(pt(game, vampires[0])).toEqual({ power: 3, toughness: 2 });
    activate(game, token, 1);
    expect(shown(game, token)).toBe("Lord of Lineage");
    expect(pt(game, token)).toEqual({ power: 5, toughness: 5 });
    expect(pt(game, vampires[0])).toEqual({ power: 5, toughness: 4 });
    expect(shown(game, keeper)).toBe("Bloodline Keeper");
  });

  it("Helm of the Host: the token Sephiroth is transformed by its own trigger's fourth time", () => {
    const { game, a } = table();
    pickTargets(a, B);
    const sephiroth = spawn(game, "Sephiroth, Fabled SOLDIER");
    const helm = spawn(game, "Helm of the Host");
    game.debugApplyEffect(A, { kind: "attach", target: 0 }, [ref(sephiroth)], { source: helm });
    expect(game.state.objects[helm].attachedTo).toBe(sephiroth);
    a.chooseModesFn = () => []; // sacrifices nothing as it enters
    toStep(game, "begin-combat");
    settle(game);
    const [token] = tokens(game);
    expect(shown(game, token)).toBe("Sephiroth, Fabled SOLDIER");
    expect(supertypes(game, token)).not.toContain("legendary");
    for (let i = 0; i < 4; i += 1) destroy(game, spawn(game, "Grizzly Bears", B));
    expect(shown(game, sephiroth)).toBe("Sephiroth, One-Winged Angel");
    expect(shown(game, token)).toBe("Sephiroth, One-Winged Angel");
    // The Helm's exception is part of both faces.
    expect(supertypes(game, token)).not.toContain("legendary");
  });

  it("made of one with its back face up, it has its back face up, and can turn back", () => {
    const { game } = table();
    const delver = spawn(game, "Delver of Secrets");
    transform(game, delver);
    const token = copyOf(game, delver);
    expect(shown(game, token)).toBe("Insectile Aberration");
    // A double-faced permanent with its back up: its front's mana cost (712.8e).
    expect(manaValue(game, token)).toBe(1);
    transform(game, token);
    expect(shown(game, token)).toBe("Delver of Secrets");
    expect(pt(game, token)).toEqual({ power: 1, toughness: 1 });
    expect(shown(game, delver)).toBe("Insectile Aberration");
  });

  it("a copy of the copy has them too, and a Clone of either has not", () => {
    const { game, a } = table();
    const first = copyOf(game, spawn(game, "Bloodline Keeper"));
    transform(game, first);
    const second = copyOf(game, first);
    expect(shown(game, second)).toBe("Lord of Lineage");
    transform(game, second);
    expect(shown(game, second)).toBe("Bloodline Keeper");
    // "Clone is not a double-faced card, so a token that is created as a copy
    // of a Clone is not a double-faced token" (the rule's example).
    a.chooseCopyFn = () => first;
    lands(game, "Island", 4);
    const clone = toHand(game, "Clone");
    cast(game, clone);
    const third = copyOf(game, clone);
    for (const id of [clone, third]) {
      expect(shown(game, id)).toBe("Lord of Lineage");
      transform(game, id);
      expect(shown(game, id)).toBe("Lord of Lineage");
    }
  });

  it("as any other copy effect has changed both of them", () => {
    const { game, a } = table();
    const keeper = spawn(game, "Bloodline Keeper");
    const prodigal = spawn(game, "Prodigal Pyromancer");
    lands(game, "Forest", 2);
    lands(game, "Island", 1);
    pickPermanents(a, prodigal);
    cast(game, toHand(game, "Cytoshape"), { targets: [ref(keeper)] });
    const token = copyOf(game, keeper);
    for (const id of [keeper, token]) transform(game, id);
    nextTurn(game);
    // The card's copy effect ends with the turn; what the token was made with doesn't.
    expect(shown(game, keeper)).toBe("Lord of Lineage");
    expect(shown(game, token)).toBe("Prodigal Pyromancer");
  });

  it("so has one of a double-faced card that isn't on the battlefield, front face up", () => {
    const { game } = table();
    const feldon = spawn(game, "Feldon of the Third Path");
    lands(game, "Mountain", 3);
    activate(game, feldon, 0, { targets: [ref(toGraveyard(game, "Bloodline Keeper"))] });
    const [token] = tokens(game);
    expect(shown(game, token)).toBe("Bloodline Keeper");
    transform(game, token);
    expect(shown(game, token)).toBe("Lord of Lineage");
    // Feldon's exception is part of both faces.
    expect(types(game, token)).toContain("artifact");
  });

  it("and one of a creature that has died, with the face up that it last had up (rule 608.2h)", () => {
    const { game } = table();
    spawn(game, "Ratadrabik of Urborg");
    const sephiroth = spawn(game, "Sephiroth, Fabled SOLDIER");
    transform(game, sephiroth);
    destroy(game, sephiroth);
    const [token] = tokens(game);
    expect(shown(game, token)).toBe("Sephiroth, One-Winged Angel");
    transform(game, token);
    expect(shown(game, token)).toBe("Sephiroth, Fabled SOLDIER");
    expect(supertypes(game, token)).not.toContain("legendary");
    // A token that ceased to exist too: only what it last was is left of it.
    const keeper = copyOf(game, spawn(game, "Bloodline Keeper"));
    transform(game, keeper);
    lands(game, "Swamp", 3);
    const before = new Set(tokens(game));
    cast(game, toHand(game, "Saw in Half"), { targets: [ref(keeper)] });
    expect(game.battlefield).not.toContain(keeper);
    const halves = tokens(game).filter((id) => !before.has(id));
    expect(halves).toHaveLength(2);
    expect(halves.map((id) => shown(game, id))).toEqual(["Lord of Lineage", "Lord of Lineage"]);
    transform(game, halves[0]);
    expect(shown(game, halves[0])).toBe("Bloodline Keeper");
    // Half of 5/5 rounded up on either face, and +2/+2 from the other Lord.
    expect(pt(game, halves[0])).toEqual({ power: 5, toughness: 5 });
    expect(pt(game, halves[1])).toEqual({ power: 3, toughness: 3 });
  });

  it("a stack of them turns over token by token, each hearing of it, as night falls", () => {
    const { game } = table();
    game.debugApplyEffect(A, { kind: "day-night", value: "day" });
    const watch = spawn(game, "Village Watch");
    const cult = spawn(game, "Cult of the Waxing Moon"); // a Wolf for each that transforms into a non-Human creature
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 10, who: "you" }, [ref(watch)]);
    settle(game);
    expect(tokensNamed(game, "Village Watch")).toBe(10);
    game.debugApplyEffect(A, { kind: "day-night", value: "night" });
    settle(game);
    expect(types(game, cult)).toContain("creature");
    expect(tokensNamed(game, "Wolf Token")).toBe(11);
    const watches = named(game, "Village Watch");
    expect(watches.map((id) => shown(game, id))).toEqual(watches.map(() => "Village Reavers"));
  });

  it("a daybound one made of a card at night turns over at once, and makes it day when it's neither (rules 702.145c-d)", () => {
    const board = (value: "night" | null): { up: string; dayNight: string | null } => {
      const { game } = table();
      if (value !== null) game.debugApplyEffect(A, { kind: "day-night", value });
      const feldon = spawn(game, "Feldon of the Third Path");
      lands(game, "Mountain", 3);
      activate(game, feldon, 0, { targets: [ref(toGraveyard(game, "Village Watch"))] });
      return { up: shown(game, tokens(game)[0]), dayNight: game.state.dayNight };
    };
    expect(board("night")).toEqual({ up: "Village Reavers", dayNight: "night" });
    expect(board(null)).toEqual({ up: "Village Watch", dayNight: "day" });
  });

  it("a Clone of a back face has mana value 0, which a copy with both faces hasn't (rule 202.3b)", () => {
    const { game, a } = table();
    const delver = spawn(game, "Delver of Secrets");
    transform(game, delver);
    a.chooseCopyFn = () => delver;
    lands(game, "Island", 4);
    const clone = toHand(game, "Clone");
    cast(game, clone);
    expect([delver, clone, copyOf(game, delver)].map((id) => [shown(game, id), manaValue(game, id)])).toEqual([
      ["Insectile Aberration", 1],
      ["Insectile Aberration", 0],
      ["Insectile Aberration", 1],
    ]);
    // The rule's own example: a back face that becomes a copy of another card's.
    const ravager = spawn(game, "Huntmaster of the Fells");
    transform(game, ravager);
    expect(manaValue(game, ravager)).toBe(4);
    game.debugApplyEffect(A, { kind: "become-copy", target: 0, of: 1 }, [ref(delver), ref(ravager)]);
    expect([shown(game, delver), manaValue(game, delver)]).toEqual(["Ravager of the Fells", 0]);
  });

  it("Jin-Gitaxias: the copy of a double-faced spell becomes a double-faced token (rule 707.10g)", () => {
    const { game } = table();
    spawn(game, "Jin-Gitaxias, Progress Tyrant");
    lands(game, "Island", 8);
    const compass = toHand(game, "Thaumatic Compass");
    cast(game, compass);
    const token = named(game, "Thaumatic Compass").find((id) => game.state.objects[id].isToken)!;
    expect(token).toBeDefined();
    // "At the beginning of your end step, if you control seven or more lands, transform this artifact."
    nextTurn(game);
    expect(shown(game, compass)).toBe("Spires of Orazca");
    expect(shown(game, token)).toBe("Spires of Orazca");
  });
});

describe("a shock land's 2 life is paid, or not, before it enters (rule 614.12a)", () => {
  const top = (game: Game): ObjectId => game.state.zones.perPlayer[A].library[0];
  /** Bring `land` in from Alice's hand as her land for the turn. */
  const play = (game: Game, land: ObjectId): void => {
    game.dispatch({ type: "play-land", player: A, card: land });
    settle(game);
  };

  it("Multiversal Passage: paid for, it enters untapped, so Amulet of Vigor has nothing to untap", () => {
    const board = (pay: boolean): { asked: string; stack: number; tapped: boolean; life: number } => {
      const { game, a } = table();
      spawn(game, "Amulet of Vigor"); // "Whenever a permanent you control enters tapped, untap it."
      a.chooseCreatureTypeFn = () => "Forest";
      let asked = "never";
      a.payLifeForUntappedFn = (_view, source) => {
        asked = zone(game, source);
        return pay;
      };
      const passage = toHand(game, "Multiversal Passage");
      game.dispatch({ type: "play-land", player: A, card: passage });
      game.advanceUntil((s) => s.awaiting === null && zone(game, passage) === "battlefield");
      const seen = { asked, stack: game.state.zones.shared.stack.length, tapped: game.state.objects[passage].tapped, life: life(game) };
      settle(game);
      expect(game.state.objects[passage].tapped).toBe(false);
      expect(subtypes(game, passage)).toEqual(["Forest"]);
      return seen;
    };
    expect(board(true)).toEqual({ asked: "hand", stack: 0, tapped: false, life: 18 });
    expect(board(false)).toEqual({ asked: "hand", stack: 1, tapped: true, life: 20 });
  });

  it("played or fetched from a library, it's asked about before the next card is seen or the library shuffled", () => {
    const { game, a } = table();
    spawn(game, "Oracle of Mul Daya"); // the top card revealed, and lands played from it
    const pool = toLibrary(game, "Breeding Pool");
    const seen: ObjectId[] = [];
    a.payLifeForUntappedFn = () => {
      seen.push(top(game));
      return true;
    };
    play(game, pool);
    expect(seen).toEqual([pool]);
    expect(zone(game, pool)).toBe("battlefield");
    expect(game.state.objects[pool].tapped).toBe(false);
    const tomb = toLibrary(game, "Overgrown Tomb");
    const next = toLibrary(game, "Lightning Bolt");
    pickFromZone(a, tomb);
    activate(game, spawn(game, "Verdant Catacombs"), 0);
    expect(seen).toEqual([pool, next]);
    expect(zone(game, tomb)).toBe("battlefield");
    expect(life(game)).toBe(20 - 2 - 1 - 2);
  });

  it("two entering together are asked about in turn, with what the first left to pay", () => {
    const { game, a } = table({ life: 3 });
    lands(game, "Forest", 4);
    const found = [toLibrary(game, "Breeding Pool"), toLibrary(game, "Temple Garden")];
    pickFromZone(a, ...found);
    const asked: string[] = [];
    a.payLifeForUntappedFn = () => {
      asked.push(found.map((id) => zone(game, id)).join());
      return true;
    };
    cast(game, toHand(game, "Skyshroud Claim"));
    expect(asked).toEqual(["library,library"]);
    expect(life(game)).toBe(1);
    expect(found.map((id) => game.state.objects[id].tapped).sort()).toEqual([false, true]);
  });

  it("put there tapped, it may still be paid for (its ruling), and is asked about where that would be noticed", () => {
    const farseek = (beside: string | null): { asked: number; tapped: boolean; life: number; drawn: number } => {
      const { game, a } = table();
      lands(game, "Forest", 2);
      if (beside !== null) spawn(game, beside);
      const tomb = toLibrary(game, "Overgrown Tomb");
      pickFromZone(a, tomb);
      let asked = 0;
      a.payLifeForUntappedFn = (view) => {
        asked += 1;
        expect(view.state.awaiting).toMatchObject({ kind: "pay-life-for-untapped", anyway: "tapped" });
        return true;
      };
      const spell = toHand(game, "Farseek");
      const before = hand(game).length - 1;
      cast(game, spell);
      return { asked, tapped: game.state.objects[tomb].tapped, life: life(game), drawn: hand(game).length - before };
    };
    // "Whenever you lose life, draw that many cards."
    expect(farseek("Vilis, Broker of Blood")).toEqual({ asked: 1, tapped: true, life: 18, drawn: 2 });
    // With nothing to notice, nobody would: it isn't asked.
    expect(farseek(null)).toEqual({ asked: 0, tapped: true, life: 20, drawn: 0 });
    expect(farseek("Amulet of Vigor")).toEqual({ asked: 0, tapped: false, life: 20, drawn: 0 });
  });

  it("another permanent's \"enters untapped\" asks nothing for it, and Vesuva enters tapped as one", () => {
    const { game, a } = table();
    const crypt = spawn(game, "Blood Crypt");
    let asked = 0;
    a.payLifeForUntappedFn = () => {
      asked += 1;
      return true;
    };
    a.chooseCopyFn = () => crypt;
    const vesuva = toHand(game, "Vesuva"); // "You may have this land enter tapped as a copy of any land"
    play(game, vesuva);
    expect([shown(game, vesuva), game.state.objects[vesuva].tapped]).toEqual(["Blood Crypt", true]);
    // As a copy that nothing has enter tapped, it is asked.
    lands(game, "Island", 3);
    const copy = toHand(game, "Copy Land");
    cast(game, copy);
    expect([shown(game, copy), game.state.objects[copy].tapped, asked]).toEqual(["Blood Crypt", false, 1]);
    spawn(game, "Spelunking"); // "Lands you control enter untapped."
    const foundry = toHand(game, "Sacred Foundry");
    play(game, foundry);
    expect([game.state.objects[foundry].tapped, asked, life(game)]).toEqual([false, 1, 18]);
  });

  it("one that can't enter isn't paid for", () => {
    const { game, a } = table();
    spawn(game, "Worms of the Earth", B); // "Lands can't enter the battlefield."
    const vents = toHand(game, "Steam Vents");
    let asked = 0;
    a.payLifeForUntappedFn = () => {
      asked += 1;
      return true;
    };
    game.debugApplyEffect(A, { kind: "put-onto-battlefield", target: 0 }, [ref(vents)]);
    settle(game);
    expect([asked, zone(game, vents), life(game)]).toEqual([0, "hand", 20]);
  });

  it("Ashiok, Wicked Manipulator: the two cards exiled instead aren't the land being played (rule 614.13c's example)", () => {
    const { game, a } = table();
    spawn(game, "Ashiok, Wicked Manipulator");
    spawn(game, "Oracle of Mul Daya");
    const under = [toLibrary(game, "Hill Giant"), toLibrary(game, "Grizzly Bears")];
    const pool = toLibrary(game, "Breeding Pool");
    a.payLifeForUntappedFn = () => true;
    play(game, pool);
    expect([zone(game, pool), ...under.map((id) => zone(game, id))]).toEqual(["battlefield", "exile", "exile"]);
    expect(game.state.objects[pool].tapped).toBe(false);
    expect(life(game)).toBe(20);
  });
});

describe("the counters a permanent enters with are one placement, part of how it enters (rules 122.6, 614.12)", () => {
  it("Vorinclex: doesn't change those of a permanent entering at the same time (Winding Constrictor's ruling)", () => {
    // Rise of the Dark Realms returns both at once; Triskelion enters with three.
    const triskelionBeside = (doubler: string, moved: "first" | "last"): number => {
      const { game } = table();
      lands(game, "Swamp", 9);
      const early = moved === "first" ? toGraveyard(game, doubler) : null;
      const triskelion = toGraveyard(game, "Triskelion");
      const id = early ?? toGraveyard(game, doubler);
      cast(game, toHand(game, "Rise of the Dark Realms"));
      expect([zone(game, id), zone(game, triskelion)]).toEqual(["battlefield", "battlefield"]);
      return counters(game, triskelion);
    };
    for (const doubler of ["Vorinclex, Monstrous Raider", "Lae'zel, Vlaakith's Champion", "Winding Constrictor", "Corpsejack Menace"]) {
      expect([doubler, triskelionBeside(doubler, "last"), triskelionBeside(doubler, "first")]).toEqual([doubler, 3, 3]);
    }
  });

  it("Doubling Season: nor the lore counter of a Saga entering with it (rule 714.3a)", () => {
    const { game } = table();
    lands(game, "Plains", 4);
    const season = toGraveyard(game, "Doubling Season");
    const saga = toGraveyard(game, "History of Benalia");
    cast(game, toHand(game, "Replenish")); // "Return all enchantment cards from your graveyard to the battlefield."
    expect([zone(game, season), zone(game, saga)]).toEqual(["battlefield", "battlefield"]);
    expect(counters(game, saga, "lore")).toBe(1);
  });

  /** `name`, with no +1/+1 counter on it, dies beside Mikaeus (and `beside`) and comes back: its +1/+1 counters. */
  const undying = (name: string, beside: string | null = null): number => {
    const { game } = table();
    spawn(game, "Mikaeus, the Unhallowed");
    if (beside !== null) spawn(game, beside);
    const id = spawn(game, name);
    delete game.state.objects[id].counters["+1/+1"];
    destroy(game, id);
    expect(zone(game, id)).toBe("battlefield");
    return counters(game, id);
  };

  it("a permanent's own ability doesn't change the counter an effect returns it with (Kami of Whispered Hopes' ruling)", () => {
    expect(undying("Grizzly Bears")).toBe(1);
    expect(undying("Grizzly Bears", "Vorinclex, Monstrous Raider")).toBe(2);
    for (const name of ["Lae'zel, Vlaakith's Champion", "Vorinclex, Monstrous Raider", "Winding Constrictor", "Corpsejack Menace"]) {
      expect([name, undying(name)]).toEqual([name, 1]);
    }
    const blinked = (name: string): number => {
      const { game } = table();
      lands(game, "Island", 2);
      const id = spawn(game, name);
      cast(game, toHand(game, "Planar Incision"), { targets: [ref(id)] }); // "… return it … with a +1/+1 counter on it"
      return counters(game, id);
    };
    expect(["Grizzly Bears", "Vorinclex, Monstrous Raider", "Kami of Whispered Hopes"].map(blinked)).toEqual([1, 1, 1]);
  });

  it("Mikaeus: Triskelion comes back with three and one, which Lae'zel makes one more, not two (rule 616.1)", () => {
    expect(undying("Triskelion")).toBe(4);
    expect(undying("Triskelion", "Lae'zel, Vlaakith's Champion")).toBe(5);
    expect(undying("Triskelion", "Vorinclex, Monstrous Raider")).toBe(8);
  });

  it("Opal Palace: Vorinclex isn't there to double his own, and what Ghave enters with is changed once", () => {
    const palace = (commander: string, casts: number, beside: string | null): number => {
      const { game } = table({ commanders: [commander] });
      if (beside !== null) spawn(game, beside);
      game.state.players[A].commanderCastCounts[commander] = casts - 1;
      const land = spawn(game, "Opal Palace");
      lands(game, "Wastes", 1);
      game.dispatch({ type: "activate-ability", player: A, source: land, abilityIndex: 1, targets: [], manaColors: ["G"] });
      for (const basic of ["Swamp", "Plains", "Forest", "Forest"]) lands(game, basic, 3);
      const id = game.state.zones.shared.command.find((each) => game.state.objects[each].cardName === commander)!;
      cast(game, id);
      expect(zone(game, id)).toBe("battlefield");
      return counters(game, id);
    };
    expect(palace("Vorinclex, Monstrous Raider", 1, null)).toBe(1);
    expect(palace("Vorinclex, Monstrous Raider", 2, null)).toBe(2);
    expect(palace("Ghave, Guru of Spores", 1, null)).toBe(6);
    // "That many plus one": 5 + 1 + 1.
    expect(palace("Ghave, Guru of Spores", 1, "Hardened Scales")).toBe(7);
  });

  it("Lae'zel: an Overlord cast for its impending cost is no creature as it enters, so it gets its four time counters", () => {
    const timeCounters = (beside: string | null): number => {
      const { game } = table();
      if (beside !== null) spawn(game, beside);
      lands(game, "Forest", 3);
      const overlord = toHand(game, "Overlord of the Hauntwoods");
      cast(game, overlord, { via: "impending" });
      expect(types(game, overlord)).toEqual(["enchantment"]);
      return counters(game, overlord, "time");
    };
    expect(timeCounters(null)).toBe(4);
    expect(timeCounters("Vorinclex, Monstrous Raider")).toBe(8); // any permanent
    expect(timeCounters("Lae'zel, Vlaakith's Champion")).toBe(4);
    expect(timeCounters("Winding Constrictor")).toBe(4);
  });
});

describe("what enters as a copy of a permanent that copies as it enters is asked again as that (rule 707.5)", () => {
  /** Alice answers each question of what to copy with the next of `picks`; who was asked as what, and offered what. */
  const answers = (seat: ReturnType<typeof table>["a"], ...picks: readonly (ObjectId | null)[]) => {
    const asked: { as?: string; options: readonly ObjectId[] }[] = [];
    seat.chooseCopyFn = (view, _source, options) => {
      const { awaiting } = view.state;
      asked.push({ ...(awaiting?.kind === "choose-copy" && awaiting.as !== undefined ? { as: awaiting.as } : {}), options });
      return picks[asked.length - 1] ?? null;
    };
    return asked;
  };

  it("Phyrexian Metamorph as Cursed Mirror: a hasty Hill Giant until end of turn, then the Mirror", () => {
    const { game, a } = table();
    lands(game, "Island", 4);
    const mirror = spawn(game, "Cursed Mirror", B);
    const giant = spawn(game, "Hill Giant", B);
    const asked = answers(a, mirror, giant);
    const morph = toHand(game, "Phyrexian Metamorph");
    cast(game, morph);
    expect(asked).toEqual([{ options: [mirror, giant] }, { as: "Cursed Mirror", options: [giant] }]);
    expect(shown(game, morph)).toBe("Hill Giant");
    expect(pt(game, morph)).toEqual({ power: 3, toughness: 3 });
    expect(keywords(game, morph).has("haste")).toBe(true);
    expect(types(game, morph)).toEqual(["creature"]);
    nextTurn(game);
    expect(shown(game, morph)).toBe("Cursed Mirror");
    expect(types(game, morph)).toEqual(["artifact"]);
    expect(keywords(game, morph).has("haste")).toBe(false);
  });

  it("declining the second copy, it is the first: a Clone of an uncopied Clone that copies nothing dies", () => {
    const { game, a } = table();
    lands(game, "Island", 8);
    const mirror = spawn(game, "Cursed Mirror", B);
    expect(answers(a, mirror, null)).toEqual([]);
    spawn(game, "Hill Giant", B);
    const morph = toHand(game, "Phyrexian Metamorph");
    cast(game, morph);
    expect([zone(game, morph), shown(game, morph)]).toEqual(["battlefield", "Cursed Mirror"]);
  });

  it("Altered Ego as Clone: what it copies next is copied with none of Altered Ego's own counters (rule 707.9e's example)", () => {
    const { game, a } = table();
    lands(game, "Island", 4);
    lands(game, "Forest", 4);
    // A Clone that copied nothing, kept alive by a counter no copy of it gets.
    const clone = spawn(game, "Clone", B);
    game.state.objects[clone].counters["+1/+1"] = 1;
    const giant = spawn(game, "Hill Giant", B);
    const asked = answers(a, clone, giant);
    const ego = toHand(game, "Altered Ego");
    cast(game, ego, { x: 2 }); // "… except it enters with X additional +1/+1 counters on it."
    expect(asked).toEqual([{ options: [clone, giant] }, { as: "Clone", options: [giant] }]);
    expect([shown(game, ego), counters(game, ego)]).toEqual(["Hill Giant", 0]);
    // Copying the Giant itself, it has them.
    lands(game, "Island", 4);
    lands(game, "Forest", 4);
    answers(a, giant);
    const other = toHand(game, "Altered Ego");
    cast(game, other, { x: 2 });
    expect([shown(game, other), counters(game, other)]).toEqual(["Hill Giant", 2]);
  });
});

describe("compleated is one of the replacements of how many counters it enters with (rules 702.150a, 616.1)", () => {
  it("Vraska, Betrayal's Sting paid for with life: doubled first, then two fewer", () => {
    const loyalty = (swamps: number, beside: string | null, whose = A): number => {
      const { game } = table();
      if (beside !== null) spawn(game, beside, whose);
      lands(game, "Swamp", swamps);
      const vraska = toHand(game, "Vraska, Betrayal's Sting"); // {4}{B}{B/P}, loyalty 6
      cast(game, vraska);
      expect(life(game)).toBe(swamps === 6 ? 20 : 18);
      return counters(game, vraska, "loyalty");
    };
    expect([loyalty(6, null), loyalty(5, null)]).toEqual([6, 4]);
    // "You may double first": 6 x 2 - 2, enough for her -9 at once.
    expect([loyalty(6, "Doubling Season"), loyalty(5, "Doubling Season")]).toEqual([12, 10]);
    expect(loyalty(5, "Vorinclex, Monstrous Raider")).toBe(10);
    // Halved by an opponent's, whichever way is better for her: (6 - 2) / 2.
    expect(loyalty(5, "Vorinclex, Monstrous Raider", B)).toBe(2);
  });
});

describe("a token created attacking that player or a planeswalker they control", () => {
  /** What Alice is asked a creature attacks, answering with the last thing offered. */
  const askedTargets = (seat: ReturnType<typeof table>["a"]): (PlayerId | ObjectId)[][] => {
    const offered: (PlayerId | ObjectId)[][] = [];
    seat.chooseAttackTargetsFn = (_view, creatures) => {
      offered.push(...creatures.map((c) => [...c.options]));
      return creatures.map((c) => ({ object: c.object, target: c.options.at(-1)! }));
    };
    return offered;
  };
  /** Attack `defender` with `attacker` and run until its attack triggers have resolved. */
  const attackAt = (game: Game, seat: ReturnType<typeof table>["a"], attacker: ObjectId, defender: PlayerId): void => {
    seat.declareAttackersFn = () => [{ attacker, defender }];
    game.advanceUntil((s) => s.turn.step === "declare-blockers");
  };

  it("Goldlust Triad, Adeline: never a battle that player controls (its ruling)", () => {
    const board = (name: string, walker: boolean) => {
      const { game, a } = table({ players: 4 });
      const attacker = spawn(game, name);
      const battle = spawn(game, "Invasion of Zendikar", C);
      game.state.objects[battle].protector = D; // so Alice could attack it (rule 310.9b)
      const jace = walker ? spawn(game, "Jace Beleren", C) : null;
      a.chooseModesFn = (view) => (view.state.awaiting?.kind === "choose-modes" && view.state.awaiting.about === C ? [0] : []);
      const offered = askedTargets(a);
      attackAt(game, a, attacker, B);
      const atCarol = game.battlefield.filter((id) => {
        const { isToken, attacking } = game.state.objects[id];
        return isToken && (attacking === C || attacking === battle || attacking === jace);
      });
      expect(atCarol).toHaveLength(1);
      return { offered, attacking: game.state.objects[atCarol[0]].attacking, jace };
    };
    for (const name of ["Goldlust Triad", "Adeline, Resplendent Cathar"]) {
      expect(board(name, false)).toMatchObject({ offered: [], attacking: C });
      const { offered, attacking, jace } = board(name, true);
      expect(offered).toEqual([[C, jace]]);
      expect(attacking).toBe(jace);
    }
  });

  it("myriad: its tokens all enter at the same time, once each opponent has been asked about (its ruling)", () => {
    const { game, a } = table({ players: 4 });
    const triad = spawn(game, "Goldlust Triad");
    spawn(game, "Mister Fantastic, Reed Richards"); // "Whenever one or more tokens you control enter, you may draw a card."
    const asked: (PlayerId | "draw")[] = [];
    const there: number[] = [];
    a.chooseModesFn = (view) => {
      const { awaiting } = view.state;
      asked.push(awaiting?.kind === "choose-modes" && awaiting.about !== undefined ? awaiting.about : "draw");
      there.push(tokensNamed(game, "Goldlust Triad"));
      return [0];
    };
    attackAt(game, a, triad, B);
    expect(asked).toEqual([C, D, "draw"]);
    expect(there).toEqual([0, 0, 2]);
    expect(
      tokens(game)
        .map((id) => game.state.objects[id].attacking)
        .sort(),
    ).toEqual([C, D]);
    game.advanceUntil((s) => s.turn.step === "postcombat-main" && s.priority.holder === A && s.zones.shared.stack.length === 0);
    expect(tokensNamed(game, "Goldlust Triad")).toBe(0);
  });

  it("myriad: the defending player is whom it is attacking as the ability resolves (rule 508.5)", () => {
    const { game, a, b } = table({ players: 4 });
    const triad = spawn(game, "Goldlust Triad");
    lands(game, "Island", 3, B);
    const signpost = toHand(game, "Misleading Signpost", B);
    a.declareAttackersFn = () => [{ attacker: triad, defender: B }];
    game.advanceUntil((s) => s.turn.step === "declare-attackers" && s.priority.holder === B && s.awaiting === null);
    expect(game.state.zones.shared.stack).toHaveLength(1); // myriad
    pickTargets(b, triad);
    b.chooseAttackTargetsFn = (_view, creatures) => creatures.map((c) => ({ object: c.object, target: C }));
    const about: PlayerId[] = [];
    a.chooseModesFn = (view) => {
      const { awaiting } = view.state;
      if (awaiting?.kind !== "choose-modes" || awaiting.about === undefined) return [];
      about.push(awaiting.about);
      return [0];
    };
    cast(game, signpost, { player: B });
    expect(game.state.objects[triad].attacking).toBe(C);
    settle(game);
    expect(about).toEqual([B, D]);
    expect(
      tokens(game)
        .map((id) => game.state.objects[id].attacking)
        .sort(),
    ).toEqual([B, D]);
  });
});

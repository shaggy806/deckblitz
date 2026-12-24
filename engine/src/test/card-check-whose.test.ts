/**
 * Faults a check of the most played cards found in whose something is: players
 * who have left the game (rule 800.4a), and who "you" and "your hand" are
 * (rules 109.5, 113.8, 402.1).
 */
import { describe, expect, it } from "vitest";

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { BUILTIN_CARDS } from "../cards/generated.js";
import { PLANE_DEFINITIONS } from "../cards/planes.js";
import type { EffectSpec } from "../effects.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import {
  A,
  activate,
  B,
  C,
  cast,
  checkStateBased,
  controller,
  counters,
  destroy,
  enter,
  hand,
  keywords,
  lands,
  life,
  loyalty,
  nextTurn,
  pickFromZone,
  pickModes,
  pickPermanents,
  pickTargets,
  pt,
  ref,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  tokensNamed,
  toLibrary,
  toStep,
  zone,
} from "./harness.js";

// What a player who has left the game owns left with them (rule 800.4a). The
// engine leaves their permanents on the battlefield's list, to be seen, so a
// scan of it has to pass over them, as `matchesFilter` does.
describe("the permanents of a player who has left the game (rule 800.4a)", () => {
  /** What the proliferate question offers `seat` as `ask` raises it. */
  const offeredToProliferate = (seat: ReturnType<typeof table>["a"], ask: () => void): string[] => {
    const offered: string[] = [];
    seat.chooseProliferateFn = (_view, eligible) => {
      for (const t of eligible) offered.push(t.kind === "player" ? t.player : t.kind === "object" ? t.object : "");
      return eligible;
    };
    ask();
    return offered;
  };

  it("can't be chosen to proliferate: Cankerbloom", () => {
    const { game, a } = table({ players: 3 });
    lands(game, "Wastes", 1);
    const bloom = spawn(game, "Cankerbloom");
    const [bobs, carols] = [spawn(game, "Grizzly Bears", B), spawn(game, "Grizzly Bears", C)];
    for (const id of [bobs, carols]) game.state.objects[id].counters["+1/+1"] = 1;
    game.concede(C);
    expect(offeredToProliferate(a, () => activate(game, bloom, 0, { modes: [2] }))).toEqual([bobs]);
    expect([counters(game, bobs), counters(game, carols)]).toEqual([2, 1]);
  });

  it("ask nothing where only they have counters, and set off no All Will Be One: Karn's Bastion", () => {
    const { game, a } = table({ players: 4 });
    const bastion = spawn(game, "Karn's Bastion");
    lands(game, "Wastes", 4);
    spawn(game, "All Will Be One");
    const carols = [spawn(game, "Grizzly Bears", C), spawn(game, "Karn, the Great Creator", C)];
    game.state.objects[carols[0]].counters["+1/+1"] = 1;
    game.concede(C);
    expect(offeredToProliferate(a, () => activate(game, bastion, 1))).toEqual([]);
    expect(carols.map((id) => Object.values(game.state.objects[id].counters))).toEqual([[1], [5]]);
  });

  it("are no part of the most common color among all permanents: Goham Djinn", () => {
    const { game } = table({ players: 3 });
    const djinn = spawn(game, "Goham Djinn");
    for (let i = 0; i < 2; i += 1) spawn(game, "Savannah Lions", C);
    expect(pt(game, djinn)).toEqual({ power: 5, toughness: 5 });
    game.concede(C);
    expect(pt(game, djinn)).toEqual({ power: 3, toughness: 3 });
  });

  it("and what counters they had cost Lumbering Megasloth nothing less", () => {
    const { game } = table({ players: 3 });
    game.state.objects[spawn(game, "Grizzly Bears", C)].counters["+1/+1"] = 5;
    game.state.players[C].counters.poison = 4;
    lands(game, "Forest", 5);
    const sloth = toHand(game, "Lumbering Megasloth");
    const offered = (): boolean => game.legalActions(A).some((o) => o.kind === "cast-spell" && o.card === sloth);
    expect(offered()).toBe(true);
    game.concede(C);
    expect(offered()).toBe(false);
  });

  it("have no effect to pay to ignore: Leonin Arbiter", () => {
    const { game } = table({ players: 3 });
    const arbiter = spawn(game, "Leonin Arbiter", C);
    lands(game, "Wastes", 2);
    const offered = (): number => game.legalActions(A).filter((o) => o.kind === "ignore-static-effect").length;
    expect(offered()).toBe(1);
    game.concede(C);
    expect(offered()).toBe(0);
    expect(game.canDispatch({ type: "ignore-static-effect", player: A, permanent: arbiter })).not.toBeNull();
  });

  it("aren't there to attack: a battle its protector still defends", () => {
    const { game } = table({ players: 3 });
    spawn(game, "Grizzly Bears");
    const siege = spawn(game, "Invasion of Ikoria", C);
    game.state.objects[siege].protector = B;
    game.state.objects[siege].counters.defense = 6;
    toStep(game, "declare-attackers", A);
    const defenders = (): readonly string[] => game.legalActions(A).flatMap((o) => (o.kind === "declare-attackers" ? o.defenders : []));
    expect(defenders()).toEqual([B, C, siege]);
    game.concede(C);
    expect(defenders()).toEqual([B]);
  });

  it("don't turn over as day comes, nor ask their player whom to enchant: Curse of Leeches", () => {
    const { game } = table({ players: 4 });
    const turnTo = (value: "day" | "night"): void => {
      game.debugApplyEffect(A, { kind: "day-night", value }, []);
      settle(game);
    };
    const curse = spawn(game, "Curse of Leeches", C);
    turnTo("night");
    expect(game.state.objects[curse].face).toBe(1);
    game.concede(C);
    turnTo("day");
    expect(game.state.dayNight).toBe("day");
    expect(game.state.awaiting).toBeNull();
    expect(game.state.objects[curse].face).toBe(1);
    nextTurn(game);
  });

  it("and the cards of their graveyard can't be chosen: Cemetery Illuminator", () => {
    const { game, a } = table({ players: 3 });
    const [hers, carols] = [toGraveyard(game, "Hill Giant"), toGraveyard(game, "Hill Giant", C)];
    game.concede(C);
    let asked: readonly ObjectId[] = [];
    a.chooseFromZoneFn = (_view, eligible) => {
      asked = eligible;
      return [eligible[0]];
    };
    enter(game, "Cemetery Illuminator");
    expect(asked).toEqual([hers]);
    expect([zone(game, hers), zone(game, carols)]).toEqual(["exile", "graveyard"]);
  });

  it("nor sacrificed: Reality Acid and Mayhem Devil", () => {
    const { game, a } = table({ players: 3 });
    spawn(game, "Mayhem Devil");
    pickTargets(a, B);
    const bears = spawn(game, "Grizzly Bears", C);
    const acid = spawn(game, "Reality Acid");
    game.debugApplyEffect(A, { kind: "attach", target: 0 }, [ref(bears)], { source: acid });
    game.concede(C);
    checkStateBased(game);
    settle(game);
    expect([zone(game, acid), zone(game, bears), life(game, B)]).toEqual(["graveyard", "battlefield", 20]);
  });

  it("and a planeswalker of theirs being attacked is dealt nothing: Vampire Nighthawk's lifelink (rule 506.4c)", () => {
    const { game, a } = table({ players: 3 });
    const hawk = spawn(game, "Vampire Nighthawk");
    const karn = spawn(game, "Karn, the Great Creator", C);
    a.declareAttackersFn = () => [{ attacker: hawk, defender: karn }];
    game.advanceUntil((s) => s.turn.step === "declare-attackers" && s.awaiting === null && s.priority.holder === A);
    expect(game.state.objects[hawk].attacking).toBe(karn);
    game.concede(C);
    toStep(game, "postcombat-main", A);
    expect([life(game), counters(game, karn, "loyalty")]).toEqual([20, 5]);
  });

  it("nor does one they were still to name something for ask them: Psychic Paper", () => {
    const { game } = table({ players: 4 });
    const [bears, paper] = [spawn(game, "Grizzly Bears", C), spawn(game, "Psychic Paper", C)];
    // Attached, and left before the choices "as it becomes attached" are asked.
    game.debugApplyEffect(C, { kind: "attach", target: 0 }, [ref(bears)], { source: paper });
    expect(game.state.awaiting).toBeNull();
    game.concede(C);
    settle(game);
    nextTurn(game);
    expect(game.state.objects[paper].chosenNames).toBeUndefined();
  });
});

/** `player` gains control of `id` for good. */
const taken = (game: Game, id: ObjectId, player: PlayerId = A): void => {
  game.debugApplyEffect(player, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(id)]);
  expect(controller(game, id)).toBe(player);
};

// "You" of an activated ability is who activated it, of a triggered one who
// controlled its source as it triggered (rules 109.5, 113.8), whoever has that
// source as it resolves, or whoever's the card is once it has left.
describe("an ability's “if” asks its controller (rules 109.5, 113.8)", () => {
  /** Alice activates Bob's Fabled Passage, hers by now, and finds a Forest:
   * whether that stays tapped. */
  const passage = (hers: number, his: number): boolean => {
    const { game, a } = table();
    const land = spawn(game, "Fabled Passage", B);
    taken(game, land);
    lands(game, "Island", hers);
    lands(game, "Swamp", his, B);
    const forest = toLibrary(game, "Forest");
    pickFromZone(a, forest);
    activate(game, land);
    expect([zone(game, land), controller(game, forest)]).toEqual(["graveyard", A]);
    return game.state.objects[forest].tapped;
  };

  it("not the owner of the land it sacrificed: Fabled Passage", () => {
    expect(passage(3, 2), "with the Forest, four lands of hers").toBe(false);
    expect(passage(1, 6), "two lands of hers, six of his").toBe(true);
  });

  it("not whoever took the permanent in response: The One Ring", () => {
    const { game } = table();
    lands(game, "Wastes", 4);
    const ring = toHand(game, "The One Ring");
    cast(game, ring, { settle: false });
    game.advanceUntil((s) => s.objects[ring].zone === "battlefield" && s.zones.shared.stack.length === 1);
    taken(game, ring, B);
    settle(game);
    // She cast it, so she has protection from everything until her next turn.
    spawn(game, "Mountain", B);
    const bolt = toHand(game, "Lightning Bolt", B);
    game.dispatch({ type: "pass-priority", player: A });
    const shock = (at: PlayerId): string | null => game.canDispatch({ type: "cast-spell", player: B, card: bolt, targets: [ref(at)] });
    expect([shock(A), shock(B)]).toEqual([expect.stringContaining("target"), null]);
  });

  it("whose lands it counts: Land Tax taken in response", () => {
    const { game, a } = table();
    const tax = spawn(game, "Land Tax");
    lands(game, "Swamp", 2, B);
    pickModes(a, 0);
    const plains = toLibrary(game, "Plains");
    const search = pickFromZone(a, plains);
    game.advanceUntil((s) => s.turn.number === 3 && s.turn.step === "upkeep" && s.zones.shared.stack.length === 1 && s.priority.holder === A);
    taken(game, tax, B);
    settle(game);
    expect(search.offered).toContain(plains);
    expect(zone(game, plains)).toBe("hand");
  });

  it("not the owner a creature of theirs that died has gone back to: Raving Oni-Slave, Slaughterhouse Bouncer", () => {
    const demon = table().game;
    const slave = spawn(demon, "Raving Oni-Slave", B);
    taken(demon, slave);
    spawn(demon, "Rakdos, the Showstopper", B);
    destroy(demon, slave);
    expect([life(demon), life(demon, B)]).toEqual([17, 20]);

    // Hellbent: Alice has no cards in hand, Bob has one.
    const { game, a } = table({ openingHandSize: 0 });
    for (const id of [...hand(game)]) game.debugMove(id, "library");
    const bouncer = spawn(game, "Slaughterhouse Bouncer", B);
    taken(game, bouncer);
    const giant = spawn(game, "Hill Giant", B);
    toHand(game, "Swamp", B);
    pickTargets(a, giant);
    destroy(game, bouncer);
    expect(zone(game, giant)).toBe("graveyard");
  });

  it("while a static ability's “as long as” goes with its permanent: Serra Ascendant", () => {
    const { game } = table();
    const monk = spawn(game, "Serra Ascendant");
    game.state.players[B].life = 30;
    expect(keywords(game, monk).has("flying")).toBe(false);
    taken(game, monk, B);
    expect(keywords(game, monk).has("flying")).toBe(true);
  });
});

// Rule 109.5: "you" of an ability being activated is its would-be controller,
// the player activating it.
describe("“Activate only if you control …” asks who activates it (rule 109.5)", () => {
  /** Alice has resolved Piracy: "Until end of turn, you may tap lands you
   * don't control for mana." */
  const pirate = (): Game => {
    const { game } = table();
    const islands = lands(game, "Island", 2);
    cast(game, toHand(game, "Piracy"));
    for (const id of islands) game.debugApplyEffect(A, { kind: "exile", target: 0 }, [ref(id)]);
    return game;
  };
  /** Which of `land`'s abilities Alice may activate. */
  const open = (game: Game, land: ObjectId, of: readonly number[]): number[] =>
    of.filter((abilityIndex) => game.canDispatch({ type: "activate-ability", player: A, source: land, abilityIndex, targets: [] }) === null);

  it.each([
    // Its plain mana, and what a Forest (an Island, a Swamp) opens.
    ["Hushwood Verge", "Forest", [0, 1]],
    ["Nimbus Maze", "Island", [0, 1]],
    ["Tainted Wood", "Swamp", [0, 1]],
  ])("%s tapped under Piracy: her own %s opens it, its controller's doesn't", (land, basic, both) => {
    const hers = pirate();
    const verge = spawn(hers, land, B);
    expect(open(hers, verge, both)).toEqual([0]);
    spawn(hers, basic);
    expect(open(hers, verge, both)).toEqual([0, 1]);

    const his = pirate();
    const maze = spawn(his, land, B);
    spawn(his, basic, B);
    expect(open(his, maze, both)).toEqual([0]);
  });
});

// And of a spell being cast, the player casting it, whoever's card it is.
describe("what a spell asks of “you” as it's cast is asked of its caster (rule 109.5)", () => {
  /** Alice's Sen Triplets has her play from Bob's hand this turn: how she may
   * cast `name` of his. */
  const casts = (name: string, set: (game: Game) => void, before?: (game: Game) => void) => {
    const { game, a } = table();
    spawn(game, "Sen Triplets");
    pickTargets(a, B);
    const card = toHand(game, name, B);
    set(game);
    toStep(game, "precombat-main", A);
    before?.(game);
    return game.legalActions(A).flatMap((o) => (o.kind === "cast-spell" && o.card === card ? [o] : []));
  };
  const commander = (player: PlayerId) => (game: Game) => {
    game.state.objects[spawn(game, "Grizzly Bears", player)].isCommander = true;
  };

  it("“if you control a commander, you may cast this spell without paying its mana cost”: Flawless Maneuver", () => {
    expect(casts("Flawless Maneuver", commander(A)).map((o) => o.free)).toEqual([true]);
    expect(casts("Flawless Maneuver", commander(B))).toEqual([]);
  });

  it("“if you control a commander as you cast this spell, you may choose both”: Jeska's Will", () => {
    const most = (whose: PlayerId): (number | undefined)[] =>
      casts("Jeska's Will", (game) => {
        lands(game, "Mountain", 3);
        commander(whose)(game);
      }).map((o) => o.castModal?.maxModes);
    expect([most(A), most(B)]).toEqual([[2], [1]]);
  });

  it("“if you control a Swamp, you may pay 4 life rather than pay this spell's mana cost”: Snuff Out", () => {
    const with4Life = (whose: PlayerId): boolean =>
      casts("Snuff Out", (game) => {
        spawn(game, "Swamp", whose);
        spawn(game, "Hill Giant", B);
      }).some((o) => o.altCost === true);
    expect([with4Life(A), with4Life(B)]).toEqual([true, false]);
  });

  it("“this spell costs {2} less to cast if you control a Wizard”: Wizard's Lightning", () => {
    // Sen Triplets is one.
    expect(casts("Wizard's Lightning", (game) => spawn(game, "Mountain"))).toHaveLength(1);
  });

  it("“you can't cast this spell unless you've cast another spell this turn”: Illusory Angel", () => {
    const blue = (game: Game): void => {
      lands(game, "Island", 3);
    };
    expect(casts("Illusory Angel", blue)).toEqual([]);
    expect(casts("Illusory Angel", blue, (game) => cast(game, toHand(game, "Memnite")))).toHaveLength(1);
  });
});

// A hand is its owner's (rule 402.1), and a card that says "your hand" or "their
// hand" means the one casting's: not another's they may play from.
describe("a card played from another player's hand isn't played from yours (rule 402.1)", () => {
  /** Alice's Sen Triplets has her play from Bob's hand this turn; `set` lays
   * out the rest before it begins. */
  const triplets = (set: (game: Game) => void): Game => {
    const { game, a } = table();
    spawn(game, "Sen Triplets");
    pickTargets(a, B);
    set(game);
    toStep(game, "precombat-main", A);
    settle(game);
    return game;
  };
  /** Whether Alice may play `card` now. */
  const playable = (game: Game, card: ObjectId): boolean =>
    game.legalActions(A).some((o) => (o.kind === "cast-spell" || o.kind === "play-land") && o.card === card);

  it("“your opponents can't cast spells from anywhere other than their hands”: Drannith Magistrate", () => {
    let cards: ObjectId[] = [];
    const game = triplets((g) => {
      spawn(g, "Drannith Magistrate", B);
      lands(g, "Island", 3);
      cards = [toHand(g, "Divination"), toHand(g, "Divination", B)];
    });
    expect(cards.map((card) => playable(game, card))).toEqual([true, false]);
  });

  it("“you can't play lands or cast spells from your hand”: Experimental Frenzy", () => {
    let cards: ObjectId[] = [];
    const game = triplets((g) => {
      spawn(g, "Experimental Frenzy");
      lands(g, "Island", 3);
      cards = [toHand(g, "Divination"), toHand(g, "Island"), toHand(g, "Divination", B), toHand(g, "Island", B)];
    });
    expect(cards.map((card) => playable(game, card))).toEqual([false, false, true, true]);
  });

  it("“if you didn't cast it from your hand”: Chainer, Nightmare Adept, Phage the Untouchable", () => {
    let [hers, his, phage]: ObjectId[] = [];
    const game = triplets((g) => {
      spawn(g, "Chainer, Nightmare Adept");
      lands(g, "Forest", 4);
      lands(g, "Swamp", 7);
      [hers, his, phage] = [toHand(g, "Grizzly Bears"), toHand(g, "Grizzly Bears", B), toHand(g, "Phage the Untouchable", B)];
    });
    cast(game, hers);
    cast(game, his, { via: "other-hand" });
    expect([controller(game, his), keywords(game, hers).has("haste"), keywords(game, his).has("haste")]).toEqual([A, false, true]);
    cast(game, phage, { via: "other-hand" });
    expect(game.state.players[A].hasLost).toBe(true);
  });

  it("“whenever you cast a spell from anywhere other than your hand”, and a land: Graham O'Brien, Shadow of the Goblin", () => {
    let [hers, his, land]: ObjectId[] = [];
    const game = triplets((g) => {
      spawn(g, "Graham O'Brien");
      spawn(g, "Shadow of the Goblin");
      [hers, his, land] = [toHand(g, "Memnite"), toHand(g, "Memnite", B), toHand(g, "Swamp", B)];
    });
    cast(game, hers);
    expect([tokensNamed(game, "Food Token"), life(game, B)]).toEqual([0, 20]);
    cast(game, his, { via: "other-hand" });
    expect([tokensNamed(game, "Food Token"), life(game, B)]).toEqual([1, 19]);
    game.dispatch({ type: "play-land", player: A, card: land });
    settle(game);
    expect([controller(game, land), life(game, B)]).toEqual([A, 18]);
  });

  it("“if this spell was cast from your hand”: Staggershock's rebound (rule 702.88a)", () => {
    let shock: ObjectId | undefined;
    const game = triplets((g) => {
      lands(g, "Mountain", 3);
      shock = toHand(g, "Staggershock", B);
    });
    cast(game, shock!, { via: "other-hand", targets: [ref(B)] });
    expect([life(game, B), zone(game, shock!)]).toEqual([18, "graveyard"]);
  });

  it("“spend this mana only to cast a spell from anywhere other than your hand”: Mm'menon, the Right Hand", () => {
    let cards: ObjectId[] = [];
    const game = triplets((g) => {
      spawn(g, "Mm'menon, the Right Hand");
      spawn(g, "Ornithopter");
      cards = [toHand(g, "Ponder"), toHand(g, "Ponder", B)];
    });
    expect(cards.map((card) => playable(game, card))).toEqual([false, true]);
  });
});

// "That player" is who the event named: who drew the card, discarded it, or had
// the permanent enter, whoever has that card or permanent as it resolves.
describe("“that player” of a trigger isn't whoever controls its card by then", () => {
  it("who drew it: Razorkin Needlehead", () => {
    const { game } = table();
    spawn(game, "Razorkin Needlehead");
    lands(game, "Island", 4);
    lands(game, "Island", 3, B);
    const ray = toHand(game, "Ray of Command");
    const cutthroat = toLibrary(game, "Brineborn Cutthroat", B);
    // Bob draws a creature with flash for his turn and casts it with the
    // trigger on the stack; Alice takes it.
    game.advanceUntil((s) => s.turn.number === 2 && s.turn.step === "draw" && s.zones.shared.stack.length === 1 && s.priority.holder === B);
    cast(game, cutthroat, { player: B, settle: false });
    game.advanceUntil((s) => s.objects[cutthroat].zone === "battlefield" && s.priority.holder === B && s.awaiting === null);
    game.dispatch({ type: "pass-priority", player: B });
    cast(game, ray, { targets: [ref(cutthroat)] });
    expect(controller(game, cutthroat)).toBe(A);
    expect([life(game, A), life(game, B)]).toEqual([20, 19]);
  });

  /** Alice's `watcher`'s trigger on what `act` does to Bob's Bears waits as
   * she reanimates them: their life once it has resolved. */
  const reanimated = (watcher: string, set: (game: Game, watching: ObjectId) => void, act: (game: Game) => ObjectId): number[] => {
    const { game, a } = table({ openingHandSize: 0 });
    set(game, spawn(game, watcher));
    pickModes(a, 0);
    const bears = act(game);
    expect([zone(game, bears), game.state.pendingTriggers.length + game.state.zones.shared.stack.length]).toEqual(["graveyard", 1]);
    game.debugApplyEffect(A, { kind: "put-onto-battlefield", target: 0, underYourControl: true }, [ref(bears)]);
    expect(controller(game, bears)).toBe(A);
    settle(game);
    return [life(game, A), life(game, B)];
  };

  it("who discarded it: Megrim", () => {
    const lost = reanimated("Megrim", () => {}, (game) => {
      const bears = toHand(game, "Grizzly Bears", B);
      game.debugApplyEffect(A, { kind: "discard", target: 0, amount: 1 }, [ref(B)]);
      return bears;
    });
    expect(lost).toEqual([20, 18]);
  });

  it("whose graveyard it went to: Bloodchief Ascension", () => {
    const lost = reanimated(
      "Bloodchief Ascension",
      (game, ascension) => {
        game.state.objects[ascension].counters.quest = 3;
      },
      (game) => {
        const bears = spawn(game, "Grizzly Bears", B);
        game.debugApplyEffect(A, { kind: "destroy", target: 0 }, [ref(bears)]);
        return bears;
      },
    );
    expect(lost).toEqual([22, 18]);
  });

  it("who it entered under: Suture Priest", () => {
    const { game, a } = table();
    spawn(game, "Suture Priest");
    pickModes(a, 0);
    const bear = enter(game, "Grizzly Bears", B, { settle: false });
    game.advanceUntil((s) => s.zones.shared.stack.length === 1 && s.priority.holder === A && s.awaiting === null);
    taken(game, bear);
    settle(game);
    expect([life(game, A), life(game, B)]).toEqual([20, 19]);
  });

  it("whose source dealt you damage: Michiko Konda, Truth Seeker", () => {
    const { game } = table({ openingHandSize: 0 });
    spawn(game, "Michiko Konda, Truth Seeker");
    const [mine, prodigal, giant] = [spawn(game, "Grizzly Bears"), spawn(game, "Prodigal Sorcerer", B), spawn(game, "Hill Giant", B)];
    nextTurn(game);
    activate(game, prodigal, 0, { player: B, targets: [ref(A)], settle: false });
    game.advanceUntil((s) => s.zones.shared.stack.length === 1 && life(game) === 19 && s.awaiting === null);
    taken(game, prodigal);
    settle(game);
    expect([zone(game, mine), controller(game, prodigal), zone(game, giant)]).toEqual(["battlefield", A, "graveyard"]);
  });

  it("which no trigger on a draw, a discard, an entry or damage to you says otherwise", () => {
    const wrong: string[] = [];
    const look = (x: unknown, card: string): void => {
      if (x === null || typeof x !== "object") return;
      if (Array.isArray(x)) {
        for (const each of x) look(each, card);
        return;
      }
      const { trigger, effect, text } = x as {
        readonly trigger?: { readonly on?: string; readonly to?: unknown };
        readonly effect?: unknown;
        readonly text?: string;
      };
      const on = trigger?.on;
      const itself = on === "enters-battlefield" || (on === "deals-damage" && trigger?.to === "you");
      const named = on === "draws" || on === "discards" || (itself && /\bthat player\b/.test(text ?? ""));
      if (named && JSON.stringify(effect ?? null).includes('"trigger-controller"')) wrong.push(`${card}: ${text ?? on}`);
      for (const each of Object.values(x)) look(each, card);
    };
    for (const def of [...BUILTIN_CARDS, ...PLANE_DEFINITIONS]) look([def.triggered, def.static, def.activated, def.effect, def.chapters], def.name);
    expect(wrong).toEqual([]);
  });
});

describe("Elesh Norn, Mother of Machines silences permanents only (rules 110.1, 114.5)", () => {
  const NORN = "Elesh Norn, Mother of Machines";

  it("not a card in a graveyard: Bloodghast", () => {
    const { game, a } = table();
    spawn(game, NORN, B);
    spawn(game, "Soul Warden"); // a permanent's: kept quiet, rightly
    const ghast = toGraveyard(game, "Bloodghast");
    pickModes(a, 0);
    enter(game, "Swamp");
    enter(game, "Grizzly Bears");
    expect([zone(game, ghast), life(game)]).toEqual(["battlefield", 20]);
  });

  it("nor a commander in the command zone: Inalla, Archmage Ritualist's eminence", () => {
    const { game, a } = table({ commanders: ["Inalla, Archmage Ritualist"] });
    lands(game, "Island", 4);
    spawn(game, NORN, B);
    pickModes(a, 0);
    cast(game, toHand(game, "Fugitive Wizard"));
    expect(tokensNamed(game, "Fugitive Wizard")).toBe(1);
  });

  it("nor an emblem: Kiora, Master of the Depths'", () => {
    const { game, a } = table();
    spawn(game, NORN, B);
    const kiora = spawn(game, "Kiora, Master of the Depths");
    const giant = spawn(game, "Hill Giant", B);
    pickModes(a, 0);
    pickTargets(a, giant);
    loyalty(game, kiora, -8, { atLeast: 8 });
    expect([tokensNamed(game, "Octopus Token"), zone(game, giant)]).toEqual([3, "graveyard"]);
  });
});

describe("Deadeye Navigator: the pair ends as another player gains control of either (rule 702.95e)", () => {
  it.each([
    ["one of the two", "Act of Treason"],
    ["both at once", "Insurrection"],
  ])("%s: %s", (_which, name) => {
    const { game, a } = table();
    const wall = spawn(game, "Wall of Omens");
    pickPermanents(a, wall);
    const navigator = enter(game, "Deadeye Navigator");
    expect(game.state.objects[navigator].pairedWith).toBe(wall);
    lands(game, "Mountain", 8, B);
    lands(game, "Island", 2, B);
    const steal = toHand(game, name, B);
    nextTurn(game);
    cast(game, steal, { player: B, targets: name === "Act of Treason" ? [ref(wall)] : [] });
    expect(controller(game, wall)).toBe(B);
    expect([wall, navigator].map((id) => game.state.objects[id].pairedWith)).toEqual([undefined, undefined]);
    // "Exile this creature, then return it to the battlefield under your control."
    expect(game.legalActions(B).some((o) => o.kind === "activate-ability" && o.source === wall)).toBe(false);
  });
});

// Rule 106.12: to tap a permanent for mana is to activate its mana ability with
// {T}, so "you tap" is the player activating it, whoever's the land is.
describe("“whenever you tap a Swamp for mana”: Crypt Ghast", () => {
  /** The mana Alice has, in order: "BCC". */
  const pool = (game: Game): string => [...game.state.players[A].manaPool].map((m) => m.type).sort().join("");

  it("is about who taps it, not whose Swamp it is (Piracy)", () => {
    const tapped = (ghast: PlayerId): string => {
      const { game } = table();
      lands(game, "Island", 2);
      spawn(game, "Crypt Ghast", ghast);
      const swamp = spawn(game, "Swamp", B);
      cast(game, toHand(game, "Piracy"));
      activate(game, swamp);
      return pool(game);
    };
    expect([tapped(A), tapped(B)]).toEqual(["BB", "B"]);
  });

  it("so an opponent tapping your land sets off “whenever an opponent taps a land for mana”, not “whenever you tap this land”", () => {
    const { game, b } = table();
    lands(game, "Island", 2);
    const [orchard, swamp] = [spawn(game, "Forbidden Orchard", B), spawn(game, "Swamp", B)];
    spawn(game, "Vorinclex, Voice of Hunger", B);
    pickTargets(b, A);
    cast(game, toHand(game, "Piracy"));
    activate(game, orchard);
    expect(tokensNamed(game, "Spirit Token (Colorless)")).toBe(0);
    activate(game, swamp);
    nextTurn(game);
    expect(game.state.objects[swamp].tapped).toBe(true);
  });

  it("of a land sacrificed for its mana, asks what it was (rule 608.2h)", () => {
    // Crystal Vein under Urborg is a Swamp: "{T}, Sacrifice this land: Add
    // {C}{C}", and an additional {B}, which the automatic payment knew.
    const board = (): { game: Game; vein: ObjectId } => {
      const { game } = table();
      spawn(game, "Crypt Ghast");
      spawn(game, "Urborg, Tomb of Yawgmoth", A, { tapped: true });
      return { game, vein: spawn(game, "Crystal Vein") };
    };
    const paid = board();
    const rot = toHand(paid.game, "Mind Rot");
    cast(paid.game, rot, { targets: [ref(B)] });
    expect([zone(paid.game, rot), zone(paid.game, paid.vein)]).toEqual(["graveyard", "graveyard"]);
    const { game, vein } = board();
    activate(game, vein, 1);
    expect([zone(game, vein), pool(game)]).toEqual(["graveyard", "BCC"]);
  });
});

it("“the first one they draw in each of their draw steps”: Notion Thief and a turn with two (Sphinx of the Second Sun)", () => {
  const { game } = table();
  spawn(game, "Sphinx of the Second Sun");
  spawn(game, "Notion Thief", B);
  const before = [hand(game).length, hand(game, B).length];
  game.advanceUntil((s) => s.turn.number > 1 || (s.turn.step === "draw" && s.priority.holder === A));
  expect([game.state.turn.number, game.state.turn.step]).toEqual([1, "draw"]);
  expect([hand(game).length - before[0], hand(game, B).length - before[1]]).toEqual([1, 0]);
  // The second one drawn in it is his.
  game.debugApplyEffect(A, { kind: "draw", amount: 1 }, []);
  expect([hand(game).length - before[0], hand(game, B).length - before[1]]).toEqual([1, 1]);
});

describe("“if this permanent is attached to a creature you control”, once it has left (rule 608.2h): Springheart Nantuko", () => {
  const landfall = (respond: (game: Game, nantuko: ObjectId, giant: ObjectId, rift: ObjectId) => void): number[] => {
    const { game, a } = table();
    const giant = spawn(game, "Hill Giant");
    lands(game, "Forest", 4);
    const nantuko = toHand(game, "Springheart Nantuko");
    cast(game, nantuko, { overload: true, targets: [ref(giant)] });
    lands(game, "Island", 7, B);
    const rift = toHand(game, "Cyclonic Rift", B);
    pickModes(a, 0);
    enter(game, "Forest", A, { settle: false });
    checkStateBased(game);
    game.advanceUntil((s) => s.priority.holder === B);
    respond(game, nantuko, giant, rift);
    settle(game);
    return [tokensNamed(game, "Hill Giant"), tokensNamed(game, "Insect Token")];
  };

  it("with the creature: it was attached to it, and the copy can be paid for", () => {
    const both = landfall((game, nantuko, giant, rift) => {
      cast(game, rift, { player: B, overload: true });
      expect([zone(game, nantuko), zone(game, giant)]).toEqual(["hand", "hand"]);
    });
    expect(both).toEqual([1, 0]);
  });

  it("alone, or after the creature", () => {
    expect(landfall((game, nantuko) => destroy(game, nantuko))).toEqual([1, 0]);
    // The Giant first: Nantuko is a creature attached to nothing as it leaves.
    const after = landfall((game, nantuko, giant) => {
      destroy(game, giant);
      destroy(game, nantuko);
    });
    expect(after).toEqual([0, 1]);
  });
});

// What a replacement has done in an event's place is its controller's doing,
// whoever's spell or turn it happens in.
describe("a discard made instead of a draw is caused by whose replacement it is", () => {
  /** Alice's Words of Waste replaces her draw this turn, `draw` being it:
   * Bob, holding `held`, has discarded by then if he can be made to. */
  const wasted = (held: string, set: (game: Game) => void, draw: (game: Game) => void): string => {
    const { game } = table({ openingHandSize: 0, step: "upkeep" });
    const words = spawn(game, "Words of Waste");
    lands(game, "Swamp", 1);
    set(game);
    const card = toHand(game, held, B);
    activate(game, words);
    draw(game);
    settle(game);
    return zone(game, card);
  };
  const drawStep = (game: Game): void => toStep(game, "draw", A);

  it("in its controller's draw step: Words of Waste, with Obstinate Baloth or under Tamiyo, Collector of Tales", () => {
    expect(wasted("Swamp", () => {}, drawStep)).toBe("graveyard");
    expect(wasted("Obstinate Baloth", () => {}, drawStep)).toBe("battlefield");
    expect(wasted("Swamp", (game) => spawn(game, "Tamiyo, Collector of Tales", B), drawStep)).toBe("hand");
  });

  it("in the middle of the discarding player's own effect", () => {
    const hisGift = (game: Game): void => {
      game.debugApplyEffect(B, { kind: "draw", amount: 1, target: 0 }, [ref(A)]);
    };
    expect(wasted("Obstinate Baloth", () => {}, hisGift)).toBe("battlefield");
    expect(wasted("Swamp", (game) => spawn(game, "Tamiyo, Collector of Tales", B), hisGift)).toBe("hand");
  });

  it("and where they choose which card", () => {
    const { game, b } = table({ openingHandSize: 0, step: "upkeep" });
    const words = spawn(game, "Words of Waste");
    lands(game, "Swamp", 1);
    const baloth = toHand(game, "Obstinate Baloth", B);
    toHand(game, "Swamp", B);
    b.chooseDiscardsFn = () => [baloth];
    activate(game, words);
    toStep(game, "draw", A);
    settle(game);
    expect(zone(game, baloth)).toBe("battlefield");
  });
});

it("nor does a choice of counters on the way make a discard another's: an ability whose source is Bob's by now", () => {
  const { game } = table({ openingHandSize: 0 });
  const baloth = toHand(game, "Obstinate Baloth", B);
  const bobs = spawn(game, "Hill Giant", B);
  for (const id of [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")]) game.state.objects[id].counters["+1/+1"] = 1;
  const effect: EffectSpec = {
    kind: "sequence",
    effects: [
      { kind: "remove-counters", from: { type: "creature" }, counter: "+1/+1", count: 1 },
      { kind: "discard", target: "each-opponent", amount: 1 },
    ],
  };
  game.debugApplyEffect(A, effect, [], { source: bobs });
  expect(game.state.awaiting).not.toBeNull();
  settle(game);
  expect(zone(game, baloth)).toBe("battlefield");
});

it("no spell's or ability's condition in game.ts is asked without naming its player", () => {
  // `Game.conditionMetFor` names them; what's left reads a static ability, a
  // permanent entering, or a trigger's own event, each its controller's.
  const source = readFileSync(fileURLToPath(new URL("../game.ts", import.meta.url)), "utf8").replace(/\s+/g, "");
  const direct = source.match(/staticConditionMet\(this\.state,this\.registry,[^,]+,[^,)]+/g) ?? [];
  expect(direct.map((call) => call.replace("staticConditionMet(this.state,this.registry,", ""))).toEqual([
    "source,ability.condition",
    "source,condition",
    "of,printed.condition",
    "this.state.objects[id],c.condition",
    "self,spec.toPlayerIf",
    "object,printed.if",
    "object,r.tappedUnless",
    "object,r.counters.ifDone.orIf",
    "sourceObject,condition",
  ]);
});

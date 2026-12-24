import { describe, expect, it } from "vitest";

import type { ScriptedController } from "../controller.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { activePlayerOf, nameOf } from "../state.js";
import type { GameObject } from "../state.js";
import {
  A,
  B,
  C,
  activate,
  attack,
  cast,
  checkStateBased,
  controller,
  counters,
  destroy,
  enter,
  graveyard,
  hand,
  keywords,
  lands,
  life,
  named,
  nextTurn,
  pickModes,
  pickPermanents,
  pickTargets,
  pt,
  ref,
  registryOf,
  settle,
  spawn,
  subtypes,
  table,
  toGraveyard,
  toHand,
  toLibrary,
  tokensNamed,
  toStep,
  types,
  zone,
  type Table,
} from "./harness.js";

/**
 * Sagas that have lost their abilities, permanents that leave the battlefield
 * and come back, and copies of odd permanents: faults found when the most
 * played cards were read against their official text and rulings (2026-12-23).
 */

const lore = (game: Game, id: ObjectId): number => counters(game, id, "lore");
/** What `id` can be activated for now, by the text of each ability. */
const abilitiesOf = (game: Game, id: ObjectId): string[] =>
  game.legalActions(A).flatMap((o) => (o.kind === "activate-ability" && o.source === id ? [o.text] : []));
/** Alice's precombat main phase of her next turn, everything settled. */
const alicesNextMain = (game: Game): void => {
  toStep(game, "precombat-main");
  settle(game);
};

/** `player`'s Summon: Bahamut with `n` lore counters, the chapter it entered
 * with not on the board; the seats point every chapter at nothing. */
const bahamut = ({ game, a, b }: Table, n: number, player: PlayerId = A): ObjectId => {
  for (const seat of [a, b]) seat.chooseTargetsFn = (_view, _source, specs) => specs.map(() => null);
  const id = spawn(game, "Summon: Bahamut", player);
  game.state.pendingTriggers.splice(0);
  game.state.objects[id].counters.lore = n;
  return id;
};

describe("a Saga that has lost its chapter abilities (rules 714.3c, 714.4, 305.7)", () => {
  it("Urza's Saga played under Blood Moon: a Mountain with one lore counter, and no more", () => {
    const { game } = table();
    spawn(game, "Blood Moon", B);
    const ring = toLibrary(game, "Sol Ring");
    for (let i = 0; i < 4; i += 1) toLibrary(game, "Wastes");
    const saga = toHand(game, "Urza's Saga");
    game.dispatch({ type: "play-land", player: A, card: saga });
    settle(game);
    // "This Saga enters with a lore counter on it" is the Saga's own by its
    // type (714.3a), not from its rules text: Blood Moon leaves it that one.
    expect(lore(game, saga)).toBe(1);
    expect([...subtypes(game, saga)].sort()).toEqual(["Mountain", "Saga"]);
    expect(abilitiesOf(game, saga)).toEqual(["{T}: Add {R}."]);
    for (let turn = 0; turn < 3; turn += 1) alicesNextMain(game);
    expect([zone(game, saga), lore(game, saga), zone(game, ring)]).toEqual(["battlefield", 1, "library"]);
    expect(abilitiesOf(game, saga)).toEqual(["{T}: Add {R}."]);
  });

  it("Urza's Saga on II when Blood Moon arrives: it stays, with both abilities it gained", () => {
    const { game } = table();
    const saga = toHand(game, "Urza's Saga");
    game.dispatch({ type: "play-land", player: A, card: saga });
    settle(game);
    alicesNextMain(game);
    expect(lore(game, saga)).toBe(2);
    spawn(game, "Blood Moon", B);
    lands(game, "Wastes", 2);
    for (let turn = 0; turn < 2; turn += 1) alicesNextMain(game);
    expect([zone(game, saga), lore(game, saga)]).toEqual(["battlefield", 2]);
    expect(abilitiesOf(game, saga).map((text) => text.slice(0, 13))).toEqual(["{T}: Add {R}.", "{T}: Add {C}.", "{2}, {T}: Cre"]);
  });

  it("lore counters put on it trigger nothing, and it is sacrificed once it has its abilities back with enough of them", () => {
    const { game } = table();
    const moon = spawn(game, "Blood Moon", B);
    const saga = toHand(game, "Urza's Saga");
    game.dispatch({ type: "play-land", player: A, card: saga });
    settle(game);
    game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "lore", amount: 2 }, [ref(saga)]);
    settle(game);
    expect([lore(game, saga), zone(game, saga)]).toEqual([3, "battlefield"]);
    expect(game.eventsOfType("chapter-triggered")).toHaveLength(0);
    destroy(game, moon);
    settle(game);
    expect(zone(game, saga)).toBe("graveyard");
  });

  it("Summon: Bahamut made an Elk or an Insect counts no further, and stays", () => {
    for (const aura of ["Kenrith's Transformation", "Darksteel Mutation"]) {
      const t = table();
      const { game } = t;
      const summon = bahamut(t, 2);
      lands(game, "Forest", 2);
      lands(game, "Plains", 2);
      cast(game, toHand(game, aura), { targets: [ref(summon)] });
      const before = hand(game).length;
      alicesNextMain(game);
      expect([aura, zone(game, summon), lore(game, summon), hand(game).length]).toEqual([aura, "battlefield", 2, before + 1]);
      alicesNextMain(game);
      expect([aura, zone(game, summon), lore(game, summon), life(game, B)]).toEqual([aura, "battlefield", 2, 20]);
    }
  });

  it("a Summon enters under Humility with no lore counter, and no chapter ability triggers", () => {
    const { game } = table();
    spawn(game, "Humility", B);
    lands(game, "Wastes", 9);
    const bears = spawn(game, "Grizzly Bears", B);
    const summon = toHand(game, "Summon: Bahamut");
    cast(game, summon);
    expect([zone(game, summon), lore(game, summon), zone(game, bears)]).toEqual(["battlefield", 0, "battlefield"]);
    alicesNextMain(game);
    expect(lore(game, summon)).toBe(0);
  });

  it("a token copy of one enters the same way: under Humility with none", () => {
    const t = table();
    const { game } = t;
    const summon = bahamut(t, 1);
    const copy = (): ObjectId => {
      const before = new Set(game.battlefield);
      game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 1 }, [ref(summon)]);
      settle(game);
      return game.battlefield.find((id) => !before.has(id))!;
    };
    expect(lore(game, copy())).toBe(1);
    spawn(game, "Humility", B);
    expect(lore(game, copy())).toBe(0);
  });
});

describe("what has a Saga's chapter abilities and is no Saga (rules 714.2b, 714.3, 714.4)", () => {
  it("Machine God's Effigy as a copy of a Summon: no lore counter of its own, but the chapters trigger on one it is given, and it isn't sacrificed", () => {
    const t = table();
    const { game, a } = t;
    const summon = bahamut(t, 1, B);
    lands(game, "Wastes", 4);
    a.chooseCopyFn = () => summon;
    const effigy = toHand(game, "Machine God's Effigy");
    cast(game, effigy);
    expect([types(game, effigy), subtypes(game, effigy)]).toEqual([["artifact"], []]);
    expect(lore(game, effigy)).toBe(0);
    alicesNextMain(game);
    expect(lore(game, effigy)).toBe(0);
    const before = hand(game).length;
    game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "lore", amount: 3 }, [ref(effigy)]);
    settle(game);
    expect(hand(game).length).toBe(before + 2);
    game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "lore", amount: 1 }, [ref(effigy)]);
    settle(game);
    expect([zone(game, effigy), lore(game, effigy)]).toEqual(["battlefield", 4]);
  });

  it("a creature mutated onto a Summon has its chapters (rule 702.140e), gets no more lore counters and stays", () => {
    const t = table();
    const { game, a } = t;
    const summon = bahamut(t, 2);
    lands(game, "Forest", 4);
    pickModes(a, 0); // on top
    cast(game, toHand(game, "Glowstone Recluse"), { overload: true, targets: [ref(summon)] });
    expect(subtypes(game, summon)).toEqual(["Spider"]);
    alicesNextMain(game);
    expect([zone(game, summon), lore(game, summon)]).toEqual(["battlefield", 2]);
    const before = hand(game).length;
    game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "lore", amount: 1 }, [ref(summon)]);
    settle(game);
    expect([lore(game, summon), hand(game).length]).toEqual([3, before + 2]);
    game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "lore", amount: 1 }, [ref(summon)]);
    settle(game);
    // Mega Flare: the total mana value of alice's other permanents is 0.
    expect([zone(game, summon), lore(game, summon), life(game, B)]).toEqual(["battlefield", 4, 20]);
  });

  it("a Summon with a card mutated under it is a Saga still, and goes as one", () => {
    const t = table();
    const { game, a } = t;
    const summon = bahamut(t, 3);
    lands(game, "Forest", 4);
    pickModes(a, 1); // underneath
    cast(game, toHand(game, "Glowstone Recluse"), { overload: true, targets: [ref(summon)] });
    expect(subtypes(game, summon)).toEqual(["Saga", "Dragon"]);
    alicesNextMain(game);
    expect(zone(game, summon)).toBe("graveyard");
  });

  it("Deadpool with a Summon's text box has its chapters and is no Saga; the Summon is one without chapters", () => {
    const t = table();
    const { game, a } = t;
    const summon = bahamut(t, 2, B);
    lands(game, "Swamp", 2);
    lands(game, "Mountain", 2);
    pickPermanents(a, summon);
    const deadpool = toHand(game, "Deadpool, Trading Card");
    cast(game, deadpool);
    toStep(game, "precombat-main", B);
    settle(game);
    expect([zone(game, summon), lore(game, summon)]).toEqual(["battlefield", 2]);
    alicesNextMain(game);
    expect(lore(game, deadpool)).toBe(0);
    const before = hand(game).length;
    game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "lore", amount: 3 }, [ref(deadpool)]);
    settle(game);
    expect([zone(game, deadpool), hand(game).length]).toEqual(["battlefield", before + 2]);
  });
});

it("a Saga is sacrificed once its chapter abilities have left the stack, another ability of its still there or not (rule 714.4)", () => {
  const { game, a } = table();
  const saga = toHand(game, "Urza's Saga");
  game.dispatch({ type: "play-land", player: A, card: saga });
  settle(game);
  alicesNextMain(game);
  lands(game, "Wastes", 2);
  a.chooseFromZoneFn = () => [];
  const construct = game.legalActions(A).find((o) => o.kind === "activate-ability" && o.source === saga && o.text.startsWith("{2}"));
  if (construct?.kind !== "activate-ability") throw new Error("the board: no Construct ability");
  activate(game, saga, construct.abilityIndex, { settle: false });
  // The third lore counter in response: chapter III resolves first.
  game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "lore", amount: 1 }, [ref(saga)]);
  game.advanceUntil((s) => s.pendingTriggers.length === 0 && s.awaiting === null && s.zones.shared.stack.length === 1);
  expect(zone(game, saga)).toBe("graveyard");
  settle(game);
  expect(tokensNamed(game, "Construct Token")).toBe(1);
});

describe("what the cost a creature was cast for turns on is its own ability (rules 702.74a, 702.109a, 702.152a)", () => {
  /** Alice evokes Shriekmaw, and `respond` happens with the sacrifice on the stack. */
  const evoked = (respond: (game: Game, maw: ObjectId) => void): { game: Game; maw: ObjectId } => {
    const { game } = table();
    lands(game, "Swamp", 2);
    lands(game, "Island", 4, B);
    const maw = toHand(game, "Shriekmaw");
    cast(game, maw, { evoke: true, settle: false });
    // Its own enters ability has no target, so the one on the stack is the sacrifice.
    game.advanceUntil((s) => s.objects[maw].zone === "battlefield" && s.zones.shared.stack.length === 1 && s.priority.holder === B);
    respond(game, maw);
    settle(game);
    return { game, maw };
  };

  it("Shriekmaw: evoke has its controller sacrifice it, whoever that is by then", () => {
    const { game, maw } = evoked((g, id) => {
      cast(g, toHand(g, "Ray of Command", B), { player: B, targets: [ref(id)], settle: false });
      g.advanceUntil((s) => s.zones.shared.stack.length === 1);
      expect(controller(g, id)).toBe(B);
    });
    expect(zone(game, maw)).toBe("graveyard");
  });

  it("Shriekmaw: once it has left and come back it isn't the permanent evoke sacrifices (rule 400.7)", () => {
    const { game, maw } = evoked((g, id) => g.debugApplyEffect(A, { kind: "flicker", target: 0 }, [ref(id)]));
    expect(zone(game, maw)).toBe("battlefield");
  });

  it("Endurance evoked under Dress Down has no ability that sacrifices it", () => {
    const { game, a } = table();
    spawn(game, "Dress Down", B);
    const endurance = toHand(game, "Endurance");
    toHand(game, "Grizzly Bears");
    toGraveyard(game, "Opt", B);
    pickTargets(a, B);
    cast(game, endurance, { evoke: true });
    expect(graveyard(game, B)).toHaveLength(1);
    expect(zone(game, endurance)).toBe("battlefield");
  });

  it("nor does one that enters as a copy of a creature without evoke (Essence of the Wild)", () => {
    const { game } = table();
    spawn(game, "Essence of the Wild");
    lands(game, "Swamp", 2);
    const maw = toHand(game, "Shriekmaw");
    cast(game, maw, { evoke: true });
    expect([zone(game, maw), game.state.objects[maw].copyOf]).toEqual(["battlefield", "Essence of the Wild"]);
  });

  it("Jaxis blitzed under Dress Down has no haste and draws no card, and is sacrificed at the end step all the same", () => {
    const { game } = table();
    spawn(game, "Dress Down", B);
    lands(game, "Mountain", 4);
    const jaxis = toHand(game, "Jaxis, the Troublemaker");
    cast(game, jaxis, { via: "blitz" });
    expect([zone(game, jaxis), keywords(game, jaxis).has("haste")]).toEqual(["battlefield", false]);
    const before = hand(game).length;
    destroy(game, jaxis);
    expect(hand(game).length).toBe(before);

    const again = toHand(game, "Jaxis, the Troublemaker");
    cast(game, again, { via: "blitz" });
    toStep(game, "precombat-main", B);
    expect(zone(game, again)).toBe("graveyard");
  });

  it("they are back once Dress Down has gone", () => {
    const { game } = table();
    const down = spawn(game, "Dress Down", B);
    lands(game, "Mountain", 2);
    const jaxis = toHand(game, "Jaxis, the Troublemaker");
    cast(game, jaxis, { via: "blitz" });
    destroy(game, down);
    expect(keywords(game, jaxis).has("haste")).toBe(true);
    const before = hand(game).length;
    destroy(game, jaxis);
    expect(hand(game).length).toBe(before + 1);
  });

  it("Ragavan dashed under Dress Down has no haste, and returns to its owner's hand", () => {
    const { game } = table();
    spawn(game, "Dress Down", B);
    lands(game, "Mountain", 2);
    const ragavan = toHand(game, "Ragavan, Nimble Pilferer");
    cast(game, ragavan, { via: "dash" });
    expect(keywords(game, ragavan).has("haste")).toBe(false);
    toStep(game, "precombat-main", B);
    expect(zone(game, ragavan)).toBe("hand");
  });

  it("Ragavan dashed and made a copy of a creature without dash hasn't its haste", () => {
    const { game } = table();
    lands(game, "Mountain", 2);
    lands(game, "Island", 3);
    const bears = spawn(game, "Grizzly Bears", B);
    const ragavan = toHand(game, "Ragavan, Nimble Pilferer");
    cast(game, ragavan, { via: "dash" });
    expect(keywords(game, ragavan).has("haste")).toBe(true);
    game.debugApplyEffect(A, { kind: "become-copy", target: 0, of: 1, until: "end-of-turn" }, [ref(ragavan), ref(bears)]);
    settle(game);
    expect([game.state.objects[ragavan].copyOf, keywords(game, ragavan).has("haste")]).toEqual(["Grizzly Bears", false]);
  });

  it("Ragavan dashed keeps it under a creature mutated on top, which has every card's abilities (rule 702.140e)", () => {
    const { game, a } = table();
    lands(game, "Mountain", 2);
    lands(game, "Forest", 4);
    const ragavan = toHand(game, "Ragavan, Nimble Pilferer");
    cast(game, ragavan, { via: "dash" });
    pickModes(a, 0);
    cast(game, toHand(game, "Glowstone Recluse"), { overload: true, targets: [ref(ragavan)] });
    expect([...keywords(game, ragavan)].sort()).toEqual(["haste", "reach"]);
  });
});

it("a creature sacrificed 'at end of combat' that has left and come back isn't that creature (Fog Elemental, rule 400.7)", () => {
  const { game, a } = table();
  const fog = spawn(game, "Fog Elemental");
  a.declareAttackersFn = () => [{ attacker: fog, defender: B }];
  game.advanceUntil((s) => s.turn.step === "declare-attackers" && s.zones.shared.stack.length === 0 && s.delayedTriggers.length > 0 && s.priority.holder === A);
  game.debugApplyEffect(A, { kind: "flicker", target: 0 }, [ref(fog)]);
  toStep(game, "postcombat-main");
  expect(zone(game, fog)).toBe("battlefield");
});

describe("a planeswalker attacked is out of the combat once it has left, or changed hands (rules 506.4, 506.4c, 400.7)", () => {
  /** Alice's `attacker` (annihilator 2) attacks bob's Jace; he sacrifices Jace and a Forest, and has a Grizzly Bears to block with. */
  const atJace = (attacker: string, block: boolean): { game: Game; jace: ObjectId; bears: ObjectId; asked: number } => {
    const { game, a, b } = table();
    const attacking = spawn(game, attacker);
    const jace = spawn(game, "Jace Beleren", B);
    game.state.objects[jace].counters.loyalty = 3;
    const forest = spawn(game, "Forest", B);
    const bears = spawn(game, "Grizzly Bears", B);
    b.chooseSacrificesFn = (_view, eligible, count) => [jace, forest].filter((id) => eligible.includes(id)).slice(0, count);
    let asked = 0;
    b.declareBlockersFn = () => {
      asked += 1;
      return block ? [{ blocker: bears, attacker: attacking }] : [];
    };
    attack(game, a, [attacking], jace);
    return { game, jace, bears, asked };
  };

  it("Artisan of Kozilek, which brings nothing back, may be blocked and otherwise hits nothing", () => {
    const blocked = atJace("Artisan of Kozilek", true);
    expect([blocked.asked, zone(blocked.game, blocked.bears)]).toEqual([1, "graveyard"]);
    expect(life(blocked.game, B)).toBe(20);
  });

  it("It That Betrays doesn't hit the Jace it brought back under alice's control, and bob may block it (its ruling)", () => {
    const unblocked = atJace("It That Betrays", false);
    expect([zone(unblocked.game, unblocked.jace), controller(unblocked.game, unblocked.jace)]).toEqual(["battlefield", A]);
    expect(counters(unblocked.game, unblocked.jace, "loyalty")).toBe(3);
    const blocked = atJace("It That Betrays", true);
    expect([blocked.asked, zone(blocked.game, blocked.bears)]).toEqual([1, "graveyard"]);
  });

  /** Alice's Hill Giant attacks bob's Jace (loyalty 3) at a table of three, and `meanwhile` happens to Jace. */
  const midCombat = (meanwhile: (game: Game, jace: ObjectId, giant: ObjectId) => void, attacker = "Hill Giant"): { game: Game; jace: ObjectId; giant: ObjectId } => {
    const { game, a } = table({ players: 3 });
    const giant = spawn(game, attacker);
    const jace = spawn(game, "Jace Beleren", B);
    a.declareAttackersFn = () => [{ attacker: giant, defender: jace }];
    game.state.objects[jace].counters.loyalty = 3;
    game.advanceUntil((s) => s.objects[giant].attacking !== null && s.priority.holder === A);
    meanwhile(game, jace, giant);
    return { game, jace, giant };
  };
  const blink = (game: Game, jace: ObjectId): void => game.debugApplyEffect(B, { kind: "flicker", target: 0 }, [ref(jace)]);
  const steal = (game: Game, jace: ObjectId): void =>
    game.debugApplyEffect(C, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(jace)]);

  it("blinked, or taken by another player, it is dealt no combat damage, and bob is still the one who may block", () => {
    for (const how of [blink, steal]) {
      const { game, jace, giant } = midCombat(how);
      const offers = (player: PlayerId): number =>
        game.legalActions(player).flatMap((o) => (o.kind === "declare-blockers" ? o.eligible : [])).length;
      const wall = spawn(game, "Wall of Omens", B);
      spawn(game, "Wall of Omens", C);
      game.advanceUntil((s) => s.awaiting?.kind === "blockers" || s.turn.step === "postcombat-main");
      expect([game.state.awaiting?.kind, offers(B), offers(C)]).toEqual(["blockers", 1, 0]);
      game.dispatch({ type: "declare-blockers", player: B, blocks: [] });
      toStep(game, "postcombat-main");
      expect([zone(game, jace), counters(game, jace, "loyalty"), zone(game, giant), zone(game, wall)]).toEqual(["battlefield", 3, "battlefield", "battlefield"]);
    }
  });

  it("a creature with trample over planeswalkers deals it to the player who had it (rule 702.19e)", () => {
    const { game, jace } = midCombat(steal, "Thrasta, Tempest's Roar");
    toStep(game, "postcombat-main");
    expect([life(game, B), life(game, C), counters(game, jace, "loyalty")]).toEqual([13, 20, 3]);
  });
});

describe("'that card', of a permanent that left the battlefield", () => {
  /** On his own turn, bob sacrifices `victim` to his Ashnod's Altar. */
  const sacrificed = (game: Game, victim: ObjectId): void => {
    if (activePlayerOf(game.state) !== B) nextTurn(game);
    activate(game, spawn(game, "Ashnod's Altar", B), 0, { player: B, sacrifice: victim });
  };

  it("isn't found in a library: a Blightsteel Colossus is shuffled in instead of dying (rules 400.7e, 400.2)", () => {
    for (const taker of ["It That Betrays", "Tergrid, God of Fright"]) {
      const { game, a } = table();
      spawn(game, taker);
      pickModes(a, 0);
      const colossus = spawn(game, "Blightsteel Colossus", B);
      const bears = spawn(game, "Grizzly Bears", B);
      sacrificed(game, colossus);
      expect([taker, zone(game, colossus)]).toEqual([taker, "library"]);
      sacrificed(game, bears);
      expect([taker, zone(game, bears), controller(game, bears)]).toEqual([taker, "battlefield", A]);
    }
    const { game } = table();
    spawn(game, "Bag of Devouring");
    const colossus = spawn(game, "Blightsteel Colossus");
    activate(game, spawn(game, "Ashnod's Altar"), 0, { sacrifice: colossus });
    expect(zone(game, colossus)).toBe("library");
  });

  it("nor is a discarded one", () => {
    const { game, a, b } = table();
    spawn(game, "Tergrid, God of Fright");
    pickModes(a, 0);
    const [colossus, bears] = ["Blightsteel Colossus", "Grizzly Bears"].map((name) => toHand(game, name, B));
    b.chooseDiscardsFn = () => [colossus, bears];
    game.debugApplyEffect(B, { kind: "discard", target: "you", amount: 2 }, []);
    settle(game);
    expect([zone(game, colossus), zone(game, bears), controller(game, bears)]).toEqual(["library", "battlefield", A]);
  });

  /** Where every card of that name is, and whose it is there. */
  const where = (game: Game, name: string): string[] =>
    Object.values(game.state.objects).flatMap((o) => (o.cardName === name ? [`${o.zone}, ${o.controller}`] : []));
  /** `player`'s Grizzly Bears with a Glowstone Recluse mutated on top. */
  const mutated = (game: Game, seat: ScriptedController, player: PlayerId): ObjectId => {
    const bears = spawn(game, "Grizzly Bears", player);
    lands(game, "Forest", 4, player);
    pickModes(seat, 0);
    cast(game, toHand(game, "Glowstone Recluse", player), { player, overload: true, targets: [ref(bears)] });
    return bears;
  };

  it("is every card of a mutated creature, and both of a melded one (rules 730.3c, 712.21c)", () => {
    const first = table();
    spawn(first.game, "It That Betrays");
    nextTurn(first.game);
    sacrificed(first.game, mutated(first.game, first.b, B));
    expect(["Grizzly Bears", "Glowstone Recluse"].map((name) => where(first.game, name))).toEqual([["battlefield, alice"], ["battlefield, alice"]]);

    const { game } = table();
    spawn(game, "It That Betrays");
    spawn(game, "Gisela, the Broken Blade", B);
    spawn(game, "Bruna, the Fading Light", B);
    toStep(game, "end", B);
    settle(game);
    const brisela = game.battlefield.find((id) => controller(game, id) === B && types(game, id).includes("creature"))!;
    expect(pt(game, brisela)).toEqual({ power: 9, toughness: 10 });
    sacrificed(game, brisela);
    expect(["Gisela, the Broken Blade", "Bruna, the Fading Light"].map((name) => where(game, name))).toEqual([["battlefield, alice"], ["battlefield, alice"]]);
  });

  it("returned to its owner's hand, exiled, or put onto the battlefield tapped: each card", () => {
    const both = (game: Game): string[][] => ["Grizzly Bears", "Glowstone Recluse"].map((name) => where(game, name));
    const vigor = table();
    const enchanted = mutated(vigor.game, vigor.a, A);
    lands(vigor.game, "Swamp", 1);
    cast(vigor.game, toHand(vigor.game, "Demonic Vigor"), { targets: [ref(enchanted)] });
    destroy(vigor.game, enchanted);
    expect(both(vigor.game)).toEqual([["hand, alice"], ["hand, alice"]]);

    const stamina = table();
    const saved = mutated(stamina.game, stamina.a, A);
    lands(stamina.game, "Swamp", 1);
    cast(stamina.game, toHand(stamina.game, "Supernatural Stamina"), { targets: [ref(saved)] });
    destroy(stamina.game, saved);
    expect(both(stamina.game)).toEqual([["battlefield, alice"], ["battlefield, alice"]]);
    expect(stamina.game.battlefield.filter((id) => types(stamina.game, id).includes("creature")).map((id) => stamina.game.state.objects[id].tapped)).toEqual([true, true]);

    const bag = table();
    spawn(bag.game, "Bag of Devouring");
    const devoured = mutated(bag.game, bag.a, A);
    activate(bag.game, spawn(bag.game, "Ashnod's Altar"), 0, { sacrifice: devoured });
    expect(both(bag.game)).toEqual([["exile, alice"], ["exile, alice"]]);
  });

  it("but a card chosen as a target is that one card", () => {
    const { game, a } = table();
    const bears = mutated(game, a, A);
    lands(game, "Swamp", 1);
    destroy(game, bears);
    cast(game, toHand(game, "Reanimate"), { targets: [ref(bears)] });
    expect([where(game, "Grizzly Bears"), where(game, "Glowstone Recluse")]).toEqual([["battlefield, alice"], ["graveyard, alice"]]);
  });
});

it("a creature that phases in prepared has a new copy of its prepare spell to cast (Grave Researcher, rule 722.3c)", () => {
  const { game } = table();
  const researcher = spawn(game, "Grave Researcher");
  const giant = toGraveyard(game, "Hill Giant");
  lands(game, "Swamp", 1);
  const reanimates = (): ObjectId[] =>
    game.legalActions(A).flatMap((o) => (o.kind === "cast-spell" && o.cardName === "Reanimate" ? [o.card] : []));
  game.debugApplyEffect(A, { kind: "become-prepared", target: 0 }, [ref(researcher)]);
  settle(game);
  expect(reanimates()).toHaveLength(1);
  game.debugApplyEffect(A, { kind: "phase-out", target: 0 }, [ref(researcher)]);
  checkStateBased(game);
  expect([zone(game, researcher), reanimates()]).toEqual(["phased-out", []]);
  nextTurn(game);
  nextTurn(game);
  expect(zone(game, researcher)).toBe("battlefield");
  const [copy] = reanimates();
  cast(game, copy, { via: "prepared", targets: [ref(giant)] });
  expect(zone(game, giant)).toBe("battlefield");
  // Cast, it is unprepared, and may become prepared again.
  expect([game.state.objects[researcher].prepared, reanimates()]).toEqual([undefined, []]);
  game.debugApplyEffect(A, { kind: "become-prepared", target: 0 }, [ref(researcher)]);
  settle(game);
  expect(game.state.objects[researcher].prepared).toBeDefined();
});

it("the life Reanimate and its like cost is the card's mana value in the graveyard: 4 for a Clone, whatever it enters as (its ruling)", () => {
  /** How far alice's life moves as `name` brings back a Clone that enters as bob's Grizzly Bears. */
  const moved = (name: string, how: (game: Game, clone: ObjectId, a: ScriptedController) => void): number => {
    const { game, a } = table();
    const bears = spawn(game, "Grizzly Bears", B);
    const clone = toGraveyard(game, "Clone");
    lands(game, "Swamp", 5);
    lands(game, "Plains", 3);
    a.chooseCopyFn = () => bears;
    pickTargets(a, clone);
    how(game, clone, a);
    expect([name, zone(game, clone), pt(game, clone)]).toEqual([name, "battlefield", { power: 2, toughness: 2 }]);
    return life(game) - 20;
  };
  const casting = (name: string) => (game: Game, clone: ObjectId): void => cast(game, toHand(game, name), { targets: [ref(clone)] });
  expect(moved("Reanimate", casting("Reanimate"))).toBe(-4);
  expect(moved("Sheoldred's Restoration", casting("Sheoldred's Restoration"))).toBe(-4);
  expect(moved("Phyrexian Delver", (game) => enter(game, "Phyrexian Delver"))).toBe(-4);
  expect(moved("Sister Hospitaller", (game) => enter(game, "Sister Hospitaller"))).toBe(4);
});

it("a token copy of a Siege that is defeated can't be cast, and nobody is asked (the Sieges' ruling, rule 111.8)", () => {
  const { game, a } = table();
  a.chooseModesFn = () => [1];
  const siege = enter(game, "Invasion of Ikoria");
  // "Whenever you cast a spell, you gain 1 life for each spell you've cast this turn."
  spawn(game, "Aetherflux Reservoir");
  game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 1, who: "you" }, [ref(siege)]);
  settle(game);
  const token = game.battlefield.find((id) => game.state.objects[id].isToken)!;
  const asked: ObjectId[] = [];
  a.chooseCastNowFn = (_view, offer) => {
    const [way] = offer.casts;
    asked.push(way.card);
    return { type: "cast-spell", player: A, card: way.card, targets: [], via: way.via, ...(way.face !== undefined ? { face: way.face } : {}), free: true };
  };
  const defeat = (id: ObjectId): void => {
    game.debugApplyEffect(A, { kind: "damage", amount: 6, target: 0 }, [ref(id)]);
    checkStateBased(game);
    settle(game);
  };
  defeat(token);
  expect([game.battlefield.includes(token), asked, life(game)]).toEqual([false, [], 20]);
  // The card itself is.
  defeat(siege);
  expect([zone(game, siege), asked, life(game)]).toEqual(["battlefield", [siege], 21]);
});

describe("a permanent that becomes a copy of another hasn't chosen anything as that one (rules 607.5, 607.5a)", () => {
  /** `name`, a choice made for it, while Mirrorweave has it a copy of `of`; `look` at it then, and on the next turn. */
  const woven = <T>(name: string, choice: Partial<GameObject>, of: string, ofChoice: Partial<GameObject>, look: (game: Game, id: ObjectId) => T): { during: T; after: T } => {
    const { game } = table();
    const id = spawn(game, name);
    Object.assign(game.state.objects[id], choice);
    const other = spawn(game, of);
    Object.assign(game.state.objects[other], ofChoice);
    lands(game, "Plains", 4);
    cast(game, toHand(game, "Mirrorweave"), { targets: [ref(other)] });
    expect(game.state.objects[id].copyOf).toBe(of);
    const during = look(game, id);
    nextTurn(game);
    nextTurn(game);
    expect(game.state.objects[id].copyOf).toBeNull();
    return { during, after: look(game, id) };
  };

  it("Realmwalker chose Elf: as a Bloodline Pretender it gets no counter for an Elf (its ruling)", () => {
    const counted = (game: Game, id: ObjectId): number => {
      enter(game, "Llanowar Elves");
      return counters(game, id);
    };
    expect(woven("Realmwalker", { chosenCreatureType: "Elf" }, "Bloodline Pretender", { chosenCreatureType: "Goblin" }, counted).during).toBe(0);
  });

  it("Voice of All chose blue: as Quirion Elves it makes no mana of a chosen color, and is itself again after", () => {
    const { during, after } = woven("Voice of All", { chosenOnEnter: "U" }, "Quirion Elves", { chosenOnEnter: "R" }, (game, id) => {
      const protection = [...game.characteristics(id).protectionFrom.colors];
      const abilities = abilitiesOf(game, id);
      // "{T}: Add one mana of the chosen color."
      if (abilities.length > 0) activate(game, id, 1);
      return { abilities: abilities.length, mana: game.state.players[A].manaPool.length, protection };
    });
    expect(during).toEqual({ abilities: 2, mana: 0, protection: [] });
    expect(after).toEqual({ abilities: 0, mana: 0, protection: ["U"] });
  });
});

it("Animate Dead's ability triggering twice leaves its creature where the first put it (Elesh Norn, Starfield Vocalist)", () => {
  const animated = (aura: string, doubler?: string): readonly unknown[] => {
    const { game } = table();
    if (doubler !== undefined) spawn(game, doubler);
    const giant = toGraveyard(game, "Hill Giant");
    lands(game, "Swamp", 3);
    const card = toHand(game, aura);
    cast(game, card, { targets: [ref(giant)] });
    const there = [zone(game, giant), zone(game, card), game.state.objects[card].attachedTo === giant];
    // It goes with the Aura all the same, once.
    destroy(game, card);
    return [...there, zone(game, giant)];
  };
  for (const aura of ["Animate Dead", "Dance of the Dead"]) {
    for (const doubler of [undefined, "Elesh Norn, Mother of Machines", "Starfield Vocalist"]) {
      expect([aura, doubler, ...animated(aura, doubler)]).toEqual([aura, doubler, "battlefield", "battlefield", true, "graveyard"]);
    }
  }
});

describe("a replacement that exiles a merged permanent does it to every card of it (rules 730.3d, 730.3e, 712.21d)", () => {
  /** The cards in exile, each with the counters of `kind` it has. */
  const exiled = (game: Game, kind: string): string[] =>
    game.state.zones.shared.exile.map((id) => `${game.state.objects[id].cardName} ${counters(game, id, kind)}`).sort();
  /** Alice's `onto` with a Glowstone Recluse mutated over or under it. */
  const mutate = (game: Game, seat: ScriptedController, onto: ObjectId, how: "over" | "under"): void => {
    lands(game, "Forest", 4);
    pickModes(seat, how === "over" ? 0 : 1);
    cast(game, toHand(game, "Glowstone Recluse"), { overload: true, targets: [ref(onto)] });
  };

  it("Dauthi Voidwalker: a void counter on each card of a mutated creature, and on both of a melded one", () => {
    const { game, a } = table();
    spawn(game, "Dauthi Voidwalker", B);
    const bears = spawn(game, "Grizzly Bears");
    mutate(game, a, bears, "over");
    destroy(game, bears);
    expect(exiled(game, "void")).toEqual(["Glowstone Recluse 1", "Grizzly Bears 1"]);

    const melded = table();
    spawn(melded.game, "Dauthi Voidwalker", B);
    spawn(melded.game, "Gisela, the Broken Blade");
    spawn(melded.game, "Bruna, the Fading Light");
    toStep(melded.game, "end");
    settle(melded.game);
    destroy(melded.game, melded.game.battlefield.find((id) => pt(melded.game, id).power === 9)!);
    expect(exiled(melded.game, "void")).toEqual(["Bruna, the Fading Light 1", "Gisela, the Broken Blade 1"]);
  });

  it("the card under a token creature is exiled, though the token goes to the graveyard", () => {
    const { game, a } = table();
    spawn(game, "Dauthi Voidwalker", B);
    // "A nontoken creature an opponent controls would die" isn't the token's.
    spawn(game, "Draugr Necromancer", B);
    game.debugApplyEffect(A, { kind: "create-token", token: "Beast Token", count: 1 }, []);
    const beast = game.battlefield.find((id) => game.state.objects[id].isToken)!;
    mutate(game, a, beast, "under");
    const died = game.eventsOfType("permanent-left-battlefield").length;
    destroy(game, beast);
    expect(game.eventsOfType("permanent-left-battlefield").slice(died).map((e) => e.toZone)).toEqual(["graveyard"]);
    expect(exiled(game, "void")).toEqual(["Glowstone Recluse 1"]);
    expect(graveyard(game)).toEqual([]);
  });

  it("The Darkness Crystal: each is exiled with it, so either can be put onto the battlefield", () => {
    const { game, a } = table();
    const crystal = spawn(game, "The Darkness Crystal", B);
    const bears = spawn(game, "Grizzly Bears");
    mutate(game, a, bears, "over");
    destroy(game, bears);
    expect(game.state.zones.shared.exile.map((id) => game.state.objects[id].exiledWith?.source)).toEqual([crystal, crystal]);
    expect(life(game, B)).toBe(22);
  });
});

describe("a copy of a mutated creature has the abilities of every card of it (rules 707.2, 702.140e, 730.2a)", () => {
  /** Alice's Slither Blade ("can't be blocked") with a Glowstone Recluse (reach) on top. */
  const merged = ({ game, a }: Table): ObjectId => {
    lands(game, "Forest", 4);
    const blade = spawn(game, "Slither Blade");
    pickModes(a, 0);
    cast(game, toHand(game, "Glowstone Recluse"), { overload: true, targets: [ref(blade)] });
    return blade;
  };
  const words = (game: Game, id: ObjectId): string[] => [...keywords(game, id)].sort();
  const cloneOf = (game: Game, seat: ScriptedController, of: ObjectId): ObjectId => {
    lands(game, "Island", 4);
    seat.chooseCopyFn = () => of;
    const clone = toHand(game, "Clone");
    cast(game, clone);
    return clone;
  };

  it("Silent Hallcreeper becomes a 2/3 with reach that can't be blocked", () => {
    const t = table();
    const { game, a } = t;
    const creeper = spawn(game, "Silent Hallcreeper");
    const blade = merged(t);
    a.declareAttackersFn = () => [{ attacker: creeper, defender: B }];
    a.chooseModesFn = (_view, _min, _max, modes) => [modes.findIndex((m) => m.startsWith("This creature becomes a copy"))];
    pickTargets(a, blade);
    toStep(game, "postcombat-main");
    expect([pt(game, creeper), words(game, creeper)]).toEqual([{ power: 2, toughness: 3 }, ["reach", "unblockable"]]);
  });

  it("a Clone, a Clone of the Clone and a token copy too, each a Glowstone Recluse by name", () => {
    const t = table();
    const { game, a } = t;
    const blade = merged(t);
    const clone = cloneOf(game, a, blade);
    const second = cloneOf(game, a, clone);
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 9 }, [ref(second)]);
    settle(game);
    const tokens = game.battlefield.filter((id) => game.state.objects[id].isToken);
    for (const copy of [clone, second, ...tokens]) {
      expect([nameOf(game.state.objects[copy]), pt(game, copy), words(game, copy)]).toEqual([
        "Glowstone Recluse",
        { power: 2, toughness: 3 },
        ["reach", "unblockable"],
      ]);
      expect(game.viewFor(B).objects[copy]?.text).toMatch(/can't be blocked/);
    }
    expect(tokensNamed(game, "Glowstone Recluse")).toBe(9);
    // One card: nothing comes apart, and mutated on in its turn it has them all.
    pickModes(a, 0);
    lands(game, "Plains", 4);
    cast(game, toHand(game, "Cubwarden"), { overload: true, targets: [ref(clone)] });
    expect(words(game, clone)).toEqual(["lifelink", "reach", "unblockable"]);
    destroy(game, second);
    expect(graveyard(game).map((id) => game.state.objects[id].cardName)).toEqual(["Clone"]);
  });

  it("nor is one made of it once it has died without them (Ashling, the Limitless; rule 608.2h)", () => {
    const { game, a } = table();
    spawn(game, "Ashling, the Limitless");
    const drifter = spawn(game, "Mulldrifter");
    lands(game, "Forest", 4);
    pickModes(a, 1); // underneath: an Elemental still
    cast(game, toHand(game, "Glowstone Recluse"), { overload: true, targets: [ref(drifter)] });
    activate(game, spawn(game, "Ashnod's Altar"), 0, { sacrifice: drifter });
    const [token] = named(game, "Mulldrifter");
    expect(words(game, token)).toEqual(["flying", "haste", "reach"]);
  });

  it("and a copy that ends is itself again", () => {
    const t = table();
    const { game } = t;
    const blade = merged(t);
    const bears = spawn(game, "Grizzly Bears");
    game.debugApplyEffect(A, { kind: "become-copy", target: 0, of: 1, until: "end-of-turn" }, [ref(bears), ref(blade)]);
    expect(words(game, bears)).toEqual(["reach", "unblockable"]);
    nextTurn(game);
    expect([nameOf(game.state.objects[bears]), words(game, bears)]).toEqual(["Grizzly Bears", []]);
  });
});

describe("an Equipment creature reconfigured with March of the Machines about (rules 613.8a, 704.5p; Lion Sash's ruling)", () => {
  /** What `name` is and what it's on, once it has been attached to a creature and state-based actions checked. */
  const reconfigured = (name: string, march: "before" | "after"): readonly unknown[] => {
    const { game } = table();
    const equipment = spawn(game, name);
    const bears = spawn(game, "Grizzly Bears");
    for (const land of ["Island", "Mountain"]) lands(game, land, 5);
    if (march === "before") spawn(game, "March of the Machines");
    const index = registryOf(game).get(name).activated.findIndex((a) => a.reconfigure !== undefined && a.targets.length > 0);
    activate(game, equipment, index, { targets: [ref(bears)] });
    if (march === "after") cast(game, toHand(game, "March of the Machines"));
    toStep(game, "postcombat-main");
    return [name, march, types(game, equipment), game.state.objects[equipment].attachedTo];
  };

  it("is an artifact creature again at once, and comes off, whichever was there first", () => {
    for (const name of ["Lion Sash", "Lizard Blades", "The Reality Chip"]) {
      for (const march of ["before", "after"] as const) {
        expect(reconfigured(name, march)).toEqual([name, march, ["artifact", "creature"], null]);
      }
    }
  });

  it("one that an effect has stop being a creature is made one by it, with its mana value for its size", () => {
    const { game } = table();
    spawn(game, "March of the Machines");
    const golem = spawn(game, "Obsianus Golem"); // 4/6 for {6}
    expect(pt(game, golem)).toEqual({ power: 4, toughness: 6 });
    game.debugApplyEffect(A, { kind: "become", target: 0, removeTypes: ["creature"], duration: "end-of-turn" }, [ref(golem)]);
    expect([types(game, golem), pt(game, golem)]).toEqual([["artifact", "creature"], { power: 6, toughness: 6 }]);
  });
});

describe("an ability from a text that isn't its card's own resolves though that card has left (rule 113.7a)", () => {
  /** Alice's creature `under` with a Glowstone Recluse mutated onto it. */
  const mutated = ({ game, a }: Table, under: string): ObjectId => {
    lands(game, "Forest", 4);
    const id = spawn(game, under);
    game.state.pendingTriggers.length = 0; // what it does as it enters
    pickModes(a, 0);
    cast(game, toHand(game, "Glowstone Recluse"), { overload: true, targets: [ref(id)] });
    return id;
  };
  /** Alice's Deadpool with the text box of Bob's `name`, on the stack until `settle`. */
  const deadpool = ({ game, a }: Table, name: string, opts: { settle?: boolean } = {}): ObjectId => {
    lands(game, "Swamp", 2);
    lands(game, "Mountain", 2);
    pickPermanents(a, spawn(game, name, B));
    const id = toHand(game, "Deadpool, Trading Card");
    cast(game, id, opts);
    return id;
  };
  /** On until an ability alone is on the stack or, `above` a spell, over it; then `id` is destroyed and the rest resolves. */
  const leavesInResponse = (game: Game, id: ObjectId, above: 0 | 1 = 0): void => {
    game.advanceUntil(
      (s) => s.awaiting === null && s.pendingTriggers.length === 0 && s.zones.shared.stack.length === above + 1 && s.objects[s.zones.shared.stack[above]].kind === "ability",
    );
    destroy(game, id);
    expect(zone(game, id)).toBe("graveyard");
  };
  const bolt = (game: Game, granter: ObjectId): number => {
    lands(game, "Mountain", 1);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [{ kind: "player", player: B }], settle: false });
    leavesInResponse(game, granter, 1);
    return 20 - life(game, B);
  };

  it("the storm Prismari's text gives a spell: Deadpool's with it, a mutated Prismari's, a Clone's of that one", () => {
    const first = table();
    expect(bolt(first.game, deadpool(first, "Prismari, the Inspiration"))).toBe(6);
    const second = table();
    expect(bolt(second.game, mutated(second, "Prismari, the Inspiration"))).toBe(6);
    const third = table();
    const { game, a } = third;
    const prismari = mutated(third, "Prismari, the Inspiration");
    lands(game, "Island", 4);
    a.chooseCopyFn = () => prismari;
    const clone = toHand(game, "Clone");
    cast(game, clone);
    destroy(game, prismari);
    expect(bolt(game, clone)).toBe(9);
  });

  it("what a mutated Harmonic Sliver and a mutated Hollowhead Sliver give the other Slivers", () => {
    const { game, a } = table();
    const ring = spawn(game, "Sol Ring", B);
    const harmonic = mutated({ game, a } as Table, "Harmonic Sliver");
    pickTargets(a, ring);
    lands(game, "Wastes", 1);
    const sliver = toHand(game, "Metallic Sliver");
    cast(game, sliver, { settle: false });
    game.advanceUntil((s) => s.objects[sliver].zone === "battlefield");
    leavesInResponse(game, harmonic);
    expect(zone(game, ring)).toBe("graveyard");

    const hollowhead = mutated({ game, a } as Table, "Hollowhead Sliver");
    alicesNextMain(game);
    alicesNextMain(game);
    const loot = game.legalActions(A).find((o) => o.kind === "activate-ability" && o.source === sliver);
    if (loot?.kind !== "activate-ability") throw new Error("the board: the Sliver has no ability");
    const [discarded] = hand(game);
    a.chooseDiscardsFn = () => [discarded];
    const before = hand(game).length;
    activate(game, sliver, loot.abilityIndex, { settle: false });
    leavesInResponse(game, hollowhead);
    expect([zone(game, discarded), hand(game).length]).toEqual(["graveyard", before]);
  });

  it("a state trigger's: Emperor Crocodile's isn't Deadpool's own, Island Fish Jasconius' and Bomb Squad's are there", () => {
    for (const name of ["Emperor Crocodile", "Island Fish Jasconius"]) {
      const t = table();
      // Bob has what his own would be sacrificed without.
      spawn(t.game, "Island", B);
      spawn(t.game, "Grizzly Bears", B);
      const id = deadpool(t, name, { settle: false });
      t.game.advanceUntil((s) => s.objects[id].zone === "battlefield");
      leavesInResponse(t.game, id);
      expect([name, life(t.game, A)]).toEqual([name, 20]);
    }
    const t = table();
    const { game } = t;
    const bears = spawn(game, "Grizzly Bears", B);
    const squad = deadpool(t, "Bomb Squad");
    game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "fuse", amount: 4 }, [ref(bears)]);
    checkStateBased(game);
    leavesInResponse(game, squad);
    expect([zone(game, bears), life(game, B)]).toEqual(["graveyard", 16]);
  });
});

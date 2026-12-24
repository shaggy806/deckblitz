/**
 * What a read of the whole code found on 2026-12-23 in the simple bot (v1),
 * which every look-ahead plays by, and in what v2 shares with it: one question
 * asked by an older recipe in some places than in others.
 */
import { describe, expect, it } from "vitest";

import type { Action, LegalAction } from "../actions.js";
import { opponentsLethalAlone } from "../bot/combat-math.js";
import { legendWouldGo } from "../bot/copy-targets.js";
import { EvalBotController } from "../bot/index.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { A, activate, afterLands, B, C, cast, D, enter, lands, ref, settle, spawn, table, toHand, types } from "./harness.js";

/** `n` of each creature named, for `player`. */
function army(game: Game, player: PlayerId, creatures: Readonly<Record<string, number>>): ObjectId[] {
  return Object.entries(creatures).flatMap(([name, n]) => Array.from({ length: n }, () => spawn(game, name, player)));
}

describe("the swing back, read the same way wherever it is asked", () => {
  it("a creature only on its owner's turn is among those who swing for the kill", () => {
    // Bob's Slicer, converted, is an artifact on our turn (living metal, rule
    // 702.161a), and 18 of the 21 are taken. Carol, open and on 3, is who a
    // careful Bob goes for: played so, we lived whatever we had tapped.
    const { game } = table({ players: 3, life: 40, openingHandSize: 0 });
    const slicer = spawn(game, "Slicer, High-Speed Antagonist", B);
    game.state.objects[slicer].isCommander = true;
    game.state.players[A].commanderDamageTaken = { [slicer]: 18 };
    game.state.players[C].life = 3;
    lands(game, "Island", 4);
    toHand(game, "Aetherize");
    toHand(game, "Divination");
    expect(afterLands(game, new EvalBotController(A, game.registry)).type).toBe("pass-priority");
  });

  it("a discard keeps the answer to a creature that kills us alone, whoever has it", () => {
    // Twelve trample at 12 life, and Shatter in hand. Carol acts after Bob, so
    // her swing counted at half where the search counted it as the kill it is.
    const discarded = (life: number, theirs: PlayerId): string => {
      const { game } = table({ players: 3, life: 40, openingHandSize: 0 });
      game.state.players[A].life = life;
      spawn(game, "Phyrexian Dreadnought", theirs);
      lands(game, "Mountain", 5);
      for (const card of ["Shatter", "Shivan Dragon", "Terror of the Peaks", "Goldspan Dragon"]) toHand(game, card);
      game.debugApplyEffect(B, { kind: "discard", target: 0, amount: 1 }, [{ kind: "player", player: A }]);
      const action = new EvalBotController(A, game.registry).act(game.controllerView(A));
      return action.type === "discard" ? action.cards.map((id) => game.state.objects[id].cardName).join() : action.type;
    };
    expect(discarded(20, C)).toBe("Shatter");
    for (const theirs of [B, C]) expect(discarded(12, theirs), theirs).not.toBe("Shatter");
  });

  it("and what lasts until end of turn is over before anyone swings", () => {
    // Animated in our own turn, Mutavault blocks nobody's Craw Wurm in theirs.
    const { game } = table({ players: 3, life: 6, openingHandSize: 0 });
    const vault = spawn(game, "Mutavault");
    lands(game, "Wastes", 1);
    spawn(game, "Craw Wurm", B);
    expect(opponentsLethalAlone(game.state, game.registry, A)).toEqual([B]);
    activate(game, vault, 1);
    expect(types(game, vault)).toContain("creature");
    expect(opponentsLethalAlone(game.state, game.registry, A)).toEqual([B]);
  });

  describe("v1 and its only blocker, an Archivist ({T}: draw a card), with Craw Wurms across the table", () => {
    const taps = (life: number, bobs: number, carols: number): boolean => {
      const { game } = table({ players: 4, life: 40, openingHandSize: 0 });
      game.state.players[A].life = life;
      spawn(game, "Archivist");
      army(game, B, { "Craw Wurm": bobs });
      army(game, C, { "Craw Wurm": carols });
      return afterLands(game, new HeuristicBotController(A, game.registry)).type === "activate-ability";
    };

    it("stays untapped where one of them has enough alone, though she acts last", () => {
      // Twelve come through at 10 life without it, six with it. Counted at
      // half, as a later opponent's swing is, her twelve were six.
      expect(taps(10, 0, 2)).toBe(false);
      expect(taps(40, 0, 2)).toBe(true);
    });

    it("and still where someone has enough whatever stays home, if the rest turns on it", () => {
      // It dies stopping Bob's, and then Carol's kills.
      expect(taps(8, 1, 1)).toBe(false);
      // Carol's eighteen kill through it. By half of them and Bob's six, we
      // live with it home at 12 and not without it.
      expect(taps(12, 1, 3)).toBe(false);
    });

    it("but not a creature its own ability brings straight back, untapped", () => {
      // "{3}{U}{U}, {T}: Exile Jill, then return it to the battlefield
      // transformed": a 4/5 blocks for the 2/2 that was tapped.
      const flips = (dominant: string, land: string): boolean => {
        const { game } = table({ players: 4, life: 10, openingHandSize: 0 });
        spawn(game, dominant);
        lands(game, land, 7);
        army(game, C, { "Craw Wurm": 2 });
        return afterLands(game, new HeuristicBotController(A, game.registry)).type === "activate-ability";
      };
      expect(flips("Jill, Shiva's Dominant", "Island")).toBe(true);
      expect(flips("Clive, Ifrit's Dominant", "Mountain")).toBe(true);
    });
  });

  it("an untap spell's mana isn't made with the blockers that keep us alive", () => {
    // Three Elves and an Island are four mana, and Dramatic Reversal makes them
    // six: Shamanic Revelation, with every Elf tapped in front of 18 power.
    const did = (theirs: Readonly<Record<string, number>>): string[] => {
      const { game } = table({ players: 3, life: 10, openingHandSize: 0, deck: "Craw Wurm" });
      army(game, B, theirs);
      army(game, A, { "Llanowar Elves": 3 });
      lands(game, "Island", 1);
      toHand(game, "Dramatic Reversal");
      toHand(game, "Shamanic Revelation");
      const bot = new EvalBotController(A, game.registry);
      const cast: string[] = [];
      for (let i = 0; i < 40 && game.state.turn.step === "precombat-main"; i += 1) {
        const holder = game.state.awaiting !== null ? game.state.awaiting.player : game.state.priority.holder;
        if (holder === null) break;
        const action: Action = holder === A ? bot.act(game.controllerView(A)) : { type: "pass-priority", player: holder };
        if (action.type === "cast-spell") cast.push(game.state.objects[action.card].cardName);
        if (action.type === "pass-priority" && game.state.zones.shared.stack.length === 0) break;
        game.dispatch(action);
      }
      return cast;
    };
    expect(did({})).toEqual(["Dramatic Reversal", "Shamanic Revelation"]);
    expect(did({ "Craw Wurm": 3 })).toEqual([]);
  });
});

/** What the bots keep to themselves, asked outright. */
class Asked extends EvalBotController {
  wipeKeptForAttack(state: GameState, offer: LegalAction): boolean {
    return this.answersTheirAttack(state, offer);
  }
  bounceKept(state: GameState, offer: LegalAction): boolean {
    return this.bounceWaits(state, offer);
  }
  clearedBy(state: GameState, offer: LegalAction): PlayerId | null {
    return this.wipeClearsTheWay(state, offer);
  }
}
type Hidden = {
  clearsTheWayToKill(state: GameState, action: Action): PlayerId | null;
  answerWorth(end: GameState, held: Action): number | null;
};

/** Alice's offer to cast `card`, overloaded or not. */
function offerOf(game: Game, card: ObjectId, overload = false): LegalAction {
  const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === card && (o.overload === true) === overload);
  if (offer === undefined) throw new Error(`${game.state.objects[card].cardName} isn't on offer`);
  return offer;
}

describe("how hard creatures hit: the combat damage they assign, not their power (rule 510.1a)", () => {
  // Behind Arcades, the Strategist, 3/5, each Wall of Stone, 0/8, hits for
  // eight and can attack; High Alert does the same with no creature of its own.
  const table4 = (life = 40): Game => table({ players: 4, life, openingHandSize: 0 }).game;

  it("is what a Wrath of God is held against", () => {
    const answer = (theirs: Readonly<Record<string, number>>, Bot: typeof HeuristicBotController): string => {
      const game = table4();
      army(game, B, theirs);
      lands(game, "Plains", 4);
      toHand(game, "Wrath of God");
      return afterLands(game, new Bot(A, game.registry)).type;
    };
    for (const Bot of [HeuristicBotController, EvalBotController]) {
      expect(answer({ "Wall of Stone": 6 }, Bot)).toBe("pass-priority");
      expect(answer({ "Wall of Stone": 6, "Arcades, the Strategist": 1 }, Bot)).toBe("cast-spell");
    }
  });

  it("is what life is kept against, as Minion of the Wastes enters", () => {
    const paid = (theirs: Readonly<Record<string, number>>): number | undefined => {
      const game = table4();
      army(game, B, theirs);
      lands(game, "Swamp", 6);
      cast(game, toHand(game, "Minion of the Wastes"), { settle: false });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-number");
      const answer = new HeuristicBotController(A, game.registry).act(game.controllerView(A));
      return answer.type === "choose-number" ? answer.number : undefined;
    };
    expect(paid({ "Wall of Stone": 3 })).toBe(10);
    // 27 across the table: a third of the 13 above it.
    expect(paid({ "Wall of Stone": 3, "Arcades, the Strategist": 1 })).toBe(4);
  });

  it("is the clock an Armageddon leaves, ours and theirs", () => {
    const walls = { "Arcades, the Strategist": 1, "Wall of Stone": 2 };
    for (const Bot of [HeuristicBotController, EvalBotController]) {
      const answer = (ours: Readonly<Record<string, number>>, theirs: Readonly<Record<string, number>>): string => {
        const game = table4();
        army(game, A, ours);
        army(game, B, theirs);
        for (const player of [B, C, D]) lands(game, "Forest", 6, player);
        lands(game, "Plains", 4);
        toHand(game, "Armageddon");
        return afterLands(game, new Bot(A, game.registry)).type;
      };
      expect(answer(walls, { "Craw Wurm": 1 })).toBe("cast-spell");
      expect(answer({ "Craw Wurm": 2 }, walls)).toBe("pass-priority");
    }
  });

  it("is the attack an instant wipe is kept for, and a bounce goes off in", () => {
    const game = table4(30);
    const walls = army(game, B, { "Wall of Stone": 2 });
    lands(game, "Plains", 7);
    lands(game, "Island", 7);
    const settle = toHand(game, "Settle the Wreckage");
    const rift = toHand(game, "Cyclonic Rift");
    const bot = new Asked(A, game.registry);
    // Without Arcades they stay home, whatever their toughness.
    expect(bot.wipeKeptForAttack(game.state, offerOf(game, settle))).toBe(false);
    army(game, B, { "Arcades, the Strategist": 1 });
    expect(bot.wipeKeptForAttack(game.state, offerOf(game, settle))).toBe(true);

    game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === B);
    game.dispatch({ type: "declare-attackers", player: B, attackers: walls.map((attacker) => ({ attacker, defender: A })) });
    game.advanceUntil((s) => s.priority.holder === A && s.awaiting === null);
    expect(bot.bounceKept(game.state, offerOf(game, rift, true))).toBe(false);
  });

  it("is what a clear board lets us kill with", () => {
    const game = table4();
    game.state.players[B].life = 19;
    army(game, A, { "Arcades, the Strategist": 1, "Wall of Stone": 2 });
    const [bear] = army(game, B, { "Grizzly Bears": 3 });
    lands(game, "Mountain", 3);
    lands(game, "Swamp", 3);
    const bot = new Asked(A, game.registry);
    expect(bot.clearedBy(game.state, offerOf(game, toHand(game, "Pyroclasm")))).toBe(B);
    const murder: Action = { type: "cast-spell", player: A, card: toHand(game, "Murder"), targets: [ref(bear)] };
    expect((bot as unknown as Hidden).clearsTheWayToKill(game.state, murder)).toBe(B);
  });

  it("is what the opponents an instant wipe is priced by would swing", () => {
    const game = table4();
    army(game, B, { "High Alert": 1, "Wall of Stone": 3 });
    lands(game, "Plains", 4);
    const settle = toHand(game, "Settle the Wreckage");
    const held: Action = { type: "cast-spell", player: A, card: settle, targets: [{ kind: "player", player: B }] };
    expect((new Asked(A, game.registry) as unknown as Hidden).answerWorth(game.state, held)).toBeGreaterThan(0);
  });

  describe("and what a commander is short of 21 by", () => {
    /** Bosh, Iron Golem, 6/7, Bob's commander with 14 of ours to his name,
     * behind High Alert or not: a hit is seven, or six. */
    const bosh = (alert: boolean): Game => {
      const { game } = table({ players: 3, life: 40, openingHandSize: 0 });
      const [golem] = army(game, B, { "Bosh, Iron Golem": 1, ...(alert ? { "High Alert": 1 } : {}) });
      game.state.objects[golem].isCommander = true;
      game.state.players[A].commanderDamageTaken = { [golem]: 14 };
      // A blocker that holds him, so nothing else says we are dead.
      spawn(game, "Wall of Stone");
      return game;
    };

    it("where a discard keeps the answer to him", () => {
      const discarded = (alert: boolean): string => {
        const game = bosh(alert);
        lands(game, "Mountain", 5);
        for (const card of ["Shatter", "Shivan Dragon", "Terror of the Peaks", "Goldspan Dragon"]) toHand(game, card);
        game.debugApplyEffect(B, { kind: "discard", target: 0, amount: 1 }, [{ kind: "player", player: A }]);
        const action = new EvalBotController(A, game.registry).act(game.controllerView(A));
        return action.type === "discard" ? action.cards.map((id) => game.state.objects[id].cardName).join() : action.type;
      };
      expect(discarded(false)).toBe("Shatter");
      expect(discarded(true)).not.toBe("Shatter");
    });

    it("where Murder doesn't wait for him to attack", () => {
      const answer = (alert: boolean): string => {
        const game = bosh(alert);
        lands(game, "Swamp", 3);
        toHand(game, "Murder");
        return afterLands(game, new EvalBotController(A, game.registry)).type;
      };
      expect(answer(false)).toBe("pass-priority");
      expect(answer(true)).toBe("cast-spell");
    });
  });

  it("is what an attack sends at the weaker of two opponents, the other well ahead", () => {
    // The three walls that kill Carol go at Bob, with nine Forests and four
    // Wurms tapped. Sized by power, nothing was sent at her.
    const { game } = table({ players: 3, life: 40, deck: "Forest" });
    army(game, A, { "High Alert": 1, "Wall of Stone": 3 });
    lands(game, "Forest", 4);
    lands(game, "Forest", 9, B);
    for (let i = 0; i < 4; i += 1) spawn(game, "Craw Wurm", B, { tapped: true });
    spawn(game, "Llanowar Elves", B);
    lands(game, "Forest", 3, C);
    game.state.players[C].life = 20;
    game.advanceUntil((s) => s.awaiting?.kind === "attackers");
    const attacks = new EvalBotController(A, game.registry).declareAttackers(game.controllerView(A));
    expect(attacks.map((a) => a.defender)).toEqual([B, B, B]);
  });
});

describe("a copy of a legend of ours that both stay beside (rule 704.5j)", () => {
  const KRENKO = "Krenko, Mob Boss";

  /** What v1's `card` enters as a copy of, or what its spell copies, with
   * `ours` on its side. */
  const copied = (card: string, ours: readonly string[] = []): string | undefined => {
    const { game } = table({ life: 40, openingHandSize: 0 });
    for (const name of [KRENKO, "Llanowar Elves", ...ours]) spawn(game, name);
    lands(game, "Island", 8);
    toHand(game, card);
    const bot = new HeuristicBotController(A, game.registry);
    const nameOf = (id: ObjectId | null | undefined): string | undefined => (id == null ? undefined : game.state.objects[id]?.cardName);
    const action = afterLands(game, bot);
    if (action.type !== "cast-spell") return action.type;
    const [target] = action.targets ?? [];
    if (target?.kind === "object") return nameOf(target.object);
    game.dispatch(action);
    game.advanceUntil((s) => s.awaiting?.kind === "choose-copy");
    const answer = bot.act(game.controllerView(A));
    return answer.type === "choose-copy" ? nameOf(answer.copy) : answer.type;
  };

  it("isn't legendary: Spark Double, and three spells that say so (rule 707.9b)", () => {
    for (const card of ["Spark Double", "Irenicus's Vile Duplication", "Multiversal Recruitment", "Quantum Misalignment"]) {
      expect(copied(card), card).toBe(KRENKO);
    }
  });

  it("brings the exemption with it, or another name", () => {
    expect(copied("Sakashima of a Thousand Faces")).toBe(KRENKO);
    expect(copied("Sakashima the Impostor")).toBe(KRENKO);
  });

  it("is spared by what is on the battlefield", () => {
    for (const card of ["Clone", "Cackling Counterpart"]) {
      expect(copied(card), card).toBe("Llanowar Elves");
      for (const spares of ["Mirror Gallery", "Sakashima of a Thousand Faces"]) {
        expect(copied(card, [spares]), `${card} beside ${spares}`).toBe(KRENKO);
      }
    }
  });

  it("isn't spared by what spares another player's, for the copies we make of theirs", () => {
    // Doppelgang's copies of Bob's Krenko are ours, and his Mirror Box is his.
    const { game } = table({ openingHandSize: 0 });
    const [theirs] = army(game, B, { [KRENKO]: 1, "Mirror Box": 1 });
    const [ours] = army(game, A, { [KRENKO]: 1 });
    expect(legendWouldGo(game.state, game.registry, A, theirs)).toBe(true);
    expect(legendWouldGo(game.state, game.registry, A, ours)).toBe(true);
    spawn(game, "Mirror Box");
    expect(legendWouldGo(game.state, game.registry, A, ours)).toBe(false);
  });
});

/** An Invasion of Zendikar of `player`'s that `protector` defends, with three
 * defense counters. */
function siegeOf(game: Game, player: PlayerId, protector: PlayerId): ObjectId {
  const siege = spawn(game, "Invasion of Zendikar", player);
  Object.assign(game.state.objects[siege], { protector, counters: { defense: 3 } });
  return siege;
}

/** What a bot of Alice's blocks with as Bob attacks: `at` is whom each of his
 * attackers goes at. */
function blocked(game: Game, Bot: typeof HeuristicBotController, at: ReadonlyMap<ObjectId, PlayerId | ObjectId>): string[] {
  game.dispatch({ type: "declare-attackers", player: B, attackers: [...at].map(([attacker, defender]) => ({ attacker, defender })) });
  game.advanceUntil((s) => s.awaiting?.kind === "blockers");
  const nameOf = (id: ObjectId): string => game.state.objects[id].cardName;
  return new Bot(A, game.registry).declareBlockers(game.controllerView(A)).map((b) => `${nameOf(b.blocker)}→${nameOf(b.attacker)}`).sort();
}
const toBobsAttack = (game: Game): void => game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === B);

describe("a battle, defended by the player who protects it (rule 310.9d)", () => {
  it("a Siege of Bob's that we protect is worth a block", () => {
    // Read as nothing to us, what the Baloth deals it wasn't counted, and the
    // blocks that stop it came after the fifteen that are played out.
    const { game } = table({ players: 3, life: 5, openingHandSize: 0 });
    const siege = siegeOf(game, B, A);
    army(game, A, { "Glory Seeker": 1, "Grizzly Bears": 2, "Llanowar Elves": 1 });
    const [baloth, ...bears] = army(game, B, { "Enormous Baloth": 1, "Grizzly Bears": 2 });
    toBobsAttack(game);
    const blocks = blocked(game, EvalBotController, new Map<ObjectId, PlayerId | ObjectId>([[baloth, siege], ...bears.map((bear): [ObjectId, PlayerId] => [bear, A])]));
    expect(blocks.filter((b) => b.endsWith("Enormous Baloth"))).toHaveLength(1);
  });

  /** Whom Alice attacks with `giants` Hill Giants, a Siege of `whose` out that
   * the other of her two opponents protects. Bob is far ahead, with `home` to
   * block with, and Carol, on `carol`, is there to be killed. */
  const attacked = (giants: number, carol: number, home: string, whose: PlayerId): (PlayerId | "the Siege")[] => {
    const { game } = table({ players: 3, deck: "Forest" });
    army(game, A, { "Hill Giant": giants });
    const siege = siegeOf(game, whose, whose === B ? C : B);
    if (whose === B) game.state.objects[siege].counters.defense = 5;
    lands(game, "Forest", 4);
    lands(game, "Forest", 9, B);
    lands(game, "Forest", 3, C);
    for (let i = 0; i < 4; i += 1) spawn(game, "Craw Wurm", B, { tapped: true });
    spawn(game, home, B);
    game.state.players[A].life = 40;
    game.state.players[B].life = 30;
    game.state.players[C].life = carol;
    game.advanceUntil((s) => s.awaiting?.kind === "attackers");
    const attacks = new EvalBotController(A, game.registry).declareAttackers(game.controllerView(A));
    return attacks.map((a) => (a.defender === siege ? "the Siege" : (a.defender as PlayerId))).sort();
  };

  it("one of ours that the leader protects isn't an attack spent on the weaker of two", () => {
    // Two Giants kill Carol, one takes the Siege's last counters and one goes at
    // Bob, far ahead. Counted as three to one it was called off, for four at Bob.
    expect(attacked(4, 3, "Llanowar Elves", A)).toEqual([B, C, C, "the Siege"]);
  });

  it("one of ours that the leader protects is still flipped by an attack kept for the leader", () => {
    // Three at Carol and one at the Siege, turned on Bob, were four at Bob.
    expect(attacked(4, 6, "Llanowar Elves", A)).toEqual([B, B, B, "the Siege"]);
  });

  it("one of the leader's that the weaker one protects isn't an attack at the leader", () => {
    // His Craw Wurm keeps the Giants off Bob. One went at his Siege, which only
    // helps him flip it, and Carol, dead to two, was let live.
    expect(attacked(3, 3, "Craw Wurm", B)).toEqual([C, C]);
  });

  it("one of ours that another player protects isn't what a fog is cast for", () => {
    // Six damage is what flips it for us.
    const answer = (atTheSiege: boolean): string => {
      const { game } = table({ players: 3, life: 15, openingHandSize: 0 });
      const siege = siegeOf(game, A, C);
      const [wurm] = army(game, B, { "Craw Wurm": 1 });
      lands(game, "Forest", 1);
      toHand(game, "Fog");
      toBobsAttack(game);
      game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: wurm, defender: atTheSiege ? siege : A }] });
      game.advanceUntil((s) => s.priority.holder === A && s.awaiting === null);
      return new HeuristicBotController(A, game.registry).act(game.controllerView(A)).type;
    };
    expect(answer(false)).toBe("cast-spell");
    expect(answer(true)).toBe("pass-priority");
  });

  it("isn't the attack a bounce goes off in, where it is ours and another player's to defend", () => {
    const { game } = table({ players: 3, life: 20, openingHandSize: 0 });
    const siege = siegeOf(game, A, C);
    const [wurm] = army(game, B, { "Craw Wurm": 1 });
    lands(game, "Island", 7);
    const rift = toHand(game, "Cyclonic Rift");
    toBobsAttack(game);
    game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: wurm, defender: siege }] });
    game.advanceUntil((s) => s.priority.holder === A && s.awaiting === null);
    expect(new Asked(A, game.registry).bounceKept(game.state, offerOf(game, rift, true))).toBe(true);
  });
});

describe("v1's attack and its blocks count alike", () => {
  it("two tokens of a stack gang up as two creatures do", () => {
    // Two 3/3s kill a 5/4 and it kills one of them. One stack is both.
    const sent = (stack: boolean): number => {
      const { game } = table({ life: 40, openingHandSize: 0 });
      spawn(game, "Spined Wurm");
      const beasts = army(game, B, { "3/3 Beast Token": stack ? 1 : 2 });
      if (stack) Object.assign(game.state.objects[beasts[0]], { isToken: true, stackCount: 2 });
      game.advanceUntil((s) => s.awaiting?.kind === "attackers");
      return new HeuristicBotController(A, game.registry).declareAttackers(game.controllerView(A)).length;
    };
    expect(sent(false)).toBe(0);
    expect(sent(true)).toBe(0);
  });

  it("an indestructible creature dies to -1/-1 counters, whichever side it is on (rules 120.3d, 704.5f)", () => {
    const block = (ours: string, theirs: string, behind: Readonly<Record<string, number>> = {}): string[] => {
      const { game } = table({ life: 40, openingHandSize: 0 });
      spawn(game, ours);
      const attacker = spawn(game, theirs, B);
      army(game, B, behind);
      toBobsAttack(game);
      return blocked(game, HeuristicBotController, new Map([[attacker, A]]));
    };
    // Five damage is five counters on a 0/1 that no other damage kills.
    expect(block("Darksteel Myr", "Enormous Baloth")).toEqual(["Darksteel Myr→Enormous Baloth"]);
    expect(block("Darksteel Myr", "Phyrexian Juggernaut")).toEqual([]);
    // And one kills a 4/1 that nothing else would.
    const avacyn = { "Avacyn, Angel of Hope": 1 };
    expect(block("Eager Cadet", "Lightning Elemental", avacyn)).toEqual([]);
    expect(block("Glistener Elf", "Lightning Elemental", avacyn)).toEqual(["Glistener Elf→Lightning Elemental"]);
  });
});

describe("what v1 casts first is what it would cast at all", () => {
  /** Alice's bot and board: `hand` in hand, `board` on her side. */
  const seat = (hand: readonly string[], board: Readonly<Record<string, number>>): { game: Game; next: () => string } => {
    const { game } = table({ life: 40, openingHandSize: 0 });
    for (const id of [...game.state.zones.perPlayer[A].hand]) game.debugMove(id, "library");
    army(game, A, board);
    for (const name of hand) toHand(game, name);
    const bot = new HeuristicBotController(A, game.registry);
    const next = (): string => {
      const action = bot.act(game.controllerView(A));
      game.dispatch(action);
      return action.type === "cast-spell" || action.type === "play-land" ? game.state.objects[action.card].cardName : action.type;
    };
    return { game, next };
  };

  it("a payoff waits for the stack as every sorcery-speed spell does", () => {
    const { game, next } = seat(["Beast Whisperer", "Llanowar Elves"], { "Leyline of Anticipation": 1, "Soul Warden": 1, Forest: 5 });
    enter(game, "Grizzly Bears", A, { settle: false });
    game.advanceUntil((s) => s.zones.shared.stack.length > 0 && s.priority.holder === A);
    expect(next()).toBe("pass-priority");
    settle(game);
    expect(next()).toBe("Beast Whisperer");
  });

  it("a payoff doesn't go ahead of the turn's best spell for one that is held", () => {
    // Murder waits for more than a Llanowar Elves, so nothing would follow
    // Young Pyromancer, and Serra Angel's five mana was three.
    const { game, next } = seat(["Young Pyromancer", "Murder", "Serra Angel"], { Swamp: 2, Mountain: 1, Plains: 2 });
    spawn(game, "Llanowar Elves", B);
    expect(next()).toBe("Serra Angel");
  });

  it("a landfall creature that draws our last card isn't cast ahead of the land", () => {
    const { game, next } = seat(["Silvan Reveler", "Forest"], { Forest: 2, Island: 2 });
    for (const id of [...game.state.zones.perPlayer[A].library]) game.debugMove(id, "exile");
    expect(next()).toBe("Forest");
    expect(next()).toBe("pass-priority");
  });
});

it("v1 doesn't trade its life for less: Tree of Redemption, 0/13", () => {
  const { game } = table({ players: 3, life: 40, openingHandSize: 0 });
  spawn(game, "Tree of Redemption");
  const trades = (life: number): boolean => {
    game.state.players[A].life = life;
    return afterLands(game, new HeuristicBotController(A, game.registry)).type === "activate-ability";
  };
  expect(trades(38)).toBe(false);
  expect(trades(4)).toBe(true);
});

it("v1 flips its own Siege and not another player's (rule 310.12b)", () => {
  const sentAt = (owner: PlayerId): string[] => {
    const { game } = table({ players: 3, life: 40, openingHandSize: 0 });
    army(game, A, { "Hill Giant": 2 });
    const siege = spawn(game, "Invasion of Zendikar", owner);
    game.state.objects[siege].counters.defense = 3;
    game.state.objects[siege].protector = C;
    game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
    const sent = new HeuristicBotController(A, game.registry).declareAttackers(game.controllerView(A));
    return sent.map((d) => (d.defender === siege ? "the Siege" : "a player")).sort();
  };
  expect(sentAt(A)).toEqual(["a player", "the Siege"]);
  expect(sentAt(B)).toEqual(["a player", "a player"]);
});

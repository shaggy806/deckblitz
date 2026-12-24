/**
 * What a read of the whole code found on 2026-12-23 in the bots: questions
 * asked in several places, where one of them answers by an older rule.
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import { candidateActions } from "../bot/candidates.js";
import { aimOffer } from "../bot/eval-bot.js";
import { DEFAULT_WEIGHTS } from "../bot/evaluate.js";
import { playerFeatures } from "../bot/features.js";
import { EvalBotController } from "../bot/index.js";
import { HeuristicBotController } from "../controller.js";
import { randomCast } from "../decisions/shared/random-cast.js";
import { effectWorth, forcedLibraryLoss, pendingLibraryLoss } from "../effect-worth.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { damageOnStack, effectSlotDamage } from "../target-polarity.js";
import { A, afterLands, attack, B, C, cast, D, lands, ref, spawn, table, toHand } from "./harness.js";

/** What `bot` declares for Alice as attackers are asked for: `name→defender`,
 * a stack's tokens counted, sorted. */
function attackOf(game: Game, bot: HeuristicBotController): string[] {
  game.advanceUntil((s) => s.awaiting?.kind === "attackers");
  const nameOf = (id: PlayerId | ObjectId): string => game.state.objects[id as ObjectId]?.cardName ?? id;
  return bot
    .declareAttackers(game.controllerView(A))
    .map((d) => `${d.count ?? ""}${nameOf(d.attacker)}→${nameOf(d.defender)}`)
    .sort();
}

/** A Siege of Alice's with `defense` counters that Bob protects. */
function siegeOf(game: Game, name: string, defense: number): ObjectId {
  const siege = spawn(game, name);
  game.state.objects[siege].counters.defense = defense;
  game.state.objects[siege].protector = B;
  return siege;
}

describe("a Siege of ours, blocked for by the opponent who protects it (rule 310.9c)", () => {
  /** Alice at 12 life beside Bob, who has no creature, and two players with a
   * wall up and 18 power tapped: what she sends is not there to block. */
  const board = (): Game => {
    const { game } = table({ players: 4, life: 40, deck: "Forest" });
    game.state.turn.number += 20;
    game.state.players[A].life = 12;
    siegeOf(game, "Invasion of Zendikar", 3);
    for (const player of [C, D]) {
      spawn(game, "Wall of Stone", player);
      for (let i = 0; i < 3; i += 1) spawn(game, "Craw Wurm", player, { tapped: true });
    }
    lands(game, "Forest", 4);
    return game;
  };

  it("is attacked by what finishes it", () => {
    // Our own Giants read as the blockers, each attack at it was one into a
    // creature that kills the attacker, and none was ever played out.
    const game = board();
    for (let i = 0; i < 6; i += 1) spawn(game, "Hill Giant");
    const attack = attackOf(game, new EvalBotController(A, game.registry));
    expect(attack.filter((a) => a.endsWith("→Invasion of Zendikar"))).toEqual(["Hill Giant→Invasion of Zendikar"]);
  });

  it("is attacked by as many tokens as finish it", () => {
    const game = board();
    game.state.objects[spawn(game, "Soldier Token")].stackCount = 10;
    const attack = attackOf(game, new EvalBotController(A, game.registry));
    expect(attack.filter((a) => a.endsWith("→Invasion of Zendikar"))).toEqual(["3Soldier Token→Invasion of Zendikar"]);
  });

  it("is worth a trick on another player's creature that attacks it", () => {
    const { game } = table({ players: 3, life: 40, deck: "Forest" });
    game.state.turn.number += 20;
    const siege = siegeOf(game, "Invasion of Ikoria", 3);
    const bears = spawn(game, "Grizzly Bears", C);
    toHand(game, "Giant Growth");
    lands(game, "Forest", 1);
    game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === C);
    game.dispatch({ type: "declare-attackers", player: C, attackers: [{ attacker: bears, defender: siege }] });
    game.advanceUntil((s) => s.turn.step === "declare-blockers" && s.priority.holder === A && s.awaiting === null);
    const action = new EvalBotController(A, game.registry).act(game.controllerView(A));
    expect(action).toMatchObject({ type: "cast-spell", targets: [{ kind: "object", object: bears }] });
  });

  /** What each bot does as Carol's Grizzly Bears (or `attacker`) attack a Siege
   * of `owner`'s that `protector` protects, with `card` in hand and `n` lands
   * for it. */
  const answer = (
    owner: PlayerId,
    protector: PlayerId,
    card: string,
    land: string,
    n: number,
    attacker = "Grizzly Bears",
  ): { readonly v1: string; readonly v2: string } => {
    const { game } = table({ players: 3, life: 40, deck: "Forest" });
    game.state.turn.number += 20;
    const siege = spawn(game, "Invasion of Ikoria", owner);
    game.state.objects[siege].counters.defense = 6;
    game.state.objects[siege].protector = protector;
    const attacking = spawn(game, attacker, C);
    toHand(game, card);
    lands(game, land, n);
    game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === C);
    game.dispatch({ type: "declare-attackers", player: C, attackers: [{ attacker: attacking, defender: siege }] });
    game.advanceUntil((s) => s.turn.step === "declare-attackers" && s.priority.holder === A && s.awaiting === null);
    const view = game.controllerView(A);
    return {
      v1: new HeuristicBotController(A, game.registry).act(view).type,
      v2: new EvalBotController(A, game.registry).act(view).type,
    };
  };

  it("is nothing of ours to defend: another player's attack at it finishes it for us", () => {
    expect(answer(A, B, "Lightning Bolt", "Mountain", 1)).toEqual({ v1: "pass-priority", v2: "pass-priority" });
    expect(answer(A, B, "Ambush Viper", "Forest", 2).v2).toBe("pass-priority");
    expect(answer(A, B, "Teferi's Protection", "Plains", 3).v1).toBe("pass-priority");
    expect(answer(A, B, "Fog", "Forest", 1, "Worldspine Wurm").v1).toBe("pass-priority");
  });

  it("of another player's is, where we protect it", () => {
    expect(answer(C, A, "Lightning Bolt", "Mountain", 1)).toEqual({ v1: "cast-spell", v2: "cast-spell" });
    expect(answer(C, A, "Ambush Viper", "Forest", 2).v2).toBe("cast-spell");
    // Our permanents gone for the turn would leave it with nobody to block for it.
    expect(answer(C, A, "Teferi's Protection", "Plains", 3).v1).toBe("pass-priority");
  });
});

describe("whether damage kills a creature, asked by v1 of every attack and block", () => {
  /** What v1 sends at Bob, on 40 unless `life` says otherwise. */
  const sent = (setup: (game: Game) => void, life = 40): string[] => {
    const { game } = table({ life: 40 });
    game.state.players[B].life = life;
    setup(game);
    return attackOf(game, new HeuristicBotController(A, game.registry));
  };
  const avacynBehind = (game: Game, player: PlayerId): ObjectId => spawn(game, "Avacyn, Angel of Hope", player, { tapped: true });

  it.each([
    ["is indestructible (rule 702.12b)", "Ulamog, the Ceaseless Hunger", "Typhoid Rats"],
    ["has shadow (702.28b)", "Dauthi Voidwalker", "Grizzly Bears"],
    ["has protection from the blocker's color (702.16f)", "Silver Knight", "Hill Giant"],
    ["walks past the defender's Swamp (702.14c)", "Bog Wraith", "Craw Wurm"],
    ["kills the blocker before it deals damage (510.4)", "Youthful Knight", "Grizzly Bears"],
  ])("one that %s goes: %s at a %s", (_why, attacker, blocker) => {
    const attack = sent((game) => {
      spawn(game, attacker);
      spawn(game, blocker, B);
      spawn(game, "Swamp", B);
    });
    expect(attack).toEqual([`${attacker}→bob`]);
  });

  it("an indestructible one still dies to infect's -1/-1 counters", () => {
    const attack = sent((game) => {
      spawn(game, "Darksteel Colossus");
      spawn(game, "Blightsteel Colossus", B);
    });
    expect(attack).toEqual([]);
  });

  it("a double striker's two hits kill what one doesn't (702.4b)", () => {
    const attack = sent((game) => {
      spawn(game, "Craw Wurm");
      spawn(game, "Mirran Crusader", B);
    });
    expect(attack).toEqual([]);
  });

  it("one shielded from the next 1 damage alone stays home (615.7)", () => {
    const attack = sent((game) => {
      const bears = spawn(game, "Grizzly Bears");
      spawn(game, "Craw Wurm", B);
      game.debugApplyEffect(A, { kind: "prevent-damage", target: 0, amount: 1 }, [ref(bears)]);
    });
    expect(attack).toEqual([]);
  });

  it("two indestructible blockers kill a 6/6 for nothing, and are put in front of it", () => {
    const giants = (game: Game, player: PlayerId): void => {
      for (let i = 0; i < 2; i += 1) spawn(game, "Hill Giant", player);
    };
    const attack = (lasting: boolean): string[] =>
      sent((game) => {
        spawn(game, "Colossal Dreadmaw");
        giants(game, B);
        if (lasting) avacynBehind(game, B);
      });
    expect(attack(false)).toEqual(["Colossal Dreadmaw→bob"]);
    expect(attack(true)).toEqual([]);

    const blocks = (lasting: boolean): number => {
      const { game } = table({ life: 40 });
      giants(game, A);
      const dreadmaw = spawn(game, "Colossal Dreadmaw", B);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === B);
      if (lasting) avacynBehind(game, A);
      game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: dreadmaw, defender: A }] });
      game.advanceUntil((s) => s.awaiting?.kind === "blockers");
      return new HeuristicBotController(A, game.registry).declareBlockers(game.controllerView(A)).length;
    };
    expect(blocks(false)).toBe(0);
    expect(blocks(true)).toBe(2);
  });

  it("infect kills by ten poison counters, whatever the life (702.90b, 704.5c)", () => {
    const elves = (n: number, life: number): number =>
      sent((game) => {
        for (let i = 0; i < n; i += 1) spawn(game, "Glistener Elf");
        for (let i = 0; i < 2; i += 1) spawn(game, "Grizzly Bears", B);
      }, life).length;
    // Two are blocked: eight get through, no kill on 8 life, and ten are one on 40.
    expect(elves(10, 8)).toBe(0);
    expect(elves(12, 40)).toBe(12);
  });

  it("Blasphemous Act leaves the creatures our Avacyn stands by", () => {
    const board = (lasting: boolean): Game => {
      const { game } = table({ life: 40, openingHandSize: 0 });
      if (lasting) spawn(game, "Avacyn, Angel of Hope");
      for (let i = 0; i < 3; i += 1) spawn(game, "Hill Giant");
      for (let i = 0; i < 6; i += 1) spawn(game, "Grizzly Bears", B);
      lands(game, "Mountain", 9);
      toHand(game, "Blasphemous Act");
      return game;
    };
    const worth = (game: Game): number =>
      effectWorth(
        { kind: "damage-all", amount: 13, filter: { type: "creature" } },
        { state: game.state, me: A, controller: A, targets: [], cards: game.registry },
      );
    expect(worth(board(true))).toBeGreaterThan(worth(board(false)));
    const act = (game: Game): string => afterLands(game, new HeuristicBotController(A, game.registry)).type;
    expect(act(board(false))).toBe("pass-priority");
    expect(act(board(true))).toBe("cast-spell");
  });

  it("a Fog Bank dies to Chandra Nalaar's two damage: its shield is against combat's", () => {
    const { game } = table({ life: 40 });
    const chandra = spawn(game, "Chandra Nalaar");
    game.state.objects[chandra].counters.loyalty = 6;
    const bank = spawn(game, "Fog Bank", B);
    // Read as proof against any, it took all the X there was: five of her six.
    const action = afterLands(game, new HeuristicBotController(A, game.registry));
    expect(action).toMatchObject({ type: "activate-ability", source: chandra, xValue: 2, targets: [{ kind: "object", object: bank }] });
  });

  describe("a shield paid for in its own counters saves it from no more than it has", () => {
    /** Alice's `name` with `counters` +1/+1 counters, or as printed. */
    const shielded = (game: Game, name: string, counters: number): ObjectId => {
      const id = spawn(game, name);
      if (counters > 0) game.state.objects[id].counters["+1/+1"] = counters;
      return id;
    };

    it.each([
      ["Protean Hydra", 5, "Craw Wurm", "loses five of five counters"],
      ["Sekki, Seasons' Guide", 8, "Worldspine Wurm", "loses eight of eight"],
      ["Phyrexian Hydra", 0, "Worldspine Wurm", "gets fifteen -1/-1 counters"],
      ["Phantom Centaur", 1, "Craw Wurm", "loses its last"],
      ["Unbreathing Horde", 1, "Hill Giant", "loses its last"],
    ])("%s with %i stays home from a %s: it %s", (name, counters, blocker) => {
      const attack = sent((game) => {
        shielded(game, name, counters);
        spawn(game, blocker, B);
      });
      expect(attack).toEqual([]);
    });

    it("a Phantom goes while it has another counter to lose: one a combat, however many block", () => {
      const attack = sent((game) => {
        shielded(game, "Phantom Centaur", 3);
        for (let i = 0; i < 3; i += 1) spawn(game, "Craw Wurm", B);
      });
      expect(attack).toEqual(["Phantom Centaur→bob"]);
    });

    it("Blasphemous Act takes our Hydras, and waits", () => {
      const act = (counters: number): string => {
        const { game } = table({ life: 40, openingHandSize: 0 });
        for (let i = 0; i < 3; i += 1) shielded(game, "Protean Hydra", counters);
        for (let i = 0; i < 6; i += 1) spawn(game, "Grizzly Bears", B);
        lands(game, "Mountain", 9);
        toHand(game, "Blasphemous Act");
        return afterLands(game, new HeuristicBotController(A, game.registry)).type;
      };
      expect(act(3)).toBe("pass-priority");
      expect(act(14)).toBe("cast-spell");
    });
  });

  it("one that can't kill an attacker or live through it holds nothing off", () => {
    const holding = (attacker: string): number => {
      const { game } = table({ life: 40 });
      spawn(game, "Typhoid Rats");
      spawn(game, attacker, B);
      return playerFeatures(game.state, game.registry, A, true, DEFAULT_WEIGHTS.landCap).untappedCreatures;
    };
    expect(holding("Craw Wurm")).toBe(1);
    expect(holding("Ulamog, the Ceaseless Hunger")).toBe(0);
  });
});

describe("an attack called a kill is one however they block", () => {
  /** What each bot sends of `mine` at Bob, on 40 life with `theirs` untapped
   * ("40 Soldier Token" is one stack) unless `bob` says otherwise; `taken` is
   * what the first of them, Alice's commander, has dealt him, and `tapped`
   * what else he has. */
  const sent = (
    mine: readonly string[],
    theirs: readonly string[],
    bob: { readonly life?: number; readonly poison?: number; readonly taken?: number; readonly tapped?: string },
  ): { readonly v1: string[]; readonly v2: string[] } => {
    const { game } = table({ life: 40 });
    game.state.turn.number += 20;
    const { players, objects } = game.state;
    const put = (named: string, player: PlayerId): ObjectId => {
      const [, tokens, name] = /^(?:(\d+) )?(.+)$/.exec(named)!;
      const id = spawn(game, name, player);
      if (tokens !== undefined) objects[id].stackCount = Number(tokens);
      return id;
    };
    const [first] = mine.map((name) => put(name, A));
    players[B].life = bob.life ?? 40;
    players[B].counters.poison = bob.poison ?? 0;
    if (bob.taken !== undefined) {
      objects[first].isCommander = true;
      players[B].commanderDamageTaken[first] = bob.taken;
    }
    for (const name of theirs) put(name, B);
    if (bob.tapped !== undefined) spawn(game, bob.tapped, B, { tapped: true });
    // Each is worked out as it's first looked at: v2's search over eighty
    // tokens takes five seconds, thirty on GitHub, and most tests ask v1 alone.
    const known: { v1?: string[]; v2?: string[] } = {};
    return {
      get v1() {
        return (known.v1 ??= attackOf(game, new HeuristicBotController(A, game.registry)));
      },
      get v2() {
        return (known.v2 ??= attackOf(game, new EvalBotController(A, game.registry)));
      },
    };
  };
  const all = (team: readonly string[]): string[] => team.map((name) => `${name}→bob`).sort();

  it("by a commander two short of 21, whom their one blocker goes in front of (rule 903.10a)", () => {
    // The blocks that keep the most life put the Giant in front of the Wurm.
    // Isamaru's two were the kill, and it died to the Giant.
    const team = ["Isamaru, Hound of Konda", "Craw Wurm", "Llanowar Elves"];
    expect(sent(team, ["Hill Giant"], { taken: 19 })).toEqual({ v1: ["Craw Wurm→bob"], v2: ["Craw Wurm→bob"] });
    expect(sent(team, [], { taken: 19 })).toEqual({ v1: all(team), v2: all(team) });
  });

  it("by a commander with trample, whom two hold to less than it needs (702.19b)", () => {
    const team = ["Colossal Dreadmaw", "Craw Wurm", "Llanowar Elves"];
    const held = sent(team, ["Grizzly Bears", "Grizzly Bears"], { taken: 17 });
    for (const attack of [held.v1, held.v2]) expect(attack).not.toContain("Llanowar Elves→bob");
    expect(sent(team, ["Grizzly Bears"], { taken: 17 })).toEqual({ v1: all(team), v2: all(team) });
  });

  it("by the tenth poison counter of a toxic trampler, whom two hold off altogether (702.164c)", () => {
    const team = ["Contaminant Grafter", "Grizzly Bears", "Llanowar Elves"];
    expect(sent(team, ["Serra Angel", "Hill Giant"], { poison: 9 }).v1).toEqual([]);
    expect(sent(team, ["Hill Giant"], { poison: 9 }).v1).toEqual(all(team));
  });

  it("on life, with a chump in front of what it stops and not of a trampler", () => {
    const team = ["Colossal Dreadmaw", "Craw Wurm", "Llanowar Elves"];
    const held = sent(team, ["Llanowar Elves"], { life: 11 });
    for (const attack of [held.v1, held.v2]) expect(attack).not.toContain("Llanowar Elves→bob");
    expect(sent(team, ["Llanowar Elves"], { life: 7 }).v1).toEqual(all(team));
  });

  it("on no damage to a player whose life can't change or who can't lose, but for a commander's 21", () => {
    const team = ["Isamaru, Hound of Konda", "Craw Wurm", "Llanowar Elves"];
    const { v1, v2 } = sent(team, ["Hill Giant"], { life: 2, tapped: "Platinum Emperion" });
    for (const attack of [v1, v2]) expect(attack).not.toContain("Llanowar Elves→bob");
    expect(sent(team, [], { taken: 19, tapped: "Platinum Emperion" }).v1).toEqual(all(team));
    expect(sent(team, ["Hill Giant"], { life: 2, tapped: "Platinum Angel" }).v1).toEqual(["Craw Wurm→bob"]);
  });

  it.each([
    ["Phyrexian Unlife", "has him play on at 0 life"],
    ["Worship", "stops the damage at 1"],
    ["Solitary Confinement", "prevents it"],
    ["Energy Field", "prevents what we deal"],
    ["Empyrial Archangel", "is dealt it instead (614.9)"],
  ])("nor to one whose %s %s", (tapped) => {
    const team = ["Craw Wurm", "Llanowar Elves"];
    expect(sent(team, ["Hill Giant"], { life: 1, tapped }).v1).not.toContain("Llanowar Elves→bob");
    expect(sent(team, ["Hill Giant"], { life: 1, tapped: "Pariah's Shield" }).v1).toEqual(all(team));
  });

  it("on no board v2 plays out and sees them live through", () => {
    // Urza's Armor prevents 1 from each of ten Soldiers, and three Wurms are
    // coming at a player on 10 without them home.
    const { game } = table({ life: 10 });
    game.state.turn.number += 20;
    game.state.players[B].life = 8;
    game.state.objects[spawn(game, "Soldier Token")].stackCount = 10;
    spawn(game, "Urza's Armor", B);
    for (let i = 0; i < 3; i += 1) spawn(game, "Craw Wurm", B, { tapped: true });
    expect(attackOf(game, new EvalBotController(A, game.registry))).toEqual([]);
  });

  it("over a first striker, who kills a trampler before its damage (510.4), and with a lifelinker's gain", () => {
    expect(sent(["Ghalta, Primal Hunger", "Llanowar Elves"], ["Glissa Sunslayer"], { life: 5 })).toEqual({ v1: [], v2: [] });
    // Doran has a Vampire Nighthawk, a 2/3, deal and gain three.
    const giants = ["Hill Giant", "Hill Giant", "Hill Giant"];
    expect(sent(giants, ["Vampire Nighthawk"], { life: 4, tapped: "Doran, the Siege Tower" }).v1).toEqual([]);
    expect(sent(giants, ["Vampire Nighthawk"], { life: 3, tapped: "Doran, the Siege Tower" }).v1).toEqual(all(giants));
  });

  it("where one blocker holds two kinds of damage at once, and only in front of the right creature", () => {
    // In front of the Rex, Glissa leaves nine poison counters and 4 life; against
    // poison alone she goes in front of the Juggernaut, which gives the most.
    const team = ["Skithiryx, the Blight Dragon", "Phyrexian Juggernaut", "Tyrranax Rex", "Llanowar Elves"];
    expect(sent(team, ["Glissa Sunslayer"], { life: 5 }).v1).not.toContain("Llanowar Elves→bob");
    expect(sent(team, ["Glissa Sunslayer"], { life: 5, poison: 1 }).v1).toEqual(all(team));
  });

  it("with every attacker a creature can block blocked by it (509.1a), and every token of a stack", () => {
    expect(sent(["12 Soldier Token"], ["Hill Giant"], { life: 11 }).v1).toEqual(["Soldier Token→bob"]);
    expect(sent(["12 Soldier Token"], ["Palace Guard"], { life: 11 }).v1).toEqual([]);
    const army = ["40 Soldier Token", "40 Goblin Token"];
    expect(sent(army, ["80 Soldier Token"], { life: 5 }).v1).toEqual([]);
    expect(sent(army, ["75 Soldier Token"], { life: 5 }).v1).toEqual(["Goblin Token→bob", "Soldier Token→bob"]);
  });

  it("by what they can't block (509.1b)", () => {
    const team = ["Steel Leaf Champion", "Llanowar Elves"];
    expect(sent(team, ["Grizzly Bears"], { life: 5 })).toEqual({ v1: all(team), v2: all(team) });
    expect(sent(team, ["Hill Giant"], { life: 5 }).v1).toEqual(["Steel Leaf Champion→bob"]);
  });

  it("which Thorn Elemental, blocked, deals him and not the blocker (510.1c)", () => {
    // Seven of the eight: by itself it isn't the kill, and it killed the Giant.
    const { game, a, b } = table({ life: 8 });
    const elemental = spawn(game, "Thorn Elemental");
    const elves = spawn(game, "Llanowar Elves");
    const giant = spawn(game, "Hill Giant", B);
    const bot = new HeuristicBotController(A, game.registry);
    a.assignCombatDamageFn = (view, asked) => bot.assignCombatDamage(view, asked);
    b.declareBlockersFn = () => [{ blocker: giant, attacker: elemental }];
    attack(game, a, [elemental, elves]);
    expect(game.state.players[B].hasLost).toBe(true);
  });
});

describe("an effect of which only one half happens", () => {
  /** Alice with Galvanic Blast (2 damage, or 4 instead with three artifacts)
   * and Bob's creatures: whom it is aimed at first. */
  const aimedAt = (artifacts: number, theirs: readonly string[]): string => {
    const { game } = table({ life: 40 });
    lands(game, "Mountain", 1);
    for (let i = 0; i < artifacts; i += 1) spawn(game, "Ornithopter");
    for (const name of theirs) spawn(game, name, B);
    const blast = toHand(game, "Galvanic Blast");
    const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === blast);
    const aimed = aimOffer(game.state, game.registry, A, offer!);
    const first = aimed.kind === "cast-spell" ? aimed.targetOptions[0][0] : undefined;
    return first?.kind === "object" ? game.state.objects[first.object].cardName : String(first?.player);
  };

  it("deals the one, and the one the board says where it can say", () => {
    // Read as 6, four and two, it killed a 5/5.
    expect(aimedAt(0, ["Shivan Dragon", "Grizzly Bears"])).toBe("Grizzly Bears");
    expect(aimedAt(3, ["Shivan Dragon", "Air Elemental"])).toBe("Air Elemental");
  });

  it("is on its way as the one too", () => {
    const { game } = table({ life: 40 });
    lands(game, "Mountain", 1);
    const dragon = spawn(game, "Shivan Dragon", B);
    cast(game, toHand(game, "Galvanic Blast"), { targets: [ref(dragon)], settle: false });
    expect(damageOnStack(game.state, game.registry).get(dragon)).toBe(2);
  });

  it("takes the larger number of cards, not both", () => {
    const { game } = table();
    // Draw two, or three instead if a land entered this turn.
    expect(forcedLibraryLoss(game.registry.get("Mysteries of the Deep").effect)).toBe(3);
  });
});

describe("a stack of tokens, counted by the bots", () => {
  it("is each Dragon of it to Scourge of Valkas", () => {
    const { game } = table();
    const scourge = spawn(game, "Scourge of Valkas");
    game.state.objects[spawn(game, "Dragon Token")].stackCount = 5;
    const board = { state: game.state, registry: game.registry, you: A };
    expect(effectSlotDamage(game.registry.get("Scourge of Valkas").triggered[0].effect, 0, board, scourge)).toEqual([6]);
    // "That player controls" turns on who it is aimed at: not our own lands.
    lands(game, "Command Tower", 6);
    expect(effectSlotDamage(game.registry.get("Anathemancer").triggered[0].effect, 0, board, scourge)).toEqual([]);
  });

  it("draws for each of its identical triggers", () => {
    const { game } = table({ life: 40 });
    const arena = spawn(game, "Phyrexian Arena");
    Object.assign(game.state.objects[arena], { isToken: true, stackCount: 3 });
    game.advanceUntil((s) => s.turn.number === 3 && s.zones.shared.stack.length > 0);
    expect(game.state.zones.shared.stack).toHaveLength(1);
    expect(pendingLibraryLoss(game.state, game.registry, A)).toBe(3);
  });
});

describe("which way a spell is cast, said back by every driver", () => {
  type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;
  const offersOf = (game: Game, card: ObjectId): CastOffer[] =>
    game.legalActions(A).filter((o): o is CastOffer => o.kind === "cast-spell" && o.card === card);
  /** `offer` as the bots' search casts it, and as the fuzzer's `cast-now` does. */
  const castsOf = (offer: CastOffer) => [
    ...candidateActions(offer, A),
    randomCast(offer, A, { random: () => 0, pickIndex: () => 0, pickTargets: (options) => options.map((slot) => slot[0] ?? null) })!,
  ];

  it("sneak returns the creature the offer names, not the oldest attacker (rule 702.190a)", () => {
    const { game } = table({ life: 40 });
    game.state.turn.number += 20;
    lands(game, "Mountain", 3);
    const [dragon, cadet] = [spawn(game, "Shivan Dragon"), spawn(game, "Eager Cadet")];
    const raphael = toHand(game, "Raphael, the Nightwatcher");
    game.advanceUntil((s) => s.awaiting?.kind === "attackers");
    game.dispatch({ type: "declare-attackers", player: A, attackers: [dragon, cadet].map((attacker) => ({ attacker, defender: B })) });
    game.advanceUntil((s) => s.turn.step === "declare-blockers" && s.priority.holder === A && s.awaiting === null);
    const offers = offersOf(game, raphael);
    expect(offers.map((offer) => castsOf(offer).map((cast) => cast.type === "cast-spell" && cast.sneakReturn))).toEqual([
      [dragon, dragon],
      [cadet, cadet],
    ]);
    // The search weighed one cast twice, the Dragon going back, and made neither;
    // v1 took the first offer.
    for (const bot of [new EvalBotController(A, game.registry), new HeuristicBotController(A, game.registry)]) {
      expect(bot.act(game.controllerView(A))).toMatchObject({ type: "cast-spell", card: raphael, sneakReturn: cadet });
    }
  });

  it.each(["Fatal Lore", "Misfortune", "Library of Lat-Nam", "Evangelize", "Volcanic Offering"])(
    "%s names the opponent who chooses, or is refused (rules 601.2c, 700.2e)",
    (name) => {
      const { game } = table({ players: 3, life: 40 });
      for (const land of ["Plains", "Island", "Swamp", "Mountain", "Forest"]) lands(game, land, 3);
      for (const player of [B, C]) for (const theirs of ["Hill Giant", "Craw Wurm", "Command Tower"]) spawn(game, theirs, player);
      const casts = offersOf(game, toHand(game, name)).flatMap(castsOf);
      expect(casts.length).toBeGreaterThan(0);
      expect(casts.map((cast) => game.canDispatch(cast)).filter((why) => why !== null)).toEqual([]);
    },
  );

  it("a spliced spell names its spliced cards (rule 702.47)", () => {
    const { game } = table();
    lands(game, "Island", 1);
    lands(game, "Mountain", 2);
    const ray = toHand(game, "Glacial Ray");
    const spliced = offersOf(game, toHand(game, "Reach Through Mists")).filter((offer) => offer.splice !== undefined);
    expect(spliced).toHaveLength(1);
    for (const cast of castsOf(spliced[0])) {
      expect(cast).toMatchObject({ splice: [ray] });
      expect(game.canDispatch(cast)).toBeNull();
    }
  });
});

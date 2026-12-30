/**
 * What the quick bot pays with has a price. It is v2's stand-in for every
 * player in its look-aheads, and v2's own pick when a search runs out of time.
 * Three that had none, or a flat one, came up as cards that lost their own
 * player the game (`bot:strength`, 2026-12-29): a hand thrown away (One with
 * Nothing, cast with six cards in it), several permanents sacrificed at once
 * (Mondrak, Glory Dominus), and a good creature given for a small one (Goblin
 * Bombardment). And the next day's (2026-12-30): a wash taken for a gain
 * (Sylvan Safekeeper's land for a shroud), life paid for a Phyrexian pip, an
 * attack called off for the untap, "if they don't, …" never read, and cards
 * discarded and creatures tapped for a cost, both free.
 */
import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { invalidateComputedCache } from "../characteristics.js";
import { HeuristicBotController, ScriptedController } from "../controller.js";
import { effectWorth } from "../effect-worth.js";
import { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, cast, lands, ref, registryOf, spawn, table, toHand } from "./harness.js";

/** `player`'s hand emptied into the library, and `count` Craw Wurms dealt to it. */
function holding(game: Game, player: PlayerId, count: number): void {
  const zones = game.state.zones.perPlayer[player];
  for (const id of zones.hand) game.state.objects[id]!.zone = "library";
  zones.library.push(...zones.hand);
  zones.hand = [];
  for (let i = 0; i < count; i += 1) toHand(game, "Craw Wurm", player);
}

/** Alice's main phase, `mana` Swamps or Mountains to cast `spell` with, and so many other cards in each hand. */
function board(spell: string, land: string, mana: number, { mine, theirs }: { mine: number; theirs: number }): { game: Game; card: ObjectId } {
  const { game } = table({ life: 40 });
  holding(game, A, mine);
  holding(game, B, theirs);
  lands(game, land, mana);
  const card = toHand(game, spell);
  invalidateComputedCache();
  return { game, card };
}

/** What happens in the rest of the turn with Alice played by the quick bot. */
function played(game: Game): Game["events"] {
  const registry = registryOf(game);
  const after = Game.fromSnapshot(game.snapshot(), {
    registry,
    controllers: { [A]: new HeuristicBotController(A, registry), [B]: new ScriptedController(B) },
  });
  const before = after.events.length;
  after.advanceUntil((s) => s.turn.number > game.state.turn.number);
  return after.events.slice(before);
}

/** Whether Alice's quick bot casts `card` in the turn that follows. */
const casts = ({ game, card }: { game: Game; card: ObjectId }): boolean =>
  played(game).some((e) => e.type === "spell-cast" && e.object === card);

/** How many permanents it sacrifices in the turn, with these on each side. */
function sacrifices(mine: readonly string[], theirs: readonly string[], { mana = 0, life = 40 } = {}): number {
  const { game } = table({ life: 40 });
  holding(game, A, 0);
  holding(game, B, 0);
  lands(game, "Plains", mana);
  for (const name of mine) game.state.objects[spawn(game, name, A)]!.isToken = name.endsWith("Token");
  for (const name of theirs) spawn(game, name, B);
  game.state.players[B]!.life = life;
  invalidateComputedCache();
  return played(game).filter((e) => e.type === "permanent-sacrificed" && e.player === A).length;
}

it("Everflowing Chalice waits for the mana to kick it", () => {
  const chalice = (mana: number): boolean => casts(board("Everflowing Chalice", "Wastes", mana, { mine: 0, theirs: 0 }));
  expect(chalice(1)).toBe(false);
  expect(chalice(2)).toBe(true);
});

it("two cards that return each other to hand are cast a few times, not for ever", () => {
  const { game } = table({ life: 40 });
  holding(game, A, 0);
  holding(game, B, 0);
  spawn(game, "Tidespout Tyrant", A, { sick: true });
  spawn(game, "Mana Vault", A);
  toHand(game, "Basalt Monolith");
  invalidateComputedCache();
  const casts = played(game).filter((e) => e.type === "spell-cast").length;
  expect(casts).toBeGreaterThan(2);
  expect(casts).toBeLessThan(10);
});

describe("what a hand thrown away costs", () => {
  it("keeps One with Nothing back, whatever is in hand", () => {
    expect(casts(board("One with Nothing", "Swamp", 1, { mine: 5, theirs: 4 }))).toBe(false);
    expect(casts(board("One with Nothing", "Swamp", 1, { mine: 1, theirs: 4 }))).toBe(false);
  });

  it("keeps Doomsday back: five cards of a library, for a win it has no plan for", () => {
    expect(casts(board("Doomsday", "Swamp", 3, { mine: 2, theirs: 4 }))).toBe(false);
  });

  it("casts a wheel when the others lose the cards, not when we do", () => {
    expect(casts(board("Wheel of Fortune", "Mountain", 3, { mine: 0, theirs: 6 }))).toBe(true);
    expect(casts(board("Wheel of Fortune", "Mountain", 3, { mine: 6, theirs: 0 }))).toBe(false);
  });

  it("counts a hand of its own as it is, and half of one it can't see where only some cards go", () => {
    const { game } = board("Craw Wurm", "Swamp", 1, { mine: 3, theirs: 4 });
    toHand(game, "Swamp");
    invalidateComputedCache();
    const worth = (effect: Parameters<typeof effectWorth>[0]): number =>
      effectWorth(effect, { state: game.state, me: A, controller: A, targets: [], cards: registryOf(game) });
    const creatures = { types: ["creature"] } as const;

    // Four Wurms and a Swamp in ours, four cards in theirs, two points a card.
    expect(worth({ kind: "discard-hand", who: "you" })).toBe(-10);
    expect(worth({ kind: "discard-hand", who: "you", filter: creatures })).toBe(-8);
    expect(worth({ kind: "discard-hand", who: "each-opponent" })).toBe(8);
    expect(worth({ kind: "discard-hand", who: "each-opponent", filter: creatures })).toBe(4);
  });
});

describe("what a permanent sacrificed costs", () => {
  it("gives a small creature for a better one, not a good one for a small one", () => {
    expect(sacrifices(["Goblin Bombardment", "Llanowar Elves"], ["Dark Confidant"])).toBe(1);
    expect(sacrifices(["Goblin Bombardment", "Oracle of Mul Daya"], ["Norin the Wary"])).toBe(0);
  });

  it("gives no creature for a point of damage, and all of them for the player", () => {
    const three = ["Goblin Bombardment", "Llanowar Elves", "Grizzly Bears", "Hill Giant"];
    expect(sacrifices(three, ["Craw Wurm"], { life: 40 })).toBe(0);
    expect(sacrifices(three, ["Craw Wurm"], { life: 3 })).toBe(3);
  });

  it("counts each of several", () => {
    // An indestructible counter for two creatures, which the ability said was free.
    expect(sacrifices(["Mondrak, Glory Dominus", "Grizzly Bears", "Grizzly Bears"], [], { mana: 3 })).toBe(0);
    // Two Foods for a card are still worth it.
    expect(sacrifices(["Savvy Hunter", "Food Token", "Food Token"], [])).toBe(2);
  });

  it("counts each of an X of them", () => {
    // A Squirrel token for a creature its size, and not Chatterfang himself, nor
    // three of them for one of three toughness.
    expect(sacrifices(["Swamp", "Chatterfang, Squirrel General", "Squirrel Token"], ["Llanowar Elves"])).toBe(1);
    expect(sacrifices(["Swamp", "Chatterfang, Squirrel General"], ["Llanowar Elves"])).toBe(0);
    expect(sacrifices(["Swamp", "Chatterfang, Squirrel General", "Squirrel Token", "Squirrel Token", "Squirrel Token"], ["Centaur Courser"])).toBe(0);
  });

  it("gives up all of them where that finishes a player", () => {
    const eleven = ["Bolas's Citadel", ...Array.from({ length: 10 }, () => "Grizzly Bears")];
    expect(sacrifices(eleven, ["Craw Wurm"], { life: 40 })).toBe(0);
    expect(sacrifices(eleven, ["Craw Wurm"], { life: 10 })).toBe(10);
  });
});

describe("what a spell's cost sacrifices", () => {
  /** Whether Alice's quick bot casts `spell` this turn off `mana` lands with `mine` out, against a Serra Angel of Bob's. */
  const given = (spell: string, land: string, mana: number, mine: string): boolean => {
    const { game, card } = board(spell, land, mana, { mine: 0, theirs: 0 });
    spawn(game, mine, A);
    spawn(game, "Serra Angel", B);
    invalidateComputedCache();
    return casts({ game, card });
  };

  it("is a creature worth less than the spell", () => {
    expect(given("Village Rites", "Swamp", 1, "Koma, Cosmos Serpent")).toBe(false);
    expect(given("Village Rites", "Swamp", 1, "Grizzly Bears")).toBe(true);
    expect(given("Infernal Plunge", "Mountain", 1, "Serra Angel")).toBe(false);
    expect(given("Bone Splinters", "Swamp", 1, "Llanowar Elves")).toBe(true);
    // Six cards for a 6/4.
    expect(given("Life's Legacy", "Forest", 2, "Craw Wurm")).toBe(true);
  });
});

describe("what turns something aside, with nothing to turn aside", () => {
  /** Alice's board, a spell of Bob's on the stack (Murder at one of hers by name, or a Lightning Bolt at her), and what her quick bot does. */
  const answer = (mine: readonly string[], at: string | null): { type: string; source?: ObjectId; ids: Map<string, ObjectId> } => {
    const { game } = table({ life: 40 });
    holding(game, A, 0);
    const ids = new Map(mine.map((name) => [name, spawn(game, name, A)]));
    lands(game, "Island", 2);
    lands(game, at === null ? "Mountain" : "Swamp", 3, B);
    const spell = toHand(game, at === null ? "Lightning Bolt" : "Murder", B);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, spell, { player: B, targets: [at === null ? { kind: "player", player: A } : ref(ids.get(at)!)], settle: false });
    game.dispatch({ type: "pass-priority", player: B });
    invalidateComputedCache();
    return { ...new HeuristicBotController(A, registryOf(game)).act(game.controllerView(A)), ids };
  };

  it("keeps Sylvan Safekeeper's lands, but for a creature a spell is aimed at", () => {
    expect(sacrifices(["Sylvan Safekeeper", "Craw Wurm"], [], { mana: 5 })).toBe(0);
    expect(answer(["Sylvan Safekeeper", "Serra Angel"], null).type).toBe("pass-priority");
    const saved = answer(["Sylvan Safekeeper", "Serra Angel"], "Serra Angel");
    expect(saved).toMatchObject({ type: "activate-ability", source: saved.ids.get("Sylvan Safekeeper") });
  });

  it("sends a spell to Spellskite from something better, and no other", () => {
    expect(answer(["Spellskite", "Serra Angel"], null).type).toBe("pass-priority");
    expect(answer(["Spellskite", "Serra Angel"], "Spellskite").type).toBe("pass-priority");
    const sent = answer(["Spellskite", "Serra Angel"], "Serra Angel");
    expect(sent).toMatchObject({ type: "activate-ability", source: sent.ids.get("Spellskite") });
  });
});

describe("what a turn's use of a permanent costs", () => {
  /** The board after the rest of Alice's turn, played by her quick bot. */
  const after = (mine: readonly string[], land: string): Game["state"] => {
    const { game } = table({ life: 40 });
    holding(game, A, 0);
    holding(game, B, 0);
    lands(game, land, 1);
    for (const name of mine) game.state.objects[spawn(game, name, A)]!.summoningSick = false;
    invalidateComputedCache();
    const registry = registryOf(game);
    const on = Game.fromSnapshot(game.snapshot(), { registry, controllers: { [A]: new HeuristicBotController(A, registry), [B]: new ScriptedController(B) } });
    on.advanceUntil((s) => s.turn.number > game.state.turn.number);
    return on.state;
  };

  it("pays no life for Skrelv, Defector Mite's Phyrexian mana, nor two for a surveil", () => {
    expect(after(["Skrelv, Defector Mite", "Craw Wurm"], "Forest").players[A]!.life).toBe(40);
    expect(after(["Doom Whisperer"], "Forest").players[A]!.life).toBe(40);
  });

  it("attacks with Reconnaissance out, and untaps the attacker once it has hit", () => {
    const state = after(["Reconnaissance", "Craw Wurm"], "Forest");
    expect(state.players[B]!.life).toBe(34);
    expect(Object.values(state.objects).find((o) => o.cardName === "Craw Wurm" && o.zone === "battlefield")).toMatchObject({ tapped: false });
  });
});

describe("what a no brings (`each-player-may`'s \"if they don't\")", () => {
  it("taps what enters rather than give Charismatic Conqueror a Vampire", () => {
    const { game } = table({ life: 40 });
    holding(game, A, 0);
    holding(game, B, 0);
    spawn(game, "Charismatic Conqueror", B);
    lands(game, "Forest", 2);
    const bears = toHand(game, "Grizzly Bears");
    invalidateComputedCache();
    const events = played(game);
    expect(events.some((e) => e.type === "spell-cast" && e.object === bears)).toBe(true);
    expect(events.some((e) => e.type === "permanent-tapped" && e.object === bears)).toBe(true);
    expect(events.filter((e) => e.type === "permanent-entered-battlefield")).toHaveLength(1);
  });
});

describe("what a cost discards or taps", () => {
  /** Alice's turn with `mine` out and ready, `held` Craw Wurms in hand and `forests` lands: Bob's life after it, and its events. */
  const turn = (mine: readonly string[], { held = 0, forests = 1 } = {}): { life: number; events: Game["events"] } => {
    const { game } = table({ life: 40 });
    holding(game, A, held);
    holding(game, B, 0);
    lands(game, "Forest", forests);
    for (const name of mine) game.state.objects[spawn(game, name, A)]!.summoningSick = false;
    invalidateComputedCache();
    const registry = registryOf(game);
    const on = Game.fromSnapshot(game.snapshot(), { registry, controllers: { [A]: new HeuristicBotController(A, registry), [B]: new ScriptedController(B) } });
    on.advanceUntil((s) => s.turn.number > game.state.turn.number);
    return { life: on.state.players[B]!.life, events: on.events };
  };
  const discards = (events: Game["events"]): number => events.filter((e) => e.type === "cards-discarded" && e.player === A).length;

  it("keeps the cards Putrid Imp would throw away for flying", () => {
    expect(discards(turn(["Putrid Imp"], { held: 4 }).events)).toBe(0);
  });

  it("attacks with the creatures Earthcraft, station and Tyvar would tap first", () => {
    for (const name of ["Earthcraft", "Uthros Research Craft"]) expect(turn([name, "Craw Wurm", "Grizzly Bears"]).life, name).toBe(32);
    // Tyvar is a 3/3 himself.
    expect(turn(["Tyvar, the Pummeler", "Craw Wurm"]).life).toBe(31);
  });

  it("doesn't pay to untap what isn't tapped", () => {
    const untaps = (tapped: boolean): number => {
      const { game } = table({ life: 40 });
      holding(game, A, 0);
      holding(game, B, 0);
      lands(game, "Wastes", 3);
      const monolith = game.state.objects[spawn(game, "Basalt Monolith", A)]!;
      monolith.tapped = tapped;
      invalidateComputedCache();
      return played(game).filter((e) => e.type === "ability-activated" && e.source === monolith.id && e.onStack).length;
    };
    expect(untaps(false)).toBe(0);
    expect(untaps(true)).toBe(1);
  });

  it("keeps its creatures untapped where all Earthcraft gives is a mana it can't use", () => {
    const { game } = table({ life: 40 });
    holding(game, A, 1);
    holding(game, B, 0);
    lands(game, "Forest", 1);
    for (const name of ["Earthcraft", "Craw Wurm", "Grizzly Bears"]) spawn(game, name, A, { sick: true });
    invalidateComputedCache();
    const creatures = game.state.zones.shared.battlefield.filter((id) => game.state.objects[id]!.summoningSick === true);
    expect(played(game).filter((e) => e.type === "permanent-tapped" && creatures.includes(e.object))).toEqual([]);
  });

  it("attacks rather than tap for a waterbend", () => {
    expect(turn(["Waterbender Ascension", "Craw Wurm", "Grizzly Bears"], { forests: 2 }).life).toBe(32);
  });

  it("crews a Vehicle with what hits less hard than it does", () => {
    expect(turn(["Smuggler's Copter", "Llanowar Elves"]).life).toBe(37);
    expect(turn(["Smuggler's Copter", "Craw Wurm"]).life).toBe(34);
    expect(turn(["Peacewalker Colossus", "Grizzly Bears", "Grizzly Bears"], { forests: 0 }).life).toBe(34);
  });

  it("crews no Vehicle that can't attack or block", () => {
    /** Alice's Hill Giant attacks Bob's bot, who has two Bears and a 6/6 with crew 4: what it activates, and what blocks. */
    const defended = (tapped: boolean): { crews: number; blockers: readonly ObjectId[]; colossus: ObjectId } => {
      const { game, a } = table({ life: 40 });
      for (const player of [A, B]) holding(game, player, 0);
      const giant = spawn(game, "Hill Giant");
      game.state.objects[giant]!.summoningSick = false;
      const colossus = spawn(game, "Peacewalker Colossus", B, { tapped });
      for (let i = 0; i < 2; i += 1) spawn(game, "Grizzly Bears", B);
      invalidateComputedCache();
      const registry = registryOf(game);
      a.declareAttackersFn = () => [{ attacker: giant, defender: B }];
      const on = Game.fromSnapshot(game.snapshot(), { registry, controllers: { [A]: a, [B]: new HeuristicBotController(B, registry) } });
      on.advanceUntil((s) => s.turn.number > game.state.turn.number);
      return {
        crews: on.events.filter((e) => e.type === "ability-activated" && e.player === B).length,
        blockers: on.events.flatMap((e) => (e.type === "blocker-declared" ? [e.blocker] : [])),
        colossus,
      };
    };
    const up = defended(false);
    expect(up.crews).toBe(1);
    expect(up.blockers).toEqual([up.colossus]);
    // Left untapped, the two Bears take the Giant between them.
    const down = defended(true);
    expect(down.crews).toBe(0);
    expect(down.blockers).toHaveLength(2);
    // Nor on its own turn into something that would kill it.
    const { game } = table({ life: 40 });
    for (const player of [A, B]) holding(game, player, 0);
    for (const name of ["Peacewalker Colossus", "Grizzly Bears", "Grizzly Bears"]) game.state.objects[spawn(game, name, A)]!.summoningSick = false;
    spawn(game, "Colossal Dreadmaw", B);
    spawn(game, "Colossal Dreadmaw", B);
    invalidateComputedCache();
    expect(played(game).some((e) => e.type === "ability-activated")).toBe(false);
  });

  it("crews no creature an Aura made a Vehicle with a bigger one", () => {
    const { game } = table({ life: 40 });
    for (const player of [A, B]) holding(game, player, 0);
    const bears = spawn(game, "Grizzly Bears", A);
    spawn(game, "Craw Wurm", A);
    game.state.objects[spawn(game, "Swift Reconfiguration", B)]!.attachedTo = bears;
    invalidateComputedCache();
    const events = played(game);
    expect(events.some((e) => e.type === "ability-activated")).toBe(false);
    expect(events.some((e) => e.type === "attackers-declared")).toBe(true);
  });

  it("returns nothing of its own to hand for Cloudstone Curio", () => {
    const { game } = table({ life: 40 });
    holding(game, A, 0);
    holding(game, B, 0);
    lands(game, "Forest", 2);
    for (const name of ["Cloudstone Curio", "Craw Wurm"]) spawn(game, name, A);
    toHand(game, "Grizzly Bears");
    invalidateComputedCache();
    const events = played(game);
    expect(events.some((e) => e.type === "spell-cast")).toBe(true);
    expect(events.filter((e) => e.type === "permanent-returned-to-hand")).toEqual([]);
  });

  // Which land to play is told by what each lets it cast on the board after
  // it, and the cheapest thing Village Rites could take there was a Beast the
  // land had just made, no object yet on the board asked about: the look threw,
  // and stopped the game (`bot:own-scores` game 3025, 2026-12-30).
  it("looks past a land at a spell paid for with what the land makes", () => {
    for (const Bot of [HeuristicBotController, EvalBotController]) {
      const { game } = table({ life: 40 });
      holding(game, A, 0);
      lands(game, "Swamp", 2);
      spawn(game, "Rampaging Baloths");
      for (const name of ["Swamp", "Forest", "Village Rites", "Sign in Blood"]) toHand(game, name);
      invalidateComputedCache();
      expect(new Bot(A, game.registry).act(game.controllerView(A)).type).toBe("play-land");
    }
  });
});

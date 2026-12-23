import { describe, expect, it } from "vitest";

import { COMBO_SEARCH_LIMITS, combosAmong, deckCombos, findComboLine, readyCombos } from "../bot/combo-lines.js";
import type { ComboTable } from "../bot/combo-lines.js";
import { comboWorth, withOwnCombos } from "../bot/combo-worth.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { SPELLBOOK_COMBOS } from "../bot/combos.generated.js";
import { createDefaultRegistry } from "../cards.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

/** Alice's precombat main, both hands empty, Bob at 20. */
function table(): Game {
  const game = Game.create({ seed: 3, registry, decks: [A, B].map((player) => ({ player, cards: Array<string>(40).fill("Wastes") })) });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  for (const player of [A, B]) game.state.zones.perPlayer[player].hand = [];
  game.state.players[B].life = 20;
  return game;
}

const on = (game: Game, name: string, zone: "battlefield" | "hand" = "battlefield") =>
  game.debugSpawn(name, A, zone, { summoningSick: false });

// Combo lines (`bot/combo-lines.ts`, docs/plans/combo-lines.md): the combos
// Commander Spellbook lists that the bots' decks hold, found once their pieces
// are assembled and played out to the win.
describe("combo lines", () => {
  it("lists only cards the pool has", () => {
    const missing = SPELLBOOK_COMBOS.flatMap((combo) => combo.cards.map((card) => card.name)).filter(
      (name) => !registry.has(name) && !name.split(" // ").every((face) => registry.has(face)),
    );
    expect(missing).toEqual([]);
  });

  it("is ready only with every piece where it may start", () => {
    const game = table();
    on(game, "Dualcaster Mage", "hand");
    expect(readyCombos(game.state, A).map((c) => c.cards.map((x) => x.name))).not.toContainEqual(["Dualcaster Mage", "Twinflame"]);
    on(game, "Twinflame", "hand");
    expect(readyCombos(game.state, A).some((c) => c.cards.some((x) => x.name === "Twinflame"))).toBe(true);
  });

  it("finds Dualcaster Mage in answer to Twinflame, repeated until the copies are lethal", () => {
    const game = table();
    for (let i = 0; i < 6; i += 1) on(game, "Mountain");
    on(game, "Raging Goblin");
    on(game, "Dualcaster Mage", "hand");
    on(game, "Twinflame", "hand");
    const line = findComboLine(game.state, registry, A, readyCombos(game.state, A));
    expect(line).not.toBeNull();
    // Twinflame first, then the Mage with it still on the stack.
    const casts = line!.steps.filter((s) => s.action.type === "cast-spell").map((s) => s.what.split("|")[1]);
    expect(casts.slice(0, 2)).toEqual(["Twinflame", "Dualcaster Mage"]);
    expect(line!.repeats).toBeGreaterThanOrEqual(8);
  });

  it("goes on past the first opponent out until the table is", () => {
    // Four players at 40: thirty-two copies kill one of them, and the line
    // stopped there, with the other two left to beat and both cards spent.
    const seats = [A, B, asPlayerId("carol"), asPlayerId("dave")];
    const game = Game.create({ seed: 3, registry, decks: seats.map((player) => ({ player, cards: Array<string>(40).fill("Wastes") })) });
    game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
    for (const player of seats) {
      game.state.zones.perPlayer[player].hand = [];
      game.state.players[player].life = 40;
    }
    for (let i = 0; i < 6; i += 1) on(game, "Mountain");
    on(game, "Raging Goblin");
    on(game, "Dualcaster Mage", "hand");
    on(game, "Twinflame", "hand");
    const line = findComboLine(game.state, registry, A, readyCombos(game.state, A));
    expect(line?.repeats).toBe(64);
  });

  /** The moves a search of `names`' combo simulates, and whether it wins: all
   * of them on the battlefield with six untapped lands and a creature. */
  function hunt(names: readonly string[]): { readonly won: boolean; readonly moves: number } {
    const game = table();
    for (let i = 0; i < 6; i += 1) on(game, "Swamp");
    on(game, "Grizzly Bears");
    for (const name of names) on(game, name);
    const combo = { id: "", cards: names.map((name) => ({ name, zones: "B" })), produces: [], popularity: 1, decisive: true };
    let moves = 0;
    const line = findComboLine(game.state, registry, A, [combo], { ...COMBO_SEARCH_LIMITS, trace: () => (moves += 1) });
    return { won: line?.wins === true, moves };
  }

  it("closes a loop its own Treasures pay for with lands still untapped", () => {
    // The payer taps a Swamp before it spends the Treasure the loop just
    // made, which read as a land spent and no loop. And depth first the search
    // gave its 600 moves to lines that had sacrificed Blood Artist.
    const { won, moves } = hunt(["Warren Soultrader", "Gravecrawler", "Blood Artist"]);
    expect(won).toBe(true);
    expect(moves).toBeLessThan(150);
  });

  it("makes the colour the loop is paid with", () => {
    // "One mana of any color" was only ever white: Forsaken Miner asks {B}.
    expect(hunt(["Phyrexian Altar", "Forsaken Miner", "Blood Artist"]).won).toBe(true);
  });

  it("keeps a combo's spells together a land short of casting both", () => {
    // One of them was cast for what it does alone the turn before the two
    // would have won.
    const whole: ComboTable = { names: ["Twinflame", "Dualcaster Mage"], combos: [[1, 1, 0, "H", 1, "H"]] };
    const casts = (options: ConstructorParameters<typeof EvalBotController>[2]): string => {
      const game = table();
      for (let i = 0; i < 4; i += 1) on(game, "Mountain");
      on(game, "Shivan Dragon");
      on(game, "Twinflame", "hand");
      on(game, "Dualcaster Mage", "hand");
      const action = new EvalBotController(A, registry, options).act(game.controllerView(A));
      return action.type === "cast-spell" ? game.state.objects[action.card]!.cardName : action.type;
    };
    expect(["Twinflame", "Dualcaster Mage"]).toContain(casts({ comboLines: false }));
    expect(["Twinflame", "Dualcaster Mage"]).not.toContain(casts({ comboTable: () => whole }));
  });

  it("counts a combo in place by its share, and a piece gone as none of it", () => {
    const game = table();
    const bond = on(game, "Sanguine Bond");
    const blood = on(game, "Exquisite Blood", "hand");
    const pieces = [["Sanguine Bond", "Exquisite Blood"].map((name) => ({ names: [name], zones: new Set(["battlefield"]) }))];
    const worth = (): number => withOwnCombos(A, pieces, () => comboWorth(game.state, registry, A));
    for (let i = 0; i < 5; i += 1) on(game, "Swamp");
    const half = worth();
    expect(half).toBeGreaterThan(0);
    game.state.zones.perPlayer[A].hand = [];
    game.state.objects[blood]!.zone = "battlefield";
    game.state.zones.shared.battlefield.push(blood);
    expect(worth()).toBeCloseTo(4 * half);
    game.state.zones.shared.battlefield = game.state.zones.shared.battlefield.filter((id) => id !== bond);
    expect(worth()).toBe(0);
    // Nobody else's to count, and nothing outside a decision.
    expect(comboWorth(game.state, registry, A)).toBe(0);
    expect(withOwnCombos(B, pieces, () => comboWorth(game.state, registry, A))).toBe(0);
  });

  it("plays the line it found on the real game to the win", () => {
    const game = table();
    for (let i = 0; i < 4; i += 1) on(game, "Mountain");
    const kiki = on(game, "Kiki-Jiki, Mirror Breaker");
    const staff = on(game, "Thornbite Staff");
    game.state.objects[staff].attachedTo = kiki;
    on(game, "Goblin Bombardment");
    on(game, "Raging Goblin");
    const line = findComboLine(game.state, registry, A, readyCombos(game.state, A));
    expect(line).not.toBeNull();
    // Each step's board is the one it was found on: the ids the copy made
    // are the ids the real game makes, so the line replays as it is.
    for (const step of line!.steps) {
      if (game.state.result.over) break;
      game.dispatch(step.action);
      game.advanceUntil((s) => s.result.over || s.priority.holder === A || s.awaiting?.player === A);
    }
    expect(game.state.result.over && game.state.result.winner === A).toBe(true);
  });

  it("takes a deck's combos out of the whole table, a card named twice as two of it", () => {
    const table: ComboTable = {
      names: ["Kiki-Jiki, Mirror Breaker", "Pestermite", "Splinter Twin", "Mountain"],
      combos: [
        [10, 1, 0, "B", 1, "B"],
        [20, 1, 1, "B", 2, "H"],
        [5, 0, 3, "B", 3, "B", 0, "B"],
      ],
    };
    const combos = deckCombos(table, ["Pestermite", "Kiki-Jiki, Mirror Breaker", "Mountain", "Forest"]);
    expect(combos.map((c) => c.cards.map((card) => `${card.name}${card.quantity !== undefined ? ` x${card.quantity}` : ""}`))).toEqual([
      ["Kiki-Jiki, Mirror Breaker", "Pestermite"],
      ["Mountain x2", "Kiki-Jiki, Mirror Breaker"],
    ]);
  });

  it("knows a piece with two faces by its front, as the game does, and not by its back", () => {
    // Spellbook names it whole, so in a room no such combo was ever known. The
    // back is as often another card: a deck with Brainstorm was given
    // Harmonized Trio's combos.
    const spellbook: ComboTable = {
      names: ["Kefka, Court Mage // Kefka, Ruler of Ruin", "Psychosis Crawler", "Harmonized Trio // Brainstorm", "Sevinne, the Chronoclasm", "Refuse // Cooperate"],
      combos: [
        [30, 1, 0, "B", 1, "B"],
        [20, 1, 1, "B", 2, "B"],
        [10, 0, 3, "B", 4, "H"],
      ],
    };
    const held = (...cards: readonly string[]) => deckCombos(spellbook, cards).map((c) => c.cards.map((card) => card.name));
    expect(held("Kefka, Court Mage", "Psychosis Crawler")).toEqual([["Kefka, Court Mage // Kefka, Ruler of Ruin", "Psychosis Crawler"]]);
    expect(held("Harmonized Trio", "Psychosis Crawler")).toEqual([["Psychosis Crawler", "Harmonized Trio // Brainstorm"]]);
    expect(held("Brainstorm", "Psychosis Crawler")).toEqual([]);
    // A split card goes by its whole name in the game too.
    expect(held("Sevinne, the Chronoclasm", "Refuse // Cooperate")).toEqual([["Sevinne, the Chronoclasm", "Refuse // Cooperate"]]);

    const trio = deckCombos(spellbook, ["Harmonized Trio", "Psychosis Crawler"]);
    expect(combosAmong(trio, new Set(["Harmonized Trio", "Psychosis Crawler"]))).toEqual(trio);
    expect(combosAmong(trio, new Set(["Brainstorm", "Psychosis Crawler"]))).toEqual([]);
    const game = table();
    on(game, "Psychosis Crawler");
    on(game, "Brainstorm", "hand");
    expect(readyCombos(game.state, A, trio)).toEqual([]);
    on(game, "Harmonized Trio", "hand");
    expect(readyCombos(game.state, A, trio)).toEqual(trio);
  });

  it("plays a combo of a deck the bots don't have once handed the whole table", () => {
    // Kiki-Jiki and Pestermite are in none of the bots' decks: a player's
    // imported deck, its seat handed to a bot ("Let a bot play for me").
    const whole: ComboTable = { names: ["Kiki-Jiki, Mirror Breaker", "Pestermite"], combos: [[1, 1, 0, "B", 1, "B"]] };
    const outcome = (withTable: boolean): boolean => {
      const game = table();
      for (let i = 0; i < 4; i += 1) on(game, "Mountain");
      for (let i = 0; i < 3; i += 1) on(game, "Island");
      on(game, "Kiki-Jiki, Mirror Breaker");
      on(game, "Pestermite", "hand");
      const bot = new EvalBotController(A, registry, withTable ? { comboTable: () => whole } : {});
      const turn = game.state.turn.number;
      for (let i = 0; i < 600 && !game.state.result.over && game.state.turn.number === turn; i += 1) {
        const s = game.state;
        const ours = s.awaiting !== null ? s.awaiting.player === A : s.priority.holder === A;
        if (!ours) {
          game.advanceUntil((t) => t.result.over || t.turn.number !== turn || (t.awaiting !== null ? t.awaiting.player === A : t.priority.holder === A));
          continue;
        }
        game.dispatch(bot.act(game.controllerView(A)));
      }
      return game.state.result.over && game.state.result.winner === A;
    };
    expect(outcome(true)).toBe(true);
    expect(outcome(false)).toBe(false);
  });

  it("stops the search when its time on a clocked decision is spent, and never off the clock", () => {
    // 600 nodes on a wide board ran 2.7-13.5 s of a 1 s decision (bot:lag,
    // 2026-11-29). A clock that moves 4 s a read is past the search's three
    // budgets at its first move; one that stands still never is.
    const board = () => {
      const game = table();
      for (let i = 0; i < 6; i += 1) on(game, "Mountain");
      on(game, "Raging Goblin");
      on(game, "Dualcaster Mage", "hand");
      on(game, "Twinflame", "hand");
      return game;
    };
    const game = board();
    const combos = readyCombos(game.state, A);
    expect(findComboLine(game.state, registry, A, combos, { ...COMBO_SEARCH_LIMITS, expired: () => true })).toBeNull();
    expect(findComboLine(game.state, registry, A, combos, { ...COMBO_SEARCH_LIMITS, expired: () => false })).not.toBeNull();
    const via = (now: () => number) => {
      const g = board();
      const bot = new EvalBotController(A, registry, { timeBudgetMs: 1000, now });
      bot.act(g.controllerView(A));
      return bot.lastDecision?.via;
    };
    let t = 0;
    expect(via(() => (t += 4000))).not.toBe("combo line");
    expect(via(() => 0)).toBe("combo line");
  });

  // Kiki-Jiki and Pestermite: a decisive combo none of the bots' decks hold,
  // so each of these is the whole-table path an imported deck takes. And one
  // with a piece of two faces, which Spellbook names by both.
  const pairs: ComboTable = {
    names: ["Kiki-Jiki, Mirror Breaker", "Pestermite", "Stuffy Doll", "Ill-Tempered Loner // Howlpack Avenger"],
    combos: [
      [2, 1, 0, "B", 1, "B"],
      [1, 1, 2, "B", 3, "B"],
    ],
  };
  const withTable = (player = A) => new EvalBotController(player, registry, { comboTable: pairs });
  const PAIRS = [
    ["Kiki-Jiki, Mirror Breaker", "Pestermite"],
    ["Stuffy Doll", "Ill-Tempered Loner"],
  ] as const;

  it.each(PAIRS)("tutors for the one piece a decisive combo waits on (%s: %s)", (held, missing) => {
    const game = table();
    game.state.turn.number += 16;
    for (let i = 0; i < 4; i += 1) on(game, "Swamp");
    on(game, held);
    game.debugSpawn(missing, A, "library");
    game.debugSpawn("Craw Wurm", A, "library");
    const tutor = on(game, "Demonic Tutor", "hand");
    game.dispatch({ type: "cast-spell", player: A, card: tutor });
    game.advanceUntil((s) => s.awaiting?.kind === "choose-from-zone" || s.zones.shared.stack.length === 0);
    expect(game.state.awaiting?.kind).toBe("choose-from-zone");
    const answer = withTable().act(game.controllerView(A));
    expect(answer.type).toBe("choose-from-zone");
    const chosen = answer.type === "choose-from-zone" ? answer.chosen : [];
    expect(chosen.map((id) => game.state.objects[id]?.cardName)).toEqual([missing]);
  });

  it.each(PAIRS)("discards something else than a piece of a combo in reach (%s: %s)", (held, missing) => {
    const game = table();
    on(game, held);
    for (let i = 0; i < 4; i += 1) on(game, "Swamp");
    const piece = on(game, missing, "hand");
    for (let i = 0; i < 8; i += 1) on(game, "Murder", "hand");
    game.advanceUntil((s) => s.awaiting?.kind === "discard" || s.turn.step === "cleanup" && s.awaiting !== null);
    expect(game.state.awaiting?.kind).toBe("discard");
    const answer = withTable().act(game.controllerView(A));
    expect(answer.type === "discard" && answer.cards.includes(piece)).toBe(false);
  });

  it.each(PAIRS)("names the missing piece for Demonic Consultation (%s: %s)", (held, missing) => {
    const game = table();
    game.state.turn.number += 16;
    for (let i = 0; i < 4; i += 1) on(game, "Swamp");
    on(game, held);
    // A library deep enough that the dig is safe for one copy.
    game.debugSpawn(missing, A, "library");
    game.debugSpawn("Sheoldred, the Apocalypse", A, "library");
    for (let i = 0; i < 60; i += 1) game.debugSpawn("Wastes", A, "library");
    const dig = on(game, "Demonic Consultation", "hand");
    game.dispatch({ type: "cast-spell", player: A, card: dig });
    game.advanceUntil((s) => s.awaiting?.kind === "choose-card-name" || s.zones.shared.stack.length === 0);
    expect(game.state.awaiting?.kind).toBe("choose-card-name");
    const answer = withTable().act(game.controllerView(A));
    expect(answer.type === "choose-card-name" ? answer.name : answer.type).toBe(missing);
  });

  it.each(PAIRS)("keeps a piece of a combo in reach when made to sacrifice a creature (%s: %s)", (held, missing) => {
    const game = table();
    on(game, held);
    on(game, missing);
    on(game, "Griselbrand");
    for (let i = 0; i < 2; i += 1) game.debugSpawn("Swamp", B, "battlefield", { summoningSick: false });
    const edict = game.debugSpawn("Diabolic Edict", B, "hand");
    // Bob's Edict at Alice, on Alice's turn: Bob holds priority once she passes.
    game.dispatch({ type: "pass-priority", player: A });
    game.dispatch({ type: "cast-spell", player: B, card: edict, targets: [{ kind: "player", player: A }] });
    game.advanceUntil((s) => (s.awaiting?.kind === "sacrifice" && s.awaiting.player === A) || s.zones.shared.stack.length === 0);
    expect(game.state.awaiting?.kind).toBe("sacrifice");
    const answer = withTable().act(game.controllerView(A));
    expect(answer.type).toBe("sacrifice");
    const chosen = answer.type === "sacrifice" ? answer.permanents : [];
    expect(chosen.map((id) => game.state.objects[id]?.cardName)).toEqual(["Griselbrand"]);
  });

  it.each(PAIRS)("aims its removal at an opponent's assembled combo before a bigger creature (%s: %s)", (held, missing) => {
    const game = table();
    game.state.turn.number += 16;
    for (let i = 0; i < 4; i += 1) on(game, "Swamp");
    on(game, "Murder", "hand");
    for (const name of [held, missing, "Griselbrand"]) {
      game.debugSpawn(name, B, "battlefield", { summoningSick: false });
    }
    const answer = withTable().act(game.controllerView(A));
    expect(answer.type).toBe("cast-spell");
    const target = answer.type === "cast-spell" ? answer.targets?.[0] : undefined;
    const name = target?.kind === "object" ? game.state.objects[target.object]?.cardName : undefined;
    expect([held, missing]).toContain(name);
  });

  it("finds nothing where the loop wins nothing: infinite mana with nowhere to spend it", () => {
    const game = table();
    for (let i = 0; i < 3; i += 1) on(game, "Forest");
    on(game, "Staff of Domination");
    on(game, "Priest of Titania");
    for (let i = 0; i < 6; i += 1) on(game, "Llanowar Elves");
    expect(findComboLine(game.state, registry, A, readyCombos(game.state, A))).toBeNull();
  });
});

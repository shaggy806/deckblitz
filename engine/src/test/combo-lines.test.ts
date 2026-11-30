import { describe, expect, it } from "vitest";

import { COMBO_SEARCH_LIMITS, deckCombos, findComboLine, readyCombos } from "../bot/combo-lines.js";
import type { ComboTable } from "../bot/combo-lines.js";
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
  // so each of these is the whole-table path an imported deck takes.
  const kikiTable: ComboTable = { names: ["Kiki-Jiki, Mirror Breaker", "Pestermite"], combos: [[1, 1, 0, "B", 1, "B"]] };
  const withTable = (player = A) => new EvalBotController(player, registry, { comboTable: kikiTable });

  it("tutors for the one piece a decisive combo waits on", () => {
    const game = table();
    game.state.turn.number += 16;
    for (let i = 0; i < 4; i += 1) on(game, "Swamp");
    on(game, "Kiki-Jiki, Mirror Breaker");
    game.debugSpawn("Pestermite", A, "library");
    game.debugSpawn("Craw Wurm", A, "library");
    const tutor = on(game, "Demonic Tutor", "hand");
    game.dispatch({ type: "cast-spell", player: A, card: tutor });
    game.advanceUntil((s) => s.awaiting?.kind === "choose-from-zone" || s.zones.shared.stack.length === 0);
    expect(game.state.awaiting?.kind).toBe("choose-from-zone");
    const answer = withTable().act(game.controllerView(A));
    expect(answer.type).toBe("choose-from-zone");
    const chosen = answer.type === "choose-from-zone" ? answer.chosen : [];
    expect(chosen.map((id) => game.state.objects[id]?.cardName)).toEqual(["Pestermite"]);
  });

  it("discards something else than a piece of a combo in reach", () => {
    const game = table();
    on(game, "Kiki-Jiki, Mirror Breaker");
    const pestermite = on(game, "Pestermite", "hand");
    for (let i = 0; i < 7; i += 1) on(game, "Wastes", "hand");
    on(game, "Craw Wurm", "hand");
    game.advanceUntil((s) => s.awaiting?.kind === "discard" || s.turn.step === "cleanup" && s.awaiting !== null);
    expect(game.state.awaiting?.kind).toBe("discard");
    const answer = withTable().act(game.controllerView(A));
    expect(answer.type === "discard" && answer.cards.includes(pestermite)).toBe(false);
  });

  it("names the missing piece for Demonic Consultation", () => {
    const game = table();
    game.state.turn.number += 16;
    for (let i = 0; i < 4; i += 1) on(game, "Swamp");
    on(game, "Kiki-Jiki, Mirror Breaker");
    // A library deep enough that the dig is safe for one copy.
    game.debugSpawn("Pestermite", A, "library");
    game.debugSpawn("Craw Wurm", A, "library");
    for (let i = 0; i < 60; i += 1) game.debugSpawn("Wastes", A, "library");
    const dig = on(game, "Demonic Consultation", "hand");
    game.dispatch({ type: "cast-spell", player: A, card: dig });
    game.advanceUntil((s) => s.awaiting?.kind === "choose-card-name" || s.zones.shared.stack.length === 0);
    expect(game.state.awaiting?.kind).toBe("choose-card-name");
    const answer = withTable().act(game.controllerView(A));
    expect(answer.type === "choose-card-name" ? answer.name : answer.type).toBe("Pestermite");
  });

  it("keeps a piece of a combo in reach when made to sacrifice a creature", () => {
    const game = table();
    on(game, "Kiki-Jiki, Mirror Breaker");
    const pestermite = on(game, "Pestermite");
    on(game, "Craw Wurm");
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
    expect(chosen).not.toContain(pestermite);
    expect(chosen.map((id) => game.state.objects[id]?.cardName)).not.toContain("Kiki-Jiki, Mirror Breaker");
  });

  it("aims its removal at an opponent's assembled combo before a bigger creature", () => {
    const game = table();
    game.state.turn.number += 16;
    for (let i = 0; i < 4; i += 1) on(game, "Swamp");
    on(game, "Murder", "hand");
    for (const name of ["Kiki-Jiki, Mirror Breaker", "Pestermite", "Craw Wurm"]) {
      game.debugSpawn(name, B, "battlefield", { summoningSick: false });
    }
    const answer = withTable().act(game.controllerView(A));
    expect(answer.type).toBe("cast-spell");
    const target = answer.type === "cast-spell" ? answer.targets?.[0] : undefined;
    const name = target?.kind === "object" ? game.state.objects[target.object]?.cardName : undefined;
    expect(["Kiki-Jiki, Mirror Breaker", "Pestermite"]).toContain(name);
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

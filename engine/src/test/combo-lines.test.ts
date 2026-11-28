import { describe, expect, it } from "vitest";

import { findComboLine, readyCombos } from "../bot/combo-lines.js";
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

  it("finds nothing where the loop wins nothing: infinite mana with nowhere to spend it", () => {
    const game = table();
    for (let i = 0; i < 3; i += 1) on(game, "Forest");
    on(game, "Staff of Domination");
    on(game, "Priest of Titania");
    for (let i = 0; i < 6; i += 1) on(game, "Llanowar Elves");
    expect(findComboLine(game.state, registry, A, readyCombos(game.state, A))).toBeNull();
  });
});

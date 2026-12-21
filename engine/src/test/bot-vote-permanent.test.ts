/**
 * Which of its own permanents v1 gives up when one player alone chooses one
 * for what follows (Imperial Edict's "target opponent chooses a creature they
 * control. Destroy it."): the least valuable, ranked as a target of the
 * follow-up (`loneChoiceFollowUp` in `controller.ts`). It took the first one
 * listed (B339: a Craterhoof Behemoth over Llanowar Elves). v2 searches the
 * question and was right already; v1 is what a rollout's seats play.
 */

import { describe, expect, it } from "vitest";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { createDefaultRegistry } from "../cards.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

/** Alice's creatures `names`, in that battlefield order, and Bob's Imperial
 * Edict at her: v1's answer, by card name. */
function edictTakes(names: readonly string[]): string {
  const forests = { cards: Array<string>(40).fill("Forest") };
  const game = Game.create({ seed: 3, registry, decks: [{ player: A, ...forests }, { player: B, ...forests }] });
  game.advanceUntil((s) => s.turnOrder[s.turn.activePlayerIndex] === B && s.priority.holder === B && s.turn.step === "precombat-main");
  for (const name of names) game.debugSpawn(name, A, "battlefield");
  for (let i = 0; i < 2; i += 1) game.debugSpawn("Swamp", B, "battlefield");
  const edict = game.debugSpawn("Imperial Edict", B, "hand");
  game.dispatch({ type: "cast-spell", player: B, card: edict, targets: [{ kind: "player", player: A }] });
  game.advanceUntil((s) => s.awaiting?.kind === "choose-permanents" || s.result.over);
  const awaiting = game.state.awaiting;
  if (awaiting?.kind !== "choose-permanents" || awaiting.player !== A) throw new Error("alice was never asked to choose");
  const bot = new HeuristicBotController(A, registry);
  const chosen: readonly ObjectId[] = bot.choosePermanents(game.controllerView(A), awaiting.eligible, awaiting.min, awaiting.max);
  expect(chosen).toHaveLength(1);
  return game.state.objects[chosen[0]].cardName;
}

describe("v1's own permanent chosen for an edict", () => {
  it("is the least valuable, whatever comes first", () => {
    expect(edictTakes(["Craterhoof Behemoth", "Llanowar Elves"])).toBe("Llanowar Elves");
    expect(edictTakes(["Llanowar Elves", "Craterhoof Behemoth"])).toBe("Llanowar Elves");
  });
});

/** Alice's creatures `names`, in that battlefield order, and Bob's `card`
 * cast (with `lands` of `land`, at Alice where it targets) or its trigger set
 * off: v1's answer as Alice chooses among her own, by card name. Bob's own
 * questions before hers are v1's too. */
function ownChoice(names: readonly string[], card: string, land: string, lands: number, start?: (game: Game) => void): string {
  const forests = { cards: Array<string>(40).fill("Forest") };
  const game = Game.create({ seed: 3, registry, decks: [{ player: A, ...forests }, { player: B, ...forests }] });
  game.advanceUntil((s) => s.turnOrder[s.turn.activePlayerIndex] === B && s.priority.holder === B && s.turn.step === "precombat-main");
  for (const name of names) game.debugSpawn(name, A, "battlefield");
  for (let i = 0; i < lands; i += 1) game.debugSpawn(land, B, "battlefield");
  if (start !== undefined) start(game);
  else game.dispatch({ type: "cast-spell", player: B, card: game.debugSpawn(card, B, "hand"), targets: [] });
  const bob = new HeuristicBotController(B, registry);
  for (let step = 0; step < 20; step += 1) {
    game.advanceUntil((s) => (s.awaiting !== null && s.awaiting !== undefined) || s.result.over);
    const awaiting = game.state.awaiting;
    if (awaiting?.kind === "choose-permanents" && awaiting.player === A) {
      const chosen = new HeuristicBotController(A, registry).choosePermanents(game.controllerView(A), awaiting.eligible, awaiting.min, awaiting.max);
      expect(chosen).toHaveLength(1);
      return game.state.objects[chosen[0]].cardName;
    }
    if (awaiting === null || awaiting === undefined || awaiting.player !== B) break;
    game.dispatch(bob.act(game.controllerView(B)));
  }
  throw new Error(`alice was never asked to choose for ${card}`);
}

// Several players choose, each among their own (Riches, Sothera), or two
// among one player's (Malik): v1 took the first one listed.
describe("v1's own permanent chosen where other players choose too", () => {
  it("Riches: the creature given away is the least valuable", () => {
    // Rags // Riches's second half, cast from the graveyard (aftermath,
    // rule 702.127a) as that face (709.3).
    const riches = (game: Game): void => {
      const card = game.debugSpawn("Riches", B, "graveyard");
      const face = registry.get(game.state.objects[card].cardName).faces?.indexOf("Riches") ?? -1;
      game.dispatch({ type: "cast-spell", player: B, card, targets: [], face, via: "aftermath" });
    };
    expect(ownChoice(["Craterhoof Behemoth", "Llanowar Elves"], "Riches", "Island", 7, riches)).toBe("Llanowar Elves");
    expect(ownChoice(["Llanowar Elves", "Craterhoof Behemoth"], "Riches", "Island", 7, riches)).toBe("Llanowar Elves");
  });

  it("Sothera: the creature exiled is the least valuable", () => {
    const dies = (game: Game): void => {
      game.debugSpawn("Sothera, the Supervoid", B, "battlefield");
      const bear = game.debugSpawn("Grizzly Bears", B, "battlefield");
      const bolt = game.debugSpawn("Lightning Bolt", B, "hand");
      game.dispatch({ type: "cast-spell", player: B, card: bolt, targets: [{ kind: "object", object: bear }] });
    };
    expect(ownChoice(["Craterhoof Behemoth", "Llanowar Elves"], "Sothera", "Mountain", 1, dies)).toBe("Llanowar Elves");
    expect(ownChoice(["Llanowar Elves", "Craterhoof Behemoth"], "Sothera", "Mountain", 1, dies)).toBe("Llanowar Elves");
  });

  it("Malik: the creature its controller will choose too, so only one is sacrificed", () => {
    const malik = (game: Game): void => {
      for (const land of ["Mountain", "Plains", "Swamp"]) game.debugSpawn(land, B, "battlefield");
      game.dispatch({ type: "cast-spell", player: B, card: game.debugSpawn("Malik, Grim Manipulator", B, "hand"), targets: [] });
    };
    expect(ownChoice(["Llanowar Elves", "Craterhoof Behemoth"], "Malik", "Swamp", 2, malik)).toBe("Craterhoof Behemoth");
    expect(ownChoice(["Craterhoof Behemoth", "Llanowar Elves"], "Malik", "Swamp", 2, malik)).toBe("Craterhoof Behemoth");
  });
});

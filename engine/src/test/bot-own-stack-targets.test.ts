import { describe, expect, it } from "vitest";

import { createDefaultRegistry } from "../cards.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { TargetRef } from "../target.js";
import { aimedAtByOurStack, leavingByOurStack, rankTargets } from "../target-polarity.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

// Two wasted cards in one screen of EDHREC average decks, 2026-12-19: Special
// Move's damage went at the creature the seat's own Swords to Plowshares, on
// the stack under it, was exiling; and Displacer Kitten's trigger blinked the
// Atraxa that the Cloudshift which set it off was cast at.
const board = (): Game => {
  const game = Game.create({ seed: 3, registry, decks: [A, B].map((player: PlayerId) => ({ player, cards: Array<string>(40).fill("Wastes") })) });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  for (const player of [A, B]) game.state.zones.perPlayer[player].hand = [];
  return game;
};
const spawn = (game: Game, name: string, who: PlayerId): ObjectId => game.debugSpawn(name, who, "battlefield", { summoningSick: false });
const obj = (object: ObjectId): TargetRef => ({ kind: "object", object });
const names = (game: Game, refs: readonly TargetRef[]): string[] =>
  refs.map((ref) => (ref.kind === "object" ? (game.state.objects[ref.object]?.cardName ?? "?") : ref.player));

describe("what our own spell on the stack is already doing", () => {
  it("ranks a creature our Swords to Plowshares is exiling behind another, for more harm", () => {
    const game = board();
    for (let i = 0; i < 2; i += 1) spawn(game, "Plains", A);
    const wurm = spawn(game, "Craw Wurm", B);
    const bears = spawn(game, "Grizzly Bears", B);
    const refs = [obj(wurm), obj(bears)];
    expect(names(game, rankTargets(game.state, registry, A, refs, "harm"))).toEqual(["Craw Wurm", "Grizzly Bears"]);
    const swords = game.debugSpawn("Swords to Plowshares", A, "hand");
    game.dispatch({ type: "cast-spell", player: A, card: swords, targets: [obj(wurm)] });
    expect(game.state.zones.shared.stack.length).toBe(1);
    expect([...leavingByOurStack(game.state, registry, A)]).toEqual([wurm]);
    expect(leavingByOurStack(game.state, registry, B).size).toBe(0);
    expect(names(game, rankTargets(game.state, registry, A, refs, "harm"))).toEqual(["Grizzly Bears", "Craw Wurm"]);
    // Bob's own harm is not ours to plan around: his ranking is as it was.
    expect(names(game, rankTargets(game.state, registry, B, refs, "help"))).toEqual(["Craw Wurm", "Grizzly Bears"]);
  });

  it("aims Displacer Kitten's blink away from the creature our Cloudshift is cast at", () => {
    const game = board();
    for (let i = 0; i < 2; i += 1) spawn(game, "Plains", A);
    spawn(game, "Displacer Kitten", A);
    const drifter = spawn(game, "Mulldrifter", A);
    spawn(game, "Elvish Visionary", A);
    const shift = game.debugSpawn("Cloudshift", A, "hand");
    game.dispatch({ type: "cast-spell", player: A, card: shift, targets: [obj(drifter)] });
    game.advanceUntil((s) => s.awaiting !== null || s.zones.shared.stack.length === 0);
    expect(game.state.awaiting?.kind).toBe("choose-targets");
    expect([...aimedAtByOurStack(game.state, A)]).toContain(drifter);
    const answer = new HeuristicBotController(A, registry).act(game.controllerView(A));
    expect(answer.type).toBe("choose-targets");
    const picked = answer.type === "choose-targets" ? answer.targets.flat() : [];
    const blinked = picked.flatMap((t) => (t !== null && t !== undefined && t.kind === "object" ? [game.state.objects[t.object]?.cardName] : []));
    expect(blinked).not.toContain("Mulldrifter");
    expect(blinked.length).toBe(1);
  });
});

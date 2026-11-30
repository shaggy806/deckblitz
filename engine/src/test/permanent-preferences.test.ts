/**
 * A player's standing preferences for their permanents (the client's
 * right-click menu, `PermanentPreference`): a resolution priority that puts a
 * permanent's triggers ahead of the engine's own order (rule 603.3b lets the
 * player choose), and protection from the auto-payer, which taps a protected
 * permanent only when nothing else pays. And the payment preview
 * (`pay-preview.ts`), which says what a cast would tap before it's made.
 */

import { describe, expect, it } from "vitest";

import { Game } from "../game.js";
import { paymentPreview } from "../pay-preview.js";
import { A, B, lands, table, toHand } from "./harness.js";

describe("resolution priority", () => {
  /** Alice's main phase with Dragon Tempest and Lathliss out, a Shivan
   * Dragon entering, every target aimed at bob and the stack resolved. */
  const dragonEnters = (priority: number) => {
    const game = Game.create({
      seed: 1,
      shuffle: false,
      decks: [
        { player: A, cards: Array<string>(40).fill("Mountain") },
        { player: B, cards: Array<string>(40).fill("Forest") },
      ],
    });
    game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
    const tempest = game.debugSpawn("Dragon Tempest", A);
    game.debugSpawn("Lathliss, Dragon Queen", A);
    game.setPermanentPreference(A, tempest, { resolutionPriority: priority });
    game.debugSpawn("Shivan Dragon", A, "battlefield", { announceEntry: true });
    for (let i = 0; i < 20; i += 1) {
      game.advanceUntil((s) => s.awaiting !== null || (s.zones.shared.stack.length === 0 && s.pendingTriggers.length === 0));
      const awaiting = game.state.awaiting;
      if (awaiting === null) break;
      if (awaiting.kind !== "choose-targets") throw new Error(`unexpected ${awaiting.kind}`);
      game.dispatch({ type: "choose-targets", player: A, targets: [{ kind: "player", player: B }] });
    }
    return { game, tempest };
  };

  it("puts a higher level's trigger first, ahead of the engine's own order", () => {
    // The engine makes Lathliss's token before Dragon Tempest counts (3 + 3);
    // Tempest given a level counts first: two Dragons, then three for the token.
    expect(dragonEnters(0).game.state.players[B].life).toBe(20 - 6);
    expect(dragonEnters(1).game.state.players[B].life).toBe(20 - 5);
  });

  it("drops a preference set back to its default, and ignores one for another player's permanent", () => {
    const { game, tempest } = dragonEnters(2);
    expect(game.state.permanentPreferences).toHaveLength(1);
    game.setPermanentPreference(B, tempest, { resolutionPriority: 3 });
    expect(game.state.permanentPreferences).toHaveLength(1);
    game.setPermanentPreference(A, tempest, { resolutionPriority: 0 });
    expect(game.state.permanentPreferences).toEqual([]);
  });

  it("ends with the permanent: back on the battlefield it's a new object", () => {
    const { game, tempest } = dragonEnters(2);
    game.debugMove(tempest, "graveyard");
    game.debugMove(tempest, "battlefield");
    // The leaves-the-battlefield move still reaches it; a second move doesn't.
    expect(game.viewFor(A).myPermanentPreferences).toBeUndefined();
  });
});

describe("protection from the auto-payer", () => {
  const setUp = (forests: number) => {
    const { game } = table();
    const ids = lands(game, "Forest", forests);
    const bears = toHand(game, "Grizzly Bears");
    return { game, ids, bears };
  };
  const tapped = (game: Game, id: string): boolean => game.state.objects[id as keyof typeof game.state.objects].tapped === true;
  const castBears = (game: Game, bears: string) => {
    game.dispatch({ type: "cast-spell", player: A, card: bears as never, targets: [] });
  };

  it("leaves a protected land untapped when the others pay", () => {
    const { game, ids, bears } = setUp(3);
    game.setPermanentPreference(A, ids[0], { protectFromAutoPay: true });
    castBears(game, bears);
    expect(ids.map((id) => tapped(game, id))).toEqual([false, true, true]);
    // And the last one, so the planner's own order can't pass it by luck.
    const other = setUp(3);
    other.game.setPermanentPreference(A, other.ids[2], { protectFromAutoPay: true });
    castBears(other.game, other.bears);
    expect(other.ids.map((id) => tapped(other.game, id))).toEqual([true, true, false]);
  });

  it("taps a protected land when nothing else can pay", () => {
    const { game, ids, bears } = setUp(2);
    game.setPermanentPreference(A, ids[0], { protectFromAutoPay: true });
    castBears(game, bears);
    expect(ids.map((id) => tapped(game, id))).toEqual([true, true]);
  });
});

describe("the payment preview", () => {
  const preview = (game: Game, card: string) => {
    const legal = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === card);
    if (legal === undefined) throw new Error("not castable");
    return paymentPreview(game, A, legal);
  };

  it("names the lands a cast would tap, past a protected one, and changes nothing", () => {
    const { game } = table();
    const ids = lands(game, "Forest", 3);
    const bears = toHand(game, "Grizzly Bears");
    game.setPermanentPreference(A, ids[0], { protectFromAutoPay: true });
    const seen = preview(game, bears);
    expect(seen?.sources).toHaveLength(2);
    expect(seen?.sources).not.toContain(ids[0]);
    expect(ids.every((id) => game.state.objects[id].tapped !== true)).toBe(true);
    expect(game.state.zones.shared.stack).toHaveLength(0);
  });

  it("spends floating mana first, and says how much", () => {
    const { game } = table();
    lands(game, "Forest", 3);
    const bears = toHand(game, "Grizzly Bears");
    game.debugApplyEffect(A, { kind: "add-mana", mana: "G", amount: 1 });
    const seen = preview(game, bears);
    expect(seen?.fromPool).toEqual({ G: 1 });
    expect(seen?.sources).toHaveLength(1);
  });
});

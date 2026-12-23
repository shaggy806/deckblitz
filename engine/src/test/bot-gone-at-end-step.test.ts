/**
 * `goneAtEndStep`: the permanents this turn's end step takes whatever is done
 * with them — the per-object flags, a card's own "at the beginning of the end
 * step, sacrifice this", and a delayed sacrifice naming it. What the bots'
 * evaluation and swing-back arithmetic leave out.
 */

import { describe, expect, it } from "vitest";

import { goneAtEndStep } from "../bot/gone-at-end-step.js";
import type { Game } from "../game.js";
import { commanderReadiness } from "../land-colors.js";
import type { ObjectId } from "../primitives.js";
import { A, B, activate, cast, lands, nextTurn, pickFromZone, ref, registryOf, settle, spawn, table, toHand, zone } from "./harness.js";

const gone = (game: Game, id: ObjectId): boolean => goneAtEndStep(game.state, registryOf(game), game.state.objects[id]);

describe("goneAtEndStep", () => {
  it("a Lightning Rager is, by its own text, and an ordinary creature isn't", () => {
    const { game } = table();
    const rager = spawn(game, "Lightning Rager Token");
    const bears = spawn(game, "Grizzly Bears");
    expect(gone(game, rager)).toBe(true);
    expect(gone(game, bears)).toBe(false);
  });

  it("the creature Sneak Attack puts in is, by the delayed sacrifice, and it's sacrificed", () => {
    const { game, a } = table();
    lands(game, "Mountain", 1);
    const sneak = spawn(game, "Sneak Attack");
    const giant = toHand(game, "Hill Giant");
    pickFromZone(a, giant);
    game.dispatch({ type: "activate-ability", player: A, source: sneak, abilityIndex: 0, targets: [] });
    settle(game);
    expect(zone(game, giant)).toBe("battlefield");
    expect(gone(game, giant)).toBe(true);
    nextTurn(game);
    expect(zone(game, giant)).toBe("graveyard");
  });

  it("Ball Lightning is on any player's turn (every end step), and not once it has lost its abilities", () => {
    const { game } = table();
    const ball = spawn(game, "Ball Lightning", B);
    expect(gone(game, ball)).toBe(true);
    // Turn to Frog's effect.
    game.debugApplyEffect(A, { kind: "become", target: 0, loseAbilities: true, duration: "end-of-turn" }, [ref(ball)]);
    expect(gone(game, ball)).toBe(false);
  });
  it("a token Feldon of the Third Path copies is, by the delayed sacrifice of the tokens made", () => {
    const { game } = table();
    lands(game, "Mountain", 3);
    const feldon = spawn(game, "Feldon of the Third Path");
    const wurm = game.debugSpawn("Craw Wurm", A, "graveyard");
    activate(game, feldon, 0, { targets: [ref(wurm)] });
    const token = game.state.zones.shared.battlefield.find((id) => game.state.objects[id]?.isToken === true)!;
    expect(game.state.objects[token]?.cardName).toBe("Craw Wurm");
    expect(gone(game, token)).toBe(true);
    expect(gone(game, feldon)).toBe(false);
  });

  // It counted as there to stay, and as a commander out: the best card in the
  // deck to find, from one land (kept game DLFAG-1 turn 5, 2026-12-22).
  it("the commander Hellkite Courser lends for the turn is, and reads as waiting to be cast", () => {
    const { game, a } = table({ commanders: ["Craw Wurm"] });
    const wurm = game.state.zones.shared.command.find((id) => game.state.objects[id].cardName === "Craw Wurm")!;
    const waiting = commanderReadiness(game.state, registryOf(game), A);
    lands(game, "Mountain", 6);
    pickFromZone(a, wurm);
    cast(game, toHand(game, "Hellkite Courser"));
    settle(game);
    expect(zone(game, wurm)).toBe("battlefield");
    expect(gone(game, wurm)).toBe(true);
    const ready = commanderReadiness(game.state, registryOf(game), A);
    // Six Mountains pay part of {4}{G}{G}: nearer than with none, and not out.
    expect(ready).toBeGreaterThanOrEqual(waiting);
    expect(ready).toBeLessThan(6);
  });
});

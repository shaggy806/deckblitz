/**
 * A yes-or-no question carries the asking ability's own words — the
 * `choose-modes` offer's `context` — where the question alone doesn't say what
 * answering does: a punisher's "unless" asks only "Pay {1}", and a "you may"
 * only its own clause. Found by the prompt review (`npm run prompts`,
 * 2026-11-30): The Tabernacle at Pendrell Vale's tax showed as "Birds of
 * Paradise — Pay {1}" on every creature, never saying it's destroyed unpaid.
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";

import { A, B, cast, lands, spawn, table, toHand } from "./harness.js";

type ModesOffer = Extract<LegalAction, { kind: "choose-modes" }>;

const modesOffer = (game: Game, player: PlayerId): ModesOffer | undefined =>
  game.legalActions(player).find((a): a is ModesOffer => a.kind === "choose-modes");

const untilAsked = (game: Game, player: PlayerId): void =>
  game.advanceUntil(
    (s) => (s.awaiting?.kind === "choose-modes" && s.awaiting.player === player) || s.turn.number > 4,
  );

describe("the words behind a yes-or-no question (`context`)", () => {
  it("Esper Sentinel's opponent is told that declining draws its controller a card", () => {
    const { game } = table();
    spawn(game, "Esper Sentinel", B);
    lands(game, "Island", 2);
    cast(game, toHand(game, "Opt"), { settle: false });
    untilAsked(game, A);
    const offer = modesOffer(game, A);
    expect(offer?.modeTexts).toHaveLength(1);
    expect(offer?.context).toMatch(/draw a card unless that player pays/);
  });

  it("The Tabernacle's tax, granted to another player's creature, says it's destroyed unpaid", () => {
    const { game } = table();
    spawn(game, "The Tabernacle at Pendrell Vale", B);
    spawn(game, "Grizzly Bears");
    lands(game, "Forest", 1);
    untilAsked(game, A);
    expect(game.state.turn.step).toBe("upkeep");
    const offer = modesOffer(game, A);
    expect(offer?.context).toMatch(/destroy this creature unless you pay \{1\}/);
  });

  it("a trigger's \"you may\" carries its words too (Solemn Simulacrum)", () => {
    const { game } = table();
    game.debugSpawn("Forest", A, "library");
    lands(game, "Wastes", 4);
    cast(game, toHand(game, "Solemn Simulacrum"), { settle: false });
    untilAsked(game, A);
    const offer = modesOffer(game, A);
    expect(offer?.minModes).toBe(0);
    expect(offer?.context).toMatch(/search your library for a basic land card/);
  });
});

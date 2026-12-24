import { describe, expect, it } from "vitest";

import { BUILTIN_CARDS } from "../cards/generated.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, spawn, table } from "./harness.js";

/**
 * Faults in cards' own definitions, found when the most played cards were read
 * against their official text and rulings (2026-12-23).
 */
const refusal = (game: Game, source: ObjectId, abilityIndex: number, player: PlayerId = A): string | null =>
  game.canDispatch({ type: "activate-ability", player, source, abilityIndex, targets: [] });

describe("Karn, the Great Creator: activated abilities of artifacts your opponents control can't be activated", () => {
  it("stops an opponent's Sol Ring and leaves its controller's own alone", () => {
    const { game } = table();
    const theirs = spawn(game, "Sol Ring", A);
    expect(refusal(game, theirs, 0)).toBeNull();
    spawn(game, "Karn, the Great Creator", B);
    expect(refusal(game, theirs, 0)).not.toBeNull();

    const { game: own } = table();
    const mine = spawn(own, "Sol Ring", A);
    spawn(own, "Karn, the Great Creator", A);
    expect(refusal(own, mine, 0)).toBeNull();
  });

  it("no other static whose text names only your opponents stops you", () => {
    const wrong = BUILTIN_CARDS.flatMap((def) =>
      (def.static ?? []).flatMap((s) => {
        const text = s.text?.replace(/\([^)]*\)/g, "") ?? "";
        const opponentsAlone = /opponent/i.test(text) && !/\byou\b|\byour (?!opponents)/i.test(text);
        // A count of each such player's own permanents is written from their side (Lavinia, Azorius Renegade).
        const spec = JSON.stringify(s.prohibits ?? null);
        return opponentsAlone && spec.includes('"you"') && !spec.includes("forEachPlayer") ? [def.name] : [];
      }),
    );
    expect(wrong).toEqual([]);
  });
});

/**
 * The last of what a check of the most played cards against their text and
 * rulings found (2026-12-24): tokens created instead of others, one token of a
 * stack, one damage event, one search, and what isn't a target.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import {
  A, B, cast, counters, keywords, lands, named, nextTurn, pickModes, pickPermanents, pt, ref, settle, spawn, table, toHand, tokensNamed, toStep,
} from "./harness.js";

describe("\"create that many tokens\" of a `create-token-copy` of `{ each }`", () => {
  it("Second Harvest over three Goblins under Moonlit Meditation makes three copies of the enchanted creature", () => {
    const { game, a } = table();
    lands(game, "Forest", 4);
    const giant = spawn(game, "Hill Giant");
    game.debugApplyEffect(A, { kind: "create-token", token: "Goblin Token", count: 3 }, []);
    // Her next turn: its first tokens are Second Harvest's.
    nextTurn(game);
    nextTurn(game);
    game.state.objects[spawn(game, "Moonlit Meditation")].attachedTo = giant;
    a.chooseModesFn = () => [1];
    cast(game, toHand(game, "Second Harvest"));
    expect(tokensNamed(game, "Hill Giant", A)).toBe(3);
  });
});

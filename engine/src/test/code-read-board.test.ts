/**
 * What a wide board made the engine work out again and again (the read of the
 * whole code on 2026-12-23): each is found once now, and these hold it to the
 * answers it gave. With `setComputedCacheCheck` on, whatever is kept throws
 * where a fresh look finds something else.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { attachedIds, setComputedCacheCheck } from "../characteristics.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, activate, cast, counters, destroy, lands, ref, registryOf, spawn, table, toHand, zone } from "./harness.js";

describe("what is attached to a permanent, found once a mutation", () => {
  beforeEach(() => setComputedCacheCheck(true));
  afterEach(() => setComputedCacheCheck(false));

  const on = (game: Game, host: ObjectId): readonly ObjectId[] => attachedIds(game.state, registryOf(game), host);

  it("is found again as it moves, falls off, phases out and dies", () => {
    const { game } = table();
    lands(game, "Swamp", 6);
    lands(game, "Island", 2);
    const bear = spawn(game, "Grizzly Bears");
    const elk = spawn(game, "Grizzly Bears");
    const axe = spawn(game, "Bonesplitter");
    expect(on(game, bear)).toEqual([]);
    activate(game, axe, 0, { targets: [ref(bear)] });
    expect(on(game, bear)).toEqual([axe]);
    const aura = toHand(game, "Unholy Strength");
    cast(game, aura, { targets: [ref(bear)] });
    expect(on(game, bear)).toEqual([axe, aura]);
    activate(game, axe, 0, { targets: [ref(elk)] });
    expect([on(game, bear), on(game, elk)]).toEqual([[aura], [axe]]);
    cast(game, toHand(game, "Slip Out the Back"), { targets: [ref(elk)] });
    expect([zone(game, elk), on(game, elk)]).toEqual(["phased-out", []]);
    destroy(game, bear);
    expect([zone(game, aura), on(game, bear)]).toEqual(["graveyard", []]);
    game.advanceUntil((s) => s.turn.number === 3 && s.turn.step === "upkeep");
    expect(on(game, elk)).toEqual([axe]);
    destroy(game, elk);
    expect([zone(game, axe), on(game, elk)]).toEqual(["battlefield", []]);
  });

  it("is what the journal keeps of a creature given a counter, and a filter asks of each", () => {
    const { game } = table();
    lands(game, "Forest", 3);
    const bear = spawn(game, "Grizzly Bears");
    const elk = spawn(game, "Grizzly Bears");
    const axe = spawn(game, "Bonesplitter");
    activate(game, axe, 0, { targets: [ref(bear)] });
    game.debugApplyEffect(A, { kind: "add-counter-all", filter: { type: "creature", equipped: true }, counter: "+1/+1", amount: 1 });
    expect([counters(game, bear), counters(game, elk)]).toEqual([1, 0]);
    const put = game.state.journal!.entries.filter((e) => e.kind === "counters-put");
    expect(put.map((e) => [e.object, e.was?.equipped, e.was?.attachments?.map((a) => a.object)])).toEqual([[bear, true, [axe]]]);
  });
});

/**
 * What a wide board made the engine work out again and again (the read of the
 * whole code on 2026-12-23): each is found once now, and these hold it to the
 * answers it gave. With `setComputedCacheCheck` on, whatever is kept throws
 * where a fresh look finds something else.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { attachedIds, keepComputedValues, setComputedCacheCheck } from "../characteristics.js";
import { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { WORK, workClock } from "../work-meter.js";
import { A, activate, B, cast, checkStateBased, counters, destroy, enter, grant, lands, ref, registryOf, settle, spawn, table, toHand, zone } from "./harness.js";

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

describe("what a state-based check looks for on a whole board", () => {
  beforeEach(() => setComputedCacheCheck(true));
  afterEach(() => setComputedCacheCheck(false));

  // Rule 702.131b, its ascend given by an effect: no text on the board has it.
  it("finds a keyword an effect gave (ascend)", () => {
    const { game } = table();
    lands(game, "Forest", 9);
    const bear = spawn(game, "Grizzly Bears");
    settle(game);
    expect(game.state.players[A].citysBlessing).not.toBe(true);
    grant(game, bear, "ascend");
    enter(game, "Grizzly Bears");
    expect(game.state.players[A].citysBlessing).toBe(true);
  });

  // Rules 722.3b, 704.5e. The copy was made before the game was saved.
  it("ends a prepare spell's copy made before the game was restored", () => {
    const { game } = table();
    const singer = spawn(game, "Blazing Firesinger");
    const copy = game.state.objects[singer].prepared!.copy;
    const again = Game.fromSnapshot(game.snapshot(), { registry: registryOf(game) });
    checkStateBased(again);
    expect(again.state.objects[copy]?.zone).toBe("exile");
    destroy(again, singer);
    expect([again.state.objects[copy], again.state.zones.shared.exile]).toEqual([undefined, []]);
  });
});

describe("an attack by a wide board", () => {
  /** What `run` made the engine work out, in permanents worked out afresh. */
  const workedOut = (run: () => void): number => {
    const before = workClock();
    run();
    return ((workClock() - before) * 1000) / WORK.stats;
  };

  // Each attacker used to have every permanent worked out for it: 40 times 80.
  it("is judged off one reading of the board, however many attack", () => {
    const { game } = table();
    const bears = Array.from({ length: 40 }, () => spawn(game, "Grizzly Bears"));
    for (let i = 0; i < 40; i += 1) spawn(game, "Hill Giant", B);
    const permanents = game.state.zones.shared.battlefield.length;
    expect(workedOut(() => game.advanceUntil((s) => s.awaiting?.kind === "attackers"))).toBeLessThan(10 * permanents);
    const attackers = bears.map((attacker) => ({ attacker, defender: B }));
    const declared = { type: "declare-attackers", player: A, attackers } as const;
    expect(workedOut(() => expect(game.canDispatch(declared)).toBeNull())).toBeLessThan(2 * permanents);
  });
});

describe("state-based actions, checked as a resolution ends (rule 704.3)", () => {
  /** How often `game` looks the whole board over for them. */
  const checks = (game: Game, run: () => void): number => {
    let n = 0;
    const own = game as unknown as { sweepStateBasedActions: () => void };
    const sweep = own.sweepStateBasedActions;
    own.sweepStateBasedActions = () => {
      n += 1;
      sweep.call(game);
    };
    run();
    own.sweepStateBasedActions = sweep;
    return n;
  };
  const resolve = (game: Game): void => {
    for (const player of [A, B]) game.dispatch({ type: "pass-priority", player });
  };

  it("are looked for once when nothing comes of the first look", () => {
    const { game } = table();
    lands(game, "Forest", 1);
    cast(game, toHand(game, "Giant Growth"), { targets: [ref(spawn(game, "Grizzly Bears"))], settle: false });
    expect(checks(game, () => resolve(game))).toBe(1);
  });

  it("are looked for again after what the first look brought", () => {
    const { game } = table();
    lands(game, "Mountain", 1);
    spawn(game, "Zulaport Cutthroat");
    const bear = spawn(game, "Grizzly Bears");
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(bear)], settle: false });
    // The Bears die of the first, and the Cutthroat's ability goes on the
    // stack: they are looked for again before anyone gets priority.
    expect(checks(game, () => resolve(game))).toBeGreaterThan(1);
    expect([zone(game, bear), game.state.zones.shared.stack.length]).toEqual(["graveyard", 1]);
  });

  // What replaced the destruction was performed, so the check is repeated: in
  // a live game, and in a bot's look-ahead, which never took a second look.
  describe.each([["a live game", false], ["a look-ahead", true]])("in %s are looked for again after one was replaced", (_, ahead) => {
    let was = false;
    beforeEach(() => { was = keepComputedValues(ahead); });
    afterEach(() => { keepComputedValues(was); });
    const bolted = (game: Game, creature: ObjectId): string => {
      cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(creature)], settle: false });
      resolve(game);
      return zone(game, creature);
    };

    it("(Dr. McCoy takes the counters off a Walking Ballista, a 0/0)", () => {
      const { game } = table();
      lands(game, "Mountain", 1);
      spawn(game, "Dr. McCoy, Surly Surgeon");
      const ballista = spawn(game, "Walking Ballista");
      game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "+1/+1", amount: 3 }, [ref(ballista)]);
      expect(bolted(game, ballista)).toBe("graveyard");
    });

    it("(a creature regenerated is tapped, so it loses what Castle gave it)", () => {
      const { game } = table();
      lands(game, "Mountain", 1);
      lands(game, "Plains", 1);
      spawn(game, "Castle");
      const bear = spawn(game, "Grizzly Bears");
      game.debugApplyEffect(B, { kind: "add-counter", target: 0, counter: "-1/-1", amount: 2 }, [ref(bear)]);
      cast(game, toHand(game, "Death Ward"), { targets: [ref(bear)] });
      expect(bolted(game, bear)).toBe("graveyard");
    });
  });

  it("see what was written by hand before they are asked for", () => {
    const { game } = table({ players: 3 });
    checkStateBased(game);
    game.state.players[B].life = 0;
    checkStateBased(game);
    expect(game.state.players[B].hasLost).toBe(true);
  });
});

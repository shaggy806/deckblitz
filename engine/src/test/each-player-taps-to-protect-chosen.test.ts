/**
 * "Each player may tap any number of untapped white creatures they control. For each creature
 * tapped this way, that player chooses up to two Plains. Then destroy all Plains that weren't
 * chosen this way by any player" (Raiding Party): no new decision kind — two `for-each-player`
 * rounds of `choose-permanents` (`chooser: "that-player"`), each player in turn from the active
 * player (rule 101.4), then one `destroy-all` of the Plains not chosen this way.
 */
import { describe, expect, it } from "vitest";

import { invalidateComputedCache } from "../characteristics.js";
import type { ScriptedController } from "../controller.js";
import type { ObjectId, PlayerId } from "../primitives.js";

import { A, B, C, D, activate, cast, lands, named, ref, spawn, table, toHand, zone } from "./harness.js";

interface Asked {
  readonly seat: PlayerId;
  readonly eligible: readonly ObjectId[];
  readonly max: number;
}

/** Each seat answers its questions in order from `answers` (a creature tap first, then Plains),
 * every question recorded in `log`. */
function script(seat: ScriptedController, who: PlayerId, log: Asked[], answers: readonly (readonly ObjectId[])[]): void {
  let n = 0;
  seat.choosePermanentsFn = (_view, eligible, _min, max) => {
    log.push({ seat: who, eligible, max });
    const answer = answers[n] ?? [];
    n += 1;
    return answer;
  };
}

const tapped = (game: ReturnType<typeof table>["game"], id: ObjectId): boolean => game.state.objects[id].tapped === true;

describe("Raiding Party", () => {
  it("spares only the Plains the tapping players chose — anyone's — and destroys the rest", () => {
    const { game, a, b } = table();
    const party = spawn(game, "Raiding Party");
    const orc = spawn(game, "Orc General");
    const alicePlains = lands(game, "Plains", 2, A);
    const bobPlains = lands(game, "Plains", 3, B);
    const lions = spawn(game, "Savannah Lions", B);
    const log: Asked[] = [];
    script(a, A, log, [[]]);
    // Bob taps his Lions, then keeps one of his Plains and one of Alice's.
    script(b, B, log, [[lions], [bobPlains[0], alicePlains[1]]]);
    activate(game, party, 0, { sacrifice: orc });
    expect(zone(game, orc)).toBe("graveyard");
    expect(tapped(game, lions)).toBe(true);
    // Alice has no white creature and tapped none, so she's asked nothing.
    expect(log.map((q) => q.seat)).toEqual([B, B]);
    expect(log[1].max).toBe(2);
    expect([...log[1].eligible].sort()).toEqual([...alicePlains, ...bobPlains].sort());
    expect(zone(game, bobPlains[0])).toBe("battlefield");
    expect(zone(game, alicePlains[1])).toBe("battlefield");
    for (const id of [alicePlains[0], bobPlains[1], bobPlains[2]]) expect(zone(game, id)).toBe("graveyard");
  });

  it("marks the tappings the players chose, so the log can say who tapped what", () => {
    const { game, a, b } = table();
    const party = spawn(game, "Raiding Party");
    const orc = spawn(game, "Orc General");
    lands(game, "Plains", 1, B);
    const lions = spawn(game, "Savannah Lions", B);
    const log: Asked[] = [];
    script(a, A, log, [[]]);
    script(b, B, log, [[lions], []]);
    activate(game, party, 0, { sacrifice: orc });
    const taps = game.events.filter((e) => e.type === "permanent-tapped" && e.object === lions);
    expect(taps).toHaveLength(1);
    expect(taps[0]).toMatchObject({ by: B, chosen: true });
  });

  it("offers only untapped white creatures the player controls, and two Plains for each one tapped", () => {
    const { game, a, b } = table();
    const party = spawn(game, "Raiding Party");
    const orc = spawn(game, "Orc General");
    lands(game, "Plains", 5, A);
    const lions = [spawn(game, "Savannah Lions", A), spawn(game, "Savannah Lions", A)];
    spawn(game, "Savannah Lions", A, { tapped: true });
    spawn(game, "Grizzly Bears", A);
    spawn(game, "Savannah Lions", B);
    const log: Asked[] = [];
    script(a, A, log, [lions, []]);
    script(b, B, log, [[]]);
    activate(game, party, 0, { sacrifice: orc });
    expect([...log[0].eligible].sort()).toEqual([...lions].sort());
    // Both tap questions come before any Plains question; Bob tapped none, so has no Plains to choose.
    expect(log.map((q) => q.seat)).toEqual([A, B, A]);
    expect(log[2].max).toBe(4);
    // She chose none: every Plains is destroyed.
    expect(named(game, "Plains").filter((id) => zone(game, id) === "battlefield")).toHaveLength(0);
  });

  it("asks four players in turn order from the active player, each choice counting toward the spared set", () => {
    const { game, a, b, c, d } = table({ players: 4 });
    // Carol controls the enchantment and activates it on Alice's turn: Alice still chooses first.
    const party = spawn(game, "Raiding Party", C);
    const orc = spawn(game, "Orc General", C);
    const plains = { a: lands(game, "Plains", 2, A), b: lands(game, "Plains", 2, B), c: lands(game, "Plains", 2, C), d: lands(game, "Plains", 2, D) };
    const lionA = spawn(game, "Savannah Lions", A);
    const lionB = spawn(game, "Savannah Lions", B);
    const lionC = spawn(game, "Savannah Lions", C);
    const lionD = spawn(game, "Savannah Lions", D);
    const log: Asked[] = [];
    // Alice and Carol decline to tap.
    script(a, A, log, [[]]);
    script(b, B, log, [[lionB], [plains.d[0], plains.b[0]]]);
    script(c, C, log, [[]]);
    // Dave chooses only one, one Bob already chose: up to two, fewer allowed.
    script(d, D, log, [[lionD], [plains.b[0]]]);
    game.state.priority.holder = C;
    activate(game, party, 0, { player: C, sacrifice: orc });
    expect(log.map((q) => q.seat)).toEqual([A, B, C, D, B, D]);
    expect(tapped(game, lionA)).toBe(false);
    expect(tapped(game, lionC)).toBe(false);
    expect(log[5].max).toBe(2);
    expect(zone(game, plains.d[0])).toBe("battlefield");
    expect(zone(game, plains.b[0])).toBe("battlefield");
    const destroyed = [...plains.a, plains.b[1], ...plains.c, plains.d[1]];
    for (const id of destroyed) expect(zone(game, id)).toBe("graveyard");
    // One event: the Plains go to the graveyard together.
    const batches = game.state.eventLog.filter(
      (e) => e.type === "cards-put-into-graveyard" && e.arrivals.some((x) => destroyed.includes(x.object)),
    );
    expect(batches).toHaveLength(1);
    expect(batches[0].type === "cards-put-into-graveyard" ? batches[0].arrivals.map((x) => x.object).sort() : []).toEqual(
      [...destroyed].sort(),
    );
  });

  it("each player chooses before any creature is tapped, then they're tapped together (rule 101.4)", () => {
    const { game, a, b } = table();
    const party = spawn(game, "Raiding Party");
    const orc = spawn(game, "Orc General");
    const plains = lands(game, "Plains", 2, A);
    const lionsA = [spawn(game, "Savannah Lions", A), spawn(game, "Savannah Lions", A)];
    const lionB = spawn(game, "Savannah Lions", B);
    const log: Asked[] = [];
    script(a, A, log, [lionsA, plains]);
    let aliceTappedWhenBobAsked: boolean | undefined;
    b.choosePermanentsFn = (_view, eligible, _min, max) => {
      log.push({ seat: B, eligible, max });
      aliceTappedWhenBobAsked ??= lionsA.some((id) => tapped(game, id));
      return log.filter((q) => q.seat === B).length === 1 ? [lionB] : [];
    };
    const before = game.state.eventLog.length;
    activate(game, party, 0, { sacrifice: orc });
    expect(aliceTappedWhenBobAsked).toBe(false);
    for (const id of [...lionsA, lionB]) expect(tapped(game, id)).toBe(true);
    // One event: every tapped creature's tap follows the last choice.
    const taps = game.state.eventLog.slice(before).flatMap((e, i) => (e.type === "permanent-tapped" ? [i] : []));
    expect(taps).toHaveLength(3);
    for (const id of plains) expect(zone(game, id)).toBe("battlefield");
  });

  it("a creature-Plains tapped but not chosen as a Plains is destroyed: the two choices are distinct", () => {
    const { game, a } = table();
    const party = spawn(game, "Raiding Party");
    const orc = spawn(game, "Orc General");
    // Every land a 1/1 creature, every permanent white too: a white creature Plains.
    spawn(game, "Living Plane");
    const servant = spawn(game, "Painter's Servant");
    game.state.objects[servant].chosenOnEnter = "W";
    invalidateComputedCache();
    const [tappedPlains, keptPlains] = lands(game, "Plains", 2, A);
    const log: Asked[] = [];
    // Alice taps the first Plains (a white creature), then keeps only the second.
    script(a, A, log, [[tappedPlains], [keptPlains]]);
    activate(game, party, 0, { sacrifice: orc });
    expect(log[0].eligible).toContain(tappedPlains);
    // Tapped (it's in the graveyard now, untapped there).
    expect(game.state.eventLog.some((e) => e.type === "permanent-tapped" && e.object === tappedPlains)).toBe(true);
    expect(zone(game, keptPlains)).toBe("battlefield");
    expect(zone(game, tappedPlains)).toBe("graveyard");
  });

  it("can't be the target of white spells, any player's, but isn't protection from white", () => {
    const { game } = table();
    const party = spawn(game, "Raiding Party");
    lands(game, "Plains", 2);
    lands(game, "Forest", 2);
    const disenchant = toHand(game, "Disenchant");
    expect(() => cast(game, disenchant, { targets: [ref(party)] })).toThrow();
    const naturalize = toHand(game, "Naturalize");
    cast(game, naturalize, { targets: [ref(party)] });
    expect(zone(game, party)).toBe("graveyard");
  });
});

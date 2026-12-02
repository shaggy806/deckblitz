/**
 * "As an additional cost to cast this spell, you may pay {1}{R} and/or {1}{G}
 * any number of times" (Primitive Justice): two optional additional costs each
 * paid any number of times and counted apart (rule 118.8) — `kicker` with
 * `second`, `multi` and `keyword: "additional cost"`. One offer per
 * affordable pair of counts (`kickCount` the first's times plus 256 times the
 * second's), `timesKicked` the total, `{ timesKicked: "source", ofSecond:
 * true }` the second's.
 */
import { describe, expect, it } from "vitest";

import { A, B, cast, lands, life, ref, spawn, table, toHand, zone } from "./harness.js";

const SECOND = 256;

describe("Primitive Justice", () => {
  it("unpaid, destroys one target artifact and gains no life", () => {
    const { game } = table();
    lands(game, "Mountain", 2);
    const ring = spawn(game, "Sol Ring", B);
    const stone = spawn(game, "Mind Stone", B);
    const card = toHand(game, "Primitive Justice");
    cast(game, card, { targets: [ref(ring)] });
    expect(zone(game, ring)).toBe("graveyard");
    expect(zone(game, stone)).toBe("battlefield");
    expect(life(game, A)).toBe(20);
  });

  it("each {1}{R} adds a target; each {1}{G} adds one and 1 life", () => {
    const { game } = table();
    lands(game, "Mountain", 4);
    lands(game, "Forest", 4);
    const arts = [spawn(game, "Sol Ring", B), spawn(game, "Mind Stone", B), spawn(game, "Arcane Signet", B), spawn(game, "Ornithopter", B)];
    const card = toHand(game, "Primitive Justice");
    // One {1}{R} and two {1}{G}: four targets, 2 life.
    cast(game, card, { kicked: true, kickCount: 1 + 2 * SECOND, targets: arts.map((a) => ref(a)) });
    for (const a of arts) expect(zone(game, a)).toBe("graveyard");
    expect(life(game, A)).toBe(22);
  });

  it("{1}{R} alone gains no life", () => {
    const { game } = table();
    lands(game, "Mountain", 6);
    const arts = [spawn(game, "Sol Ring", B), spawn(game, "Mind Stone", B), spawn(game, "Arcane Signet", B)];
    const card = toHand(game, "Primitive Justice");
    cast(game, card, { kicked: true, kickCount: 2, targets: arts.map((a) => ref(a)) });
    for (const a of arts) expect(zone(game, a)).toBe("graveyard");
    expect(life(game, A)).toBe(20);
  });

  it("is offered once per pair of counts the mana and the artifacts allow", () => {
    const { game } = table();
    lands(game, "Mountain", 4);
    lands(game, "Forest", 4);
    spawn(game, "Sol Ring", B);
    spawn(game, "Mind Stone", B);
    spawn(game, "Arcane Signet", B);
    const card = toHand(game, "Primitive Justice");
    const counts = game
      .legalActions(A)
      .flatMap((a) => (a.kind === "cast-spell" && a.card === card ? [a.kickCount ?? 0] : []))
      .sort((x, y) => x - y);
    // Three artifacts: at most two payments in all.
    expect([...new Set(counts)]).toEqual([0, 1, 2, SECOND, SECOND + 1, 2 * SECOND]);
  });

  it("refuses a count its targets don't match", () => {
    const { game } = table();
    lands(game, "Mountain", 3);
    lands(game, "Forest", 3);
    const ring = spawn(game, "Sol Ring", B);
    const stone = spawn(game, "Mind Stone", B);
    const card = toHand(game, "Primitive Justice");
    expect(() => cast(game, card, { kicked: true, kickCount: 1 + SECOND, targets: [ref(ring), ref(stone)] })).toThrow();
    expect(zone(game, card)).toBe("hand");
  });

  it("a copy keeps both counts (rule 707.10)", () => {
    const { game, a } = table();
    // Exactly enough: {1}{R}{1}{G} and Twincast's {U}{U}.
    lands(game, "Forest", 1);
    lands(game, "Mountain", 1);
    lands(game, "Island", 4);
    const ring = spawn(game, "Sol Ring", B);
    const stone = spawn(game, "Mind Stone", B);
    const card = toHand(game, "Primitive Justice");
    cast(game, card, { kicked: true, kickCount: SECOND, targets: [ref(ring), ref(stone)], settle: false });
    const stack = game.state.zones.shared.stack;
    const twincast = toHand(game, "Twincast");
    a.chooseTargetsFn = () => [ref(ring), ref(stone)];
    cast(game, twincast, { targets: [ref(stack[stack.length - 1])] });
    expect(zone(game, ring)).toBe("graveyard");
    expect(zone(game, stone)).toBe("graveyard");
    // 1 from the copy; the spell itself, its targets gone, doesn't resolve
    // (rule 608.2b).
    expect(life(game, A)).toBe(21);
    expect(zone(game, card)).toBe("graveyard");
  });
});

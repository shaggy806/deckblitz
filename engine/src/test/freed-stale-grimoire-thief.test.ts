/**
 * Freed-card queue (stale records), authored once the engine ran their whole
 * text: Grimoire Thief, …
 */

import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import {
  A,
  B,
  activate,
  attack,
  cast,
  destroy,
  enter,
  graveyard,
  keywords,
  lands,
  named,
  nextTurn,
  pickPermanents,
  pickTargets,
  pt,
  ref,
  settle,
  spawn,
  table,
  toHand,
  toLibrary,
  zone,
} from "./harness.js";

/** Whether `viewer` is shown what's in exile as `card`. */
const sees = (game: Game, viewer: PlayerId, card: ObjectId): boolean => game.viewFor(viewer).objects[card] !== undefined;

describe("Grimoire Thief", () => {
  it("exiles the top three of the opponent's library face down as it taps; only its controller looks", () => {
    const { game, a } = table();
    const thief = spawn(game, "Grimoire Thief");
    for (const name of ["Divination", "Lightning Bolt", "Wastes"]) toLibrary(game, name, B);
    pickTargets(a, B);
    attack(game, a, [thief], B);
    const exiled = game.state.zones.shared.exile;
    expect(exiled).toHaveLength(3);
    for (const card of exiled) {
      expect(game.state.objects[card].exiledWith?.source).toBe(thief);
      expect(sees(game, A, card)).toBe(true);
      expect(sees(game, B, card)).toBe(false);
    }
  });

  it("another player who takes it may look too", () => {
    const { game, a } = table();
    const thief = spawn(game, "Grimoire Thief");
    for (const name of ["Divination", "Lightning Bolt", "Wastes"]) toLibrary(game, name, B);
    pickTargets(a, B);
    attack(game, a, [thief], B);
    game.debugApplyEffect(B, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(thief)]);
    settle(game);
    for (const card of game.state.zones.shared.exile) expect(sees(game, B, card)).toBe(true);
  });

  it("sacrificed: turns them face up and counters every spell of those names, whoever controls it", () => {
    const { game, a } = table();
    const thief = spawn(game, "Grimoire Thief");
    const bears = spawn(game, "Grizzly Bears");
    for (const name of ["Divination", "Lightning Bolt", "Wastes"]) toLibrary(game, name, B);
    pickTargets(a, B);
    attack(game, a, [thief], B);
    const exiled = [...game.state.zones.shared.exile];
    expect(exiled).toHaveLength(3);

    const theirs = toHand(game, "Divination", B);
    const mine = toHand(game, "Lightning Bolt", A);
    const other = toHand(game, "Giant Growth", A);
    lands(game, "Island", 3, B);
    lands(game, "Island", 1);
    lands(game, "Mountain", 1);
    lands(game, "Forest", 1);
    nextTurn(game);
    cast(game, theirs, { player: B, settle: false });
    game.advanceUntil((s) => s.priority.holder === A);
    cast(game, mine, { targets: [ref(B)], settle: false });
    cast(game, other, { targets: [ref(bears)], settle: false });
    activate(game, thief, 0, { settle: false });
    expect(zone(game, thief)).toBe("graveyard");
    // Resolve just the Thief's ability.
    expect(game.state.zones.shared.stack).toHaveLength(4);
    game.advanceUntil((s) => s.zones.shared.stack.length < 4);
    expect(game.state.zones.shared.stack).toEqual([other]);
    expect(graveyard(game, B)).toContain(theirs);
    expect(graveyard(game, A)).toContain(mine);
    expect(zone(game, other)).toBe("stack");
    // Face up now: everyone sees them.
    for (const card of exiled) expect(sees(game, B, card)).toBe(true);
  });
});

describe("Lumbering Battlement", () => {
  it("exiles any number of other nontoken creatures you control until it leaves, +2/+2 for each", () => {
    const { game, a } = table();
    const bears = spawn(game, "Grizzly Bears");
    const elf = spawn(game, "Llanowar Elves");
    const kept = spawn(game, "Savannah Lions");
    game.debugApplyEffect(A, { kind: "create-token", token: "Soldier Token", count: 1 }, []);
    settle(game);
    const seen = pickPermanents(a, bears, elf);
    const wall = enter(game, "Lumbering Battlement");
    expect(seen.offered).toEqual(expect.arrayContaining([bears, elf, kept]));
    expect(seen.offered).not.toContain(wall);
    // A token isn't offered.
    expect(seen.offered).toHaveLength(3);
    expect(zone(game, bears)).toBe("exile");
    expect(zone(game, elf)).toBe("exile");
    expect(zone(game, kept)).toBe("battlefield");
    expect(pt(game, wall)).toEqual({ power: 8, toughness: 9 });
    expect(keywords(game, wall).has("vigilance")).toBe(true);

    destroy(game, wall);
    expect(named(game, "Grizzly Bears", A)).toHaveLength(1);
    expect(game.state.zones.shared.exile).toHaveLength(0);
  });

  it("a card that leaves exile no longer counts", () => {
    const { game, a } = table();
    const bears = spawn(game, "Grizzly Bears");
    pickPermanents(a, bears);
    const wall = enter(game, "Lumbering Battlement");
    expect(pt(game, wall)).toEqual({ power: 6, toughness: 7 });
    const [exiled] = game.state.zones.shared.exile;
    game.debugMove(exiled, "graveyard");
    expect(pt(game, wall)).toEqual({ power: 4, toughness: 5 });
  });
});

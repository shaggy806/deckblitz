/**
 * The `thisWay` amount's `byBlockedBy`: each object counted for the player
 * who controlled it the last time it became blocked this turn by the
 * permanent in a target slot (the journal's `blocked` entries, the attacker
 * as it was then) — Glyph of Reincarnation's "for each creature that died
 * this way, put a creature card from the graveyard of the player who
 * controlled that creature the last time it became blocked by that Wall".
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import {
  A,
  B,
  cast,
  controller,
  graveyard,
  lands,
  nextTurn,
  pickFromZone,
  ref,
  spawn,
  table,
  toGraveyard,
  toHand,
  zone,
} from "./harness.js";

/** Bob attacks alice with a Hill Giant and Grizzly Bears; her Wall of Stone
 * blocks the Giant. On to the postcombat main phase (rule 506.8d), alice holding priority. */
function afterBlock() {
  const t = table();
  const { game, a, b } = t;
  const wall = spawn(game, "Wall of Stone", A);
  const giant = spawn(game, "Hill Giant", B);
  const bears = spawn(game, "Grizzly Bears", B);
  lands(game, "Forest", 1);
  const glyph = toHand(game, "Glyph of Reincarnation");
  nextTurn(game);
  b.declareAttackersFn = () => [
    { attacker: giant, defender: A },
    { attacker: bears, defender: A },
  ];
  a.declareBlockersFn = () => [{ blocker: wall, attacker: giant }];
  game.advanceUntil((s) => s.turn.step === "postcombat-main" && s.priority.holder === A);
  b.declareAttackersFn = () => [];
  return { ...t, game, wall, giant, bears, glyph };
}

const onBattlefield = (game: Game, id: ObjectId): boolean => zone(game, id) === "battlefield";

describe("Glyph of Reincarnation", () => {
  it("destroys what the Wall blocked and puts a creature card from that player's graveyard onto the battlefield", () => {
    const { game, a, wall, giant, bears, glyph } = afterBlock();
    const angel = toGraveyard(game, "Serra Angel", B);
    const seen = pickFromZone(a, angel);
    cast(game, glyph, { targets: [ref(wall)] });
    expect(onBattlefield(game, bears)).toBe(true);
    expect(zone(game, giant)).toBe("graveyard");
    // The Giant was in Bob's graveyard by then, so it could be chosen too.
    expect([...seen.offered].sort()).toEqual([angel, giant].sort());
    expect(onBattlefield(game, angel)).toBe(true);
    expect(controller(game, angel)).toBe(B);
  });

  it("the creature that died can come back itself", () => {
    const { game, a, wall, giant, glyph } = afterBlock();
    pickFromZone(a, giant);
    cast(game, glyph, { targets: [ref(wall)] });
    const back = game.battlefield.find((id) => game.state.objects[id].cardName === "Hill Giant");
    expect(back).toBeDefined();
    expect(controller(game, back!)).toBe(B);
  });

  it("reads the controller as it became blocked, not as it died", () => {
    const { game, a, wall, giant, glyph } = afterBlock();
    // Alice takes the Giant after the block: it dies under her control, into
    // Bob's graveyard, and it's Bob's graveyard the card comes from.
    game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(giant)]);
    expect(controller(game, giant)).toBe(A);
    const mine = toGraveyard(game, "Serra Angel", A);
    const seen = pickFromZone(a, giant);
    cast(game, glyph, { targets: [ref(wall)] });
    expect(seen.offered).toEqual([giant]);
    expect(zone(game, mine)).toBe("graveyard");
    expect(game.battlefield.some((id) => game.state.objects[id].cardName === "Hill Giant")).toBe(true);
  });

  it("puts nothing back with no creature card in that graveyard", () => {
    const { game, wall, giant, glyph } = afterBlock();
    // The Giant is exiled instead of dying, so it didn't die this way.
    game.debugMove(giant, "exile");
    cast(game, glyph, { targets: [ref(wall)] });
    expect(graveyard(game, B)).toEqual([]);
  });

  it("can't be cast before combat", () => {
    const { game } = table();
    spawn(game, "Wall of Stone", A);
    lands(game, "Forest", 1);
    const glyph = toHand(game, "Glyph of Reincarnation");
    const wall = game.battlefield.find((id) => game.state.objects[id].cardName === "Wall of Stone")!;
    expect(() => cast(game, glyph, { targets: [ref(wall)] })).toThrow();
  });
});

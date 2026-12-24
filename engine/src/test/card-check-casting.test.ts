import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, cast, lands, life, spawn, table, toHand, zone } from "./harness.js";

/**
 * Faults in the ways to cast a card, and in what a card being cast is, found
 * when the most played cards were read against their official text and rulings
 * (2026-12-23).
 */
type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;
/** The ways to cast `card` that `player` is offered now. */
const castsOf = (game: Game, card: ObjectId, player: PlayerId = A): CastOffer[] =>
  game.legalActions(player).filter((o): o is CastOffer => o.kind === "cast-spell" && o.card === card);

describe("Defiler of Vigor: the life may be paid for the green permanent spell being cast", () => {
  /** Alice's Defiler, `n` Forests, and `name` in her hand. */
  const under = (name: string, n: number) => {
    const { game } = table();
    const defiler = spawn(game, "Defiler of Vigor");
    lands(game, "Forest", n);
    return { game, defiler, card: toHand(game, name) };
  };

  it("offers no life on an Adventure's sorcery (rule 715.3b)", () => {
    const { game, card } = under("Lovestruck Beast", 3);
    const offers = castsOf(game, card);
    // The Beast is a green permanent spell; Heart's Desire is a sorcery.
    expect(offers.filter((o) => (o.face ?? 0) === 0).map((o) => o.optionalLife !== undefined).sort()).toEqual([false, true]);
    expect(offers.filter((o) => o.face === 1).map((o) => o.optionalLife)).toEqual([undefined]);
  });

  it("offers it on a prototyped green spell, and not on the colourless one the card is otherwise (rule 718.3b)", () => {
    const { game, defiler, card } = under("Rootwire Amalgam", 1);
    // {1}{G} prototyped: {1} and 2 life pay for it.
    expect(castsOf(game, card).map((o) => [o.prototype, o.optionalLife])).toEqual([[true, [defiler]]]);
    cast(game, card, { prototype: true, optionalLife: [defiler] });
    expect([zone(game, card), life(game)]).toEqual(["battlefield", 18]);
    // Cast whole it's {5} and no colour: nothing to pay life for.
    const whole = under("Rootwire Amalgam", 5);
    expect(castsOf(whole.game, whole.card).filter((o) => o.prototype !== true).map((o) => o.optionalLife)).toEqual([undefined]);
  });

  it("offers it on the green back face of a modal double-faced card (rule 712.11c)", () => {
    // Lisette, Dean of the Root ({2}{G}{G}) is the back of Valentin, Dean of the Vein ({B}).
    const { game, defiler, card } = under("Valentin, Dean of the Vein", 3);
    expect(castsOf(game, card).map((o) => [o.face, o.optionalLife])).toEqual([[1, [defiler]]]);
    cast(game, card, { face: 1, optionalLife: [defiler] });
    expect([zone(game, card), life(game)]).toEqual(["battlefield", 18]);
  });
});

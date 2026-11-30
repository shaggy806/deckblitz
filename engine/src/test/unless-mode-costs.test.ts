/**
 * An `unless` with a mana option beside another option: each option's mana is
 * that option's own cost (`ModeOption.cost`), paid only when it's the one
 * chosen (rule 118.3: a player pays the cost they chose, in full). Thrull
 * Wizard's "unless that spell's controller pays {B} or {3}".
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, activate, cast, lands, ref, settle, spawn, table, toHand, zone } from "./harness.js";

function setUp(): { game: Game; ritual: ObjectId; swamps: ObjectId[] } {
  const { game } = table();
  lands(game, "Swamp", 3);
  const wizard = spawn(game, "Thrull Wizard");
  const swamps = lands(game, "Swamp", 4, B);
  // Alice holds priority on a spell of her own, so Bob can respond.
  cast(game, toHand(game, "Duress"), { settle: false, targets: [ref(B)] });
  game.dispatch({ type: "pass-priority", player: A });
  const ritual = toHand(game, "Dark Ritual", B);
  cast(game, ritual, { player: B, settle: false });
  game.dispatch({ type: "pass-priority", player: B });
  activate(game, wizard, 0, { targets: [ref(ritual)], settle: false });
  game.advanceUntil((s) => s.awaiting !== null);
  return { game, ritual, swamps };
}

const untapped = (game: Game, ids: readonly ObjectId[]): number => ids.filter((id) => !game.state.objects[id].tapped).length;

describe("an unless's mana option beside another", () => {
  it("paying {3} pays three, not the {B} beside it", () => {
    const { game, ritual, swamps } = setUp();
    const asked = game.state.awaiting;
    expect(asked?.kind).toBe("choose-modes");
    if (asked?.kind !== "choose-modes") return;
    expect(asked.player).toBe(B);
    const three = asked.modes.findIndex((m) => m.text === "Pay {3}");
    game.dispatch({ type: "choose-modes", player: B, modes: [three] });
    expect(untapped(game, swamps)).toBe(0);
    settle(game);
    // Paid, so not countered: it resolved.
    expect(zone(game, ritual)).toBe("graveyard");
  });

  it("paying {B} pays one", () => {
    const { game, swamps } = setUp();
    const asked = game.state.awaiting;
    if (asked?.kind !== "choose-modes") throw new Error("expected a question");
    const black = asked.modes.findIndex((m) => m.text === "Pay {B}");
    game.dispatch({ type: "choose-modes", player: B, modes: [black] });
    expect(untapped(game, swamps)).toBe(2);
  });
});

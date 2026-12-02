/**
 * The freed-card queue's stale records, re-read: cards whose every recorded
 * need was built after their triage.
 */
import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, cast, graveyard, lands, nextTurn, ref, settle, table, toHand, zone } from "./harness.js";

const EXTRAS = ["via", "graveyardGrant", "face", "free", "kicked"];

const offered = (game: Game, card: ObjectId, player: PlayerId = A) =>
  game.legalActions(player).find((o) => o.kind === "cast-spell" && o.card === card) as
    | (Record<string, unknown> & { kind: string })
    | undefined;

function castOffered(game: Game, card: ObjectId, player: PlayerId = A): void {
  const offer = offered(game, card, player);
  if (offer === undefined) throw new Error("not offered");
  const extra = Object.fromEntries(EXTRAS.filter((k) => offer[k] !== undefined).map((k) => [k, offer[k]]));
  game.dispatch({ type: "cast-spell", player, card, targets: [], ...extra } as Action);
  settle(game);
}

/** Bob casts `name` in his main phase; Alice answers with Thranduil's Decree. */
function decreeOn(game: Game, name: string, targets: Parameters<typeof cast>[2]["targets"] = []): ObjectId {
  nextTurn(game);
  lands(game, "Taiga", 3, B);
  lands(game, "Island", 6);
  const spell = toHand(game, name, B);
  cast(game, spell, { player: B, targets, settle: false });
  game.dispatch({ type: "pass-priority", player: B });
  cast(game, toHand(game, "Thranduil's Decree"), { targets: [ref(spell)] });
  return spell;
}

describe("Thranduil's Decree", () => {
  it("a permanent spell is exiled, and its counterer may cast it free while it stays there", () => {
    const { game } = table();
    const bears = decreeOn(game, "Grizzly Bears");
    expect(zone(game, bears)).toBe("exile");
    // Bob's: no permission for him.
    expect(offered(game, bears, B)).toBeUndefined();
    nextTurn(game);
    const untapped = (): number =>
      game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].controller === A && !game.state.objects[id].tapped).length;
    const before = untapped();
    castOffered(game, bears);
    expect(zone(game, bears)).toBe("battlefield");
    expect(game.state.objects[bears].controller).toBe(A);
    // Without paying its mana cost: no land was tapped, and the Bears are here untapped.
    expect(untapped()).toBe(before + 1);
  });

  it("a nonpermanent spell goes to its owner's graveyard, and nobody may cast it", () => {
    const { game } = table();
    const bolt = decreeOn(game, "Lightning Bolt", [ref(A)]);
    expect(zone(game, bolt)).toBe("graveyard");
    expect(graveyard(game, B)).toContain(bolt);
    expect(game.state.objects[bolt].playPermission).toBeUndefined();
    nextTurn(game);
    expect(offered(game, bolt)).toBeUndefined();
  });
});

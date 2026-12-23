/**
 * What a read of the whole code found on 2026-12-23 in how the bots read a
 * card: one question asked of it in several places, each of which knew some of
 * the ways a card can say it.
 */
import { describe, expect, it } from "vitest";

import type { Action, LegalAction } from "../actions.js";
import { aimOffer } from "../bot/eval-bot.js";
import { isRemoval } from "../bot/features.js";
import { HeuristicBotController, sweepsOf } from "../controller.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import type { GameState } from "../state.js";
import { offerPolarities } from "../target-polarity.js";
import { A, B, lands, table, toGraveyard, toHand } from "./harness.js";

type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;

/** The ways Alice may cast `card` now. */
const offersOf = (game: Game, card: ObjectId): CastOffer[] =>
  game.legalActions(A).filter((o): o is CastOffer => o.kind === "cast-spell" && o.card === card);

/** The one of them that is `way`: the kicked, the overloaded, a face's. */
function offerOf(game: Game, card: ObjectId, way: Partial<Pick<CastOffer, "face" | "kicked" | "overload">> = {}): CastOffer {
  const found = offersOf(game, card).filter((o) => o.kicked === way.kicked && o.overload === way.overload && (way.face === undefined || o.face === way.face));
  expect(found).toHaveLength(1);
  return found[0];
}

/** What v2 would aim the first slot of `offer` at first. */
function aimedFirst(game: Game, offer: LegalAction): string {
  const aimed = aimOffer(game.state, game.registry, A, offer);
  const first = aimed.kind === "cast-spell" ? aimed.targetOptions[0]?.[0] : undefined;
  return first?.kind === "object" ? game.state.objects[first.object].cardName : String(first?.player);
}

/** v1's rules for holding and turning down a cast, which it keeps to itself. */
class Asked extends HeuristicBotController {
  readonly casts = (state: GameState, offer: CastOffer): Action => this.toCastSpell(state, offer);
}
const asked = (game: Game): Asked => new Asked(A, game.registry);

describe("a pump counted by an amount with a hyphen in its words", () => {
  it("lowers nothing: no removal, and no board wipe", () => {
    const { registry } = table().game;
    // "mana-value", "life-gained" and "returned-to-hand" had the minus.
    for (const name of ["Accelerated Mutation", "Fortifying Draught", "Plow Through Reito"]) expect(isRemoval(registry.get(name)), name).toBe(false);
    expect(sweepsOf(registry.get("Charge Across the Araba").effect)).toEqual([]);
    for (const name of ["Dismember", "Death Wind"]) expect(isRemoval(registry.get(name)), name).toBe(true);
    expect(sweepsOf(registry.get("Toxic Deluge").effect)).toHaveLength(1);
  });
});

describe("a creature card taken from a graveyard and helped", () => {
  it("is the best there: Fated Return's gains indestructible as it comes", () => {
    const { game } = table({ life: 40 });
    lands(game, "Swamp", 7);
    for (const name of ["Grizzly Bears", "Shivan Dragon"]) toGraveyard(game, name, B);
    const offer = offerOf(game, toHand(game, "Fated Return"));
    expect(offerPolarities(game.registry, offer)).toEqual(["take"]);
    expect(aimedFirst(game, offer)).toBe("Shivan Dragon");
    const action = asked(game).casts(game.state, offer);
    const target = action.type === "cast-spell" ? action.targets?.[0] : undefined;
    expect(target?.kind === "object" && game.state.objects[target.object].cardName).toBe("Shivan Dragon");
  });
});

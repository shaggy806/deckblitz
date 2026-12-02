/**
 * A permanent tapped for mana producing another type in place of one type
 * only (rules 106.12b, 614.1a) — `ManaProductionRule.insteadOf`: Quarum
 * Trench Gnomes's "if target Plains is tapped for mana, it produces colorless
 * mana instead of white mana", lasting indefinitely. Mana of any other type
 * the Plains makes stays as it is (its ruling).
 */

import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { changeDefinitionText } from "../text-change.js";
import { A, B, activate, cast, hand, nextTurn, registryOf, spawn, table, toHand } from "./harness.js";

const pool = (game: Game, player: PlayerId = A): string =>
  game.state.players[player].manaPool
    .map((u) => u.type)
    .sort()
    .join("");

type Activate = Extract<LegalAction, { kind: "activate-ability" }>;
const manaOffers = (game: Game, land: ObjectId, player: PlayerId = A): Activate[] =>
  game.legalActions(player).filter((a): a is Activate => a.kind === "activate-ability" && a.source === land);

/** Taps a land for mana by hand; `pick` chooses the offer whose colours match. */
const tapForMana = (game: Game, land: ObjectId, player: PlayerId = A, pick?: string): void => {
  const offers = manaOffers(game, land, player);
  const offer = pick === undefined ? offers[0] : offers.find((o) => (o.manaColors ?? []).join("") === pick);
  if (offer === undefined) throw new Error(`no mana ability offered (${pick ?? "any"})`);
  game.dispatch({
    type: "activate-ability",
    player,
    source: land,
    abilityIndex: offer.abilityIndex,
    targets: [],
    ...(offer.manaColors !== undefined ? { manaColors: offer.manaColors } : {}),
  });
};

describe("Quarum Trench Gnomes", () => {
  it("the target Plains taps for {C}, whoever taps it, on later turns too; another Plains is untouched", () => {
    const { game } = table();
    const gnomes = spawn(game, "Quarum Trench Gnomes");
    const bobs = spawn(game, "Plains", B);
    const mine = spawn(game, "Plains");
    activate(game, gnomes, 0, { targets: [{ kind: "object", object: bobs }] });
    tapForMana(game, mine);
    expect(pool(game)).toBe("W");
    nextTurn(game); // bob's
    tapForMana(game, bobs, B);
    expect(pool(game, B)).toBe("C");
    nextTurn(game);
    nextTurn(game); // bob's again: still
    tapForMana(game, bobs, B);
    expect(pool(game, B)).toBe("C");
  });

  /** What each of a fresh Tundra's mana abilities makes under the Gnomes. */
  const tundraMakes = (): string[] => {
    const made: string[] = [];
    for (let i = 0; ; i += 1) {
      const { game } = table();
      const gnomes = spawn(game, "Quarum Trench Gnomes");
      const tundra = spawn(game, "Tundra");
      activate(game, gnomes, 0, { targets: [{ kind: "object", object: tundra }] });
      const offer = manaOffers(game, tundra)[i];
      if (offer === undefined) return made;
      game.dispatch({ type: "activate-ability", player: A, source: tundra, abilityIndex: offer.abilityIndex, targets: [] });
      made.push(pool(game));
    }
  };

  it("only white changes: a Plains Island taps for {C} or {U}, never {W}", () => {
    expect(tundraMakes().sort()).toEqual(["C", "U"]);
  });

  it("an 'any color' ability of the Plains: a colour it keeps as picked, white as {C}", () => {
    const { game } = table();
    spawn(game, "Chromatic Lantern");
    const gnomes = spawn(game, "Quarum Trench Gnomes");
    const plains = spawn(game, "Plains");
    activate(game, gnomes, 0, { targets: [{ kind: "object", object: plains }] });
    tapForMana(game, plains, A, "G");
    expect(pool(game)).toBe("G");
    const { game: game2 } = table();
    spawn(game2, "Chromatic Lantern");
    const gnomes2 = spawn(game2, "Quarum Trench Gnomes");
    const plains2 = spawn(game2, "Plains");
    activate(game2, gnomes2, 0, { targets: [{ kind: "object", object: plains2 }] });
    tapForMana(game2, plains2, A, "W");
    expect(pool(game2)).toBe("C");
  });

  it("the auto-payer pays {U} with the Plains Island, and can't pay {W} with it", () => {
    const { game } = table();
    const gnomes = spawn(game, "Quarum Trench Gnomes");
    const tundra = spawn(game, "Tundra");
    activate(game, gnomes, 0, { targets: [{ kind: "object", object: tundra }] });
    const opt = toHand(game, "Opt");
    const swords = toHand(game, "Swords to Plowshares");
    const bear = spawn(game, "Grizzly Bears", B);
    expect(() => cast(game, swords, { targets: [{ kind: "object", object: bear }] })).toThrow();
    cast(game, opt);
    expect(hand(game)).not.toContain(opt);
  });

  it("'white' is a colour word a text change reaches (rule 612.2)", () => {
    const def = registryOf(table().game).get("Quarum Trench Gnomes");
    const changed = changeDefinitionText(def, [{ from: "white", to: "blue" }]);
    const effect = changed.activated[0].effect;
    expect(effect?.kind === "player-effect" ? effect.manaProduction?.insteadOf : undefined).toEqual(["U"]);
  });

  it("a Plains that left and came back is a new object, and taps for {W} (rule 400.7)", () => {
    const { game } = table();
    const gnomes = spawn(game, "Quarum Trench Gnomes");
    const plains = spawn(game, "Plains");
    activate(game, gnomes, 0, { targets: [{ kind: "object", object: plains }] });
    game.debugMove(plains, "exile");
    game.debugMove(plains, "battlefield");
    tapForMana(game, plains);
    expect(pool(game)).toBe("W");
  });
});

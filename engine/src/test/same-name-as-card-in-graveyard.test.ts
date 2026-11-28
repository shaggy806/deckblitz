/**
 * "Search your library for an instant or sorcery card with the same name as
 * a card in your graveyard" (Frostpyre Arcanist): a search filter's
 * `sameNameWith: { graveyard: { ownedBy: "you" } }`, bound to those names as
 * the trigger resolves (rule 201.2a). An opponent's graveyard names nothing.
 */
import { describe, expect, it } from "vitest";

import type { ObjectId } from "../primitives.js";
import { A, B, cast, enter, hand, lands, table, toGraveyard, toHand, toLibrary, zone } from "./harness.js";

describe("Frostpyre Arcanist", () => {
  it("finds only an instant or sorcery named like a card in its controller's graveyard", () => {
    const { game, a } = table();
    toGraveyard(game, "Opt");
    toGraveyard(game, "Grizzly Bears");
    toGraveyard(game, "Counterspell", B);
    const opt = toLibrary(game, "Opt");
    toLibrary(game, "Counterspell");
    toLibrary(game, "Grizzly Bears");
    let offered: readonly ObjectId[] = [];
    a.chooseFromZoneFn = (_view, eligible) => {
      offered = eligible;
      return eligible.slice(0, 1);
    };
    enter(game, "Frostpyre Arcanist");
    expect(offered).toEqual([opt]);
    expect(zone(game, opt)).toBe("hand");
    expect(hand(game, A)).toContain(opt);
  });

  it("costs {1} less with a Giant or a Wizard, and only {1} with several", () => {
    const { game } = table();
    lands(game, "Island", 3);
    const arcanist = toHand(game, "Frostpyre Arcanist");
    const refusal = () => game.canDispatch({ type: "cast-spell", player: A, card: arcanist, targets: [] });
    expect(refusal()).not.toBeNull(); // {4}{U} with three Islands
    enter(game, "Frostpyre Arcanist");
    enter(game, "Frostpyre Arcanist");
    expect(refusal()).not.toBeNull(); // {3}{U}, not {2}{U}, with two Giant Wizards
    lands(game, "Island", 1);
    cast(game, arcanist);
    expect(zone(game, arcanist)).toBe("battlefield");
  });
});

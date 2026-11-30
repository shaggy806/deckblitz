/**
 * A merged or melded permanent put into a graveyard puts every card it was
 * there (rules 712.21, 730.3), so "whenever one or more [kind] cards are put
 * into your graveyard" sees each of them — the land card of a melded
 * Hanweir, the Writhing Township among them.
 */
import { describe, expect, it } from "vitest";

import { printedCardName } from "../state.js";
import { A, activate, destroy, lands, spawn, table, tokensNamed } from "./harness.js";

describe("a melded permanent put into a graveyard", () => {
  it("counts its land card for Crawling Sensation's \"one or more land cards\" (rule 712.21)", () => {
    const { game } = table();
    spawn(game, "Crawling Sensation");
    const battlements = spawn(game, "Hanweir Battlements");
    spawn(game, "Hanweir Garrison");
    lands(game, "Mountain", 5);
    activate(game, battlements, 2);
    const township = game.battlefield.find(
      (id) => printedCardName(game.state.objects[id]) === "Hanweir, the Writhing Township",
    )!;
    expect(township).toBeDefined();
    destroy(game, township);
    const names = game.state.zones.perPlayer[A].graveyard.map((id) => game.state.objects[id].cardName).sort();
    expect(names).toEqual(["Hanweir Battlements", "Hanweir Garrison"]);
    expect(tokensNamed(game, "Insect Token", A)).toBe(1);
  });
});

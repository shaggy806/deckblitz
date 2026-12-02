/**
 * Grim Reminder: a find revealed that stays in the library (`search-library`
 * `destination: "stay"`), and "each opponent who cast a spell this turn with
 * the same name as that card" — a `for-each-player` `whoIf` of `cast-this-turn`
 * with `sameNameWith: 0`, bound to the find's name (rule 201.2a), each spell
 * read as it was cast.
 */
import { describe, expect, it } from "vitest";
import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";
import { A, B, C, cast, lands, life, pickFromZone, table, toHand, toLibrary, toStep, zone } from "./harness.js";

describe("Grim Reminder", () => {
  it("takes 6 life from each opponent who cast a spell of the revealed card's name, and leaves the card in the library", () => {
    const { game, a } = table({ players: 3 });
    lands(game, "Swamp", 3);
    lands(game, "Forest", 2, B);
    const find = toLibrary(game, "Grizzly Bears");
    toLibrary(game, "Llanowar Elves");
    const reminder = toHand(game, "Grim Reminder");
    toStep(game, "precombat-main", B);
    cast(game, toHand(game, "Grizzly Bears", B), { player: B });
    passTo(game, A);
    const seen = pickFromZone(a, find);
    cast(game, reminder);
    expect(seen.offered).toContain(find);
    expect(life(game, B)).toBe(14);
    expect(life(game, C)).toBe(20);
    expect(life(game, A)).toBe(20);
    expect(zone(game, find)).toBe("library");
  });

  it("takes nothing from an opponent whose spells don't share the name", () => {
    const { game, a } = table({ players: 3 });
    lands(game, "Swamp", 3);
    lands(game, "Forest", 2, B);
    const find = toLibrary(game, "Llanowar Elves");
    const reminder = toHand(game, "Grim Reminder");
    toStep(game, "precombat-main", B);
    cast(game, toHand(game, "Grizzly Bears", B), { player: B });
    passTo(game, A);
    pickFromZone(a, find);
    cast(game, reminder);
    expect(life(game, B)).toBe(20);
    expect(zone(game, find)).toBe("library");
  });

  it("finding nothing names nothing", () => {
    const { game, a } = table({ players: 3 });
    lands(game, "Swamp", 3);
    lands(game, "Forest", 2, B);
    const reminder = toHand(game, "Grim Reminder");
    toStep(game, "precombat-main", B);
    cast(game, toHand(game, "Grizzly Bears", B), { player: B });
    passTo(game, A);
    pickFromZone(a);
    cast(game, reminder);
    expect(life(game, B)).toBe(20);
    expect(zone(game, reminder)).toBe("graveyard");
  });
});

/** Every other seat passes until `player` holds priority. */
function passTo(game: Game, player: PlayerId): void {
  while (game.state.priority.holder !== player) {
    game.dispatch({ type: "pass-priority", player: game.state.priority.holder! });
  }
}

/**
 * "A name originally printed in the [set] expansion" — `CardFilter.
 * nameOriginallyPrintedIn`, read off `cards/original-set.ts` (generated from
 * `release-date.ts`'s first printings by `gen:original-sets`). Apocalypse
 * Chime (Homelands, destroy), Golgothian Sylex (Antiquities, sacrifice) and
 * City in a Bottle (Arabian Nights: a state trigger, rule 603.8, and a cast
 * and play-land prohibition) are the proving cards. Tokens stay; a reprinted
 * card counts by its first printing.
 */
import { describe, expect, it } from "vitest";

import { invalidateComputedCache } from "../characteristics.js";
import { matchesFilter } from "../filter.js";
import type { Game } from "../game.js";
import { ORIGINALLY_PRINTED_IN, originallyPrintedIn } from "../cards/original-set.js";
import { FIRST_PRINTED } from "../cards/release-date.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, activate, enter, lands, spawn, table, toHand, zone } from "./harness.js";

const castRefusal = (game: Game, player: PlayerId, card: ObjectId): string | null =>
  game.canDispatch({ type: "cast-spell", player, card, targets: [] });

const asToken = (game: Game, id: ObjectId): void => {
  (game.state.objects[id] as { isToken: boolean }).isToken = true;
  invalidateComputedCache();
};

describe("the original-set table", () => {
  it("is each set's release day in release-date.ts", () => {
    // Rerun `gen:original-sets` after `gen:release-dates` if this fails.
    expect(new Set(ORIGINALLY_PRINTED_IN.hml)).toEqual(new Set(FIRST_PRINTED["1995-10-01"]));
    expect(new Set(ORIGINALLY_PRINTED_IN.arn)).toEqual(new Set(FIRST_PRINTED["1993-12-17"]));
    expect(new Set(ORIGINALLY_PRINTED_IN.atq)).toEqual(new Set(FIRST_PRINTED["1994-03-04"]));
  });

  it("counts a card by its first printing, not a later one", () => {
    expect(originallyPrintedIn("Apocalypse Chime", "hml")).toBe(true);
    // Kird Ape, reprinted in Revised and since, was first printed in Arabian Nights.
    expect(originallyPrintedIn("Kird Ape", "arn")).toBe(true);
    expect(originallyPrintedIn("Ornithopter", "atq")).toBe(true);
    expect(originallyPrintedIn("Ornithopter", "hml")).toBe(false);
    expect(originallyPrintedIn("Grizzly Bears", "arn")).toBe(false);
  });

  it("matches by the name a permanent has, and a face-down one has none", () => {
    const { game } = table();
    const scroll = spawn(game, "Sengir Autocrat");
    expect(matchesFilter(game.state, game.registry, scroll, { nameOriginallyPrintedIn: "hml" }, { you: A })).toBe(true);
    (game.state.objects[scroll] as { faceDown?: unknown }).faceDown = { kind: "morph" };
    invalidateComputedCache();
    expect(matchesFilter(game.state, game.registry, scroll, { nameOriginallyPrintedIn: "hml" }, { you: A })).toBe(false);
  });
});

describe("Apocalypse Chime", () => {
  it("destroys every nontoken Homelands permanent, whoever controls it, and nothing else", () => {
    const { game } = table();
    lands(game, "Plains", 2);
    const chime = spawn(game, "Apocalypse Chime");
    const autocrat = spawn(game, "Sengir Autocrat");
    const trader = spawn(game, "Dwarven Trader", B);
    const token = spawn(game, "Dwarven Trader", B);
    asToken(game, token);
    const bears = spawn(game, "Grizzly Bears", B);
    const ornithopter = spawn(game, "Ornithopter", B);
    activate(game, chime);
    expect(zone(game, chime)).toBe("graveyard");
    expect(zone(game, autocrat)).toBe("graveyard");
    expect(zone(game, trader)).toBe("graveyard");
    expect(zone(game, token)).toBe("battlefield");
    expect(zone(game, bears)).toBe("battlefield");
    expect(zone(game, ornithopter)).toBe("battlefield");
  });
});

describe("Golgothian Sylex", () => {
  it("has each nontoken Antiquities permanent sacrificed, itself among them", () => {
    const { game } = table();
    lands(game, "Plains", 1);
    const sylex = spawn(game, "Golgothian Sylex");
    const ornithopter = spawn(game, "Ornithopter", B);
    const factory = spawn(game, "Mishra's Factory");
    const autocrat = spawn(game, "Sengir Autocrat", B);
    activate(game, sylex);
    expect(zone(game, sylex)).toBe("graveyard");
    expect(zone(game, ornithopter)).toBe("graveyard");
    expect(zone(game, factory)).toBe("graveyard");
    expect(zone(game, autocrat)).toBe("battlefield");
  });
});

describe("City in a Bottle", () => {
  it("has each other nontoken Arabian Nights permanent sacrificed, once, and leaves itself and tokens", () => {
    const { game } = table();
    const city = spawn(game, "City in a Bottle");
    const ape = spawn(game, "Kird Ape", B);
    const brass = spawn(game, "City of Brass");
    const token = spawn(game, "Erhnam Djinn", B);
    asToken(game, token);
    // An announced entry: the state-based check (and with it rule 603.8's) runs.
    const bears = enter(game, "Grizzly Bears", B);
    expect(zone(game, ape)).toBe("graveyard");
    expect(zone(game, brass)).toBe("graveyard");
    expect(zone(game, city)).toBe("battlefield");
    expect(zone(game, token)).toBe("battlefield");
    expect(zone(game, bears)).toBe("battlefield");
  });

  it("triggers again for one that arrives later", () => {
    const { game } = table();
    spawn(game, "City in a Bottle");
    const bears = enter(game, "Grizzly Bears", B);
    expect(zone(game, bears)).toBe("battlefield");
    const djinn = enter(game, "Serendib Efreet", B);
    expect(zone(game, djinn)).toBe("graveyard");
    const ape = enter(game, "Kird Ape");
    expect(zone(game, ape)).toBe("graveyard");
  });

  it("stops anyone casting an Arabian Nights spell or playing an Arabian Nights land", () => {
    const { game } = table();
    lands(game, "Forest", 4);
    spawn(game, "City in a Bottle", B);
    expect(castRefusal(game, A, toHand(game, "Kird Ape"))).toMatch(/City in a Bottle/);
    expect(castRefusal(game, A, toHand(game, "Grizzly Bears"))).toBeNull();
    const brass = toHand(game, "City of Brass");
    expect(game.canDispatch({ type: "play-land", player: A, card: brass })).toMatch(/City in a Bottle/);
    expect(game.canDispatch({ type: "play-land", player: A, card: toHand(game, "Forest") })).toBeNull();
    // City in a Bottle is an Arabian Nights card itself.
    expect(castRefusal(game, A, toHand(game, "City in a Bottle"))).toMatch(/City in a Bottle/);
  });
});

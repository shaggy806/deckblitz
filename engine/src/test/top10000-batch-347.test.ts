/**
 * Batch 347: the last of Unfinity's sticker cards (rule 123) — a sticker on
 * a card in a graveyard (123.5), stickers counted there, a blank joined to a
 * word by a hyphen (123.6a), "choose a letter", an enchantment becoming an
 * Aura.
 *
 * The table doesn't shuffle, so a player has the first three sheets:
 * Trendy Circus Pirate, Phyrexian Midway Bamboozle and Demonic Tourist Laser.
 */
import { describe, expect, it } from "vitest";

import type { Action, LegalAction } from "../actions.js";
import type { ScriptedController } from "../controller.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { nameOf, playerCountersHeld } from "../state.js";
import type { StickerKind } from "../stickers.js";

import {
  A,
  activate,
  attack,
  cast,
  counters,
  destroy,
  enter,
  graveyard,
  keywords,
  lands,
  pickFromZone,
  pt,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  toStep,
  types,
  zone,
} from "./harness.js";

const SHEETS = [
  "Trendy Circus Pirate",
  "Phyrexian Midway Bamboozle",
  "Demonic Tourist Laser",
  "Night Brushwagg Ringmaster",
  "Zombie Cheese Magician",
  "Carnival Elephant Meteor",
  "Happy Dead Squirrel",
  "Slimy Burrito Illusion",
  "Spooky Clown Mox",
  "Mystic Doom Sandwich",
];

type Offer = Extract<LegalAction, { kind: "put-sticker" }>;

/** The seat puts these stickers in turn: the one reading each text, or, for a
 * kind alone, the first of that kind offered; `null` puts none. */
function putEach(seat: ScriptedController, ...picks: readonly ({ kind: StickerKind; text?: string; position?: number } | null)[]): void {
  let next = 0;
  seat.putStickerFn = (_view: unknown, offer: Offer) => {
    const pick = picks[next++] ?? null;
    if (pick === null) return { sticker: null, position: 0 };
    const s = offer.stickers.find((o) => o.kind === pick.kind && (pick.text === undefined || o.text === pick.text));
    if (s === undefined) throw new Error(`${pick.text ?? pick.kind} wasn't offered`);
    return { sticker: { sheet: s.sheet, kind: pick.kind, index: s.index }, position: pick.position ?? 0 };
  };
}

const tickets = (game: Game): number => playerCountersHeld(game.state, A, "ticket");
const stickersOn = (game: Game, id: ObjectId): number => game.state.objects[id].stickers?.length ?? 0;
const setup = () => table({ stickerSheets: SHEETS });

describe("Scampire", () => {
  it("puts a sticker on a creature card in your graveyard, not a target (rule 123.5)", () => {
    const { game, a } = setup();
    const bears = toGraveyard(game, "Grizzly Bears");
    const bolt = toGraveyard(game, "Lightning Bolt");
    const seen = pickFromZone(a, bears);
    putEach(a, { kind: "name", text: "Trendy" });
    enter(game, "Scampire");
    expect(seen.offered).toContain(bears);
    expect(seen.offered).not.toContain(bolt);
    expect(tickets(game)).toBe(1);
    expect(stickersOn(game, bears)).toBe(1);
    expect(nameOf(game.state.objects[bears])).toBe("Trendy Grizzly Bears");
  });

  it("returns a stickered creature card with haste, exiled at the next end step", () => {
    const { game, a } = setup();
    const bears = toGraveyard(game, "Grizzly Bears");
    const plain = toGraveyard(game, "Grizzly Bears");
    pickFromZone(a, bears);
    putEach(a, { kind: "name", text: "Trendy" });
    const scampire = enter(game, "Scampire");
    lands(game, "Swamp", 4);
    expect(() => activate(game, scampire, 0, { targets: [{ kind: "object", object: plain }] })).toThrow();
    activate(game, scampire, 0, { targets: [{ kind: "object", object: bears }] });
    expect(zone(game, bears)).toBe("battlefield");
    expect(keywords(game, bears).has("haste")).toBe(true);
    toStep(game, "end");
    settle(game);
    expect(zone(game, bears)).toBe("exile");
  });
});

describe("Roxi, Publicist to the Stars", () => {
  it("two art stickers, and its power counts them on permanents and in the graveyard", () => {
    const { game, a } = setup();
    const bears = spawn(game, "Grizzly Bears");
    a.choosePermanentsFn = () => [bears];
    putEach(a, { kind: "art" }, { kind: "art" });
    const roxi = enter(game, "Roxi, Publicist to the Stars");
    expect(stickersOn(game, bears)).toBe(2);
    expect(pt(game, roxi).power).toBe(1);
    const other = spawn(game, "Grizzly Bears");
    game.state.objects[other].stickers = [{ ...game.state.objects[bears].stickers![1] }];
    expect(pt(game, roxi).power).toBe(2);
    destroy(game, bears);
    expect(graveyard(game)).toContain(bears);
    expect(pt(game, roxi).power).toBe(2);
  });
});

describe("_____-o-saurus", () => {
  it("the sticker fills the blank of its one word, and each unique vowel is a +1/+1 counter", () => {
    const { game, a } = setup();
    putEach(a, { kind: "name", text: "Bamboozle" });
    const saurus = enter(game, "_____-o-saurus");
    expect(nameOf(game.state.objects[saurus])).toBe("Bamboozle-o-saurus");
    // a, o and e.
    expect(counters(game, saurus, "+1/+1")).toBe(3);
  });
});

describe("_____ _____ Rocketship", () => {
  it("two name stickers; attacking, a letter chosen pumps it for each sticker beginning with it", () => {
    const { game, a } = setup();
    putEach(a, { kind: "name", text: "Pirate" }, { kind: "name", text: "Phyrexian", position: 1 });
    const ship = enter(game, "_____ _____ Rocketship");
    expect(nameOf(game.state.objects[ship])).toBe("Pirate Phyrexian Rocketship");
    game.state.objects[ship].summoningSick = false;
    const bears = spawn(game, "Grizzly Bears");
    const crew: Action = { type: "activate-ability", player: A, source: ship, abilityIndex: 0, targets: [], tap: [bears] };
    game.dispatch(crew);
    settle(game);
    const asked: string[][] = [];
    a.chooseCreatureTypeFn = (_view, _source, options) => {
      asked.push([...options]);
      return "P";
    };
    attack(game, a, [ship]);
    expect(asked[0]).toHaveLength(26);
    expect(pt(game, ship)).toEqual({ power: 4, toughness: 5 });
  });
});

describe("Last Voyage of the _____", () => {
  it("becomes an Aura on a creature returned from your graveyard, +2/+0 for a short sticker", () => {
    const { game, a } = setup();
    const bears = toGraveyard(game, "Grizzly Bears");
    pickFromZone(a, bears);
    putEach(a, { kind: "name", text: "Pirate" });
    lands(game, "Swamp", 4);
    const voyage = toHand(game, "Last Voyage of the _____");
    cast(game, voyage);
    expect(zone(game, bears)).toBe("battlefield");
    expect(types(game, voyage)).toContain("enchantment");
    expect(game.state.objects[voyage].attachedTo).toBe(bears);
    expect(pt(game, bears)).toEqual({ power: 4, toughness: 2 });
    destroy(game, voyage);
    expect(zone(game, bears)).toBe("graveyard");
  });

  it("a long sticker gives nothing, and no sticker still returns the creature", () => {
    const { game, a } = setup();
    const bears = toGraveyard(game, "Grizzly Bears");
    pickFromZone(a, bears);
    putEach(a, { kind: "name", text: "Phyrexian" });
    lands(game, "Swamp", 4);
    cast(game, toHand(game, "Last Voyage of the _____"));
    expect(pt(game, bears)).toEqual({ power: 2, toughness: 2 });
    const t = setup();
    const other = toGraveyard(t.game, "Grizzly Bears");
    pickFromZone(t.a, other);
    putEach(t.a, null);
    lands(t.game, "Swamp", 4);
    cast(t.game, toHand(t.game, "Last Voyage of the _____"));
    expect(zone(t.game, other)).toBe("battlefield");
  });
});

/**
 * Batch 346: Unfinity's sticker cards (rule 123), on the sticker subsystem's
 * every kind — tickets ({TK}, rule 107.17) and the ticket costs of ability
 * and power and toughness stickers (123.3c), name stickers read by their
 * letters, art stickers, and "stickered" (123.4).
 *
 * The table doesn't shuffle, so a player has the first three sheets:
 * Trendy Circus Pirate (Deathtouch for 2, Squirrels for 5; 5/1 for 2, 3/6
 * for 3), Phyrexian Midway Bamboozle (an attack trigger making {TK} for 2,
 * undying for 3) and Demonic Tourist Laser (outlast {1} for 2, seven {TK} on
 * dying for 3).
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { ScriptedController } from "../controller.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { playerCountersHeld } from "../state.js";
import type { StickerKind } from "../stickers.js";

import {
  A,
  activate,
  attack,
  B,
  cast,
  counters,
  destroy,
  enter,
  graveyard,
  keywords,
  lands,
  life,
  lightUp,
  pickModes,
  pickPermanents,
  pickTargets,
  pt,
  ref,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  tokensNamed,
  toStep,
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

/** The seat puts the sticker reading `text` (of `kind`), recording what was offered. */
function putThe(seat: ScriptedController, kind: StickerKind, text: string | null): { offered: string[] } {
  const seen = { offered: [] as string[] };
  seat.putStickerFn = (_view: unknown, offer: Offer) => {
    seen.offered = offer.stickers.map((o) => o.text);
    if (text === null) return { sticker: null, position: 0 };
    const s = offer.stickers.find((o) => o.kind === kind && o.text === text);
    if (s === undefined) throw new Error(`${text} wasn't offered: ${seen.offered.join(", ")}`);
    return { sticker: { sheet: s.sheet, kind, index: s.index }, position: 0 };
  };
  return seen;
}

const tickets = (game: Game, player = A): number => playerCountersHeld(game.state, player, "ticket");
const stickersOn = (game: Game, id: ObjectId): number => game.state.objects[id].stickers?.length ?? 0;
const setup = () => table({ stickerSheets: SHEETS });

describe("tickets and ticket costs (rules 107.17, 123.3c)", () => {
  it("Stiltstrider: two tickets pay for Deathtouch on itself, leaving none", () => {
    const { game, a } = setup();
    const self = { id: "" as ObjectId };
    a.choosePermanentsFn = (_view, eligible) => {
      self.id = eligible.find((e) => game.state.objects[e].zone === "battlefield")!;
      return [self.id];
    };
    putThe(a, "ability", "Deathtouch");
    const id = enter(game, "Stiltstrider");
    expect(self.id).toBe(id);
    expect(tickets(game)).toBe(0);
    expect(keywords(game, id).has("deathtouch")).toBe(true);
  });

  it("Minotaur de Force: one ticket doesn't reach a sticker costing two, so it isn't offered", () => {
    const { game, a } = setup();
    const bear = spawn(game, "Grizzly Bears");
    pickPermanents(a, bear);
    const seen = putThe(a, "name", "Trendy");
    enter(game, "Minotaur de Force");
    expect(seen.offered).not.toContain("Deathtouch");
    expect(seen.offered).toContain("Trendy");
    expect(tickets(game)).toBe(1);
  });

  it("Lineprancers: a power and toughness sticker sets the creature's base P/T (123.8)", () => {
    const { game, a } = setup();
    const bear = spawn(game, "Grizzly Bears");
    pickPermanents(a, bear);
    a.putStickerFn = (_view: unknown, offer: Offer) => {
      const s = offer.stickers.find((o) => o.kind === "pt" && o.power === 5 && o.toughness === 1)!;
      return { sticker: { sheet: s.sheet, kind: "pt", index: s.index }, position: 0 };
    };
    enter(game, "Lineprancers");
    expect(pt(game, bear)).toEqual({ power: 5, toughness: 1 });
    expect(tickets(game)).toBe(0);
  });

  it("an ability sticker goes with its creature to the graveyard (123.5)", () => {
    const { game, a } = setup();
    const bear = spawn(game, "Grizzly Bears");
    pickPermanents(a, bear);
    putThe(a, "ability", "Deathtouch");
    enter(game, "Stiltstrider");
    expect(keywords(game, bear).has("deathtouch")).toBe(true);
    destroy(game, bear);
    expect(graveyard(game)).toContain(bear);
    expect(stickersOn(game, bear)).toBe(1);
  });

  it("Phyrexian Midway Bamboozle's first sticker: attacking gets a ticket", () => {
    const { game, a } = setup();
    const self = { id: "" as ObjectId };
    a.choosePermanentsFn = (_view, eligible) => {
      self.id = eligible.find((e) => game.state.objects[e].zone === "battlefield")!;
      return [self.id];
    };
    putThe(a, "ability", "Whenever this creature attacks, you get {TK}.");
    const id = enter(game, "Stiltstrider");
    expect(tickets(game)).toBe(0);
    game.state.objects[id].summoningSick = false;
    attack(game, a, [id]);
    expect(tickets(game)).toBe(1);
  });
});

describe("name stickers read by their letters", () => {
  it("Wolf in _____ Clothing: Phyrexian's four unique vowels reach four targets", () => {
    const { game, a } = setup();
    const foes = [spawn(game, "Grizzly Bears", B), spawn(game, "Grizzly Bears", B)];
    putThe(a, "name", "Phyrexian");
    pickTargets(a, ...foes);
    const wolf = enter(game, "Wolf in _____ Clothing");
    expect(game.state.objects[wolf].stickers?.[0]?.kind).toBe("name");
    for (const f of foes) expect(pt(game, f)).toEqual({ power: 1, toughness: 1 });
  });

  it("Wolf in _____ Clothing: no sticker, no reflexive trigger", () => {
    const { game, a } = setup();
    const foe = spawn(game, "Grizzly Bears", B);
    putThe(a, "name", null);
    pickTargets(a, foe);
    enter(game, "Wolf in _____ Clothing");
    expect(pt(game, foe)).toEqual({ power: 2, toughness: 2 });
  });

  it("_____ Balls of Fire: Bamboozle's two o's deal 2 as the sticker goes on", () => {
    const { game, a } = setup();
    putThe(a, "name", "Bamboozle");
    pickTargets(a, B);
    enter(game, "_____ Balls of Fire");
    expect(life(game, B)).toBe(18);
  });

  it("Make a _____ Splash: Circus's one u taps one creature", () => {
    const { game, a } = setup();
    const foes = [spawn(game, "Grizzly Bears", B), spawn(game, "Grizzly Bears", B)];
    putThe(a, "name", "Circus");
    pickTargets(a, foes[0]);
    enter(game, "Make a _____ Splash");
    expect(game.state.objects[foes[0]].tapped).toBe(true);
    expect(game.state.objects[foes[1]].tapped).toBeFalsy();
  });

  it("Fight the _____ Fight: a nine-letter sticker gives +0/+2, and the creature fights", () => {
    const { game, a } = setup();
    const mine = spawn(game, "Grizzly Bears");
    const foe = spawn(game, "Grizzly Bears", B);
    lands(game, "Forest", 2);
    putThe(a, "name", "Phyrexian");
    pickTargets(a, foe);
    cast(game, toHand(game, "Fight the _____ Fight"), { targets: [ref(mine)] });
    expect(zone(game, foe)).toBe("graveyard");
    expect(zone(game, mine)).toBe("battlefield");
    expect(pt(game, mine)).toEqual({ power: 2, toughness: 4 });
  });

  it("Fight the _____ Fight: a short sticker gives nothing", () => {
    const { game, a } = setup();
    const mine = spawn(game, "Grizzly Bears");
    lands(game, "Forest", 2);
    putThe(a, "name", "Laser");
    pickTargets(a, null);
    cast(game, toHand(game, "Fight the _____ Fight"), { targets: [ref(mine)] });
    expect(pt(game, mine)).toEqual({ power: 2, toughness: 2 });
  });

  it("_____ _____ _____ Trespasser: +1/+0 for each name sticker, and unblockable", () => {
    const { game, a } = setup();
    putThe(a, "name", "Trendy");
    const id = enter(game, "_____ _____ _____ Trespasser");
    lands(game, "Island", 4);
    activate(game, id, 0);
    expect(pt(game, id)).toEqual({ power: 3, toughness: 1 });
    expect(keywords(game, id).has("unblockable")).toBe(true);
  });

  it("Baaallerina: its sticker goes on another creature, which it can then give flying", () => {
    const { game, a } = setup();
    const bear = spawn(game, "Grizzly Bears");
    const plain = spawn(game, "Grizzly Bears");
    pickPermanents(a, bear);
    putThe(a, "name", "Pirate");
    const id = enter(game, "Baaallerina");
    lands(game, "Island", 3);
    expect(() => activate(game, id, 0, { targets: [ref(plain)] })).toThrow();
    activate(game, id, 0, { targets: [ref(bear)] });
    expect(keywords(game, bear).has("flying")).toBe(true);
  });
});

describe("stickered permanents and sticker triggers", () => {
  it("Croakid Amphibonaut flies only once you control a stickered permanent (123.4)", () => {
    const { game, a } = setup();
    const frog = spawn(game, "Croakid Amphibonaut");
    expect(keywords(game, frog).has("flying")).toBe(false);
    const bear = spawn(game, "Grizzly Bears");
    pickPermanents(a, bear);
    putThe(a, "name", "Trendy");
    enter(game, "Ticketomaton");
    expect(keywords(game, frog).has("flying")).toBe(true);
  });

  it("Wee Champion: a name sticker is +1/+1 this turn, an art sticker a counter", () => {
    const { game, a } = setup();
    const champ = spawn(game, "Wee Champion");
    const bear = spawn(game, "Grizzly Bears");
    pickPermanents(a, bear);
    putThe(a, "name", "Trendy");
    enter(game, "Ticketomaton");
    expect(pt(game, champ)).toEqual({ power: 1, toughness: 2 });
    expect(counters(game, champ)).toBe(0);
    a.putStickerFn = (_view: unknown, offer: Offer) => {
      const s = offer.stickers.find((o) => o.kind === "art")!;
      return { sticker: { sheet: s.sheet, kind: "art", index: s.index }, position: 0 };
    };
    enter(game, "Ticketomaton");
    expect(counters(game, champ)).toBe(1);
  });

  it("Tusk and Whiskers: an ability sticker on a creature brings a +1/+1 counter", () => {
    const { game, a } = setup();
    spawn(game, "Tusk and Whiskers");
    const bear = spawn(game, "Grizzly Bears");
    pickPermanents(a, bear);
    putThe(a, "ability", "Deathtouch");
    enter(game, "Stiltstrider");
    expect(counters(game, bear)).toBe(1);
  });
});

describe("stickers' totals and Unfinity's crews", () => {
  it("Ambassador Blorpityblorpboop: at combat, its base P/T becomes your stickers' totals", () => {
    const { game, a } = setup();
    const bear = spawn(game, "Grizzly Bears");
    pickPermanents(a, bear);
    a.putStickerFn = (_view: unknown, offer: Offer) => {
      const s = offer.stickers.find((o) => o.kind === "pt" && o.power === 5 && o.toughness === 1)!;
      return { sticker: { sheet: s.sheet, kind: "pt", index: s.index }, position: 0 };
    };
    const amb = enter(game, "Ambassador Blorpityblorpboop");
    expect(tickets(game)).toBe(1);
    expect(pt(game, amb)).toEqual({ power: 3, toughness: 3 });
    pickModes(a, 0);
    toStep(game, "begin-combat");
    settle(game);
    expect(pt(game, amb)).toEqual({ power: 5, toughness: 1 });
  });

  it("Done for the Day: an Employee alone gets a Treasure, and no sticker", () => {
    const { game, a } = setup();
    spawn(game, "Done for the Day");
    spawn(game, "Complaints Clerk");
    pickModes(a, 1);
    a.putStickerFn = () => {
      throw new Error("asked for a sticker with only an Employee");
    };
    toStep(game, "end");
    settle(game);
    expect(tokensNamed(game, "Treasure Token", A)).toBe(1);
    expect(tickets(game)).toBe(0);
  });

  it("Done for the Day: an Employee, a Performer and a Robot add a sticker", () => {
    const { game, a } = setup();
    spawn(game, "Done for the Day");
    spawn(game, "Complaints Clerk");
    spawn(game, "Glitterflitter");
    spawn(game, "Behemoth of Vault 0");
    const bear = spawn(game, "Grizzly Bears");
    pickModes(a, 0);
    pickPermanents(a, bear);
    putThe(a, "name", "Trendy");
    toStep(game, "end");
    settle(game);
    expect(tickets(game)).toBe(1);
    expect(stickersOn(game, bear)).toBe(1);
  });

  it("Done for the Day: none of the three, no trigger", () => {
    const { game, a } = setup();
    spawn(game, "Done for the Day");
    spawn(game, "Grizzly Bears");
    pickModes(a, 0);
    toStep(game, "end");
    settle(game);
    expect(tickets(game)).toBe(0);
  });
});

describe("tickets and stickers from an Attraction (rule 717)", () => {
  it("Command Performance: two tickets, then a sticker paid for with them", () => {
    const { game, a } = setup();
    const bear = spawn(game, "Grizzly Bears");
    lands(game, "Island", 2);
    pickPermanents(a, bear);
    putThe(a, "ability", "Deathtouch");
    cast(game, toHand(game, "Command Performance"), { modes: [2, 3] });
    expect(tickets(game)).toBe(0);
    expect(keywords(game, bear).has("deathtouch")).toBe(true);
  });

  it("Command Performance rolls to visit Costume Shop, whose visit puts a sticker on", () => {
    const { game, a } = setup();
    const shop = spawn(game, "Costume Shop");
    lightUp(game, shop, [1, 2, 3, 4, 5, 6]);
    const bear = spawn(game, "Grizzly Bears");
    lands(game, "Island", 2);
    pickPermanents(a, bear);
    putThe(a, "name", "Pirate");
    cast(game, toHand(game, "Command Performance"), { modes: [1, 2] });
    expect(tickets(game)).toBe(2);
    expect(game.state.objects[bear].stickers?.[0]?.text).toBe("Pirate");
  });
});

describe("what follows a sticker going on", () => {
  it("Finishing Move: a 5/1 sticker put first makes the creature deal 5", () => {
    const { game, a } = setup();
    const bear = spawn(game, "Grizzly Bears");
    const giant = spawn(game, "Hill Giant", B);
    lands(game, "Forest", 3);
    pickPermanents(a, bear);
    a.putStickerFn = (_view: unknown, offer: Offer) => {
      const s = offer.stickers.find((o) => o.kind === "pt" && o.power === 5 && o.toughness === 1)!;
      return { sticker: { sheet: s.sheet, kind: "pt", index: s.index }, position: 0 };
    };
    cast(game, toHand(game, "Finishing Move"), { targets: [ref(bear), ref(giant)] });
    expect(zone(game, giant)).toBe("graveyard");
    expect(zone(game, bear)).toBe("battlefield");
  });

  it("Goblin Airbrusher: a name sticker makes one Treasure, an art sticker two", () => {
    const { game, a } = setup();
    spawn(game, "Goblin Airbrusher");
    const bear = spawn(game, "Grizzly Bears");
    pickPermanents(a, bear);
    putThe(a, "name", "Trendy");
    enter(game, "Ticketomaton");
    expect(tokensNamed(game, "Treasure Token", A)).toBe(1);
    a.putStickerFn = (_view: unknown, offer: Offer) => {
      const s = offer.stickers.find((o) => o.kind === "art")!;
      return { sticker: { sheet: s.sheet, kind: "art", index: s.index }, position: 0 };
    };
    enter(game, "Ticketomaton");
    expect(tokensNamed(game, "Treasure Token", A)).toBe(3);
  });

  it("A Good Day to Pie returns from the graveyard when you put a name sticker on a creature", () => {
    const { game, a } = setup();
    const pie = toGraveyard(game, "A Good Day to Pie");
    const bear = spawn(game, "Grizzly Bears");
    pickPermanents(a, bear);
    putThe(a, "name", "Trendy");
    pickModes(a, 0);
    enter(game, "Ticketomaton");
    expect(zone(game, pie)).toBe("hand");
  });

  it("A Good Day to Pie stays put for a sticker on a noncreature", () => {
    const { game, a } = setup();
    const pie = toGraveyard(game, "A Good Day to Pie");
    const rock = spawn(game, "Mind Stone");
    pickPermanents(a, rock);
    putThe(a, "name", "Trendy");
    pickModes(a, 0);
    enter(game, "Ticketomaton");
    expect(zone(game, pie)).toBe("graveyard");
  });

  it("Park Bleater: another creature you own entering gets a ticket", () => {
    const { game, a } = setup();
    spawn(game, "Park Bleater");
    putThe(a, "name", null);
    pickPermanents(a);
    enter(game, "Grizzly Bears");
    expect(tickets(game)).toBe(1);
    enter(game, "Grizzly Bears", B);
    expect(tickets(game)).toBe(1);
  });
});

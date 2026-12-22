/**
 * Sticker kicker (rule 702.33h — Wicker Picker): "Sticker kicker [cost]" is
 * "Kicker [cost]" and "As an additional cost to cast this spell, if it's
 * kicked, you get a ticket counter and you may put a sticker on this spell",
 * given to creature spells as they're cast. Its caster chooses the sticker
 * while the cast is held, and it's on the spell before that counts as cast
 * (the rulings). With it, the faults it found: a granted keyword cost was
 * neither charged nor given on a spell cast as something resolves, a granted
 * offspring couldn't be paid beside a free or alternative cost (118.9d), a
 * power and toughness sticker did nothing off the battlefield (123.8), and
 * mana for "kicked spells" paid for a bargained one.
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { nameOf, playerCountersHeld } from "../state.js";
import type { StickerKind } from "../stickers.js";
import { viewFor } from "../view.js";

import {
  A,
  B,
  attack,
  cast,
  counters,
  destroy,
  hand,
  keywords,
  lands,
  life,
  pickModes,
  pickTargets,
  pt,
  ref,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  tokensNamed,
  toLibrary,
  zone,
} from "./harness.js";

/** The table doesn't shuffle, so a player has the first three: flying (3
 * tickets), 1/4 (2); deathtouch (2), 5/1 (2), 3/6 (3); two words of names. */
const SHEETS = [
  "Ancestral Hot Dog Minotaur",
  "Trendy Circus Pirate",
  "Urza's Dark Cannonball",
  "Giant Mana Cake",
  "Zombie Cheese Magician",
  "Happy Dead Squirrel",
  "Slimy Burrito Illusion",
  "Mystic Doom Sandwich",
  "Cool Fluffy Loxodon",
  "Wild Ogre Bupkis",
];

type Offer = Extract<LegalAction, { kind: "put-sticker" }>;
type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;

/** A seat's answers in turn: the sticker reading each text, `null` for none. */
const answers = (...given: readonly ({ readonly text: string; readonly at?: number } | null)[]) => {
  const left = [...given];
  const asked: Offer[] = [];
  const fn = (_view: unknown, offer: Offer): { sticker: { sheet: string; kind: StickerKind; index: number } | null; position: number } => {
    asked.push(offer);
    const next = left.shift();
    if (next === undefined) throw new Error("asked for a sticker once too often");
    if (next === null) return { sticker: null, position: 0 };
    const s = offer.stickers.find((o) => o.text === next.text);
    if (s === undefined) throw new Error(`${next.text} wasn't offered: ${offer.stickers.map((o) => o.text).join(", ")}`);
    return { sticker: { sheet: s.sheet, kind: s.kind, index: s.index }, position: next.at ?? 0 };
  };
  return { fn, asked };
};

const board = (opts: { pickers?: number; forests?: number; stickers?: boolean } = {}) => {
  const t = table(opts.stickers === false ? {} : { stickerSheets: SHEETS });
  for (let i = 0; i < (opts.pickers ?? 1); i += 1) spawn(t.game, "Wicker Picker");
  const woods = lands(t.game, "Forest", opts.forests ?? 6);
  return { ...t, woods };
};

const tickets = (game: Game, player: PlayerId = A): number => playerCountersHeld(game.state, player, "ticket");
const giveTickets = (game: Game, n: number, player: PlayerId = A): void => {
  game.state.players[player].counters = { ...(game.state.players[player].counters ?? {}), ticket: n };
};
const untapped = (game: Game, ids: readonly ObjectId[]): number => ids.filter((id) => !game.state.objects[id].tapped).length;
const castOffers = (game: Game, card: ObjectId): CastOffer[] =>
  game.legalActions(A).filter((o): o is CastOffer => o.kind === "cast-spell" && o.card === card);
const timesOffered = (game: Game, card: ObjectId): number[] =>
  castOffers(game, card)
    .map((o) => o.keywordCosts?.stickerKicker?.times ?? 0)
    .sort();
const kick = (times = 1) => ({ keywordCosts: { stickerKicker: { times } } });

describe("sticker kicker's offers (rule 702.33h)", () => {
  it("is an optional additional cost of each creature spell, once for each Wicker Picker (the ruling)", () => {
    const one = board();
    expect(timesOffered(one.game, toHand(one.game, "Grizzly Bears"))).toEqual([0, 1]);
    const two = board({ pickers: 2 });
    expect(timesOffered(two.game, toHand(two.game, "Grizzly Bears"))).toEqual([0, 1, 2]);
    expect(timesOffered(two.game, toHand(two.game, "Giant Growth"))).toEqual([0]);
  });

  it("costs {1} each: only as many as the mana pays for", () => {
    const { game } = board({ pickers: 2, forests: 3 });
    const bears = toHand(game, "Grizzly Bears");
    expect(timesOffered(game, bears)).toEqual([0, 1]);
    expect(game.canDispatch({ type: "cast-spell", player: A, card: bears, targets: [], ...kick(2) })).not.toBeNull();
  });

  it("isn't there for a creature spell nothing gives it to", () => {
    const { game } = board({ pickers: 0 });
    const bears = toHand(game, "Grizzly Bears");
    expect(timesOffered(game, bears)).toEqual([0]);
    expect(game.canDispatch({ type: "cast-spell", player: A, card: bears, targets: [], ...kick() })).toMatch(/sticker kicker/);
  });

  it("a deck with a Wicker Picker plays with stickers (123.2a)", () => {
    const game = Game.create({
      seed: 3,
      decks: [
        { player: A, cards: [...Array<string>(39).fill("Forest"), "Wicker Picker"] },
        { player: B, cards: Array<string>(40).fill("Wastes") },
      ],
    });
    expect(game.state.players[A].stickerSheets).toHaveLength(3);
    expect(game.state.players[B].stickerSheets).toBeUndefined();
  });
});

describe("paying it", () => {
  it("gives a ticket counter, and the sticker chosen is on the spell before it counts as cast", () => {
    const { game, a, woods } = board();
    // "If that spell's power is 4 or greater, draw a card."
    spawn(game, "Eshki, Temur's Roar");
    giveTickets(game, 1);
    const { fn, asked } = answers({ text: "5/1" });
    a.putStickerFn = fn;
    const bears = toHand(game, "Grizzly Bears");
    const cards = hand(game).length;
    cast(game, bears, kick());
    // The one it had and the kicker's: 2 to spend, so nothing dearer.
    expect(asked).toHaveLength(1);
    expect(asked[0].optional).toBe(true);
    expect(Math.max(...asked[0].stickers.map((s) => s.cost))).toBe(2);
    expect(hand(game)).toHaveLength(cards); // the Bears cast, a card drawn
    expect(zone(game, bears)).toBe("battlefield");
    expect(pt(game, bears)).toEqual({ power: 5, toughness: 1 });
    expect(tickets(game)).toBe(0);
    expect(untapped(game, woods)).toBe(3);
  });

  it("an ability sticker is on it by then too: \"whenever you cast a creature spell with flying\"", () => {
    const { game, a } = board();
    spawn(game, "Donal, Herald of Wings");
    giveTickets(game, 2);
    a.putStickerFn = answers({ text: "Flying" }).fn;
    pickModes(a, 0);
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears, kick());
    // The Bears with their sticker, and Donal's 1/1 copy, which has none (123.5).
    expect(keywords(game, bears).has("flying")).toBe(true);
    const copy = game.battlefield.find((id) => id !== bears && game.state.objects[id].cardName === "Grizzly Bears");
    if (copy === undefined) throw new Error("no copy");
    expect(keywords(game, copy).has("flying")).toBe(false);
    expect(pt(game, copy)).toEqual({ power: 1, toughness: 1 });
  });

  it("is paid beside an alternative cost too (118.9d): a mutating creature spell", () => {
    const { game, a, woods } = board({ forests: 5 });
    a.putStickerFn = answers({ text: "Dark" }).fn;
    const host = spawn(game, "Grizzly Bears");
    const razer = toHand(game, "Gemrazer");
    cast(game, razer, { overload: true, targets: [ref(host)], ...kick() });
    expect(untapped(game, woods)).toBe(1); // {1}{G}{G} and {1}
    expect(tickets(game)).toBe(1);
  });

  it("unkicked, none of that", () => {
    const { game, a } = board();
    spawn(game, "Eshki, Temur's Roar");
    a.putStickerFn = answers().fn;
    const bears = toHand(game, "Grizzly Bears");
    const cards = hand(game).length;
    cast(game, bears);
    expect(hand(game)).toHaveLength(cards - 1);
    expect(tickets(game)).toBe(0);
    expect(pt(game, bears)).toEqual({ power: 2, toughness: 2 });
  });

  it("choosing no sticker still gives the ticket counter, and the spell is kicked", () => {
    const { game, a } = board();
    const gecko = spawn(game, "Vine Gecko");
    a.putStickerFn = answers(null).fn;
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears, kick());
    expect(tickets(game)).toBe(1);
    expect(game.state.objects[bears].stickers).toBeUndefined();
    expect(counters(game, gecko)).toBe(1);
  });

  it("holds the cast while it's asked: nothing is paid yet, and the caster has priority again after", () => {
    const { game, woods } = board();
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears, { ...kick(), settle: false });
    expect(game.state.awaiting).toMatchObject({ kind: "put-sticker", player: A, object: bears });
    expect(zone(game, bears)).toBe("hand");
    expect(untapped(game, woods)).toBe(6);
    expect(tickets(game)).toBe(0);
    const dark = { sheet: "Urza's Dark Cannonball", kind: "name" as const, index: 1 };
    // After more words than its name has: no such place.
    expect(game.canDispatch({ type: "put-sticker", player: A, sticker: dark, position: 3 })).not.toBeNull();
    game.dispatch({ type: "put-sticker", player: A, sticker: dark, position: 1 });
    expect(zone(game, bears)).toBe("stack");
    expect(nameOf(game.state.objects[bears])).toBe("Grizzly Dark Bears");
    expect(game.state.priority.holder).toBe(A);
    expect(untapped(game, woods)).toBe(3);
    settle(game);
    expect(nameOf(game.state.objects[bears])).toBe("Grizzly Dark Bears");
  });

  it("shows everyone the spell being cast while it waits (601.2a), but not which card one cast face down is", () => {
    const { game } = board({ forests: 7 });
    const bears = toHand(game, "Grizzly Bears");
    const colossus = toHand(game, "Krosan Colossus");
    const bobSees = (card: ObjectId): string | undefined => viewFor(game.state, game.registry, B).objects[card]?.cardName;
    expect(bobSees(bears)).toBeUndefined();
    cast(game, bears, { ...kick(), settle: false });
    expect(bobSees(bears)).toBe("Grizzly Bears");
    expect(bobSees(colossus)).toBeUndefined();
    game.dispatch({ type: "put-sticker", player: A, sticker: null, position: 0 });
    settle(game);
    cast(game, colossus, { via: "face-down", ...kick(), settle: false });
    expect(game.state.awaiting).toMatchObject({ kind: "put-sticker", player: A, object: colossus });
    expect(JSON.stringify(viewFor(game.state, game.registry, B))).not.toContain("Krosan Colossus");
  });

  it("two are asked about in turn, each with what the one before left", () => {
    const { game, a } = board({ pickers: 2 });
    const { fn, asked } = answers({ text: "Dark" }, { text: "Cannonball", at: 3 });
    a.putStickerFn = fn;
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears, kick(2));
    expect(asked).toHaveLength(2);
    expect(asked[0].stickers.some((s) => s.text === "5/1")).toBe(false);
    // Two ticket counters by the second, and the first's sticker is taken.
    expect(asked[1].stickers.some((s) => s.text === "5/1")).toBe(true);
    expect(asked[1].stickers.some((s) => s.text === "Dark")).toBe(false);
    expect(nameOf(game.state.objects[bears])).toBe("Dark Grizzly Bears Cannonball");
    expect(tickets(game)).toBe(2);
  });

  it("the second can't spend the tickets the first's sticker cost", () => {
    const { game, a } = board({ pickers: 2 });
    giveTickets(game, 1);
    const { fn, asked } = answers({ text: "5/1" }, null);
    a.putStickerFn = fn;
    cast(game, toHand(game, "Grizzly Bears"), kick(2));
    expect(asked[1].stickers.every((s) => s.cost <= 1)).toBe(true);
    expect(tickets(game)).toBe(1);
  });

  it("asks nothing of a player playing without stickers, who still gets the ticket counter", () => {
    const { game, a } = board({ stickers: false });
    a.putStickerFn = answers().fn;
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears, kick());
    expect(zone(game, bears)).toBe("battlefield");
    expect(tickets(game)).toBe(1);
  });

  it("works on a creature spell cast face down, whose name the sticker is (708.2)", () => {
    const { game, a } = board();
    const { fn, asked } = answers({ text: "Dark" });
    a.putStickerFn = fn;
    const tusker = toHand(game, "Krosan Colossus");
    cast(game, tusker, { via: "face-down", ...kick() });
    expect(asked[0].stickers.find((s) => s.text === "Dark")).toBeDefined();
    expect(pt(game, tusker)).toEqual({ power: 2, toughness: 2 });
    expect(nameOf(game.state.objects[tusker])).toBe("Dark");
  });
});

describe("a sticker-kicked spell is kicked (rule 702.33d)", () => {
  it("to what triggers on casting one, and is made cheaper by Vine Gecko", () => {
    const { game, a, woods } = board();
    spawn(game, "Vine Gecko");
    spawn(game, "Saproling Infestation");
    a.putStickerFn = answers(null).fn;
    cast(game, toHand(game, "Grizzly Bears"), kick());
    expect(tokensNamed(game, "Saproling Token", A)).toBe(1);
    expect(untapped(game, woods)).toBe(4); // {1}{G} and {1}, less {1}
  });

  it("as many times as it was paid, its own kicker counted too (702.33c)", () => {
    const { game, a } = board({ pickers: 2, forests: 8 });
    lands(game, "Plains", 1);
    lands(game, "Swamp", 1);
    spawn(game, "Rumbling Aftershocks");
    a.putStickerFn = answers(null, null, null).fn;
    pickTargets(a, B);
    pickModes(a, 0);
    cast(game, toHand(game, "Grizzly Bears"), kick(2));
    expect(life(game, B)).toBe(18);
    pickTargets(a, B);
    pickModes(a, 0);
    cast(game, toHand(game, "Phyrexian Missionary"), { ...kick(), kicked: true });
    expect(life(game, B)).toBe(16);
  });

  it("but not to its own \"if it was kicked\" (702.33e)", () => {
    const { game, a } = board();
    lands(game, "Plains", 2);
    lands(game, "Swamp", 1);
    a.putStickerFn = answers(null, null).fn;
    const dead = toGraveyard(game, "Hill Giant");
    cast(game, toHand(game, "Phyrexian Missionary"), kick());
    expect(zone(game, dead)).toBe("graveyard");
    pickTargets(a, dead);
    cast(game, toHand(game, "Phyrexian Missionary"), { ...kick(), kicked: true });
    expect(zone(game, dead)).toBe("hand");
  });

  it("for mana that only kicked spells may spend", () => {
    const { game, a } = board({ forests: 1 });
    spawn(game, "Elfhame Druid");
    a.putStickerFn = answers(null).fn;
    const bears = toHand(game, "Grizzly Bears");
    // A Forest and the Druid's {G}{G}: three mana for a kicked spell, two for another.
    expect(timesOffered(game, bears)).toEqual([0, 1]);
    cast(game, bears, kick());
    expect(zone(game, bears)).toBe("battlefield");
  });

  it("and so is a copy of it, which has no sticker (707.10, 123.5)", () => {
    const { game, a } = board();
    const verazol = spawn(game, "Verazol, the Split Current");
    game.state.objects[verazol].counters = { "+1/+1": 3 };
    a.putStickerFn = answers({ text: "Dark" }).fn;
    pickModes(a, 0);
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears, { ...kick(), settle: false });
    settleUntilCopied(game);
    const copy = game.state.zones.shared.stack.find((id) => game.state.objects[id].isCopy === true);
    if (copy === undefined) throw new Error("no copy on the stack");
    expect(game.state.objects[copy].stickerKicked).toBe(1);
    expect(game.state.objects[copy].stickers).toBeUndefined();
    settle(game);
    expect(nameOf(game.state.objects[bears])).toBe("Dark Grizzly Bears");
    expect(game.battlefield.filter((id) => nameOf(game.state.objects[id]) === "Grizzly Bears")).toHaveLength(1);
  });
});

/** Until a copy of a spell is on the stack. */
function settleUntilCopied(game: Game): void {
  game.advanceUntil((s) => s.zones.shared.stack.some((id) => s.objects[id].isCopy === true));
}

describe("a creature cast as something resolves (rule 608.2g)", () => {
  it("is offered it, asked for the sticker and charged for it", () => {
    const { game, a, woods } = board({ forests: 6 });
    lands(game, "Mountain", 1);
    a.putStickerFn = answers({ text: "Dark" }).fn;
    const bears = toLibrary(game, "Grizzly Bears");
    a.chooseCastNowFn = (_v, offer) => {
      const kicked = offer.casts.find((o) => o.keywordCosts?.stickerKicker !== undefined);
      if (kicked === undefined) throw new Error("no sticker kicker on offer");
      return { type: "cast-spell", player: A, card: bears, targets: [], via: kicked.via, free: true, keywordCosts: kicked.keywordCosts };
    };
    const elf = toHand(game, "Bloodbraid Elf");
    cast(game, elf);
    expect(zone(game, elf)).toBe("battlefield");
    expect(nameOf(game.state.objects[bears])).toBe("Dark Grizzly Bears");
    expect(tickets(game)).toBe(1);
    // Four for the Elf and one for the kicker, of the seven lands.
    expect(untapped(game, woods)).toBe(2);
  });

  it("gives the ticket counter and no sticker for a spell its caster doesn't own (123.3b)", () => {
    const { game, a, woods } = board();
    a.putStickerFn = answers().fn;
    const render = spawn(game, "Bismuth Mindrender");
    const giant = toLibrary(game, "Hill Giant", B);
    a.chooseCastNowFn = () => ({ type: "cast-spell", player: A, card: giant, targets: [], via: "effect", free: true, ...kick() });
    attack(game, a, [render]);
    expect(game.state.objects[giant].controller).toBe(A);
    expect(tickets(game)).toBe(1);
    expect(game.state.objects[giant].stickers).toBeUndefined();
    expect(untapped(game, woods)).toBe(5);
  });

  it("pays a granted offspring too, and gets its token", () => {
    const { game, a, woods } = board({ pickers: 0, forests: 7 });
    lands(game, "Mountain", 1);
    spawn(game, "Zinnia, Valley's Voice");
    const bears = toLibrary(game, "Grizzly Bears");
    a.chooseCastNowFn = () => ({
      type: "cast-spell", player: A, card: bears, targets: [], via: "effect", free: true, keywordCosts: { offspring: true },
    });
    cast(game, toHand(game, "Bloodbraid Elf"));
    expect(game.battlefield.filter((id) => nameOf(game.state.objects[id]) === "Grizzly Bears")).toHaveLength(2);
    expect(untapped(game, woods)).toBe(2);
  });
});

describe("mana for kicked spells", () => {
  it("doesn't pay for a bargained one, which isn't kicked (702.33d)", () => {
    const { game } = table();
    // Its {G}{G} "only to cast kicked spells" is all the mana there is.
    spawn(game, "Elfhame Druid");
    spawn(game, "Mishra's Bauble");
    const ouphe = toHand(game, "Troublemaker Ouphe");
    const bargained = { type: "cast-spell", player: A, card: ouphe, targets: [], kicked: true } as const;
    expect(castOffers(game, ouphe)).toHaveLength(0);
    expect(game.canDispatch(bargained)).not.toBeNull();
    lands(game, "Forest", 1);
    expect(castOffers(game, ouphe).some((o) => o.kicked === true)).toBe(true);
    expect(game.canDispatch(bargained)).toBeNull();
  });
});

describe("a power and toughness sticker off the battlefield (rule 123.8)", () => {
  it("sets a creature card's in a graveyard, and nothing's on a card that isn't one", () => {
    const { game, a } = board();
    giveTickets(game, 1);
    a.putStickerFn = answers({ text: "5/1" }).fn;
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears, kick());
    destroy(game, bears);
    expect(zone(game, bears)).toBe("graveyard");
    expect(pt(game, bears)).toEqual({ power: 5, toughness: 1 });
    // Gone with the sticker in a hand (123.5).
    game.debugMove(bears, "hand");
    expect(pt(game, bears)).toEqual({ power: 2, toughness: 2 });
  });
});

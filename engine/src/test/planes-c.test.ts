/**
 * Planes that give keywords to cards in graveyards and hands, or let players use cards in
 * libraries and exile, each read from the command zone (rule 901.7) for the planar controller
 * ("you", 901.6) or for everyone, and gone once the plane is turned face down (901.7a). Every
 * plane's chaos ability is played from the planar die (901.9b), and what it says of a card with
 * no mana cost, an {X} card, a split card and a double-faced card is held to its rulings.
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import { computeCharacteristics } from "../characteristics.js";
import { matchesFilter } from "../filter.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { PlanarFace } from "../random-results.js";
import { activePlayerOf } from "../state.js";

import {
  A,
  B,
  C,
  activate,
  cast,
  counters,
  controller,
  destroy,
  enter,
  graveyard,
  hand,
  keywords,
  lands,
  life,
  named,
  nextTurn,
  pickFromZone,
  pickModes,
  pickTargets,
  pt,
  ref,
  registryOf,
  settle,
  spawn,
  subtypes,
  table,
  toExile,
  toGraveyard,
  toHand,
  toLibrary,
  toStep,
  tokensNamed,
  watchTargets,
  zone,
  type Table,
} from "./harness.js";

type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;

const lastPlanarFace = (game: Game): PlanarFace | undefined =>
  game.state.eventLog.flatMap((e) => (e.type === "dice-rolled" && e.planar !== undefined ? [e.planar] : [])).at(-1);

const SEEDS = new Map<string, number>();
/** A Planechase table on `planarDeck[0]`, alice's turn 1 main phase, whose first roll of the
 * planar die comes up `face` (the die is the game's own random stream, so the seed is searched
 * for, once a face and number of players). */
function tableOn(planarDeck: readonly string[], face: PlanarFace = "chaos", opts: { players?: 2 | 3 | 4 } = {}): Table {
  const key = `${face}/${opts.players ?? 2}`;
  let seed = SEEDS.get(key);
  for (let s = 1; seed === undefined && s < 200; s += 1) {
    const probe = table({ ...opts, seed: s, planarDeck }).game;
    probe.dispatch({ type: "roll-planar-die", player: A });
    if (lastPlanarFace(probe) === face) SEEDS.set(key, (seed = s));
  }
  if (seed === undefined) throw new Error(`no seed under 200 rolls ${face}`);
  return table({ ...opts, seed, planarDeck });
}

/** Alice rolls the planar die, and what follows resolves. */
const roll = (game: Game, face: PlanarFace = "chaos"): void => {
  game.dispatch({ type: "roll-planar-die", player: A });
  expect(lastPlanarFace(game)).toBe(face);
  settle(game);
};

/** The face-up plane, as an object: what a grant names as its source. */
const plane = (game: Game): ObjectId => game.state.planechase!.faceUp[0].object;
const planeName = (game: Game): string => game.state.objects[plane(game)].cardName;

/** Alice planeswalks away: the plane is turned face down (701.31). */
const planeswalk = (game: Game): void => {
  game.debugApplyEffect(A, { kind: "planeswalk" });
  settle(game);
};

/** What `player` may activate on `card`, as its text less any reminder text. */
const abilities = (game: Game, card: ObjectId, player: PlayerId = A): string[] =>
  game
    .legalActions(player)
    .flatMap((a) => (a.kind === "activate-ability" && a.source === card ? [a.text.replace(/ \(.*\)$/, "")] : []));

const castOffers = (game: Game, card: ObjectId, player: PlayerId = A, via?: string): CastOffer[] =>
  game
    .legalActions(player)
    .filter((a): a is CastOffer => a.kind === "cast-spell" && a.card === card && (via === undefined || a.via === via));

const landOffered = (game: Game, card: ObjectId, player: PlayerId = A): boolean =>
  game.legalActions(player).some((a) => a.kind === "play-land" && a.card === card);

/** The index a grant's ability is at: after the card's own. */
const grantedIndex = (game: Game, card: ObjectId): number =>
  registryOf(game).get(game.state.objects[card].cardName).activated.length;

const tapped = (game: Game, ids: readonly ObjectId[]): number => ids.filter((id) => game.state.objects[id].tapped).length;
const topOf = (game: Game, player: PlayerId): ObjectId => game.state.zones.perPlayer[player].library[0];

/** Run to where `player` may act in `whose` turn's `step` with nothing on the stack. */
const holdsIn = (game: Game, player: PlayerId, whose: PlayerId, step = "precombat-main"): void =>
  game.advanceUntil(
    (s) =>
      activePlayerOf(s) === whose && s.turn.step === step && s.priority.holder === player && s.zones.shared.stack.length === 0,
  );

describe("Grixis", () => {
  const DECK = ["Grixis", "Tazeem"];

  it("gives the blue, black and red creature cards in your graveyard unearth for their mana cost", () => {
    const { game } = tableOn(DECK);
    lands(game, "Mountain", 2);
    lands(game, "Swamp", 2);
    lands(game, "Island", 2);
    lands(game, "Forest", 2);
    const piker = toGraveyard(game, "Goblin Piker");
    const corpse = toGraveyard(game, "Walking Corpse");
    const both = toGraveyard(game, "Goblin Electromancer");
    expect(abilities(game, piker)).toEqual(["Unearth {1}{R}"]);
    expect(abilities(game, corpse)).toEqual(["Unearth {1}{B}"]);
    expect(abilities(game, both)).toEqual(["Unearth {U}{R}"]);
    // Not a green or a colorless one, not an instant, and not one in another player's.
    expect(abilities(game, toGraveyard(game, "Grizzly Bears"))).toEqual([]);
    expect(abilities(game, toGraveyard(game, "Memnite"))).toEqual([]);
    expect(abilities(game, toGraveyard(game, "Lightning Bolt"))).toEqual([]);
    const theirs = toGraveyard(game, "Goblin Piker", B);
    lands(game, "Mountain", 2, B);
    expect(abilities(game, theirs)).toEqual([]);
    expect(abilities(game, theirs, B)).toEqual([]);

    activate(game, piker, grantedIndex(game, piker));
    expect(zone(game, piker)).toBe("battlefield");
    expect(keywords(game, piker).has("haste")).toBe(true);
    toStep(game, "cleanup");
    expect(zone(game, piker)).toBe("exile");
  });

  it("exiles what it unearthed instead of its dying", () => {
    const { game } = tableOn(DECK);
    lands(game, "Mountain", 2);
    const piker = toGraveyard(game, "Goblin Piker");
    activate(game, piker, grantedIndex(game, piker));
    destroy(game, piker);
    expect(zone(game, piker)).toBe("exile");
  });

  it("asks {X} as it's activated, beside a card's own unearth, and nothing once face down", () => {
    const { game } = tableOn(DECK);
    const krasis = toGraveyard(game, "Hydroid Krasis");
    const own = toGraveyard(game, "Fatestitcher");
    lands(game, "Island", 4);
    lands(game, "Forest", 1);
    expect(abilities(game, krasis)).toEqual(["Unearth {X}{G}{U}"]);
    // Fatestitcher's unearth {U} and the plane's {3}{U}: its owner's choice (the ruling).
    expect(abilities(game, own)).toEqual(["Unearth {U}", "Unearth {3}{U}"]);
    planeswalk(game);
    expect(planeName(game)).toBe("Tazeem");
    expect(abilities(game, krasis)).toEqual([]);
    expect(abilities(game, own)).toHaveLength(1);
  });

  it("a card it reaches has an ability while it's there", () => {
    const { game } = tableOn(DECK);
    const piker = toGraveyard(game, "Goblin Piker");
    const bears = toGraveyard(game, "Grizzly Bears");
    const plain = (id: ObjectId): boolean =>
      matchesFilter(game.state, registryOf(game), id, { type: "creature", hasAbilities: false }, { you: A });
    expect([plain(piker), plain(bears)]).toEqual([false, true]);
    planeswalk(game);
    expect([plain(piker), plain(bears)]).toEqual([true, true]);
  });

  it("chaos puts a creature card from any graveyard onto the battlefield under your control, to stay", () => {
    const { game, a } = tableOn(DECK, "chaos", { players: 3 });
    const mine = toGraveyard(game, "Grizzly Bears");
    const theirs = toGraveyard(game, "Hill Giant", C);
    toGraveyard(game, "Lightning Bolt", B);
    const seen = watchTargets(a, () => [theirs]);
    roll(game);
    expect([...seen.offered[0]].sort()).toEqual([mine, theirs].sort());
    expect([zone(game, theirs), controller(game, theirs)]).toEqual(["battlefield", A]);
    expect(keywords(game, theirs).has("haste")).toBe(false);
    nextTurn(game);
    expect(zone(game, theirs)).toBe("battlefield");
  });
});

describe("Naktamun", () => {
  const DECK = ["Naktamun", "Tazeem"];

  it("gives each creature card in your graveyard embalm for its mana cost", () => {
    const { game } = tableOn(DECK);
    lands(game, "Mountain", 2);
    lands(game, "Forest", 2);
    const piker = toGraveyard(game, "Goblin Piker");
    const bears = toGraveyard(game, "Grizzly Bears");
    expect(abilities(game, piker)).toEqual(["Embalm {1}{R}"]);
    expect(abilities(game, bears)).toEqual(["Embalm {1}{G}"]);
    // No mana cost, no embalm cost (118.6); and no other card, nor another player's.
    expect(abilities(game, toGraveyard(game, "Dryad Arbor"))).toEqual([]);
    expect(abilities(game, toGraveyard(game, "Lightning Bolt"))).toEqual([]);
    lands(game, "Mountain", 2, B);
    expect(abilities(game, toGraveyard(game, "Goblin Piker", B), B)).toEqual([]);

    activate(game, piker, grantedIndex(game, piker));
    expect(zone(game, piker)).toBe("exile");
    const [token] = named(game, "Goblin Piker").filter((id) => zone(game, id) === "battlefield");
    expect(game.state.objects[token].isToken).toBe(true);
    const c = computeCharacteristics(game.state, registryOf(game), token);
    expect([...c.colors]).toEqual(["W"]);
    expect(subtypes(game, token)).toContain("Zombie");
    expect(subtypes(game, token)).toContain("Goblin");
    expect(pt(game, token)).toEqual({ power: 2, toughness: 1 });

    planeswalk(game);
    expect(abilities(game, bears)).toEqual([]);
  });

  it("chaos: discarding draws, declining or having nothing to discard doesn't", () => {
    const { game, a } = tableOn(DECK);
    const [first] = hand(game);
    a.chooseDiscardsFn = () => [first];
    const before = hand(game).length;
    pickModes(a, 0);
    roll(game);
    expect(zone(game, first)).toBe("graveyard");
    expect(hand(game)).toHaveLength(before);

    const declined = tableOn(DECK);
    pickModes(declined.a);
    const library = declined.game.state.zones.perPlayer[A].library.length;
    roll(declined.game);
    expect(graveyard(declined.game)).toEqual([]);
    expect(declined.game.state.zones.perPlayer[A].library).toHaveLength(library);

    const empty = tableOn(DECK);
    empty.game.debugApplyEffect(A, { kind: "discard", target: "you", amount: hand(empty.game).length });
    settle(empty.game);
    expect(hand(empty.game)).toEqual([]);
    pickModes(empty.a, 0);
    roll(empty.game);
    expect(hand(empty.game)).toEqual([]);
  });
});

describe("Stormcage Containment Facility", () => {
  const DECK = ["Stormcage Containment Facility", "Tazeem"];

  it("gives each creature card in your graveyard escape: its mana cost and three other cards", () => {
    const { game } = tableOn(DECK);
    const forests = lands(game, "Forest", 3);
    const bears = toGraveyard(game, "Grizzly Bears");
    const others = [1, 2].map(() => toGraveyard(game, "Wastes"));
    expect(castOffers(game, bears, A, "escape")).toEqual([]);
    others.push(toGraveyard(game, "Lightning Bolt"));
    expect(castOffers(game, bears, A, "escape")).toHaveLength(1);
    expect(castOffers(game, others[2])).toEqual([]);
    cast(game, bears, { via: "escape", escapeExile: others });
    expect(zone(game, bears)).toBe("battlefield");
    expect(others.map((id) => zone(game, id))).toEqual(["exile", "exile", "exile"]);
    expect(tapped(game, forests)).toBe(2);
  });

  it("a card with no mana cost can't escape, and a double-faced card pays for the face cast", () => {
    const { game } = tableOn(DECK);
    for (let i = 0; i < 6; i += 1) toGraveyard(game, "Wastes");
    const forests = lands(game, "Forest", 6);
    const arbor = toGraveyard(game, "Dryad Arbor");
    const kolvori = toGraveyard(game, "Kolvori, God of Kinship");
    expect(castOffers(game, arbor)).toEqual([]);
    // Kolvori costs {2}{G}{G}, The Ringhart Crest {1}{G}: an artifact, but the card is a
    // creature card in the graveyard (712.8a), so it has escape and either face may be cast.
    expect(castOffers(game, kolvori, A, "escape").map((o) => [o.cardName, o.manaCost])).toEqual([
      ["Kolvori, God of Kinship", "{2}{G}{G}"],
      ["The Ringhart Crest", "{1}{G}"],
    ]);
    const escapeExile = graveyard(game).filter((id) => id !== kolvori).slice(0, 3);
    cast(game, kolvori, { via: "escape", face: 1, escapeExile });
    expect(zone(game, kolvori)).toBe("battlefield");
    expect(tapped(game, forests)).toBe(2);
    destroy(game, kolvori);
    expect(castOffers(game, kolvori, A, "escape")).toHaveLength(2);
    planeswalk(game);
    expect(castOffers(game, kolvori)).toEqual([]);
  });

  it("chaos detains a creature an opponent controls until your next turn", () => {
    const { game, a } = tableOn(DECK, "chaos", { players: 3 });
    const mine = spawn(game, "Hill Giant");
    const looter = spawn(game, "Merfolk Looter", B);
    const other = spawn(game, "Merfolk Looter", B);
    const carols = spawn(game, "Hill Giant", C);
    const seen = watchTargets(a, () => [looter]);
    roll(game);
    expect(seen.offered[0]).not.toContain(mine);
    expect(seen.offered[0]).toContain(carols);
    holdsIn(game, B, B);
    expect(abilities(game, looter, B)).toEqual([]);
    expect(abilities(game, other, B)).toHaveLength(1);
    holdsIn(game, A, A);
    holdsIn(game, B, B);
    expect(abilities(game, looter, B)).toHaveLength(1);
  });
});

describe("The Cave of Skulls", () => {
  const DECK = ["The Cave of Skulls", "Tazeem"];

  it("gives each creature card in your graveyard scavenge for its mana cost, for its power", () => {
    const { game } = tableOn(DECK);
    lands(game, "Mountain", 2);
    const bear = spawn(game, "Grizzly Bears");
    const piker = toGraveyard(game, "Goblin Piker");
    expect(abilities(game, piker)).toEqual(["Scavenge {1}{R}"]);
    expect(abilities(game, toGraveyard(game, "Lightning Bolt"))).toEqual([]);
    expect(abilities(game, toGraveyard(game, "Dryad Arbor"))).toEqual([]);
    activate(game, piker, grantedIndex(game, piker), { targets: [ref(bear)] });
    expect(zone(game, piker)).toBe("exile");
    expect(counters(game, bear)).toBe(2);
  });

  it("X is 0 in a card's mana cost, only yours have it, and it goes with the plane", () => {
    const { game } = tableOn(DECK);
    spawn(game, "Grizzly Bears");
    lands(game, "Forest", 2);
    lands(game, "Island", 2);
    lands(game, "Mountain", 2, B);
    const krasis = toGraveyard(game, "Hydroid Krasis");
    expect(abilities(game, krasis)).toEqual(["Scavenge {G}{U}"]);
    expect(abilities(game, toGraveyard(game, "Goblin Piker", B), B)).toEqual([]);
    planeswalk(game);
    expect(abilities(game, krasis)).toEqual([]);
  });

  it("chaos creates two 1/1 white Warriors", () => {
    const { game } = tableOn(DECK);
    roll(game);
    expect(tokensNamed(game, "Warrior Token", A)).toBe(2);
    const [warrior] = named(game, "Warrior Token");
    expect(pt(game, warrior)).toEqual({ power: 1, toughness: 1 });
    expect([...computeCharacteristics(game.state, registryOf(game), warrior).colors]).toEqual(["W"]);
    expect(subtypes(game, warrior)).toEqual(["Warrior"]);
  });
});

describe("Amy's Home", () => {
  const time = (game: Game, id: ObjectId): number => counters(game, id, "time");

  it("arriving, a nonland card from your hand may be suspended with its mana value in time counters", () => {
    const { game, a } = tableOn(["Tazeem", "Amy's Home"], "planeswalker");
    const bears = toHand(game, "Grizzly Bears");
    const wastes = toHand(game, "Wastes");
    const memnite = toHand(game, "Memnite");
    const seen = pickFromZone(a, bears);
    roll(game, "planeswalker");
    expect(planeName(game)).toBe("Amy's Home");
    expect(seen.offered).toContain(memnite);
    expect(seen.offered).not.toContain(wastes);
    expect([zone(game, bears), time(game, bears)]).toEqual(["exile", 2]);
    // Its upkeep trigger, declined; suspend takes a counter off (702.62a), then casts it free.
    pickFromZone(a);
    toStep(game, "precombat-main");
    expect(time(game, bears)).toBe(1);
    expect(hand(game)).toContain(memnite);
    a.chooseCastNowFn = (_view, offer) =>
      offer.casts.some((c) => c.card === bears)
        ? { type: "cast-spell", player: A, card: bears, targets: [], via: "effect", free: true }
        : null;
    toStep(game, "precombat-main");
    expect(zone(game, bears)).toBe("battlefield");
    // The haste of a creature cast from suspend (702.62a).
    expect(game.state.objects[bears].hastyUntilItLeaves).toBe(true);
  });

  it("at your upkeep too, not at another player's; one with mana value 0 stays exiled", () => {
    const { game, a, b } = tableOn(["Amy's Home", "Tazeem"], "chaos", { players: 3 });
    const memnite = toHand(game, "Memnite");
    const theirs = toHand(game, "Grizzly Bears", B);
    let asked = 0;
    a.chooseFromZoneFn = (_view, eligible) => ((asked += 1), eligible.filter((id) => id === memnite));
    b.chooseFromZoneFn = (_view, eligible) => eligible.filter((id) => id === theirs);
    holdsIn(game, B, B);
    // Bob is the planar controller on his turn: "your upkeep" is his.
    expect(asked).toBe(0);
    expect([zone(game, theirs), time(game, theirs)]).toEqual(["exile", 2]);
    expect(zone(game, memnite)).toBe("hand");
    holdsIn(game, A, A);
    // No counters, so the last is never removed (702.62a).
    expect([zone(game, memnite), time(game, memnite)]).toEqual(["exile", 0]);
    holdsIn(game, B, B);
    holdsIn(game, A, A);
    expect(zone(game, memnite)).toBe("exile");
  });

  it("chaos is time travel", () => {
    const { game, a } = tableOn(["Amy's Home", "Tazeem"]);
    lands(game, "Mountain", 1);
    const bolt = toHand(game, "Rift Bolt");
    game.dispatch({ type: "suspend", player: A, card: bolt });
    settle(game);
    const knocks = enter(game, "Four Knocks");
    const theirs = enter(game, "Four Knocks", B);
    let offered: readonly ObjectId[] = [];
    a.chooseTimeTravelFn = (_view, eligible) => {
      offered = eligible;
      return { add: [bolt], remove: [knocks] };
    };
    roll(game);
    expect([...offered].sort()).toEqual([bolt, knocks].sort());
    expect([bolt, knocks, theirs].map((id) => time(game, id))).toEqual([2, 3, 4]);
  });
});

describe("The Caldaia", () => {
  const DECK = ["The Caldaia", "Tazeem"];

  it("gives creature spells you cast from your hand blitz {3}", () => {
    const { game } = tableOn(DECK);
    const three = lands(game, "Mountain", 3);
    const maw = toHand(game, "Colossal Dreadmaw");
    toLibrary(game, "Opt");
    expect(castOffers(game, maw).map((o) => o.via)).toEqual(["blitz"]);
    expect(castOffers(game, toHand(game, "Sign in Blood"), A, "blitz")).toEqual([]);
    cast(game, maw, { via: "blitz" });
    expect(tapped(game, three)).toBe(3);
    expect(keywords(game, maw).has("haste")).toBe(true);
    const before = hand(game).length;
    toStep(game, "end");
    settle(game);
    expect(zone(game, maw)).toBe("graveyard");
    expect(hand(game)).toHaveLength(before + 1);
  });

  it("not one cast from elsewhere, nor another player's, nor once face down", () => {
    const { game } = tableOn(DECK);
    spawn(game, "Future Sight");
    lands(game, "Mountain", 6);
    const giant = toLibrary(game, "Hill Giant");
    const offers = castOffers(game, giant);
    expect(offers.map((o) => [o.via, o.altCost ?? false])).toEqual([["library-top", false]]);
    const inHand = toHand(game, "Hill Giant");
    expect(castOffers(game, inHand, A, "blitz")).toHaveLength(1);
    lands(game, "Mountain", 6, B);
    const flash = toHand(game, "Ashcoat Bear", B);
    game.dispatch({ type: "pass-priority", player: A });
    expect(castOffers(game, flash, B, "blitz")).toEqual([]);
    settle(game);
    holdsIn(game, A, A);
    planeswalk(game);
    expect(castOffers(game, inHand).map((o) => o.via ?? "hand")).not.toContain("blitz");
  });

  it("only as a creature spell: not a double-faced card's other face, nor an Adventure", () => {
    const { game } = tableOn(DECK);
    lands(game, "Mountain", 3);
    const kolvori = toHand(game, "Kolvori, God of Kinship");
    const borrower = toHand(game, "Brazen Borrower");
    expect(castOffers(game, kolvori, A, "blitz").map((o) => o.cardName)).toEqual(["Kolvori, God of Kinship"]);
    expect(castOffers(game, borrower, A, "blitz").map((o) => o.cardName)).toEqual(["Brazen Borrower"]);
  });

  it("a card with its own blitz may be cast for either, each with its own cost in full", () => {
    const { game } = tableOn(DECK);
    const swamps = lands(game, "Swamp", 5);
    const rats = toHand(game, "Wave of Rats");
    const underdog = toHand(game, "Tenacious Underdog");
    const offers = castOffers(game, rats, A, "blitz");
    expect(offers.map((o) => o.graveyardGrant?.source)).toEqual([rats, plane(game)]);
    // Underdog's own is "{2}{B}{B}, Pay 2 life": the plane's {3} asks no life.
    cast(game, underdog, { via: "blitz", graveyardGrant: { source: plane(game) } });
    expect([tapped(game, swamps), life(game)]).toEqual([3, 20]);
    expect(zone(game, underdog)).toBe("battlefield");
    const again = toHand(game, "Tenacious Underdog");
    const more = lands(game, "Swamp", 4);
    cast(game, again, { via: "blitz", graveyardGrant: { source: again } });
    expect(tapped(game, [...swamps, ...more])).toBe(7);
    expect(life(game)).toBe(18);
  });

  it("chaos returns a creature card from your graveyard to your hand", () => {
    const { game, a } = tableOn(DECK);
    const bears = toGraveyard(game, "Grizzly Bears");
    toGraveyard(game, "Lightning Bolt");
    toGraveyard(game, "Hill Giant", B);
    const seen = watchTargets(a, () => [bears]);
    roll(game);
    // The one legal target is chosen without asking, or is all that's offered.
    if (seen.asked > 0) expect(seen.offered[0]).toEqual([bears]);
    expect(zone(game, bears)).toBe("hand");
  });
});

describe("Otaria", () => {
  const DECK = ["Otaria", "Tazeem"];

  it("gives instants and sorceries in every graveyard flashback for their mana cost, for their owners", () => {
    const { game } = tableOn(DECK, "chaos", { players: 3 });
    lands(game, "Island", 3);
    const [island] = lands(game, "Island", 1, B);
    const mine = toGraveyard(game, "Divination");
    const bobs = toGraveyard(game, "Opt", B);
    expect(castOffers(game, mine, A, "flashback")).toHaveLength(1);
    expect(castOffers(game, bobs, A)).toEqual([]);
    expect(castOffers(game, toGraveyard(game, "Merfolk Looter"))).toEqual([]);
    // Bob, on alice's turn: the plane is hers, his cards have it all the same.
    game.dispatch({ type: "pass-priority", player: A });
    expect(castOffers(game, bobs, B, "flashback")).toHaveLength(1);
    cast(game, bobs, { player: B, via: "flashback" });
    expect(game.state.objects[island].tapped).toBe(true);
    expect(zone(game, bobs)).toBe("exile");
    expect(graveyard(game, B)).toEqual([]);

    // Bob's turn: he controls the plane now (901.6), and alice's have it still.
    const opt = toGraveyard(game, "Opt");
    holdsIn(game, A, B);
    expect(castOffers(game, opt, A, "flashback")).toHaveLength(1);
    game.debugApplyEffect(B, { kind: "planeswalk" });
    settle(game);
    expect(planeName(game)).toBe("Tazeem");
    holdsIn(game, A, B, "end");
    expect(castOffers(game, opt)).toEqual([]);
  });

  it("asks no mana cost of nothing: none for a card without one; {X} is chosen; a split card pays its half's", () => {
    const { game } = tableOn(DECK);
    const mountains = lands(game, "Mountain", 3);
    lands(game, "Island", 2);
    expect(castOffers(game, toGraveyard(game, "Ancestral Vision"))).toEqual([]);
    const blaze = toGraveyard(game, "Blaze");
    const split = toGraveyard(game, "Fire // Ice");
    const halves = castOffers(game, split, A, "flashback");
    expect(halves.map((o) => o.cardName).sort()).toEqual(["Fire", "Ice"]);
    cast(game, blaze, { via: "flashback", x: 2, targets: [ref(B)] });
    expect(life(game, B)).toBe(18);
    expect(tapped(game, mountains)).toBe(3);
    expect(zone(game, blaze)).toBe("exile");
    // {1}{R} is no longer payable; {1}{U} is.
    expect(castOffers(game, split, A, "flashback").map((o) => o.cardName)).toEqual(["Ice"]);
  });

  it("a card with flashback of its own may be cast for either", () => {
    const { game } = tableOn(DECK);
    const islands = lands(game, "Island", 3);
    const think = toGraveyard(game, "Think Twice");
    // Think Twice costs {1}{U}, its own flashback {2}{U}.
    const offers = castOffers(game, think, A, "flashback");
    expect(offers.map((o) => o.graveyardGrant?.source).sort()).toEqual([think, plane(game)].sort());
    cast(game, think, { via: "flashback", graveyardGrant: { source: plane(game) } });
    expect(tapped(game, islands)).toBe(2);
  });

  it("chaos takes an extra turn", () => {
    const { game } = tableOn(DECK, "chaos", { players: 3 });
    roll(game);
    nextTurn(game);
    expect(activePlayerOf(game.state)).toBe(A);
    nextTurn(game);
    expect(activePlayerOf(game.state)).toBe(B);
  });
});

describe("Singing Towers of Darillium", () => {
  const DECK = ["Singing Towers of Darillium", "Tazeem"];
  const foretellable = (game: Game, card: ObjectId, player: PlayerId = A): boolean =>
    game.legalActions(player).some((a) => a.kind === "foretell" && a.card === card);

  it("gives nonland cards in your hand foretell, for their mana cost less {2}", () => {
    const { game } = tableOn(DECK);
    lands(game, "Island", 2);
    const divination = toHand(game, "Divination");
    expect(foretellable(game, divination)).toBe(true);
    expect(foretellable(game, toHand(game, "Wastes"))).toBe(false);
    expect(foretellable(game, toHand(game, "Ancestral Vision"))).toBe(false);
    game.dispatch({ type: "foretell", player: A, card: divination });
    settle(game);
    expect(zone(game, divination)).toBe("exile");
    expect(castOffers(game, divination)).toEqual([]);
    // The cost it was given is kept once the plane is gone: {U}, on a later turn.
    planeswalk(game);
    const another = toHand(game, "Divination");
    nextTurn(game);
    nextTurn(game);
    expect(foretellable(game, another)).toBe(false);
    const before = hand(game).length;
    const islands = named(game, "Island").filter((id) => zone(game, id) === "battlefield");
    cast(game, divination, { via: "foretell" });
    expect(tapped(game, islands)).toBe(1);
    expect(hand(game)).toHaveLength(before + 2);
  });

  it("leaves a card with foretell its own cost, and another player's hand alone", () => {
    const { game } = tableOn(DECK);
    lands(game, "Island", 2);
    const own = toHand(game, "Augury Raven");
    game.dispatch({ type: "foretell", player: A, card: own });
    settle(game);
    expect(game.state.objects[own].foretoldReducedBy).toBeUndefined();
    lands(game, "Island", 2, B);
    const theirs = toHand(game, "Divination", B);
    expect(foretellable(game, theirs, B)).toBe(false);
    // On bob's turn the plane is his.
    holdsIn(game, B, B);
    expect(foretellable(game, theirs, B)).toBe(true);
  });

  it("chaos lets you cast one foretold card you own free this turn, at its own timing", () => {
    const { game } = tableOn(DECK);
    lands(game, "Island", 4);
    const [first, second] = [toHand(game, "Divination"), toHand(game, "Colossal Dreadmaw")];
    for (const card of [first, second]) {
      game.dispatch({ type: "foretell", player: A, card });
      settle(game);
    }
    const faceUp = toExile(game, "Divination");
    roll(game);
    // Foretold this turn, but nothing says "a later turn".
    expect(castOffers(game, first).length).toBeGreaterThan(0);
    expect(castOffers(game, second).length).toBeGreaterThan(0);
    expect(castOffers(game, faceUp)).toEqual([]);
    const [offer] = castOffers(game, second);
    cast(game, second, { via: offer.via, ...(offer.free === true ? { free: true } : {}) });
    expect(zone(game, second)).toBe("battlefield");
    // One card, not each.
    expect(castOffers(game, first)).toEqual([]);
  });

  it("the free cast lapses with the turn, and waits for a main phase if the card does", () => {
    const { game } = tableOn(DECK);
    lands(game, "Island", 2);
    const divination = toHand(game, "Divination");
    game.dispatch({ type: "foretell", player: A, card: divination });
    settle(game);
    roll(game);
    expect(castOffers(game, divination).length).toBeGreaterThan(0);
    toStep(game, "end");
    expect(castOffers(game, divination)).toEqual([]);
    const free = (): boolean => castOffers(game, divination).some((o) => o.via !== "foretell");
    holdsIn(game, A, B);
    expect(free()).toBe(false);
    holdsIn(game, A, A);
    expect(free()).toBe(false);
    expect(castOffers(game, divination, A, "foretell")).toHaveLength(1);
  });
});

describe("Windriddle Palaces", () => {
  const DECK = ["Windriddle Palaces", "Tazeem"];
  const shown = (game: Game, viewer: PlayerId): (ObjectId | null)[] =>
    [A, B, C].map((p) => game.viewFor(viewer).revealedLibraryTop[p] ?? null);

  it("reveals every library's top card, to everyone, while it's face up", () => {
    const { game } = tableOn(DECK, "chaos", { players: 3 });
    const tops = [A, B, C].map((p) => topOf(game, p));
    expect(shown(game, A)).toEqual(tops);
    expect(shown(game, C)).toEqual(tops);
    planeswalk(game);
    expect(shown(game, A)).toEqual([null, null, null]);
  });

  it("lets you, and only you, play lands and cast spells from the top of any library", () => {
    const { game } = tableOn(DECK, "chaos", { players: 3 });
    const forests = lands(game, "Forest", 2);
    lands(game, "Island", 1, B);
    const bears = toLibrary(game, "Grizzly Bears", C);
    const opt = toLibrary(game, "Opt", B);
    expect(landOffered(game, topOf(game, A))).toBe(true);
    // Paid for, as from her hand: she has no {U}.
    expect(castOffers(game, opt)).toEqual([]);
    const [offer] = castOffers(game, bears);
    cast(game, bears, { via: offer.via });
    expect([zone(game, bears), controller(game, bears), game.state.objects[bears].owner]).toEqual(["battlefield", A, C]);
    expect(tapped(game, forests)).toBe(2);
    // The next card is shown and playable: a land of carol's.
    const land = topOf(game, C);
    expect(landOffered(game, land)).toBe(true);
    game.dispatch({ type: "play-land", player: A, card: land });
    settle(game);
    expect([zone(game, land), controller(game, land)]).toEqual(["battlefield", A]);
    // Not the second card down.
    expect(landOffered(game, game.state.zones.perPlayer[C].library[1])).toBe(false);
    // Bob can't cast the Opt on his own library on alice's turn.
    game.dispatch({ type: "pass-priority", player: A });
    expect([game.state.priority.holder, castOffers(game, opt, B)]).toEqual([B, []]);
    holdsIn(game, A, A, "postcombat-main");
    expect(landOffered(game, topOf(game, C))).toBe(true);
    planeswalk(game);
    expect(landOffered(game, topOf(game, C))).toBe(false);
    expect(landOffered(game, topOf(game, A))).toBe(false);
  });

  it("on another player's turn it's theirs", () => {
    const { game } = tableOn(DECK);
    lands(game, "Island", 1);
    holdsIn(game, A, B);
    const opt = toLibrary(game, "Opt");
    expect(castOffers(game, opt)).toEqual([]);
    game.dispatch({ type: "pass-priority", player: A });
    holdsIn(game, B, B, "postcombat-main");
    lands(game, "Island", 1, B);
    expect(castOffers(game, opt, B)).toHaveLength(1);
    expect(landOffered(game, topOf(game, B), B)).toBe(true);
  });

  it("chaos mills each player a card", () => {
    const { game } = tableOn(DECK, "chaos", { players: 3 });
    const tops = [A, B, C].map((p) => topOf(game, p));
    roll(game);
    expect(tops.map((id) => zone(game, id))).toEqual(["graveyard", "graveyard", "graveyard"]);
    expect([A, B, C].map((p) => graveyard(game, p).length)).toEqual([1, 1, 1]);
  });
});

describe("Skybreen", () => {
  const DECK = ["Skybreen", "Tazeem"];

  it("no player can cast a spell that shares a type with the top card of any library", () => {
    const { game } = tableOn(DECK, "chaos", { players: 3 });
    lands(game, "Mountain", 4);
    lands(game, "Mountain", 1, B);
    expect(game.viewFor(B).revealedLibraryTop[C]).toBe(topOf(game, C));
    const piker = toHand(game, "Goblin Piker");
    const memnite = toHand(game, "Memnite");
    const ornament = toHand(game, "Sol Ring");
    const spike = toHand(game, "Lava Spike");
    const bolt = toHand(game, "Lightning Bolt", B);
    const can = (card: ObjectId, player: PlayerId = A): boolean => castOffers(game, card, player).length > 0;
    // Lands on every library: nothing cast is a land, and lands are played, not cast.
    expect([piker, memnite, ornament, spike].map((c) => can(c))).toEqual([true, true, true, true]);
    expect(landOffered(game, toHand(game, "Mountain"))).toBe(true);
    // A creature on carol's stops creature spells, an artifact creature's among them.
    const top = toLibrary(game, "Grizzly Bears", C);
    expect([piker, memnite, ornament, spike].map((c) => can(c))).toEqual([false, false, true, true]);
    // An artifact creature on bob's as well stops both kinds.
    toLibrary(game, "Memnite", B);
    expect([piker, memnite, ornament, spike].map((c) => can(c))).toEqual([false, false, false, true]);
    // An instant on alice's own stops bob's.
    game.dispatch({ type: "pass-priority", player: A });
    expect(can(bolt, B)).toBe(true);
    toLibrary(game, "Opt", A);
    expect(can(bolt, B)).toBe(false);
    expect(zone(game, top)).toBe("library");
    settle(game);
    holdsIn(game, A, A);
    planeswalk(game);
    expect(can(piker)).toBe(true);
  });

  it("the library of a player who has left the game counts for nothing", () => {
    const { game } = tableOn(DECK, "chaos", { players: 3 });
    lands(game, "Mountain", 2);
    const piker = toHand(game, "Goblin Piker");
    toLibrary(game, "Grizzly Bears", C);
    expect(castOffers(game, piker)).toEqual([]);
    game.concede(C);
    settle(game);
    expect(castOffers(game, piker)).toHaveLength(1);
  });

  it("chaos: target player loses life equal to the cards in their hand", () => {
    const { game, a } = tableOn(DECK, "chaos", { players: 3 });
    toHand(game, "Opt", B);
    const theirs = hand(game, B).length;
    expect(theirs).not.toBe(hand(game, C).length);
    pickTargets(a, B);
    roll(game);
    expect([life(game, A), life(game, B), life(game, C)]).toEqual([20, 20 - theirs, 20]);
  });
});

describe("Sea of Sand", () => {
  const DECK = ["Sea of Sand", "Tazeem"];
  const revealed = (game: Game, id: ObjectId): boolean =>
    game.eventsOfType("cards-revealed").some((e) => e.objects.includes(id));

  it("reveals each card a player draws; a land gains them 3 life, another card costs them 3", () => {
    const { game } = tableOn(DECK, "chaos", { players: 3 });
    // Alice's first draw of the game was a land.
    expect([life(game, A), life(game, B), life(game, C)]).toEqual([23, 20, 20]);
    const land = topOf(game, B);
    const opt = toLibrary(game, "Opt", B);
    game.debugApplyEffect(B, { kind: "draw", amount: 1 });
    settle(game);
    expect(revealed(game, opt)).toBe(true);
    expect([life(game, A), life(game, B), life(game, C)]).toEqual([23, 17, 20]);
    game.debugApplyEffect(B, { kind: "draw", amount: 1 });
    settle(game);
    expect(revealed(game, land)).toBe(true);
    expect(life(game, B)).toBe(20);
    // Each card of several, and the planar controller's own.
    const more = [toLibrary(game, "Opt"), toLibrary(game, "Opt")];
    game.debugApplyEffect(A, { kind: "draw", amount: 3 });
    settle(game);
    expect(more.every((id) => revealed(game, id))).toBe(true);
    expect(life(game, A)).toBe(20);
    planeswalk(game);
    const after = toLibrary(game, "Opt", C);
    game.debugApplyEffect(C, { kind: "draw", amount: 1 });
    settle(game);
    expect([revealed(game, after), life(game, C)]).toEqual([false, 20]);
  });

  it("chaos puts a permanent on top of its owner's library", () => {
    const { game, a } = tableOn(DECK, "chaos", { players: 3 });
    const giant = enter(game, "Hill Giant", B);
    const wastes = spawn(game, "Wastes", C);
    const seen = watchTargets(a, () => [giant]);
    roll(game);
    expect([...seen.offered[0]].sort()).toEqual([giant, wastes].sort());
    expect(topOf(game, B)).toBe(giant);
  });
});

describe("The Matrix of Time", () => {
  const ARRIVE = ["Tazeem", "The Matrix of Time"];

  it("exiles each library's top card as you arrive, and you may play them on your turn", () => {
    const { game } = tableOn(ARRIVE, "planeswalker", { players: 3 });
    const forests = lands(game, "Forest", 2);
    lands(game, "Island", 1);
    const mine = topOf(game, A);
    const bears = toLibrary(game, "Grizzly Bears", B);
    const opt = toLibrary(game, "Opt", C);
    const other = toExile(game, "Grizzly Bears", B);
    roll(game, "planeswalker");
    expect(planeName(game)).toBe("The Matrix of Time");
    expect([mine, bears, opt].map((id) => zone(game, id))).toEqual(["exile", "exile", "exile"]);
    expect(landOffered(game, mine)).toBe(true);
    expect(castOffers(game, bears)).toHaveLength(1);
    expect(castOffers(game, opt)).toHaveLength(1);
    // Exiled some other way, it isn't one of its cards.
    expect(castOffers(game, other)).toEqual([]);
    // The spell is paid for; its owner loses 3 life and exiles their top card, with the plane too.
    const next = topOf(game, B);
    cast(game, bears, { via: castOffers(game, bears)[0].via });
    expect(tapped(game, forests)).toBe(2);
    expect([zone(game, bears), controller(game, bears)]).toEqual(["battlefield", A]);
    expect([life(game, A), life(game, B), life(game, C)]).toEqual([20, 17, 20]);
    expect(zone(game, next)).toBe("exile");
    expect(landOffered(game, next)).toBe(true);
    // A land played, her own: she loses the life.
    const top = topOf(game, A);
    game.dispatch({ type: "play-land", player: A, card: mine });
    settle(game);
    expect([life(game, A), life(game, B), life(game, C)]).toEqual([17, 17, 20]);
    expect([zone(game, mine), zone(game, top)]).toEqual(["battlefield", "exile"]);
    // Only on her own turn, though Opt could be cast then; on bob's, they're his to play.
    holdsIn(game, A, B);
    expect(castOffers(game, opt)).toEqual([]);
    game.dispatch({ type: "pass-priority", player: A });
    holdsIn(game, B, B, "postcombat-main");
    expect(landOffered(game, next, B)).toBe(true);
    lands(game, "Island", 1, B);
    expect(castOffers(game, opt, B)).toHaveLength(1);
  });

  it("turned face down, and up again, it has none of the cards it exiled before (901.7a)", () => {
    const { game } = tableOn(ARRIVE, "planeswalker");
    const mine = topOf(game, A);
    roll(game, "planeswalker");
    expect(landOffered(game, mine)).toBe(true);
    planeswalk(game);
    expect(planeName(game)).toBe("Tazeem");
    expect(landOffered(game, mine)).toBe(false);
    const again = topOf(game, A);
    planeswalk(game);
    expect(planeName(game)).toBe("The Matrix of Time");
    expect([landOffered(game, mine), landOffered(game, again)]).toEqual([false, true]);
  });

  it("nothing triggers for a card played from elsewhere, and chaos creates two Treasures", () => {
    const { game } = tableOn(["The Matrix of Time", "Tazeem"]);
    const wastes = hand(game)[0];
    game.dispatch({ type: "play-land", player: A, card: wastes });
    settle(game);
    expect(life(game)).toBe(20);
    roll(game);
    expect(tokensNamed(game, "Treasure Token", A)).toBe(2);
  });
});

describe("Talon Gates", () => {
  const DECK = ["Talon Gates", "Tazeem"];
  type Act = Extract<LegalAction, { kind: "pay-any-time" }>;
  const time = (game: Game, id: ObjectId): number => counters(game, id, "time");
  const acts = (game: Game, player: PlayerId = A): Act[] =>
    game.legalActions(player).filter((a): a is Act => a.kind === "pay-any-time");

  /** Alice exiles `card` as the plane lets her: at once, with nothing put on the stack, and she
   * has priority again. What she could have chosen comes back. */
  const suspend = (game: Game, a: Table["a"], card: ObjectId): readonly ObjectId[] => {
    const seen = pickFromZone(a, card);
    game.dispatch({ type: "pay-any-time", player: A, payment: acts(game)[0].payment });
    game.advanceUntil((s) => s.awaiting === null);
    expect(game.state.zones.shared.stack).toEqual([]);
    expect([game.state.priority.holder, game.state.turn.step]).toEqual([A, "precombat-main"]);
    return seen.offered;
  };

  it("exiles a nonland card from your hand with its mana value in time counters, as often as you like", () => {
    const { game, a } = tableOn(DECK);
    // Nothing but the lands of an opening hand: nothing to exile.
    expect(acts(game)).toEqual([]);
    const bears = toHand(game, "Grizzly Bears");
    const dragon = toHand(game, "Shivan Dragon");
    expect(acts(game)).toMatchObject([{ cardName: "Talon Gates", cost: "{0}" }]);
    expect([...suspend(game, a, bears)].sort()).toEqual([bears, dragon].sort());
    expect([zone(game, bears), time(game, bears), game.state.objects[bears].suspended]).toEqual(["exile", 2, true]);
    suspend(game, a, dragon);
    expect([zone(game, dragon), time(game, dragon), game.state.objects[dragon].suspended]).toEqual(["exile", 6, true]);
    expect(acts(game)).toEqual([]);
  });

  it("any time the planar controller could cast a sorcery, and only then", () => {
    const { game, a } = tableOn(DECK);
    lands(game, "Mountain", 1);
    const bears = toHand(game, "Grizzly Bears");
    const bolt = toHand(game, "Lightning Bolt");
    toHand(game, "Grizzly Bears", B);
    expect(acts(game)).toHaveLength(1);
    expect(acts(game, B)).toEqual([]);
    const payment = acts(game)[0].payment;
    // Not with a spell on the stack, nor in combat.
    game.dispatch({ type: "cast-spell", player: A, card: bolt, targets: [{ kind: "player", player: B }] });
    expect(game.state.zones.shared.stack).toHaveLength(1);
    expect(acts(game)).toEqual([]);
    expect(() => game.dispatch({ type: "pay-any-time", player: A, payment })).toThrow(/stack is empty/);
    settle(game);
    // An effect that keeps her from casting the card doesn't keep her from this (rule 307.5).
    enter(game, "Void Winnower", B);
    expect(castOffers(game, bears)).toEqual([]);
    expect(acts(game)).toHaveLength(1);
    toStep(game, "begin-combat");
    expect(acts(game)).toEqual([]);
    holdsIn(game, A, A, "postcombat-main");
    expect(acts(game)).toHaveLength(1);
    // On bob's turn it's his.
    holdsIn(game, A, B);
    expect(acts(game)).toEqual([]);
    game.dispatch({ type: "pass-priority", player: A });
    holdsIn(game, B, B, "postcombat-main");
    expect(acts(game, B)).toHaveLength(1);
    pickFromZone(a);
    expect(() => game.dispatch({ type: "pay-any-time", player: A, payment: acts(game, B)[0].payment })).toThrow();
  });

  it("reads the mana value: an {X} card's X is 0, a split card's halves add up, and at 0 it's never suspended", () => {
    const { game, a } = tableOn(DECK);
    const blaze = toHand(game, "Blaze");
    const split = toHand(game, "Fire // Ice");
    const vision = toHand(game, "Ancestral Vision");
    for (const card of [blaze, split, vision]) suspend(game, a, card);
    expect([blaze, split, vision].map((id) => time(game, id))).toEqual([1, 4, 0]);
    expect([blaze, split, vision].map((id) => game.state.objects[id].suspended === true)).toEqual([true, true, false]);
    a.chooseCastNowFn = () => null;
    nextTurn(game);
    nextTurn(game);
    expect([zone(game, vision), time(game, split)]).toEqual(["exile", 3]);
  });

  it("a card with suspend of its own may be suspended either way", () => {
    const { game, a } = tableOn(DECK);
    const [mountain] = lands(game, "Mountain", 1);
    const [first, second] = [toHand(game, "Rift Bolt"), toHand(game, "Rift Bolt")];
    suspend(game, a, first);
    expect([time(game, first), tapped(game, [mountain])]).toEqual([3, 0]);
    expect(game.legalActions(A)).toContainEqual(expect.objectContaining({ kind: "suspend", card: second, cost: "{R}", n: 1 }));
    game.dispatch({ type: "suspend", player: A, card: second });
    settle(game);
    expect([time(game, second), tapped(game, [mountain])]).toEqual([1, 1]);
  });

  it("its cards stay suspended once it's gone: the last counter off at your upkeep, you may cast it free", () => {
    const { game, a } = tableOn(DECK);
    const bears = toHand(game, "Grizzly Bears");
    suspend(game, a, bears);
    planeswalk(game);
    toHand(game, "Grizzly Bears");
    expect(acts(game)).toEqual([]);
    nextTurn(game);
    expect(time(game, bears)).toBe(2);
    nextTurn(game);
    expect(time(game, bears)).toBe(1);
    a.chooseCastNowFn = (_view, offer) =>
      offer.casts.some((c) => c.card === bears)
        ? { type: "cast-spell", player: A, card: bears, targets: [], via: "effect", free: true }
        : null;
    nextTurn(game);
    expect(zone(game, bears)).toBe("exile");
    nextTurn(game);
    expect(zone(game, bears)).toBe("battlefield");
    expect(game.state.objects[bears].hastyUntilItLeaves).toBe(true);
  });

  it("chaos takes two time counters off each suspended card you own, and off nothing else", () => {
    const { game, a } = tableOn(DECK);
    const dragon = toHand(game, "Shivan Dragon");
    const bears = toHand(game, "Grizzly Bears");
    const blaze = toHand(game, "Blaze");
    for (const card of [dragon, bears, blaze]) suspend(game, a, card);
    const counted = { kind: "give-suspend", timeCounters: 4, target: 0 } as const;
    const theirs = toExile(game, "Shivan Dragon", B);
    game.debugApplyEffect(B, counted, [ref(theirs)]);
    // Alaundo the Seer's kind: time counters, but no suspend (702.62b).
    const counting = toExile(game, "Shivan Dragon");
    game.debugApplyEffect(A, { ...counted, timeCast: true }, [ref(counting)]);
    expect(time(game, counting)).toBe(4);
    const offered: ObjectId[] = [];
    a.chooseCastNowFn = (_view, offer) => {
      offered.push(...offer.casts.map((c) => c.card));
      return offer.casts.some((c) => c.card === bears)
        ? { type: "cast-spell", player: A, card: bears, targets: [], via: "effect", free: true }
        : null;
    };
    roll(game);
    expect([dragon, theirs, counting].map((id) => time(game, id))).toEqual([4, 4, 4]);
    // The last counter gone from the other two, each may be cast.
    expect(new Set(offered)).toEqual(new Set([bears, blaze]));
    expect([zone(game, bears), zone(game, blaze)]).toEqual(["battlefield", "exile"]);
  });
});

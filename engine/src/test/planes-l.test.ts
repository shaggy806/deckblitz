/**
 * Playtest planes about cards in hands and graveyards — cycling, evoke, miracle, casting from a
 * graveyard, discover, bottled cards and magic tricks (rule 901, `docs/plans/planechase.md`) —
 * each played through the planar die and the turn. "You" is the planar controller (901.6), alice
 * on her turn.
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { ScriptedController } from "../controller.js";
import type { Game } from "../game.js";
import type { Color } from "../mana.js";
import { createRng, type ObjectId, type PlayerId, type Rng } from "../primitives.js";
import { planarFace, type PlanarFace } from "../random-results.js";
import { activePlayerOf } from "../state.js";

import {
  A,
  B,
  C,
  activate,
  cast,
  counters,
  destroy,
  enter,
  graveyard,
  hand,
  keywords,
  lands,
  life,
  nextTurn,
  pickFromZone,
  pickModes,
  pickTargets,
  pt,
  ref,
  registryOf,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  toLibrary,
  toStep,
  tokensNamed,
  types,
  watchTargets,
  zone,
} from "./harness.js";

const faceUpNames = (game: Game): string[] =>
  (game.state.planechase?.faceUp ?? []).map(({ object }) => game.state.objects[object].cardName);

/** The active player rolls the planar die (rule 901.9), the game's random stream set so it comes
 * up `face`; then everything settles, unless `settle: false`. */
function roll(game: Game, face: PlanarFace = "chaos", opts: { settle?: boolean } = {}): void {
  let seed = 1;
  while (planarFace(1 + Math.floor(createRng(seed).next() * 6)) !== face) seed += 1;
  const rng = createRng(seed);
  (game as unknown as { rng: Rng }).rng = rng;
  game.state.rngState = rng.seed;
  game.dispatch({ type: "roll-planar-die", player: activePlayerOf(game.state) });
  const rolled = game.state.eventLog.findLast((e) => e.type === "dice-rolled");
  expect(rolled?.type === "dice-rolled" ? rolled.planar : undefined).toBe(face);
  if (opts.settle !== false) settle(game);
}

type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;
type CastNowOffer = Extract<LegalAction, { kind: "cast-now" }>;
const castOffers = (game: Game, card: ObjectId, player: PlayerId = A): CastOffer[] =>
  game.legalActions(player).filter((a): a is CastOffer => a.kind === "cast-spell" && a.card === card);

/** What `player` may activate on `card`, as its text less any reminder text. */
const abilities = (game: Game, card: ObjectId, player: PlayerId = A): string[] =>
  game
    .legalActions(player)
    .flatMap((a) => (a.kind === "activate-ability" && a.source === card ? [a.text.replace(/ \(.*\)$/, "")] : []));

/** `player` cycles `card` with the ability a static gives it, after the card's own. */
const cycle = (game: Game, card: ObjectId, player: PlayerId = A): void =>
  activate(game, card, registryOf(game).get(game.state.objects[card].cardName).activated.length, { player });

const library = (game: Game, player: PlayerId): readonly ObjectId[] => game.state.zones.perPlayer[player].library;
const tapped = (game: Game, ids: readonly ObjectId[]): number => ids.filter((id) => game.state.objects[id].tapped).length;
const nameOf = (game: Game, id: ObjectId): string => game.state.objects[id].cardName;

/** The seat casts the first card it's offered as something resolves for which `wanted` holds, at
 * `targets`, and declines the rest; what each offer held is recorded by name. */
function castsOffered(
  game: Game,
  seat: ScriptedController,
  wanted: (card: ObjectId) => boolean = () => true,
  targets: readonly (ObjectId | PlayerId)[] = [],
): { offers: string[][]; costs: (string | undefined)[] } {
  const seen = { offers: [] as string[][], costs: [] as (string | undefined)[] };
  seat.chooseCastNowFn = (_view, offer: CastNowOffer) => {
    seen.offers.push(offer.casts.map((c) => nameOf(game, c.card)));
    seen.costs.push(offer.miracle);
    const way = offer.casts.find((c) => wanted(c.card));
    if (way === undefined) return null;
    return {
      type: "cast-spell",
      player: seat.playerId,
      card: way.card,
      targets: targets.map(ref),
      via: way.via,
      ...(offer.free ? { free: true } : {}),
    };
  };
  return seen;
}

/** `player` has priority with nothing on the stack at `step` of `whose` turn. */
const holdsIn = (game: Game, player: PlayerId, whose: PlayerId, step = "precombat-main"): void =>
  game.advanceUntil(
    (s) =>
      activePlayerOf(s) === whose && s.turn.step === step && s.priority.holder === player && s.zones.shared.stack.length === 0,
  );

describe("Bicycle Rack", () => {
  const DECK = ["Bicycle Rack", "Tazeem"];

  it("gives cards in every player's hand cycling {2}, a land among them, while it's face up", () => {
    const { game } = table({ planarDeck: DECK });
    lands(game, "Wastes", 2);
    lands(game, "Wastes", 2, B);
    const land = toHand(game, "Forest");
    const theirs = toHand(game, "Hill Giant", B);
    expect(abilities(game, land)).toEqual(["Cycling {2}"]);
    const before = hand(game).length;
    cycle(game, land);
    expect(zone(game, land)).toBe("graveyard");
    expect(hand(game)).toHaveLength(before);
    expect(game.state.eventLog.some((e) => e.type === "card-cycled" && e.object === land)).toBe(true);
    holdsIn(game, B, A);
    expect(abilities(game, theirs, B)).toEqual(["Cycling {2}"]);
    // Turned face down, it gives nothing.
    nextTurn(game);
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    expect(abilities(game, theirs, B)).toEqual([]);
  });

  it("chaos gives your creatures +1/+1 for each card their controller has discarded this turn, as it rises", () => {
    const { game } = table({ planarDeck: DECK });
    lands(game, "Wastes", 4);
    const mine = spawn(game, "Grizzly Bears");
    const theirs = spawn(game, "Grizzly Bears", B);
    cycle(game, toHand(game, "Forest"));
    roll(game, "chaos");
    expect(pt(game, mine)).toEqual({ power: 3, toughness: 3 });
    expect(pt(game, theirs)).toEqual({ power: 2, toughness: 2 });
    // A discard after it resolved counts too; a creature that came later has no such ability.
    const late = spawn(game, "Grizzly Bears");
    cycle(game, toHand(game, "Forest"));
    expect(pt(game, mine)).toEqual({ power: 4, toughness: 4 });
    expect(pt(game, late)).toEqual({ power: 2, toughness: 2 });
    nextTurn(game);
    expect(pt(game, mine)).toEqual({ power: 2, toughness: 2 });
  });

  it("\"you\" in it is the creature's controller, whoever that comes to be", () => {
    const { game } = table({ planarDeck: DECK });
    lands(game, "Wastes", 2);
    const mine = spawn(game, "Grizzly Bears");
    cycle(game, toHand(game, "Forest"));
    roll(game, "chaos");
    expect(pt(game, mine)).toEqual({ power: 3, toughness: 3 });
    game.debugApplyEffect(B, { kind: "gain-control", target: 0, untilEndOfTurn: true }, [ref(mine)]);
    settle(game);
    expect(pt(game, mine)).toEqual({ power: 2, toughness: 2 });
  });
});

describe("Overstuffed Bicycle Rack", () => {
  it("offers a loot as you planeswalk to it, the discard only if you drew", () => {
    const { game, a } = table({ planarDeck: ["Tazeem", "Overstuffed Bicycle Rack"] });
    const [first, second] = [toLibrary(game, "Forest"), toHand(game, "Hill Giant")];
    pickModes(a, 0);
    a.chooseDiscardsFn = () => [second];
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Overstuffed Bicycle Rack"]);
    expect([zone(game, first), zone(game, second)]).toEqual(["hand", "graveyard"]);
  });

  it("does it at each upkeep, for whoever's turn it is, and declined does nothing", () => {
    const { game, a, b } = table({ players: 3, planarDeck: ["Overstuffed Bicycle Rack", "Tazeem"] });
    pickModes(a);
    pickModes(b, 0);
    const top = toLibrary(game, "Hill Giant", B);
    b.chooseDiscardsFn = () => [top];
    const [mine, theirs] = [hand(game, A).length, hand(game, B).length];
    toStep(game, "draw", B);
    // Bob is the planar controller on his turn: it's his to draw, and alice isn't asked.
    expect(zone(game, top)).toBe("graveyard");
    expect(hand(game, A)).toHaveLength(mine);
    expect(hand(game, B)).toHaveLength(theirs + 1);
    // Declined, on alice's own.
    toStep(game, "upkeep", A);
    settle(game);
    expect(graveyard(game, A)).toHaveLength(0);
    expect(hand(game, A)).toHaveLength(mine);
  });

  it("gives every hand cycling {2}, and chaos pumps your creatures by the cards you've drawn, read once", () => {
    const { game } = table({ planarDeck: ["Overstuffed Bicycle Rack", "Tazeem"] });
    lands(game, "Wastes", 5);
    const mine = spawn(game, "Grizzly Bears");
    const theirs = spawn(game, "Grizzly Bears", B);
    // Drawn this turn already: her draw step's.
    cycle(game, toHand(game, "Forest"));
    roll(game, "chaos");
    expect(pt(game, mine)).toEqual({ power: 4, toughness: 4 });
    expect(pt(game, theirs)).toEqual({ power: 2, toughness: 2 });
    cycle(game, toHand(game, "Forest"));
    expect(pt(game, mine)).toEqual({ power: 4, toughness: 4 });
    nextTurn(game);
    expect(pt(game, mine)).toEqual({ power: 2, toughness: 2 });
  });
});

describe("Flamekin Village Square", () => {
  const DECK = ["Flamekin Village Square", "Tazeem"];
  const evokeCosts = (game: Game, card: ObjectId, player: PlayerId = A): (string | undefined)[] =>
    castOffers(game, card, player).flatMap((o) => (o.evoke === true ? [o.evokeCost] : []));

  it("lets you evoke a creature spell for its mana cost less {3}, colored mana untouched", () => {
    const { game } = table({ planarDeck: DECK });
    const mountains = lands(game, "Mountain", 1);
    const giant = toHand(game, "Hill Giant");
    const bears = toHand(game, "Grizzly Bears");
    const bolt = toHand(game, "Lightning Bolt");
    expect(evokeCosts(game, giant)).toEqual(["{R}"]);
    expect(evokeCosts(game, bolt)).toEqual([]);
    // {1}{G}: {G}, which she hasn't got.
    expect(evokeCosts(game, bears)).toEqual([]);
    cast(game, giant, { evoke: true });
    expect(tapped(game, mountains)).toBe(1);
    expect(zone(game, giant)).toBe("graveyard");
    expect(game.state.eventLog.some((e) => e.type === "permanent-entered-battlefield" && e.object === giant)).toBe(true);
  });

  it("it enters before it's sacrificed, and leaves the full cost to be paid instead", () => {
    const { game } = table({ planarDeck: DECK });
    lands(game, "Island", 7);
    const evoked = toHand(game, "Cloudkin Seer");
    const paid = toHand(game, "Cloudkin Seer");
    const before = hand(game).length;
    // "When this creature enters, draw a card."
    cast(game, evoked, { evoke: true });
    expect(zone(game, evoked)).toBe("graveyard");
    expect(hand(game)).toHaveLength(before);
    cast(game, paid);
    expect(zone(game, paid)).toBe("battlefield");
  });

  it("only yours, and on another player's turn theirs", () => {
    const { game } = table({ planarDeck: DECK });
    lands(game, "Mountain", 1, B);
    const theirs = toHand(game, "Hill Giant", B);
    holdsIn(game, B, A);
    expect(evokeCosts(game, theirs, B)).toEqual([]);
    holdsIn(game, B, B);
    expect(evokeCosts(game, theirs, B)).toEqual(["{R}"]);
  });

  it("chaos returns a creature card of your choice from your graveyard", () => {
    const { game, a } = table({ planarDeck: DECK });
    lands(game, "Wastes", 1);
    const [giant, seer] = [toGraveyard(game, "Hill Giant"), toGraveyard(game, "Cloudkin Seer")];
    toGraveyard(game, "Lightning Bolt");
    const theirs = toGraveyard(game, "Grizzly Bears", B);
    const seen = watchTargets(a, () => [giant]);
    roll(game, "chaos");
    expect(new Set(seen.offered[0])).toEqual(new Set([giant, seer]));
    expect([giant, seer, theirs].map((id) => zone(game, id))).toEqual(["battlefield", "graveyard", "graveyard"]);
  });
});

describe("Terminus, End of the Line", () => {
  it("puts every creature on the bottom of its owner's library as you planeswalk to it", () => {
    const { game } = table({ players: 3, planarDeck: ["Tazeem", "Terminus, End of the Line"] });
    const mine = [spawn(game, "Grizzly Bears"), spawn(game, "Hill Giant"), spawn(game, "Memnite")];
    const theirs = spawn(game, "Grizzly Bears", B);
    const stolen = spawn(game, "Hill Giant", C);
    game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(stolen)]);
    settle(game);
    const land = spawn(game, "Forest");
    roll(game, "planeswalker");
    expect(new Set(library(game, A).slice(-3))).toEqual(new Set(mine));
    expect(library(game, B).at(-1)).toBe(theirs);
    // Hers to put there, carol's library to go to (400.3).
    expect(library(game, C).at(-1)).toBe(stolen);
    expect(zone(game, land)).toBe("battlefield");
  });

  it("gives each card in your hand miracle for its mana cost less {4}, as the first card drawn in a turn", () => {
    const { game, a } = table({ planarDeck: ["Terminus, End of the Line", "Tazeem"] });
    // Bob's turn passes; alice's draw step is her first draw.
    const dreadmaw = toLibrary(game, "Colossal Dreadmaw");
    const seen = castsOffered(game, a);
    const forests = lands(game, "Forest", 2);
    toStep(game, "precombat-main", A);
    expect(activePlayerOf(game.state)).toBe(A);
    expect(seen.offers).toEqual([["Colossal Dreadmaw"]]);
    // {4}{G}{G}.
    expect(seen.costs).toEqual(["{G}{G}"]);
    expect(zone(game, dreadmaw)).toBe("battlefield");
    expect(tapped(game, forests)).toBe(2);
  });

  it("not the second card drawn, nor a land, which has no mana cost, nor another player's", () => {
    const { game, a, b } = table({ planarDeck: ["Terminus, End of the Line", "Tazeem"] });
    const seen = castsOffered(game, a);
    const theirs = castsOffered(game, b);
    const second = toLibrary(game, "Memnite");
    toLibrary(game, "Forest");
    game.debugApplyEffect(B, { kind: "draw", amount: 2, who: "each-player" });
    settle(game);
    expect(zone(game, second)).toBe("hand");
    expect([seen.offers, theirs.offers]).toEqual([[], []]);
  });
});

describe("Oteclán", () => {
  it("has chaos ensue as you planeswalk to it, and discovers 3", () => {
    const { game, a } = table({ planarDeck: ["Tazeem", "Oteclán"] });
    const giant = toLibrary(game, "Hill Giant");
    const bears = toLibrary(game, "Grizzly Bears");
    const land = toLibrary(game, "Forest");
    const dreadmaw = toLibrary(game, "Colossal Dreadmaw");
    const seen = castsOffered(game, a);
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Oteclán"]);
    // The first nonland card with mana value 3 or less, cast free; the rest go to the bottom.
    expect(seen.offers).toEqual([["Grizzly Bears"]]);
    expect(zone(game, bears)).toBe("battlefield");
    expect(new Set(library(game, A).slice(-2))).toEqual(new Set([land, dreadmaw]));
    expect(library(game, A)[0]).toBe(giant);
  });

  it("at your upkeep too, and a card not cast goes to your hand", () => {
    const { game, a, b } = table({ planarDeck: ["Oteclán", "Tazeem"] });
    a.chooseCastNowFn = () => null;
    const theirs = toLibrary(game, "Grizzly Bears", B);
    const bears = toLibrary(game, "Grizzly Bears");
    castsOffered(game, b);
    // Bob's upkeep is bob's.
    toStep(game, "draw", B);
    expect(zone(game, theirs)).toBe("battlefield");
    expect(zone(game, bears)).toBe("library");
    toStep(game, "draw", A);
    expect(zone(game, bears)).toBe("hand");
  });
});

describe("Serra's Jace's Realm", () => {
  it("mills everyone four, then each returns an instant or sorcery card, one just milled among them", () => {
    const { game, a, b, c } = table({ players: 3, planarDeck: ["Tazeem", "Serra's Jace's Realm"] });
    const old = toGraveyard(game, "Divination");
    toGraveyard(game, "Hill Giant");
    const milled = toLibrary(game, "Lightning Bolt");
    const theirs = toLibrary(game, "Lightning Bolt", B);
    const seen = pickFromZone(a, milled);
    const bobs = pickFromZone(b, theirs);
    const carols = pickFromZone(c);
    roll(game, "planeswalker");
    expect(new Set(seen.offered)).toEqual(new Set([old, milled]));
    expect(zone(game, milled)).toBe("hand");
    expect(zone(game, old)).toBe("graveyard");
    // Bob had only the one to choose; carol, none.
    expect(bobs.offered.length).toBeLessThanOrEqual(1);
    expect(zone(game, theirs)).toBe("hand");
    expect(carols.offered).toEqual([]);
    expect([A, B, C].map((p) => graveyard(game, p).length)).toEqual([5, 3, 4]);
  });

  it("makes a Phantasmal Angel for each instant or sorcery spell you cast, not for another player's", () => {
    const { game } = table({ planarDeck: ["Serra's Jace's Realm", "Tazeem"] });
    lands(game, "Mountain", 1);
    lands(game, "Mountain", 1, B);
    lands(game, "Wastes", 2);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(B)] });
    expect(tokensNamed(game, "Phantasmal Angel", A)).toBe(1);
    cast(game, toHand(game, "Mind Stone"));
    expect(tokensNamed(game, "Phantasmal Angel", A)).toBe(1);
    holdsIn(game, B, A);
    cast(game, toHand(game, "Lightning Bolt", B), { player: B, targets: [ref(A)] });
    expect(tokensNamed(game, "Phantasmal Angel")).toBe(1);
    const [angel] = game.battlefield.filter((id) => nameOf(game, id) === "Phantasmal Angel");
    expect(pt(game, angel)).toEqual({ power: 4, toughness: 4 });
    expect(keywords(game, angel).has("flying")).toBe(true);
  });

  it("the Angel is sacrificed when a spell or an ability targets it", () => {
    const { game, a } = table({ planarDeck: ["Serra's Jace's Realm", "Tazeem"] });
    lands(game, "Mountain", 2);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(B)] });
    const [angel] = game.battlefield.filter((id) => nameOf(game, id) === "Phantasmal Angel");
    // The plane's own chaos ability is one that does.
    pickTargets(a, angel);
    roll(game, "chaos");
    expect(tokensNamed(game, "Phantasmal Angel")).toBe(0);
  });

  it("chaos untaps up to one more permanent than you have Illusions", () => {
    const { game, a } = table({ planarDeck: ["Serra's Jace's Realm", "Tazeem"] });
    lands(game, "Wastes", 1);
    const mine = [1, 2, 3, 4].map(() => spawn(game, "Forest", A, { tapped: true }));
    pickTargets(a, mine[0]);
    roll(game, "chaos");
    expect(tapped(game, mine)).toBe(3);
    // Two Illusions of hers and one of bob's: three.
    spawn(game, "Phantasmal Bear");
    spawn(game, "Phantasmal Bear");
    spawn(game, "Phantasmal Bear", B);
    let most: unknown;
    a.chooseTargetsFn = (_view, _name, [spec]) => {
      most = typeof spec === "object" && spec.kind === "any-number" ? spec.max : undefined;
      return [ref(mine[1]), ref(mine[2]), ref(mine[3])];
    };
    roll(game, "chaos");
    expect(most).toBe(3);
    expect(tapped(game, mine)).toBe(0);
  });
});

describe("Sandbox Black Market", () => {
  it("exiles an opponent's nontoken creature as you planeswalk to it, and you may cast it free then", () => {
    const { game, a } = table({ planarDeck: ["Tazeem", "Sandbox Black Market"] });
    const mine = spawn(game, "Grizzly Bears");
    const [giant, other] = [spawn(game, "Hill Giant", B), spawn(game, "Memnite", B)];
    game.debugApplyEffect(B, { kind: "create-token", token: "Rabbit Token", count: 1 });
    settle(game);
    const targets = watchTargets(a, () => [giant]);
    const seen = castsOffered(game, a);
    roll(game, "planeswalker");
    expect(new Set(targets.offered[0])).toEqual(new Set([giant, other]));
    expect(seen.offers).toEqual([["Hill Giant"]]);
    expect(zone(game, giant)).toBe("battlefield");
    expect([game.state.objects[giant].controller, game.state.objects[giant].owner]).toEqual([A, B]);
    expect(zone(game, mine)).toBe("battlefield");
  });

  it("left uncast at your upkeep it stays exiled, not to be cast later, until chaos offers it", () => {
    const { game, a, b } = table({ planarDeck: ["Sandbox Black Market", "Tazeem"] });
    const giant = spawn(game, "Hill Giant", B);
    a.chooseCastNowFn = () => null;
    // Bob's own upkeep looks for a creature of alice's, and finds none.
    toStep(game, "precombat-main", B);
    expect(zone(game, giant)).toBe("battlefield");
    toStep(game, "precombat-main", A);
    expect(zone(game, giant)).toBe("exile");
    lands(game, "Mountain", 4);
    expect(castOffers(game, giant)).toEqual([]);
    const bears = spawn(game, "Grizzly Bears");
    const mine = castsOffered(game, a, (id) => id === giant);
    const theirs = castsOffered(game, b);
    roll(game, "chaos");
    expect(mine.offers.map((o) => [...o].sort())).toEqual([["Grizzly Bears", "Hill Giant"]]);
    // Then bob, from what she left.
    expect(theirs.offers).toEqual([["Grizzly Bears"]]);
    expect([game.state.objects[giant].controller, game.state.objects[bears].controller]).toEqual([A, B]);
  });

  it("chaos exiles all creatures, and goes round the table from you, one card each", () => {
    const { game, a, b, c } = table({ players: 3, planarDeck: ["Sandbox Black Market", "Tazeem"] });
    const creatures = [
      spawn(game, "Grizzly Bears"),
      spawn(game, "Hill Giant", B),
      spawn(game, "Memnite", B),
      spawn(game, "Colossal Dreadmaw", C),
    ];
    const land = spawn(game, "Forest", B);
    const order: PlayerId[] = [];
    const offers = [a, b, c].map((seat) => castsOffered(game, seat, (id) => (order.push(seat.playerId), id === creatures[3] || seat !== a)));
    c.chooseCastNowFn = () => (order.push(C), null);
    roll(game, "chaos");
    expect([...new Set(order)]).toEqual([A, B, C]);
    expect(offers[0].offers).toHaveLength(1);
    expect(offers[1].offers).toHaveLength(1);
    expect(game.state.objects[creatures[3]].controller).toBe(A);
    expect(creatures.filter((id) => zone(game, id) === "exile")).toHaveLength(2);
    expect(zone(game, land)).toBe("battlefield");
  });
});

describe("The Art of Magic", () => {
  it("exiles your top card as you planeswalk to it, to play this turn only", () => {
    const { game } = table({ planarDeck: ["Tazeem", "The Art of Magic"] });
    lands(game, "Forest", 2);
    const bears = toLibrary(game, "Grizzly Bears");
    roll(game, "planeswalker");
    expect(zone(game, bears)).toBe("exile");
    expect(castOffers(game, bears)).toHaveLength(1);
    nextTurn(game);
    nextTurn(game);
    expect(castOffers(game, bears)).toEqual([]);
  });

  it("at your upkeep too, a land among what may be played", () => {
    const { game } = table({ planarDeck: ["The Art of Magic", "Tazeem"] });
    const theirs = library(game, B)[0];
    const forest = toLibrary(game, "Forest");
    toStep(game, "precombat-main", B);
    expect([zone(game, theirs), zone(game, forest)]).toEqual(["exile", "library"]);
    toStep(game, "precombat-main", A);
    expect(zone(game, forest)).toBe("exile");
    game.dispatch({ type: "play-land", player: A, card: forest });
    settle(game);
    expect(zone(game, forest)).toBe("battlefield");
  });

  it("chaos exiles six, the opponent you name chooses a nonland card, and you may cast that one free", () => {
    const { game, a, b, c } = table({ players: 3, planarDeck: ["The Art of Magic", "Tazeem"] });
    const giant = toLibrary(game, "Hill Giant");
    const dreadmaw = toLibrary(game, "Colossal Dreadmaw");
    toLibrary(game, "Forest");
    const six = library(game, A).slice(0, 6);
    // Which opponent is her pick: carol.
    pickModes(a, 1);
    const bobs = pickFromZone(b, giant);
    const carols = pickFromZone(c, dreadmaw);
    const seen = castsOffered(game, a);
    roll(game, "chaos");
    expect(six.every((id) => zone(game, id) !== "library")).toBe(true);
    expect(bobs.offered).toEqual([]);
    expect(new Set(carols.offered)).toEqual(new Set([giant, dreadmaw]));
    expect(seen.offers).toEqual([["Colossal Dreadmaw"]]);
    expect(zone(game, dreadmaw)).toBe("battlefield");
    expect(zone(game, giant)).toBe("exile");
    lands(game, "Mountain", 4);
    expect(castOffers(game, giant)).toEqual([]);
  });

  it("declined, all six stay exiled", () => {
    const { game, a, b } = table({ planarDeck: ["The Art of Magic", "Tazeem"] });
    const giant = toLibrary(game, "Hill Giant");
    pickFromZone(b, giant);
    a.chooseCastNowFn = () => null;
    const six = library(game, A).slice(0, 6);
    roll(game, "chaos");
    expect(six.map((id) => zone(game, id))).toEqual(Array(6).fill("exile"));
  });
});

describe("Cola Bottling Plant", () => {
  it("bottles your top card as you planeswalk to it and for each land of yours, to play this turn", () => {
    const { game } = table({ planarDeck: ["Tazeem", "Cola Bottling Plant"] });
    lands(game, "Forest", 1);
    const bears = toLibrary(game, "Grizzly Bears");
    const forest = toLibrary(game, "Forest");
    roll(game, "planeswalker");
    expect([zone(game, forest), zone(game, bears)]).toEqual(["exile", "library"]);
    // Playing the bottled land bottles the next.
    game.dispatch({ type: "play-land", player: A, card: forest });
    settle(game);
    expect(zone(game, bears)).toBe("exile");
    const theirs = library(game, B)[0];
    const next = library(game, A)[0];
    enter(game, "Forest", B);
    expect([zone(game, theirs), zone(game, next)]).toEqual(["library", "library"]);
    cast(game, bears, { via: "impulse" });
    expect(zone(game, bears)).toBe("battlefield");
  });

  it("chaos puts the bottled cards into their owners' graveyards, a Plant for each to its owner", () => {
    const { game } = table({ players: 3, planarDeck: ["Cola Bottling Plant", "Tazeem"] });
    enter(game, "Forest");
    enter(game, "Forest");
    const played = game.state.zones.shared.exile.at(-1)!;
    // One played isn't bottled any more.
    game.dispatch({ type: "play-land", player: A, card: played });
    settle(game);
    const mine = [...game.state.zones.shared.exile];
    expect(mine).toHaveLength(2);
    holdsIn(game, B, B);
    enter(game, "Forest", B);
    const theirs = game.state.zones.shared.exile.filter((id) => !mine.includes(id));
    expect(theirs).toHaveLength(1);
    // Alice's are bottled still, though she may no longer play them.
    roll(game, "chaos");
    expect(game.state.zones.shared.exile).toEqual([]);
    expect(mine.every((id) => graveyard(game, A).includes(id))).toBe(true);
    expect(graveyard(game, B)).toEqual(theirs);
    expect([A, B, C].map((p) => tokensNamed(game, "1/1 Green Plant Token", p))).toEqual([2, 1, 0]);
  });

  it("does it as you planeswalk away too, and those it bottled another time it was face up aren't its any more", () => {
    const { game } = table({ planarDeck: ["Cola Bottling Plant", "Tazeem"] });
    enter(game, "Forest");
    const [bottled] = game.state.zones.shared.exile;
    const other = game.debugSpawn("Hill Giant", A, "exile");
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    expect(zone(game, bottled)).toBe("graveyard");
    expect(zone(game, other)).toBe("exile");
    expect(tokensNamed(game, "1/1 Green Plant Token", A)).toBe(1);
    expect(life(game)).toBe(20);
  });
});

describe("Neon Graveyard", () => {
  const DECK = ["Neon Graveyard", "Tazeem"];
  const plenty = (game: Game, player: PlayerId = A): void => {
    for (const land of ["Plains", "Island", "Swamp", "Mountain", "Forest"]) lands(game, land, 4, player);
  };
  /** The color each way `player` may cast `card` from a graveyard would spend. */
  const colorsOffered = (game: Game, card: ObjectId, player: PlayerId = A) =>
    castOffers(game, card, player).map((o) => o.graveyardGrant?.asColor);
  const castAs = (
    game: Game,
    card: ObjectId,
    asColor: Color,
    opts: { targets?: readonly (ObjectId | PlayerId)[]; prototype?: boolean; settle?: boolean } = {},
  ): void =>
    cast(game, card, {
      via: "graveyard-permission",
      graveyardGrant: { source: game.state.planechase!.faceUp[0].object, asColor },
      targets: (opts.targets ?? []).map(ref),
      ...(opts.prototype === true ? { prototype: true } : {}),
      ...(opts.settle === false ? { settle: false } : {}),
    });

  it("casts one spell of each color a turn, a multicolored one spending the color you name", () => {
    const { game } = table({ planarDeck: DECK });
    plenty(game);
    const wolf = toGraveyard(game, "Watchwolf");
    const wolf2 = toGraveyard(game, "Watchwolf");
    const bears = toGraveyard(game, "Grizzly Bears");
    const lions = toGraveyard(game, "Savannah Lions");
    expect(colorsOffered(game, wolf)).toEqual(["W", "G"]);
    castAs(game, wolf, "G");
    expect(zone(game, wolf)).toBe("battlefield");
    // Green is spent, white isn't.
    expect(colorsOffered(game, bears)).toEqual([]);
    expect(() => castAs(game, bears, "G")).toThrow(/no permission to cast Grizzly Bears/);
    expect(colorsOffered(game, wolf2)).toEqual(["W"]);
    expect(() => castAs(game, wolf2, "G")).toThrow(/no permission to cast Watchwolf/);
    castAs(game, lions, "W");
    expect(colorsOffered(game, wolf2)).toEqual([]);
    // Each color again on your next turn.
    nextTurn(game);
    nextTurn(game);
    expect(colorsOffered(game, wolf2)).toEqual(["W", "G"]);
    expect(colorsOffered(game, bears)).toEqual(["G"]);
  });

  it("isn't for a colorless spell, a land, or one cast face down; a prototype card is its prototype's color", () => {
    const { game } = table({ planarDeck: DECK });
    plenty(game);
    const thopter = toGraveyard(game, "Ornithopter");
    const forest = toGraveyard(game, "Forest");
    const angel = toGraveyard(game, "Exalted Angel");
    const thresher = toGraveyard(game, "Combat Thresher");
    expect(colorsOffered(game, thopter)).toEqual([]);
    expect(game.legalActions(A).some((a) => a.kind === "play-land" && a.card === forest)).toBe(false);
    expect(castOffers(game, angel).map((o) => [o.via, o.graveyardGrant?.asColor])).toEqual([["graveyard-permission", "W"]]);
    expect(castOffers(game, thresher).map((o) => [o.prototype, o.graveyardGrant?.asColor])).toEqual([[true, "W"]]);
    expect(() => castAs(game, thresher, "W")).toThrow(/isn't \{W\} as it would be cast/);
    castAs(game, thresher, "W", { prototype: true });
    expect(zone(game, thresher)).toBe("battlefield");
    expect(pt(game, thresher)).toEqual({ power: 1, toughness: 1 });
    expect(colorsOffered(game, angel)).toEqual([]);
  });

  it("is the player's whose turn it is, on that turn alone, and nobody's once it's turned face down", () => {
    const { game } = table({ players: 3, planarDeck: DECK });
    plenty(game);
    plenty(game, B);
    const mine = toGraveyard(game, "Shock");
    const theirs = toGraveyard(game, "Shock", B);
    expect(colorsOffered(game, mine)).toEqual(["R"]);
    expect(colorsOffered(game, theirs)).toEqual([]);
    holdsIn(game, B, A);
    expect(colorsOffered(game, theirs, B)).toEqual([]);
    holdsIn(game, B, B);
    expect(colorsOffered(game, theirs, B)).toEqual(["R"]);
    holdsIn(game, A, B);
    expect(colorsOffered(game, mine)).toEqual([]);
    holdsIn(game, A, A);
    expect(colorsOffered(game, mine)).toEqual(["R"]);
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    expect(colorsOffered(game, mine)).toEqual([]);
  });

  it("exiles what it cast rather than letting it go to a graveyard, a permanent with its finality counter", () => {
    const { game } = table({ planarDeck: DECK });
    plenty(game);
    plenty(game, B);
    const shock = toGraveyard(game, "Shock");
    castAs(game, shock, "R", { targets: [B] });
    expect(life(game, B)).toBe(18);
    expect(zone(game, shock)).toBe("exile");
    const bears = toGraveyard(game, "Grizzly Bears");
    castAs(game, bears, "G");
    expect(counters(game, bears, "finality")).toBe(1);
    destroy(game, bears);
    expect(zone(game, bears)).toBe("exile");
    // A countered one too.
    const lions = toGraveyard(game, "Savannah Lions");
    castAs(game, lions, "W", { settle: false });
    game.advanceUntil((s) => s.priority.holder === B);
    cast(game, toHand(game, "Counterspell", B), { player: B, targets: [ref(lions)] });
    expect(zone(game, lions)).toBe("exile");
  });

  it("chaos adds one mana of each color, for spells from your graveyard alone", () => {
    const { game } = table({ planarDeck: DECK });
    const inHand = toHand(game, "Watchwolf");
    const wolf = toGraveyard(game, "Watchwolf");
    const bolt = toGraveyard(game, "Lightning Bolt");
    expect(colorsOffered(game, wolf)).toEqual([]);
    roll(game, "chaos");
    expect(castOffers(game, inHand)).toEqual([]);
    castAs(game, wolf, "W");
    expect(zone(game, wolf)).toBe("battlefield");
    castAs(game, bolt, "R", { targets: [B] });
    expect(life(game, B)).toBe(17);
  });
});

describe("Preston's Stage", () => {
  const DECK = ["Preston's Stage", "Tazeem"];
  const hats = (game: Game): number[] => [A, B, C].map((p) => tokensNamed(game, "Hat Token", p));
  /** `name` manifested from the top of `player`'s library. */
  const faceDown = (game: Game, name: string, player: PlayerId = A): ObjectId => {
    const card = toLibrary(game, name, player);
    game.debugApplyEffect(player, { kind: "manifest", who: "you" });
    settle(game);
    expect(game.state.objects[card].faceDown).toBeDefined();
    return card;
  };

  it("gives a Hat to whoever casts an instant or a spell with flash, and for no other spell", () => {
    const { game } = table({ players: 3, planarDeck: DECK });
    lands(game, "Forest", 8);
    lands(game, "Island", 3);
    lands(game, "Mountain", 1);
    lands(game, "Mountain", 1, B);
    cast(game, toHand(game, "Shock"), { targets: [ref(B)] });
    expect(hats(game)).toEqual([1, 0, 0]);
    cast(game, toHand(game, "Ambush Viper"));
    expect(hats(game)).toEqual([2, 0, 0]);
    cast(game, toHand(game, "Divination"));
    cast(game, toHand(game, "Grizzly Bears"));
    expect(hats(game)).toEqual([2, 0, 0]);
    holdsIn(game, B, A);
    cast(game, toHand(game, "Shock", B), { player: B, targets: [ref(C)] });
    expect(hats(game)).toEqual([2, 1, 0]);
  });

  it("a Hat makes a 1/1 white Rabbit for {1}, a tap and itself", () => {
    const { game } = table({ planarDeck: DECK });
    lands(game, "Mountain", 2);
    cast(game, toHand(game, "Shock"), { targets: [ref(B)] });
    const [hat] = game.state.zones.shared.battlefield.filter((id) => nameOf(game, id) === "Hat Token");
    expect(abilities(game, hat)).toEqual(["{1}, {T}, Sacrifice this artifact: Create a 1/1 white Rabbit creature token."]);
    activate(game, hat);
    expect(hats(game)).toEqual([0, 0, 0]);
    expect(tokensNamed(game, "Rabbit Token", A)).toBe(1);
  });

  it("gives one to whoever turns a face-down creature face up, by its cost or by an effect of theirs", () => {
    const { game } = table({ players: 3, planarDeck: DECK });
    lands(game, "Plains", 7);
    const angel = toHand(game, "Exalted Angel");
    cast(game, angel, { via: "face-down" });
    // Face down it's neither an instant nor a spell with flash.
    expect(hats(game)).toEqual([0, 0, 0]);
    game.dispatch({ type: "turn-face-up", player: A, permanent: angel, morph: true });
    settle(game);
    expect(game.state.objects[angel].faceDown).toBeUndefined();
    expect(hats(game)).toEqual([1, 0, 0]);
    // Alice's Break Open turns bob's: a Hat for the instant, and one for the turning.
    lands(game, "Mountain", 2);
    const theirs = faceDown(game, "Hill Giant", B);
    cast(game, toHand(game, "Break Open"), { targets: [ref(theirs)] });
    expect(game.state.objects[theirs].faceDown).toBeUndefined();
    expect(hats(game)).toEqual([3, 0, 0]);
  });

  it("gives none for a face-down permanent that's no creature (Yedora's Forest)", () => {
    const { game, a } = table({ planarDeck: DECK });
    spawn(game, "Yedora, Grave Gardener");
    const bears = spawn(game, "Grizzly Bears");
    pickModes(a, 0);
    destroy(game, bears);
    settle(game);
    expect(types(game, bears)).toEqual(["land"]);
    game.debugApplyEffect(A, { kind: "turn-face-up", target: 0 }, [ref(bears)]);
    settle(game);
    expect(types(game, bears)).toEqual(["creature"]);
    expect(hats(game)).toEqual([0, 0, 0]);
  });

  it("chaos gives the creature cards in your hand flash until your next turn, and each cast is a trick", () => {
    const { game } = table({ planarDeck: DECK });
    lands(game, "Forest", 6);
    lands(game, "Forest", 6, B);
    lands(game, "Island", 1, B);
    const bears = toHand(game, "Grizzly Bears");
    const kept = toHand(game, "Grizzly Bears");
    const sorcery = toHand(game, "Rampant Growth");
    const theirs = toHand(game, "Grizzly Bears", B);
    roll(game, "chaos");
    const drawn = toHand(game, "Grizzly Bears");
    holdsIn(game, B, A, "end");
    expect(castOffers(game, theirs, B)).toEqual([]);
    holdsIn(game, A, B, "upkeep");
    expect(castOffers(game, sorcery)).toEqual([]);
    // One that came to the hand later isn't among them (rule 611.2c).
    expect(castOffers(game, drawn)).toEqual([]);
    expect(castOffers(game, kept)).toHaveLength(1);
    // It's still a spell with flash (rule 400.7g).
    cast(game, bears);
    expect(zone(game, bears)).toBe("battlefield");
    expect(hats(game)).toEqual([1, 0, 0]);
    // Back in the hand, it's a card the effect never reached (rule 400.7).
    holdsIn(game, B, B);
    cast(game, toHand(game, "Unsummon", B), { player: B, targets: [ref(bears)] });
    expect(zone(game, bears)).toBe("hand");
    holdsIn(game, A, B);
    expect(castOffers(game, bears)).toEqual([]);
    expect(castOffers(game, kept)).toHaveLength(1);
    // Your next turn ends it.
    holdsIn(game, A, A, "upkeep");
    expect(castOffers(game, kept)).toEqual([]);
    const tricks = hats(game);
    holdsIn(game, A, A);
    cast(game, kept);
    expect(hats(game)).toEqual(tricks);
  });
});

describe("Ikori-All-You-Can-Eat", () => {
  const PLANE = "Ikori-All-You-Can-Eat";
  const mutateCosts = (game: Game, card: ObjectId): (string | undefined)[] =>
    castOffers(game, card).flatMap((offer) => (offer.overloadKeyword === "mutate" ? [offer.overloadCost] : []));

  it("at your upkeep, reveals down to a non-Human creature card, which has mutate {4} from then on", () => {
    const { game, a } = table({ planarDeck: [PLANE, "Tazeem"] });
    lands(game, "Forest", 4);
    const giant = spawn(game, "Hill Giant");
    const bears = toLibrary(game, "Grizzly Bears");
    const vanguard = toLibrary(game, "Elite Vanguard");
    const shock = toLibrary(game, "Shock");
    holdsIn(game, A, A, "upkeep");
    expect(zone(game, bears)).toBe("hand");
    expect([...library(game, A).slice(-2)].sort()).toEqual([vanguard, shock].sort());
    holdsIn(game, A, A);
    expect(mutateCosts(game, bears)).toEqual(["{4}"]);
    pickModes(a, 0);
    cast(game, bears, { overload: true, targets: [ref(giant)] });
    expect(pt(game, giant)).toEqual({ power: 2, toughness: 2 });
    // Merged with it, not a creature of its own.
    expect(game.state.objects[bears]).toBeUndefined();
  });

  it("does the same as you planeswalk to it, beside a mutate cost the card prints", () => {
    const { game } = table({ planarDeck: ["Tazeem", PLANE] });
    lands(game, "Forest", 4);
    spawn(game, "Hill Giant");
    const gemrazer = toLibrary(game, "Gemrazer");
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual([PLANE]);
    expect(zone(game, gemrazer)).toBe("hand");
    expect(mutateCosts(game, gemrazer)).toEqual(["{1}{G}{G}", "{4}"]);
  });

  it("chaos destroys every Human, and none of them regenerates", () => {
    const { game } = table({ planarDeck: [PLANE, "Tazeem"] });
    const mine = spawn(game, "Elite Vanguard");
    const theirs = spawn(game, "Elite Vanguard", B);
    const giant = spawn(game, "Hill Giant");
    game.debugApplyEffect(A, { kind: "regenerate", target: 0 }, [ref(mine)]);
    expect(game.state.objects[mine].regenerationShields).toBe(1);
    roll(game);
    expect([mine, theirs, giant].map((id) => zone(game, id))).toEqual(["graveyard", "graveyard", "battlefield"]);
  });
});

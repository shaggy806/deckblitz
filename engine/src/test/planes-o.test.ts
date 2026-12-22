/**
 * Playtest planes (Unknown Event) that make creatures cheaper and hasty, blink a creature that was
 * a face-down card, hand out Food and gather Goblins, each played for real: "when you planeswalk
 * here" and "whenever chaos ensues" from the planar die (rule 901.9), the rest through the turn,
 * combat and the stack. "You" is the planar controller, whoever's turn it is (311.5).
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { Game } from "../game.js";
import { createRng, type ObjectId, type PlayerId, type Rng } from "../primitives.js";
import { planarFace, type PlanarFace } from "../random-results.js";
import { activePlayerOf } from "../state.js";

import {
  A,
  B,
  C,
  activate,
  attack,
  blockOffer,
  cast,
  checkStateBased,
  controller,
  counters,
  destroy,
  graveyard,
  hand,
  keywords,
  lands,
  life,
  named,
  nextTurn,
  pickFromZone,
  pickModes,
  pickPermanents,
  pickTargets,
  pt,
  ref,
  settle,
  spawn,
  table,
  toHand,
  toLibrary,
  toStep,
  tokensNamed,
  types,
  zone,
  type Table,
} from "./harness.js";

const faceUp = (game: Game): string => game.state.objects[game.state.planechase!.faceUp[0]!.object].cardName;

/** Start the game's random stream again from `seed`. */
function reseed(game: Game, seed: number): void {
  const rng = createRng(seed);
  (game as unknown as { rng: Rng }).rng = rng;
  game.state.rngState = rng.seed;
}

/** The active player rolls the planar die (rule 901.9), the game's random stream set so it comes
 * up `face`; then everything settles, unless `settle: false`. */
function roll(game: Game, face: PlanarFace, opts: { settle?: boolean } = {}): void {
  let seed = 1;
  while (planarFace(1 + Math.floor(createRng(seed).next() * 6)) !== face) seed += 1;
  reseed(game, seed);
  game.dispatch({ type: "roll-planar-die", player: activePlayerOf(game.state) });
  const rolled = game.state.eventLog.findLast((e) => e.type === "dice-rolled");
  expect(rolled?.type === "dice-rolled" ? rolled.planar : undefined).toBe(face);
  if (opts.settle !== false) settle(game);
}

/** Alice's turn 1 on Tazeem, `plane` next in the planar deck: `roll(game, "planeswalker")` goes
 * there. */
const nextTo = (plane: string, opts: { players?: 2 | 3 | 4 } = {}): Table =>
  table({ planarDeck: ["Tazeem", plane, "Krosa"], ...opts });

/** Alice's turn 1 with `plane` already face up (the starting plane: 901.5): she didn't planeswalk
 * there, but its "at the beginning of your upkeep" has triggered once. */
const on = (plane: string, opts: { players?: 2 | 3 | 4 } = {}): Table =>
  table({ planarDeck: [plane, "Tazeem"], ...opts });

/** Whether `player` could cast `card` right now, with these targets. */
const castable = (game: Game, card: ObjectId, player: PlayerId = A, ...targets: readonly (ObjectId | PlayerId)[]): boolean =>
  game.canDispatch({ type: "cast-spell", player, card, targets: targets.map(ref) }) === null;

/** Alice passes with nothing on the stack, so Bob may act in her main phase. */
function passTo(game: Game): void {
  game.dispatch({ type: "pass-priority", player: A });
}

describe("Samut's Training Grounds", () => {
  it("makes every player's creature spells cost {1} less, and nothing else, while it's face up", () => {
    const { game } = on("Samut's Training Grounds");
    lands(game, "Forest", 1);
    lands(game, "Island", 1, B);
    spawn(game, "Forest", B);
    const bear = toHand(game, "Grizzly Bears");
    const growth = toHand(game, "Rampant Growth");
    const viper = toHand(game, "Ambush Viper", B);
    // {1}{G}: a creature spell for one Forest, a sorcery not.
    expect([castable(game, bear), castable(game, growth)]).toEqual([true, false]);
    // Bob isn't the planar controller, and his cost {1} less too.
    passTo(game);
    cast(game, viper, { player: B });
    expect(zone(game, viper)).toBe("battlefield");
    expect(named(game, "Island", B).concat(named(game, "Forest", B)).filter((id) => game.state.objects[id].tapped)).toHaveLength(1);
    roll(game, "planeswalker");
    expect(faceUp(game)).toBe("Tazeem");
    expect(castable(game, bear)).toBe(false);
  });

  it("gives the planar controller's creatures haste", () => {
    const { game } = on("Samut's Training Grounds");
    const mine = spawn(game, "Grizzly Bears", A, { sick: true });
    const theirs = spawn(game, "Grizzly Bears", B);
    expect([keywords(game, mine).has("haste"), keywords(game, theirs).has("haste")]).toEqual([true, false]);
    nextTurn(game);
    expect([keywords(game, mine).has("haste"), keywords(game, theirs).has("haste")]).toEqual([false, true]);
    roll(game, "planeswalker");
    expect(keywords(game, theirs).has("haste")).toBe(false);
  });

  it("chaos: only creatures with haste can block yours this turn, one that enters later among them", () => {
    const { game, a } = on("Samut's Training Grounds");
    const bear = spawn(game, "Grizzly Bears");
    const wall = spawn(game, "Hill Giant", B);
    const hasty = spawn(game, "Raging Goblin", B);
    roll(game, "chaos");
    const late = spawn(game, "Llanowar Elves");
    const offer = blockOffer(game, a, [bear, late]);
    const canBlock = (id: ObjectId): readonly ObjectId[] => offer.eligible.find((e) => e.blocker === id)?.canBlock ?? [];
    expect(canBlock(wall)).toEqual([]);
    expect([...canBlock(hasty)].sort()).toEqual([bear, late].sort());
    // Gone with the turn: on Alice's next, Bob's Giant blocks again.
    game.dispatch({ type: "declare-blockers", player: B, blocks: [] });
    nextTurn(game);
    nextTurn(game);
    const again = blockOffer(game, a, [bear]);
    expect(again.eligible.find((e) => e.blocker === wall)?.canBlock).toEqual([bear]);
  });
});

describe("Pursued by Something", () => {
  it("manifests dread in your second main phase, if you control a tapped creature", () => {
    const { game, a } = on("Pursued by Something");
    const bear = spawn(game, "Grizzly Bears");
    const second = toLibrary(game, "Shock");
    const top = toLibrary(game, "Hill Giant");
    const seen = pickFromZone(a, top);
    attack(game, a, [bear]);
    settle(game);
    expect([...seen.offered].sort()).toEqual([top, second].sort());
    expect([zone(game, top), zone(game, second)]).toEqual(["battlefield", "graveyard"]);
    expect(game.state.objects[top].faceDown?.kind).toBe("manifest");
    expect(pt(game, top)).toEqual({ power: 2, toughness: 2 });
  });

  it("does nothing with every creature of yours untapped, or in the first main phase", () => {
    const { game, a } = on("Pursued by Something");
    const bear = spawn(game, "Grizzly Bears");
    spawn(game, "Grizzly Bears", B, { tapped: true });
    const before = game.state.zones.perPlayer[A].library.length;
    toStep(game, "postcombat-main");
    settle(game);
    expect(game.state.zones.perPlayer[A].library).toHaveLength(before);
    // Bob's turn: he is the planar controller, and his Bears untapped. On Alice's next turn hers
    // is tapped before combat, and nothing happens until the second main phase.
    nextTurn(game);
    nextTurn(game);
    game.state.objects[bear].tapped = true;
    settle(game);
    expect(named(game, "Grizzly Bears", A)).toEqual([bear]);
    expect(game.battlefield.filter((id) => game.state.objects[id].faceDown !== undefined)).toHaveLength(0);
    pickFromZone(a, game.state.zones.perPlayer[A].library[0]!);
    toStep(game, "postcombat-main");
    settle(game);
    expect(game.battlefield.filter((id) => game.state.objects[id].faceDown !== undefined)).toHaveLength(1);
  });

  it("chaos: a creature leaves and comes back under its owner's control", () => {
    const { game, a } = on("Pursued by Something");
    const stolen = spawn(game, "Grizzly Bears", B);
    game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(stolen)]);
    game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "+1/+1", amount: 2 }, [ref(stolen)]);
    expect(controller(game, stolen)).toBe(A);
    pickTargets(a, stolen);
    roll(game, "chaos");
    expect([zone(game, stolen), controller(game, stolen), counters(game, stolen)]).toEqual(["battlefield", B, 0]);
  });

  it("chaos: a face-down instant is cast by you without paying, whoever owns it", () => {
    const { game, a } = on("Pursued by Something");
    const bolt = toLibrary(game, "Lightning Bolt", B);
    game.debugApplyEffect(B, { kind: "manifest", who: "you" });
    expect(game.state.objects[bolt].faceDown?.kind).toBe("manifest");
    pickTargets(a, bolt);
    let asked = 0;
    a.chooseCastNowFn = (_view, offer) => {
      expect(offer.mustCast).toBe(true);
      asked += 1;
      return { type: "cast-spell", player: A, card: bolt, targets: [ref(B)], via: "effect", free: true };
    };
    roll(game, "chaos");
    expect(asked).toBe(1);
    expect(life(game, B)).toBe(17);
    expect([zone(game, bolt), graveyard(game, B).includes(bolt)]).toEqual(["graveyard", true]);
  });

  it("chaos: an instant that can't be cast stays in exile, and a token doesn't come back", () => {
    const { game, a } = on("Pursued by Something");
    // Counterspell, with no spell to counter.
    const counter = toLibrary(game, "Counterspell");
    game.debugApplyEffect(A, { kind: "manifest", who: "you" });
    pickTargets(a, counter);
    roll(game, "chaos");
    expect(zone(game, counter)).toBe("exile");
    game.debugApplyEffect(A, { kind: "create-token", token: "Goblin Token", count: 1 });
    const goblin = named(game, "Goblin Token")[0]!;
    pickTargets(a, goblin);
    lands(game, "Wastes", 1);
    roll(game, "chaos");
    expect(tokensNamed(game, "Goblin Token")).toBe(0);
  });
});

describe("Forbidden Peach Orchard", () => {
  it("each player draws as you planeswalk there, then may put a land onto the battlefield", () => {
    const { game, a, b, c } = nextTo("Forbidden Peach Orchard", { players: 3 });
    // The land each draws is one they may put: nobody had one in hand but Carol's.
    const drawn = toLibrary(game, "Forest");
    const bobs = toHand(game, "Island", B);
    const carols = toHand(game, "Swamp", C);
    const before = [A, B, C].map((p) => hand(game, p).length);
    pickModes(a, 0);
    pickModes(b, 0);
    pickModes(c);
    a.chooseFromZoneFn = (_view, eligible) => {
      expect(eligible).toContain(drawn);
      return [drawn];
    };
    b.chooseFromZoneFn = () => [bobs];
    roll(game, "planeswalker");
    expect(faceUp(game)).toBe("Forbidden Peach Orchard");
    expect([zone(game, drawn), zone(game, bobs), zone(game, carols)]).toEqual(["battlefield", "battlefield", "hand"]);
    expect([controller(game, drawn), controller(game, bobs)]).toEqual([A, B]);
    // Each drew one; Alice and Bob put one down.
    expect([A, B, C].map((p, i) => hand(game, p).length - before[i]!)).toEqual([0, 0, 1]);
  });

  it("gives each opponent a Food when you tap a nonbasic land for mana, not a basic", () => {
    const { game } = on("Forbidden Peach Orchard", { players: 3 });
    const forest = spawn(game, "Forest");
    const citadel = spawn(game, "Darksteel Citadel");
    activate(game, forest, 0);
    expect(tokensNamed(game, "Food Token")).toBe(0);
    activate(game, citadel, 0);
    settle(game);
    expect([A, B, C].map((p) => tokensNamed(game, "Food Token", p))).toEqual([0, 1, 1]);
    // Bob's own nonbasic, on Alice's turn: she is "you", and didn't tap it.
    const theirs = spawn(game, "Darksteel Citadel", B);
    passTo(game);
    activate(game, theirs, 0, { player: B });
    settle(game);
    expect([A, B, C].map((p) => tokensNamed(game, "Food Token", p))).toEqual([0, 1, 1]);
  });

  it("chaos: a trampling Worm with a +1/+1 counter for each Food on the battlefield", () => {
    const { game } = on("Forbidden Peach Orchard");
    game.debugApplyEffect(A, { kind: "create-token", token: "Food Token", count: 1 });
    game.debugApplyEffect(B, { kind: "create-token", token: "Food Token", count: 2 });
    roll(game, "chaos");
    const worm = named(game, "0/0 Trample Worm Token")[0]!;
    expect([pt(game, worm), counters(game, worm), keywords(game, worm).has("trample")]).toEqual([
      { power: 3, toughness: 3 },
      3,
      true,
    ]);
  });

  it("chaos: with no Food the Worm is 0/0 and dies", () => {
    const { game } = on("Forbidden Peach Orchard");
    roll(game, "chaos");
    expect(named(game, "0/0 Trample Worm Token")).toEqual([]);
  });
});

describe("Fleem-for-All", () => {
  const FLEEM = "Fleem, Goben's Creation Token";

  it("makes Fleem as you planeswalk there, and at each upkeep its planar controller takes and wakes it", () => {
    const { game, a, b } = nextTo("Fleem-for-All");
    roll(game, "planeswalker");
    expect(faceUp(game)).toBe("Fleem-for-All");
    const fleem = named(game, FLEEM)[0]!;
    expect([controller(game, fleem), pt(game, fleem), keywords(game, fleem).has("haste"), keywords(game, fleem).has("flying")]).toEqual([
      A,
      { power: 3, toughness: 3 },
      true,
      true,
    ]);
    // It attacks at once, and Bob's upkeep takes it, untapped.
    attack(game, a, [fleem]);
    expect([life(game, B), game.state.objects[fleem].tapped]).toEqual([17, true]);
    pickPermanents(b, fleem);
    nextTurn(game, "draw");
    expect([controller(game, fleem), game.state.objects[fleem].tapped, keywords(game, fleem).has("haste")]).toEqual([B, false, true]);
    expect(named(game, FLEEM)).toHaveLength(1);
    attack(game, b, [fleem], A);
    expect(life(game, A)).toBe(17);
  });

  it("takes the real card, by either of its names, rather than making one; you choose which of several", () => {
    const { game, a } = nextTo("Fleem-for-All", { players: 3 });
    const bobs = spawn(game, "Green Goblin", B, { tapped: true });
    const carols = spawn(game, "Green Goblin", C, { tapped: true });
    spawn(game, "Grizzly Bears", B);
    const seen = pickPermanents(a, carols);
    roll(game, "planeswalker");
    expect([...seen.offered].sort()).toEqual([bobs, carols].sort());
    expect([controller(game, bobs), controller(game, carols)]).toEqual([B, A]);
    expect([game.state.objects[bobs].tapped, game.state.objects[carols].tapped]).toEqual([true, false]);
    expect(keywords(game, carols).has("haste")).toBe(true);
    expect(named(game, FLEEM)).toHaveLength(0);
  });

  it("a Fleem token and the card are one legend (rule 201.3a)", () => {
    const { game } = nextTo("Fleem-for-All");
    roll(game, "planeswalker");
    const fleem = named(game, FLEEM)[0]!;
    const card = spawn(game, "Green Goblin");
    checkStateBased(game);
    settle(game);
    expect([zone(game, fleem), zone(game, card)].filter((z) => z === "battlefield")).toHaveLength(1);
  });

  it("chaos: ten Followers of Fleem", () => {
    const { game } = on("Fleem-for-All");
    roll(game, "chaos");
    expect(tokensNamed(game, "Follower of Fleem Token", A)).toBe(10);
    const one = named(game, "Follower of Fleem Token")[0]!;
    expect([pt(game, one), types(game, one)]).toEqual([{ power: 1, toughness: 1 }, ["creature"]]);
  });
});

describe("Georgia Technical Institute", () => {
  it("makes every player's spells with a T in their names cost {1} less, and no others, while it's face up", () => {
    const { game } = on("Georgia Technical Institute");
    lands(game, "Mountain", 1);
    lands(game, "Island", 1, B);
    lands(game, "Forest", 1, B);
    // {1}{R} each: one name has a T, the other none.
    const striker = toHand(game, "Goblin Striker");
    const piker = toHand(game, "Goblin Piker");
    expect([castable(game, striker), castable(game, piker)]).toEqual([true, false]);
    // Bob isn't the planar controller: {1}{U} with a T for one land, {1}{G} without one for two.
    const thinking = toHand(game, "Think Twice", B);
    const viper = toHand(game, "Ambush Viper", B);
    passTo(game);
    expect([castable(game, thinking, B), castable(game, viper, B)]).toEqual([true, true]);
    cast(game, thinking, { player: B });
    expect(zone(game, thinking)).toBe("graveyard");
    expect(named(game, "Island", B).concat(named(game, "Forest", B)).filter((id) => game.state.objects[id].tapped)).toHaveLength(1);
    expect(castable(game, viper, B)).toBe(false);
    nextTurn(game);
    nextTurn(game);
    roll(game, "planeswalker");
    expect(faceUp(game)).toBe("Tazeem");
    expect(castable(game, striker)).toBe(false);
  });

  it("reads the name of the part being cast: one half of a split card, an Adventure or its creature", () => {
    const { game } = on("Georgia Technical Institute");
    const theirs = spawn(game, "Darksteel Citadel", B);
    const victim = spawn(game, "Grizzly Bears", B);
    const could = (card: ObjectId, face: number, target: ObjectId): boolean =>
      game.canDispatch({ type: "cast-spell", player: A, card, ...(face > 0 ? { face } : {}), targets: face > 0 ? [ref(target)] : [] }) === null;
    // Wear is {1}{R}, and only Tear has the T (rule 709.3b).
    const wear = toHand(game, "Wear // Tear");
    lands(game, "Mountain", 1);
    expect(could(wear, 1, theirs)).toBe(false);
    lands(game, "Swamp", 1);
    expect(could(wear, 1, theirs)).toBe(true);
    // Murderous Rider and its Adventure, Swift End, are {1}{B}{B} each (715.3b).
    const rider = toHand(game, "Murderous Rider");
    lands(game, "Swamp", 1);
    game.state.objects[named(game, "Mountain", A)[0]!].tapped = true;
    expect([could(rider, 0, victim), could(rider, 1, victim)]).toEqual([false, true]);
  });

  it("gives trample to every creature with a T in its name, whoever controls it, and to none that has no name", () => {
    const { game } = on("Georgia Technical Institute");
    const mine = spawn(game, "Hill Giant");
    const theirs = spawn(game, "Hill Giant", B);
    const bear = spawn(game, "Grizzly Bears");
    // Named "Goblin Token" (rule 111.4).
    game.debugApplyEffect(A, { kind: "create-token", token: "Goblin Token", count: 1 });
    const goblin = named(game, "Goblin Token")[0]!;
    toLibrary(game, "Hill Giant");
    game.debugApplyEffect(A, { kind: "manifest", who: "you" });
    const faceDown = game.state.zones.shared.battlefield.at(-1)!;
    const tramples = (id: ObjectId): boolean => keywords(game, id).has("trample");
    expect(pt(game, faceDown)).toEqual({ power: 2, toughness: 2 });
    expect([mine, theirs, goblin, bear, faceDown].map(tramples)).toEqual([true, true, true, false, false]);
    roll(game, "planeswalker");
    expect([mine, theirs].map(tramples)).toEqual([false, false]);
  });

  it("chaos: X damage to a creature and X life, X the Ts among names of permanents you control", () => {
    const { game, a } = on("Georgia Technical Institute");
    const wurm = spawn(game, "Craw Wurm", B);
    lands(game, "Forest", 3, B);
    // Forest and Grizzly Bears: 1 and 0. Two Foods are each named "Food Token", a Treasure
    // "Treasure Token": 1, 1 and 2.
    lands(game, "Forest", 1);
    spawn(game, "Grizzly Bears");
    game.debugApplyEffect(A, { kind: "create-token", token: "Food Token", count: 2 });
    game.debugApplyEffect(A, { kind: "create-token", token: "Treasure Token", count: 1 });
    pickTargets(a, wurm);
    roll(game, "chaos");
    expect(life(game)).toBe(25);
    // The Wurm is 6/4: 5 damage kills it.
    expect(zone(game, wurm)).toBe("graveyard");
  });

  it("chaos: with no target chosen you still gain the life; with the one chosen gone, nothing happens", () => {
    const { game, a } = on("Georgia Technical Institute");
    const giant = spawn(game, "Hill Giant", B);
    lands(game, "Forest", 2);
    pickTargets(a, null);
    roll(game, "chaos");
    expect([life(game), game.state.objects[giant].damageMarked]).toEqual([22, 0]);
    lands(game, "Mountain", 1);
    pickTargets(a, giant);
    roll(game, "chaos", { settle: false });
    game.advanceUntil((s) => s.zones.shared.stack.length > 0 && s.awaiting === null);
    destroy(game, giant);
    settle(game);
    // Its only target is illegal, so it doesn't resolve (rule 608.2b).
    expect(life(game)).toBe(22);
  });
});

describe("Jace's Bloomburrow", () => {
  /** What Alice's cast of `card` may add: false for as printed, true for {3} more. */
  const offers = (game: Game, card: ObjectId, player: PlayerId = A): boolean[] =>
    game
      .legalActions(player)
      .filter((o): o is Extract<LegalAction, { kind: "cast-spell" }> => o.kind === "cast-spell" && o.card === card)
      .map((o) => o.keywordCosts?.optionalCost === true)
      .sort();
  const tapped = (game: Game, name: string): number =>
    named(game, name, A).filter((id) => game.state.objects[id].tapped).length;

  it("your creatures with power 4 or more can't be blocked by creatures with lesser power", () => {
    const setUp = (): { t: Table; mine: ObjectId[]; theirs: ObjectId[] } => {
      // Krosa next: on Tazeem nothing can block.
      const t = table({ planarDeck: ["Jace's Bloomburrow", "Krosa"] });
      const mine = ["Craw Wurm", "Rumbling Baloth", "Hill Giant"].map((name) => spawn(t.game, name));
      const theirs = ["Rumbling Baloth", "Hill Giant"].map((name) => spawn(t.game, name, B));
      return { t, mine, theirs };
    };
    const blocks = ({ t, mine, theirs }: ReturnType<typeof setUp>): ObjectId[][] => {
      const offer = blockOffer(t.game, t.a, mine);
      return theirs.map((id) => mine.filter((m) => offer.eligible.find((e) => e.blocker === id)?.canBlock.includes(m)));
    };
    const here = setUp();
    const [, baloth, giant] = here.mine;
    // Bob's Baloth (4) can block one with its own power but not the Wurm (6); his Giant (3) only
    // the Giant, whose power is under 4.
    expect(blocks(here)).toEqual([[baloth, giant], [giant]]);
    const away = setUp();
    roll(away.t.game, "planeswalker");
    expect(blocks(away)).toEqual([away.mine, away.mine]);
  });

  it("for {3} more, a creature you cast bites a creature an opponent controls as it enters", () => {
    const { game } = on("Jace's Bloomburrow");
    lands(game, "Plains", 5);
    const giant = spawn(game, "Hill Giant", B);
    // A 2/2 with lifelink for {W}{W}: the damage is its own.
    const sunstriker = toHand(game, "Ajani's Sunstriker");
    expect(offers(game, sunstriker)).toEqual([false, true]);
    cast(game, sunstriker, { keywordCosts: { optionalCost: true } });
    expect(zone(game, sunstriker)).toBe("battlefield");
    expect([tapped(game, "Plains"), game.state.objects[giant].damageMarked, life(game)]).toEqual([5, 2, 22]);
    // Not paid, no bite; and with {W}{W} left there is nothing to pay it with.
    const other = toHand(game, "Ajani's Sunstriker");
    for (const id of named(game, "Plains", A).slice(0, 2)) game.state.objects[id].tapped = false;
    expect(offers(game, other)).toEqual([false]);
    expect(() => cast(game, other, { keywordCosts: { optionalCost: true } })).toThrow();
    cast(game, other);
    expect([zone(game, other), game.state.objects[giant].damageMarked, life(game)]).toEqual(["battlefield", 2, 22]);
  });

  it("only for creature spells, and only yours, while it's face up", () => {
    const { game } = on("Jace's Bloomburrow");
    lands(game, "Island", 6);
    lands(game, "Swamp", 6);
    lands(game, "Forest", 5, B);
    spawn(game, "Hill Giant", B);
    const divination = toHand(game, "Divination");
    const rider = toHand(game, "Murderous Rider");
    const viper = toHand(game, "Ambush Viper", B);
    expect(offers(game, divination)).toEqual([false]);
    expect(() => cast(game, divination, { keywordCosts: { optionalCost: true } })).toThrow();
    // The creature with it or without; its Adventure (an instant) without.
    const ways = game
      .legalActions(A)
      .filter((o): o is Extract<LegalAction, { kind: "cast-spell" }> => o.kind === "cast-spell" && o.card === rider)
      .map((o) => [o.face ?? 0, o.keywordCosts?.optionalCost === true]);
    expect(ways).toHaveLength(3);
    expect(ways).toEqual(expect.arrayContaining([[0, false], [0, true], [1, false]]));
    passTo(game);
    expect(offers(game, viper, B)).toEqual([false]);
    // On Bob's turn he is the planar controller.
    nextTurn(game);
    expect(offers(game, viper, B)).toEqual([false, true]);
    roll(game, "planeswalker");
    expect(offers(game, viper, B)).toEqual([false]);
  });

  it("the bite still comes once the plane has been left, and from a creature that's gone", () => {
    const { game } = on("Jace's Bloomburrow");
    lands(game, "Forest", 10);
    const giant = spawn(game, "Hill Giant", B);
    const first = toHand(game, "Grizzly Bears");
    const second = toHand(game, "Grizzly Bears");
    cast(game, first, { keywordCosts: { optionalCost: true }, settle: false });
    game.debugApplyEffect(A, { kind: "planeswalk" });
    expect(faceUp(game)).toBe("Tazeem");
    settle(game);
    expect([zone(game, first), game.state.objects[giant].damageMarked]).toEqual(["battlefield", 2]);
    // Bitten again by a Bears destroyed while the bite was on the stack: its last known power.
    game.debugApplyEffect(A, { kind: "planeswalk" });
    expect(faceUp(game)).toBe("Jace's Bloomburrow");
    const wurm = spawn(game, "Craw Wurm", B);
    destroy(game, giant);
    cast(game, second, { keywordCosts: { optionalCost: true }, settle: false });
    game.advanceUntil((s) => s.objects[second].zone === "battlefield" && s.zones.shared.stack.length > 0 && s.awaiting === null);
    destroy(game, second);
    settle(game);
    expect([zone(game, second), game.state.objects[wurm].damageMarked]).toEqual(["graveyard", 2]);
  });

  it("with no creature an opponent controls there's nothing to bite, and it comes only once", () => {
    const { game } = on("Jace's Bloomburrow");
    lands(game, "Forest", 5);
    const bear = toHand(game, "Grizzly Bears");
    cast(game, bear, { keywordCosts: { optionalCost: true } });
    expect(zone(game, bear)).toBe("battlefield");
    // Blinked with a target there now, it's a new object: no second bite.
    const giant = spawn(game, "Hill Giant", B);
    game.debugApplyEffect(A, { kind: "flicker", target: 0 }, [ref(bear)]);
    checkStateBased(game);
    settle(game);
    expect([zone(game, bear), game.state.objects[giant].damageMarked]).toEqual(["battlefield", 0]);
  });

  it("chaos: your opponents' creatures have base power and toughness 1/1 until end of turn", () => {
    const { game } = on("Jace's Bloomburrow", { players: 3 });
    const mine = spawn(game, "Hill Giant");
    const theirs = spawn(game, "Hill Giant", B);
    const carols = spawn(game, "Craw Wurm", C);
    game.debugApplyEffect(B, { kind: "add-counter", target: 0, counter: "+1/+1", amount: 1 }, [ref(theirs)]);
    roll(game, "chaos");
    const late = spawn(game, "Hill Giant", B);
    const size = (id: ObjectId): string => `${pt(game, id).power}/${pt(game, id).toughness}`;
    expect([mine, theirs, carols, late].map(size)).toEqual(["3/3", "2/2", "1/1", "3/3"]);
    nextTurn(game);
    expect([theirs, carols].map(size)).toEqual(["4/4", "6/4"]);
  });
});

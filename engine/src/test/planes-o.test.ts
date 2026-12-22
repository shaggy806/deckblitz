/**
 * Playtest planes (Unknown Event) that make creatures cheaper and hasty, blink a creature that was
 * a face-down card, hand out Food, gather Goblins, read the letters of names, bite, and exile
 * outlaws and forbid crimes, each played for real: "when you planeswalk here" and "whenever chaos
 * ensues" from the planar die (rule 901.9), the rest through the turn, combat and the stack. "You"
 * is the planar controller, whoever's turn it is (311.5).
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
  pickPermanents,
  pickTargets,
  pt,
  ref,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  toLibrary,
  toStep,
  tokensNamed,
  turnTotal,
  types,
  watchTargets,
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

describe("Jace's Thuuuuunder Junction", () => {
  const crimes = (game: Game): number => turnTotal(game.state, A, "crime");

  it("exiles every outlaw as you planeswalk there, and they return once the game leaves it", () => {
    const { game } = nextTo("Jace's Thuuuuunder Junction");
    const assassin = spawn(game, "Royal Assassin", B);
    // Every creature type, so an outlaw; Bob's, though Alice controls it.
    const changeling = spawn(game, "Woodland Changeling", B);
    game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(changeling)]);
    const pirate = spawn(game, "Goblin Trailblazer");
    const wizard = spawn(game, "Prodigal Sorcerer");
    game.debugApplyEffect(A, { kind: "create-token", token: "Mercenary Token", count: 1 });
    roll(game, "planeswalker");
    expect(faceUp(game)).toBe("Jace's Thuuuuunder Junction");
    expect([assassin, changeling, pirate, wizard].map((id) => zone(game, id))).toEqual(["exile", "exile", "exile", "battlefield"]);
    expect(tokensNamed(game, "Mercenary Token")).toBe(0);
    // One entering now stays: the exile happened once.
    const late = spawn(game, "Royal Assassin");
    nextTurn(game);
    expect([zone(game, late), zone(game, assassin)]).toEqual(["battlefield", "exile"]);
    roll(game, "planeswalker");
    expect(faceUp(game)).toBe("Krosa");
    expect([assassin, changeling, pirate].map((id) => [zone(game, id), controller(game, id)])).toEqual([
      ["battlefield", B],
      ["battlefield", B],
      ["battlefield", A],
    ]);
    expect(tokensNamed(game, "Mercenary Token")).toBe(0);
  });

  it("exiles nothing if the game has left it before that resolves (rule 610.3b)", () => {
    const { game } = nextTo("Jace's Thuuuuunder Junction");
    const assassin = spawn(game, "Royal Assassin", B);
    roll(game, "planeswalker", { settle: false });
    game.advanceUntil(() => faceUp(game) === "Jace's Thuuuuunder Junction");
    game.debugApplyEffect(A, { kind: "planeswalk" });
    expect(faceUp(game)).toBe("Krosa");
    settle(game);
    expect(zone(game, assassin)).toBe("battlefield");
  });

  it("no player can cast a spell or activate an ability at an opponent, what they control or their graveyard", () => {
    const { game } = on("Jace's Thuuuuunder Junction");
    lands(game, "Mountain", 1);
    lands(game, "Swamp", 1);
    lands(game, "Mountain", 1, B);
    lands(game, "Island", 2, B);
    const mine = spawn(game, "Prodigal Sorcerer");
    const theirs = spawn(game, "Grizzly Bears", B);
    const myDead = toGraveyard(game, "Hill Giant");
    const theirDead = toGraveyard(game, "Hill Giant", B);
    const bolt = toHand(game, "Lightning Bolt");
    const cremate = toHand(game, "Cremate");
    expect([B, theirs, A, mine].map((to) => castable(game, bolt, A, to))).toEqual([false, false, true, true]);
    expect([theirDead, myDead].map((to) => castable(game, cremate, A, to))).toEqual([false, true]);
    // What's offered is what may be chosen.
    const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === bolt);
    const offered = offer?.kind === "cast-spell" ? offer.targetOptions[0]!.map((t) => (t.kind === "player" ? t.player : t.object)) : [];
    expect([...offered].sort()).toEqual([A, mine].sort());
    expect(() => activate(game, mine, 0, { targets: [ref(B)] })).toThrow(/crime/);
    activate(game, mine, 0, { targets: [ref(A)] });
    expect(life(game)).toBe(19);
    // Nor may Bob: at Alice, or at her spell on the stack.
    const theirBolt = toHand(game, "Lightning Bolt", B);
    const counter = toHand(game, "Counterspell", B);
    cast(game, bolt, { targets: [ref(A)], settle: false });
    passTo(game);
    expect([castable(game, theirBolt, B, A), castable(game, theirBolt, B, B), castable(game, counter, B, bolt)]).toEqual([false, true, false]);
    settle(game);
    expect(life(game)).toBe(16);
    // Off the plane they may again.
    roll(game, "planeswalker");
    passTo(game);
    expect(castable(game, theirBolt, B, A)).toBe(true);
  });

  it("a triggered ability takes a target that's no crime, or is removed for want of one (rule 603.3d)", () => {
    const { game, a } = on("Jace's Thuuuuunder Junction");
    lands(game, "Mountain", 4);
    lands(game, "Swamp", 2);
    const theirs = spawn(game, "Hill Giant", B);
    toHand(game, "Forest", B);
    const inHand = hand(game, B).length;
    const seen = watchTargets(a, (offered) => [offered[0]![0]!]);
    // "Target opponent discards a card".
    cast(game, toHand(game, "Ravenous Rats"));
    expect([hand(game, B).length, seen.asked]).toEqual([inHand, 0]);
    // "4 damage to target creature": Alice's Rats, or the Kavu itself.
    const kavu = toHand(game, "Flametongue Kavu");
    cast(game, kavu);
    expect(seen.asked).toBe(1);
    expect(seen.offered[0]).not.toContain(theirs);
    expect(seen.offered[0]).toContain(kavu);
    expect(game.state.objects[theirs].damageMarked).toBe(0);
    expect(crimes(game)).toBe(0);
  });

  it("an ability with a target for each graveyard that has one is removed whole when one would be a crime", () => {
    const both = on("Jace's Thuuuuunder Junction").game;
    const mine = toGraveyard(both, "Divination");
    const theirs = toGraveyard(both, "Divination", B);
    enter(both, "Mysterious Stranger");
    expect([zone(both, mine), zone(both, theirs)]).toEqual(["graveyard", "graveyard"]);
    // With no such card in Bob's, the one target is Alice's own.
    const alone = on("Jace's Thuuuuunder Junction").game;
    const only = toGraveyard(alone, "Divination");
    toGraveyard(alone, "Grizzly Bears", B);
    enter(alone, "Mysterious Stranger");
    expect(zone(alone, only)).toBe("exile");
  });

  it("a target already chosen, and a copy's new ones, are no new crime", () => {
    const { game, a } = nextTo("Jace's Thuuuuunder Junction");
    lands(game, "Mountain", 4);
    const bolt = toHand(game, "Lightning Bolt");
    cast(game, bolt, { targets: [ref(B)], settle: false });
    expect(crimes(game)).toBe(1);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    expect(faceUp(game)).toBe("Jace's Thuuuuunder Junction");
    settle(game);
    expect(life(game, B)).toBe(17);
    // Alice's own Bolt at herself, copied (rule 707.10c): the copy may be aimed at Bob.
    const second = toHand(game, "Lightning Bolt");
    const copy = toHand(game, "Reverberate");
    cast(game, second, { targets: [ref(A)], settle: false });
    pickModes(a, 0);
    pickTargets(a, B);
    cast(game, copy, { targets: [ref(second)] });
    expect([life(game, A), life(game, B)]).toEqual([17, 14]);
    expect(crimes(game)).toBe(1);
  });

  it("chaos: a counter on each creature you control, then one more for each outlaw card exiled with it", () => {
    const { game } = nextTo("Jace's Thuuuuunder Junction");
    spawn(game, "Royal Assassin", B);
    spawn(game, "Goblin Trailblazer");
    game.debugApplyEffect(A, { kind: "create-token", token: "Mercenary Token", count: 1 });
    roll(game, "planeswalker");
    const mine = [spawn(game, "Grizzly Bears"), spawn(game, "Hill Giant")];
    const theirs = spawn(game, "Grizzly Bears", B);
    // Two cards; the token is no card, and left exile. In two lots, each with Hardened Scales'
    // one more: 1 + 1, then 2 + 1.
    spawn(game, "Hardened Scales");
    lands(game, "Wastes", 1);
    roll(game, "chaos");
    expect([...mine, theirs].map((id) => counters(game, id))).toEqual([5, 5, 0]);
  });

  it("chaos: with no outlaw exiled, just the one counter", () => {
    const { game } = on("Jace's Thuuuuunder Junction");
    const mine = spawn(game, "Grizzly Bears");
    // Already here as the game began (rule 901.5): nobody planeswalked to it.
    const assassin = spawn(game, "Royal Assassin", B);
    roll(game, "chaos");
    expect([counters(game, mine), counters(game, assassin), zone(game, assassin)]).toEqual([1, 0, "battlefield"]);
  });
});

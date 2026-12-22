/**
 * Planes about combat: Bad Wolf Bay, Bowie Base One, Glen Elendra, Kharasha Foothills, Math is for
 * Blockers (Plane), New Argive, Prahv, The Golden City of Orazca (ascend off a plane, rules
 * 702.131b and 901.7), The Great Aerie, The Lux Foundation Library, The Western Cloud and Valor's
 * Reach. Every ability is played through the turn structure or the planar die; `planes.test.ts`
 * pins the texts. "You" is the planar controller, the active player (rule 901.6).
 */
import { describe, expect, it } from "vitest";

import { defineCard } from "../cards/define.js";
import type { EffectSpec } from "../effects.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { PlanarFace } from "../random-results.js";

import {
  A,
  B,
  C,
  D,
  attack,
  cast,
  counters,
  destroy,
  enter,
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
  watchTargets,
  zone,
} from "./harness.js";

/** A plane that does nothing in these games: the one planeswalked to. */
const QUIET = "New Argive";

type Opts = Omit<NonNullable<Parameters<typeof table>[0]>, "seed" | "planarDeck">;

const faceUpNames = (game: Game): string[] =>
  (game.state.planechase?.faceUp ?? []).map(({ object }) => game.state.objects[object].cardName);

const roll = (game: Game, player: PlayerId = A): void => {
  game.dispatch({ type: "roll-planar-die", player });
  settle(game);
};

/** A Planechase table whose first roll of the planar die comes up `face`: the seed is searched
 * for (the die is the game's own random stream). */
function tableRolling(face: PlanarFace, planarDeck: readonly string[], opts: Opts = {}) {
  for (let seed = 1; seed < 200; seed += 1) {
    const probe = table({ seed, planarDeck, ...opts });
    probe.game.dispatch({ type: "roll-planar-die", player: A });
    const rolled = probe.game.state.eventLog.find((e) => e.type === "dice-rolled" && e.planar !== undefined);
    if (rolled?.type === "dice-rolled" && rolled.planar === face) return table({ seed, planarDeck, ...opts });
  }
  throw new Error(`no seed under 200 rolls ${face}`);
}

const playable = (game: Game, land: ObjectId): boolean =>
  game.legalActions(A).some((a) => a.kind === "play-land" && a.card === land);
const castable = (game: Game, card: ObjectId, player: PlayerId = A): boolean =>
  game.legalActions(player).some((a) => a.kind === "cast-spell" && a.card === card);
const canAttack = (game: Game, player: PlayerId, attacker: ObjectId, defender: PlayerId): boolean =>
  game.canDispatch({ type: "declare-attackers", player, attackers: [{ attacker, defender }] }) === null;
/** Run until `player` is asked for attackers. */
const toAttackers = (game: Game, player: PlayerId): void =>
  game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === player);
/** The creatures `player` may declare as attackers in this turn's combat: none if the game never
 * asks. A test of "can't attack" checks a creature that can beside it. */
function mayAttack(game: Game, player: PlayerId): readonly ObjectId[] {
  const turn = game.state.turn.number;
  game.advanceUntil((s) => s.awaiting?.kind === "attackers" || s.turn.step === "postcombat-main" || s.turn.number > turn);
  const offer = game.legalActions(player).find((a) => a.kind === "declare-attackers");
  return offer?.kind === "declare-attackers" ? offer.eligible : [];
}
/** `player` takes control of `object` for good. */
const steal = (game: Game, object: ObjectId, player: PlayerId = A): void =>
  game.debugApplyEffect(player, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(object)]);
const life4 = (game: Game): number[] => [A, B, C, D].map((p) => life(game, p));

describe("Bad Wolf Bay", () => {
  it("exiles a creature as combat begins, back under its owner's control at the next end step", () => {
    const { game, a, b } = table({ planarDeck: ["Bad Wolf Bay", QUIET] });
    const bears = spawn(game, "Grizzly Bears", B);
    steal(game, bears);
    pickTargets(a, bears);
    toStep(game, "begin-combat");
    settle(game);
    expect(zone(game, bears)).toBe("exile");
    toStep(game, "postcombat-main");
    expect(zone(game, bears)).toBe("exile");
    toStep(game, "end");
    settle(game);
    expect(zone(game, bears)).toBe("battlefield");
    expect(game.state.objects[bears].controller).toBe(B);
    // Bob's turn: the plane is his (rule 901.6), and so is the choice.
    const mine = spawn(game, "Hill Giant");
    pickTargets(b, mine);
    nextTurn(game, "begin-combat");
    settle(game);
    expect(zone(game, mine)).toBe("exile");
    toStep(game, "end", B);
    settle(game);
    expect(zone(game, mine)).toBe("battlefield");
  });

  it("exiles up to one: none may be chosen", () => {
    const { game, a } = table({ planarDeck: ["Bad Wolf Bay", QUIET] });
    const bears = spawn(game, "Grizzly Bears", B);
    const seen = watchTargets(a);
    toStep(game, "postcombat-main");
    expect(seen.asked).toBe(1);
    expect(seen.offered).toEqual([[bears]]);
    expect(zone(game, bears)).toBe("battlefield");
  });

  it("chaos: nothing enters from exile this turn, then planeswalk", () => {
    const { game } = tableRolling("chaos", ["Bad Wolf Bay", QUIET]);
    const forest = toLibrary(game, "Forest");
    const bears = toLibrary(game, "Grizzly Bears");
    lands(game, "Mountain", 2);
    lands(game, "Forest", 2);
    lands(game, "Plains", 1);
    cast(game, toHand(game, "Reckless Impulse"));
    expect(playable(game, forest)).toBe(true);
    roll(game);
    expect(faceUpNames(game)).toEqual([QUIET]);
    // The rule outlasts the plane: a land there can't be played (701.18a), one in hand can.
    expect(playable(game, forest)).toBe(false);
    expect(playable(game, toHand(game, "Plains"))).toBe(true);
    // A spell cast from exile enters from the stack; Cloudshift's return can't happen.
    cast(game, bears, { via: "impulse" });
    expect(zone(game, bears)).toBe("battlefield");
    cast(game, toHand(game, "Cloudshift"), { targets: [ref(bears)] });
    expect(zone(game, bears)).toBe("exile");
    // This turn only.
    nextTurn(game);
    nextTurn(game);
    expect(zone(game, bears)).toBe("exile");
    expect(playable(game, forest)).toBe(true);
  });

  it("chaos after combat leaves the creature it exiled in exile for good", () => {
    const { game, a } = tableRolling("chaos", ["Bad Wolf Bay", QUIET]);
    const bears = spawn(game, "Grizzly Bears", B);
    pickTargets(a, bears);
    toStep(game, "postcombat-main");
    expect(zone(game, bears)).toBe("exile");
    roll(game);
    toStep(game, "end");
    settle(game);
    expect(zone(game, bears)).toBe("exile");
    nextTurn(game, "end");
    settle(game);
    expect(zone(game, bears)).toBe("exile");
  });
});

describe("Bowie Base One", () => {
  it("goads a creature of the player to your left's at your end step", () => {
    const { game, a, b } = table({ players: 3, planarDeck: ["Bowie Base One", QUIET] });
    spawn(game, "Grizzly Bears");
    const [bobs, bobsOther] = [spawn(game, "Grizzly Bears", B), spawn(game, "Hill Giant", B)];
    const [carols, carolsOther] = [spawn(game, "Grizzly Bears", C), spawn(game, "Hill Giant", C)];
    const seen = watchTargets(a, () => [bobs]);
    toStep(game, "end");
    settle(game);
    expect(seen.offered).toEqual([[bobs, bobsOther]]);
    expect(game.state.objects[bobs].goadedBy).toEqual([A]);
    // It attacks if able, and someone other than alice.
    toAttackers(game, B);
    expect(game.canDispatch({ type: "declare-attackers", player: B, attackers: [] })).not.toBeNull();
    expect(canAttack(game, B, bobs, A)).toBe(false);
    expect(canAttack(game, B, bobs, C)).toBe(true);
    // Bob's end step: the plane is his, and carol is to his left.
    b.declareAttackersFn = () => [{ attacker: bobs, defender: C }];
    const next = watchTargets(b, () => [carols]);
    toStep(game, "end", B);
    settle(game);
    expect(next.offered).toEqual([[carols, carolsOther]]);
    expect(game.state.objects[carols].goadedBy).toEqual([B]);
  });

  it("passes by a player who has left the game, and needs a creature there", () => {
    const { game } = table({ players: 3, planarDeck: ["Bowie Base One", QUIET] });
    const mine = spawn(game, "Grizzly Bears");
    const carols = spawn(game, "Grizzly Bears", C);
    const goaded = (): (PlayerId[] | undefined)[] => [mine, carols].map((id) => game.state.objects[id].goadedBy);
    toStep(game, "end");
    settle(game);
    // Bob, to alice's left, has no creature.
    expect(goaded()).toEqual([undefined, undefined]);
    game.debugApplyEffect(A, { kind: "lose-game", target: 0 }, [ref(B)]);
    settle(game);
    toStep(game, "end");
    settle(game);
    // Alice's, by carol on carol's turn between; carol's, by alice now.
    expect(game.state.objects[carols].goadedBy).toEqual([A]);
  });

  it("chaos: a target creature has islandwalk until end of turn", () => {
    const { game, a, b } = tableRolling("chaos", ["Bowie Base One", QUIET]);
    const bear = spawn(game, "Grizzly Bears");
    const wall = spawn(game, "Wall of Stone", B);
    lands(game, "Island", 1, B);
    pickTargets(a, bear);
    roll(game);
    expect(keywords(game, bear).has("islandwalk")).toBe(true);
    b.declareBlockersFn = () => [{ blocker: wall, attacker: bear }];
    attack(game, a, [bear]);
    expect(life(game, B)).toBe(18);
    pickTargets(a, wall);
    nextTurn(game);
    expect(keywords(game, bear).has("islandwalk")).toBe(false);
  });

  it("chaos: with no Island across the table the creature can be blocked", () => {
    const { game, a, b } = tableRolling("chaos", ["Bowie Base One", QUIET]);
    const bear = spawn(game, "Grizzly Bears");
    const wall = spawn(game, "Wall of Stone", B);
    pickTargets(a, bear);
    roll(game);
    b.declareBlockersFn = () => [{ blocker: wall, attacker: bear }];
    attack(game, a, [bear]);
    expect(life(game, B)).toBe(20);
  });
});

describe("Glen Elendra", () => {
  const PLANAR = ["Glen Elendra", QUIET];
  const controllers = (game: Game, ...ids: ObjectId[]): PlayerId[] => ids.map((id) => game.state.objects[id].controller);

  it("exchanges a creature that dealt a player combat damage for one of that player's, for good", () => {
    const { game, a } = table({ players: 3, planarDeck: PLANAR });
    const [toBob, toCarol, home] = ["Grizzly Bears", "Hill Giant", "Craw Wurm"].map((n) => spawn(game, n));
    const bobs = spawn(game, "Wall of Stone", B);
    spawn(game, "Wall of Stone", C);
    a.declareAttackersFn = () => [
      { attacker: toBob, defender: B },
      { attacker: toCarol, defender: C },
    ];
    pickModes(a, 0);
    const seen = watchTargets(a, () => [toBob, bobs]);
    toStep(game, "postcombat-main");
    expect(seen.asked).toBe(1);
    expect([...seen.offered[0]].sort()).toEqual([toBob, toCarol].sort());
    expect(controllers(game, toBob, bobs, toCarol, home)).toEqual([B, A, A, A]);
    nextTurn(game);
    expect(controllers(game, toBob, bobs)).toEqual([B, A]);
  });

  it("needs a creature that damaged a player, and one that player controls", () => {
    // Blocked, it dealt damage to a creature alone.
    const blocked = table({ planarDeck: PLANAR });
    const mine = spawn(blocked.game, "Grizzly Bears");
    const wall = spawn(blocked.game, "Wall of Stone", B);
    blocked.b.declareBlockersFn = () => [{ blocker: wall, attacker: mine }];
    pickModes(blocked.a, 0);
    const none = watchTargets(blocked.a);
    attack(blocked.game, blocked.a, [mine]);
    expect(none.asked).toBe(0);
    expect(controllers(blocked.game, mine, wall)).toEqual([A, B]);

    // Bob, dealt the damage, has no creature: carol's won't do.
    const { game, a } = table({ players: 3, planarDeck: PLANAR });
    const bear = spawn(game, "Grizzly Bears");
    const carols = spawn(game, "Wall of Stone", C);
    pickModes(a, 0);
    attack(game, a, [bear]);
    expect(life(game, B)).toBe(18);
    expect(controllers(game, bear, carols)).toEqual([A, C]);
  });

  it("is a 'may', and all or nothing", () => {
    const { game, a } = table({ planarDeck: PLANAR });
    const [bear, theirs] = [spawn(game, "Grizzly Bears"), spawn(game, "Wall of Stone", B)];
    pickTargets(a, bear, theirs);
    pickModes(a);
    attack(game, a, [bear]);
    expect(controllers(game, bear, theirs)).toEqual([A, B]);

    // Bob's creature is gone before it resolves.
    const gone = table({ planarDeck: PLANAR });
    const mine = spawn(gone.game, "Grizzly Bears");
    const target = spawn(gone.game, "Wall of Stone", B);
    pickTargets(gone.a, mine, target);
    pickModes(gone.a, 0);
    gone.a.declareAttackersFn = () => [{ attacker: mine, defender: B }];
    gone.game.advanceUntil((s) => s.turn.step === "end-combat" && s.zones.shared.stack.length === 1);
    destroy(gone.game, target);
    settle(gone.game);
    expect(controllers(gone.game, mine)).toEqual([A]);
  });

  it("takes one token of a stack that attacked", () => {
    const { game, a } = table({ planarDeck: PLANAR });
    game.debugApplyEffect(A, { kind: "create-token", token: "Soldier Token", count: 20 });
    const [stack] = named(game, "Soldier Token");
    const wall = spawn(game, "Wall of Stone", B);
    nextTurn(game);
    nextTurn(game);
    a.declareAttackersFn = () => [{ attacker: stack, defender: B, count: 3 }];
    pickModes(a, 0);
    const seen = watchTargets(a, (offered) => [offered[0][0], wall]);
    toStep(game, "postcombat-main");
    expect(life(game, B)).toBe(17);
    expect(seen.offered[0]).toHaveLength(3);
    expect([tokensNamed(game, "Soldier Token", A), tokensNamed(game, "Soldier Token", B)]).toEqual([19, 1]);
    expect(controllers(game, wall)).toEqual([A]);
  });

  it("reads this combat alone in a turn with two", () => {
    const { game, a } = table({ planarDeck: PLANAR });
    const [once, twice] = [spawn(game, "Grizzly Bears"), spawn(game, "Hill Giant")];
    const wall = spawn(game, "Wall of Stone", B);
    lands(game, "Mountain", 4);
    pickModes(a);
    const first = watchTargets(a, () => [once, wall]);
    attack(game, a, [once, twice]);
    expect([...first.offered[0]].sort()).toEqual([once, twice].sort());
    cast(game, toHand(game, "Relentless Assault"));
    a.declareAttackersFn = () => [{ attacker: twice, defender: B }];
    pickModes(a, 0);
    pickTargets(a, twice, wall);
    game.advanceUntil((s) => s.turn.step === "end");
    expect(game.state.turn.number).toBe(1);
    expect(life(game, B)).toBe(12);
    // Only the one that dealt damage in this combat, though it had in the first too.
    expect(controllers(game, once, twice, wall)).toEqual([A, B, A]);
  });

  it("chaos: takes a creature you own back from whoever has it, for good", () => {
    const { game, a } = tableRolling("chaos", PLANAR);
    const mine = spawn(game, "Grizzly Bears");
    const other = spawn(game, "Hill Giant");
    const bobs = spawn(game, "Wall of Stone", B);
    steal(game, mine, B);
    const seen = watchTargets(a, () => [mine]);
    roll(game);
    expect([...seen.offered[0]].sort()).toEqual([mine, other].sort());
    expect(controllers(game, mine, bobs)).toEqual([A, B]);
    a.declareAttackersFn = () => [];
    nextTurn(game);
    expect(controllers(game, mine)).toEqual([A]);
  });
});

describe("Kharasha Foothills", () => {
  const PLANAR = ["Kharasha Foothills", QUIET];
  const copies = (game: Game, player: PlayerId = A): ObjectId[] =>
    named(game, "Grizzly Bears", player).filter((id) => game.state.objects[id].isToken === true);

  it("copies the attacker for each other opponent, tapped and attacking them, until the next end step", () => {
    const { game, a } = table({ players: 4, planarDeck: PLANAR });
    const bear = spawn(game, "Grizzly Bears");
    pickModes(a, 0);
    a.declareAttackersFn = () => [{ attacker: bear, defender: B }];
    game.advanceUntil((s) => s.turn.step === "declare-blockers");
    const made = copies(game);
    expect(made.map((id) => game.state.objects[id].attacking).sort()).toEqual([C, D]);
    expect(made.every((id) => game.state.objects[id].tapped)).toBe(true);
    toStep(game, "postcombat-main");
    expect(life4(game)).toEqual([20, 18, 18, 18]);
    expect(tokensNamed(game, "Grizzly Bears")).toBe(2);
    toStep(game, "end");
    settle(game);
    expect(tokensNamed(game, "Grizzly Bears")).toBe(0);
    expect(zone(game, bear)).toBe("battlefield");
  });

  it("asks for each opponent apart: no for carol, yes for dave", () => {
    const { game, a } = table({ players: 4, planarDeck: PLANAR });
    const bear = spawn(game, "Grizzly Bears");
    const answers: number[][] = [[], [0]];
    a.chooseModesFn = () => answers.shift() ?? [];
    attack(game, a, [bear]);
    expect(answers).toEqual([]);
    expect(life4(game)).toEqual([20, 18, 20, 18]);
  });

  it("needs an attack on a player, and an opponent besides that one", () => {
    const { game, a } = table({ players: 3, planarDeck: PLANAR });
    const bear = spawn(game, "Grizzly Bears");
    const jace = spawn(game, "Jace Beleren", B);
    pickModes(a, 0);
    attack(game, a, [bear], jace);
    expect(tokensNamed(game, "Grizzly Bears")).toBe(0);
    expect(life(game, C)).toBe(20);

    const two = table({ planarDeck: PLANAR });
    const alone = spawn(two.game, "Grizzly Bears");
    pickModes(two.a, 0);
    attack(two.game, two.a, [alone]);
    expect(tokensNamed(two.game, "Grizzly Bears")).toBe(0);
    expect(life(two.game, B)).toBe(18);
  });

  it("is bob's on bob's turn", () => {
    const { game, b } = table({ players: 3, planarDeck: PLANAR });
    const bear = spawn(game, "Grizzly Bears", B);
    pickModes(b, 0);
    b.declareAttackersFn = () => [{ attacker: bear, defender: A }];
    nextTurn(game, "postcombat-main");
    expect([life(game, A), life(game, B), life(game, C)]).toEqual([18, 20, 18]);
    expect(copies(game, B)).toHaveLength(1);
  });

  it("chaos: sacrifices any number of creatures for that much damage", () => {
    const { game, a } = tableRolling("chaos", PLANAR);
    const mine = [spawn(game, "Grizzly Bears"), spawn(game, "Hill Giant"), spawn(game, "Ornithopter")];
    const wall = spawn(game, "Wall of Stone", B);
    pickTargets(a, wall);
    pickModes(a, 0);
    const seen = pickPermanents(a, mine[0], mine[1]);
    roll(game);
    expect([...seen.offered].sort()).toEqual([...mine].sort());
    expect(mine.map((id) => zone(game, id))).toEqual(["graveyard", "graveyard", "battlefield"]);
    expect(game.state.objects[wall].damageMarked).toBe(2);
  });

  it("chaos: sacrificing none deals none, and with its target gone nothing is sacrificed", () => {
    const { game, a } = tableRolling("chaos", PLANAR);
    const bear = spawn(game, "Grizzly Bears");
    const wall = spawn(game, "Wall of Stone", B);
    pickTargets(a, wall);
    pickModes(a, 0);
    pickPermanents(a);
    roll(game);
    expect(zone(game, bear)).toBe("battlefield");
    expect(game.state.objects[wall].damageMarked).toBe(0);

    const gone = tableRolling("chaos", PLANAR);
    const mine = spawn(gone.game, "Grizzly Bears");
    const theirs = spawn(gone.game, "Wall of Stone", B);
    pickTargets(gone.a, theirs);
    pickModes(gone.a, 0);
    pickPermanents(gone.a, mine);
    gone.game.dispatch({ type: "roll-planar-die", player: A });
    gone.game.advanceUntil((s) => s.zones.shared.stack.length === 1 && s.priority.holder === A);
    destroy(gone.game, theirs);
    settle(gone.game);
    expect(zone(gone.game, theirs)).toBe("graveyard");
    expect(zone(gone.game, mine)).toBe("battlefield");
  });
});

describe("Math is for Blockers (Plane)", () => {
  const PLANAR = ["Math is for Blockers (Plane)", QUIET];

  it("exiles an attacker, back tapped and attacking at its owner's next declare attackers step", () => {
    const { game, a } = table({ planarDeck: PLANAR });
    const bear = spawn(game, "Grizzly Bears");
    attack(game, a, [bear]);
    expect(zone(game, bear)).toBe("exile");
    expect(life(game, B)).toBe(20);
    a.declareAttackersFn = () => [];
    // Not in bob's combat.
    nextTurn(game, "postcombat-main");
    expect(zone(game, bear)).toBe("exile");
    // Alice's, though she declares no attackers.
    nextTurn(game, "declare-blockers");
    expect(zone(game, bear)).toBe("battlefield");
    expect(game.state.objects[bear].tapped).toBe(true);
    expect(game.state.objects[bear].attacking).toBe(B);
    // It was never declared as an attacker (508.4): it stays, and deals its damage.
    toStep(game, "postcombat-main");
    expect(zone(game, bear)).toBe("battlefield");
    expect(life(game, B)).toBe(18);
    // Declared again, it's exiled again.
    nextTurn(game);
    a.declareAttackersFn = () => [{ attacker: bear, defender: B }];
    nextTurn(game, "postcombat-main");
    expect(zone(game, bear)).toBe("exile");
    expect(life(game, B)).toBe(18);
  });

  it("returns a stolen creature under its owner's control, in the owner's own combat", () => {
    const { game, a } = table({ planarDeck: PLANAR });
    const bear = spawn(game, "Grizzly Bears", B);
    steal(game, bear);
    nextTurn(game);
    nextTurn(game);
    attack(game, a, [bear]);
    expect(zone(game, bear)).toBe("exile");
    a.declareAttackersFn = () => [];
    nextTurn(game, "declare-blockers");
    expect(zone(game, bear)).toBe("battlefield");
    expect(game.state.objects[bear].controller).toBe(B);
    expect(game.state.objects[bear].attacking).toBe(A);
    toStep(game, "postcombat-main", B);
    expect(life(game, A)).toBe(18);
  });

  it("counts an additional combat the same turn", () => {
    const { game, a } = table({ planarDeck: PLANAR });
    const bear = spawn(game, "Grizzly Bears");
    lands(game, "Mountain", 4);
    const assault = toHand(game, "Relentless Assault");
    attack(game, a, [bear]);
    a.declareAttackersFn = () => [];
    cast(game, assault);
    game.advanceUntil((s) => s.turn.step === "end");
    expect(game.state.turn.number).toBe(1);
    expect(zone(game, bear)).toBe("battlefield");
    expect(life(game, B)).toBe(18);
  });

  it("leaves a token alone, and watches every player's attackers", () => {
    const { game, a, b } = table({ planarDeck: PLANAR });
    game.debugApplyEffect(A, { kind: "create-token", token: "Soldier Token", count: 1 });
    const bobs = spawn(game, "Grizzly Bears", B);
    b.declareAttackersFn = () => [{ attacker: bobs, defender: A }];
    nextTurn(game, "postcombat-main");
    expect(zone(game, bobs)).toBe("exile");
    expect(life(game, A)).toBe(20);
    nextTurn(game);
    attack(game, a, named(game, "Soldier Token", A));
    expect(tokensNamed(game, "Soldier Token", A)).toBe(1);
    expect(life(game, B)).toBe(19);
  });

  it("chaos: goads a target creature", () => {
    const { game, a } = tableRolling("chaos", PLANAR, { players: 3 });
    const bobs = spawn(game, "Grizzly Bears", B);
    pickTargets(a, bobs);
    roll(game);
    expect(game.state.objects[bobs].goadedBy).toEqual([A]);
    toAttackers(game, B);
    expect(game.canDispatch({ type: "declare-attackers", player: B, attackers: [] })).not.toBeNull();
    expect(canAttack(game, B, bobs, A)).toBe(false);
    expect(canAttack(game, B, bobs, C)).toBe(true);
  });
});

describe("New Argive", () => {
  it("gives +2/+2 to an artifact or legendary creature as it attacks, not to another", () => {
    const { game, a } = table({ planarDeck: ["New Argive", "Tazeem"] });
    const thopter = spawn(game, "Ornithopter");
    const hound = spawn(game, "Isamaru, Hound of Konda");
    const bear = spawn(game, "Grizzly Bears");
    const home = spawn(game, "Ornithopter");
    attack(game, a, [thopter, hound, bear]);
    expect(pt(game, thopter)).toEqual({ power: 2, toughness: 4 });
    expect(pt(game, hound)).toEqual({ power: 4, toughness: 4 });
    expect(pt(game, bear)).toEqual({ power: 2, toughness: 2 });
    expect(pt(game, home)).toEqual({ power: 0, toughness: 2 });
    expect(life(game, B)).toBe(12);
    nextTurn(game);
    expect(pt(game, hound)).toEqual({ power: 2, toughness: 2 });
  });

  it("chaos: reveals to a historic card — a Saga here — for the hand, the rest on the bottom", () => {
    const { game } = tableRolling("chaos", ["New Argive", "Tazeem"]);
    const saga = toLibrary(game, "History of Benalia");
    const bears = toLibrary(game, "Grizzly Bears");
    const forest = toLibrary(game, "Forest");
    const size = game.state.zones.perPlayer[A].library.length;
    roll(game);
    expect(hand(game, A)).toContain(saga);
    const library = game.state.zones.perPlayer[A].library;
    expect(library).toHaveLength(size - 1);
    expect([...library.slice(-2)].sort()).toEqual([bears, forest].sort());
  });

  it("chaos: with no historic card in the library nothing goes to the hand", () => {
    const { game } = tableRolling("chaos", ["New Argive", "Tazeem"]);
    const size = game.state.zones.perPlayer[A].library.length;
    const held = hand(game, A).length;
    roll(game);
    expect(hand(game, A)).toHaveLength(held);
    expect(game.state.zones.perPlayer[A].library).toHaveLength(size);
  });
});

describe("Prahv", () => {
  it("a spell cast this turn keeps your creatures home, not another player's", () => {
    const { game } = table({ planarDeck: ["Prahv", QUIET] });
    const bear = spawn(game, "Grizzly Bears");
    const bobs = spawn(game, "Grizzly Bears", B);
    lands(game, "Mountain", 1);
    lands(game, "Mountain", 1, B);
    const bobsShock = toHand(game, "Shock", B);
    // Bob's spell on her turn is nothing to alice, whose plane it is.
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, bobsShock, { player: B, targets: [ref(A)] });
    expect(mayAttack(game, A)).toEqual([bear]);
    // Alice's on bob's turn is nothing to him: he may cast, and attack.
    nextTurn(game);
    game.dispatch({ type: "pass-priority", player: B });
    cast(game, toHand(game, "Shock"), { targets: [ref(B)] });
    expect(castable(game, toHand(game, "Shock", B), B)).toBe(true);
    expect(mayAttack(game, B)).toEqual([bobs]);
    // Her own on her own turn keeps every creature of hers home.
    nextTurn(game);
    cast(game, toHand(game, "Shock"), { targets: [ref(B)] });
    expect(mayAttack(game, A)).toEqual([]);
  });

  it("attacking with a creature ends your casting for the turn, not another player's", () => {
    const { game, a } = tableRolling("planeswalker", ["Prahv", QUIET]);
    const bear = spawn(game, "Grizzly Bears");
    lands(game, "Mountain", 1);
    lands(game, "Mountain", 1, B);
    const shock = toHand(game, "Shock");
    const bobsShock = toHand(game, "Shock", B);
    expect(castable(game, shock)).toBe(true);
    attack(game, a, [bear]);
    expect(castable(game, shock)).toBe(false);
    game.dispatch({ type: "pass-priority", player: A });
    expect(castable(game, bobsShock, B)).toBe(true);
    cast(game, bobsShock, { player: B, targets: [ref(A)] });
    // Planeswalked away from, it stops nothing.
    expect(castable(game, shock)).toBe(false);
    roll(game);
    expect(faceUpNames(game)).toEqual([QUIET]);
    expect(castable(game, shock)).toBe(true);
  });

  it("counts a spell cast before the plane was turned up", () => {
    for (const walk of [true, false]) {
      const { game } = tableRolling("planeswalker", [QUIET, "Prahv"]);
      const bear = spawn(game, "Grizzly Bears");
      lands(game, "Mountain", 1);
      cast(game, toHand(game, "Shock"), { targets: [ref(B)] });
      if (walk) roll(game);
      expect(faceUpNames(game)).toEqual([walk ? "Prahv" : QUIET]);
      expect(mayAttack(game, A)).toEqual(walk ? [] : [bear]);
    }
  });

  it("chaos: life equal to the cards in your hand", () => {
    const { game } = tableRolling("chaos", ["Prahv", QUIET]);
    const held = hand(game, A).length;
    expect(held).toBeGreaterThan(0);
    roll(game);
    expect(life(game, A)).toBe(20 + held);
    expect(life(game, B)).toBe(20);
  });
});

describe("The Golden City of Orazca", () => {
  const PLANAR = ["The Golden City of Orazca", QUIET];
  const blessed = (game: Game): PlayerId[] => [A, B, C].filter((p) => game.state.players[p]?.citysBlessing === true);

  it("gives the city's blessing to its controller alone, any time they control ten permanents", () => {
    const { game } = tableRolling("planeswalker", PLANAR);
    lands(game, "Forest", 9);
    lands(game, "Forest", 12, B);
    toStep(game, "begin-combat");
    expect(blessed(game)).toEqual([]);
    toStep(game, "postcombat-main");
    // The tenth, mid-resolution or not.
    game.debugApplyEffect(A, { kind: "create-token", token: "Treasure Token", count: 1 });
    expect(blessed(game)).toEqual([A]);
    // Bob's turn, his plane.
    nextTurn(game);
    expect(blessed(game)).toEqual([A, B]);
  });

  it("gives it as the plane is turned up, kept once it's turned down", () => {
    const { game } = tableRolling("planeswalker", [QUIET, "The Golden City of Orazca"]);
    lands(game, "Forest", 10);
    lands(game, "Forest", 10, B);
    toStep(game, "postcombat-main");
    expect(blessed(game)).toEqual([]);
    roll(game);
    expect(faceUpNames(game)).toEqual(["The Golden City of Orazca"]);
    expect(blessed(game)).toEqual([A]);

    const away = tableRolling("planeswalker", PLANAR);
    const forests = lands(away.game, "Forest", 10);
    lands(away.game, "Forest", 10, B);
    toStep(away.game, "postcombat-main");
    roll(away.game);
    expect(faceUpNames(away.game)).toEqual([QUIET]);
    for (const forest of forests) destroy(away.game, forest);
    // Nobody's plane has ascend on bob's turn; alice keeps hers.
    nextTurn(away.game);
    expect(blessed(away.game)).toEqual([A]);
  });

  it("makes one Treasure for a player dealt damage, and draws only with the city's blessing", () => {
    for (const forests of [6, 7]) {
      const { game, a } = table({ planarDeck: PLANAR });
      const bears = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")];
      lands(game, "Forest", forests);
      const held = hand(game, A).length;
      attack(game, a, bears);
      expect(tokensNamed(game, "Treasure Token", A)).toBe(1);
      // With seven Forests and two Bears the Treasure is the tenth permanent.
      expect(blessed(game)).toEqual(forests === 7 ? [A] : []);
      expect(hand(game, A)).toHaveLength(held + (forests === 7 ? 1 : 0));
    }
  });

  it("triggers for each player dealt combat damage", () => {
    const { game, a } = table({ players: 3, planarDeck: PLANAR });
    const [one, two] = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")];
    a.declareAttackersFn = () => [
      { attacker: one, defender: B },
      { attacker: two, defender: C },
    ];
    toStep(game, "postcombat-main");
    expect(tokensNamed(game, "Treasure Token", A)).toBe(2);
  });

  it("chaos: a permanent card from the hand, tapped, if you like", () => {
    const { game, a } = tableRolling("chaos", PLANAR);
    const giant = toHand(game, "Hill Giant");
    const shock = toHand(game, "Shock");
    const seen = pickFromZone(a, giant);
    roll(game);
    expect(seen.offered).toContain(giant);
    expect(seen.offered).not.toContain(shock);
    expect(zone(game, giant)).toBe("battlefield");
    expect(game.state.objects[giant].tapped).toBe(true);

    const no = tableRolling("chaos", PLANAR);
    const kept = toHand(no.game, "Hill Giant");
    pickFromZone(no.a);
    roll(no.game);
    expect(zone(no.game, kept)).toBe("hand");
  });
});

describe("The Great Aerie", () => {
  it("bolsters 3 at your upkeep, on the creature with the least toughness", () => {
    const { game } = table({ planarDeck: ["The Great Aerie", QUIET] });
    const giant = spawn(game, "Hill Giant", B);
    const bear = spawn(game, "Grizzly Bears", B);
    const mine = spawn(game, "Ornithopter");
    nextTurn(game);
    expect([counters(game, bear), counters(game, giant), counters(game, mine)]).toEqual([3, 0, 0]);
  });

  it("bolsters 3 as you planeswalk to it, and does nothing with no creature", () => {
    const { game } = tableRolling("planeswalker", [QUIET, "The Great Aerie"]);
    const bear = spawn(game, "Grizzly Bears");
    roll(game);
    expect(faceUpNames(game)).toEqual(["The Great Aerie"]);
    expect(counters(game, bear)).toBe(3);

    const empty = tableRolling("planeswalker", [QUIET, "The Great Aerie"]);
    const theirs = spawn(empty.game, "Grizzly Bears", B);
    roll(empty.game);
    expect(counters(empty.game, theirs)).toBe(0);
  });

  it("chaos: each deals its toughness to the other", () => {
    const { game, a } = tableRolling("chaos", ["The Great Aerie", QUIET]);
    const wall = spawn(game, "Wall of Stone");
    const giant = spawn(game, "Hill Giant", B);
    pickTargets(a, wall, giant);
    roll(game);
    expect(zone(game, giant)).toBe("graveyard");
    expect(game.state.objects[wall].damageMarked).toBe(3);
  });

  it("chaos: one chosen alone, or left alone, deals nothing", () => {
    const { game, a } = tableRolling("chaos", ["The Great Aerie", QUIET]);
    const wall = spawn(game, "Wall of Stone");
    const giant = spawn(game, "Hill Giant", B);
    pickTargets(a, wall, null);
    roll(game);
    expect([wall, giant].map((id) => game.state.objects[id].damageMarked)).toEqual([0, 0]);

    const gone = tableRolling("chaos", ["The Great Aerie", QUIET]);
    const mine = spawn(gone.game, "Wall of Stone");
    const theirs = spawn(gone.game, "Hill Giant", B);
    pickTargets(gone.a, mine, theirs);
    gone.game.dispatch({ type: "roll-planar-die", player: A });
    gone.game.advanceUntil((s) => s.zones.shared.stack.length === 1 && s.priority.holder === A);
    destroy(gone.game, theirs);
    settle(gone.game);
    expect(gone.game.state.objects[mine].damageMarked).toBe(0);
  });
});

describe("The Lux Foundation Library", () => {
  it("no player has a maximum hand size while it's face up", () => {
    const { game, a, b } = tableRolling("planeswalker", ["The Lux Foundation Library", QUIET]);
    for (const p of [A, B]) {
      game.state.players[p].maxHandSize = 7;
      for (let i = 0; i < 10; i += 1) toHand(game, "Forest", p);
    }
    let discards = 0;
    a.chooseDiscardsFn = b.chooseDiscardsFn = (cards, count) => {
      discards += count;
      return cards.slice(0, count).map((c) => c.id);
    };
    nextTurn(game);
    nextTurn(game);
    expect(discards).toBe(0);
    expect(hand(game, B).length).toBeGreaterThan(10);
    // Turned face down, it stops: down to seven at the end of the turn.
    roll(game);
    expect(faceUpNames(game)).toEqual([QUIET]);
    nextTurn(game);
    expect(discards).toBeGreaterThan(0);
    expect(hand(game, A)).toHaveLength(7);
  });

  it("may draw for each of your creatures that deals combat damage to a player", () => {
    const { game, a, b } = table({ planarDeck: ["The Lux Foundation Library", QUIET] });
    const mine = [spawn(game, "Grizzly Bears"), spawn(game, "Hill Giant")];
    const wall = spawn(game, "Wall of Stone", B);
    const bobs = spawn(game, "Grizzly Bears", B);
    const answers: number[][] = [[0]];
    a.chooseModesFn = () => answers.shift() ?? [];
    b.declareBlockersFn = () => [{ blocker: wall, attacker: mine[1] }];
    const held = hand(game, A).length;
    attack(game, a, mine);
    expect(answers).toEqual([]);
    expect(hand(game, A)).toHaveLength(held + 1);
    // Bob's turn, his plane: his creature, and he says no.
    const bobsHand = hand(game, B).length;
    let asked = 0;
    b.chooseModesFn = () => {
      asked += 1;
      return [];
    };
    b.declareAttackersFn = () => [{ attacker: bobs, defender: A }];
    nextTurn(game, "postcombat-main");
    expect(asked).toBe(1);
    // His draw step's card alone.
    expect(hand(game, B)).toHaveLength(bobsHand + 1);
  });

  it("chaos: a shadow counter, so the creature is blocked only by shadow and blocks only it", () => {
    const { game, a, b } = tableRolling("chaos", ["The Lux Foundation Library", QUIET]);
    const bear = spawn(game, "Grizzly Bears");
    const wall = spawn(game, "Wall of Stone", B);
    pickTargets(a, bear);
    roll(game);
    expect(counters(game, bear, "shadow")).toBe(1);
    expect(keywords(game, bear).has("shadow")).toBe(true);
    b.declareBlockersFn = () => [{ blocker: wall, attacker: bear }];
    attack(game, a, [bear]);
    expect(life(game, B)).toBe(18);
    // It stays: bob's creature can't be blocked by it.
    a.declareBlockersFn = () => [{ blocker: bear, attacker: wall }];
    const giant = spawn(game, "Hill Giant", B);
    b.declareAttackersFn = () => [{ attacker: giant, defender: A }];
    nextTurn(game, "postcombat-main");
    expect(life(game, A)).toBe(17);
  });
});

describe("The Western Cloud", () => {
  const damaged = (game: Game, ...ids: ObjectId[]): number[] => ids.map((id) => game.state.objects[id].damageMarked);

  it("prevents damage to its controller's creatures and planeswalkers, not to anyone else's", () => {
    const { game, a, b } = table({ planarDeck: ["The Western Cloud", QUIET] });
    const mine = spawn(game, "Grizzly Bears");
    const jace = enter(game, "Jace Beleren");
    const wurm = spawn(game, "Craw Wurm", B);
    const giant = spawn(game, "Hill Giant", B);
    lands(game, "Mountain", 1);
    expect(counters(game, jace, "loyalty")).toBe(3);
    b.declareBlockersFn = () => [
      { blocker: wurm, attacker: mine },
      { blocker: giant, attacker: mine },
    ];
    attack(game, a, [mine]);
    expect(zone(game, mine)).toBe("battlefield");
    expect(damaged(game, mine)[0]).toBe(0);
    expect(damaged(game, wurm, giant).reduce((n, d) => n + d, 0)).toBe(2);
    cast(game, toHand(game, "Shock"), { targets: [ref(jace)] });
    expect(counters(game, jace, "loyalty")).toBe(3);
    // Bob's turn, his plane: alice's planeswalker and creatures are on their own, as she always was.
    b.declareAttackersFn = () => [
      { attacker: giant, defender: jace },
      { attacker: wurm, defender: A },
    ];
    const guard = spawn(game, "Grizzly Bears");
    a.declareBlockersFn = () => [{ blocker: guard, attacker: wurm }];
    nextTurn(game, "postcombat-main");
    expect([jace, guard].map((id) => zone(game, id))).toEqual(["graveyard", "graveyard"]);
    expect(damaged(game, wurm)).toEqual([0]);
  });

  it("stops once it's turned face down", () => {
    const { game } = tableRolling("planeswalker", ["The Western Cloud", QUIET]);
    const wall = spawn(game, "Wall of Stone");
    lands(game, "Mountain", 2);
    cast(game, toHand(game, "Shock"), { targets: [ref(wall)] });
    expect(damaged(game, wall)).toEqual([0]);
    roll(game);
    expect(faceUpNames(game)).toEqual([QUIET]);
    cast(game, toHand(game, "Shock"), { targets: [ref(wall)] });
    expect(damaged(game, wall)).toEqual([2]);
  });

  it("chaos: three tapped Treasures each deal 1 to every creature and planeswalker, but yours", () => {
    const { game } = tableRolling("chaos", ["The Western Cloud", QUIET], { players: 3 });
    const mine = spawn(game, "Grizzly Bears");
    const giant = spawn(game, "Hill Giant", B);
    const wall = spawn(game, "Wall of Stone", C);
    const jace = enter(game, "Jace Beleren", B);
    game.state.objects[jace].counters = { loyalty: 5 };
    game.debugApplyEffect(A, { kind: "create-token", token: "Treasure Token", count: 2 });
    roll(game);
    expect(tokensNamed(game, "Treasure Token", A)).toBe(5);
    const tapped = named(game, "Treasure Token", A).filter((id) => game.state.objects[id].tapped);
    expect(tapped.reduce((n, id) => n + (game.state.objects[id].stackCount ?? 1), 0)).toBe(3);
    expect(damaged(game, mine, wall)).toEqual([0, 3]);
    expect(zone(game, giant)).toBe("graveyard");
    expect(counters(game, jace, "loyalty")).toBe(2);
    expect([A, B, C].map((p) => life(game, p))).toEqual([20, 20, 20]);
  });
});

describe("Valor's Reach", () => {
  const PLANAR = ["Valor's Reach", QUIET];
  const began = (game: Game, step: string): number => game.eventsOfType("step-began").filter((e) => e.step === step).length;

  it("gives double strike to exactly two attackers", () => {
    for (const [n, lost] of [
      [1, 2],
      [2, 8],
      [3, 6],
    ]) {
      const { game, a } = table({ planarDeck: PLANAR });
      const bears = Array.from({ length: 3 }, () => spawn(game, "Grizzly Bears"));
      attack(game, a, bears.slice(0, n));
      expect(life(game, B), `${n} attackers`).toBe(20 - lost);
      expect(bears.map((id) => keywords(game, id).has("double-strike"))).toEqual(bears.map((_, i) => n === 2 && i < 2));
      nextTurn(game);
      expect(keywords(game, bears[0]).has("double-strike")).toBe(false);
    }
  });

  it("counts attackers over every defender, and is bob's on bob's turn", () => {
    const { game, b } = table({ players: 3, planarDeck: PLANAR });
    const [one, two] = [spawn(game, "Grizzly Bears", B), spawn(game, "Grizzly Bears", B)];
    b.declareAttackersFn = () => [
      { attacker: one, defender: A },
      { attacker: two, defender: C },
    ];
    nextTurn(game, "postcombat-main");
    expect([life(game, A), life(game, C)]).toEqual([16, 16]);
  });

  it("chaos in the first main phase: untaps up to two, then a combat and a main phase more", () => {
    const { game, a } = tableRolling("chaos", PLANAR);
    const bears = Array.from({ length: 3 }, () => spawn(game, "Grizzly Bears", A, { tapped: true }));
    const theirs = spawn(game, "Grizzly Bears", B);
    const seen = watchTargets(a, () => [bears[0], bears[1]]);
    roll(game);
    expect(seen.offered[0]).not.toContain(theirs);
    expect(bears.map((id) => game.state.objects[id].tapped)).toEqual([false, false, true]);
    game.advanceUntil((s) => s.turn.step === "end");
    expect(game.state.turn.number).toBe(1);
    // The turn's own, and one more of each.
    expect(began(game, "begin-combat")).toBe(2);
    expect(began(game, "precombat-main") + began(game, "postcombat-main")).toBe(3);
  });

  it("chaos after combat: they attack again; none need be chosen", () => {
    const { game, a } = tableRolling("chaos", PLANAR);
    const bears = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")];
    attack(game, a, bears);
    expect(life(game, B)).toBe(12);
    pickTargets(a, bears[0], null);
    roll(game);
    a.declareAttackersFn = () => [{ attacker: bears[0], defender: B }];
    game.advanceUntil((s) => s.turn.step === "end");
    expect(game.state.turn.number).toBe(1);
    // Alone, but with the double strike it was given earlier this turn.
    expect(life(game, B)).toBe(8);
    expect(began(game, "begin-combat")).toBe(2);
    expect(began(game, "precombat-main") + began(game, "postcombat-main")).toBe(3);
  });

  it("chaos outside a main phase: untaps, and no phase is added", () => {
    const { game, a } = table({ planarDeck: PLANAR, ownRegistry: true });
    const effect: EffectSpec = { kind: "chaos-ensues" };
    game.registry.register(
      defineCard({ name: "Test Chaos", manaCost: "{0}", colors: [], types: ["instant"], text: "Chaos ensues.", effect }),
    );
    const bear = spawn(game, "Grizzly Bears", A, { tapped: true });
    const chaos = toHand(game, "Test Chaos");
    toStep(game, "begin-combat");
    pickTargets(a, bear, null);
    cast(game, chaos);
    expect(game.state.objects[bear].tapped).toBe(false);
    game.advanceUntil((s) => s.turn.step === "end");
    expect(began(game, "begin-combat")).toBe(1);
  });
});

/**
 * "Until a player planeswalks" (rules 611.2, 901.11): a restriction on a player, an effect on an
 * object, and what phased out until then (610.4), each ending the moment anyone planeswalks,
 * whatever made them — and the planes that say it. "You" is the planar controller (901.6).
 *
 * Chaos and planeswalks come from the planar die itself, rolled as the special action (901.9).
 */
import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/index.js";
import { defineCard } from "../cards/define.js";
import { effectiveColors } from "../characteristics.js";
import { whyCannotAttack } from "../combat/eligibility.js";
import { HeuristicBotController } from "../controller.js";
import type { EffectSpec } from "../effects.js";
import type { Game } from "../game.js";
import { createRng, type ObjectId, type PlayerId, type Rng } from "../primitives.js";
import { planarFace, type PlanarFace } from "../random-results.js";
import { activePlayerOf } from "../state.js";
import type { TargetRef, TargetSpec } from "../target.js";
import { viewFor } from "../view.js";

import {
  A,
  B,
  C,
  activate,
  cast,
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
  toStep,
  tokensNamed,
  zone,
} from "./harness.js";

const faceUpNames = (game: Game): string[] =>
  (game.state.planechase?.faceUp ?? []).map(({ object }) => game.state.objects[object].cardName);

/** Set the game's random stream to a place where its next draws are planar dice coming up `faces`. */
function nextDice(game: Game, faces: readonly PlanarFace[]): void {
  const comesUp = (seed: number): boolean => {
    const rng = createRng(seed);
    return faces.every((face) => planarFace(1 + Math.floor(rng.next() * 6)) === face);
  };
  let seed = 1;
  while (!comesUp(seed)) seed += 1;
  (game as unknown as { rng: Rng }).rng = createRng(seed);
}

/** Roll the planar die as the special action (rule 901.9), to come up `face` — or, where something
 * has more dice rolled, these faces. The first roll of a turn is free; each later one costs a mana
 * more. */
function roll(game: Game, face: PlanarFace | readonly PlanarFace[], player: PlayerId = A, opts: { settle?: boolean } = {}): void {
  nextDice(game, typeof face === "string" ? [face] : face);
  const why = game.canDispatch({ type: "roll-planar-die", player });
  if (why !== null) throw new Error(`the roll was refused: ${why}`);
  game.dispatch({ type: "roll-planar-die", player });
  if (opts.settle !== false) settle(game);
}

/** A table whose own registry has a {0} instant with this effect, and one that planeswalks. */
function tableWith(planarDeck: readonly string[], effect: EffectSpec, targets: readonly TargetSpec[] = [], players: 2 | 3 = 2) {
  const t = table({ ownRegistry: true, planarDeck, players });
  t.game.registry.register(defineCard({ name: "Test Effect", manaCost: "{0}", colors: [], types: ["instant"], text: "Test.", targets, effect }));
  t.game.registry.register(
    defineCard({ name: "Test Planeswalk", manaCost: "{0}", colors: [], types: ["instant"], text: "Planeswalk.", effect: { kind: "planeswalk" } }),
  );
  return t;
}

const canAttack = (game: Game, attacker: ObjectId, defender: PlayerId | ObjectId): boolean =>
  whyCannotAttack(game.state, registryOf(game), controller(game, attacker), attacker, defender) === null;

/** Why `player` can't cast the untargeted `card` in their hand, null if they can. */
const whyCantCast = (game: Game, card: ObjectId, player: PlayerId): string | null =>
  game.canDispatch({ type: "cast-spell", player, card, targets: [] });

describe("until a player planeswalks", () => {
  it("lasts past the turn's end on an object, and ends as anyone planeswalks", () => {
    const { game } = tableWith(
      ["Tazeem", "Naar Isle", "Paliano"],
      {
        kind: "sequence",
        effects: [
          { kind: "modify-pt", target: 0, power: 3, toughness: 3, duration: "until-a-player-planeswalks" },
          { kind: "grant-keyword", target: 0, keyword: "flying", duration: "until-a-player-planeswalks" },
        ],
      },
      ["creature"],
    );
    const bear = spawn(game, "Grizzly Bears");
    cast(game, toHand(game, "Test Effect"), { targets: [ref(bear)] });
    expect(pt(game, bear)).toEqual({ power: 5, toughness: 5 });
    nextTurn(game);
    nextTurn(game);
    nextTurn(game);
    expect(activePlayerOf(game.state)).toBe(B);
    expect(pt(game, bear)).toEqual({ power: 5, toughness: 5 });
    expect(keywords(game, bear).has("flying")).toBe(true);
    // Bob planeswalks, not the player whose effect it was.
    roll(game, "planeswalker", B);
    expect(pt(game, bear)).toEqual({ power: 2, toughness: 2 });
    expect(keywords(game, bear).has("flying")).toBe(false);
  });

  it("ends for a permanent that's phased out as the planeswalk happens (702.26f)", () => {
    const { game } = tableWith(
      ["Tazeem", "Naar Isle"],
      { kind: "modify-pt", target: 0, power: 3, toughness: 3, duration: "until-a-player-planeswalks" },
      ["creature"],
    );
    const bear = spawn(game, "Grizzly Bears");
    cast(game, toHand(game, "Test Effect"), { targets: [ref(bear)] });
    game.debugApplyEffect(A, { kind: "phase-out", target: 0 }, [ref(bear)]);
    roll(game, "planeswalker");
    expect(zone(game, bear)).toBe("phased-out");
    nextTurn(game);
    nextTurn(game);
    expect(zone(game, bear)).toBe("battlefield");
    expect(pt(game, bear)).toEqual({ power: 2, toughness: 2 });
  });

  it("holds control of a permanent, and leaves an until-end-of-turn steal it may end before", () => {
    const steal: EffectSpec = { kind: "gain-control", target: 0, untilEndOfTurn: false, until: "until-a-player-planeswalks" };
    const held = tableWith(["Tazeem", "Naar Isle", "Paliano"], steal, ["creature"]);
    const bear = spawn(held.game, "Grizzly Bears", B);
    cast(held.game, toHand(held.game, "Test Effect"), { targets: [ref(bear)] });
    nextTurn(held.game);
    nextTurn(held.game);
    expect(controller(held.game, bear)).toBe(A);
    roll(held.game, "planeswalker");
    expect(controller(held.game, bear)).toBe(B);

    // Threatened first: the planeswalk ends the second effect alone, and the
    // first still has the rest of the turn.
    const both = tableWith(["Tazeem", "Naar Isle", "Paliano"], steal, ["creature"]);
    const theirs = spawn(both.game, "Grizzly Bears", B);
    both.game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: true }, [ref(theirs)]);
    cast(both.game, toHand(both.game, "Test Effect"), { targets: [ref(theirs)] });
    roll(both.game, "planeswalker");
    expect(controller(both.game, theirs)).toBe(A);
    nextTurn(both.game);
    expect(controller(both.game, theirs)).toBe(B);
  });

  it("ends on the way through a phenomenon, and on a spell's planeswalk", () => {
    const boost: EffectSpec = { kind: "modify-pt", target: 0, power: 3, toughness: 3, duration: "until-a-player-planeswalks" };
    const spell = tableWith(["Tazeem", "Naar Isle"], boost, ["creature"]);
    const bear = spawn(spell.game, "Grizzly Bears");
    cast(spell.game, toHand(spell.game, "Test Effect"), { targets: [ref(bear)] });
    cast(spell.game, toHand(spell.game, "Test Planeswalk"));
    expect(faceUpNames(spell.game)).toEqual(["Naar Isle"]);
    expect(pt(spell.game, bear)).toEqual({ power: 2, toughness: 2 });

    // One made with a phenomenon's ability on the stack ends as that
    // phenomenon is planeswalked away from (312.7).
    const past = tableWith(["Tazeem", "Mutual Epiphany", "Naar Isle"], boost, ["creature"]);
    const cub = spawn(past.game, "Grizzly Bears");
    roll(past.game, "planeswalker", A, { settle: false });
    past.game.advanceUntil(() => faceUpNames(past.game)[0] === "Mutual Epiphany" && past.game.state.zones.shared.stack.length === 1);
    cast(past.game, toHand(past.game, "Test Effect"), { targets: [ref(cub)], settle: false });
    past.game.advanceUntil((s) => s.zones.shared.stack.length === 1);
    expect(pt(past.game, cub)).toEqual({ power: 5, toughness: 5 });
    settle(past.game);
    expect(faceUpNames(past.game)).toEqual(["Naar Isle"]);
    expect(pt(past.game, cub)).toEqual({ power: 2, toughness: 2 });
  });

  it("phases out until then: past its controller's untap step, back just after the planeswalk (610.4)", () => {
    const { game } = tableWith(
      ["Tazeem", "Naar Isle", "Paliano"],
      { kind: "phase-out", target: 0, until: "until-a-player-planeswalks" },
      ["creature"],
    );
    const bear = spawn(game, "Grizzly Bears");
    cast(game, toHand(game, "Test Effect"), { targets: [ref(bear)] });
    expect(zone(game, bear)).toBe("phased-out");
    nextTurn(game);
    nextTurn(game);
    expect(activePlayerOf(game.state)).toBe(A);
    expect(zone(game, bear)).toBe("phased-out");
    roll(game, "planeswalker");
    expect(zone(game, bear)).toBe("battlefield");
  });

  it("doesn't phase out if a player planeswalked after the ability was put on the stack (610.4b)", () => {
    const { game } = tableWith(["Tazeem", "Naar Isle", "Paliano"], { kind: "scry", amount: 1 });
    const effect: EffectSpec = { kind: "phase-out", target: 0, until: "until-a-player-planeswalks" };
    game.registry.register(
      defineCard({
        name: "Test Phaser",
        manaCost: "{0}",
        colors: [],
        types: ["artifact"],
        text: "{0}: Test.",
        activated: [{ cost: { mana: "{0}", tap: false }, targets: ["creature"], effect, resolve: null, text: "{0}: Test." }],
      }),
    );
    const phaser = spawn(game, "Test Phaser");
    const bear = spawn(game, "Grizzly Bears");
    // One before it was activated is no matter.
    cast(game, toHand(game, "Test Planeswalk"));
    activate(game, phaser, 0, { targets: [ref(bear)], settle: false });
    cast(game, toHand(game, "Test Planeswalk"));
    expect(faceUpNames(game)).toEqual(["Paliano"]);
    expect(zone(game, bear)).toBe("battlefield");
    activate(game, phaser, 0, { targets: [ref(bear)] });
    expect(zone(game, bear)).toBe("phased-out");
  });
});

describe("Agyrem", () => {
  it("returns a white creature to the battlefield under its owner's control at the next end step", () => {
    const { game } = table({ planarDeck: ["Agyrem", "Krosa"] });
    // Bob's, under alice's control; and one white among two colours.
    const lions = spawn(game, "Savannah Lions", B);
    game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(lions)]);
    const guildmage = spawn(game, "Selesnya Guildmage", A);
    destroy(game, lions);
    destroy(game, guildmage);
    settle(game);
    expect([zone(game, lions), zone(game, guildmage)]).toEqual(["graveyard", "graveyard"]);
    toStep(game, "end");
    settle(game);
    expect([zone(game, lions), zone(game, guildmage)]).toEqual(["battlefield", "battlefield"]);
    expect(controller(game, lions)).toBe(B);
  });

  it("returns a nonwhite creature to its owner's hand instead, a colorless one too", () => {
    const { game } = table({ planarDeck: ["Agyrem", "Krosa"] });
    const bear = spawn(game, "Grizzly Bears", B);
    const golem = spawn(game, "Ornithopter", A);
    destroy(game, bear);
    destroy(game, golem);
    settle(game);
    expect([zone(game, bear), zone(game, golem)]).toEqual(["graveyard", "graveyard"]);
    toStep(game, "end");
    settle(game);
    expect(hand(game, B)).toContain(bear);
    expect(hand(game, A)).toContain(golem);
  });

  it("keeps creatures off you alone on chaos, until a player planeswalks", () => {
    const { game, b } = table({ players: 3, planarDeck: ["Agyrem", "Tazeem", "Krosa"] });
    const walker = spawn(game, "Jace Beleren", A);
    roll(game, "chaos");
    nextTurn(game);
    // One that arrives later is bound too.
    const bear = spawn(game, "Grizzly Bears", B);
    game.state.objects[bear].summoningSick = false;
    expect(canAttack(game, bear, A)).toBe(false);
    expect(canAttack(game, bear, C)).toBe(true);
    // "You", not your planeswalkers.
    expect(canAttack(game, bear, walker)).toBe(true);
    // Round the table and back: it still holds.
    nextTurn(game);
    nextTurn(game);
    nextTurn(game);
    expect(activePlayerOf(game.state)).toBe(B);
    expect(canAttack(game, bear, A)).toBe(false);
    roll(game, "planeswalker", B);
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    expect(canAttack(game, bear, A)).toBe(true);
    b.declareAttackersFn = () => [{ attacker: bear, defender: A }];
    toStep(game, "postcombat-main", B);
    expect(life(game, A)).toBe(18);
  });
});

describe("Celestine Reef", () => {
  it("lets only creatures with flying or islandwalk attack, anyone's", () => {
    const { game } = table({ planarDeck: ["Celestine Reef", "Tazeem"] });
    const ready = (name: string, player: PlayerId = A): ObjectId => {
      const id = spawn(game, name, player);
      game.state.objects[id].summoningSick = false;
      return id;
    };
    const bear = ready("Grizzly Bears");
    const drake = ready("Wind Drake");
    const leviathan = ready("Segovian Leviathan");
    expect([bear, drake, leviathan].map((id) => canAttack(game, id, B))).toEqual([false, true, true]);
    roll(game, "planeswalker");
    expect(canAttack(game, bear, B)).toBe(true);
  });

  it("on chaos, you can't lose and your opponents can't win until a player planeswalks", () => {
    const { game } = tableWith(["Celestine Reef", "Tazeem", "Krosa"], { kind: "win-game" });
    roll(game, "chaos");
    nextTurn(game);
    // Bob's turn: he can't win, and alice at no life hasn't lost.
    cast(game, toHand(game, "Test Effect", B), { player: B });
    expect(game.state.result.over).toBe(false);
    game.debugApplyEffect(B, { kind: "lose-life", amount: 25, target: 0 }, [ref(A)]);
    settle(game);
    expect(life(game, A)).toBe(-5);
    expect(game.state.players[A].hasLost).toBe(false);
    // He planeswalks, and she loses at the next check.
    roll(game, "planeswalker", B);
    expect(game.state.players[A].hasLost).toBe(true);
    expect(game.state.result.over).toBe(true);
  });

  it("lets you win meanwhile, and doesn't shield your opponents", () => {
    const { game } = tableWith(["Celestine Reef", "Tazeem", "Krosa"], { kind: "win-game" });
    roll(game, "chaos");
    cast(game, toHand(game, "Test Effect"));
    expect(game.state.result.over).toBe(true);
    expect(game.state.players[A].hasLost).toBe(false);
  });
});

describe("Eloren Wilds", () => {
  const mana = (game: Game, player: PlayerId): string => game.state.players[player].manaPool.map((u) => u.type).join("");

  it("adds one more of what any permanent made, for whoever tapped it", () => {
    const { game } = table({ planarDeck: ["Eloren Wilds", "Tazeem"] });
    const forest = spawn(game, "Forest");
    activate(game, forest, 0, { settle: false });
    expect(mana(game, A)).toBe("GG");
    // One mana of any type, not another of each: Sol Ring's two make three.
    const ring = spawn(game, "Sol Ring");
    activate(game, ring, 0, { settle: false });
    expect(mana(game, A)).toBe("GGCCC");
    // Bob's creature: his mana, though alice controls the plane.
    const elves = spawn(game, "Llanowar Elves", B);
    game.state.objects[elves].summoningSick = false;
    game.dispatch({ type: "pass-priority", player: A });
    activate(game, elves, 0, { player: B, settle: false });
    expect(mana(game, B)).toBe("GG");
    expect(game.state.zones.shared.stack).toHaveLength(0);
  });

  it("pays for a spell with it, and stops once the plane is turned face down", () => {
    const { game } = table({ planarDeck: ["Eloren Wilds", "Tazeem"] });
    lands(game, "Forest", 1);
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears);
    expect(zone(game, bears)).toBe("battlefield");
    roll(game, "planeswalker");
    const forest = spawn(game, "Forest");
    const before = game.state.players[A].manaPool.length;
    activate(game, forest, 0, { settle: false });
    expect(game.state.players[A].manaPool.length).toBe(before + 1);
  });

  it("stops the target player's spells on chaos, on every turn until a player planeswalks", () => {
    const { game, a } = table({ players: 3, planarDeck: ["Eloren Wilds", "Tazeem", "Krosa"] });
    pickTargets(a, B);
    roll(game, "chaos");
    nextTurn(game);
    const bobs = toHand(game, "Ornithopter", B);
    expect(activePlayerOf(game.state)).toBe(B);
    expect(whyCantCast(game, bobs, B)).toMatch(/can't cast/i);
    nextTurn(game);
    const carols = toHand(game, "Ornithopter", C);
    expect(whyCantCast(game, carols, C)).toBeNull();
    nextTurn(game);
    nextTurn(game);
    expect(activePlayerOf(game.state)).toBe(B);
    expect(whyCantCast(game, bobs, B)).toMatch(/can't cast/i);
    // His own planeswalk lifts it.
    roll(game, "planeswalker", B);
    cast(game, bobs, { player: B });
    expect(zone(game, bobs)).toBe("battlefield");
  });
});

describe("Unyaro", () => {
  it("does nothing at the end step where nobody planeswalked to it: the starting plane (901.5)", () => {
    const { game } = table({ planarDeck: ["Unyaro", "Tazeem"] });
    const bear = spawn(game, "Grizzly Bears", A, { tapped: true });
    toStep(game, "end");
    settle(game);
    expect(zone(game, bear)).toBe("battlefield");
    expect(game.state.objects[bear].tapped).toBe(true);
  });

  it("untaps all creatures and phases them out at your end step, back as a player next planeswalks", () => {
    const { game } = table({ planarDeck: ["Tazeem", "Unyaro", "Krosa"] });
    const mine = spawn(game, "Grizzly Bears", A, { tapped: true });
    const theirs = spawn(game, "Hill Giant", B, { tapped: true });
    const aura = spawn(game, "Holy Strength", A);
    game.debugApplyEffect(A, { kind: "attach", attachment: "source", target: 0 }, [ref(mine)], { source: aura });
    const land = spawn(game, "Forest", B, { tapped: true });
    expect(game.state.objects[aura].attachedTo).toBe(mine);
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Unyaro"]);
    expect(zone(game, mine)).toBe("battlefield");
    toStep(game, "end");
    settle(game);
    // With what's attached to them (702.26g); not the land.
    expect([mine, theirs, aura, land].map((id) => zone(game, id))).toEqual(["phased-out", "phased-out", "phased-out", "battlefield"]);
    expect([mine, theirs].map((id) => game.state.objects[id].tapped)).toEqual([false, false]);
    expect(game.state.objects[land].tapped).toBe(true);
    // Bob's untap step doesn't bring his back (610.4a), and his end step
    // takes nothing more: he didn't planeswalk to Unyaro.
    nextTurn(game);
    expect(zone(game, theirs)).toBe("phased-out");
    const late = spawn(game, "Grizzly Bears", B);
    toStep(game, "end", B);
    settle(game);
    expect(zone(game, late)).toBe("battlefield");
    nextTurn(game);
    expect([mine, theirs].map((id) => zone(game, id))).toEqual(["phased-out", "phased-out"]);
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    expect([mine, theirs, aura].map((id) => zone(game, id))).toEqual(["battlefield", "battlefield", "battlefield"]);
    expect(game.state.objects[aura].attachedTo).toBe(mine);
  });

  it("untaps but doesn't phase out if a player planeswalks in response (610.4c)", () => {
    const { game } = tableWith(["Tazeem", "Unyaro", "Naar Isle"], { kind: "scry", amount: 1 });
    const bear = spawn(game, "Grizzly Bears", A, { tapped: true });
    roll(game, "planeswalker");
    toStep(game, "end");
    expect(game.state.zones.shared.stack).toHaveLength(1);
    cast(game, toHand(game, "Test Planeswalk"));
    expect(faceUpNames(game)).toEqual(["Naar Isle"]);
    expect(zone(game, bear)).toBe("battlefield");
    expect(game.state.objects[bear].tapped).toBe(false);
  });

  it("makes two 2/2 white and blue Knights with vigilance on chaos", () => {
    const { game } = table({ planarDeck: ["Unyaro", "Tazeem"] });
    roll(game, "chaos");
    expect(tokensNamed(game, "Knight Token (Chivalric Alliance)", A)).toBe(2);
    const [knight] = named(game, "Knight Token (Chivalric Alliance)", A);
    expect(pt(game, knight)).toEqual({ power: 2, toughness: 2 });
    expect([...effectiveColors(game.state, registryOf(game), game.state.objects[knight])].sort()).toEqual(["U", "W"]);
    expect(keywords(game, knight).has("vigilance")).toBe(true);
  });
});

describe("Mount Keralia", () => {
  const damageOn = (game: Game, id: ObjectId): number => game.state.objects[id].damageMarked;
  const pressure = (game: Game): number => counters(game, game.state.planechase!.faceUp[0].object, "pressure");

  it("gains a pressure counter each end step, and erupts for that much as someone planeswalks away", () => {
    const { game } = table({ planarDeck: ["Mount Keralia", "Tazeem", "Krosa"] });
    const bear = spawn(game, "Grizzly Bears");
    const giant = spawn(game, "Hill Giant", B);
    const jace = spawn(game, "Jace Beleren", B);
    const ring = spawn(game, "Sol Ring", B);
    const loyal = game.state.objects[jace].counters.loyalty ?? 0;
    nextTurn(game);
    expect(pressure(game)).toBe(1);
    // "Your end step" is each planar controller's.
    nextTurn(game);
    expect(pressure(game)).toBe(2);
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    expect(zone(game, bear)).toBe("graveyard");
    expect([zone(game, giant), damageOn(game, giant)]).toEqual(["battlefield", 2]);
    expect(game.state.objects[jace].counters.loyalty).toBe(loyal - 2);
    expect(zone(game, ring)).toBe("battlefield");
    expect([life(game, A), life(game, B)]).toEqual([20, 20]);
  });

  it("deals nothing with no counters on it", () => {
    const { game } = table({ planarDeck: ["Mount Keralia", "Tazeem"] });
    const bear = spawn(game, "Grizzly Bears");
    roll(game, "planeswalker");
    expect([zone(game, bear), damageOn(game, bear)]).toEqual(["battlefield", 0]);
  });

  it("on chaos, shields the permanents you control from every Mount Keralia for the rest of the game", () => {
    const { game } = table({ planarDeck: ["Mount Keralia", "Tazeem"] });
    lands(game, "Mountain", 4);
    roll(game, "chaos");
    const mine = spawn(game, "Hill Giant");
    const theirs = spawn(game, "Hill Giant", B);
    // Away, and back to it: a new Mount Keralia, with no counters.
    roll(game, "planeswalker");
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Mount Keralia"]);
    expect(pressure(game)).toBe(0);
    nextTurn(game);
    expect(pressure(game)).toBe(1);
    // One that came along since the chaos is shielded too; Bob's isn't.
    const later = spawn(game, "Grizzly Bears");
    roll(game, "planeswalker", B);
    expect([damageOn(game, mine), damageOn(game, later), damageOn(game, theirs)]).toEqual([0, 0, 1]);
    // Only from planes of that name.
    game.debugApplyEffect(B, { kind: "damage", amount: 2, target: 0 }, [ref(mine)], { source: spawn(game, "Goblin Piker", B) });
    expect(damageOn(game, mine)).toBe(2);
  });
});

describe("Norn's Dominion", () => {
  it("destroys each nonland permanent without a fate counter as you planeswalk away, then removes them all", () => {
    const { game, a } = table({ planarDeck: ["Norn's Dominion", "Tazeem"] });
    lands(game, "Wastes", 2);
    const saved = spawn(game, "Grizzly Bears");
    const lost = spawn(game, "Sol Ring");
    const theirs = spawn(game, "Hill Giant", B);
    const land = spawn(game, "Forest", B);
    game.state.objects[land].counters.fate = 1;
    pickTargets(a, saved);
    pickModes(a, 0);
    roll(game, "chaos");
    expect(counters(game, saved, "fate")).toBe(1);
    roll(game, "planeswalker");
    expect([saved, lost, theirs, land].map((id) => zone(game, id))).toEqual(["battlefield", "graveyard", "graveyard", "battlefield"]);
    expect([counters(game, saved, "fate"), counters(game, land, "fate")]).toEqual([0, 0]);
  });

  it("only may put the counter on", () => {
    const { game, a } = table({ planarDeck: ["Norn's Dominion", "Tazeem"] });
    const bear = spawn(game, "Grizzly Bears");
    pickTargets(a, bear);
    let asked = 0;
    a.chooseModesFn = () => {
      asked += 1;
      return [];
    };
    roll(game, "chaos");
    expect([asked, counters(game, bear, "fate")]).toEqual([1, 0]);
  });
});

describe("Orzhova", () => {
  it("returns every player's creature cards to the battlefield as you planeswalk away", () => {
    const { game } = table({ players: 3, planarDeck: ["Orzhova", "Tazeem"] });
    const mine = toGraveyard(game, "Grizzly Bears");
    const bobs = toGraveyard(game, "Hill Giant", B);
    const carols = toGraveyard(game, "Ornithopter", C);
    const spell = toGraveyard(game, "Shock", B);
    roll(game, "planeswalker");
    expect([mine, bobs, carols, spell].map((id) => zone(game, id))).toEqual(["battlefield", "battlefield", "battlefield", "graveyard"]);
    expect([mine, bobs, carols].map((id) => controller(game, id))).toEqual([A, B, C]);
  });

  it("exiles up to one creature card from each opponent's graveyard on chaos", () => {
    const { game, a } = table({ players: 3, planarDeck: ["Orzhova", "Tazeem"] });
    const mine = toGraveyard(game, "Grizzly Bears");
    const bobs = toGraveyard(game, "Hill Giant", B);
    const other = toGraveyard(game, "Goblin Piker", B);
    const spell = toGraveyard(game, "Shock", C);
    const carols = toGraveyard(game, "Ornithopter", C);
    let offered: string[][] = [];
    a.chooseTargetsFn = (_view, _name, _specs, legal) => {
      offered = legal.map((slot) => slot.flatMap((t) => (t.kind === "object" ? [t.object] : [])).sort());
      return [ref(bobs), ref(carols)];
    };
    roll(game, "chaos");
    // Bob's creature cards, Carol's one, and nobody in the third seat; never alice's own.
    expect(offered.filter((slot) => slot.length > 0)).toEqual([[bobs, other].sort(), [carols]]);
    expect([mine, bobs, other, spell, carols].map((id) => zone(game, id))).toEqual(["graveyard", "exile", "graveyard", "graveyard", "exile"]);
  });

  it("may leave an opponent out", () => {
    const { game, a } = table({ players: 3, planarDeck: ["Orzhova", "Tazeem"] });
    const bobs = toGraveyard(game, "Hill Giant", B);
    const carols = toGraveyard(game, "Ornithopter", C);
    pickTargets(a, null, carols);
    roll(game, "chaos");
    expect([zone(game, bobs), zone(game, carols)]).toEqual(["graveyard", "exile"]);
  });
});

describe("Inys Haen", () => {
  it("mills three as you planeswalk to it, and at each player's upkeep", () => {
    const { game } = table({ planarDeck: ["Tazeem", "Inys Haen", "Krosa"] });
    roll(game, "planeswalker");
    expect([graveyard(game, A).length, graveyard(game, B).length]).toEqual([3, 0]);
    nextTurn(game);
    expect([graveyard(game, A).length, graveyard(game, B).length]).toEqual([3, 3]);
  });

  it("returns each player's land cards to the battlefield tapped as you planeswalk away", () => {
    const { game } = table({ players: 3, planarDeck: ["Inys Haen", "Tazeem"] });
    const mine = toGraveyard(game, "Forest");
    const bobs = toGraveyard(game, "Island", B);
    const carols = toGraveyard(game, "Sol Ring", C);
    const land = toGraveyard(game, "Swamp", C);
    roll(game, "planeswalker");
    expect([mine, bobs, land, carols].map((id) => zone(game, id))).toEqual(["battlefield", "battlefield", "battlefield", "graveyard"]);
    expect([mine, bobs, land].map((id) => [controller(game, id), game.state.objects[id].tapped])).toEqual([
      [A, true],
      [B, true],
      [C, true],
    ]);
  });

  it("returns a nonland card of yours to your hand on chaos", () => {
    const { game, a } = table({ planarDeck: ["Inys Haen", "Tazeem"] });
    const land = toGraveyard(game, "Forest");
    const bear = toGraveyard(game, "Grizzly Bears");
    const shock = toGraveyard(game, "Shock");
    const bobs = toGraveyard(game, "Hill Giant", B);
    let offered: readonly TargetRef[] = [];
    a.chooseTargetsFn = (_view, _name, _specs, legal) => {
      offered = legal[0];
      return [ref(shock)];
    };
    roll(game, "chaos");
    expect(new Set(offered.map((t) => (t.kind === "object" ? t.object : t)))).toEqual(new Set([bear, shock]));
    expect([land, bear, shock, bobs].map((id) => zone(game, id))).toEqual(["graveyard", "graveyard", "hand", "graveyard"]);
  });
});

/** How many times chaos has ensued (rule 311.7) this game. */
const chaosCount = (game: Game): number => game.state.eventLog.filter((e) => e.type === "chaos-ensued").length;

/** What every planar die rolled came up as, in order. */
const facesRolled = (game: Game): (PlanarFace | undefined)[] =>
  game.state.eventLog.flatMap((e) => (e.type === "dice-rolled" ? [e.planar] : []));

describe("Chaotic Aether", () => {
  it("makes every player's blank rolls chaos, past its own planeswalk, until one away from a plane", () => {
    const { game } = table({ planarDeck: ["Naar Isle", "Chaotic Aether", "Tazeem", "Krosa"] });
    lands(game, "Wastes", 3);
    lands(game, "Wastes", 1, B);
    roll(game, "blank");
    expect(chaosCount(game)).toBe(0);
    roll(game, "planeswalker");
    // Rule 312.7 moved it on; that was away from a phenomenon.
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    const held = hand(game, A).length;
    roll(game, "blank");
    expect(chaosCount(game)).toBe(1);
    // Tazeem's own chaos ability: a card for each of alice's three lands.
    expect(hand(game, A).length).toBe(held + 3);
    nextTurn(game);
    roll(game, "blank", B);
    expect(chaosCount(game)).toBe(2);
    roll(game, "planeswalker", B);
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    nextTurn(game);
    roll(game, "blank");
    expect(chaosCount(game)).toBe(2);
  });

  it("lasts through another phenomenon, and leaves the other faces as they are", () => {
    const { game } = table({ planarDeck: ["Naar Isle", "Chaotic Aether", "Mutual Epiphany", "Tazeem", "Krosa"] });
    lands(game, "Wastes", 6);
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    roll(game, "chaos");
    expect(chaosCount(game)).toBe(1);
    roll(game, "blank");
    expect(chaosCount(game)).toBe(2);
    roll(game, "planeswalker");
    expect([faceUpNames(game), chaosCount(game)]).toEqual([["Krosa"], 2]);
  });
});

describe("Fixed Point in Time", () => {
  it("turns any player's planeswalk by the die into chaos until your next turn", () => {
    const { game } = table({ players: 3, planarDeck: ["Naar Isle", "Fixed Point in Time", "Tazeem", "Krosa"] });
    lands(game, "Wastes", 1);
    roll(game, "planeswalker");
    // The phenomenon's own planeswalk (312.7) isn't the die's.
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    const held = hand(game, A).length;
    roll(game, "planeswalker");
    expect([faceUpNames(game), chaosCount(game)]).toEqual([["Tazeem"], 1]);
    expect(hand(game, A).length).toBe(held + 1);
    nextTurn(game);
    roll(game, "planeswalker", B);
    nextTurn(game);
    roll(game, "planeswalker", C);
    expect([faceUpNames(game), chaosCount(game)]).toEqual([["Tazeem"], 3]);
    nextTurn(game);
    roll(game, "planeswalker");
    expect([faceUpNames(game), chaosCount(game)]).toEqual([["Krosa"], 3]);
  });

  it("replaces only the die's: a spell's planeswalk happens, and what was replaced never did", () => {
    const { game } = tableWith(
      ["Naar Isle", "Fixed Point in Time", "Tazeem", "Paliano"],
      { kind: "modify-pt", target: 0, power: 3, toughness: 3, duration: "until-a-player-planeswalks" },
      ["creature"],
    );
    lands(game, "Wastes", 1);
    const bear = spawn(game, "Grizzly Bears");
    roll(game, "planeswalker");
    cast(game, toHand(game, "Test Effect"), { targets: [ref(bear)] });
    roll(game, "planeswalker");
    expect([faceUpNames(game), pt(game, bear)]).toEqual([["Tazeem"], { power: 5, toughness: 5 }]);
    cast(game, toHand(game, "Test Planeswalk"));
    expect([faceUpNames(game), pt(game, bear)]).toEqual([["Paliano"], { power: 2, toughness: 2 }]);
  });
});

describe("The Doctor's Childhood Barn", () => {
  const tapped = (game: Game, id: ObjectId): boolean => game.state.objects[id].tapped;

  it("has creatures enter tapped, everyone's, and only while it's face up", () => {
    const { game } = table({ planarDeck: ["The Doctor's Childhood Barn", "Naar Isle"] });
    const thopter = toHand(game, "Ornithopter");
    cast(game, thopter);
    expect([zone(game, thopter), tapped(game, thopter)]).toEqual(["battlefield", true]);
    expect(tapped(game, enter(game, "Grizzly Bears", B))).toBe(true);
    game.debugApplyEffect(B, { kind: "create-token", token: "Soldier Token", count: 1 });
    expect(named(game, "Soldier Token").map((id) => tapped(game, id))).toEqual([true]);
    expect(tapped(game, enter(game, "Sol Ring"))).toBe(false);
    roll(game, "planeswalker");
    expect(tapped(game, enter(game, "Grizzly Bears"))).toBe(false);
  });

  it("on chaos, untaps and phases out one nonland permanent of each opponent's until a player planeswalks", () => {
    const { game, a } = table({ players: 3, planarDeck: ["The Doctor's Childhood Barn", "Naar Isle"] });
    const mine = spawn(game, "Sol Ring");
    const giant = spawn(game, "Hill Giant", B);
    const land = spawn(game, "Forest", B);
    const ring = spawn(game, "Sol Ring", C);
    for (const id of [giant, ring]) game.state.objects[id].tapped = true;
    let offered: ObjectId[] = [];
    a.chooseTargetsFn = (_view, _name, _specs, legal) => {
      offered = legal.flatMap((slot) => slot.flatMap((t) => (t.kind === "object" ? [t.object] : [])));
      return [ref(giant), ref(ring)];
    };
    roll(game, "chaos");
    expect(new Set(offered)).toEqual(new Set([giant, ring]));
    expect([mine, giant, land, ring].map((id) => zone(game, id))).toEqual(["battlefield", "phased-out", "battlefield", "phased-out"]);
    // Past both their untap steps, and round again.
    for (let i = 0; i < 6; i += 1) nextTurn(game);
    expect([giant, ring].map((id) => zone(game, id))).toEqual(["phased-out", "phased-out"]);
    roll(game, "planeswalker");
    expect([giant, ring].map((id) => [zone(game, id), tapped(game, id), controller(game, id)])).toEqual([
      ["battlefield", false, B],
      ["battlefield", false, C],
    ]);
  });

  it("may leave an opponent out, and phases an Aura in on what it was on when both went", () => {
    const { game, a } = table({ players: 3, planarDeck: ["The Doctor's Childhood Barn", "Naar Isle"] });
    lands(game, "Wastes", 1);
    const giant = spawn(game, "Hill Giant", C);
    const aura = spawn(game, "Pacifism", B);
    game.state.objects[aura].attachedTo = giant;
    const ring = spawn(game, "Sol Ring", B);
    pickTargets(a, aura, giant);
    roll(game, "chaos");
    expect([aura, giant, ring].map((id) => zone(game, id))).toEqual(["phased-out", "phased-out", "battlefield"]);
    roll(game, "planeswalker");
    expect([aura, giant].map((id) => zone(game, id))).toEqual(["battlefield", "battlefield"]);
    expect(game.state.objects[aura].attachedTo).toBe(giant);
  });

  it("still takes the rest when one of its targets is gone", () => {
    const { game, a } = table({ players: 3, planarDeck: ["The Doctor's Childhood Barn", "Naar Isle"] });
    lands(game, "Wastes", 1);
    const giant = spawn(game, "Hill Giant", B);
    const ring = spawn(game, "Sol Ring", C);
    pickTargets(a, giant, ring);
    roll(game, "chaos", A, { settle: false });
    game.advanceUntil((s) => s.zones.shared.stack.length === 1);
    destroy(game, giant);
    settle(game);
    expect([giant, ring].map((id) => zone(game, id))).toEqual(["graveyard", "phased-out"]);
    roll(game, "planeswalker");
    expect([giant, ring].map((id) => zone(game, id))).toEqual(["graveyard", "battlefield"]);
  });

  it("holds nothing once it isn't face up as its ability resolves (611.2b)", () => {
    const { game, a } = tableWith(["The Doctor's Childhood Barn", "Naar Isle", "Paliano"], { kind: "draw", amount: 1 });
    const giant = spawn(game, "Hill Giant", B);
    pickTargets(a, giant);
    roll(game, "chaos", A, { settle: false });
    game.advanceUntil((s) => s.zones.shared.stack.length === 1);
    cast(game, toHand(game, "Test Planeswalk"));
    settle(game);
    expect(faceUpNames(game)).toEqual(["Naar Isle"]);
    expect(zone(game, giant)).toBe("phased-out");
    nextTurn(game);
    expect(zone(game, giant)).toBe("battlefield");
  });
});

/** What `seat`'s choices of a mode offered, each answered with the first mode whose text has the
 * next of `picks` in it. */
function answerModes(seat: ReturnType<typeof table>["a"], ...picks: readonly string[]): string[][] {
  const offered: string[][] = [];
  seat.chooseModesFn = (_view, _min, _max, texts) => {
    const pick = picks[offered.length] ?? "";
    offered.push([...texts]);
    return [texts.findIndex((text) => text.includes(pick))];
  };
  return offered;
}

describe("Ichor Elixir", () => {
  it("rolls one more planar die and ignores the one its roller picks, which never happened (706.6)", () => {
    const { game, a } = table({ planarDeck: ["Naar Isle", "Tazeem"] });
    lands(game, "Wastes", 3);
    spawn(game, "Ichor Elixir");
    const offered = answerModes(a, "Planeswalker", "chaos");
    roll(game, ["planeswalker", "chaos"]);
    expect(offered).toEqual([["Ignore the Planeswalker symbol", "Ignore the chaos symbol"]]);
    expect([facesRolled(game), faceUpNames(game), chaosCount(game)]).toEqual([["chaos"], ["Naar Isle"], 1]);
    // Still her main phase, with priority: another roll, a mana dearer.
    roll(game, ["chaos", "planeswalker"]);
    expect([facesRolled(game), faceUpNames(game), chaosCount(game)]).toEqual([["chaos", "planeswalker"], ["Tazeem"], 1]);
    // Dice alike leave nothing to choose.
    roll(game, ["blank", "blank"]);
    expect([offered.length, facesRolled(game)]).toEqual([2, ["chaos", "planeswalker", "blank"]]);
  });

  it("reaches a roll an effect makes, the rest of it waiting on the choice, and not an opponent's", () => {
    const { game, a } = tableWith(["Naar Isle", "Tazeem"], {
      kind: "sequence",
      effects: [{ kind: "roll-dice", sides: "planar" }, { kind: "draw", amount: 1 }],
    });
    spawn(game, "Ichor Elixir");
    let heldAsAsked = -1;
    a.chooseModesFn = (_view, _min, _max, texts) => {
      heldAsAsked = hand(game, A).length;
      return [texts.indexOf("Ignore the blank")];
    };
    const spell = toHand(game, "Test Effect");
    const held = hand(game, A).length - 1;
    nextDice(game, ["blank", "chaos"]);
    cast(game, spell);
    expect([heldAsAsked, hand(game, A).length, chaosCount(game)]).toEqual([held, held + 1, 1]);
    nextTurn(game);
    roll(game, ["blank", "chaos"], B);
    expect([facesRolled(game), chaosCount(game)]).toEqual([["chaos", "blank"], 1]);
  });

  it("adds a die, and ignores one, for each Elixir", () => {
    const { game, a } = table({ planarDeck: ["Naar Isle", "Tazeem"] });
    spawn(game, "Ichor Elixir");
    spawn(game, "Ichor Elixir");
    const offered = answerModes(a, "blank", "chaos");
    roll(game, ["blank", "chaos", "planeswalker"]);
    expect(offered.map((texts) => texts.length)).toEqual([3, 2]);
    expect([facesRolled(game), faceUpNames(game), chaosCount(game)]).toEqual([["planeswalker"], ["Tazeem"], 0]);
  });
});

describe("the planar die, one of \"one or more dice\" (706.7)", () => {
  it("is rolled with another by Bamboozling Beeble, whose controller picks the one to ignore", () => {
    const { game, a } = table({ planarDeck: ["Naar Isle", "Tazeem"] });
    lands(game, "Island", 3);
    const offered = answerModes(a, "chaos");
    activate(game, spawn(game, "Bamboozling Beeble"), 0, { targets: [ref(B)] });
    nextDice(game, ["blank", "chaos"]);
    game.debugApplyEffect(B, { kind: "roll-dice", sides: "planar" });
    expect(facesRolled(game)).toEqual([]);
    settle(game);
    expect(offered).toEqual([["Ignore the blank they rolled", "Ignore the chaos symbol they rolled"]]);
    expect([facesRolled(game), chaosCount(game)]).toEqual([["blank"], 0]);
    // Her own rolls are one die: the special action's, too, until she aims one at herself.
    roll(game, ["chaos", "blank"]);
    expect([offered.length, facesRolled(game)]).toEqual([1, ["blank", "chaos"]]);
    answerModes(a, "blank");
    activate(game, spawn(game, "Bamboozling Beeble"), 0, { targets: [ref(A)] });
    roll(game, ["blank", "chaos"]);
    expect([facesRolled(game), chaosCount(game)]).toEqual([["blank", "chaos", "chaos"], 2]);
  });

  it("is rerolled by Monitor Monitor, if its controller pays, once a turn", () => {
    const { game, a } = table({ planarDeck: ["Naar Isle", "Tazeem"] });
    lands(game, "Island", 4);
    spawn(game, "Monitor Monitor");
    const offered: string[][] = [];
    a.chooseModesFn = (_view, _min, _max, texts) => {
      offered.push([...texts]);
      return offered.length === 1 ? [] : [0];
    };
    roll(game, "blank");
    expect(facesRolled(game)).toEqual(["blank"]);
    roll(game, ["blank", "chaos"]);
    expect([facesRolled(game), chaosCount(game)]).toEqual([["blank", "chaos"], 1]);
    expect(offered).toEqual([["Monitor Monitor: Pay {1} to reroll the blank"], ["Monitor Monitor: Pay {1} to reroll the blank"]]);
    roll(game, "blank");
    expect([offered.length, facesRolled(game)]).toEqual([2, ["blank", "chaos", "blank"]]);
  });

  it("has no lowest to ignore, and nothing to add to (901.9d)", () => {
    const { game } = table({ planarDeck: ["Naar Isle", "Tazeem"] });
    spawn(game, "Pixie Guide");
    // Two dice would keep the blank, had the faces been numbers.
    roll(game, ["chaos", "blank"]);
    expect([facesRolled(game), chaosCount(game)]).toEqual([["chaos"], 1]);
  });
});

describe("Susan Foreman", () => {
  it("looks at the planar deck's top two before a planeswalk, one of them going to the bottom", () => {
    const { game, a } = table({ planarDeck: ["Naar Isle", "Tazeem", "Krosa", "Paliano"] });
    spawn(game, "Susan Foreman");
    const offered: string[][] = [];
    let bobSees = "";
    // The cards themselves, for the look to show (`PlayerView.planechase`).
    const looked = (viewer: PlayerId) => viewFor(game.state, registryOf(game), viewer).planechase?.looked?.map((card) => [card.name, ...card.subtypes]);
    const shown: unknown[] = [];
    a.chooseModesFn = (_view, _min, _max, texts) => {
      offered.push([...texts]);
      bobSees = JSON.stringify(viewFor(game.state, registryOf(game), B).awaiting);
      shown.push(looked(A), looked(B));
      return [0];
    };
    roll(game, "planeswalker");
    expect(offered).toEqual([["Put Tazeem on the bottom", "Put Krosa on the bottom"]]);
    expect([...shown, looked(A)]).toEqual([[["Tazeem", "Zendikar"], ["Krosa", "Dominaria"]], undefined, undefined]);
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    expect(game.state.planechase?.deck).toEqual(["Paliano", "Tazeem", "Naar Isle"]);
    // Only she sees them.
    expect(bobSees).toContain("Put one on the bottom");
    expect(bobSees).not.toMatch(/Tazeem|Krosa/);
    // Bob's planeswalk is his own.
    nextTurn(game);
    roll(game, "planeswalker", B);
    expect([offered.length, faceUpNames(game)]).toEqual([1, ["Paliano"]]);
  });

  it("looks again as a phenomenon is planeswalked away from (312.7), and for a spell's, which waits", () => {
    const { game, a } = tableWith(["Naar Isle", "Mutual Epiphany", "Tazeem", "Krosa", "Paliano"], {
      kind: "sequence",
      effects: [{ kind: "planeswalk" }, { kind: "draw", amount: 1 }],
    });
    spawn(game, "Susan Foreman");
    const offered = answerModes(a, "Tazeem", "Krosa", "Tazeem");
    const held = hand(game, A).length;
    roll(game, "planeswalker");
    expect(offered).toEqual([
      ["Put Mutual Epiphany on the bottom", "Put Tazeem on the bottom"],
      ["Put Krosa on the bottom", "Put Paliano on the bottom"],
    ]);
    // Through the phenomenon, its four cards drawn, to Paliano.
    expect([faceUpNames(game), hand(game, A).length]).toEqual([["Paliano"], held + 4]);
    expect(game.state.planechase?.deck).toEqual(["Tazeem", "Naar Isle", "Krosa", "Mutual Epiphany"]);
    cast(game, toHand(game, "Test Effect"));
    expect(offered[2]).toEqual(["Put Tazeem on the bottom", "Put Naar Isle on the bottom"]);
    expect([faceUpNames(game), hand(game, A).length]).toEqual([["Naar Isle"], held + 5]);
  });

  it("looks once for each of her (614.5)", () => {
    const { game, a } = table({ planarDeck: ["Naar Isle", "Tazeem", "Krosa", "Paliano", "Agyrem"] });
    spawn(game, "Mirror Gallery");
    spawn(game, "Susan Foreman");
    spawn(game, "Susan Foreman");
    const offered = answerModes(a, "Tazeem", "Krosa");
    roll(game, "planeswalker");
    expect(offered).toEqual([
      ["Put Tazeem on the bottom", "Put Krosa on the bottom"],
      ["Put Krosa on the bottom", "Put Paliano on the bottom"],
    ]);
    expect(faceUpNames(game)).toEqual(["Paliano"]);
  });

  it("still owes the answer on the way through a phenomenon when another player leaves", () => {
    const { game } = table({ players: 3, planarDeck: ["Naar Isle", "Mutual Epiphany", "Tazeem", "Krosa"] });
    roll(game, "planeswalker", A, { settle: false });
    game.advanceUntil(() => faceUpNames(game)[0] === "Mutual Epiphany");
    spawn(game, "Susan Foreman");
    game.advanceUntil((state) => state.awaiting?.kind === "choose-modes");
    expect(game.state.awaiting).toMatchObject({ player: A, planarLook: { cards: ["Tazeem", "Krosa"] } });
    game.concede(C);
    expect(game.state.awaiting).toMatchObject({ player: A, planarLook: { cards: ["Tazeem", "Krosa"] } });
    game.dispatch({ type: "choose-modes", player: A, modes: [0] });
    settle(game);
    expect(faceUpNames(game)).toEqual(["Krosa"]);
  });

  it("applies before Fixed Point in Time or not at all, as the player says (616.1)", () => {
    const { game, a } = table({ planarDeck: ["Naar Isle", "Fixed Point in Time", "Tazeem", "Krosa", "Paliano"] });
    lands(game, "Wastes", 3);
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    spawn(game, "Susan Foreman");
    const offered = answerModes(a, "Krosa");
    const orders: string[][] = [];
    a.chooseReplacementOrderFn = (_view, offer) => {
      orders.push(offer.options.map((option) => option.name));
      return orders.length - 1;
    };
    // The look first, and chaos still ensues instead (616.1f).
    roll(game, "planeswalker");
    expect([offered.length, faceUpNames(game), chaosCount(game)]).toEqual([1, ["Tazeem"], 1]);
    expect(game.state.planechase?.deck[0]).toBe("Paliano");
    // Chaos instead first: there's no planeswalk left to look for.
    roll(game, "planeswalker");
    expect([offered.length, faceUpNames(game), chaosCount(game)]).toEqual([1, ["Tazeem"], 2]);
    expect(game.state.planechase?.deck[0]).toBe("Paliano");
    expect(orders).toEqual([
      ["Susan Foreman", "Fixed Point in Time"],
      ["Susan Foreman", "Fixed Point in Time"],
    ]);
  });
});

describe("the bots, asked", () => {
  const answer = (game: Game, bot: "v1" | "v2"): void => {
    const seat = bot === "v1" ? new HeuristicBotController(A, game.registry) : new EvalBotController(A, game.registry, { maxSimulations: 4 });
    game.dispatch(seat.act(game.controllerView(A)));
  };

  it.each(["v1", "v2"] as const)("%s ignores a die for Ichor Elixir, and picks for Susan Foreman's look", (bot) => {
    const dice = table({ planarDeck: ["Naar Isle", "Tazeem"] }).game;
    spawn(dice, "Ichor Elixir");
    roll(dice, ["chaos", "blank"], A, { settle: false });
    expect(dice.state.awaiting).toMatchObject({ kind: "choose-modes", player: A, ignoreRoll: { dice: [2, 3] } });
    answer(dice, bot);
    expect(dice.state.eventLog.filter((e) => e.type === "dice-rolled")).toHaveLength(1);

    const { game } = tableWith(["Naar Isle", "Tazeem", "Krosa"], { kind: "planeswalk" });
    spawn(game, "Susan Foreman");
    cast(game, toHand(game, "Test Effect"), { settle: false });
    game.advanceUntil((state) => state.awaiting?.kind === "choose-modes");
    expect(game.state.awaiting).toMatchObject({ planarLook: { cards: ["Tazeem", "Krosa"] } });
    answer(game, bot);
    expect(["Tazeem", "Krosa"]).toContain(faceUpNames(game)[0]);
  });
});

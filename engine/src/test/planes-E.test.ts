/**
 * Planechase planes about creatures' abilities, types and stats (rule 901, `docs/plans/planechase.md`):
 * each one's static ability read off the command zone (901.7) and played with, each trigger from
 * the turn itself, and chaos off the planar die (901.9b). An ability a plane gives a creature is that
 * creature's, so its own controller has it; "you" on the plane is the planar controller (901.6).
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import { poolCounts } from "../mana.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { PlanarFace } from "../random-results.js";

import {
  A,
  B,
  C,
  activate,
  attack,
  blockOffer,
  cast,
  controller,
  counters,
  destroy,
  enter,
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
  settle,
  spawn,
  subtypes,
  table,
  toGraveyard,
  toHand,
  toStep,
  types,
  watchTargets,
  zone,
} from "./harness.js";

const lastPlanarFace = (game: Game): PlanarFace | undefined => {
  for (let i = game.state.eventLog.length - 1; i >= 0; i -= 1) {
    const e = game.state.eventLog[i];
    if (e.type === "dice-rolled" && e.planar !== undefined) return e.planar;
  }
  return undefined;
};

/** The seed each face came up on, by table size: the next search starts there. */
const seedOf = new Map<string, number>();

/** A Planechase table, alice's turn 1 main phase, whose first roll of the planar die comes up
 * `face`: the seed is searched for (the die is the game's own random stream). */
function tableRolling(face: PlanarFace, planarDeck: readonly string[], opts: { players?: 2 | 3 | 4 } = {}) {
  const key = `${face} ${opts.players ?? 2}`;
  for (let seed = seedOf.get(key) ?? 1; seed < 200; seed += 1) {
    const probe = table({ seed, planarDeck, ...opts });
    probe.game.dispatch({ type: "roll-planar-die", player: A });
    if (lastPlanarFace(probe.game) !== face) continue;
    seedOf.set(key, seed);
    return table({ seed, planarDeck, ...opts });
  }
  throw new Error(`no seed under 200 rolls ${face}`);
}

/** Alice rolls the planar die, and what it set off resolves. */
const roll = (game: Game): void => {
  game.dispatch({ type: "roll-planar-die", player: A });
  settle(game);
};

/** The next plane is turned up, whatever put it there. */
const leave = (game: Game): void => {
  game.debugApplyEffect(A, { kind: "planeswalk" });
  settle(game);
};

const putCounters = (game: Game, id: ObjectId, counter: string, amount = 1): void =>
  game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter, amount }, [ref(id)]);

const mayActivate = (game: Game, player: PlayerId, source: ObjectId, abilityIndex = 0): boolean =>
  game.canDispatch({ type: "activate-ability", player, source, abilityIndex, targets: [] }) === null;

describe("Bant", () => {
  it("gives +1/+1 for each exalted among its controller's permanents to a creature attacking alone", () => {
    const { game, a } = table({ planarDeck: ["Bant", "Tazeem"] });
    const bear = spawn(game, "Grizzly Bears");
    spawn(game, "Hill Giant");
    // Exalted of its own beside the plane's: two instances.
    spawn(game, "Akrasan Squire");
    spawn(game, "Hill Giant", B);
    attack(game, a, [bear]);
    expect(pt(game, bear)).toEqual({ power: 6, toughness: 6 });
    expect(life(game, B)).toBe(20 - 6);
    nextTurn(game);
    expect(pt(game, bear)).toEqual({ power: 2, toughness: 2 });
  });

  it("does nothing for two attackers, and works for bob on his own turn", () => {
    const { game, a, b } = table({ planarDeck: ["Bant", "Tazeem"] });
    const bear = spawn(game, "Grizzly Bears");
    const giant = spawn(game, "Hill Giant");
    const theirs = spawn(game, "Grizzly Bears", B);
    spawn(game, "Wall of Omens", B);
    attack(game, a, [bear, giant]);
    expect(life(game, B)).toBe(20 - 5);
    attack(game, b, [theirs], A);
    expect(life(game, A)).toBe(20 - 4);
  });

  it("chaos: a green, white or blue creature is indestructible for as long as it has the counter, Bant gone or not", () => {
    const { game, a } = tableRolling("chaos", ["Bant", "Tazeem"]);
    const bear = spawn(game, "Grizzly Bears", B);
    const redWhite = spawn(game, "Hearthfire Hobgoblin");
    const red = spawn(game, "Hill Giant");
    const colorless = spawn(game, "Steel Wall");
    const seen = watchTargets(a, () => [bear]);
    roll(game);
    expect(seen.offered[0]).toEqual(expect.arrayContaining([bear, redWhite]));
    expect(seen.offered[0]).not.toContain(red);
    expect(seen.offered[0]).not.toContain(colorless);
    expect(counters(game, bear, "divinity")).toBe(1);
    leave(game);
    nextTurn(game);
    destroy(game, bear);
    expect(zone(game, bear)).toBe("battlefield");
    // The counter gone, the effect has ended: another one doesn't start it again (rule 611.2b).
    game.debugApplyEffect(A, { kind: "remove-counter", target: 0, counter: "divinity", amount: 1 }, [ref(bear)]);
    putCounters(game, bear, "divinity");
    expect(keywords(game, bear).has("indestructible")).toBe(false);
    destroy(game, bear);
    expect(zone(game, bear)).toBe("graveyard");
  });
});

describe("Besieged Viking Village", () => {
  it("lets a creature that attacked this turn boast, once", () => {
    const { game, a } = table({ planarDeck: ["Besieged Viking Village", "Tazeem"] });
    lands(game, "Wastes", 3);
    const bear = spawn(game, "Grizzly Bears");
    const home = spawn(game, "Hill Giant");
    expect(mayActivate(game, A, bear)).toBe(false);
    attack(game, a, [bear]);
    expect(mayActivate(game, A, home)).toBe(false);
    activate(game, bear);
    expect(counters(game, bear)).toBe(1);
    expect(mayActivate(game, A, bear)).toBe(false);
    // Nor on a turn it hasn't attacked.
    nextTurn(game);
    nextTurn(game);
    expect(mayActivate(game, A, bear)).toBe(false);
  });

  it("counts the boast as used wherever it sits among the creature's abilities (rule 602.5b)", () => {
    const { game, a } = table({ planarDeck: ["Besieged Viking Village", "Tazeem"] });
    lands(game, "Wastes", 3);
    const bear = spawn(game, "Grizzly Bears");
    attack(game, a, [bear]);
    activate(game, bear);
    // An ability the bear itself gains is listed ahead of the plane's.
    game.debugApplyEffect(
      A,
      {
        kind: "grant-activated",
        target: 0,
        ability: {
          cost: { mana: "{1}", tap: false },
          targets: [],
          effect: { kind: "gain-life", amount: 1, who: "you" },
          resolve: null,
          text: "{1}: You gain 1 life.",
        },
        duration: "end-of-turn",
      },
      [ref(bear)],
    );
    expect(mayActivate(game, A, bear, 0)).toBe(true);
    expect(mayActivate(game, A, bear, 1)).toBe(false);
  });

  it("is the creature's controller's to activate, not the planar controller's", () => {
    const { game, a } = table({ planarDeck: ["Besieged Viking Village", "Tazeem"] });
    lands(game, "Wastes", 1);
    lands(game, "Wastes", 1, B);
    const bear = spawn(game, "Grizzly Bears");
    attack(game, a, [bear]);
    game.debugApplyEffect(B, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(bear)]);
    expect(controller(game, bear)).toBe(B);
    expect(mayActivate(game, A, bear)).toBe(false);
    game.dispatch({ type: "pass-priority", player: A });
    activate(game, bear, 0, { player: B });
    expect(counters(game, bear)).toBe(1);
  });

  it("chaos: an indestructible counter on a creature of yours that attacked this turn, and none with none", () => {
    const { game, a } = tableRolling("chaos", ["Besieged Viking Village", "Tazeem"]);
    const bear = spawn(game, "Grizzly Bears");
    const lions = spawn(game, "Savannah Lions");
    const home = spawn(game, "Hill Giant");
    const seen = watchTargets(a, () => [bear]);
    attack(game, a, [bear, lions]);
    roll(game);
    expect(seen.offered[0]).toHaveLength(2);
    expect(seen.offered[0]).not.toContain(home);
    expect(counters(game, bear, "indestructible")).toBe(1);
    destroy(game, bear);
    expect(zone(game, bear)).toBe("battlefield");

    // Rolled before combat: nobody attacked, so nothing to target (rule 603.3d).
    const before = tableRolling("chaos", ["Besieged Viking Village", "Tazeem"]);
    const idle = spawn(before.game, "Grizzly Bears");
    const asked = watchTargets(before.a, () => [idle]);
    roll(before.game);
    expect(asked.asked).toBe(0);
    expect(counters(before.game, idle, "indestructible")).toBe(0);
  });
});

describe("The Moonbase", () => {
  it("lets each creature's controller pay {2} for flying until end of turn, at sorcery speed", () => {
    const { game } = table({ planarDeck: ["The Moonbase", "Tazeem"] });
    lands(game, "Wastes", 2);
    lands(game, "Wastes", 2, B);
    const mine = spawn(game, "Grizzly Bears");
    const theirs = spawn(game, "Hill Giant", B);
    expect(mayActivate(game, A, theirs)).toBe(false);
    activate(game, mine);
    expect(keywords(game, mine).has("flying")).toBe(true);
    // Bob can't on alice's turn (rule 602.5d), only on his.
    game.dispatch({ type: "pass-priority", player: A });
    expect(mayActivate(game, B, theirs)).toBe(false);
    nextTurn(game);
    expect(keywords(game, mine).has("flying")).toBe(false);
    activate(game, theirs, 0, { player: B });
    expect(keywords(game, theirs).has("flying")).toBe(true);
  });

  it("chaos: up to one creature card of each opponent's, face down under your control as 2/2 Cybermen", () => {
    const { game, a } = tableRolling("chaos", ["The Moonbase", "Tazeem"], { players: 3 });
    toGraveyard(game, "Grizzly Bears");
    toGraveyard(game, "Forest", B);
    const bobs = toGraveyard(game, "Colossal Dreadmaw", B);
    const carols = toGraveyard(game, "Air Elemental", C);
    const seen = watchTargets(a, () => [bobs, carols]);
    roll(game);
    expect(seen.offered).toEqual([[bobs], [carols]]);
    for (const [id, owner] of [[bobs, B], [carols, C]] as const) {
      expect(zone(game, id)).toBe("battlefield");
      expect(controller(game, id)).toBe(A);
      expect(game.state.objects[id].owner).toBe(owner);
      expect(pt(game, id)).toEqual({ power: 2, toughness: 2 });
      expect([...types(game, id)].sort()).toEqual(["artifact", "creature"]);
      expect(subtypes(game, id)).toEqual(["Cyberman"]);
      // No text of its own (rule 708.2): neither trample nor flying.
      expect([...keywords(game, id)]).toEqual([]);
    }
  });

  it("chaos: a player's card may be left", () => {
    const { game, a } = tableRolling("chaos", ["The Moonbase", "Tazeem"], { players: 3 });
    const bobs = toGraveyard(game, "Colossal Dreadmaw", B);
    const carols = toGraveyard(game, "Air Elemental", C);
    pickTargets(a, null, carols);
    roll(game);
    expect(zone(game, bobs)).toBe("graveyard");
    expect(zone(game, carols)).toBe("battlefield");
  });
});

describe("The Cheetah Planet", () => {
  it("makes a non-Cat of yours a Cat with two counters as you planeswalk to it, for good", () => {
    const { game, a } = tableRolling("planeswalker", ["Tazeem", "The Cheetah Planet", "Krosa"]);
    const bear = spawn(game, "Grizzly Bears");
    const giant = spawn(game, "Hill Giant");
    spawn(game, "Savannah Lions");
    spawn(game, "Grizzly Bears", B);
    const seen = watchTargets(a, () => [bear]);
    roll(game);
    expect(seen.offered).toEqual([[bear, giant]]);
    expect(counters(game, bear)).toBe(2);
    expect([...subtypes(game, bear)].sort()).toEqual(["Bear", "Cat"]);
    leave(game);
    nextTurn(game);
    expect([...subtypes(game, bear)].sort()).toEqual(["Bear", "Cat"]);
  });

  it("does so at the beginning of each planar controller's upkeep, for theirs", () => {
    const { game, b } = table({ planarDeck: ["The Cheetah Planet", "Tazeem"] });
    const mine = spawn(game, "Grizzly Bears");
    const theirs = spawn(game, "Grizzly Bears", B);
    const giant = spawn(game, "Hill Giant", B);
    const seen = watchTargets(b, () => [theirs]);
    nextTurn(game);
    expect(seen.offered).toEqual([[theirs, giant]]);
    expect(counters(game, theirs)).toBe(2);
    expect(subtypes(game, theirs)).toContain("Cat");
    expect(counters(game, mine)).toBe(0);
  });

  it("chaos: the Cats there gain provoke until end of turn", () => {
    const { game, a } = tableRolling("chaos", ["The Cheetah Planet", "Tazeem"]);
    const cat = spawn(game, "Savannah Lions");
    const goblin = spawn(game, "Goblin Piker");
    roll(game);
    const late = spawn(game, "Savannah Lions");
    const giant = spawn(game, "Hill Giant", B, { tapped: true });
    pickTargets(a, giant);
    pickModes(a, 0);
    const offer = blockOffer(game, a, [cat, goblin, late]);
    expect(game.state.objects[giant].tapped).toBe(false);
    expect(offer.blockRequirements).toEqual([{ blocker: giant, attacker: cat }]);
  });

  it("chaos: provoke is a may, and gone next turn", () => {
    const { game, a, b } = tableRolling("chaos", ["The Cheetah Planet", "Tazeem"]);
    const cat = spawn(game, "Savannah Lions");
    const theirs = spawn(game, "Savannah Lions", B);
    roll(game);
    const giant = spawn(game, "Hill Giant", B, { tapped: true });
    pickTargets(a, giant);
    pickModes(a);
    attack(game, a, [cat]);
    expect(game.state.objects[giant].tapped).toBe(true);
    // Bob's Cat had it too, but only this turn.
    const mine = spawn(game, "Hill Giant", A, { tapped: true });
    pickTargets(b, mine);
    pickModes(b, 0);
    attack(game, b, [theirs], A);
    expect(game.state.objects[mine].tapped).toBe(true);
  });
});

describe("Raven's Run", () => {
  it("has every creature deal its damage to creatures as -1/-1 counters, to players as damage", () => {
    const { game, a, b } = table({ planarDeck: ["Raven's Run", "Tazeem"] });
    const giant = spawn(game, "Hill Giant");
    const bear = spawn(game, "Grizzly Bears");
    const dreadmaw = spawn(game, "Colossal Dreadmaw", B);
    b.declareBlockersFn = () => [{ blocker: dreadmaw, attacker: giant }];
    attack(game, a, [giant, bear]);
    expect(counters(game, dreadmaw, "-1/-1")).toBe(3);
    expect(game.state.objects[dreadmaw].damageMarked).toBe(0);
    expect(zone(game, giant)).toBe("graveyard");
    expect(life(game, B)).toBe(18);
    leave(game);
    expect(keywords(game, bear).has("wither")).toBe(false);
  });

  it("chaos: one, two and three -1/-1 counters on three different creatures", () => {
    const { game, a } = tableRolling("chaos", ["Raven's Run", "Tazeem"]);
    const one = spawn(game, "Colossal Dreadmaw");
    const two = spawn(game, "Colossal Dreadmaw", B);
    const three = spawn(game, "Colossal Dreadmaw", B);
    pickTargets(a, one, two, three);
    roll(game);
    expect([one, two, three].map((id) => counters(game, id, "-1/-1"))).toEqual([1, 2, 3]);
  });

  it("chaos: needs three creatures; one gone in response, the others still get theirs", () => {
    const short = tableRolling("chaos", ["Raven's Run", "Tazeem"]);
    const bear = spawn(short.game, "Hill Giant");
    const other = spawn(short.game, "Hill Giant", B);
    roll(short.game);
    expect([bear, other].map((id) => counters(short.game, id, "-1/-1"))).toEqual([0, 0]);

    const { game, a } = tableRolling("chaos", ["Raven's Run", "Tazeem"]);
    const one = spawn(game, "Colossal Dreadmaw");
    const two = spawn(game, "Colossal Dreadmaw", B);
    const three = spawn(game, "Colossal Dreadmaw", B);
    pickTargets(a, one, two, three);
    game.dispatch({ type: "roll-planar-die", player: A });
    game.advanceUntil((s) => s.zones.shared.stack.length > 0 && s.priority.holder === A);
    destroy(game, two);
    expect(zone(game, two)).toBe("graveyard");
    expect([one, three].map((id) => counters(game, id, "-1/-1"))).toEqual([1, 3]);
  });
});

describe("Velis Vel", () => {
  it("gives each creature +1/+1 for each other one sharing a type, whoever controls them", () => {
    const { game } = table({ planarDeck: ["Velis Vel", "Tazeem"] });
    // The card's own example: two Elemental Shamans and another Elemental, each +2/+2.
    const one = spawn(game, "Flamekin Harbinger");
    const two = spawn(game, "Smokebraider", B);
    const three = spawn(game, "Air Elemental");
    const bear = spawn(game, "Grizzly Bears");
    expect(pt(game, one)).toEqual({ power: 3, toughness: 3 });
    expect(pt(game, two)).toEqual({ power: 3, toughness: 3 });
    expect(pt(game, three)).toEqual({ power: 6, toughness: 6 });
    expect(pt(game, bear)).toEqual({ power: 2, toughness: 2 });
    leave(game);
    expect(pt(game, one)).toEqual({ power: 1, toughness: 1 });
  });

  it("chaos: a creature of every type shares one with each of them, until end of turn", () => {
    const { game, a } = tableRolling("chaos", ["Velis Vel", "Tazeem"]);
    const elemental = spawn(game, "Air Elemental", B);
    const goblin = spawn(game, "Hill Giant");
    const bear = spawn(game, "Grizzly Bears");
    pickTargets(a, bear);
    roll(game);
    expect(pt(game, bear)).toEqual({ power: 4, toughness: 4 });
    expect(pt(game, elemental)).toEqual({ power: 5, toughness: 5 });
    expect(pt(game, goblin)).toEqual({ power: 4, toughness: 4 });
    nextTurn(game);
    expect(pt(game, bear)).toEqual({ power: 2, toughness: 2 });
  });
});

describe("Towashi", () => {
  it("gives your modified creatures trample and a card for combat damage to a player", () => {
    const { game, a } = table({ planarDeck: ["Towashi", "Tazeem"] });
    const modified = spawn(game, "Grizzly Bears");
    putCounters(game, modified, "+1/+1");
    const plain = spawn(game, "Hill Giant");
    const theirs = spawn(game, "Grizzly Bears", B);
    putCounters(game, theirs, "+1/+1");
    expect(keywords(game, modified).has("trample")).toBe(true);
    expect(keywords(game, plain).has("trample")).toBe(false);
    expect(keywords(game, theirs).has("trample")).toBe(false);
    const held = hand(game, A).length;
    attack(game, a, [modified, plain]);
    expect(life(game, B)).toBe(20 - 6);
    expect(hand(game, A)).toHaveLength(held + 1);
  });

  it("counts Equipment and an Aura you control as modifications, not another player's Aura (rule 700.9)", () => {
    const { game } = table({ planarDeck: ["Towashi", "Tazeem"] });
    lands(game, "Plains", 1);
    lands(game, "Wastes", 1);
    lands(game, "Plains", 1, B);
    const equipped = spawn(game, "Grizzly Bears");
    const enchanted = spawn(game, "Hill Giant");
    const theirAura = spawn(game, "Goblin Piker");
    activate(game, spawn(game, "Bonesplitter"), 0, { targets: [ref(equipped)] });
    cast(game, toHand(game, "Holy Strength"), { targets: [ref(enchanted)] });
    const strength = spawn(game, "Holy Strength", B);
    game.debugApplyEffect(B, { kind: "attach", target: 0, attachment: "source" }, [ref(theirAura)], { source: strength });
    expect(pt(game, theirAura)).toEqual({ power: 3, toughness: 3 });
    expect([equipped, enchanted, theirAura].map((id) => keywords(game, id).has("trample"))).toEqual([true, true, false]);
  });

  it("draws one card for a blocked trampler, one for a planeswalker, and is bob's on his turn", () => {
    const { game, a, b } = table({ planarDeck: ["Towashi", "Krosa"] });
    const mine = spawn(game, "Hill Giant");
    putCounters(game, mine, "+1/+1");
    const blocker = spawn(game, "Goblin Piker", B);
    b.declareBlockersFn = () => [{ blocker, attacker: mine }];
    let held = hand(game, A).length;
    attack(game, a, [mine]);
    expect(life(game, B)).toBe(20 - 3);
    expect(hand(game, A)).toHaveLength(held + 1);

    const theirs = spawn(game, "Grizzly Bears", B);
    putCounters(game, theirs, "+1/+1");
    const jace = enter(game, "Jace, the Mind Sculptor");
    nextTurn(game);
    expect(keywords(game, mine).has("trample")).toBe(false);
    held = hand(game, B).length;
    attack(game, b, [theirs], jace);
    expect(zone(game, jace)).toBe("graveyard");
    expect(hand(game, B)).toHaveLength(held + 1);
  });

  it("chaos: three +1/+1 counters divided as you choose among up to three of your creatures", () => {
    const { game } = tableRolling("chaos", ["Towashi", "Tazeem"]);
    const bear = spawn(game, "Grizzly Bears");
    const giant = spawn(game, "Hill Giant");
    const theirs = spawn(game, "Grizzly Bears", B);
    game.dispatch({ type: "roll-planar-die", player: A });
    game.advanceUntil((s) => s.awaiting?.kind === "choose-targets");
    expect(game.canDispatch({ type: "choose-targets", player: A, targets: [ref(theirs)] })).not.toBeNull();
    game.dispatch({ type: "choose-targets", player: A, targets: [ref(bear), ref(giant)], division: [2, 1] });
    settle(game);
    expect([bear, giant, theirs].map((id) => counters(game, id))).toEqual([2, 1, 0]);
    // Counters modify them.
    expect(keywords(game, bear).has("trample")).toBe(true);
  });
});

describe("Mondassian Colony Ship", () => {
  it("gives an attacker +1/+1 for each other creature its controller controls that shares a type", () => {
    const { game, a, b } = table({ planarDeck: ["Mondassian Colony Ship", "Tazeem"] });
    const piker = spawn(game, "Goblin Piker");
    const raging = spawn(game, "Raging Goblin");
    spawn(game, "Goblin Raider");
    const bear = spawn(game, "Grizzly Bears");
    const theirs = spawn(game, "Goblin Piker", B);
    spawn(game, "Goblin Raider", B);
    attack(game, a, [piker, raging, bear]);
    expect(pt(game, piker)).toEqual({ power: 4, toughness: 3 });
    expect(pt(game, raging)).toEqual({ power: 3, toughness: 3 });
    expect(pt(game, bear)).toEqual({ power: 2, toughness: 2 });
    expect(life(game, B)).toBe(20 - 9);
    attack(game, b, [theirs], A);
    expect(pt(game, piker)).toEqual({ power: 2, toughness: 1 });
    expect(life(game, A)).toBe(20 - 3);
  });

  it("chaos: turns a creature into a 2/2 Cyberman artifact creature, but not a double-faced one", () => {
    const { game, a } = tableRolling("chaos", ["Mondassian Colony Ship", "Tazeem"]);
    const dreadmaw = spawn(game, "Colossal Dreadmaw", B);
    pickTargets(a, dreadmaw);
    roll(game);
    nextTurn(game);
    expect(pt(game, dreadmaw)).toEqual({ power: 2, toughness: 2 });
    expect([...types(game, dreadmaw)].sort()).toEqual(["artifact", "creature"]);
    expect(subtypes(game, dreadmaw)).toEqual(["Cyberman"]);
    expect(keywords(game, dreadmaw).has("trample")).toBe(false);

    const other = tableRolling("chaos", ["Mondassian Colony Ship", "Tazeem"]);
    const delver = spawn(other.game, "Delver of Secrets", B);
    pickTargets(other.a, delver);
    roll(other.game);
    expect(pt(other.game, delver)).toEqual({ power: 1, toughness: 1 });
    expect(subtypes(other.game, delver)).toEqual(["Human", "Wizard"]);
  });
});

describe("Esper", () => {
  it("makes every player's artifact spells cost {1} less, and no others", () => {
    const { game } = table({ planarDeck: ["Esper", "Tazeem"] });
    const ring = toHand(game, "Sol Ring");
    cast(game, ring);
    expect(zone(game, ring)).toBe("battlefield");
    lands(game, "Forest", 1);
    const bears = toHand(game, "Grizzly Bears");
    game.state.objects[ring].tapped = true;
    expect(game.canDispatch({ type: "cast-spell", player: A, card: bears, targets: [] })).not.toBeNull();
    // Bob's {3} artifact creature with flash, for two on alice's turn.
    lands(game, "Wastes", 2, B);
    const myr = toHand(game, "Shimmer Myr", B);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, myr, { player: B });
    expect(zone(game, myr)).toBe("battlefield");
  });

  it("chaos: your white, blue and black creatures become artifacts, then each artifact creature gains the three", () => {
    const { game } = tableRolling("chaos", ["Esper", "Tazeem"]);
    const white = spawn(game, "Savannah Lions");
    const black = spawn(game, "Typhoid Rats");
    const green = spawn(game, "Grizzly Bears");
    const wall = spawn(game, "Steel Wall");
    const theirs = spawn(game, "Air Elemental", B);
    roll(game);
    const has = (id: ObjectId): boolean[] => [
      types(game, id).includes("artifact"),
      ...(["vigilance", "menace", "lifelink"] as const).map((k) => keywords(game, id).has(k)),
    ];
    expect(has(white)).toEqual([true, true, true, true]);
    expect(has(black)).toEqual([true, true, true, true]);
    expect(types(game, white)).toContain("creature");
    // Colorless, but an artifact creature already.
    expect(has(wall)).toEqual([true, true, true, true]);
    expect(has(green)).toEqual([false, false, false, false]);
    expect(has(theirs)).toEqual([false, false, false, false]);
    nextTurn(game);
    expect(has(white)).toEqual([false, false, false, false]);
    expect(has(wall)).toEqual([true, false, false, false]);
  });
});

describe("Nyx", () => {
  it("makes nontoken creatures enchantments too, so one of yours entering gains you 1 life", () => {
    const { game } = table({ planarDeck: ["Nyx", "Tazeem"] });
    const bear = enter(game, "Grizzly Bears");
    expect([...types(game, bear)].sort()).toEqual(["creature", "enchantment"]);
    expect(life(game, A)).toBe(21);
    // Not a token, nor an opponent's; any enchantment, though.
    game.debugApplyEffect(A, { kind: "create-token", token: "Soldier Token", count: 1 }, []);
    settle(game);
    const theirs = enter(game, "Grizzly Bears", B);
    expect(types(game, theirs)).toContain("enchantment");
    expect([life(game, A), life(game, B)]).toEqual([21, 20]);
    enter(game, "Glorious Anthem");
    expect(life(game, A)).toBe(22);
    leave(game);
    expect(types(game, bear)).toEqual(["creature"]);
  });

  it("chaos: mana of the color you choose, as much as your devotion to it", () => {
    const pool = (game: Game) => poolCounts(game.state.players[A].manaPool);
    const { game, a } = tableRolling("chaos", ["Nyx", "Tazeem"]);
    spawn(game, "Leonin Skyhunter");
    spawn(game, "Savannah Lions");
    spawn(game, "Goblin Piker");
    spawn(game, "Savannah Lions", B);
    // White, blue, black, red, green.
    pickModes(a, 0);
    roll(game);
    expect(pool(game)).toMatchObject({ W: 3, R: 0 });

    const other = tableRolling("chaos", ["Nyx", "Tazeem"]);
    spawn(other.game, "Leonin Skyhunter");
    spawn(other.game, "Goblin Piker");
    pickModes(other.a, 3);
    roll(other.game);
    expect(pool(other.game)).toMatchObject({ W: 0, R: 1 });
  });
});

describe("Stensia", () => {
  it("puts a counter on each creature the first time it deals damage to a player, a double striker once", () => {
    const { game, a, b } = table({ planarDeck: ["Stensia", "Tazeem"] });
    const bear = spawn(game, "Grizzly Bears");
    const striker = spawn(game, "Hearthfire Hobgoblin");
    const blocked = spawn(game, "Hill Giant");
    const wall = spawn(game, "Steel Wall", B);
    b.declareBlockersFn = () => [{ blocker: wall, attacker: blocked }];
    attack(game, a, [bear, striker, blocked]);
    // The striker's second hit is a 3/3's.
    expect(life(game, B)).toBe(20 - 2 - 2 - 3);
    expect([bear, striker, blocked, wall].map((id) => counters(game, id))).toEqual([1, 1, 0, 0]);
    // Each turn has its first time.
    toStep(game, "precombat-main");
    b.declareBlockersFn = () => [];
    attack(game, a, [bear]);
    expect(counters(game, bear)).toBe(2);
  });

  it("is one time for every player dealt damage at once, and damage to a creature is none", () => {
    const { game } = table({ planarDeck: ["Stensia", "Tazeem"], players: 3 });
    lands(game, "Swamp", 2);
    const wumpus = spawn(game, "Thrashing Wumpus");
    const pinger = spawn(game, "Prodigal Sorcerer");
    const dreadmaw = spawn(game, "Colossal Dreadmaw", B);
    activate(game, pinger, 0, { targets: [ref(dreadmaw)] });
    expect(counters(game, pinger)).toBe(0);
    game.debugApplyEffect(A, { kind: "untap", target: 0 }, [ref(pinger)]);
    putCounters(game, pinger, "+1/+1", 3);
    activate(game, wumpus);
    expect([life(game, A), life(game, B), life(game, C)]).toEqual([19, 19, 19]);
    expect(counters(game, wumpus)).toBe(1);
    activate(game, wumpus);
    expect(life(game, C)).toBe(18);
    expect(counters(game, wumpus)).toBe(1);
    activate(game, pinger, 0, { targets: [ref(B)] });
    expect(counters(game, pinger)).toBe(4);
  });

  it("counts what it did earlier this turn, before Stensia was face up, but not as a noncreature", () => {
    const { game, a } = table({ planarDeck: ["Tazeem", "Stensia"] });
    lands(game, "Mountain", 3);
    const pinger = spawn(game, "Prodigal Sorcerer");
    const gorge = spawn(game, "Shivan Gorge");
    activate(game, pinger, 0, { targets: [ref(B)] });
    activate(game, gorge, 1);
    expect(life(game, B)).toBe(18);
    leave(game);
    for (const id of [pinger, gorge]) game.debugApplyEffect(A, { kind: "untap", target: 0 }, [ref(id)]);
    game.debugApplyEffect(
      A,
      { kind: "become", target: 0, addTypes: ["creature"], power: 2, toughness: 2, duration: "end-of-turn" },
      [ref(gorge)],
    );
    activate(game, pinger, 0, { targets: [ref(B)] });
    attack(game, a, [gorge]);
    expect(life(game, B)).toBe(15);
    expect([pinger, gorge].map((id) => counters(game, id))).toEqual([0, 1]);
  });

  it("gives each token of a stack its own, once a turn", () => {
    const { game, a } = table({ planarDeck: ["Stensia", "Tazeem"], life: 100 });
    game.debugApplyEffect(A, { kind: "create-token", token: "Soldier Token", count: 20 }, []);
    settle(game);
    const [stack] = named(game, "Soldier Token", A);
    expect(game.state.objects[stack].stackCount).toBe(20);
    game.state.objects[stack].summoningSick = false;
    const soldiers = (): readonly number[] =>
      named(game, "Soldier Token", A)
        .flatMap((id) => Array<number>(game.state.objects[id].stackCount ?? 1).fill(counters(game, id)))
        .sort();
    a.declareAttackersFn = () => [{ attacker: stack, defender: B, count: 3 }];
    toStep(game, "postcombat-main");
    expect(life(game, B)).toBe(97);
    expect(soldiers()).toEqual([...Array<number>(17).fill(0), 1, 1, 1]);
    // The same three again in another combat: their first time was before.
    const three = named(game, "Soldier Token", A).filter((id) => counters(game, id) === 1);
    game.debugApplyEffect(A, { kind: "untap-all", filter: { type: "creature" } });
    game.debugApplyEffect(A, { kind: "additional-combat", afterThisPhase: true });
    a.declareAttackersFn = () => three.map((attacker) => ({ attacker, defender: B }));
    game.advanceUntil((s) => s.turn.step === "end-combat");
    expect(game.state.turn.combatPhases).toBe(2);
    expect(life(game, B)).toBe(97 - 6);
    settle(game);
    expect(soldiers()).toEqual([...Array<number>(17).fill(0), 1, 1, 1]);
  });

  it("chaos: your creatures there each gain the ping until end of turn", () => {
    const { game } = tableRolling("chaos", ["Stensia", "Tazeem"]);
    const bear = spawn(game, "Grizzly Bears");
    const sick = spawn(game, "Hill Giant", A, { sick: true });
    const theirs = spawn(game, "Grizzly Bears", B);
    const jace = enter(game, "Jace, the Mind Sculptor", B);
    roll(game);
    const late = spawn(game, "Goblin Piker");
    const can = (id: ObjectId, target: PlayerId | ObjectId = B): boolean =>
      game.canDispatch({ type: "activate-ability", player: A, source: id, abilityIndex: 0, targets: [ref(target)] }) === null;
    expect([bear, sick, theirs, late].map((id) => can(id))).toEqual([true, false, false, false]);
    expect(can(bear, jace)).toBe(true);
    expect(can(bear, theirs)).toBe(false);
    activate(game, bear, 0, { targets: [ref(B)] });
    expect(life(game, B)).toBe(19);
    // The first time it dealt a player damage this turn.
    expect(counters(game, bear)).toBe(1);
    toStep(game, "precombat-main");
    expect(can(bear)).toBe(false);
  });
});

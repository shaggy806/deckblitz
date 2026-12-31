/**
 * Faults a check of the most played cards found in what an ability reads of a
 * player who has left the game (rule 800.4i), of a card that has moved (608.2h,
 * 400.7), and of copies of odd permanents (707.2).
 */
import { describe, expect, it } from "vitest";

import * as abilities from "../abilities.js";
import { BUILTIN_CARDS } from "../cards/generated.js";
import type { CastVia } from "../actions.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { viewFor } from "../view.js";
import {
  A,
  activate,
  B,
  C,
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
  types,
  zone,
} from "./harness.js";

type Table = ReturnType<typeof table>;

/** `attacker` (alice's) hits bob, who is at `bobLife`, and what it triggered resolves. */
const hitBob = ({ game, a }: Table, attacker: ObjectId, bobLife: number): void => {
  game.state.players[B].life = bobLife;
  a.declareAttackersFn = () => [{ attacker, defender: B }];
  toStep(game, "postcombat-main");
  expect(game.state.players[B].hasLost).toBe(bobLife < 10);
};

/** `player` loses the game to an effect, and leaves it (rule 104.5). */
const loses = (game: Game, player: typeof B): void => {
  game.debugApplyEffect(player, { kind: "lose-life", amount: 99 });
  checkStateBased(game);
  settle(game);
  expect(game.state.players[player].hasLost).toBe(true);
};

// "If an effect requires information about a specific player, the effect uses the current information about that player if
// they are still in the game; otherwise, the effect uses the last known information about that player before they left."
describe("'that player' who has left the game is read as they last were (rule 800.4i)", () => {
  it("Battle Angels of Tyr: the most cards in hand, the most lands", () => {
    const hit = (bobLife: number): number[] => {
      const t = table({ players: 3 });
      const { game, a } = t;
      const angels = spawn(game, "Battle Angels of Tyr");
      for (let i = 0; i < 5; i += 1) toHand(game, "Wastes", B);
      lands(game, "Wastes", 5, B);
      const before = hand(game).length;
      pickModes(a); // no myriad copy
      hitBob(t, angels, bobLife);
      return [hand(game).length - before, tokensNamed(game, "Treasure Token", A)];
    };
    expect(hit(30)).toEqual([1, 1]);
    expect(hit(4)).toEqual([1, 1]);
  });

  it("Battle Angels of Tyr: a land they had taken from another player counts, one another player had of theirs doesn't", () => {
    const treasures = (theirs: 3 | 4): number => {
      const t = table({ players: 3 });
      const { game, a } = t;
      const angels = spawn(game, "Battle Angels of Tyr");
      // Bob has two lands and Carol's third; Carol has the two she has left, and one of his if `theirs` is 4.
      const [bobs] = [lands(game, "Wastes", theirs, B), lands(game, "Wastes", 2, C)];
      const [stolen] = lands(game, "Wastes", 1, C);
      game.debugApplyEffect(B, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(stolen)]);
      if (theirs === 4) for (const id of bobs.slice(0, 2)) game.debugApplyEffect(C, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(id)]);
      pickModes(a);
      hitBob(t, angels, 4);
      return tokensNamed(game, "Treasure Token", A);
    };
    expect(treasures(3)).toBe(1); // 4 lands to Carol's 2
    expect(treasures(4)).toBe(0); // 3 to 4
  });

  it("Vexing Radgull proliferates when the player it put out had rad counters", () => {
    for (const bobLife of [30, 1]) {
      const t = table({ players: 3 });
      const { game, a } = t;
      const gull = spawn(game, "Vexing Radgull");
      const bears = spawn(game, "Grizzly Bears");
      game.state.objects[bears].counters["+1/+1"] = 1;
      game.state.players[B].counters.rad = 1;
      a.chooseProliferateFn = () => [ref(bears)];
      hitBob(t, gull, bobLife);
      expect(counters(game, bears), `from ${bobLife} life`).toBe(2);
    }
  });

  it("Cavern-Hoard Dragon, Hoard Hauler, Planet Killer and Emissary of Hope count what they controlled", () => {
    for (const bobLife of [40, 1]) {
      const gained = (name: string, count: (game: Game, id: ObjectId) => number): number => {
        const t = table({ players: 3 });
        const { game } = t;
        for (const it of ["Sol Ring", "Mind Stone", "Thran Dynamo"]) spawn(game, it, B);
        lands(game, "Forest", 2, B);
        const attacker = spawn(game, name);
        if (name === "Hoard Hauler") {
          spawn(game, "Hill Giant");
          activate(game, attacker); // crew 3
        }
        hitBob(t, attacker, bobLife);
        return count(game, attacker);
      };
      const treasures = (game: Game): number => tokensNamed(game, "Treasure Token", A);
      expect(gained("Cavern-Hoard Dragon", treasures), `from ${bobLife}`).toBe(3);
      expect(gained("Hoard Hauler", treasures), `from ${bobLife}`).toBe(3);
      expect(gained("Planet Killer", (game, id) => counters(game, id)), `from ${bobLife}`).toBe(2);
      expect(gained("Emissary of Hope", (game) => life(game)), `from ${bobLife}`).toBe(23);
    }
  });

  it("Asylum Visitor: 'if that player has no cards in hand', asked again once they have left in their upkeep", () => {
    for (const leaves of [false, true]) {
      const { game } = table({ players: 3, openingHandSize: 0 });
      spawn(game, "Asylum Visitor");
      game.advanceUntil((s) => s.turn.number === 2 && s.turn.step === "upkeep" && s.zones.shared.stack.length === 1);
      const before = hand(game).length;
      if (leaves) game.concede(B);
      settle(game);
      expect([hand(game).length - before, life(game)], leaves ? "having left" : "in the game").toEqual([1, 19]);
    }
  });
});

// "If an effect requires information from the game about actions players have taken, the effect can find actions that were
// taken by a player who has left the game."
describe("what a player did before they left the game stays done (rule 800.4i)", () => {
  // Teysa, Opulent Oligarch's ruling says it of "each opponent who lost life this turn", Tymna's of combat damage dealt.
  it("Smuggler's Share: an opponent who drew two cards and had two lands enter", () => {
    const share = (bobLoses: boolean): [number, number] => {
      const { game } = table({ players: 3 });
      spawn(game, "Smuggler's Share");
      game.debugApplyEffect(B, { kind: "draw", amount: 2 });
      enter(game, "Forest", B);
      enter(game, "Forest", B);
      if (bobLoses) loses(game, B);
      const before = hand(game).length;
      toStep(game, "end");
      settle(game);
      return [hand(game).length - before, tokensNamed(game, "Treasure Token", A)];
    };
    expect(share(false)).toEqual([1, 1]);
    expect(share(true)).toEqual([1, 1]);
  });

  it("Estinien Varlineau draws for the opponent his damage has just put out", () => {
    for (const bobLife of [30, 1]) {
      const t = table({ players: 3 });
      const estinien = spawn(t.game, "Estinien Varlineau");
      const before = hand(t.game).length;
      hitBob(t, estinien, bobLife);
      settle(t.game);
      expect([hand(t.game).length - before, life(t.game)], `from ${bobLife} life`).toEqual([1, 19]);
    }
  });

  it("Azula, Ruthless Firebender counts a player who discarded and has left", () => {
    const { game, a } = table({ players: 3 });
    const azula = spawn(game, "Azula, Ruthless Firebender");
    game.debugApplyEffect(B, { kind: "discard", target: "you", amount: 1, random: true });
    loses(game, B);
    pickModes(a); // she discards nothing herself
    a.declareAttackersFn = () => [{ attacker: azula, defender: C }];
    toStep(game, "postcombat-main");
    expect(game.state.players[A].counters.experience).toBe(1);
  });

  it("Ashen-Skin Zubera counts the Zubera that died under them", () => {
    const { game, a } = table({ players: 3 });
    pickTargets(a, C);
    const mine = spawn(game, "Ashen-Skin Zubera");
    destroy(game, spawn(game, "Floating-Dream Zubera", B));
    loses(game, B);
    const before = hand(game, C).length;
    destroy(game, mine);
    expect(before - hand(game, C).length).toBe(2);
  });

  // Its own ruling, against the ones above: "Opponents who have left the game will not be counted when determining how many
  // opponents have been dealt damage this turn."
  it("Gnoll War Band alone costs no less for one who has left", () => {
    const { game } = table({ players: 3 });
    lands(game, "Mountain", 5); // {5}{R}
    const band = toHand(game, "Gnoll War Band");
    const castable = (): boolean => game.canDispatch({ type: "cast-spell", player: A, card: band, targets: [] }) === null;
    expect(castable()).toBe(false);
    game.debugApplyEffect(A, { kind: "damage", amount: 1, target: 0 }, [ref(B)]);
    settle(game);
    expect(castable()).toBe(true);
    loses(game, B);
    expect(castable()).toBe(false);
  });

  it("Ravenous Trap is free once an opponent had three cards put into their graveyard, though they have left", () => {
    const { game } = table({ players: 3 });
    const trap = toHand(game, "Ravenous Trap");
    const free = (): boolean => game.canDispatch({ type: "cast-spell", player: A, card: trap, targets: [ref(C)], altCost: true }) === null;
    expect(free()).toBe(false);
    lands(game, "Island", 1);
    cast(game, toHand(game, "Tome Scour"), { targets: [ref(B)] });
    expect(free()).toBe(true);
    loses(game, B);
    expect(free()).toBe(true);
  });
});

// "If an object requires a player who has left the game to pay a cost or choose whether to pay a cost, that cost is not
// paid" (800.4f); any other choice another player makes (800.4g).
describe("what 'that player' may do, once they have left the game", () => {
  it("Charismatic Conqueror: they don't tap the permanent, so the Vampire comes", () => {
    const vampires = (how: "the Bears die" | "bob leaves"): number => {
      const { game, b, c } = table({ players: 3 });
      spawn(game, "Charismatic Conqueror");
      pickModes(b, 0); // he would tap it
      pickModes(c, 0);
      const bears = enter(game, "Grizzly Bears", B, { settle: false });
      expect(game.state.zones.shared.stack).toHaveLength(1);
      if (how === "bob leaves") game.concede(B);
      else game.debugApplyEffect(A, { kind: "destroy", target: 0 }, [ref(bears)]);
      settle(game);
      return tokensNamed(game, "Lifelink Vampire Token", A);
    };
    expect(vampires("the Bears die")).toBe(1); // its ruling
    expect(vampires("bob leaves")).toBe(1);
  });

  it("Smothering Tithe: they don't pay, and nobody else is asked to", () => {
    const { game, c } = table({ players: 3 });
    spawn(game, "Smothering Tithe");
    lands(game, "Wastes", 2, C);
    let asked = 0;
    c.chooseModesFn = () => {
      asked += 1;
      return [0];
    };
    game.debugApplyEffect(B, { kind: "draw", amount: 1 });
    checkStateBased(game);
    expect(game.state.zones.shared.stack).toHaveLength(1);
    game.concede(B);
    settle(game);
    expect([asked, tokensNamed(game, "Treasure Token", A)]).toEqual([0, 1]);
  });

  it("Overburden: 'that player returns a land they control' takes none of another player's", () => {
    const { game } = table({ players: 3 });
    spawn(game, "Overburden");
    lands(game, "Wastes", 2, C);
    lands(game, "Wastes", 2);
    enter(game, "Grizzly Bears", B, { settle: false });
    expect(game.state.zones.shared.stack).toHaveLength(1);
    game.concede(B);
    settle(game);
    expect([hand(game).length, hand(game, C).length]).toEqual([8, 7]);
  });
});

// Rule 608.2h: what an effect needs to know of an object that has left, it takes from how the object last was.
describe("what an Aura or Equipment was on, once it has left", () => {
  /** `aura` goes on alice's Sol Ring; in her upkeep, with its ability waiting, `respond` happens. How many Rings she has then. */
  const rings = (aura: string, respond: (game: Game, ring: ObjectId, aura: ObjectId) => void): number => {
    const { game } = table();
    const ring = spawn(game, "Sol Ring");
    const enchanting = spawn(game, aura);
    game.debugApplyEffect(A, { kind: "attach", attachment: 0, target: 1 }, [ref(enchanting), ref(ring)]);
    expect(game.state.objects[enchanting].attachedTo).toBe(ring);
    toStep(game, "upkeep");
    expect(game.state.zones.shared.stack).toHaveLength(1);
    respond(game, ring, enchanting);
    checkStateBased(game);
    settle(game);
    return game.battlefield.filter((id) => game.state.objects[id].copyOf === "Sol Ring" || game.state.objects[id].cardName === "Sol Ring").length;
  };

  it("Mechanized Production copies nothing once the artifact has left first, and the Aura after it (its ruling)", () => {
    const destroyed = (what: "ring" | "aura" | "both") => (game: Game, ring: ObjectId, aura: ObjectId) => {
      if (what !== "aura") game.debugApplyEffect(B, { kind: "destroy", target: 0 }, [ref(ring)]);
      if (what === "both") game.debugApplyEffect(B, { kind: "destroy", target: 0 }, [ref(aura)]);
      if (what === "aura") game.debugApplyEffect(B, { kind: "destroy", target: 0 }, [ref(aura)]);
    };
    expect(rings("Mechanized Production", () => {})).toBe(2);
    expect(rings("Mechanized Production", destroyed("aura"))).toBe(2); // the Ring there still, and its copy
    expect(rings("Mechanized Production", destroyed("ring"))).toBe(0);
  });

  it("both gone at once, the token is a copy of the artifact as it was", () => {
    expect(
      rings("Mechanized Production", (game) => game.debugApplyEffect(B, { kind: "destroy-all", filter: { typesAnyOf: ["artifact", "enchantment"] } })),
    ).toBe(1);
  });
});

// "A token that's phased out, or that's in a zone other than the battlefield, ceases to exist" as state-based actions are
// next checked (rules 111.7, 704.5d): put into a library, it has left the battlefield.
describe("tokens put into a library with the creature cards", () => {
  it("Terminus puts all of them there, one by one or in a stack: Nadier's Nightblade drains for each", () => {
    for (const soldiers of [2, 9]) {
      const { game } = table();
      spawn(game, "Nadier's Nightblade");
      const bears = spawn(game, "Grizzly Bears", B);
      game.debugApplyEffect(A, { kind: "create-token", token: "Soldier Token", count: soldiers });
      settle(game);
      lands(game, "Plains", 6);
      cast(game, toHand(game, "Terminus"));
      expect([zone(game, bears), tokensNamed(game, "Soldier Token")]).toEqual(["library", 0]);
      expect([life(game), life(game, B)], `${soldiers} Soldiers`).toEqual([20 + soldiers, 20 - soldiers]);
    }
  });

  it("Aetherspouts puts the attacking tokens there, their owner choosing nothing for them", () => {
    const { game, b } = table();
    lands(game, "Island", 5);
    nextTurn(game);
    spawn(game, "Nadier's Nightblade", B);
    const bears = spawn(game, "Grizzly Bears", B);
    game.debugApplyEffect(B, { kind: "create-token", token: "Soldier Token", count: 2 });
    settle(game);
    const soldiers = named(game, "Soldier Token", B);
    for (const id of soldiers) game.state.objects[id].summoningSick = false;
    b.declareAttackersFn = () => [bears, ...soldiers].map((attacker) => ({ attacker, defender: A }));
    game.advanceUntil((s) => s.turn.step === "declare-attackers" && s.priority.holder === A);
    const offered = pickPermanents(b);
    cast(game, toHand(game, "Aetherspouts"));
    expect(offered.offered).toEqual([bears]);
    expect([zone(game, bears), tokensNamed(game, "Soldier Token")]).toEqual(["library", 0]);
    expect([life(game), life(game, B)]).toEqual([18, 22]);
  });
});

// "An object that moves from one zone to another becomes a new object with no memory of, or relation to, its previous
// existence" (rule 400.7): one that left and came back is another creature to the ability of the first.
it("Selvala, Heart of the Wilds: the creature blinked in response is another one, with no less power", () => {
  const draws = (respond: (game: Game, giant: ObjectId) => void): number => {
    const { game, b } = table();
    spawn(game, "Selvala, Heart of the Wilds");
    pickModes(b, 0);
    const before = hand(game, B).length;
    const giant = enter(game, "Hill Giant", B, { settle: false });
    respond(game, giant);
    settle(game);
    return hand(game, B).length - before;
  };
  expect(draws(() => {})).toBe(1);
  expect(draws((game) => void spawn(game, "Hill Giant"))).toBe(0); // a tie (its ruling)
  // The Giant that came back draws for its own entry; the one before finds a 3/3 there.
  expect(draws((game, giant) => game.debugApplyEffect(B, { kind: "flicker", target: 0 }, [ref(giant)]))).toBe(1);
  // Destroyed instead, it's read as it last was, and nothing there matches it.
  expect(draws((game, giant) => game.debugApplyEffect(A, { kind: "destroy", target: 0 }, [ref(giant)]))).toBe(1);
});

// "The defending player it's referring to is the player that creature is attacking … If that creature is no longer
// attacking, … the player that creature was attacking before it was removed from combat" (rule 508.5).
describe("the defending player is whoever the attacker attacks as the ability resolves (rule 508.5)", () => {
  /** Alice's `attacker` attacks bob; with its trigger on the stack bob's Misleading Signpost may send it on to carol. */
  const attackSentOn = (attacker: string, sentOn: boolean, setUp: (game: Game) => void, after?: (game: Game, attacker: ObjectId) => void): Game => {
    const { game, a, b } = table({ players: 3 });
    setUp(game);
    const id = spawn(game, attacker);
    lands(game, "Island", 3, B);
    const signpost = toHand(game, "Misleading Signpost", B);
    a.declareAttackersFn = () => [{ attacker: id, defender: B }];
    b.chooseTargetsFn = () => [ref(id)];
    b.chooseAttackTargetsFn = (_view, creatures) => creatures.map((c) => ({ object: c.object, target: C }));
    game.advanceUntil((s) => s.turn.step === "declare-attackers" && s.zones.shared.stack.length === 1 && s.priority.holder === B);
    const triggered = game.state.zones.shared.stack[0];
    if (sentOn) {
      cast(game, signpost, { player: B, settle: false });
      game.advanceUntil((s) => s.zones.shared.stack.length === 1 && s.zones.shared.stack[0] === triggered && s.awaiting === null);
    }
    after?.(game, id);
    settle(game);
    return game;
  };
  const landsLeft = (game: Game): number[] => [B, C].map((p) => named(game, "Forest", p).length + named(game, "Island", p).length);
  const forests = (game: Game): void => {
    lands(game, "Forest", 3, B);
    lands(game, "Forest", 3, C);
  };

  it("Kazuul, Tyrant of the Cliffs: 'if you're the defending player', asked again", () => {
    const ogres = (sentOn: boolean): number =>
      tokensNamed(attackSentOn("Grizzly Bears", sentOn, (game) => spawn(game, "Kazuul, Tyrant of the Cliffs", B)), "Ogre Token", B);
    expect(ogres(false)).toBe(1);
    expect(ogres(true)).toBe(0);
  });

  it("Ulamog's Crusher: annihilator has the player it was sent on to sacrifice", () => {
    expect(landsLeft(attackSentOn("Ulamog's Crusher", false, forests))).toEqual([4, 3]);
    expect(landsLeft(attackSentOn("Ulamog's Crusher", true, forests))).toEqual([6, 1]);
  });

  it("the same once the attacker is gone: whom it attacked last", () => {
    const dies = (game: Game, id: ObjectId): void => game.debugApplyEffect(B, { kind: "destroy", target: 0 }, [ref(id)]);
    expect(landsLeft(attackSentOn("Ulamog's Crusher", false, forests, dies))).toEqual([4, 3]);
    expect(landsLeft(attackSentOn("Ulamog's Crusher", true, forests, dies))).toEqual([6, 1]);
  });

  it("'that player' of an event that names one stays: Calculating Lich", () => {
    const game = attackSentOn("Grizzly Bears", true, (g) => spawn(g, "Calculating Lich"));
    expect([life(game, B), life(game, C)]).toEqual([19, 20]);
  });

  // The one word, `"trigger-player"`, says both; which of them it means is read off the trigger.
  it("every card that says one or the other is told apart", () => {
    const wrong: string[] = [];
    let defending = 0;
    let that = 0;
    const walk = (value: unknown, name: string): void => {
      if (value === null || typeof value !== "object") return;
      const ability = value as Partial<abilities.TriggeredAbility>;
      if (ability.trigger !== undefined && (ability.trigger.on === "attacks" || ability.trigger.on === "attacks-alone")) {
        const { effect, condition, targets, text = "" } = ability;
        if (JSON.stringify({ effect, condition, targets }).includes('"trigger-player"') || "youDefend" in ability.trigger) {
          const says = /defending player|annihilator/i.test(text);
          if (says) defending += 1;
          else that += 1;
          if (abilities.meansDefendingPlayer(ability) !== says) wrong.push(`${name}: ${text}`);
        }
      }
      for (const inner of Object.values(value)) walk(inner, name);
    };
    for (const def of BUILTIN_CARDS) walk(def, def.name);
    expect(wrong.join("\n")).toBe("");
    expect(defending).toBeGreaterThan(80);
    expect(that).toBeGreaterThan(5);
  });
});

// A token put into a graveyard is there until state-based actions are next checked (rules 111.7, 704.5d), and "from anywhere"
// takes no card to be true of it: "When Kozilek is put into a graveyard from anywhere, its owner shuffles their graveyard …".
describe("'when this is put into a graveyard from anywhere' of a token copy", () => {
  for (const titan of ["Kozilek, Butcher of Truth", "Ulamog, the Infinite Gyre", "Emrakul, the Aeons Torn"]) {
    it(`${titan}: the token's shuffles its owner's graveyard as the card's does`, () => {
      const left = (which: "card" | "token", how: (game: Game, id: ObjectId) => void): number => {
        const { game } = table();
        const card = spawn(game, titan);
        game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 1, exceptions: { removeSupertypes: ["legendary"] } }, [ref(card)]);
        settle(game);
        const token = game.battlefield.find((id) => game.state.objects[id].isToken);
        expect(token).toBeDefined();
        toGraveyard(game, "Shock");
        how(game, which === "card" ? card : token!);
        checkStateBased(game);
        settle(game);
        return graveyard(game).length;
      };
      const sacrificed = (game: Game, id: ObjectId): void => game.debugApplyEffect(A, { kind: "sacrifice-target", target: 0 }, [ref(id)]);
      expect(left("card", sacrificed)).toBe(0);
      expect(left("token", sacrificed)).toBe(0);
      // In exile it's in no graveyard.
      expect(left("token", (game, id) => game.debugApplyEffect(A, { kind: "exile", target: 0 }, [ref(id)]))).toBe(1);
    });
  }

  it("a token is no card: 'whenever a card is put into your graveyard' doesn't hear it", () => {
    const { game } = table();
    const kozilek = spawn(game, "Kozilek, Butcher of Truth");
    const crusher = spawn(game, "Countryside Crusher"); // a +1/+1 counter for each land card put there
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 1, exceptions: { removeSupertypes: ["legendary"], addTypes: ["land"] } }, [ref(kozilek)]);
    settle(game);
    destroy(game, game.battlefield.find((id) => game.state.objects[id].isToken)!);
    expect(counters(game, crusher)).toBe(0);
    destroy(game, spawn(game, "Forest"));
    expect(counters(game, crusher)).toBe(1);
  });
});

// "To determine which replacement effects apply and how they apply, check the characteristics of the permanent as it would
// exist on the battlefield" (rule 614.12): the face it enters with up, and what the effect putting it there says it is.
describe("a card returned as no creature isn't one entering, for Gather Specimens", () => {
  const underSpecimens = (name: string, returns: (game: Game, id: ObjectId) => void): string => {
    const { game, a } = table();
    pickTargets(a, B);
    const card = spawn(game, name);
    lands(game, "Island", 6, B);
    game.advanceUntil((s) => s.priority.holder === B);
    cast(game, toHand(game, "Gather Specimens", B), { player: B });
    returns(game, card);
    checkStateBased(game);
    settle(game);
    return `${zone(game, card)}, ${types(game, card).join(" ")}, ${controller(game, card)}`;
  };

  it("Urabrask, returned as The Great Work", () => {
    const back = (transformed: boolean) => (game: Game, id: ObjectId) =>
      game.debugApplyEffect(A, { kind: "flicker", target: 0, ...(transformed ? { transformed: true } : {}) }, [ref(id)]);
    expect(underSpecimens("Urabrask", back(true))).toBe(`battlefield, enchantment, ${A}`);
    expect(underSpecimens("Urabrask", back(false))).toBe(`battlefield, creature, ${B}`);
  });

  it("Enduring Tenacity, returned as an enchantment", () => {
    expect(underSpecimens("Enduring Tenacity", (game, id) => game.debugApplyEffect(B, { kind: "destroy", target: 0 }, [ref(id)]))).toBe(
      `battlefield, enchantment, ${A}`,
    );
  });
});

// "A copy of a spell or ability copies both the characteristics of the spell or ability and all decisions made for it,
// including … additional or alternative costs" (rule 707.10); what those costs turn on is there for the permanent the copy
// becomes (608.3g and Lithoform Engine's ruling: "as though those same costs were paid for the copy").
describe("the copy of a permanent spell cast for an alternative cost had it paid too", () => {
  /** Alice copies the artifact or creature spells she casts; `name` is cast `via` its cost, and the token found. */
  const copied = (name: string, via: CastVia, land: string) => {
    const { game } = table({ players: 3 });
    spawn(game, "Jin-Gitaxias, Progress Tyrant");
    spawn(game, "Biotransference"); // her creature spells are artifacts
    lands(game, land, 4);
    const card = toHand(game, name);
    cast(game, card, { via });
    const [token] = named(game, name).filter((id) => game.state.objects[id].isToken);
    expect(token, name).toBeDefined();
    return { game, card, token };
  };

  it("warp: Bygone Colossus and its copy are both exiled at the next end step", () => {
    const { game, card, token } = copied("Bygone Colossus", "warp", "Island");
    nextTurn(game);
    expect(zone(game, card)).toBe("exile");
    expect(game.battlefield).not.toContain(token);
  });

  it("dash: Mardu Scout's copy has haste, and is gone at the next end step", () => {
    const { game, card, token } = copied("Mardu Scout", "dash", "Mountain");
    expect([keywords(game, card).has("haste"), keywords(game, token).has("haste")]).toEqual([true, true]);
    nextTurn(game);
    expect(zone(game, card)).toBe("hand");
    expect(game.battlefield).not.toContain(token);
  });

  it("blitz: Mezzio Mugger's copy has haste and is sacrificed, each drawing a card", () => {
    const { game, token } = copied("Mezzio Mugger", "blitz", "Mountain");
    expect(keywords(game, token).has("haste")).toBe(true);
    const before = hand(game).length;
    toStep(game, "end");
    settle(game);
    expect(hand(game).length - before).toBe(2);
    expect(game.battlefield).not.toContain(token);
  });

  it("impending: Overlord of the Hauntwoods' copy enters with its time counters, and is no creature", () => {
    const { game, card, token } = copied("Overlord of the Hauntwoods", "impending", "Forest");
    expect([counters(game, card, "time"), counters(game, token, "time")]).toEqual([4, 4]);
    expect(types(game, token)).not.toContain("creature");
  });

  it("sneak: Foot Ninjas' copy enters tapped and attacking whom the card does", () => {
    const { game, a } = table({ players: 3 });
    spawn(game, "Jin-Gitaxias, Progress Tyrant");
    spawn(game, "Biotransference");
    lands(game, "Swamp", 4);
    const bears = spawn(game, "Grizzly Bears");
    const ninjas = toHand(game, "Foot Ninjas");
    a.declareAttackersFn = () => [{ attacker: bears, defender: C }];
    game.advanceUntil((s) => s.turn.step === "declare-blockers" && s.priority.holder === A);
    cast(game, ninjas, { via: "sneak", sneakReturn: bears });
    expect(named(game, "Foot Ninjas").map((id) => [game.state.objects[id].tapped, game.state.objects[id].attacking])).toEqual([
      [true, C],
      [true, C],
    ]);
  });

  it("a copy still isn't cast: Uro copied hasn't escaped", () => {
    const { game } = table();
    spawn(game, "Jin-Gitaxias, Progress Tyrant");
    spawn(game, "Biotransference");
    for (const land of ["Forest", "Island"]) lands(game, land, 4);
    const uro = toGraveyard(game, "Uro, Titan of Nature's Wrath");
    for (let i = 0; i < 5; i += 1) toGraveyard(game, "Shock");
    cast(game, uro, { via: "escape" });
    expect(zone(game, uro)).toBe("battlefield");
    expect(tokensNamed(game, "Uro, Titan of Nature's Wrath")).toBe(0);
    expect(life(game)).toBe(20 + 3 + 3 - 1); // each gained 3, and Biotransference took 1
  });
});

// "Uses the object's last known information" (rule 608.2h): of the spell an ability triggered on, whatever its card has been since.
describe("the spell an ability triggered on, its card cast again meanwhile", () => {
  /** Alice casts `first`, takes it back in response to what it triggered, and casts it again. */
  const again = (t: Table, card: ObjectId, first: Parameters<typeof cast>[2], second: Parameters<typeof cast>[2]): void => {
    const { game } = t;
    const back = toHand(game, "Unsubstantiate");
    cast(game, card, { ...first, settle: false });
    expect(game.state.zones.shared.stack).toHaveLength(2);
    cast(game, back, { targets: [ref(card)], settle: false });
    game.advanceUntil((s) => s.priority.holder === A && !s.zones.shared.stack.includes(back));
    expect(zone(game, card)).toBe("hand");
    cast(game, card, second);
  };

  it("Jin-Gitaxias, Progress Tyrant copies the first one, at its own target", () => {
    const t = table({ players: 3 });
    spawn(t.game, "Jin-Gitaxias, Progress Tyrant");
    lands(t.game, "Mountain", 4);
    lands(t.game, "Island", 3);
    again(t, toHand(t.game, "Lightning Bolt"), { targets: [ref(B)] }, { targets: [ref(C)] });
    expect([life(t.game, B), life(t.game, C)]).toEqual([17, 17]);
  });

  it("Shark Typhoon and Aetherflux Conduit read the mana value and the mana of the first one", () => {
    const t = table({ players: 3 });
    const { game } = t;
    spawn(game, "Shark Typhoon");
    lands(game, "Mountain", 8);
    lands(game, "Island", 2);
    again(t, toHand(game, "Volcanic Geyser"), { targets: [ref(B)], x: 3 }, { targets: [ref(B)], x: 1 });
    const sharks = game.battlefield.filter((id) => game.state.objects[id].isToken).map((id) => pt(game, id).power);
    expect(sharks.sort()).toEqual([2, 3, 5]); // Unsubstantiate's among them

    const u = table({ players: 3 });
    spawn(u.game, "Aetherflux Conduit");
    lands(u.game, "Mountain", 8);
    lands(u.game, "Island", 2);
    again(u, toHand(u.game, "Volcanic Geyser"), { targets: [ref(B)], x: 3 }, { targets: [ref(B)], x: 1 });
    expect(u.game.state.players[A].energy).toBe(5 + 3 + 2);
  });

  // Mana Drain: "At the beginning of your next main phase, add an amount of {C} equal to that spell's mana value."
  it("Mana Drain and Mana Sculpt give the mana of the spell they countered, flashed back since for less", () => {
    const drained = (counterspell: string): number => {
      const { game } = table();
      const play = toHand(game, "Devil's Play"); // {X}{R}, flashback {X}{R}{R}{R}
      lands(game, "Mountain", 8);
      lands(game, "Island", 3, B);
      spawn(game, "Voidmage Prodigy", B); // a Wizard, for Mana Sculpt
      cast(game, play, { x: 4, targets: [ref(B)], settle: false });
      game.advanceUntil((s) => s.priority.holder === B);
      cast(game, toHand(game, counterspell, B), { player: B, targets: [ref(play)] });
      expect(zone(game, play)).toBe("graveyard");
      cast(game, play, { via: "flashback", x: 0, targets: [ref(B)] });
      expect([zone(game, play), life(game, B)]).toEqual(["exile", 20]);
      game.advanceUntil((s) => s.turn.number === 2 && s.turn.step === "precombat-main" && s.zones.shared.stack.length === 0 && s.priority.holder === B);
      return game.state.players[B].manaPool.reduce((n, unit) => n + (unit.count ?? 1), 0);
    };
    expect(drained("Mana Drain")).toBe(5);
    expect(drained("Mana Sculpt")).toBe(5);
  });
});

// "The existence of each half of an object with a shared type line is part of that object's copiable values" (rule 709.5b);
// "if it's entering the battlefield and neither half was cast as a spell, it enters with neither unlocked designation" (709.5d).
describe("a copy of a Room has both its doors", () => {
  /** The doors alice is offered to unlock, as "<permanent's name for the test> <door>". */
  const offered = (game: Game, names: Readonly<Record<ObjectId, string>>): string[] =>
    game.legalActions(A).flatMap((o) => (o.kind === "unlock-door" ? [`${names[o.permanent] ?? o.permanent} ${o.door} ${o.cost}`] : [])).sort();
  /** What alice draws and loses in her end step: one card and 2 life for each Unholy Annex unlocked. */
  const endStep = (game: Game): [number, number] => {
    const [cards, before] = [hand(game).length, life(game)];
    toStep(game, "end");
    settle(game);
    return [hand(game).length - cards, before - life(game)];
  };
  const annex = "Unholy Annex // Ritual Chamber";
  /** Unholy Annex cast by alice, its door open. */
  const roomCast = (game: Game): ObjectId => {
    lands(game, "Swamp", 3);
    const room = toHand(game, annex);
    cast(game, room, { face: 1 });
    expect(game.state.objects[room].doors).toEqual({ left: true, right: false });
    return room;
  };

  it("Ondu Spiritdancer's token enters with both locked, and either may be unlocked", () => {
    const { game, a } = table();
    spawn(game, "Ondu Spiritdancer");
    pickModes(a, 0);
    const room = roomCast(game);
    const [token] = game.battlefield.filter((id) => game.state.objects[id].isToken);
    lands(game, "Swamp", 13);
    const names = { [room]: "card", [token]: "token" };
    expect(offered(game, names)).toEqual(["card right {3}{B}{B}", "token left {2}{B}", "token right {3}{B}{B}"]);
    expect(types(game, token)).toEqual(["enchantment"]);
    // Ritual Chamber: "When you unlock this door, create a 6/6 black Demon creature token with flying."
    game.dispatch({ type: "unlock-door", player: A, permanent: token, door: "right" });
    settle(game);
    expect(tokensNamed(game, "Demon Token")).toBe(1);
    expect(offered(game, names)).toEqual(["card right {3}{B}{B}", "token left {2}{B}"]);
    // The token's other half is locked still: the card's Annex alone draws, with a Demon there.
    expect(endStep(game)[0]).toBe(1);
  });

  it("Copy Enchantment enters as the Room, both doors locked, and unlocks them as its own", () => {
    const { game, a } = table();
    const room = roomCast(game);
    lands(game, "Island", 3);
    const copy = toHand(game, "Copy Enchantment");
    pickModes(a, 0);
    a.choosePermanentsFn = () => [room];
    cast(game, copy);
    expect(game.state.objects[copy].copyOf).toBe(annex);
    expect(offered(game, { [copy]: "copy", [room]: "card" })).toEqual([]);
    lands(game, "Swamp", 5);
    expect(offered(game, { [copy]: "copy", [room]: "card" })).toEqual(["card right {3}{B}{B}", "copy left {2}{B}", "copy right {3}{B}{B}"]);
    game.dispatch({ type: "unlock-door", player: A, permanent: copy, door: "left" });
    settle(game);
    expect(endStep(game)).toEqual([2, 4]);
    // Its player is shown both doors, as the card's.
    const seen = viewFor(game.state, game.registry, A).objects[copy];
    expect([seen?.copyOf, seen?.doors?.map((d) => `${d.name} ${d.unlocked}`)]).toEqual([annex, ["Unholy Annex true", "Ritual Chamber false"]]);
    // Back in a hand it's Copy Enchantment, with no doors.
    game.debugApplyEffect(A, { kind: "return-to-hand", target: 0 }, [ref(copy)]);
    expect([zone(game, copy), game.state.objects[copy].copyOf, game.state.objects[copy].doors]).toEqual(["hand", null, undefined]);
  });

  it("a copy of the copy, and of a Room destroyed since, has both halves too", () => {
    const { game } = table();
    const room = roomCast(game);
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 1 }, [ref(room)]);
    const [token] = game.battlefield.filter((id) => game.state.objects[id].isToken);
    lands(game, "Swamp", 3);
    game.dispatch({ type: "unlock-door", player: A, permanent: token, door: "left" });
    settle(game);
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 1 }, [ref(token)]);
    const second = game.battlefield.find((id) => game.state.objects[id].isToken && id !== token)!;
    lands(game, "Swamp", 5);
    expect(offered(game, { [room]: "card", [token]: "token", [second]: "second" })).toEqual([
      "card right {3}{B}{B}",
      "second left {2}{B}",
      "second right {3}{B}{B}",
      "token right {3}{B}{B}",
    ]);
  });

  // "The copy retains the choice of which door was cast but also retains the full characteristics of the spell … the token
  // it becomes will enter with the appropriate door unlocked" (the Rooms' ruling).
  it("the copy of a Room spell unlocks the door that was cast, and has the other", () => {
    for (const [face, open, shut] of [[1, "left", "right"], [2, "right", "left"]] as const) {
      const { game } = table();
      lands(game, "Swamp", 5);
      const room = toHand(game, annex);
      cast(game, room, { face, settle: false });
      game.debugApplyEffect(A, { kind: "copy-spell", target: 0 }, [ref(room)]);
      const [copy] = game.state.zones.shared.stack.filter((id) => game.state.objects[id].isCopy);
      settle(game);
      expect(game.state.objects[copy].doors).toEqual({ [open]: true, [shut]: false });
      // Ritual Chamber's door makes a Demon as it is unlocked, the copy's as the card's.
      expect(tokensNamed(game, "Demon Token")).toBe(face === 2 ? 2 : 0);
      lands(game, "Swamp", 5);
      expect(offered(game, { [room]: "card", [copy]: "copy" })).toHaveLength(2);
      expect(endStep(game)).toEqual(face === 1 ? [2, 4] : [0, 0]);
    }
  });

  it("Mirage Mirror is the Room until end of turn, and keeps the door it unlocked", () => {
    const { game } = table();
    const room = roomCast(game);
    const mirror = spawn(game, "Mirage Mirror");
    lands(game, "Swamp", 9);
    activate(game, mirror, 0, { targets: [ref(room)] });
    game.dispatch({ type: "unlock-door", player: A, permanent: mirror, door: "left" });
    settle(game);
    expect(endStep(game)).toEqual([2, 4]);
    nextTurn(game);
    expect([types(game, mirror), offered(game, {})]).toEqual([["artifact"], []]);
    toStep(game, "precombat-main");
    activate(game, mirror, 0, { targets: [ref(room)] });
    expect(offered(game, { [mirror]: "mirror", [room]: "card" })).not.toContain("mirror left {2}{B}");
    expect(endStep(game)).toEqual([2, 4]);
  });
});

describe("a card exiled until something leaves, whose owner has left the game", () => {
  // It left with them (rule 800.4a). Its "as this enters" choice was asked of
  // them all the same, and with nobody to answer the next pass threw: three of
  // 4,640 games stopped there (2026-12-29).
  const goesOn = (game: Game): void => {
    expect(game.state.awaiting).toBeNull();
    const turn = game.state.turn.number;
    nextTurn(game);
    expect(game.state.turn.number).toBeGreaterThan(turn);
  };

  it.each(["Realmwalker", "Mirrormade", "Throne of Eldraine", "Grizzly Bears"])("%s stays gone once the Banishing Light goes", (name) => {
    const { game } = table({ players: 3, life: 40, step: "postcombat-main" });
    spawn(game, "Sol Ring", A); // something for Mirrormade to copy
    const card = spawn(game, name, C);
    const light = enter(game, "Banishing Light");
    expect(zone(game, card)).toBe("exile");
    loses(game, C);

    destroy(game, light);
    settle(game);
    expect(zone(game, card)).toBe("exile");
    goesOn(game);
  });

  it("and once the player whose Light it was has lost too", () => {
    const { game } = table({ players: 4, life: 40, step: "postcombat-main" });
    const card = spawn(game, "Realmwalker", C);
    enter(game, "Banishing Light", B);
    expect(zone(game, card)).toBe("exile");
    loses(game, C);
    loses(game, B);
    expect(zone(game, card)).toBe("exile");
    goesOn(game);
  });

  it("comes back as ever while its owner is in the game", () => {
    const { game } = table({ players: 3, life: 40 });
    const card = spawn(game, "Grizzly Bears", C);
    const light = enter(game, "Banishing Light");
    loses(game, B);
    destroy(game, light);
    settle(game);
    expect(zone(game, card)).toBe("battlefield");
  });
});

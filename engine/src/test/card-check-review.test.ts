/**
 * What a second reading of the card check's repairs found: the same slip on the
 * cards beside those mended, and what a change reached that it shouldn't have.
 */
import { describe, expect, it } from "vitest";

import { echoedChoices } from "../actions.js";
import { BUILTIN_CARDS } from "../cards/generated.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, C, cast, hand, keywords, lands, life, pickTargets, pt, ref, settle, spawn, table, toGraveyard, toHand, toLibrary, toStep } from "./harness.js";

/** Every object inside `value`. */
function nodesOf(value: unknown): readonly Record<string, unknown>[] {
  if (value === null || typeof value !== "object") return [];
  const inside = Object.values(value).flatMap(nodesOf);
  return Array.isArray(value) ? inside : [value as Record<string, unknown>, ...inside];
}

// Rules 402.1 and 404.1: a hand and a graveyard are their owner's.
describe("“your hand” and “your graveyard” are your own", () => {
  /** Alice's Sen Triplets has her play from Bob's hand this turn, his Memnite in it; `set` lays out the rest. */
  const triplets = (set: (game: Game) => void): { readonly game: Game; readonly memnite: ObjectId } => {
    const { game, a } = table();
    spawn(game, "Sen Triplets");
    pickTargets(a, B);
    const memnite = toHand(game, "Memnite", B);
    set(game);
    toStep(game, "precombat-main", A);
    settle(game);
    return { game, memnite };
  };

  it("Alex Wilder: a creature cast from Bob's hand came from anywhere other than hers", () => {
    const { game, memnite } = triplets((g) => {
      spawn(g, "Alex Wilder, Runaway");
    });
    cast(game, memnite, { via: "other-hand" });
    expect([pt(game, memnite), keywords(game, memnite).has("haste")]).toEqual([{ power: 3, toughness: 1 }, true]);
    const own = toHand(game, "Memnite");
    cast(game, own);
    expect([pt(game, own), keywords(game, own).has("haste")]).toEqual([{ power: 1, toughness: 1 }, false]);
  });

  it("Surge of Brilliance and Impending Flux count it", () => {
    const surge = triplets((g) => {
      lands(g, "Island", 2);
    });
    cast(surge.game, surge.memnite, { via: "other-hand" });
    const before = hand(surge.game).length;
    cast(surge.game, toHand(surge.game, "Surge of Brilliance"));
    expect(hand(surge.game).length - before).toBe(1);

    const flux = triplets((g) => {
      lands(g, "Mountain", 3);
    });
    cast(flux.game, flux.memnite, { via: "other-hand" });
    cast(flux.game, toHand(flux.game, "Impending Flux"));
    expect(life(flux.game, B)).toBe(18);
  });

  it("The Twelfth Doctor gives it demonstrate", () => {
    const { game, memnite } = triplets((g) => {
      spawn(g, "The Twelfth Doctor");
    });
    const from = game.state.eventSeq;
    cast(game, memnite, { via: "other-hand" });
    expect(game.state.eventLog.some((e) => e.seq >= from && e.type === "ability-triggered" && e.source === memnite)).toBe(true);
  });

  it("no card lists the zones that aren't your hand", () => {
    const lists = BUILTIN_CARDS.filter((def) =>
      nodesOf(def).some(({ anyOf }) => Array.isArray(anyOf) && anyOf.filter((one: { castFrom?: unknown }) => typeof one.castFrom === "string").length > 2),
    );
    // "Counter target spell [that wasn't cast from its owner's hand]": whoever cast it.
    expect(lists.map((def) => def.name)).toEqual(["Wash Away"]);
  });

  it("Wash Away can counter a spell cast from outside the game, not one cast from its owner's hand", () => {
    /** Whether Bob's Wash Away, for {U}, may target the Memnite alice has just cast. */
    const stopped = (game: Game, memnite: ObjectId, how: object): boolean => {
      const wash = toHand(game, "Wash Away", B);
      lands(game, "Island", 1, B);
      cast(game, memnite, { ...how, settle: false });
      game.dispatch({ type: "pass-priority", player: A });
      return game.legalActions(B).some((o) => o.kind === "cast-spell" && o.card === wash && o.targetOptions[0].some((t) => t.kind === "object" && t.object === memnite));
    };
    const { game } = table({ sideboard: ["Memnite"] });
    lands(game, "Mountain", 3);
    cast(game, toHand(game, "Wish"));
    const outside = game.state.outside![A][0];
    const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === outside);
    expect(stopped(game, outside, offer?.kind === "cast-spell" && offer.via !== undefined ? { via: offer.via } : {})).toBe(true);
    const bobs = triplets(() => {});
    expect(stopped(bobs.game, bobs.memnite, { via: "other-hand" })).toBe(false);
  });

  it("Burning Vengeance: a spell cast from Bob's graveyard isn't cast from hers", () => {
    const dealt = (whose: PlayerId): number => {
      const { game, a } = table();
      spawn(game, "Burning Vengeance");
      lands(game, "Swamp", 4);
      lands(game, "Island", 4);
      pickTargets(a, B);
      const spell = toGraveyard(game, "Think Twice", whose);
      if (whose === A) cast(game, spell, { via: "flashback" });
      else {
        a.chooseCastNowFn = () => ({ type: "cast-spell", player: A, card: spell, targets: [], via: "effect", free: true });
        cast(game, toHand(game, "Memory Plunder"), { targets: [ref(spell)] });
      }
      expect(game.state.players[A].spellsCastThisTurnAs?.at(-1)?.id).toBe(spell);
      return 20 - life(game, B);
    };
    expect([dealt(A), dealt(B)]).toEqual([2, 0]);
  });

  it("Melek and Fblthp: nor is one cast from the top of Bob's library (Xanathar) cast from hers", () => {
    /** Alice's Xanathar has her play the top card of Bob's library this turn: `top`, cast with `beside` there. */
    const stolen = (top: string, beside: string): Game => {
      const { game, a } = table();
      spawn(game, "Xanathar, Guild Kingpin");
      spawn(game, beside);
      lands(game, "Island", 4);
      pickTargets(a, B);
      toStep(game, "upkeep", A);
      settle(game);
      const card = toLibrary(game, top, B);
      toStep(game, "precombat-main", A);
      const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === card);
      if (offer?.kind !== "cast-spell") throw new Error(`${top} isn't offered`);
      const before = hand(game).length;
      cast(game, card, { ...echoedChoices(offer), targets: top === "Lightning Bolt" ? [ref(B)] : [] });
      drawn = hand(game).length - before;
      return game;
    };
    let drawn = 0;
    expect(life(stolen("Lightning Bolt", "Melek, Izzet Paragon"), B)).toBe(17);
    stolen("Fblthp, the Lost", "Grizzly Bears");
    expect(drawn).toBe(1);
  });

  it("every “whenever you cast a spell from your graveyard”, or library, asks for a card of yours", () => {
    const wrong = BUILTIN_CARDS.flatMap((def) =>
      def.triggered
        .filter(({ trigger, text }) => trigger.on === "cast-spell" && trigger.from !== "hand" && new RegExp(`\\bfrom your ${trigger.from}\\b`).test(text ?? ""))
        .filter(({ trigger }) => trigger.on === "cast-spell" && trigger.filter?.ownedBy !== "you")
        .map(() => def.name),
    );
    expect(wrong).toEqual([]);
  });
});

describe("“that player” of an attack is who attacked, whoever has the attacker by then", () => {
  it("Archnemesis goes to Bob, whose Hill Giant alice has taken in response", () => {
    const { game, a, b } = table({ players: 3 });
    const aura = spawn(game, "Archnemesis");
    game.state.objects[aura].attachedToPlayer = C;
    const giant = spawn(game, "Hill Giant", B);
    a.chooseModesFn = () => [0];
    b.declareAttackersFn = () => [{ attacker: giant, defender: A }];
    toStep(game, "declare-attackers", B);
    game.advanceUntil((s) => s.zones.shared.stack.length === 1);
    game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: true }, [ref(giant)]);
    settle(game);
    expect(game.state.objects[aura].attachedToPlayer).toBe(B);
  });
});

describe("“that player is you” is about the player dealt the damage, not who has the creature by then", () => {
  /** Alice's Angel of Destiny attacks Bob, and its first combat damage has set its ability off. */
  const angelHits = (before: (game: Game) => void = () => {}): { game: Game; angel: ObjectId } => {
    const { game, a } = table();
    const angel = spawn(game, "Angel of Destiny");
    before(game);
    a.declareAttackersFn = () => [{ attacker: angel, defender: B }];
    game.advanceUntil((s) => s.turn.step === "combat-damage" && s.zones.shared.stack.length === 1);
    return { game, angel };
  };

  it("Angel of Destiny, taken by Bob in response: each of them gains it once", () => {
    const { game, angel } = angelHits();
    game.debugApplyEffect(B, { kind: "gain-control", target: 0, untilEndOfTurn: true }, [ref(angel)]);
    settle(game);
    expect([life(game), life(game, B)]).toEqual([20 + 2, 20 - 2 + 2]);
  });

  it("Angel of Destiny, her damage redirected to Alice: she gains twice that much", () => {
    const { game } = angelHits((g) =>
      g.debugApplyEffect(B, { kind: "prevent-damage", target: 0, amount: 2, redirectTo: 1 }, [ref(B), ref(A)]),
    );
    settle(game);
    expect([life(game), life(game, B)]).toEqual([20 - 2 + 4, 20]);
  });
});

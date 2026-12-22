/**
 * Mutate (rule 702.140) and merged permanents (rule 730): a mutating
 * creature spell merges with its target on top or underneath; the result is
 * the same object with the top card's characteristics and every card's
 * abilities; an illegal target makes it an ordinary creature spell; a merged
 * permanent leaving the battlefield comes apart into its cards.
 * Ikoria (batch 117).
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { printedCardName } from "../state.js";
import {
  A,
  B,
  activate,
  cast,
  counters,
  destroy,
  graveyard,
  hand,
  keywords,
  lands,
  pickModes,
  pickTargets,
  pt,
  ref,
  settle,
  spawn,
  table,
  toHand,
  zone,
} from "./harness.js";

const ON_TOP = 0;
const UNDER = 1;

describe("casting for mutate", () => {
  it("merges on top: the top card's characteristics, every card's abilities, the same object", () => {
    const { game, a } = table();
    const bears = spawn(game, "Grizzly Bears");
    const stint = game.state.objects[bears].zoneChangeCount;
    lands(game, "Forest", 4);
    const recluse = toHand(game, "Glowstone Recluse");
    pickModes(a, ON_TOP);
    cast(game, recluse, { overload: true, targets: [ref(bears)] });
    expect(game.state.objects[recluse]).toBeUndefined();
    expect(zone(game, bears)).toBe("battlefield");
    expect(game.state.objects[bears].zoneChangeCount).toBe(stint);
    expect(printedCardName(game.state.objects[bears])).toBe("Glowstone Recluse");
    // 2/3, and its own "whenever this creature mutates" put two counters on it.
    expect(counters(game, bears)).toBe(2);
    expect(pt(game, bears)).toEqual({ power: 4, toughness: 5 });
    expect(keywords(game, bears).has("reach")).toBe(true);
    expect(game.state.objects[bears].summoningSick).toBe(false);
  });

  it("merges underneath: the target's characteristics, with the mutating card's abilities", () => {
    const { game, a } = table();
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Forest", 4);
    pickModes(a, UNDER);
    cast(game, toHand(game, "Glowstone Recluse"), { overload: true, targets: [ref(bears)] });
    expect(printedCardName(game.state.objects[bears])).toBe("Grizzly Bears");
    expect(pt(game, bears)).toEqual({ power: 4, toughness: 4 });
    expect(keywords(game, bears).has("reach")).toBe(true);
  });

  it("with its target gone, it resolves as an ordinary creature spell (702.140b)", () => {
    const { game } = table();
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Forest", 4);
    const recluse = toHand(game, "Glowstone Recluse");
    cast(game, recluse, { overload: true, targets: [ref(bears)], settle: false });
    destroy(game, bears);
    expect(zone(game, recluse)).toBe("battlefield");
    expect(pt(game, recluse)).toEqual({ power: 2, toughness: 3 });
    expect(counters(game, recluse)).toBe(0);
  });

  it("targets only a non-Human creature with the same owner", () => {
    const { game } = table();
    const human = spawn(game, "Abbey Matron");
    const theirs = spawn(game, "Grizzly Bears", B);
    lands(game, "Forest", 4);
    const recluse = toHand(game, "Glowstone Recluse");
    expect(() => cast(game, recluse, { overload: true, targets: [ref(human)] })).toThrow();
    expect(() => cast(game, recluse, { overload: true, targets: [ref(theirs)] })).toThrow();
  });
});

describe("a merged permanent", () => {
  it("leaving the battlefield, comes apart into its cards (730.3)", () => {
    const { game, a } = table();
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Forest", 4);
    pickModes(a, ON_TOP);
    cast(game, toHand(game, "Glowstone Recluse"), { overload: true, targets: [ref(bears)] });
    destroy(game, bears);
    const names = graveyard(game).map((id) => game.state.objects[id].cardName).sort();
    expect(names).toEqual(["Glowstone Recluse", "Grizzly Bears"]);
  });

  it("mutating again, every card's \"whenever this creature mutates\" triggers", () => {
    const { game, a } = table();
    const egg = spawn(game, "Mysterious Egg");
    lands(game, "Forest", 4);
    lands(game, "Island", 4);
    pickModes(a, UNDER);
    cast(game, toHand(game, "Glowstone Recluse"), { overload: true, targets: [ref(egg)] });
    // The Egg's +1 and the Recluse's +2.
    expect(counters(game, egg)).toBe(3);
    const before = hand(game).length;
    pickModes(a, ON_TOP);
    cast(game, toHand(game, "Dreamtail Heron"), { overload: true, targets: [ref(egg)] });
    expect(counters(game, egg)).toBe(6);
    expect(hand(game).length).toBe(before + 1); // the Heron came from the hand, then drew one
    expect(printedCardName(game.state.objects[egg])).toBe("Dreamtail Heron");
  });

  it("counts the times it has mutated", () => {
    const { game, a } = table();
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Mountain", 3);
    pickModes(a, ON_TOP);
    cast(game, toHand(game, "Porcuparrot"), { overload: true, targets: [ref(bears)] });
    pickTargets(a, B);
    activate(game, bears, 0, { targets: [ref(B)] });
    expect(game.state.players[B].life).toBe(19);
  });
});

describe("a mutate cost an effect gave the card (\"it perpetually gains mutate {4}\")", () => {
  const gainMutate = (game: Game, card: ObjectId): void => {
    game.debugApplyEffect(A, { kind: "grant-mutate", target: 0, cost: "{4}", perpetually: true }, [ref(card)]);
    settle(game);
  };
  /** Each way `card` may be cast: "mana", or its keyword and cost with the index that names it. */
  const ways = (game: Game, card: ObjectId): string[] =>
    game
      .legalActions(A)
      .flatMap((a) =>
        a.kind === "cast-spell" && a.card === card
          ? [a.overload === true ? `${a.overloadKeyword} ${a.overloadCost} #${a.altCostIndex ?? 0}` : "mana"]
          : [],
      );
  const untapped = (game: Game): number =>
    game.state.zones.shared.battlefield.filter((id) => {
      const object = game.state.objects[id];
      return object.controller === A && !object.tapped && /^(Forest|Island|Mountain)$/.test(object.cardName);
    }).length;
  const toHandFromGraveyard = (game: Game, card: ObjectId): void => {
    game.debugApplyEffect(A, { kind: "return-to-hand", target: 0, from: "graveyard" }, [ref(card)]);
    settle(game);
    expect(zone(game, card)).toBe("hand");
  };
  const inGraveyard = (game: Game, name: string): ObjectId =>
    graveyard(game).find((id) => game.state.objects[id].cardName === name)!;

  it("is one more way to cast it, beside its mana cost", () => {
    const { game, a } = table();
    const giant = spawn(game, "Hill Giant");
    const bears = toHand(game, "Grizzly Bears");
    gainMutate(game, bears);
    lands(game, "Forest", 3);
    expect(ways(game, bears)).toEqual(["mana"]);
    lands(game, "Forest", 1);
    expect(ways(game, bears)).toEqual(["mana", "mutate {4} #0"]);
    pickModes(a, ON_TOP);
    cast(game, bears, { overload: true, targets: [ref(giant)] });
    expect(untapped(game)).toBe(0);
    expect(printedCardName(game.state.objects[giant])).toBe("Grizzly Bears");
    expect(pt(game, giant)).toEqual({ power: 2, toughness: 2 });
  });

  it("with its target gone, it resolves as the creature spell it is (702.140b)", () => {
    const { game } = table();
    const giant = spawn(game, "Hill Giant");
    const bears = toHand(game, "Grizzly Bears");
    gainMutate(game, bears);
    lands(game, "Forest", 4);
    cast(game, bears, { overload: true, targets: [ref(giant)], settle: false });
    destroy(game, giant);
    settle(game);
    expect(zone(game, bears)).toBe("battlefield");
    expect(game.state.objects[bears].merged).toBeUndefined();
  });

  it("is a second one for a card that prints mutate, whichever its caster pays", () => {
    const { game, a } = table();
    const giant = spawn(game, "Hill Giant");
    lands(game, "Forest", 7);
    pickModes(a, UNDER);
    const first = toHand(game, "Gemrazer");
    const second = toHand(game, "Gemrazer");
    gainMutate(game, first);
    gainMutate(game, second);
    expect(ways(game, first)).toEqual(["mana", "mutate {1}{G}{G} #0", "mutate {4} #1"]);
    cast(game, first, { overload: true, altCostIndex: 1, targets: [ref(giant)] });
    expect(untapped(game)).toBe(3);
    cast(game, second, { overload: true, targets: [ref(giant)] });
    expect(untapped(game)).toBe(0);
    expect(game.state.objects[giant].merged?.timesMutated).toBe(2);
    expect(keywords(game, giant).has("reach")).toBe(true);
  });

  it("is a creature spell's beside a bestow it prints", () => {
    const { game, a } = table();
    const giant = spawn(game, "Hill Giant");
    const satyr = toHand(game, "Boon Satyr");
    gainMutate(game, satyr);
    lands(game, "Forest", 5);
    expect(ways(game, satyr)).toEqual(["mana", "bestow {3}{G}{G} #0", "mutate {4} #1"]);
    pickModes(a, ON_TOP);
    cast(game, satyr, { overload: true, altCostIndex: 1, targets: [ref(giant)] });
    expect(untapped(game)).toBe(1);
    expect(printedCardName(game.state.objects[giant])).toBe("Boon Satyr");
    expect(pt(game, giant)).toEqual({ power: 4, toughness: 2 });
  });

  it("stays with the card wherever it goes, out of a merged permanent too", () => {
    const { game, a } = table();
    const giant = spawn(game, "Hill Giant");
    const bears = toHand(game, "Grizzly Bears");
    gainMutate(game, bears);
    lands(game, "Forest", 10);
    cast(game, bears);
    destroy(game, bears);
    toHandFromGraveyard(game, bears);
    expect(ways(game, bears)).toEqual(["mana", "mutate {4} #0"]);
    pickModes(a, UNDER);
    cast(game, bears, { overload: true, targets: [ref(giant)] });
    destroy(game, giant);
    const again = inGraveyard(game, "Grizzly Bears");
    toHandFromGraveyard(game, again);
    spawn(game, "Hill Giant");
    expect(ways(game, again)).toEqual(["mana", "mutate {4} #0"]);
    // The Giant it was part of has none of it.
    lands(game, "Mountain", 1);
    toHandFromGraveyard(game, giant);
    expect(ways(game, giant)).toEqual(["mana"]);
  });

  it("a copy of the spell is a mutating spell with the same target (707.10)", () => {
    const { game, a } = table();
    const giant = spawn(game, "Hill Giant");
    const bears = toHand(game, "Grizzly Bears");
    gainMutate(game, bears);
    lands(game, "Forest", 5);
    lands(game, "Island", 1);
    pickModes(a, UNDER);
    cast(game, bears, { overload: true, targets: [ref(giant)], settle: false });
    cast(game, toHand(game, "Double Major"), { targets: [ref(bears)] });
    expect(game.state.objects[giant].merged?.timesMutated).toBe(2);
    destroy(game, giant);
    expect(graveyard(game).map((id) => game.state.objects[id].cardName).sort()).toEqual([
      "Double Major",
      "Grizzly Bears",
      "Hill Giant",
    ]);
  });

  it("another keyword it perpetually gained is the merged permanent's, and its own again after (702.140e)", () => {
    const { game, a } = table();
    const giant = spawn(game, "Hill Giant");
    const bears = spawn(game, "Grizzly Bears");
    gainMutate(game, bears);
    game.debugApplyEffect(
      A,
      { kind: "grant-keyword", target: 0, keyword: "lifelink", duration: "permanent", perpetually: true },
      [ref(bears)],
    );
    game.debugApplyEffect(A, { kind: "return-to-hand", target: 0 }, [ref(bears)]);
    settle(game);
    lands(game, "Forest", 9);
    lands(game, "Mountain", 1);
    pickModes(a, UNDER);
    cast(game, bears, { overload: true, targets: [ref(giant)] });
    expect(printedCardName(game.state.objects[giant])).toBe("Hill Giant");
    expect(keywords(game, giant).has("lifelink")).toBe(true);
    destroy(game, giant);
    const again = inGraveyard(game, "Grizzly Bears");
    toHandFromGraveyard(game, again);
    toHandFromGraveyard(game, giant);
    cast(game, giant);
    expect(keywords(game, giant).has("lifelink")).toBe(false);
    cast(game, again);
    expect(keywords(game, again).has("lifelink")).toBe(true);
  });
});

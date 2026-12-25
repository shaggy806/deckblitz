/**
 * A static ability granted to a permanent after it lost its abilities is
 * there (rule 613.7: in layer 6 the loss and the grant apply in timestamp
 * order), and one granted before the loss isn't. Found reading the code,
 * 2026-12-23: some thirty scans asked whether the permanent had lost its
 * abilities before they read what it had been given since.
 */
import { describe, expect, it } from "vitest";

import { computeCharacteristics } from "../characteristics.js";
import { creatureAttackTax } from "../combat/tax.js";
import type { Game } from "../game.js";
import { maxHandSize } from "../max-hand-size.js";
import type { ObjectId } from "../primitives.js";
import {
  A,
  B,
  activate,
  cast,
  counters,
  destroy,
  enter,
  graveyard,
  hand,
  lands,
  loyalty,
  nextTurn,
  ref,
  settle,
  spawn,
  subtypes,
  table,
  toGraveyard,
  toHand,
  toLibrary,
  toStep,
  zone,
} from "./harness.js";

const tapped = (game: Game, id: ObjectId): boolean => game.state.objects[id].tapped === true;
const put = (game: Game, name: string, on: ObjectId): void => cast(game, toHand(game, name), { targets: [ref(on)] });
const names = (game: Game, ids: readonly ObjectId[]) => ids.map((id) => game.state.objects[id].cardName);
/** A commander of alice's. */
const commander = (game: Game): ObjectId => {
  const id = spawn(game, "Grizzly Bears");
  game.state.objects[id].isCommander = true;
  return id;
};

describe("a static ability granted after a permanent lost its abilities", () => {
  it("Bewitching Leechcraft on an Elk Oko made: it doesn't untap", () => {
    const { game } = table();
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Island", 2);
    loyalty(game, spawn(game, "Oko, Thief of Crowns"), 1, { targets: [ref(bears)] });
    expect(subtypes(game, bears)).toEqual(["Elk"]);
    put(game, "Bewitching Leechcraft", bears);
    nextTurn(game);
    nextTurn(game);
    expect(tapped(game, bears)).toBe(true);
  });

  it("control: Oko after Bewitching Leechcraft takes what it gave, so the Elk untaps", () => {
    const { game } = table();
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Island", 2);
    put(game, "Bewitching Leechcraft", bears);
    loyalty(game, spawn(game, "Oko, Thief of Crowns"), 1, { targets: [ref(bears)] });
    nextTurn(game);
    nextTurn(game);
    expect(tapped(game, bears)).toBe(false);
  });

  it("Nog answered by Merfolk Trickster still becomes an Officer who plays lands from the graveyard, and one more", () => {
    const { game } = table();
    game.state.rules.maxLandsPerTurn = 1;
    const nog = spawn(game, "Nog, Ambitious Cadet");
    lands(game, "Swamp", 4);
    lands(game, "Island", 2, B);
    activate(game, nog, 0);
    toStep(game, "precombat-main");
    activate(game, nog, 1, { settle: false });
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, toHand(game, "Merfolk Trickster", B), { player: B });
    expect(computeCharacteristics(game.state, game.registry, nog).keywords.has("menace")).toBe(false);
    expect(subtypes(game, nog)).toEqual(["Ferengi", "Officer"]);
    const forest = toGraveyard(game, "Forest");
    game.dispatch({ type: "play-land", player: A, card: forest });
    expect(zone(game, forest)).toBe("battlefield");
    const mountain = toHand(game, "Mountain");
    game.dispatch({ type: "play-land", player: A, card: mountain });
    expect(zone(game, mountain)).toBe("battlefield");
  });

  it("Whipgrass Entangler's cost to attack holds for a creature under Kenrith's Transformation", () => {
    const { game } = table();
    const entangler = spawn(game, "Whipgrass Entangler");
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Plains", 4);
    lands(game, "Forest", 2);
    put(game, "Kenrith's Transformation", bears);
    activate(game, entangler, 0, { targets: [ref(bears)] });
    expect(creatureAttackTax(game.state, game.registry, bears, B)).toEqual({ generic: 1, life: 0 });
  });

  it("control: Kenrith's Transformation after the Entangler takes the cost away", () => {
    const { game } = table();
    const entangler = spawn(game, "Whipgrass Entangler");
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Plains", 2);
    lands(game, "Forest", 2);
    activate(game, entangler, 0, { targets: [ref(bears)] });
    put(game, "Kenrith's Transformation", bears);
    expect(creatureAttackTax(game.state, game.registry, bears, B)?.generic ?? 0).toBe(0);
  });

  it("Bone Shaman answered by Turn to Frog: what it dealt damage to can't be regenerated", () => {
    const { game } = table();
    lands(game, "Swamp", 1);
    lands(game, "Island", 2, B);
    const shaman = spawn(game, "Bone Shaman");
    const wall = spawn(game, "Wall of Stone", B);
    game.debugApplyEffect(A, { kind: "fight", a: 0, b: 1 }, [ref(shaman), ref(wall)]);
    settle(game);
    activate(game, shaman, 0, { settle: false });
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, toHand(game, "Turn to Frog", B), { player: B, targets: [ref(shaman)] });
    expect(subtypes(game, shaman)).toEqual(["Frog"]);
    game.debugApplyEffect(B, { kind: "regenerate", target: 0 }, [ref(wall)]);
    settle(game);
    destroy(game, wall, A);
    expect(zone(game, wall)).toBe("graveyard");
  });

  it("a Background that enters after Darksteel Mutation gives the commander its ability (Scion of Halaster)", () => {
    const { game, a } = table();
    lands(game, "Plains", 2);
    const mine = commander(game);
    put(game, "Darksteel Mutation", mine);
    enter(game, "Scion of Halaster");
    nextTurn(game);
    for (const name of ["Forest", "Swamp", "Mountain", "Plains"]) toLibrary(game, name);
    a.chooseFromZoneFn = (_view, eligible) => [eligible.find((id) => game.state.objects[id].cardName === "Plains")!];
    toStep(game, "precombat-main");
    expect(names(game, graveyard(game))).toContain("Plains");
    expect(names(game, hand(game))).toContain("Mountain");
  });

  it("control: a Background there before Darksteel Mutation gives it nothing", () => {
    const { game, a } = table();
    lands(game, "Plains", 2);
    const mine = commander(game);
    enter(game, "Scion of Halaster");
    put(game, "Darksteel Mutation", mine);
    nextTurn(game);
    let asked = 0;
    a.chooseFromZoneFn = (_view, eligible) => (asked++, [eligible[0]]);
    toStep(game, "precombat-main");
    expect(asked).toBe(0);
  });

  it("Master Chef after Darksteel Mutation: other creatures enter with a +1/+1 counter", () => {
    const { game } = table();
    lands(game, "Plains", 2);
    lands(game, "Forest", 2);
    put(game, "Darksteel Mutation", commander(game));
    enter(game, "Master Chef");
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears);
    expect(counters(game, bears)).toBe(1);
  });
});

describe("the date of a granted hand size (rule 613.7a)", () => {
  const cards = (first: string, second: string): number => {
    const { game } = table();
    lands(game, "Island", 3);
    const bears = spawn(game, "Grizzly Bears");
    for (const name of [first, second]) {
      if (name === "Nerd Rage") put(game, name, bears);
      else enter(game, name);
    }
    return maxHandSize(game.state, game.registry, A);
  };

  it("Nerd Rage after Null Profusion: no maximum, however old the creature", () => {
    expect(cards("Null Profusion", "Nerd Rage")).toBe(Infinity);
  });

  it("Null Profusion after Nerd Rage: two", () => {
    expect(cards("Nerd Rage", "Null Profusion")).toBe(2);
  });

  it("Nerd Rage on a creature that had lost its abilities: no maximum", () => {
    const { game } = table();
    lands(game, "Island", 3);
    lands(game, "Forest", 2);
    const bears = spawn(game, "Grizzly Bears");
    enter(game, "Null Profusion");
    put(game, "Kenrith's Transformation", bears);
    put(game, "Nerd Rage", bears);
    expect(maxHandSize(game.state, game.registry, A)).toBe(Infinity);
  });
});

describe("a granted ability that says nothing of hand size", () => {
  it("Restless Spire animated on your turn leaves your maximum hand size as it was", () => {
    const { game } = table();
    lands(game, "Island", 1);
    lands(game, "Mountain", 1);
    const spire = spawn(game, "Restless Spire");
    activate(game, spire, 1);
    expect(game.state.objects[spire].modifiers.some((m) => m.grantsStatic !== undefined)).toBe(true);
    expect(maxHandSize(game.state, game.registry, A)).toBe(99);
  });
});

/**
 * An object's own "instead" (or another permanent's on it) beside an exile
 * replacement of the same graveyard move: neither is a self-replacement effect
 * (rule 614.15), so the affected object's controller chooses which applies
 * first (rules 616.1, 616.1e), and the other then no longer applies (616.1f).
 * Gravebane Zombie's "put it on top of its owner's library instead",
 * Blightsteel Colossus's "shuffle it into its owner's library instead" and
 * Wheel of Sun and Moon's "on the bottom of that player's library" against
 * Rest in Peace or Leyline of the Void. A permanent dying waits on the
 * battlefield for the answer (`GameState.pendingOptionalGraveyardMoves`, its
 * move `ordered`); a spell resolving waits on the stack.
 */
import { describe, expect, it } from "vitest";

import { invalidateComputedCache } from "../characteristics.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, cast, destroy, graveyard, lands, pickFromZone, pickModes, ref, settle, spawn, table, toHand, toStep, zone } from "./harness.js";

const library = (game: Game, player: PlayerId = A): readonly ObjectId[] => game.state.zones.perPlayer[player].library;

/** Indestructible: sacrificed instead. */
function sacrifice(game: Game, id: ObjectId): void {
  game.debugApplyEffect(A, { kind: "sacrifice-target", target: 0 }, [ref(id)]);
  settle(game);
}

function wheelOn(game: Game, player: PlayerId): ObjectId {
  const wheel = spawn(game, "Wheel of Sun and Moon");
  game.state.objects[wheel].attachedToPlayer = player;
  invalidateComputedCache();
  return wheel;
}

describe("an own replacement beside an exile one: its controller picks (616.1)", () => {
  it("Gravebane Zombie beside Rest in Peace: asked, and its own first puts it on top", () => {
    const { game, a } = table();
    spawn(game, "Rest in Peace", B);
    const zombie = spawn(game, "Gravebane Zombie");
    const offer = pickFromZone(a, zombie);
    destroy(game, zombie);
    expect(offer.offered).toEqual([zombie]);
    expect(library(game)[0]).toBe(zombie);
    expect(game.state.zones.shared.exile).not.toContain(zombie);
  });

  it("Gravebane Zombie beside Rest in Peace: Rest in Peace first exiles it", () => {
    const { game, a } = table();
    spawn(game, "Rest in Peace", B);
    const zombie = spawn(game, "Gravebane Zombie");
    const offer = pickFromZone(a);
    destroy(game, zombie);
    expect(offer.offered).toEqual([zombie]);
    expect(zone(game, zombie)).toBe("exile");
    expect(library(game)).not.toContain(zombie);
    expect(game.state.pendingOptionalGraveyardMoves).toBeUndefined();
  });

  it("the question names both replacements and what each answer does", () => {
    const { game } = table();
    spawn(game, "Rest in Peace", B);
    const zombie = spawn(game, "Gravebane Zombie");
    game.debugApplyEffect(B, { kind: "destroy", target: 0 }, [ref(zombie)]);
    const offer = game.legalActions(A).find((l) => l.kind === "choose-from-zone");
    expect(offer?.kind === "choose-from-zone" ? offer.answerLabels : undefined).toEqual({
      take: "Gravebane Zombie's own first: on top of its owner's library",
      decline: "Exile it (Rest in Peace first)",
    });
    expect(offer?.kind === "choose-from-zone" ? offer.prompt : "").toContain("Rest in Peace");
  });

  it("Rest in Peace gone before the answer: declined, Gravebane Zombie's own still applies", () => {
    const { game, a } = table();
    const rip = spawn(game, "Rest in Peace", B);
    const zombie = spawn(game, "Gravebane Zombie");
    a.chooseFromZoneFn = () => {
      // Nothing left to apply first: its own "instead" is all there is.
      game.debugMove(rip, "graveyard");
      return [];
    };
    destroy(game, zombie);
    expect(library(game)[0]).toBe(zombie);
    expect(zone(game, zombie)).toBe("library");
  });

  it("Rest in Peace destroyed in the same event still exiles it, declined (603.10a)", () => {
    const { game, a } = table();
    spawn(game, "Rest in Peace", B);
    const zombie = spawn(game, "Gravebane Zombie");
    const offer = pickFromZone(a);
    lands(game, "Plains", 7);
    cast(game, toHand(game, "Planar Cleansing"));
    expect(offer.offered).toEqual([zombie]);
    expect(zone(game, zombie)).toBe("exile");
  });

  it("Blightsteel Colossus beside an opponent's Leyline of the Void: its own first shuffles it in", () => {
    const { game, a } = table();
    spawn(game, "Leyline of the Void", B);
    const colossus = spawn(game, "Blightsteel Colossus");
    const offer = pickFromZone(a, colossus);
    sacrifice(game, colossus);
    expect(offer.offered).toEqual([colossus]);
    expect(zone(game, colossus)).toBe("library");
    expect(game.eventsOfType("library-shuffled").some((e) => e.player === A)).toBe(true);
  });

  it("Blightsteel Colossus beside Leyline of the Void: the Leyline first exiles it", () => {
    const { game, a } = table();
    spawn(game, "Leyline of the Void", B);
    const colossus = spawn(game, "Blightsteel Colossus");
    pickFromZone(a);
    sacrifice(game, colossus);
    expect(zone(game, colossus)).toBe("exile");
  });

  it("with no exile beside it, nothing is asked", () => {
    const { game, a } = table();
    const zombie = spawn(game, "Gravebane Zombie");
    const offer = pickFromZone(a);
    destroy(game, zombie);
    expect(offer.offered).toEqual([]);
    expect(library(game)[0]).toBe(zombie);
    expect(graveyard(game)).toEqual([]);
  });

  it("Wheel of Sun and Moon beside Rest in Peace: a dying creature's controller picks", () => {
    const { game, b } = table();
    spawn(game, "Rest in Peace", A);
    wheelOn(game, B);
    const bears = spawn(game, "Grizzly Bears", B);
    const offer = pickFromZone(b);
    destroy(game, bears, A);
    expect(offer.offered).toEqual([bears]);
    expect(zone(game, bears)).toBe("exile");
  });

  it("Wheel of Sun and Moon beside Rest in Peace: a resolving spell's controller picks, the Wheel first", () => {
    const { game, b } = table();
    spawn(game, "Rest in Peace", A);
    wheelOn(game, B);
    toStep(game, "precombat-main", B);
    lands(game, "Mountain", 1, B);
    const bolt = toHand(game, "Lightning Bolt", B);
    pickModes(b, 0);
    cast(game, bolt, { player: B, targets: [ref(A)] });
    const lib = library(game, B);
    expect(lib[lib.length - 1]).toBe(bolt);
  });

  it("Wheel of Sun and Moon beside Rest in Peace: a resolving spell's controller picks, Rest in Peace first", () => {
    const { game, b } = table();
    spawn(game, "Rest in Peace", A);
    wheelOn(game, B);
    toStep(game, "precombat-main", B);
    lands(game, "Mountain", 1, B);
    const bolt = toHand(game, "Lightning Bolt", B);
    pickModes(b, 1);
    cast(game, bolt, { player: B, targets: [ref(A)] });
    expect(zone(game, bolt)).toBe("exile");
  });

  it("Nexus of Fate resolving beside Rest in Peace: its controller may let it be exiled", () => {
    const { game, a } = table();
    spawn(game, "Rest in Peace", B);
    lands(game, "Island", 7);
    const nexus = toHand(game, "Nexus of Fate");
    pickModes(a, 1);
    cast(game, nexus);
    expect(zone(game, nexus)).toBe("exile");
    expect(game.state.extraTurns).toContain(A);
  });

  it("Nexus of Fate resolving beside Rest in Peace: its own first shuffles it in", () => {
    const { game, a } = table();
    spawn(game, "Rest in Peace", B);
    lands(game, "Island", 7);
    const nexus = toHand(game, "Nexus of Fate");
    pickModes(a, 0);
    cast(game, nexus);
    expect(zone(game, nexus)).toBe("library");
  });
});

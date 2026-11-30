/**
 * "An opponent chooses one —" (rule 700.2e): a mode whose required targets
 * have no legal choice can't be chosen (rule 700.2a), so the opponent isn't
 * offered it. No pool card reaches this (Fatal Lore's targets are "up to
 * two"), so the card here is a test's own.
 */

import { describe, expect, it } from "vitest";

import { defineCard } from "../cards/define.js";
import { createDefaultRegistry } from "../cards/registry.js";
import { A, B, hand, lands, ref, spawn, table, toHand, zone } from "./harness.js";

const TEXT = "An opponent chooses one —\n• You draw a card.\n• Destroy target creature that player controls.";
const lore = defineCard({
  name: "Test Opponent Lore",
  manaCost: "{1}",
  colors: ["B"],
  types: ["sorcery"],
  text: TEXT,
  targets: [],
  castModal: {
    minModes: 1,
    maxModes: 1,
    chosenBy: "opponent",
    modes: [
      { text: "You draw a card.", effect: { kind: "draw", amount: 1 } },
      {
        text: "Destroy target creature that player controls.",
        targets: [{ kind: "permanent", filter: { type: "creature", controlledBy: "chooser" } }],
        effect: { kind: "destroy", target: 0 },
      },
    ],
  },
});

const registry = () => createDefaultRegistry().register(lore);

describe("an opponent-chosen mode with no legal target (700.2a)", () => {
  it("isn't offered when the chooser controls no creature: only the draw is", () => {
    const { game } = table({ registry: registry() });
    lands(game, "Swamp", 1);
    spawn(game, "Grizzly Bears", A);
    const card = toHand(game, "Test Opponent Lore");
    game.dispatch({ type: "cast-spell", player: A, card, targets: [], otherChooser: B });
    const awaiting = game.state.awaiting;
    if (awaiting?.kind !== "choose-modes") throw new Error("no modes asked");
    expect(awaiting.player).toBe(B);
    expect(awaiting.modes.map((m) => m.text)).toEqual(["You draw a card."]);
    expect(game.canDispatch({ type: "choose-modes", player: B, modes: [1] })).not.toBeNull();
    const before = hand(game, A).length;
    game.dispatch({ type: "choose-modes", player: B, modes: [0] });
    expect(game.state.objects[card].chosenModes).toEqual([0]);
    game.dispatch({ type: "pass-priority", player: A });
    game.dispatch({ type: "pass-priority", player: B });
    // The card cast left the hand; the card drawn came in.
    expect(hand(game, A).length).toBe(before - 1 + 1);
    expect(zone(game, card)).toBe("graveyard");
  });

  it("is offered, and chosen by its own index, when the chooser has a creature", () => {
    const { game, a } = table({ registry: registry() });
    lands(game, "Swamp", 1);
    const bears = spawn(game, "Grizzly Bears", B);
    a.chooseTargetsFn = () => [ref(bears)];
    const card = toHand(game, "Test Opponent Lore");
    game.dispatch({ type: "cast-spell", player: A, card, targets: [], otherChooser: B });
    const awaiting = game.state.awaiting;
    if (awaiting?.kind !== "choose-modes") throw new Error("no modes asked");
    expect(awaiting.modes).toHaveLength(2);
    game.dispatch({ type: "choose-modes", player: B, modes: [1] });
    game.dispatch({ type: "choose-targets", player: A, targets: [ref(bears)] });
    expect(game.state.objects[card].chosenModes).toEqual([1]);
    game.dispatch({ type: "pass-priority", player: A });
    game.dispatch({ type: "pass-priority", player: B });
    expect(zone(game, bears)).toBe("graveyard");
  });
});

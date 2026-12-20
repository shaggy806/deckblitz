import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { invalidateComputedCache } from "../characteristics.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import type { GameState } from "../state.js";
import { A, lands, registryOf, spawn, table } from "./harness.js";

// An Equipment isn't moved off a creature that can attack this turn onto a
// smaller one before the attack (`movesEquipmentDown`): Sword of the Animist
// went from a 26/9 Tifa Lockhart to Birds of Paradise for half a point of a
// rollout (a person's turn played by the bot, 63DN3-4 turn 16, 2026-12-20).

type Guard = { movesEquipmentDown(state: GameState, action: Action): boolean };

function board(): { game: Game; wurm: ObjectId; bears: ObjectId; equip: (to: ObjectId) => Action; guard: Guard } {
  const { game } = table();
  lands(game, "Forest", 4);
  const wurm = spawn(game, "Craw Wurm");
  const bears = spawn(game, "Grizzly Bears");
  const splitter = spawn(game, "Bonesplitter");
  game.state.objects[splitter].attachedTo = wurm;
  invalidateComputedCache();
  const equip = (to: ObjectId): Action => ({
    type: "activate-ability",
    player: A,
    source: splitter,
    abilityIndex: 0,
    targets: [{ kind: "object", object: to }],
  });
  const guard = new EvalBotController(A, registryOf(game)) as unknown as Guard;
  return { game, wurm, bears, equip, guard };
}

describe("an Equipment stays on the attacker it is on", () => {
  it("is not moved to a smaller creature before the attack", () => {
    const { game, bears, equip, guard } = board();
    expect(guard.movesEquipmentDown(game.state, equip(bears))).toBe(true);
  });

  it("may move once its wearer is tapped, or to a bigger creature", () => {
    const { game, wurm, bears, equip, guard } = board();
    game.state.objects[wurm].tapped = true;
    expect(guard.movesEquipmentDown(game.state, equip(bears))).toBe(false);
    const other = board();
    const splitter = other.equip(other.wurm);
    other.game.state.objects[(splitter as { source: ObjectId }).source].attachedTo = other.bears;
    invalidateComputedCache();
    expect(other.guard.movesEquipmentDown(other.game.state, other.equip(other.wurm))).toBe(false);
  });

  it("doesn't hold an Equipment that is no part of the attack", () => {
    const { game } = table();
    const wurm = spawn(game, "Craw Wurm");
    const bears = spawn(game, "Grizzly Bears");
    const greaves = spawn(game, "Lightning Greaves");
    game.state.objects[greaves].attachedTo = wurm;
    invalidateComputedCache();
    const guard = new EvalBotController(A, registryOf(game)) as unknown as Guard;
    const move: Action = { type: "activate-ability", player: A, source: greaves, abilityIndex: 0, targets: [{ kind: "object", object: bears }] };
    expect(guard.movesEquipmentDown(game.state, move)).toBe(false);
  });

  it("isn't among the moves the bot weighs", () => {
    const { game, bears } = board();
    const bot = new EvalBotController(A, registryOf(game));
    const action = bot.act(game.controllerView(A));
    expect(action.type === "activate-ability" && action.targets?.[0]?.kind === "object" && action.targets[0].object === bears).toBe(false);
  });
});

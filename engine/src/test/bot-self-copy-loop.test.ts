// A trigger that copies an enchantment, aimed at its own kind for ever: a bench
// game was called a draw after 1,800 copies of Esper Terra (2026-12-16).
import { expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { createDefaultRegistry } from "../cards.js";
import type { Action } from "../actions.js";
import { asPlayerId } from "../primitives.js";
import { spawn, table } from "./harness.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");

it("a copier that isn't legendary stops copying itself, and takes something else", () => {
  const { game } = table({ life: 40 });
  spawn(game, "Fevered Visions", A);
  const terra = spawn(game, "Esper Terra", A);
  const token = spawn(game, "Esper Terra", A);
  const bot = new EvalBotController(A, registry, {}) as unknown as {
    notItselfForever(view: unknown, action: Action): Action;
  };
  const targets = [{ kind: "object", object: token }] as const;
  const options = [game.state.zones.shared.battlefield.map((object) => ({ kind: "object", object }))];
  const view = {
    state: game.state,
    legalActions: () => [{ kind: "choose-targets", source: terra, cardName: "Esper Terra", specs: [], options }],
  };
  const aimed = Array.from({ length: 10 }, () => bot.notItselfForever(view, { type: "choose-targets", player: A, targets }));
  const names = aimed.map((a) => (a.type === "choose-targets" && a.targets[0]?.kind === "object" ? game.state.objects[a.targets[0].object]?.cardName : null));
  expect(names.slice(0, 8)).not.toContain("Fevered Visions");
  expect(names.slice(8)).toEqual(["Fevered Visions", "Fevered Visions"]);
});

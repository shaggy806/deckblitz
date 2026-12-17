// An untap of several of our permanents is mana (`bot/untap-plans.ts`,
// 2026-12-17): tap them first, untap them, cast what the two lots pay for.
import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { createDefaultRegistry } from "../cards.js";
import type { Game } from "../game.js";
import { asPlayerId, type ObjectId } from "../primitives.js";
import { spawn, table } from "./harness.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");

/** Our main phase played by v2, everyone else passing, until `spell` is cast. */
function casts(game: Game, spell: ObjectId): { readonly cast: boolean; readonly did: string[] } {
  const bot = new EvalBotController(A, registry, {});
  const did: string[] = [];
  for (let i = 0; i < 60; i += 1) {
    const s = game.state;
    if (s.objects[spell]?.zone !== "hand") return { cast: true, did };
    const holder = s.awaiting !== null ? s.awaiting.player : s.priority.holder;
    if (holder === null || s.turn.step !== "precombat-main") break;
    if (holder !== A) {
      game.dispatch({ type: "pass-priority", player: holder });
      continue;
    }
    const action = bot.act(game.controllerView(A));
    did.push(action.type === "cast-spell" ? (s.objects[action.card]?.cardName ?? "?") : action.type === "activate-ability" ? (s.objects[action.source]?.cardName ?? "?") : action.type);
    if (action.type === "pass-priority" && s.zones.shared.stack.length === 0) break;
    game.dispatch(action);
  }
  return { cast: false, did };
}

function board(permanents: readonly string[], hand: readonly string[]): { game: Game; ids: ObjectId[] } {
  const { game } = table({ life: 40, deck: "Craw Wurm" });
  game.state.zones.perPlayer[A]!.hand = [];
  for (const name of permanents) {
    const id = spawn(game, name, A);
    game.state.objects[id]!.tapped = false;
  }
  return { game, ids: hand.map((name) => game.debugSpawn(name, A, "hand")) };
}
const of = (count: number, name: string): string[] => Array.from({ length: count }, () => name);

describe("an untap spell as a ritual", () => {
  it("is Early Harvest with the lands tapped first", () => {
    const { game, ids } = board(of(6, "Forest"), ["Worldspine Wurm", "Early Harvest", "Apex Altisaur"]);
    const { cast, did } = casts(game, ids[2]!);
    expect(did).toContain("Early Harvest");
    expect(cast).toBe(true);
  });
  it("is Dramatic Reversal with the rocks tapped first", () => {
    // Two Islands and five from the rocks is seven, and the spell gives three more.
    const { game, ids } = board([...of(2, "Island"), "Sol Ring", "Sol Ring", "Sky Diamond"], ["Dramatic Reversal", "Stormtide Leviathan"]);
    const { cast, did } = casts(game, ids[1]!);
    expect(did).toContain("Dramatic Reversal");
    expect(cast).toBe(true);
  });
  it("isn't cast where the mana buys nothing", () => {
    const { game, ids } = board(of(6, "Forest"), ["Early Harvest"]);
    expect(casts(game, ids[0]!).cast).toBe(false);
  });
});

describe("an ability that untaps two lands", () => {
  it("is Garruk Wildspeaker's plus after the lands are tapped", () => {
    const { game, ids } = board([...of(4, "Forest"), "Garruk Wildspeaker"], ["Primeval Titan"]);
    expect(casts(game, ids[0]!).cast).toBe(true);
  });
});

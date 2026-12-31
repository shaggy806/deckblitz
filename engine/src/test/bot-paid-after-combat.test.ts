/**
 * What an attack is paid for once its combat is over (`paysAfterCombat`), what
 * it gives up by our own choice (`givenUp` in the attack's score), and what
 * waits for its blocks (`waitsForBlocks`).
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { PlayingRolloutController } from "../bot/simulate.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, table } from "./harness.js";

/** Alice about to declare attackers with `mine`; each opponent has `theirs` to block with. */
function board(mine: readonly string[], theirs: readonly string[]): { readonly game: Game; readonly ids: readonly ObjectId[] } {
  const { game } = table({ life: 40, players: 4, deck: "Air Elemental" });
  for (const player of game.state.turnOrder) {
    const own = game.state.zones.perPlayer[player];
    for (const id of own.hand) game.state.objects[id]!.zone = "library";
    own.library.push(...own.hand);
    own.hand.length = 0;
  }
  const out = (name: string, player: PlayerId): ObjectId => game.debugSpawn(name, player, "battlefield", { summoningSick: false });
  const ids = mine.map((name) => out(name, A));
  for (const player of game.state.turnOrder.slice(1)) for (const name of theirs) out(name, player);
  return { game, ids };
}
const attacks = (game: Game): readonly ObjectId[] => {
  game.advanceUntil((s) => s.awaiting?.kind === "attackers");
  const action = new EvalBotController(A, game.registry).act(game.controllerView(A));
  if (action.type !== "declare-attackers") throw new Error(action.type);
  return action.attackers.map((declared) => declared.attacker);
};

describe("an attack paid for after combat", () => {
  it("is made for Tymna the Weaver's card", () => {
    // Nothing there blocks a 2/4 flier, whose two damage alone was less than
    // an untapped creature is worth.
    const { game, ids } = board(["Tymna the Weaver", "Righteous Valkyrie"], ["Hill Giant", "Runeclaw Bear"]);
    expect(attacks(game)).toEqual([ids[1]]);
  });

  it("isn't where the attacker would die for nothing", () => {
    const { game } = board(["Tymna the Weaver", "Grizzly Bears"], ["Hill Giant"]);
    expect(attacks(game)).toEqual([]);
  });
});

describe("creatures an attack has us sacrifice for cards", () => {
  it("aren't counted as traded away", () => {
    // Sephiroth, flipped, may sacrifice any number of creatures as he attacks,
    // a card for each, and Liliana draws another as each dies: he stayed home
    // from players he flies over for the two 1/1 tokens it cost.
    const { game, ids } = board(["Sephiroth, Fabled SOLDIER", "Liliana, Dreadhorde General"], ["Hill Giant"]);
    game.state.objects[ids[0]!]!.face = 1;
    game.state.objects[ids[1]!]!.counters = { loyalty: 7 };
    const token = { summoningSick: false } as const;
    for (const name of ["Human Soldier Token", "Human Soldier Token"]) game.state.objects[game.debugSpawn(name, A, "battlefield", token)]!.isToken = true;
    expect(attacks(game)).toContain(ids[0]);
  });
});

describe("damage dealt as though unblocked", () => {
  it("goes to the player where a hit is paid for", () => {
    // Kotis casts for free what his damage turns up; Indomitable Might lets it
    // all through a block.
    const dealt = (attacker: string, planeswalker = false): unknown => {
      const { game, ids } = board([attacker, "Indomitable Might"], ["Hill Giant", "Grizzly Bears"]);
      game.state.objects[ids[1]!]!.attachedTo = ids[0]!;
      const chandra = planeswalker ? game.debugSpawn("Chandra, Torch of Defiance", B) : null;
      if (chandra !== null) game.state.objects[chandra]!.counters = { loyalty: 2 };
      game.advanceUntil((s) => s.awaiting?.kind === "attackers");
      game.dispatch({ type: "declare-attackers", player: A, attackers: [{ attacker: ids[0]!, defender: chandra ?? B }] });
      game.advanceUntil((s) => s.awaiting?.kind === "blockers");
      const blockers = game.state.zones.shared.battlefield.filter((id) => game.state.objects[id]!.controller === B && id !== chandra);
      game.dispatch({ type: "declare-blockers", player: B, blocks: blockers.map((blocker) => ({ blocker, attacker: ids[0]! })) });
      game.advanceUntil((s) => s.awaiting?.kind === "assign-combat-damage");
      return new EvalBotController(A, game.registry).act(game.controllerView(A));
    };
    expect(dealt("Kotis, the Fangkeeper")).toMatchObject({ type: "assign-combat-damage", asThoughUnblocked: true });
    // Not a planeswalker, which nothing of his is paid for.
    expect(dealt("Kotis, the Fangkeeper", true)).not.toMatchObject({ asThoughUnblocked: true });
    // One with nothing to gain by the hit kills them both.
    expect(dealt("Craw Wurm")).not.toMatchObject({ asThoughUnblocked: true });
  });
});

describe("lands for Zuran Orb while World Shaper attacks", () => {
  /** World Shaper sent at Bob, asked in `step`; `blocked` by his Craw Wurm. */
  const used = (step: "declare-attackers" | "declare-blockers", blocked: boolean, Bot: typeof EvalBotController | typeof PlayingRolloutController): boolean => {
    const { game, ids } = board(["World Shaper", "Zuran Orb", "Forest", "Forest", "Forest", "Forest"], ["Craw Wurm"]);
    game.advanceUntil((s) => s.awaiting?.kind === "attackers");
    game.dispatch({ type: "declare-attackers", player: A, attackers: [{ attacker: ids[0]!, defender: B }] });
    // Its "whenever this creature attacks, you may mill three cards" first.
    game.advanceUntil((s) => (s.zones.shared.stack.length === 0 && s.priority.holder === A) || s.awaiting?.kind === "blockers");
    if (step === "declare-blockers") {
      game.advanceUntil((s) => s.awaiting?.kind === "blockers");
      const wurm = game.state.zones.shared.battlefield.find((id) => game.state.objects[id]!.cardName === "Craw Wurm" && game.state.objects[id]!.controller === B)!;
      game.dispatch({ type: "declare-blockers", player: B, blocks: blocked ? [{ blocker: wurm, attacker: ids[0]! }] : [] });
      game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.priority.holder === A);
    }
    const action = new Bot(A, game.registry).act(game.controllerView(A));
    return action.type === "activate-ability" && action.source === ids[1];
  };

  it("wait for the block that kills it", () => {
    // Nine went at once for the block to come, and nobody blocked.
    expect(used("declare-attackers", false, EvalBotController)).toBe(false);
    expect(used("declare-blockers", false, EvalBotController)).toBe(false);
    expect(used("declare-blockers", true, EvalBotController)).toBe(true);
    expect(used("declare-attackers", false, PlayingRolloutController)).toBe(false);
  });
});

/**
 * Plain slips found by reading bot games (the hunt of 2026-12-24,
 * `docs/bot-misplays.md`), each on a board like the one it came from.
 */
import { describe, expect, it } from "vitest";
import { EvalBotController } from "../bot/eval-bot.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import { A, B, checkStateBased, lands, settle, spawn, table, toHand, toLibrary, cast } from "./harness.js";

type Bot = typeof HeuristicBotController | typeof EvalBotController;
const BOTS: readonly (readonly [string, Bot])[] = [
  ["v1", HeuristicBotController],
  ["v2", EvalBotController],
];

/** Alice's questions as something resolves are answered by `bot`. */
const seat = (game: Game, a: ReturnType<typeof table>["a"], bot: Bot): void => {
  const player = new bot(A, game.registry);
  a.chooseModesFn = (view, min, max, texts) => player.chooseModes(view, min, max, texts);
  a.chooseTargetsFn = (view, name, specs, options) => player.chooseTargets(view, name, specs, options);
  a.chooseFromZoneFn = (view, eligible, min, max) => player.chooseFromZone(view, eligible, min, max);
};

describe.each(BOTS)("%s", (_name, bot) => {
  it("doesn't pay its last life to Erebos, Bleak-Hearted, one trigger after another", () => {
    const { game, a } = table({ life: 12 });
    game.state.zones.perPlayer[A].hand.length = 0;
    spawn(game, "Erebos, Bleak-Hearted");
    for (let i = 0; i < 8; i += 1) spawn(game, "Grizzly Bears");
    for (let i = 0; i < 12; i += 1) toLibrary(game, "Forest");
    seat(game, a, bot);
    // All at once, so that eight payments are asked for one after another.
    game.debugApplyEffect(B, { kind: "destroy-all", filter: { subtype: "Bear" } }, []);
    checkStateBased(game);
    settle(game);
    expect(game.state.players[A].life).toBeGreaterThanOrEqual(5);
  });

  it("puts Heliod, Sun-Crowned's counter where one does something", () => {
    const { game, a } = table();
    const heliod = spawn(game, "Heliod, Sun-Crowned");
    // Dearer than he is, which is how the targets are ranked.
    const prison = spawn(game, "Smothering Tithe");
    lands(game, "Plains", 1);
    seat(game, a, bot);
    cast(game, toHand(game, "Healing Salve"), { targets: [{ kind: "player", player: A }], modes: [0] });
    settle(game);
    expect(game.state.objects[prison].counters["+1/+1"] ?? 0).toBe(0);
    expect(game.state.objects[heliod].counters["+1/+1"]).toBe(1);
  });

  it("leaves itself a library to draw from when Atraxa, Grand Unifier offers the rest of it", () => {
    const { game, a } = table();
    game.state.zones.perPlayer[A].library.length = 0;
    for (const name of ["Forest", "Sol Ring", "Grizzly Bears", "Shock", "Divination", "Ghostly Prison"]) toLibrary(game, name);
    for (const land of ["Forest", "Plains", "Island", "Swamp"]) lands(game, land, 2);
    const atraxa = toHand(game, "Atraxa, Grand Unifier");
    seat(game, a, bot);
    cast(game, atraxa);
    settle(game);
    expect(game.state.zones.perPlayer[A].library.length).toBeGreaterThanOrEqual(4);
  });
});

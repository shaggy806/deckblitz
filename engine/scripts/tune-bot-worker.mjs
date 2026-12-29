// One bot-vs-bot game per message, for `tune-bot.mjs`'s worker pool.
//
// Games are played the way a live room plays them — Commander rules (40 life,
// free first mulligan) with the mulligan phase on — because weights measured
// in any other game are measured in a game nobody plays.
//
// Deck seating comes from `bot-seating.mjs`; every seat but the measured one is
// the v1 `HeuristicBotController`.

import { parentPort } from "node:worker_threads";
import { performance } from "node:perf_hooks";

import {
  COMMANDER_RULES,
  EvalBotController,
  HeuristicBotController,
  createDefaultRegistry,
} from "../dist/index.js";
import * as engineLib from "../dist/index.js";
import { finishGame, keepGame } from "./keep-game.mjs";
import { tableFor } from "./bot-seating.mjs";

// One registry for the life of the worker: it's immutable card data, and
// rebuilding it per game dwarfs the game itself.
const registry = createDefaultRegistry();

parentPort.on("message", ({ seed, weights, players, horizon, rollout, botOptions }) => {
  const { seats, measuredSeat: candidateSeat, decks } = tableFor(seed, players);

  const controllers = {};
  for (const seat of seats) {
    controllers[seat] =
      seat === candidateSeat
        ? new EvalBotController(seat, registry, {
            ...botOptions,
            weights,
            horizon,
            ...(rollout !== undefined ? { rollout } : {}),
          })
        : new HeuristicBotController(seat, registry);
  }

  // Time the candidate's own decisions: the search has to fit inside the
  // room's think pause, and the worst case is what matters there, not the
  // mean.
  const candidate = controllers[candidateSeat];
  const act = candidate.act.bind(candidate);
  let decisions = 0;
  let decisionMs = 0;
  let maxDecisionMs = 0;
  candidate.act = (view) => {
    const start = performance.now();
    try {
      return act(view);
    } finally {
      const ms = performance.now() - start;
      decisions += 1;
      decisionMs += ms;
      if (ms > maxDecisionMs) maxDecisionMs = ms;
    }
  };

  const startedAt = performance.now();
  try {
    const game = keepGame(engineLib, "bot:tune", {
      seed,
      registry,
      controllers,
      mulligans: true,
      rules: COMMANDER_RULES,
      decks: seats.map((player, i) => ({
        player,
        cards: decks[i].cards,
        commanders: decks[i].commanders,
      })),
    });
    game.advance();
    const ms = performance.now() - startedAt;
    finishGame();
    const winner = game.winner;
    parentPort.postMessage({
      seed,
      outcome: winner === null ? "draw" : winner === candidateSeat ? "win" : "loss",
      candidateDeck: decks[seats.indexOf(candidateSeat)].name,
      turns: game.state.turn.number,
      ms,
      decisions,
      decisionMs,
      maxDecisionMs,
    });
  } catch (error) {
    parentPort.postMessage({ seed, error: String(error?.message ?? error) });
  }
});

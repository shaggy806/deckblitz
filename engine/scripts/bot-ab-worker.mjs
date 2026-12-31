// Games of `bot-ab.mjs`, one per seed it is sent (`worker-pool.mjs`): the
// builds are imported once. Each game: the measured seat on the working build, every
// other seat on the baseline, the game itself run by the working build.

import { parentPort, workerData } from "node:worker_threads";

import { askedAfresh, importBuild } from "./baseline-build.mjs";
import { clockOf } from "./bot-clock.mjs";
import { finishGame, keepGame } from "./keep-game.mjs";
import { tableFor } from "./bot-seating.mjs";
import { watchGame } from "./watch.mjs";

const { working, baseline, bot, players, budget, watch } = workerData;
const W = await importBuild(working);
const B = await importBuild(baseline);
const regW = W.createDefaultRegistry();
const regB = B.createDefaultRegistry();

// --budget: a wall-clock budget per decision, each build's own live figure for `live`.
/** Thrown by a seat asked to act once the measured seat has lost. */
const MEASURED_SEAT_OUT = new Error("the measured seat is out");

const optionsOf = (lib) => clockOf(lib, budget);
const make = (lib, registry, seat) =>
  bot === "v1"
    ? new lib.HeuristicBotController(seat, registry)
    : new lib.EvalBotController(seat, registry, optionsOf(lib));

parentPort.on("message", (seed) => {
  const { seats, measuredSeat, decks } = tableFor(seed, players);
  // The bench scores only the measured seat, so once it has lost the game is
  // stopped: nothing after can change its result, the three-seat endgame that
  // follows is the slowest part of a game, and played on, a draw or a timeout
  // among the rest would score the lost seat an even share.
  let game;
  const out = () => game?.state.players[measuredSeat]?.hasLost === true;
  const controllers = {};
  for (const seat of seats) {
    const controller = seat === measuredSeat ? make(W, regW, seat) : askedAfresh(B, make(B, regB, seat));
    const act = controller.act.bind(controller);
    controller.act = (view) => {
      if (out()) throw MEASURED_SEAT_OUT;
      return act(view);
    };
    controllers[seat] = controller;
  }
  // The game as it plays, for the watch page (`watch.mjs`).
  if (watch) {
    watchGame({
      lib: W,
      registry: regW,
      seed,
      controllers,
      seats: seats.map((seat, i) => ({ seat, deck: decks[i].name, build: seat === measuredSeat ? "new" : "base" })),
      post: (message) => parentPort.postMessage(message),
    });
  }
  try {
    game = keepGame(W, "bot:ab", {
      seed,
      registry: regW,
      controllers,
      mulligans: true,
      rules: W.COMMANDER_RULES,
      decks: seats.map((player, i) => ({ player, cards: decks[i].cards, commanders: decks[i].commanders })),
    });
    game.advance();
    finishGame();
    const winner = game.winner;
    parentPort.postMessage({
      seed,
      outcome: winner === null ? "draw" : winner === measuredSeat ? "win" : "loss",
      seat: measuredSeat,
      turns: game.state.turn.number,
    });
  } catch (error) {
    finishGame();
    if (error === MEASURED_SEAT_OUT) {
      parentPort.postMessage({ seed, outcome: "loss", seat: measuredSeat, turns: game.state.turn.number, stopped: true });
      return;
    }
    parentPort.postMessage({ seed, outcome: "error", error: String(error?.message ?? error) });
  }
});

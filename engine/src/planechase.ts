/** What more than one part of the engine reads of a Planechase game (rule
 * 901, `docs/plans/planechase.md`): `Game`, a player's view of it, and the
 * bots. */
import { createRng } from "./primitives.js";
import { planarFace, type PlanarFace } from "./random-results.js";
import type { GameState } from "./state.js";

/** What the next roll of the planar die as the special action costs: {N}, N
 * the times the active player has taken it this turn (rule 901.9). */
export function planarRollCost(state: GameState): string {
  const rolls = state.planechase?.rolls;
  return `{${rolls?.turn === state.turn.number ? rolls.count : 0}}`;
}

/** `state` with its random stream moved to where the next draw puts the
 * planar die on `face`: how a bot looks at each way a roll can fall. The
 * state itself is left alone. */
export function withPlanarFace(state: GameState, face: PlanarFace): GameState {
  let seed = state.rngState;
  // A face comes up on one draw in six at worst, so a run this long without
  // it doesn't happen; the bound only keeps the loop honest.
  for (let tries = 0; tries < 1000; tries += 1) {
    if (planarFace(1 + Math.floor(createRng(seed).next() * 6)) === face) break;
    seed = (seed + 0x9e3779b9) >>> 0;
  }
  return { ...state, rngState: seed };
}

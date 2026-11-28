/**
 * Answering another player's loop shortcut (rule 732.2b,
 * `docs/plans/loop-shortcuts.md`): accept it, or shorten it to at most a
 * number of repeats, the point where this player means to do something else.
 * Asked of each other player in turn order after the proposer; once the last
 * has answered, `Game` takes the shortcut (732.2c).
 *
 * Every controller accepts: a bot has no plan for a loop of someone else's
 * that it would answer partway (the plan's "Not built"), and accepting is
 * what passing at every step of it would have done.
 */

import type { Action, LegalAction } from "../actions.js";
import { defineDecision } from "./define.js";

export const answerShortcut = defineDecision({
  kind: "answer-shortcut",

  hasSource: false,

  legal: (_ctx, awaiting): LegalAction[] => [
    { kind: "answer-shortcut", proposer: awaiting.proposer, times: awaiting.times, steps: awaiting.steps },
  ],

  whyCannot: (ctx, action, player): string | null => {
    const asked = `${player} is not being asked about a shortcut`;
    if (action.type !== "answer-shortcut") return asked;
    const awaiting = ctx.state.awaiting;
    if (awaiting === null || awaiting.kind !== "answer-shortcut" || awaiting.player !== player) return asked;
    if (action.stopAfter === undefined) return null;
    if (!Number.isSafeInteger(action.stopAfter) || action.stopAfter < 0) return `${action.stopAfter} is not a number of repeats`;
    if (action.stopAfter > awaiting.times) return `${action.stopAfter} is more than the ${awaiting.times} proposed`;
    return null;
  },

  apply: (host, action): void => {
    if (action.type !== "answer-shortcut") return;
    host.applyShortcutAnswer(action.player, action.stopAfter);
  },

  ask: (_controller, _view, _awaiting, player): Action => ({ type: "answer-shortcut", player }),

  autoAnswer: (_awaiting, player): Action => ({ type: "answer-shortcut", player }),

  // Not searched: every bot accepts (see the module comment).

  randomAnswer: (legal, player, rng): Action => {
    if (legal.kind !== "answer-shortcut" || rng.pickIndex(3) > 0) return { type: "answer-shortcut", player };
    return { type: "answer-shortcut", player, stopAfter: rng.pickIndex(legal.times + 1) };
  },
});

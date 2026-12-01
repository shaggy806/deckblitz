/**
 * Picking cards out of a zone you are being shown — the answer half of every
 * tutor, every "look at the top N", every graveyard recursion and every
 * impulse exile.
 *
 * The widest payload of any decision (the `AwaitingDecision` carries fourteen
 * fields) and one of the narrowest answers: of all that context, the choice
 * itself only needs what may be picked and how many. Everything else —
 * which zone the cards came from, where the picked ones go, where the rest
 * go, whether to shuffle, what to run afterwards — is the *raise* and the
 * *apply*, and stays on `Game`.
 *
 * That asymmetry is why only four fields are projected here. Four different
 * raise sites (`beginZoneChoice`, `beginLibrarySearch`, `impulseExile`,
 * `returnFromGraveyardByEffect`) produce this decision, and
 * `applyChooseFromZone` carries three statement orderings that matter —
 * revealing before moving, shuffling before a `library-top` destination, and
 * a **bare** `prepareForPriority` rather than the guarded one `applyScry`
 * uses. None of that moves.
 *
 * A fifth, `beginBehold`, asks a behold (rule 701.4a — "reveal a Dragon card
 * from your hand or choose a Dragon you control"): the one decision whose
 * shown cards span two zones, the chooser's hand and their permanents,
 * which a client draws side by side. The awaiting's `behold` routes the
 * answer to `Game.applyBehold` instead of a move; `destination` is
 * `"behold"`, or `"exile"` for the Champions' "behold … and exile it".
 *
 * A sixth, the `exile-from-zones` effect's `askExileFromZones`, spans three:
 * the chooser's permanents, hand and graveyard (Lich's Mastery, Nicol Bolas,
 * Dragon-God). Its `acrossZones` answer is kept (`keepChoice`) and exiled
 * with every other player's once all have chosen (rule 101.4).
 */

import type { Action, LegalAction } from "../actions.js";
import type { ObjectId } from "../primitives.js";
import { defineDecision } from "./define.js";
import { noDuplicates, subsetOf, withinRange } from "./shared/picks.js";
import { subsetsBetween } from "./shared/subsets.js";
import { completeTogether, fitsTogether, togetherViolation } from "../zone-choice-together.js";

export const chooseFromZone = defineDecision({
  kind: "choose-from-zone",

  hasSource: true,

  legal: (_ctx, awaiting): LegalAction[] => [
    {
      kind: "choose-from-zone",
      // `ids` is everything being shown; `eligible` is the subset that may be
      // picked. A tutor shows a whole library and lets you take one card of a
      // type, so the two genuinely differ.
      ids: [...awaiting.ids],
      eligible: [...awaiting.eligible],
      min: awaiting.min,
      max: awaiting.max,
      destination: awaiting.destination,
      ...(awaiting.restDestination !== undefined ? { split: true, rest: awaiting.restDestination } : {}),
      ...(awaiting.together !== undefined ? { together: awaiting.together } : {}),
      ...(awaiting.order === true ? { order: true } : {}),
      ...(awaiting.searchRest?.shuffle != null ? { shuffledIn: true as const } : {}),
      ...(awaiting.leftover === "shuffle" || awaiting.shufflesLater === true ? { search: true as const } : {}),
      ...(awaiting.forPlayer !== undefined ? { forPlayer: awaiting.forPlayer } : {}),
      ...(awaiting.prompt !== undefined ? { prompt: awaiting.prompt } : {}),
      // What the title can't say without (the prompt review, 2026-11-30):
      // picks enter tapped, where the cards not picked go, the spell a cost
      // pays for.
      ...(awaiting.enterTapped === true && awaiting.destination === "battlefield" ? { tapped: true as const } : {}),
      ...(awaiting.leftover === "hand" ||
      awaiting.leftover === "graveyard" ||
      awaiting.leftover === "bottom-random" ||
      awaiting.leftover === "bottom-any-order" ||
      awaiting.leftover === "exile"
        ? { leftover: awaiting.leftover }
        : {}),
      ...((awaiting.costExileFor ?? awaiting.costPutFor) !== undefined
        ? { forCostOf: (awaiting.costExileFor ?? awaiting.costPutFor)! }
        : {}),
      ...(awaiting.answerLabels !== undefined ? { answerLabels: awaiting.answerLabels } : {}),
      ...(awaiting.givesUp === true ? { givesUp: true as const } : {}),
      ...(awaiting.alsoTaken !== undefined ? { alsoTaken: [...awaiting.alsoTaken] } : {}),
      // A behold (rule 701.4a): hand cards and permanents at once. A pitch
      // cost's exile from the hand is asked as a plain exile.
      ...(awaiting.behold !== undefined && awaiting.behold.fromHand !== true ? { behold: true as const } : {}),
      // The Leylines' "begin the game with it on the battlefield" (rule 103.6a).
      // …and the companion revealed before the hands are drawn (rule 103.2b).
      ...(awaiting.openingHand !== undefined || awaiting.companion !== undefined ? { openingHand: true as const } : {}),
      // "Reveals three cards from their hand and you choose one of them".
      ...(awaiting.thenChooseFromRevealed !== undefined ? { revealForChoice: true as const } : {}),
    },
  ],

  whyCannot: (ctx, action, player): string | null => {
    if (action.type !== "choose-from-zone") {
      return `${player} is not being asked to choose from a zone`;
    }
    const awaiting = ctx.state.awaiting;
    if (
      awaiting === null ||
      awaiting.kind !== "choose-from-zone" ||
      awaiting.player !== player
    ) {
      return `${player} is not being asked to choose from a zone`;
    }
    const chosen = action.chosen;
    return (
      noDuplicates(chosen, `${player} chose the same card twice`) ??
      withinRange(
        chosen,
        awaiting.min,
        awaiting.max,
        (got, min, max) =>
          `${player} must choose between ${min} and ${max} card(s), chose ${got}`,
      ) ??
      subsetOf(
        chosen,
        awaiting.eligible,
        (id) => `${player} chose ${id}, not an eligible candidate`,
      ) ??
      // "…that share a land type": a rule over the set, not each card.
      (awaiting.together === undefined ? null : togetherViolation(awaiting.together, chosen))
    );
  },

  apply: (host, action): void => {
    if (action.type !== "choose-from-zone") return;
    host.applyChooseFromZone(action.player, action.chosen);
  },

  ask: (controller, view, awaiting, player): Action => {
    // Showing cards for someone else to choose among (Blackmail): the best
    // are the ones kept back, so a controller's ranking picks what to keep.
    if (awaiting.thenChooseFromRevealed !== undefined) {
      const keep = awaiting.eligible.length - awaiting.min;
      const kept = controller.chooseFromZone(view, awaiting.eligible, keep, keep);
      return { type: "choose-from-zone", player, chosen: awaiting.eligible.filter((id) => !kept.includes(id)) };
    }
    const picked = controller.chooseFromZone(view, awaiting.eligible, awaiting.min, awaiting.max);
    // A controller ranks cards one at a time; a set rule ("that share a land
    // type") turns its pick into the nearest one that obeys it.
    const chosen =
      awaiting.together === undefined
        ? picked
        : completeTogether(awaiting.together, picked, awaiting.eligible, awaiting.min, awaiting.max);
    return { type: "choose-from-zone", player, chosen };
  },

  /**
   * Every legal-sized subset, smallest first, with the eligible cards ranked
   * best-first before subsetting.
   *
   * The ranking matters more here than anywhere else: a tutor over a
   * sixty-card library has vastly more subsets than the cap allows, so what
   * survives truncation is whatever `order` put at the front. Without it the
   * bot would tutor for the first card in library order.
   */
  candidates: (legal, player, limit, helpers): Action[] => {
    if (legal.kind !== "choose-from-zone") return [];
    // Before the game a rollout to the end of a turn means nothing, as for
    // the mulligan: the opening hand's choice is v1's (all of them).
    if (legal.openingHand === true) return [];
    const together = legal.together;
    // What a cost exiles is given up, so the least valuable go first, as a
    // sacrifice's and a discard's do — a Champion's beheld card or
    // permanent too. A plain behold gives nothing up: any order serves.
    // Exiling our own cards gives up the least; another player's (a search
    // of their library — Extract) takes the best.
    const own = legal.forPlayer === undefined || legal.forPlayer === player;
    // Cards shown for someone else to choose among (Blackmail): the least
    // valuable go first too, the chooser taking one of them.
    // So too the cards a choice puts at stake (Sylvan Library's).
    const ranked =
      (legal.destination === "exile" && own) || legal.revealForChoice === true || legal.givesUp === true
        ? [...helpers.order(legal.eligible)].reverse()
        : helpers.order(legal.eligible);
    // A set rule drops the subsets that break it before the cap, so all the
    // cap keeps are legal.
    // Taking from another player's zones, as much as allowed comes first:
    // what's left there a rollout can't tell apart from what was taken.
    if (!own && together === undefined && legal.destination !== "hand" && legal.destination !== "discard") {
      const most = ranked.slice(0, legal.max);
      const rest = subsetsBetween(ranked, legal.min, legal.max, limit).filter(
        (chosen) => chosen.length !== most.length || chosen.some((id, i) => id !== most[i]),
      );
      return [most, ...rest].slice(0, limit).map((chosen) => ({ type: "choose-from-zone", player, chosen }));
    }
    const subsets =
      together === undefined
        ? subsetsBetween(ranked, legal.min, legal.max, limit)
        : subsetsBetween(ranked, legal.min, legal.max, Math.max(limit, 10_000))
            .filter((chosen) => fitsTogether(together, chosen))
            .slice(0, limit);
    return subsets.map((chosen) => ({ type: "choose-from-zone", player, chosen }));
  },

  randomAnswer: (legal, player, rng): Action => {
    const pool = [...legal.eligible];
    // How many to take is drawn with a bare `random()`, not `pickIndex` —
    // a different call shape from the draining loop below it, and one the
    // seed trajectory depends on keeping.
    const n = legal.min + Math.floor(rng.random() * (legal.max - legal.min + 1));
    const chosen: ObjectId[] = [];
    for (let i = 0; i < n && pool.length > 0; i += 1) {
      chosen.push(pool.splice(rng.pickIndex(pool.length), 1)[0]);
    }
    return {
      type: "choose-from-zone",
      player,
      chosen:
        legal.together === undefined
          ? chosen
          : completeTogether(legal.together, chosen, legal.eligible, legal.min, legal.max),
    };
  },
});

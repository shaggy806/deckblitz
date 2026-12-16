/** What a seat may think in `--budget work`, in the engine's milliseconds
 * (`src/work-meter.ts`): for a decision, for all of its own turn, and for all
 * of another player's. */
export const STANDARD = { each: 1000, own: 8000, others: 2500 };

/** `--budget` of a tool that surveys whole games: the work clock unless told
 * otherwise, so that every game ends in a minute or two and replays; `count`
 * for the search's own counts of simulations, `null` here. */
export const surveyBudget = (text) => (text === null || text === undefined ? "work" : text === "count" ? null : text);

/**
 * The clock a tool puts on a bot, as `EvalBotController` options: none
 * (`null`: counts of simulations), the wall clock (`live`, the rooms' own
 * second a decision, or milliseconds), or the engine's count of its own work
 * on which a game replays move for move: `work` ({@link STANDARD}), or
 * `work:1000,8000,2500` in other figures, or `work:1000` with none for a turn.
 */
export function clockOf(E, budget) {
  if (budget === null || budget === undefined) return {};
  if (!String(budget).startsWith("work")) {
    const ms = budget === "live" ? (E.LIVE_BOT_BUDGET_MS ?? 1000) : Number(budget);
    if (!Number.isFinite(ms) || ms <= 0) throw new Error(`--budget: "${budget}" is not milliseconds, "live" or "work"`);
    return { timeBudgetMs: ms };
  }
  const { each, own, others } = workOf(budget);
  if (E.workClock === undefined) throw new Error("--budget work: this build has no work clock (before 2026-12-15)");
  return { timeBudgetMs: each, now: E.workClock, ...(own === undefined ? {} : { turnBudgetMs: { own, others: others ?? own } }) };
}

/** The figures of a `work` budget. */
function workOf(budget) {
  if (budget === "work") return STANDARD;
  const [each, own, others = own] = budget.slice("work:".length).split(",").map(Number);
  if (![each, own ?? 1, others ?? 1].every((ms) => Number.isFinite(ms) && ms > 0)) throw new Error(`--budget: "${budget}" is not work:EACH or work:EACH,OWN,OTHERS`);
  return { each, own, others };
}

/** A budget as a report's heading says it. */
export function budgetWords(budget) {
  if (budget === null || budget === undefined) return "count budgets";
  if (budget === "live") return "the live rooms' clock";
  if (!String(budget).startsWith("work")) return `${budget} ms a decision`;
  const { each, own, others } = workOf(budget);
  return `the work clock, ${each} ms a decision${own === undefined ? "" : `, ${own} an own turn, ${others} another's`}`;
}

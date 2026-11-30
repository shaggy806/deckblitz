/**
 * What paying for a spell or ability would use, before the player commits to
 * it: the permanents the auto-payer would tap (or sacrifice, a Treasure) for
 * mana, and the mana it would spend from what's already floating. The client
 * shows it as a card in hand or an ability in a menu is hovered (2026-11-30,
 * the user: "highlight what permanents the autopayer would tap to cast"), and
 * warns where it would tap a permanent the player protects from the
 * auto-payer (`PermanentPreference.protectFromAutoPay`).
 *
 * Exact by construction: the offer is made an action with the plainest
 * choices (`RandomController` with its draws all 0: no optional cost, the
 * fewest modes, the least X) and played on a copy of the game, any question
 * on the way answered as plainly, and the copy's events read for the mana
 * abilities that resolved while paying (rule 601.2g-h, 602.2b) — the sources
 * `Game.payMana` chose, which is what the real cast will choose for the same
 * choices. The real game is never touched. A cast made with other choices (a
 * kicker, a bigger X, convoke) pays for those and may tap more.
 *
 * About 1-3 ms to copy and 2-3 ms to cast on a wide board (50-90 permanents,
 * `data/bot-positions/`, 2026-11-30), the copy made without the event log.
 * The room remembers each answer until the game changes, and the client asks
 * for a hand's offers in one request and keeps the answers
 * (`Room.paymentPreviewsFor`, App.tsx's `hoverPay`).
 */

import type { LegalAction } from "./actions.js";
import { RandomController } from "./controller.js";
import type { PlayerController } from "./controller.js";
import { Game } from "./game.js";
import type { ManaType } from "./mana.js";
import type { ObjectId, PlayerId } from "./primitives.js";

export interface PaymentPreview {
  /** The permanents whose mana abilities would pay, in the order used. */
  readonly sources: readonly ObjectId[];
  /** Mana that's already in the pool the payment would spend, by type. */
  readonly fromPool: Readonly<Partial<Record<ManaType, number>>>;
}

/** Questions answered on the way to paying before the preview gives up. */
const QUESTION_LIMIT = 20;

/** What paying for `legal`, one of `player`'s offers, would use; `null`
 * where it isn't a cast or an activation, or the copy refuses it. */
export function paymentPreview(game: Game, player: PlayerId, legal: LegalAction): PaymentPreview | null {
  if (legal.kind !== "cast-spell" && legal.kind !== "activate-ability") return null;
  const plain = (p: PlayerId): RandomController => new RandomController(p, () => 0);
  const action = plain(player).actionFor(legal);
  if (action.type !== "cast-spell" && action.type !== "activate-ability") return null;
  const controllers: Record<PlayerId, PlayerController> = {};
  for (const p of game.state.turnOrder) controllers[p] = plain(p);
  // Without the event log, which a long game makes the bulk of the state and
  // the copy needs none of (nothing in the rules reads it: bot simulations
  // empty it too): only the copy's own events are read below.
  const copy = Game.fromSnapshot({ ...game.state, eventLog: [] }, { registry: game.registry, controllers });
  const pool = (g: Game): Map<ManaType, number> => {
    const counts = new Map<ManaType, number>();
    for (const unit of g.state.players[player]?.manaPool ?? []) counts.set(unit.type, (counts.get(unit.type) ?? 0) + 1);
    return counts;
  };
  const poolBefore = pool(copy);
  try {
    copy.dispatch(action);
    // Modes, targets and X come before the costs (rule 601.2b-c): a question
    // the cast asks on the way is answered by the plain controllers.
    for (let i = 0; i < QUESTION_LIMIT && copy.state.awaiting !== null && !copy.state.result.over; i += 1) {
      copy.advanceUntil((s) => s.awaiting === null);
    }
  } catch {
    return null;
  }
  const sources: ObjectId[] = [];
  const self = legal.kind === "activate-ability" ? legal.source : undefined;
  for (const event of copy.state.eventLog) {
    if (event.type !== "mana-ability-resolved" || event.player !== player) continue;
    // An ability's own `{T}: Add …` is its cost, not the auto-payer's pick.
    if (event.object === self || sources.includes(event.object)) continue;
    sources.push(event.object);
  }
  const fromPool: Partial<Record<ManaType, number>> = {};
  const poolAfter = pool(copy);
  for (const [type, before] of poolBefore) {
    const spent = before - (poolAfter.get(type) ?? 0);
    if (spent > 0) fromPool[type] = spent;
  }
  return { sources, fromPool };
}

/**
 * Telling when tokens split off a stack can be folded back together during a
 * turn — the pure half of `Game.refoldSplitTokens` (docs/plans/
 * token-stack-choices.md, "Folding back").
 *
 * A token stack (`GameObject.stackCount`) is a representation, not a rule:
 * every token in it is its own object (rule 111.1), so grouping them may never
 * change what happens. The end-of-turn fold (`Game.recompactTokens`) can
 * compare on `tokenFoldKey`, because what it leaves out — what happened to a
 * token this turn — stops mattering as the turn ends. Mid-turn it still
 * matters ("each creature that attacked this turn", "dealt damage by this
 * creature this turn"), so a fold then needs two tokens to be the same in
 * *everything*, and a token the rest of the game names by id to stay where
 * it is named.
 */

import type { JournalKind } from "./journal.js";
import type { ObjectId } from "./primitives.js";
import type { GameObject, GameState } from "./state.js";

/** JSON with every object's keys sorted, so two plain values that are equal
 * compare equal as strings however their fields were added (a token given a
 * +1/+1 counter and then a -1/-1 counter against one given them the other
 * way round). Fields holding `undefined` are left out, as in `JSON.stringify`. */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v ?? null)).join(",")}]`;
  const record = value as Record<string, unknown>;
  const parts: string[] = [];
  for (const key of Object.keys(record).sort()) {
    const v = record[key];
    if (v === undefined) continue;
    parts.push(`${JSON.stringify(key)}:${stableStringify(v)}`);
  }
  return `{${parts.join(",")}}`;
}

/**
 * Everything about a token object, as one string, except what differs between
 * interchangeable members of one stack: its `id`, its `stackCount`, and the
 * `splitFromStack` mark. Two tokens with the same shape can't be told apart
 * by anything the game reads — their counters, damage, modifiers and
 * timestamps, and every per-turn record (attacked this turn, damage dealt to
 * it this turn, abilities used this turn).
 */
export function exactTokenShape(o: GameObject, state: GameState): string {
  const { id: _id, stackCount: _count, splitFromStack: _split, splitFrom: _from, ...rest } = o;
  return `${stableStringify(rest)}|${journalShape(o, state)}`;
}

/** The journal kinds a card asks about one object by ("a creature you put a
 * +1/+1 counter on this turn", "the first time it became tapped this turn"),
 * each recorded on the token itself: two tokens differing in them aren't
 * interchangeable, though the journal names neither (`COUNT_ONLY_HISTORY`). */
const PER_OBJECT_KINDS: ReadonlySet<JournalKind> = new Set<JournalKind>([
  "counters-put",
  "tapped",
  "targeted",
  "saddled",
  "activated",
  "triggered",
  "fought",
  // Season of the Witch's "except for creatures that couldn't attack": a
  // token split off a stack takes the stack's record (`Game.splitOneFromStack`).
  "could-attack",
]);

/** What this turn's journal says of `o` itself, in its stint, by the
 * per-object kinds — without amounts, which scale with a stack's size. */
function journalShape(o: GameObject, state: GameState): string {
  const stint = o.zoneChangeCount ?? 0;
  const marks: string[] = [];
  for (const e of state.journal?.entries ?? []) {
    if (e.turn !== state.turn.number || e.object !== o.id || e.stint !== stint || !PER_OBJECT_KINDS.has(e.kind)) continue;
    // An ability key names the object itself; only which ability it is says
    // anything about the token (`Game.usageKey`, `Game.onceKey`).
    const which = e.ability === undefined ? "" : e.ability.slice(e.ability.indexOf("#") + 1);
    marks.push(`${e.kind}:${e.counter ?? ""}:${e.player ?? ""}:${e.how ?? ""}:${which}`);
  }
  return marks.sort().join(",");
}

/** Fields holding snapshots of things that have left a zone — a spell as it
 * last was on the stack, a permanent as it last existed, an ability kept to
 * be copied. Each is read only by something already waiting when it was
 * taken (a storm copy, a cast trigger, a leaves-the-battlefield trigger
 * reading "enchanted creature"), and `Game.refoldSplitTokens` runs only once
 * nothing is waiting, so the ids inside them name nothing anyone will look
 * up. Counting them kept apart every two tokens a spell had targeted. */
const SNAPSHOT_STATE_FIELDS: ReadonlySet<string> = new Set(["ceasedTokens", "departedAbilities"]);
const SNAPSHOT_OBJECT_FIELDS: ReadonlySet<string> = new Set(["lastOnStack", "earlierOnStack", "lastKnown", "earlierLastKnown"]);
/** An object's own bookkeeping that names another only for the client
 * (`GameObject.splitFrom`): nothing in the game looks it up. */
const CLIENT_ONLY_OBJECT_FIELDS: ReadonlySet<string> = new Set(["splitFrom"]);

/** Journal kinds whose ids hold no token apart: damage is read by amount and
 * colour, and counters put, tappings, targetings, saddlings and limited
 * activations and triggers by each token's own record, which
 * `exactTokenShape` compares instead (`PER_OBJECT_KINDS`). Not `attacked`: it holds each creature that attacked this turn once, by
 * object, so a second combat's declaration is told from a first one's —
 * two tokens that attacked folded into one would attack again as that one
 * and a fresh token split off it, and Windbrisk Heights would count three
 * creatures for two. Every token that attacked stays its own object until
 * cleanup. */
const COUNT_ONLY_HISTORY: ReadonlySet<JournalKind> = new Set<JournalKind>(["damage", ...PER_OBJECT_KINDS]);

/**
 * Every object id the rest of the game state names: other objects' fields
 * (an Aura's host, an exiled card's exiler, a modifier's source), delayed
 * triggers, prevention shields, anything waiting, and the turn's history of
 * what entered, attacked, died, was sacrificed or exiled
 * (this turn's journal entries, read by matching each entry's object). Left
 * out: the zone lists (where
 * things are, not what refers to them), the event log (what has already
 * happened), each object's own `id`, the snapshots of things that left a
 * zone, the history kept only to count (`COUNT_ONLY_HISTORY`), and cards in
 * a library, which name nothing (each is a new object, rule 400.7).
 *
 * A token named here may not be folded *into* another one, since the name
 * would then point at nothing: Thalisse, Reverent Medium counts the tokens
 * that entered this turn by the objects the history names. It may still
 * absorb others (`Game.refoldSplitTokens`), since the history keeps its own
 * count. Keys of id-keyed records (`publicStints`) aren't read: they're
 * bookkeeping about the object itself, not references to it.
 */
export function referencedObjectIds(state: GameState): Set<ObjectId> {
  const seen = new Set<ObjectId>();
  const walk = (value: unknown): void => {
    if (typeof value === "string") {
      if (value.startsWith("obj-")) seen.add(value as ObjectId);
      return;
    }
    if (value === null || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    for (const item of Object.values(value)) walk(item);
  };
  for (const [key, value] of Object.entries(state)) {
    if (key === "zones" || key === "eventLog" || key === "objects" || key === "players" || key === "journal") continue;
    if (SNAPSHOT_STATE_FIELDS.has(key)) continue;
    walk(value);
  }
  for (const seat of Object.values(state.players)) walk(seat);
  // The journal names objects by id, but earlier turns' reads match each as
  // it was (`was`), so only this turn's entries hold a token apart, and only
  // their objects, not the snapshots.
  for (const entry of state.journal?.entries ?? []) {
    if (entry.turn !== state.turn.number || COUNT_ONLY_HISTORY.has(entry.kind)) continue;
    if (entry.object !== undefined) seen.add(entry.object);
    if (entry.target?.kind === "object") seen.add(entry.target.object);
  }
  for (const object of Object.values(state.objects)) {
    if (object.zone === "library") continue;
    for (const [key, value] of Object.entries(object)) {
      if (key !== "id" && !SNAPSHOT_OBJECT_FIELDS.has(key) && !CLIENT_ONLY_OBJECT_FIELDS.has(key)) walk(value);
    }
  }
  return seen;
}

/**
 * The engine's own order for one player's simultaneous triggered abilities
 * (rule 603.3b: "each player, in APNAP order, puts triggered abilities they
 * control on the stack in any order they choose"). Every bot, and every
 * player who doesn't order their own (`GameState.ordersOwnTriggers`), gets
 * this order; a player who does is offered it first.
 *
 * Any order is legal, so this only has to be a good one. Each trigger's
 * ability is read for what it adds to (`gives`) and what it reads, among a
 * few resources: the board's permanents, power and toughness, counters, the
 * hand, the library's top, the graveyard and its controller's life. A
 * trigger that adds to something resolves before one that reads it and is
 * better off with more (Lathliss's Dragon token before Dragon Tempest counts
 * Dragons; Canyon Jerboa's +1/+1 before Tifa Lockhart doubles her power; a
 * scry before a draw; a draw before a discard), and after one that is better
 * off with less (hellbent's "no cards in hand" before a draw). Pairs with no
 * such tie, or ties both ways, keep the order they triggered in.
 *
 * Placed first, so resolving last: an ability marked `stackFirst` (evoke's
 * sacrifice) and any that sacrifices its own source — the rest of its
 * controller's triggers of the moment resolve while it's still there, which
 * is never worse (the evoke rulings: a "for as long as" or "until it leaves"
 * effect would otherwise end before it began).
 *
 * Pure, and read only off the ability definitions, so every machine in a
 * replicated room (`docs/plans/replicated-rooms.md`) comes out the same.
 */

export type OrderResource = "board" | "pt" | "counters" | "hand" | "library" | "graveyard" | "life";

export interface TriggerOrderFacts {
  /** What resolving it adds to or improves. */
  readonly gives: ReadonlySet<OrderResource>;
  /** What it reads and is better off with more of: resolve after a giver. */
  readonly wantsMore: ReadonlySet<OrderResource>;
  /** What it reads and is better off with less of: resolve before a giver. */
  readonly wantsLess: ReadonlySet<OrderResource>;
  /** It sacrifices its own source: resolve after its controller's others. */
  readonly last: boolean;
}

const NONE: TriggerOrderFacts = { gives: new Set(), wantsMore: new Set(), wantsLess: new Set(), last: false };

const cache = new WeakMap<object, TriggerOrderFacts>();

/** What one triggered ability's definition (its whole object) gives and reads. */
export function triggerOrderFacts(ability: unknown): TriggerOrderFacts {
  if (ability === null || typeof ability !== "object") return NONE;
  const known = cache.get(ability);
  if (known !== undefined) return known;
  const gives = new Set<OrderResource>();
  const wantsMore = new Set<OrderResource>();
  const wantsLess = new Set<OrderResource>();
  let last = false;
  const seen = new Set<object>();
  const walk = (node: unknown): void => {
    if (node === null || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    switch (obj.kind) {
      case "create-token":
      case "create-token-copy":
      case "put-onto-battlefield":
      case "become-copy":
        gives.add("board");
        break;
      case "modify-pt":
      case "modify-pt-all":
        gives.add("pt");
        break;
      case "double-pt-all":
        gives.add("pt");
        wantsMore.add("pt");
        break;
      case "add-counter":
      case "add-counter-all":
        gives.add("counters");
        if (obj.counter === "+1/+1") gives.add("pt");
        break;
      case "proliferate":
      case "double-counters":
      case "double-counters-all":
        gives.add("counters");
        gives.add("pt");
        wantsMore.add("counters");
        break;
      case "draw":
        gives.add("hand");
        wantsMore.add("library");
        break;
      case "scry":
        gives.add("library");
        break;
      case "surveil":
        gives.add("library");
        gives.add("graveyard");
        break;
      case "mill":
        gives.add("graveyard");
        break;
      case "discard":
        gives.add("graveyard");
        wantsMore.add("hand");
        break;
      case "gain-life":
        gives.add("life");
        break;
      case "look-and-choose":
        // What it chooses among: a hand (Nick Fury's creature put onto the
        // battlefield from it, after a draw offers more to choose from), a
        // graveyard, or a library's top.
        wantsMore.add(
          obj.zone === "hand" ? "hand" : obj.zone === "graveyard" || obj.zone === "graveyards" ? "graveyard" : "library",
        );
        if (obj.destination === "battlefield") gives.add("board");
        break;
      case "explore":
      case "discover":
      case "cascade":
        wantsMore.add("library");
        break;
      case "sacrifice-source":
        last = true;
        break;
      case "controls":
        wantsMore.add("board");
        break;
      case "aggregate":
        wantsMore.add("board");
        wantsMore.add("pt");
        break;
      case "hand-size":
        (obj.atMost !== undefined && obj.atLeast === undefined ? wantsLess : wantsMore).add("hand");
        break;
      case "life-total":
        if (obj.who === undefined || obj.who === "you") {
          (obj.atMost !== undefined && obj.atLeast === undefined ? wantsLess : wantsMore).add("life");
        }
        break;
      default:
        break;
    }
    for (const [key, value] of Object.entries(obj)) {
      switch (key) {
        case "countOf":
        case "typeCountOf":
        case "devotionTo":
          wantsMore.add("board");
          break;
        case "powerOf":
        case "toughnessOf":
        case "basePowerOf":
          wantsMore.add("pt");
          break;
        case "countersOn":
        case "allCounters":
          wantsMore.add("counters");
          break;
        case "cardsInHand":
          wantsMore.add("hand");
          break;
        case "countInGraveyard":
        case "cardTypesInGraveyard":
        case "graveyardSize":
          wantsMore.add("graveyard");
          break;
        case "lifeTotal":
          wantsMore.add("life");
          break;
        case "power":
        case "toughness": {
          // A filter's bound (Aradesh's "if it has power 4 or more").
          const op = value !== null && typeof value === "object" ? (value as { op?: unknown }).op : undefined;
          if (op === "gte" || op === "gt") wantsMore.add("pt");
          else if (op === "lte" || op === "lt") wantsLess.add("pt");
          break;
        }
        default:
          break;
      }
      walk(value);
    }
  };
  walk(ability);
  const facts: TriggerOrderFacts = { gives, wantsMore, wantsLess, last };
  cache.set(ability, facts);
  return facts;
}

const overlap = (a: ReadonlySet<OrderResource>, b: ReadonlySet<OrderResource>): number => {
  let n = 0;
  for (const r of a) if (b.has(r)) n += 1;
  return n;
};

/** How much `a` would rather resolve before `b`. */
const pull = (a: TriggerOrderFacts, b: TriggerOrderFacts): number =>
  overlap(a.gives, b.wantsMore) + overlap(a.wantsLess, b.gives);

/**
 * The order to put one player's triggers on the stack — the first placed
 * resolves last — as indices into `facts`, which are in the order the
 * triggers triggered. `first[i]` marks one placed before all the rest
 * (`stackFirst`); one whose facts say `last` is placed there too.
 */
export function triggerPlacementOrder(
  facts: readonly TriggerOrderFacts[],
  first: readonly boolean[] = [],
): number[] {
  const n = facts.length;
  const early = facts.map((f, i) => first[i] === true || f.last);
  const rest: number[] = [];
  for (let i = 0; i < n; i += 1) if (!early[i]) rest.push(i);
  // `mustFollow[j]`: the triggers placed before j — those j resolves before.
  const mustFollow = new Map<number, number[]>(rest.map((j) => [j, []]));
  for (const i of rest) {
    for (const j of rest) {
      if (i !== j && pull(facts[j], facts[i]) > pull(facts[i], facts[j])) mustFollow.get(j)!.push(i);
    }
  }
  // Between triggers with no tie the model can read, what only reads is
  // placed first and what only adds last, so an adder still resolves before
  // a reader the walk can't see; then the order they triggered.
  const tier = (f: TriggerOrderFacts): number =>
    f.gives.size === 0 && f.wantsMore.size + f.wantsLess.size > 0 ? 0 : f.gives.size > 0 && f.wantsMore.size + f.wantsLess.size === 0 ? 2 : 1;
  const byTier = [...rest].sort((a, b) => tier(facts[a]) - tier(facts[b]) || a - b);
  const placed = new Set<number>();
  const out: number[] = [];
  while (out.length < rest.length) {
    const ready =
      byTier.find((j) => !placed.has(j) && mustFollow.get(j)!.every((i) => placed.has(i))) ??
      // A cycle (three triggers each wanting to precede the next): the
      // first left goes, as it would with no ties at all.
      byTier.find((j) => !placed.has(j))!;
    placed.add(ready);
    out.push(ready);
  }
  return [...early.flatMap((e, i) => (e ? [i] : [])), ...out];
}

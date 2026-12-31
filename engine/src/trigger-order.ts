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
 * One that hits a player, or may, resolves before one that makes a copy of
 * its own source: the copy can set the same two off again, and with the copy
 * first each time the hits wait under a loop that never ends and the game is
 * a draw (rule 104.4b). Polyraptor and Marauding Raptor under Wrathful
 * Raptors drew games they had won (`bot:commanders`, 2026-12-31).
 *
 * Placed first, so resolving last: an ability marked `stackFirst` (evoke's
 * sacrifice) and any that sacrifices its own source — the rest of its
 * controller's triggers of the moment resolve while it's still there, which
 * is never worse (the evoke rulings: a "for as long as" or "until it leaves"
 * effect would otherwise end before it began).
 *
 * And a delayed ability that only takes away what was named as it was made
 * ("sacrifice it at the beginning of the next end step": Sneak Attack,
 * Kiki-Jiki, encore) resolves after what may still use it, and before what
 * counts the dead or a graveyard: Industrial Advancement eats the token that
 * is going anyway, not the creature that made it.
 *
 * Pure, and read only off the ability definitions, so every machine in a
 * replicated room (`docs/plans/replicated-rooms.md`) comes out the same.
 */

export type OrderResource = "board" | "pt" | "counters" | "hand" | "library" | "graveyard" | "life";

/** A player's "order my own triggers" setting: always asked (`true`), never
 * (`false`, the default), or only where the engine's own order can't settle
 * it (`triggerOrderConflict`). */
export type TriggerOrderSetting = boolean | "when-it-matters";

/** `player`'s setting, as `GameState` keeps it. */
export const triggerOrderSetting = (
  state: { readonly ordersOwnTriggers?: readonly string[]; readonly ordersTriggersWhenItMatters?: readonly string[] },
  player: string,
): TriggerOrderSetting =>
  (state.ordersOwnTriggers ?? []).includes(player)
    ? true
    : (state.ordersTriggersWhenItMatters ?? []).includes(player)
      ? "when-it-matters"
      : false;

export interface TriggerOrderFacts {
  /** What resolving it adds to or improves. */
  readonly gives: ReadonlySet<OrderResource>;
  /** What it reads and is better off with more of: resolve after a giver. */
  readonly wantsMore: ReadonlySet<OrderResource>;
  /** What it reads and is better off with less of: resolve before a giver. */
  readonly wantsLess: ReadonlySet<OrderResource>;
  /** It sacrifices its own source: resolve after its controller's others. */
  readonly last: boolean;
  /** A delayed ability that only takes away what was named as it was made:
   * resolve after its controller's others, but before one that `readsGone`. */
  readonly expires: boolean;
  /** It reads what has died or left this turn, or a graveyard. */
  readonly readsGone: boolean;
  /** It deals damage or takes life from someone but its controller. */
  readonly strikes: boolean;
  /** It makes a token that's a copy of its own source. */
  readonly copiesItself: boolean;
  /** The filters of its choices of a card from the hand to put onto the
   * battlefield (Avengers Quinjet's Hero creature card): which card it'll be
   * is the player's, and can decide which order is better. */
  readonly putsFromHand: readonly unknown[];
  /** The sizes in which what triggered it has to be greater than its own
   * source, which it makes bigger (evolve). That is asked again as it resolves
   * (rule 702.100a), so of one permanent's for several creatures at once the
   * smallest's resolves first (`Game`'s `placeBiggestFirst`). Empty for every
   * other ability. */
  readonly outgrown: readonly SizeRead[];
}

type SizeRead = "power" | "toughness";

const NONE: TriggerOrderFacts = {
  gives: new Set(),
  wantsMore: new Set(),
  wantsLess: new Set(),
  last: false,
  expires: false,
  readsGone: false,
  strikes: false,
  copiesItself: false,
  putsFromHand: [],
  outgrown: [],
};

const cache = new WeakMap<object, TriggerOrderFacts>();

/** The effects that do nothing but take their target off the battlefield. */
const TAKES_AWAY: ReadonlySet<unknown> = new Set(["sacrifice-target", "exile", "destroy", "return-to-hand"]);

/** The names, of a field or a value, that read what has died or left this
 * turn, or a graveyard. Not read inside an ability's `targets`: those are
 * chosen as it goes on the stack, before anything resolves. */
const READS_GONE = /died-?this-?turn|left-?this-?turn|graveyard|^died|^dies|^left-battlefield/i;

/** Whether `ability` is a delayed one (`DelayedTriggeredAbility`, the only
 * kind that keeps its source's name) that does nothing but take away what was
 * named as it was made. */
function takesNamedAway(ability: object): boolean {
  const { sourceName, effect } = ability as { readonly sourceName?: unknown; readonly effect?: unknown };
  if (typeof sourceName !== "string" || effect === null || typeof effect !== "object") return false;
  type Took = { readonly kind?: unknown; readonly from?: unknown };
  const { kind, effect: each } = effect as Took & { readonly effect?: Took | null };
  const took = kind === "for-each-target" ? each : (effect as Took);
  // A card returned to hand from a graveyard (Liesa, Forgotten Archangel) is
  // one gained.
  return TAKES_AWAY.has(took?.kind) && (took?.from === undefined || took.from === "battlefield");
}

/** The sizes in which `filter` asks for more than the ability's own source has
 * ("if that creature has greater power or toughness than this creature"). */
function greaterThanSource(filter: unknown): readonly SizeRead[] {
  if (filter === null || typeof filter !== "object") return [];
  const { anyOf, ...asked } = filter as { readonly anyOf?: readonly unknown[] } & { readonly [size in SizeRead]?: unknown };
  const more = (size: SizeRead): boolean => {
    const bound = asked[size] as { readonly op?: unknown; readonly n?: { readonly amount?: Record<string, unknown> } } | undefined;
    return bound?.op === "gt" && bound.n?.amount?.[`${size}Of`] === "source";
  };
  return [...(["power", "toughness"] as const).filter(more), ...(anyOf ?? []).flatMap(greaterThanSource)];
}

/** What one triggered ability's definition (its whole object) gives and reads. */
export function triggerOrderFacts(ability: unknown): TriggerOrderFacts {
  if (ability === null || typeof ability !== "object") return NONE;
  const known = cache.get(ability);
  if (known !== undefined) return known;
  const gives = new Set<OrderResource>();
  const wantsMore = new Set<OrderResource>();
  const wantsLess = new Set<OrderResource>();
  let last = false;
  let readsGone = false;
  let strikes = false;
  let copiesItself = false;
  const putsFromHand: unknown[] = [];
  const outgrown: SizeRead[] = [];
  const seen = new Set<object>();
  const walk = (node: unknown, aimed: boolean): void => {
    if (node === null || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const item of node) walk(item, aimed);
      return;
    }
    const obj = node as Record<string, unknown>;
    switch (obj.kind) {
      case "damage":
        if (obj.who !== "you" && obj.target !== "source") strikes = true;
        break;
      case "lose-life":
        // With no one named it is its controller who loses it.
        if ((obj.who !== undefined && obj.who !== "you") || typeof obj.target === "number") strikes = true;
        break;
      case "create-token-copy":
        if (obj.of === "source") copiesItself = true;
        gives.add("board");
        break;
      case "create-token":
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
      case "discard-hand":
        // Our own: a card drawn first is only one more thrown away (Case of
        // the Crimson Pulse beside Phyrexian Arena). A wheel that draws as
        // many as it discards loses nothing by going first either.
        gives.add("graveyard");
        if (obj.who === "you") wantsLess.add("hand");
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
        if (obj.destination === "battlefield") {
          gives.add("board");
          if (obj.zone === "hand") putsFromHand.push(obj.filter);
        }
        break;
      case "explore":
      case "discover":
      case "cascade":
        wantsMore.add("library");
        break;
      case "sacrifice-source":
        last = true;
        break;
      case "trigger-object":
        outgrown.push(...greaterThanSource(obj.filter));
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
      if (!aimed && key !== "text" && (READS_GONE.test(key) || (typeof value === "string" && READS_GONE.test(value)))) readsGone = true;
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
      walk(value, aimed || key === "targets");
    }
  };
  walk(ability, false);
  const facts: TriggerOrderFacts = {
    gives,
    wantsMore,
    wantsLess,
    last,
    expires: takesNamedAway(ability),
    readsGone,
    strikes,
    copiesItself,
    putsFromHand,
    outgrown: gives.has("pt") ? outgrown : [],
  };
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
  overlap(a.gives, b.wantsMore) +
  overlap(a.wantsLess, b.gives) +
  ((a.expires && b.readsGone) || (b.expires && !a.expires && !a.readsGone) ? 1 : 0) +
  (a.strikes && b.copiesItself ? 1 : 0);

const RESOURCES: readonly OrderResource[] = ["board", "pt", "counters", "hand", "library", "graveyard", "life"];

/** All that the order asks of `facts` ({@link pull} and the tier), as one
 * number: two that say the same are one kind, whichever abilities they're of. */
function orderKind(facts: TriggerOrderFacts): number {
  let kind = (facts.expires ? 2 : 0) + (facts.readsGone ? 1 : 0) + (facts.strikes ? 4 : 0) + (facts.copiesItself ? 8 : 0);
  for (const set of [facts.gives, facts.wantsMore, facts.wantsLess]) {
    for (const r of RESOURCES) kind = kind * 2 + (set.has(r) ? 1 : 0);
  }
  return kind;
}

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
  const early = facts.map((f, i) => first[i] === true || f.last);
  // Between triggers with no tie the model can read, what only reads is
  // placed first and what only adds last, so an adder still resolves before
  // a reader the walk can't see; then the order they triggered.
  const tier = (f: TriggerOrderFacts): number =>
    f.gives.size === 0 && f.wantsMore.size + f.wantsLess.size > 0 ? 0 : f.gives.size > 0 && f.wantsMore.size + f.wantsLess.size === 0 ? 2 : 1;
  // **By kind, not by trigger.** Nothing but the facts and the order they
  // triggered in is asked, so those whose facts say the same stand in line as
  // one kind, however many they are: the triggers of one ability, and as many
  // delayed or reflexive ones, each a record of its own. Compared one with one, 17,000 triggers of 132 Nesting Dovehawks
  // took 11 of the 14 seconds the populate that made them did (2026-12-23).
  interface Kind {
    readonly facts: TriggerOrderFacts;
    readonly tier: number;
    /** Its triggers, in the order they triggered, and how many are placed. */
    readonly triggers: number[];
    placed: number;
    /** The kinds placed before it: those it resolves before. */
    readonly mustFollow: Kind[];
  }
  const kinds = new Map<number, Kind>();
  // Most share the very object (`triggerOrderFacts` keeps one an ability).
  const kindOf = new Map<TriggerOrderFacts, Kind>();
  facts.forEach((f, i) => {
    if (early[i]) return;
    let kind = kindOf.get(f);
    if (kind === undefined) {
      const key = orderKind(f);
      kind = kinds.get(key) ?? { facts: f, tier: tier(f), triggers: [], placed: 0, mustFollow: [] };
      kinds.set(key, kind);
      kindOf.set(f, kind);
    }
    kind.triggers.push(i);
  });
  let left = [...kinds.values()];
  for (const a of left) {
    for (const b of left) if (a !== b && pull(a.facts, b.facts) > pull(b.facts, a.facts)) a.mustFollow.push(b);
  }
  const next = (kind: Kind): number => kind.triggers[kind.placed];
  const leads = (a: Kind, b: Kind): boolean => a.tier < b.tier || (a.tier === b.tier && next(a) < next(b));
  const out: number[] = [];
  while (left.length > 0) {
    const ready = left.filter((kind) => kind.mustFollow.every((before) => before.placed === before.triggers.length));
    // A cycle (three triggers each wanting to precede the next): the first
    // left goes, as it would with no ties at all.
    const kind = (ready.length > 0 ? ready : left).reduce((best, other) => (leads(other, best) ? other : best));
    // Its triggers go one after another until another kind's comes first,
    // which only one just freed or triggered between them can.
    const rivals = (ready.length > 0 ? ready : left).filter((other) => other !== kind && other.tier === kind.tier);
    const until = rivals.reduce((least, other) => Math.min(least, next(other)), Infinity);
    do {
      out.push(next(kind));
      kind.placed += 1;
    } while (ready.length > 0 && kind.placed < kind.triggers.length && next(kind) < until);
    if (kind.placed === kind.triggers.length) left = left.filter((other) => other !== kind);
  }
  return [...early.flatMap((e, i) => (e ? [i] : [])), ...out];
}

/** What a card in hand has a triggered ability for, among the events another
 * trigger's `gives` can cause. */
export type HandTriggerEvent = "draws" | "enters" | "gains-life";

const EVENT_OF: Partial<Record<OrderResource, { readonly event: HandTriggerEvent; readonly noun: string }>> = {
  hand: { event: "draws", noun: "draw" },
  board: { event: "enters", noun: "permanent entering" },
  life: { event: "gains-life", noun: "life gain" },
};

/** One of a player's waiting triggers, as `triggerOrderConflict` reads it. */
export interface TriggerOrderItem {
  /** The card it's from, for the question. */
  readonly name: string;
  /** Which ability it is, the same for its copies from different sources (two
   * Evolution Sages'). */
  readonly ability: string;
  readonly facts: TriggerOrderFacts;
  /** Placed first by the engine whatever else waits (`stackFirst`). */
  readonly first: boolean;
  /** Its source's resolution priority (`PermanentPreference`): two at
   * different levels are already ordered by the player. 0 where none. */
  readonly level?: number;
}

/**
 * Why the engine's own order can't settle one player's waiting triggers —
 * the question put to a player who orders their own only when it matters —
 * or `null` where it can. Two cases:
 *
 * - Two triggers each change what the other reads (proliferate beside a
 *   doubling of counters): which goes first changes the result, and neither
 *   way is better on the abilities alone. Not two of one ability: most go
 *   in either order to the same effect however much each reads what the
 *   other gives (two Evolution Sages' proliferate), the game's own order is
 *   the best for evolve (`outgrown`), and the dialog has them as one row.
 * - One puts a card from the hand onto the battlefield and another adds to
 *   something a card it could put triggers on (Avengers Quinjet and Kindred
 *   Discovery's draw, with Iron Man, Armored Avenger in hand: put first, Iron
 *   Man sees the draw; drawn first, the choice is among more cards). Only the
 *   hand says, so `handTriggers(i, filter)` names the cards trigger `i` could
 *   put and the events each has a triggered ability for.
 */
export function triggerOrderConflict(
  items: readonly TriggerOrderItem[],
  handTriggers: (index: number, filter: unknown) => readonly { readonly name: string; readonly on: ReadonlySet<HandTriggerEvent> }[],
): string | null {
  const open = items.map((t, i) => (t.first || t.facts.last ? -1 : i)).filter((i) => i >= 0);
  // Two the player's resolution priorities already order aren't asked about,
  // nor two copies of one ability.
  const settled = (i: number, j: number): boolean =>
    (items[i].level ?? 0) !== (items[j].level ?? 0) || items[i].ability === items[j].ability;
  // The first of each kind, one ability at one priority, stands for them all:
  // compared one with one, thousands of triggers are millions of pairs.
  const firsts = new Map<string, number>();
  for (const i of open) {
    const kind = `${items[i].level ?? 0}|${items[i].ability}`;
    if (!firsts.has(kind)) firsts.set(kind, i);
  }
  const kinds = [...firsts.values()];
  const clash = (a: TriggerOrderFacts, b: TriggerOrderFacts): boolean => pull(a, b) > 0 && pull(b, a) > 0;
  // Only those whose facts clash with some other's, or their own, are compared
  // one with one: as many delayed abilities are as many kinds here, and mostly
  // say the same.
  const said = new Map<number, TriggerOrderFacts>();
  for (const i of kinds) said.set(orderKind(items[i].facts), items[i].facts);
  const clashing = new Set([...said].flatMap(([kind, a]) => ([...said.values()].some((b) => clash(a, b)) ? [kind] : [])));
  const compared = kinds.filter((i) => clashing.has(orderKind(items[i].facts)));
  for (const i of compared) {
    for (const j of compared) {
      if (i < j && !settled(i, j) && clash(items[i].facts, items[j].facts)) {
        return `${items[i].name} and ${items[j].name} each change what the other uses, so the order changes the result.`;
      }
    }
  }
  for (const i of open) {
    for (const filter of items[i].facts.putsFromHand) {
      const cards = handTriggers(i, filter);
      if (cards.length === 0) continue;
      for (const j of kinds) {
        if (settled(i, j)) continue;
        for (const r of items[j].facts.gives) {
          const what = EVENT_OF[r];
          if (what === undefined) continue;
          const card = cards.find((c) => c.on.has(what.event));
          if (card === undefined) continue;
          const more = r === "hand" ? ` Let ${items[j].name} resolve first and you choose from more cards.` : "";
          return `${card.name} in your hand triggers on a ${what.noun}: put it onto the battlefield with ${items[i].name} first and it sees ${items[j].name}'s.${more}`;
        }
      }
    }
  }
  return null;
}

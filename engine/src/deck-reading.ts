/**
 * A deck read before it is played: which of its cards pay off for which kind
 * of event, and which of its cards cause that event.
 *
 * Hearthhull, the Worldseed is good when its land sacrifices happen, and a
 * land sacrifice is good when Hearthhull is there to drain for it. Neither
 * card says so alone; the deck does. This reads every card's definition as
 * data (triggers, static abilities, replacement effects, "for each" counts on
 * one side; costs, effects and what the card itself is on the other) and joins
 * the two sides into **themes**: an event and what it happens to ("sacrifice:
 * land"), the cards that want it (**payoffs**), the cards that do it
 * (**enablers**) and the cards that merely are it (**members**: every creature
 * is a creature spell).
 *
 * It is a report (`npm run deck:read -w engine`, `scripts/deck-read.mjs`), and
 * two of the bots' searches look by it: a card's row for what pays it as
 * others enter (`bot/entrance-table.ts`), and which of two cards is the
 * other's payoff (`bot/payoff-reading.ts`, off by default). The reading is static and takes only the
 * registry and a list of names, so it comes out the same on every machine.
 *
 * What it does not read is counted rather than hidden: trigger events with no
 * channel here come back in `unread`.
 */
import type { CardDefinition } from "./cards/define.js";
import type { CardRegistry } from "./cards/card-registry.js";
import { compareNames } from "./primitives.js";

type Rec = Record<string, unknown>;

/** A kind of event a card can want or cause. */
export type Channel =
  | "sacrifice" // a permanent of ours is sacrificed
  | "dies" // a permanent of ours dies or leaves the battlefield
  | "enters" // a permanent enters under our control (landfall is `enters: land`)
  | "cast" // we cast a spell
  | "bodies" // we control permanents of a kind: counted ("for each"), or all touched (an anthem, Overrun)
  | "fodder" // permanents of ours are used up whatever they are (a sacrifice outlet, Mass Polymorph)
  | "power" // the size of our creatures is read (greatest power, a station or a fling)
  | "library" // cards are taken off our library until one fits (cascade, discover, a polymorph)
  | "token" // we create a token
  | "counters" // counters are put on our permanents
  | "draw"
  | "discard"
  | "cycle"
  | "lifegain"
  | "drain" // an opponent loses life
  | "graveyard" // cards reach or sit in our graveyard
  | "attack"
  | "connect" // our creatures deal combat damage to a player
  | "damage" // a source of ours deals damage (damage doublers)
  | "blink" // a permanent with an enters ability enters again
  | "scry";

/** How often a card causes its event. */
export type Rate = "once" | "each-turn" | "repeatable" | "each-event" | "static";

export interface Want {
  readonly channel: Channel;
  /** What the event must happen to; `{}` is anything. */
  readonly filter: Rec;
  /** The card's own death or departure: only what can sacrifice *it* feeds this. */
  readonly self?: true;
  readonly via: "trigger" | "static" | "replacement" | "count" | "cost";
  readonly text: string;
  /** What one event pays, in `effect-worth.ts`'s units (a card 2, a point of
   * life a quarter, a removal 4) at a four-player table. 0 with a `note` is a
   * payoff that isn't a sum (a doubler); 0 with `unpriced` is one not read. */
  readonly size: number;
  /** "x2", "+1/+1 each", "at least": what the number alone doesn't say. */
  readonly note?: string;
  readonly unpriced?: true;
}

/** A card's part in a theme as a payoff. */
export interface Payoff {
  readonly card: string;
  /** Per event, summed over the card's wants in the theme. */
  readonly size: number;
  readonly note?: string;
  readonly unpriced?: true;
}

export interface Make {
  readonly channel: Channel;
  /** What it happens to: a filter, or the card itself. */
  readonly filter: Rec;
  readonly self?: true;
  readonly rate: Rate;
  readonly via: "cost" | "effect" | "keyword" | "static";
}

/** A permanent a card puts on its controller's battlefield: itself, or a token. */
export interface DeckObject {
  readonly card: string;
  readonly name: string;
  readonly types: readonly string[];
  readonly subtypes: readonly string[];
  readonly supertypes: readonly string[];
  /** Printed keywords: "with flying" is asked of the card as written. */
  readonly keywords: readonly string[];
  readonly token: boolean;
  /** A creature's printed power; absent where it isn't a number. */
  readonly power?: number;
  readonly toughness?: number;
  readonly manaValue: number;
  /** For a token, how many its maker makes at once ("x" for an X). */
  readonly count?: number | "x";
  /** Has an ability that triggers as it enters. */
  readonly entersAbility: boolean;
}

export interface CardReading {
  readonly name: string;
  readonly wants: readonly Want[];
  readonly makes: readonly Make[];
  readonly objects: readonly DeckObject[];
  /** The card as a spell (absent for a land). */
  readonly spell?: DeckObject;
  /** The card as a card, whatever it is: what a library holds. */
  readonly face: DeckObject;
}

export interface Theme {
  /** The first of `channels`. */
  readonly channel: Channel;
  /** More than one when themes that watch the same cards were merged: a
   * Dragon entering and Dragons counted are one theme. */
  readonly channels: readonly Channel[];
  /** "land", "nontoken permanent", "creature spell", "its own death". */
  readonly subject: string;
  /** Largest first. */
  readonly payoffs: readonly Payoff[];
  /** What one event pays with every payoff in play: the sizes summed. */
  readonly worth: number;
  /** Cards that cause the event by what they do. */
  readonly enablers: readonly { readonly card: string; readonly rate: Rate; readonly makes?: string }[];
  /** What the deck offers the theme, where a count doesn't say it: the
   * creatures a power payoff would read, the cards a library hit would find. */
  readonly detail?: string;
  /** Cards that are the event by being cast or entering (never listed whole). */
  readonly members: number;
  /** Enablers plus members, over the deck's size. */
  readonly density: number;
}

export interface DeckReading {
  readonly size: number;
  readonly cards: readonly CardReading[];
  readonly themes: readonly Theme[];
  /** Trigger events seen on the deck's cards that no channel reads, with counts. */
  readonly unread: readonly (readonly [event: string, count: number])[];
  readonly missing: readonly string[];
}

const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** Filter keys that make a filter about one moment or one object: a want or a
 * make that carries one can't be matched against a decklist, and is dropped. */
const UNREADABLE = ["name", "hasName", "thisWay", "isSource", "sameNameWith", "inSet", "paired", "targets", "ofChosenType"];

const PERMANENT_TYPES = ["artifact", "battle", "creature", "enchantment", "land", "planeswalker"];

function readable(filter: Rec): boolean {
  if (UNREADABLE.some((k) => k in filter)) return false;
  if (isRec(filter.not) && !readable(filter.not)) return false;
  if (Array.isArray(filter.anyOf) && !filter.anyOf.every((f) => isRec(f) && readable(f))) return false;
  return true;
}

/** Does this object fit the filter? Only what a decklist can answer is asked
 * (types, subtypes, supertypes, token); who controls it, whether it is tapped
 * and the like are taken as given. */
export function fits(filter: Rec, o: DeckObject): boolean {
  const has = (list: readonly string[], x: unknown) => typeof x === "string" && list.includes(x);
  if (typeof filter.type === "string" && !o.types.includes(filter.type)) return false;
  if (Array.isArray(filter.types) && !strs(filter.types).every((t) => o.types.includes(t))) return false;
  if (Array.isArray(filter.typesAnyOf) && !strs(filter.typesAnyOf).some((t) => o.types.includes(t))) return false;
  if (strs(filter.notTypes).some((t) => o.types.includes(t))) return false;
  if (typeof filter.subtype === "string" && !has(o.subtypes, filter.subtype)) return false;
  if (Array.isArray(filter.subtypes) && !strs(filter.subtypes).some((t) => o.subtypes.includes(t))) return false;
  if (Array.isArray(filter.subtypesAnyOf) && !strs(filter.subtypesAnyOf).some((t) => o.subtypes.includes(t))) return false;
  if (strs(filter.notSubtypes).some((t) => o.subtypes.includes(t))) return false;
  if (typeof filter.supertype === "string" && !has(o.supertypes, filter.supertype)) return false;
  if (typeof filter.notSupertype === "string" && has(o.supertypes, filter.notSupertype)) return false;
  if (typeof filter.token === "boolean" && filter.token !== o.token) return false;
  if (typeof filter.keyword === "string" && !o.keywords.includes(filter.keyword)) return false;
  if (typeof filter.notKeyword === "string" && o.keywords.includes(filter.notKeyword)) return false;
  if (Array.isArray(filter.anyOf) && !filter.anyOf.some((f) => isRec(f) && fits(f, o))) return false;
  if (isRec(filter.not) && fits(filter.not, o)) return false;
  return true;
}

/** The decklist-visible part of a filter, as words: the theme's subject. */
export function describeFilter(filter: Rec, noun = "permanent"): string {
  if (Array.isArray(filter.anyOf)) {
    const parts = filter.anyOf.filter(isRec).map((f) => describeFilter({ ...filter, anyOf: undefined, ...f }, noun));
    return [...new Set(parts)].sort().join(" or ");
  }
  const words: string[] = [];
  if (filter.token === true) words.push("token");
  if (filter.token === false) words.push("nontoken");
  if (typeof filter.supertype === "string") words.push(filter.supertype);
  if (typeof filter.notSupertype === "string") words.push(`non${filter.notSupertype}`);
  for (const t of strs(filter.notTypes).sort()) words.push(`non${t}`);
  for (const t of strs(filter.notSubtypes).sort()) words.push(`non-${t}`);
  const subs = [
    ...(typeof filter.subtype === "string" ? [filter.subtype] : []),
    ...strs(filter.subtypes),
    ...strs(filter.subtypesAnyOf),
  ].sort();
  if (subs.length > 0) words.push(subs.join("/"));
  const types = [
    ...(typeof filter.type === "string" ? [filter.type] : []),
    ...strs(filter.types),
  ].sort();
  const anyTypes = strs(filter.typesAnyOf).sort();
  if (types.length > 0) words.push(types.join(" "));
  if (anyTypes.length > 0) words.push(anyTypes.join("/"));
  const typed = types.length > 0 || anyTypes.length > 0;
  if (isRec(filter.not)) words.push(`not (${describeFilter(filter.not, noun)})`);
  if (!typed && (subs.length === 0 || noun !== "permanent")) words.push(noun);
  else if (typed && noun !== "permanent") words.push(noun);
  if (typeof filter.keyword === "string") words.push(`with ${filter.keyword}`);
  if (typeof filter.notKeyword === "string") words.push(`without ${filter.notKeyword}`);
  return words.join(" ");
}

/** The scale of `effect-worth.ts`, which prices an effect in a game; this
 * prices one on paper. */
const CARD = 2;
const LIFE = 0.25;
const MANA = 0.5;
const REMOVAL = 4;
/** The opponents an "each opponent" reaches, and the bodies an "each creature
 * you control" does, with no board to count. */
const OPPONENTS = 3;
const BODIES = 3;
/** An amount that isn't a number ("X", "for each land") stands for this many. */
const VARIABLE = 2;

interface Price {
  size: number;
  variable: boolean;
  unpriced: boolean;
}

/** What an effect is worth to its controller each time it happens. */
function priceEffect(e: unknown, tokens: (name: string) => CardDefinition | undefined): Price {
  const out: Price = { size: 0, variable: false, unpriced: false };
  const amount = (v: unknown, fallback = 1): number => {
    if (typeof v === "number") return v;
    if (v === undefined) return fallback;
    out.variable = true;
    return VARIABLE;
  };
  const add = (p: Price, times = 1) => {
    out.size += p.size * times;
    out.variable ||= p.variable;
    out.unpriced ||= p.unpriced;
  };
  if (Array.isArray(e)) {
    for (const x of e) add(priceEffect(x, tokens));
    return out;
  }
  if (!isRec(e) || typeof e.kind !== "string") return out;
  const reach = e.who === "each-opponent" ? OPPONENTS : 1;
  const ours = e.who === undefined || e.who === "you";
  switch (e.kind) {
    case "sequence":
      add(priceEffect(e.effects, tokens));
      break;
    case "may":
    case "conditional":
    case "reflexive-trigger":
    case "for-each-target":
    case "for-each-player":
    case "each-player-may":
      add(priceEffect(e.effect ?? e.then, tokens));
      break;
    case "unless":
      // What happens where another player won't pay. What we may pay to avoid
      // is no gain of ours: Blood Funnel's counter on our own spell, nor Nether
      // Void's, whose "that player" is us for the spell our deck casts into it.
      if (e.chooser === "you" || e.chooser === "trigger-controller" || e.chooser === "trigger-player") out.unpriced = true;
      else add(priceEffect(e.otherwise, tokens));
      break;
    case "modal": {
      // One mode is chosen: the best of them.
      let best: Price | undefined;
      for (const m of Array.isArray(e.modes) ? e.modes : []) {
        const p = priceEffect(isRec(m) ? m.effect : undefined, tokens);
        if (best === undefined || p.size > best.size) best = p;
      }
      if (best !== undefined) add(best);
      break;
    }
    case "draw":
      out.size += ours ? CARD * amount(e.amount) : 0;
      break;
    case "lose-life":
    case "damage":
      // To each opponent, to a target (taken as an opponent or its creature),
      // or to ourselves.
      out.size += (e.who === "you" || e.target === "you" ? -1 : reach) * LIFE * amount(e.amount);
      break;
    case "damage-all":
      out.size += LIFE * amount(e.amount) * OPPONENTS;
      break;
    case "gain-life":
      out.size += LIFE * amount(e.amount);
      break;
    case "create-token":
    case "create-token-copy":
    case "amass":
    case "incubate":
    case "populate": {
      if (!ours) break;
      const token = typeof e.token === "string" ? tokens(e.token) : undefined;
      const body =
        token !== undefined && token.types.includes("creature")
          ? 1 + 0.25 * ((typeof token.power === "number" ? token.power : 1) + (typeof token.toughness === "number" ? token.toughness : 1))
          : e.kind === "create-token"
            ? 1
            : CARD;
      out.size += body * amount(e.count);
      break;
    }
    case "add-counter":
      out.size += (e.counter === "+1/+1" ? 0.5 : 0.25) * amount(e.amount);
      break;
    case "add-counter-all":
      out.size += 0.5 * amount(e.amount) * BODIES;
      break;
    case "proliferate":
      out.size += 1;
      break;
    case "modify-pt":
      out.size += 0.25 * (Math.abs(amount(e.power, 0)) + Math.abs(amount(e.toughness, 0)));
      break;
    case "modify-pt-all":
      out.size += 0.25 * (Math.abs(amount(e.power, 0)) + Math.abs(amount(e.toughness, 0))) * BODIES;
      break;
    case "add-mana":
      out.size += MANA * (typeof e.mana === "string" ? Math.max(1, (e.mana.match(/\{/g) ?? []).length) : amount(e.amount));
      break;
    case "additional-land-drop":
    case "untap":
    case "tap":
    case "grant-keyword":
    case "goad":
      out.size += MANA;
      break;
    case "scry":
    case "surveil":
      out.size += LIFE * amount(e.amount);
      break;
    case "mill":
      break; // which side it is good for is the deck's to say (`deck-bias.ts`)
    case "destroy":
    case "exile":
    case "sacrifice-target":
    case "counter":
    case "fight":
      out.size += REMOVAL;
      break;
    case "destroy-all":
    case "exile-all":
      out.size += REMOVAL;
      break;
    case "discard":
      out.size += e.target === "you" || e.who === "you" ? -CARD * amount(e.amount) : CARD * amount(e.amount) * (reach === OPPONENTS ? OPPONENTS : 1) * 0.5;
      break;
    case "sacrifice":
      out.size += e.who === "each-opponent" ? REMOVAL : e.who === "you" || e.who === undefined ? -CARD : 0;
      break;
    case "return-to-hand":
    case "return-from-graveyard":
    case "put-onto-battlefield":
    case "search-library":
    case "impulse-exile":
    case "look-and-choose":
      out.size += e.destination === "battlefield" || e.kind === "put-onto-battlefield" ? CARD + 1 : CARD;
      break;
    case "gain-control":
      out.size += REMOVAL + CARD;
      break;
    case "copy-spell":
    case "additional-combat":
      out.size += CARD + 1;
      break;
    case "take-extra-turn":
      out.size += 8;
      break;
    default:
      out.unpriced = true;
      break;
  }
  return out;
}

/** A mana cost's mana value: its generic number and one for each other symbol but X. */
function manaValueOf(cost: unknown): number {
  if (typeof cost !== "string") return 0;
  let n = 0;
  for (const sym of cost.match(/\{[^}]+\}/g) ?? []) {
    const inner = sym.slice(1, -1);
    if (/^\d+$/.test(inner)) n += Number(inner);
    else if (inner !== "X") n += 1;
  }
  return n;
}

function objectOf(card: string, def: CardDefinition, token: boolean, count?: number | "x"): DeckObject {
  const triggered = (def as unknown as Rec).triggered;
  const entersAbility =
    Array.isArray(triggered) &&
    triggered.some((t) => isRec(t) && isRec(t.trigger) && t.trigger.on === "enters-battlefield" && t.trigger.who === "self");
  return {
    card,
    name: def.name,
    types: def.types,
    subtypes: def.subtypes ?? [],
    supertypes: def.supertypes ?? [],
    keywords: strs((def as unknown as Rec).keywords),
    token,
    ...(typeof def.power === "number" ? { power: def.power } : {}),
    ...(typeof def.toughness === "number" ? { toughness: def.toughness } : {}),
    manaValue: manaValueOf((def as unknown as Rec).manaCost),
    ...(count !== undefined ? { count } : {}),
    entersAbility,
  };
}

/** The players whose side a trigger's `who` watches that include us. */
const OURS = new Set(["you", "you-control", "any"]);

/** Trigger events read as a want, when they watch our own side. */
const TRIGGER_CHANNEL: Readonly<Record<string, Channel>> = {
  sacrifice: "sacrifice",
  dies: "dies",
  "leaves-battlefield": "dies",
  "enters-battlefield": "enters",
  "cast-spell": "cast",
  draws: "draw",
  discards: "discard",
  cycles: "cycle",
  "gains-life": "lifegain",
  "counters-put": "counters",
  attacks: "attack",
  "attack-with": "attack",
  "attacks-batch": "attack",
  "attacks-player": "attack",
  "attacks-alone": "attack",
  "deals-combat-damage-to-player": "connect",
  "deals-damage-batch": "connect",
  "put-into-graveyard": "graveyard",
  "leaves-graveyard": "graveyard",
  scries: "scry",
};

/** Trigger events that are about the card alone or the turn, and say nothing
 * of the deck: left out of `unread` so that list is the real gaps. */
const NOT_SYNERGY = new Set([
  "step-begins", "this-cast", "state", "becomes-target", "blocks", "becomes-blocked", "blocked-by", "turned-face-up",
  "dealt-damage", "this-cycled", "this-discarded", "transforms", "mutates", "door-unlocked", "attacks-unblocked",
]);

interface Ctx {
  readonly rate: Rate;
}

function rateOfTrigger(trigger: Rec): Rate {
  if (trigger.on === "step-begins") return "each-turn";
  if (trigger.who === "self" || trigger.on === "this-cast") return "once";
  return "each-event";
}

function rateOfCost(cost: Rec): Rate {
  if (cost.sacrifice === "self") return "once";
  return cost.tap === true ? "each-turn" : "repeatable";
}

/** Read one card. `tokens` resolves a token's name to its definition. */
export function readCard(def: CardDefinition, tokens: (name: string) => CardDefinition | undefined): CardReading {
  const wants: Want[] = [];
  const makes: Make[] = [];
  const objects: DeckObject[] = [];
  const unread = new Map<string, number>();
  const self = objectOf(def.name, def, false);
  const isPermanent = def.types.some((t) => PERMANENT_TYPES.includes(t));
  if (isPermanent) objects.push(self);
  const selfFilter: Rec = { typesAnyOf: def.types, token: false };

  type Sized = { readonly size: number; readonly note?: string; readonly unpriced?: true };
  const want = (channel: Channel, filter: Rec, via: Want["via"], text: string, sized: Sized, isSelf = false) => {
    if (!readable(filter)) return;
    if (filter.controlledBy === "opponent" || filter.ownedBy === "opponent") return;
    wants.push({ channel, filter, via, text, ...sized, ...(isSelf ? { self: true as const } : {}) });
  };
  const priced = (effect: unknown): Sized => {
    const p = priceEffect(effect, tokens);
    return {
      size: Math.round(p.size * 100) / 100,
      ...(p.variable ? { note: "at least" } : {}),
      ...(p.unpriced && p.size === 0 ? { unpriced: true as const } : {}),
    };
  };
  const noted = (note: string, size = 0): Sized => ({ size, note });
  /** x2, +1: what a replacement's `modify` does to the event. */
  const modifyNote = (r: Rec): string => {
    const m = isRec(r.instead) && isRec(r.instead.modify) ? r.instead.modify : {};
    if (typeof m.times === "number") return `x${m.times}`;
    if (typeof m.plus === "number") return `+${m.plus}`;
    return typeof r.plusOneToken === "string" ? "+1 token" : "more";
  };
  const make = (channel: Channel, filter: Rec, rate: Rate, via: Make["via"], isSelf = false) => {
    if (!readable(filter)) return;
    makes.push({ channel, filter, rate, via, ...(isSelf ? { self: true as const } : {}) });
  };
  const mine = (who: unknown) => who === undefined || who === "you" || who === "each-player";

  const readTrigger = (holder: Rec, trigger: Rec) => {
    const on = String(trigger.on);
    const who = trigger.who;
    const text = typeof holder.text === "string" ? holder.text : on;
    const filter: Rec = isRec(trigger.filter) ? { ...trigger.filter } : {};
    if (trigger.noncreatureOnly === true) filter.notTypes = [...strs(filter.notTypes), "creature"];
    if (who === "self" || who === undefined) {
      // Its own death is a want only a sacrifice outlet feeds; its own entry is
      // what a blink effect wants, and is read off the object.
      if (on === "dies" || on === "leaves-battlefield") want("dies", selfFilter, "trigger", text, priced(holder.effect), true);
      return;
    }
    if (typeof who !== "string" || !OURS.has(who)) return;
    const channel = TRIGGER_CHANNEL[on];
    if (channel === undefined) {
      if (!NOT_SYNERGY.has(on)) unread.set(on, (unread.get(on) ?? 0) + 1);
      return;
    }
    if (channel === "counters" && typeof trigger.counter === "string") filter.counter = trigger.counter;
    // "Whenever a creature dies" with no filter still means a creature.
    if (on === "dies" && Object.keys(filter).length === 0) filter.type = "creature";
    // Only creatures attack.
    if ((channel === "attack" || channel === "connect") && filter.type === undefined && filter.typesAnyOf === undefined) filter.type = "creature";
    want(channel, filter, "trigger", text, priced(holder.effect));
  };

  /** What a static grant is worth for each permanent it reaches. */
  const anthem = (s: Rec): Sized => {
    const pt = Array.isArray(s.grantPt) ? s.grantPt : [];
    const size =
      0.25 * pt.reduce((n: number, x) => n + (typeof x === "number" ? Math.abs(x) : 0), 0) +
      0.25 * strs(s.grantKeywords).length +
      (s.grantsTriggered !== undefined || s.grantsActivated !== undefined ? 0.5 : 0) +
      (s.grantPtPerCount !== undefined ? 0.5 : 0);
    return noted("each", size);
  };
  const readStatic = (s: Rec) => {
    const text = typeof s.text === "string" ? s.text : "";
    const affects = isRec(s.affects) ? s.affects : {};
    const r = s.replacement;
    if (isRec(r)) {
      const instead = isRec(r.instead) ? r.instead : {};
      const grows = isRec(instead.modify) || typeof r.plusOneToken === "string";
      if (r.event === "would-create-token" && grows) want("token", {}, "replacement", text, noted(modifyNote(r)));
      if (r.event === "would-add-counter" && grows)
        want("counters", { ...(isRec(r.filter) ? r.filter : {}), counter: r.counterKind }, "replacement", text, noted(modifyNote(r)));
      if (r.event === "would-gain-life" && r.who === "you" && grows) want("lifegain", {}, "replacement", text, noted(modifyNote(r)));
      if (r.event === "would-deal-damage" && isRec(instead.modify) && r.to !== "you" && r.to !== "self")
        want("damage", isRec(r.source) ? r.source : {}, "replacement", text, noted(modifyNote(r)));
      if (r.event === "others-enter-battlefield" && isRec(r.filter) && r.filter.controlledBy === "you" && r.counters !== undefined)
        want("enters", r.filter, "replacement", text, isRec(r.counters) && typeof r.counters.amount === "number" ? { size: 0.5 * r.counters.amount } : noted("at least", 0.5));
      if (r.event === "enters-battlefield" && isRec(r.counters) && r.counters.kind === "+1/+1")
        make("counters", { counter: "+1/+1" }, "once", "static");
    }
    const grants = ["grantPt", "grantKeywords", "grantsTriggered", "grantsActivated", "grantPtPerCount"].some((k) => k in s);
    if (grants && affects.scope === "creatures-you-control") {
      const filter: Rec = { type: "creature" };
      if (typeof affects.subtype === "string") filter.subtype = affects.subtype;
      if (affects.tokenOnly === true) filter.token = true;
      want("bodies", isRec(affects.filter) ? { ...affects.filter, ...filter } : filter, "static", text, anthem(s));
    }
    if (grants && affects.scope === "filter" && isRec(affects.filter) && affects.filter.controlledBy === "you")
      want("bodies", affects.filter, "static", text, anthem(s));
    const cm = s.costModification;
    if (isRec(cm) && (cm.reduceGeneric !== undefined || cm.reduceColored !== undefined) && isRec(cm.when) && cm.when.caster === "you")
      want("cast", isRec(cm.applies) ? cm.applies : {}, "cost", text, {
        size: MANA * ((typeof cm.reduceGeneric === "number" ? cm.reduceGeneric : 1) + (cm.reduceColored !== undefined ? 1 : 0)),
      });
    const dt = s.doubleTriggers;
    // One cause, or several ("entering or leaving": Gandalf the White).
    if (isRec(dt) && [dt.cause].flat().includes("enters")) {
      want("enters", isRec(dt.filter) ? dt.filter : {}, "static", text, noted("x2 triggers"));
      want("blink", {}, "static", text, noted("x2 triggers"));
    }
    if (s.extraLandsPerTurn !== undefined) make("enters", { type: "land" }, "each-turn", "static");
  };

  const readCost = (cost: Rec, ctx: Ctx, text: string) => {
    const rate = ctx.rate;
    const sac = cost.sacrifice;
    if (sac === "self") make("sacrifice", selfFilter, "once", "cost", true);
    else if (sac === "creature-you-control") make("sacrifice", { type: "creature" }, rate, "cost");
    else if (isRec(sac)) make("sacrifice", isRec(sac.filter) ? sac.filter : sac.type !== undefined ? sac : {}, rate, "cost");
    else if (typeof sac === "string") make("sacrifice", {}, rate, "cost");
    if (sac === "creature-you-control") want("fodder", { type: "creature" }, "cost", text, noted("sacrifices one"));
    else if (isRec(sac)) want("fodder", isRec(sac.filter) ? sac.filter : sac.type !== undefined ? sac : {}, "cost", text, noted("sacrifices one"));
    if (isRec(cost.tapOthers)) want("bodies", isRec(cost.tapOthers.filter) ? cost.tapOthers.filter : {}, "cost", text, noted("taps them"));
    if (cost.discard !== undefined) make("discard", {}, rate, "cost");
  };

  const readEffect = (e: Rec, ctx: Ctx, text: string) => {
    const rate = ctx.rate;
    const filter = isRec(e.filter) ? e.filter : {};
    const ownBoard = filter.controlledBy === "you";
    const num = (v: unknown) => (typeof v === "number" ? Math.abs(v) : v === undefined ? 0 : VARIABLE);
    switch (e.kind) {
      case "sacrifice":
        if (mine(e.who)) make("sacrifice", filter, rate, "effect");
        if (e.who === "you" || e.who === undefined) want("fodder", filter, "count", text, noted("sacrifices one"));
        break;
      // Everything of ours at once: each body more is the effect again.
      case "modify-pt-all":
        if (ownBoard) want("bodies", filter, "count", text, noted("each", 0.25 * (num(e.power) + num(e.toughness))));
        break;
      case "add-counter-all":
        if (ownBoard) want("bodies", filter, "count", text, noted("each", 0.5 * Math.max(1, num(e.amount))));
        break;
      case "grant-keyword-all":
      case "regenerate-all":
        if (ownBoard) want("bodies", filter, "count", text, noted("each", 0.25));
        break;
      case "untap-all":
      case "grant-activated-all":
      case "grant-triggered-all":
        if (ownBoard) want("bodies", filter, "count", text, noted("each", 0.5));
        break;
      case "double-counters-all":
      case "double-pt-all":
        if (ownBoard) want("bodies", filter, "count", text, noted("each", 1));
        break;
      // Our own board exiled for what it becomes: any body will do.
      case "exile-all":
      case "return-to-hand-all":
        if (ownBoard) want("fodder", filter, "count", text, noted("uses up all of them"));
        break;
      case "reveal-until":
      case "reveal-until-count":
        want("library", filter, "count", text, noted(e.put === "battlefield" || e.kind === "reveal-until-count" ? "onto the battlefield" : "a hit"));
        break;
      case "cascade":
      case "discover":
        want("library", { notTypes: ["land"] }, "count", text, noted("cast free"));
        break;
      case "sacrifice-source":
        make("sacrifice", selfFilter, "once", "effect", true);
        break;
      case "destroy-all":
        make("dies", filter, rate, "effect");
        break;
      case "create-token":
      case "amass":
      case "incubate": {
        if (!mine(e.who)) break;
        const token = typeof e.token === "string" ? tokens(e.token) : undefined;
        make("token", {}, rate, "effect");
        if (token === undefined) break;
        const o = objectOf(def.name, token, true, typeof e.count === "number" ? e.count : e.count === undefined ? 1 : "x");
        if (!objects.some((x) => x.name === o.name)) {
          objects.push(o);
          // A Treasure, a Clue, a Food: the token is its own sacrifice.
          const acts = (token as unknown as Rec).activated;
          if (Array.isArray(acts) && acts.some((a) => isRec(a) && isRec(a.cost) && a.cost.sacrifice === "self"))
            make("sacrifice", { typesAnyOf: token.types, subtypes: token.subtypes ?? [], token: true }, rate, "effect");
        }
        break;
      }
      case "create-token-copy":
      case "populate":
        if (mine(e.who)) make("token", {}, rate, "effect");
        break;
      case "additional-land-drop":
        make("enters", { type: "land" }, rate, "effect");
        break;
      case "search-library":
        if (e.destination === "battlefield" && mine(e.who)) make("enters", filter, rate, "effect");
        break;
      case "return-from-graveyard":
        if (e.destination === "battlefield") make("enters", filter, rate, "effect");
        want("graveyard", filter, "count", typeof e.text === "string" ? e.text : "returns cards from the graveyard", noted("each", e.destination === "battlefield" ? CARD + 1 : CARD));
        break;
      case "draw":
        if (mine(e.who)) make("draw", {}, rate, "effect");
        break;
      case "discard":
      case "discard-hand":
        if (e.target === "you" || e.who === "you") make("discard", {}, rate, "effect");
        break;
      case "gain-life":
        if (mine(e.who)) make("lifegain", {}, rate, "effect");
        break;
      case "lose-life":
      case "damage":
        if (e.who === "each-opponent") make("drain", {}, rate, "effect");
        if (e.kind === "damage") make("damage", selfFilter, rate, "effect", true);
        break;
      case "damage-all":
      case "damage-divided":
        make("damage", selfFilter, rate, "effect", true);
        break;
      case "add-counter":
      case "add-counter-all":
        if (e.counter === "+1/+1") make("counters", { counter: "+1/+1" }, rate, "effect");
        break;
      case "proliferate":
        make("counters", {}, rate, "effect");
        break;
      case "mill":
        if (e.target === "you" || e.who === "you") make("graveyard", {}, rate, "effect");
        break;
      case "surveil":
        make("graveyard", {}, rate, "effect");
        make("scry", {}, rate, "effect");
        break;
      case "scry":
        make("scry", {}, rate, "effect");
        break;
      case "flicker":
        want("blink", {}, "count", "flickers a permanent", noted("an enters ability again"));
        break;
      case "additional-combat":
        make("attack", { type: "creature" }, rate, "effect");
        break;
      default:
        break;
    }
  };

  /** "For each" amounts: a count of our permanents, or of our graveyard. */
  const readAmount = (node: Rec, text: string) => {
    const c = node.countOf;
    const scales = noted("scales");
    const reads = noted("reads power");
    if ((node.aggregate === "max" || node.aggregate === "sum") && node.of === "power" && node.in === undefined && isRec(node.filter) && node.filter.controlledBy === "you")
      want("power", { ...node.filter, type: "creature" }, "count", text, reads);
    if (isRec(node.powerOf) && typeof node.powerOf.paid === "string") want("power", { type: "creature" }, "count", text, reads);
    if (isRec(c) && c.controlledBy === "you") want("bodies", c, "count", text, scales);
    const g = node.countInGraveyard;
    if (isRec(g) && g.ownedBy !== "opponent") want("graveyard", g, "count", text, scales);
    if (node.graveyardSize === "you") want("graveyard", {}, "count", text, scales);
    if (node.turnStat === "life-gained" && node.who !== "each-opponent") want("lifegain", {}, "count", text, scales);
    if (node.turnStat === "spells-cast") want("cast", {}, "count", text, scales);
  };

  const walk = (node: unknown, key: string, ctx: Ctx, text: string) => {
    if (Array.isArray(node)) {
      for (const n of node) walk(n, key, ctx, text);
      return;
    }
    if (!isRec(node)) return;
    let here = ctx;
    const t = typeof node.text === "string" ? node.text : text;
    if (isRec(node.trigger) && typeof node.trigger.on === "string") {
      readTrigger(node, node.trigger);
      here = { rate: rateOfTrigger(node.trigger) };
    }
    if (isRec(node.cost) && (key === "activated" || key === "grantsActivated")) here = { rate: rateOfCost(node.cost) };
    if (key === "static") {
      readStatic(node);
      here = { rate: "static" };
    }
    // An activated ability's cost is paid as often as the ability is used; a
    // spell's additional cost once.
    if (key === "cost") readCost(node, here.rate === "static" ? { rate: "once" } : here, t);
    if (key === "additionalCost" || key === "kicker" || key === "alternativeCost") readCost(node, { rate: "once" }, t);
    if (typeof node.kind === "string") readEffect(node, here, t);
    readAmount(node, t);
    for (const [k, v] of Object.entries(node)) if (typeof v === "object" && v !== null) walk(v, k, here, t);
  };
  walk(def, "", { rate: isPermanent ? "static" : "once" }, def.text ?? "");

  const d = def as unknown as Rec;
  if (isRec(d.cycling) || typeof d.cycling === "string") {
    make("cycle", {}, "once", "keyword");
    make("discard", {}, "once", "keyword");
    make("graveyard", selfFilter, "once", "keyword", true);
  }
  if (strs(d.keywords).includes("lifelink")) make("lifegain", {}, "each-event", "keyword");
  if (d.convoke !== undefined && d.convoke !== false) want("bodies", { type: "creature" }, "cost", "Convoke", noted("taps them"));
  if (d.improvise !== undefined && d.improvise !== false) want("bodies", { type: "artifact" }, "cost", "Improvise", noted("taps them"));

  const reading: CardReading & { unread?: Map<string, number> } = {
    name: def.name,
    wants: dedupe(wants, (w) => `${w.channel}|${w.self === true}|${JSON.stringify(w.filter)}|${w.text}|${w.via}`),
    makes: dedupe(makes, (m) => `${m.channel}|${m.self === true}|${JSON.stringify(m.filter)}|${m.rate}`),
    objects,
    ...(def.types.includes("land") ? {} : { spell: self }),
    face: self,
  };
  UNREAD.set(reading, unread);
  return reading;
}

/** The unread trigger events of a reading, kept off its public shape. */
const UNREAD = new WeakMap<CardReading, Map<string, number>>();

function dedupe<T>(items: readonly T[], key: (t: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((i) => {
    const k = key(i);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** "X 1/1 Citizen Token", "2 Treasure Token". */
function describeToken(o: DeckObject): string {
  const body = o.power !== undefined && o.toughness !== undefined ? `${o.power}/${o.toughness} ` : "";
  return `${o.count ?? 1} ${body}${o.name}`.replace(/^x /, "X ");
}

/** What the deck holds for a power or a library theme, in a line. */
function detailOf(
  channels: ReadonlySet<Channel>,
  wants: readonly Want[],
  cards: readonly CardReading[],
  count: (card: string) => number,
): { detail?: string } {
  const fitting = (pick: (c: CardReading) => DeckObject | undefined) =>
    cards.flatMap((c) => {
      const o = pick(c);
      return o !== undefined && wants.some((w) => fits(w.filter, o)) ? [o] : [];
    });
  if (channels.has("power")) {
    const big = fitting((c) => c.objects.find((o) => !o.token && o.power !== undefined))
      .sort((a, b) => (b.power ?? 0) - (a.power ?? 0) || compareNames(a.name, b.name))
      .slice(0, 5);
    return big.length > 0 ? { detail: `biggest: ${big.map((o) => `${o.name} ${o.power}`).join(", ")}` } : {};
  }
  if (channels.has("library")) {
    const hits = fitting((c) => c.face);
    if (hits.length === 0) return {};
    const n = hits.reduce((sum, o) => sum + count(o.card), 0);
    const total = hits.reduce((sum, o) => sum + o.manaValue * count(o.card), 0);
    const low = [...hits].sort((a, b) => a.manaValue - b.manaValue || compareNames(a.name, b.name)).slice(0, 4);
    const high = [...hits].sort((a, b) => b.manaValue - a.manaValue || compareNames(a.name, b.name)).slice(0, 3);
    return {
      detail: `${n} hits, average mana value ${Math.round((total / n) * 10) / 10}; best: ${high.map((o) => `${o.name} ${o.manaValue}`).join(", ")}; worst: ${low.map((o) => `${o.name} ${o.manaValue}`).join(", ")}`,
    };
  }
  return {};
}

const RATE_ORDER: readonly Rate[] = ["static", "repeatable", "each-event", "each-turn", "once"];

/** Channels whose event is "one of these exists or is cast": the cards that
 * are one count as members. */
const MEMBER_CHANNELS = new Set<Channel>(["enters", "cast", "bodies", "fodder", "power", "library", "attack", "connect", "blink"]);

/** Channels whose event happens to an object, so the theme has a subject;
 * the rest (a card drawn, life gained) are one theme each. */
const OBJECT_CHANNELS = new Set<Channel>([
  "sacrifice", "dies", "enters", "cast", "bodies", "fodder", "power", "library", "graveyard", "attack", "connect", "damage",
]);

/** A permanent entering and permanents counted: one event when themes merge. */
const BOARD = new Set<Channel>(["enters", "bodies"]);

/** The order a merged theme names its channels in. */
const CHANNEL_ORDER: readonly Channel[] = [
  "sacrifice", "dies", "enters", "bodies", "fodder", "power", "library", "cast", "token", "counters", "draw", "discard", "cycle", "lifegain", "drain",
  "graveyard", "attack", "connect", "damage", "blink", "scry",
];

/** Channels where a sacrifice of the thing is also the event. */
const FED_BY_SACRIFICE = new Set<Channel>(["dies", "graveyard"]);

/**
 * Read a deck. `names` is every card with its copies (commanders included);
 * a name the registry lacks is listed in `missing` and otherwise ignored.
 */
export function readDeck(registry: CardRegistry, names: readonly string[]): DeckReading {
  const missing: string[] = [];
  const copies = new Map<string, number>();
  for (const n of names) copies.set(n, (copies.get(n) ?? 0) + 1);
  const tokens = (name: string) => (registry.has(name) ? registry.get(name) : undefined);
  const cards: CardReading[] = [];
  for (const name of copies.keys()) {
    const def = tokens(name);
    if (def === undefined) missing.push(name);
    else cards.push(readCard(def, tokens));
  }
  const count = (card: string) => copies.get(card) ?? 1;
  const allObjects = cards.flatMap((c) => c.objects);

  // One theme per event and the cards it watches, across every card that
  // wants it. Two wants are one theme when, in this deck, they watch the same
  // cards: "Dragon" and "Dragon creature" always, "Dragon" and "nontoken
  // Dragon" while nothing here makes a Dragon token. A permanent entering and
  // permanents counted (`BOARD`) are one event for this.
  const allFaces = cards.map((c) => c.face);
  const allSpells = cards.flatMap((c) => (c.spell === undefined ? [] : [c.spell]));
  const watched = (w: Want, shape: Rec, subject: string): string => {
    if (w.self) return "self";
    if (!OBJECT_CHANNELS.has(w.channel)) return subject;
    const pool = w.channel === "cast" ? allSpells : w.channel === "library" ? allFaces : allObjects;
    const fit = [...new Set(pool.filter((o) => fits(shape, o)).map((o) => `${o.card}/${o.name}`))].sort();
    return fit.length === 0 ? subject : fit.join("|");
  };
  const groups = new Map<string, { channels: Set<Channel>; subject: string; wants: { card: CardReading; want: Want }[] }>();
  for (const card of cards)
    for (const w of card.wants) {
      const noun = w.channel === "cast" ? "spell" : w.channel === "library" ? "card" : "permanent";
      const { counter, ...shape } = w.filter;
      const subject = w.self
        ? "its own death"
        : w.channel === "counters"
          ? `${typeof counter === "string" ? counter : "any"} on ${describeFilter(shape)}`
          : OBJECT_CHANNELS.has(w.channel)
            ? describeFilter(shape, noun)
            : "any";
      const key = `${BOARD.has(w.channel) ? "board" : w.channel}: ${watched(w, shape, subject)}`;
      let g = groups.get(key);
      if (g === undefined) groups.set(key, (g = { channels: new Set(), subject, wants: [] }));
      g.channels.add(w.channel);
      // The plainest name of the merged ones.
      if (subject.length < g.subject.length || (subject.length === g.subject.length && subject < g.subject)) g.subject = subject;
      g.wants.push({ card, want: w });
    }

  const themes: Theme[] = [];
  for (const g of groups.values()) {
    const payoffs = new Map<string, { size: number; notes: Set<string>; unpriced: boolean }>();
    for (const { card, want: w } of g.wants) {
      let p = payoffs.get(card.name);
      if (p === undefined) payoffs.set(card.name, (p = { size: 0, notes: new Set(), unpriced: true }));
      p.size += w.size;
      if (w.note !== undefined) p.notes.add(w.note);
      p.unpriced &&= w.unpriced === true;
    }
    const channels = CHANNEL_ORDER.filter((c) => g.channels.has(c));
    const enablers = new Map<string, Rate>();
    const members = new Set<string>();
    const makes = new Map<string, string>();
    const better = (card: string, rate: Rate) => {
      const had = enablers.get(card);
      if (had === undefined || RATE_ORDER.indexOf(rate) < RATE_ORDER.indexOf(had)) enablers.set(card, rate);
    };
    for (const { card: wanter, want: w } of g.wants) {
      const { counter, ...shape } = w.filter;
      const wantFits = (o: DeckObject) => (w.self ? o.card === wanter.name && !o.token : fits(shape, o));
      for (const card of cards) {
        for (const m of card.makes) {
          const sacrifice = m.channel === "sacrifice" && FED_BY_SACRIFICE.has(w.channel);
          if (m.channel !== w.channel && !sacrifice) continue;
          if (w.channel === "counters") {
            if (counter === undefined || m.filter.counter === undefined || m.filter.counter === counter) better(card.name, m.rate);
            continue;
          }
          // The make feeds the want when something in the deck is both what
          // the make acts on and what the want watches for.
          const pool = m.self ? card.objects.filter((o) => !o.token) : allObjects;
          const madeFits = (o: DeckObject) => m.self || fits(m.filter, o);
          const abstract = !MEMBER_CHANNELS.has(w.channel) && !FED_BY_SACRIFICE.has(w.channel) && w.channel !== "sacrifice" && w.channel !== "damage";
          if (abstract || pool.some((o) => madeFits(o) && wantFits(o))) {
            if (w.self && card.name === wanter.name && m.self) continue; // it sacrifices itself: not a pair
            better(card.name, m.rate);
          }
        }
        if (w.self) continue;
        if (w.channel === "token" && card.objects.some((o) => o.token)) continue; // already an enabler by its make
        if (!MEMBER_CHANNELS.has(w.channel) && w.channel !== "token") continue;
        if (w.channel === "cast") {
          if (card.spell !== undefined && fits(shape, card.spell) && card.name !== wanter.name) members.add(card.name);
        } else if (w.channel === "library") {
          if (fits(shape, card.face) && card.name !== wanter.name) members.add(card.name);
        } else if (w.channel === "blink") {
          if (card.objects.some((o) => !o.token && o.entersAbility)) members.add(card.name);
        } else if (w.channel !== "token") {
          const own = card.objects.filter((o) => fits(shape, o));
          const made = own.filter((o) => o.token);
          if (made.length > 0) {
            better(card.name, card.makes.find((m) => m.channel === "token")?.rate ?? "once");
            makes.set(card.name, made.map(describeToken).join(", "));
          }
          else if (own.length > 0 && card.name !== wanter.name) members.add(card.name);
        }
      }
    }
    for (const e of enablers.keys()) members.delete(e);
    const memberCount = [...members].reduce((n, c) => n + count(c), 0);
    const enablerCount = [...enablers.keys()].reduce((n, c) => n + count(c), 0);
    themes.push({
      channel: channels[0]!,
      channels,
      subject: g.subject,
      payoffs: [...payoffs]
        .map(([card, p]) => ({
          card,
          size: Math.round(p.size * 100) / 100,
          ...(p.notes.size > 0 ? { note: [...p.notes].sort().join(", ") } : {}),
          ...(p.unpriced ? { unpriced: true as const } : {}),
        }))
        .sort((a, b) => b.size - a.size || compareNames(a.card, b.card)),
      worth: Math.round([...payoffs.values()].reduce((n, p) => n + p.size, 0) * 100) / 100,
      enablers: [...enablers]
        .map(([card, rate]) => ({ card, rate, ...(makes.has(card) ? { makes: makes.get(card)! } : {}) }))
        // Where bodies are used up, the cards that make them come first.
        .sort(
          (a, b) =>
            (g.channels.has("fodder") ? Number(b.makes !== undefined) - Number(a.makes !== undefined) : 0) ||
            RATE_ORDER.indexOf(a.rate) - RATE_ORDER.indexOf(b.rate) ||
            compareNames(a.card, b.card),
        ),
      ...detailOf(g.channels, g.wants.map((x) => x.want), cards, count),
      members: memberCount,
      density: (enablerCount + memberCount) / Math.max(1, names.length),
    });
  }
  themes.sort((a, b) => b.payoffs.length * (b.enablers.length + 1) - a.payoffs.length * (a.enablers.length + 1));

  const unread = new Map<string, number>();
  for (const c of cards) for (const [e, n] of UNREAD.get(c) ?? []) unread.set(e, (unread.get(e) ?? 0) + n);
  return {
    size: names.length,
    cards,
    themes,
    unread: [...unread].sort((a, b) => b[1] - a[1]),
    missing,
  };
}

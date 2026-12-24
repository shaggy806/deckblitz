/**
 * Which colours a bot's mana can't make yet, and which lands would fix that —
 * what a fetch land, a Cultivate or a Farseek should go and find.
 *
 * Both bots used to take lands in library order: v1 the first ones offered,
 * v2 the same once its search scored every land alike (the evaluation counts
 * lands, not their colours), so a three-colour deck cracked its fetches for a
 * third Forest while a blue card sat stuck in hand. `newColorsFirst` orders
 * the lands that make a colour the bot needs and can't yet produce ahead of
 * the rest, for v1's pick and for the front of v2's capped candidate list,
 * where ties fall to v1's answer.
 *
 * "Needs" is the commander's colour identity, or — with no commander — the
 * colours of the mana costs in hand. "Can produce" is read off the printed
 * mana abilities and basic land types of the permanents the bot controls: a
 * coarse reading (an animated or type-changed land reads as printed) that
 * only has to order a handful of lands. Pure over the state; no `bot/` import.
 */

import { isManaAbility } from "./abilities.js";
import { goneAtEndStep } from "./bot/gone-at-end-step.js";
import type { CardRegistry } from "./cards.js";
import type { CardDefinition } from "./cards/define.js";
import { effectiveTypes, intrinsicManaColors, manaAbilitiesLostAt, staticConditionMet } from "./characteristics.js";
import { matchesFilter } from "./filter.js";
import type { CardFilter } from "./filter.js";
import type { EffectSpec } from "./effects.js";
import { COLORS, manaValue, parseManaCost } from "./mana.js";
import type { Color } from "./mana.js";
import type { ObjectId, PlayerId } from "./primitives.js";
import { rulesTextName } from "./state.js";
import type { GameObject, GameState } from "./state.js";

const isColor = (m: string): m is Color => (COLORS as readonly string[]).includes(m);

/** The colours one `add-mana` effect can make, for a player whose commander
 * identity is `identity`, on a permanent that named `chosen` as it entered
 * (Valgavoth's Lair) — any colour while it hasn't. `forCreature`: for a
 * creature spell, with what only those may be cast with. */
function addManaColors(
  effect: EffectSpec | null | undefined,
  identity: readonly Color[],
  chosen: Color | null,
  forCreature = false,
): Color[] {
  if (effect === null || effect === undefined) return [];
  if (effect.kind === "sequence") return effect.effects.flatMap((e) => addManaColors(e, identity, chosen, forCreature));
  if (effect.kind !== "add-mana") return [];
  // Mana for some spells only (Great Hall of the Citadel's, for legendary
  // ones) makes no colour the hand can count on: counted, it left nothing
  // "missing" and the fetch that cast Farseek looked like any other land.
  if (effect.spendOnly !== undefined && !(forCreature && effect.spendOnly.spell?.type === "creature")) return [];
  const mana = effect.mana;
  if (typeof mana === "string") {
    if (mana === "chosen" && chosen !== null) return [chosen];
    if (mana === "any-color" || mana === "chosen") return [...COLORS];
    if (mana === "commander-identity") return [...identity];
    return isColor(mana) ? [mana] : [];
  }
  if ("oneOf" in mana) return mana.oneOf.filter(isColor);
  if ("all" in mana) return mana.all.filter(isColor);
  return [];
}

/** The colours a card would make mana of from a hand, read off its
 * definition alone (the opening-hand policy, `bot/mulligan.ts`): its printed
 * mana abilities, and a basic land type's colour. A fetch land and one that
 * makes a colour chosen as it enters count as every colour, the deck deciding
 * which, as one that makes the commander's does with no `identity` given. */
export function cardManaColors(def: CardDefinition, identity: readonly Color[] = COLORS): Set<Color> {
  const BASIC: Readonly<Record<string, Color>> = { Plains: "W", Island: "U", Swamp: "B", Mountain: "R", Forest: "G" };
  const out = new Set<Color>(printedManaColors(def, identity, null));
  for (const subtype of def.subtypes ?? []) if (BASIC[subtype] !== undefined) out.add(BASIC[subtype]);
  if (!def.types.includes("land")) return out;
  // A land that fetches: the colours of the basic land types its search
  // names (Contaminated Landscape's Plains, Island or Swamp), or every colour
  // where it names none (Fabled Passage). Only a search of ours, and only one
  // that finds lands: any search at all used to count, so Inventors' Fair (an
  // artifact card), Boseiju and Ghost Quarter (another player's land) read as
  // every colour, to a mulligan and then to the land drop (2026-12-22).
  const searches: EffectSpec[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
    } else if (value !== null && typeof value === "object") {
      const { kind, who } = value as { kind?: unknown; who?: unknown };
      if (who !== undefined && who !== "you") return;
      if (kind === "search-library") searches.push(value as EffectSpec);
      for (const item of Object.values(value)) walk(item);
    }
  };
  walk([...(def.activated ?? []).map((a) => a.effect), ...def.triggered.map((t) => t.effect)]);
  for (const search of searches) {
    const filter = (search as { filter?: CardFilter }).filter;
    const named = [...(filter?.subtypes ?? []), ...(filter?.subtype !== undefined ? [filter.subtype] : [])];
    const basics = named.filter((t) => BASIC[t] !== undefined);
    if (basics.length > 0) for (const t of basics) out.add(BASIC[t]!);
    else if (filter?.type === "land" || filter?.supertype === "basic" || named.includes("Gate")) for (const c of COLORS) out.add(c);
  }
  return out;
}

/** The faces `def`'s card can be played as from a hand: either side of a modal
 * double-faced card (rules 712.11b, 712.12), and the front alone of one that
 * transforms or flips once it is out. */
export function playableFaces(registry: CardRegistry, def: CardDefinition): readonly CardDefinition[] {
  if (def.faces === null || def.transform || def.flip) return [def];
  return def.faces.filter((name) => registry.has(name)).map((name) => registry.get(name));
}

/**
 * The lands `def`'s card in a hand could be this turn's land drop as: itself,
 * both sides of a Pathway, the one behind a spell (Sea Gate Restoration's Sea
 * Gate, Reborn). Empty for a card that is no land there, Growing Rites of
 * Itlimoc among them. The mulligan counted such a spell for a land and nothing
 * else that reads a hand did, so three lands in, a scry put Sea Gate
 * Restoration on the bottom as a seven-drop (2026-12-23).
 */
export function landFaces(registry: CardRegistry, def: CardDefinition): readonly CardDefinition[] {
  return playableFaces(registry, def).filter((face) => face.types.includes("land"));
}

/** The colours `def`'s card in a hand would make as the land drop, whichever
 * land it is played as ({@link cardManaColors}); `null` where it is no land. */
export function landDropColors(
  registry: CardRegistry,
  def: CardDefinition,
  identity: readonly Color[] = COLORS,
): ReadonlySet<Color> | null {
  const faces = landFaces(registry, def);
  return faces.length === 0 ? null : new Set(faces.flatMap((face) => [...cardManaColors(face, identity)]));
}

/** The colours `def`'s printed mana abilities make. */
function printedManaColors(
  def: CardDefinition,
  identity: readonly Color[],
  chosen: Color | null,
  forCreature = false,
): Color[] {
  return (def.activated ?? []).flatMap((ability) => addManaColors(ability.effect, identity, chosen, forCreature));
}

/** The colours permanent or card `id` could make mana of: by the text it has
 * now, a Pathway's played as its other side or a copy's, and none of its own
 * where that is lost (Tropical Island under Blood Moon). By its card's own
 * name Tidechannel Pathway made {G}, and Fell Mire, the land behind Fell the
 * Profane, was no source at all (2026-12-23). */
function colorsOf(
  state: GameState,
  registry: CardRegistry,
  id: ObjectId,
  identity: readonly Color[],
  forCreature = false,
): Set<Color> {
  const object = state.objects[id];
  const name = object === undefined ? undefined : rulesTextName(object);
  if (object === undefined || name === undefined || !registry.has(name)) return new Set();
  const intrinsic = intrinsicManaColors(state, registry, object);
  if (manaAbilitiesLostAt(state, registry, object) !== null) return new Set(intrinsic);
  return new Set([
    ...intrinsic,
    ...printedManaColors(
      registry.get(name),
      identity,
      object.chosenOnEnter != null && isColor(object.chosenOnEnter) ? object.chosenOnEnter : null,
      forCreature,
    ),
  ]);
}

/** The colours permanent `id` could make mana of to cast a creature with,
 * Ancient Ziggurat's and Cavern of Souls' among them. */
export function creatureManaColors(state: GameState, registry: CardRegistry, id: ObjectId): Set<Color> {
  const controller = state.objects[id]?.controller;
  return colorsOf(state, registry, id, controller === undefined ? [] : (state.players[controller]?.commanderIdentity ?? []), true);
}

/** The colours permanents `me` controls can make mana of. */
function colorsOnBattlefield(state: GameState, registry: CardRegistry, me: PlayerId): Set<Color> {
  const identity = state.players[me]?.commanderIdentity ?? [];
  const have = new Set<Color>();
  for (const id of state.zones.shared.battlefield) {
    if (state.objects[id]?.controller !== me) continue;
    for (const c of colorsOf(state, registry, id, identity)) have.add(c);
  }
  return have;
}

/**
 * The colour to name for "as this enters, choose a colour" (Valgavoth's
 * Lair, the Thriving lands) out of `options`: within the commander's colour
 * identity whenever an option is, the one the spells in hand and the
 * commanders waiting in the command zone want most by mana symbol — ten
 * times over when nothing we control makes it yet. With nothing wanted, one
 * we can't make yet. Ties keep `options`' order.
 *
 * Reported from a live game (2026-10-05): a Temur bot named white for
 * Valgavoth's Lair, as every controller answered the choice with
 * `options[0]`.
 */
export function colorToName(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  options: readonly Color[],
  /** For one mana made now rather than a colour kept: a colour nothing in
   * hand asks for gets nothing for being one we can't make. */
  spentNow = false,
): Color {
  const identity = state.players[me]?.commanderIdentity ?? [];
  const inIdentity = options.filter((c) => identity.includes(c));
  const allowed = inIdentity.length > 0 ? inIdentity : options;
  const have = colorsOnBattlefield(state, registry, me);
  const pips = new Map<Color, number>();
  const waiting = state.zones.shared.command.filter((id) => state.objects[id]?.owner === me);
  for (const id of [...(state.zones.perPlayer[me]?.hand ?? []), ...waiting]) {
    const name = state.objects[id]?.cardName;
    if (name === undefined || !registry.has(name)) continue;
    const def = registry.get(name);
    if (def.types.includes("land")) continue;
    const cost = parseManaCost(def.manaCost);
    for (const c of COLORS) pips.set(c, (pips.get(c) ?? 0) + cost.colored[c]);
  }
  const score = (c: Color): number => (pips.get(c) ?? 0) * (have.has(c) ? 1 : 10) + (have.has(c) || spentNow ? 0 : 1);
  return allowed.reduce((best, c) => (score(c) > score(best) ? c : best));
}

/** Whether every option of a choice is a colour — a "choose a colour". */
export function allColors(options: readonly string[]): options is readonly Color[] {
  return options.length > 0 && options.every(isColor);
}

/** The colours `me` needs and has no permanent to make. */
export function missingColors(state: GameState, registry: CardRegistry, me: PlayerId): Set<Color> {
  const identity = state.players[me]?.commanderIdentity ?? [];
  const needed = new Set<Color>(identity);
  if (needed.size === 0) {
    for (const id of state.zones.perPlayer[me]?.hand ?? []) {
      const name = state.objects[id]?.cardName;
      if (name === undefined || !registry.has(name)) continue;
      const cost = parseManaCost(registry.get(name).manaCost);
      for (const c of COLORS) if (cost.colored[c] > 0) needed.add(c);
    }
  }
  for (const id of state.zones.shared.battlefield) {
    if (needed.size === 0) break;
    if (state.objects[id]?.controller !== me) continue;
    for (const c of colorsOf(state, registry, id, identity)) needed.delete(c);
  }
  return needed;
}

/**
 * How much each missing colour is wanted: one, plus a point for each of its
 * mana symbols among the spells in hand and the commanders waiting in the
 * command zone — and a quarter of that when a land in hand already makes it.
 * The Sultai autopsy (seed 73): two colours missing, a fetch took a Swamp
 * with Sunken Hollow in hand and five green spells waiting, and the deck sat
 * six turns with no green source.
 */
function colorWants(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  missing: ReadonlySet<Color>,
  identity: readonly Color[],
): Map<Color, number> {
  const want = new Map<Color, number>([...missing].map((c) => [c, 1]));
  const inHand = new Set<Color>();
  const zones = state.zones.perPlayer[me];
  const waiting = state.zones.shared.command.filter((id) => state.objects[id]?.owner === me);
  for (const id of [...(zones?.hand ?? []), ...waiting]) {
    const name = state.objects[id]?.cardName;
    if (name === undefined || !registry.has(name)) continue;
    const def = registry.get(name);
    if (def.types.includes("land")) {
      for (const c of colorsOf(state, registry, id, identity)) inHand.add(c);
      continue;
    }
    const cost = parseManaCost(def.manaCost);
    for (const c of missing) want.set(c, (want.get(c) ?? 1) + cost.colored[c]);
  }
  for (const c of inHand) if (want.has(c)) want.set(c, (want.get(c) ?? 1) / 4);
  return want;
}

/**
 * `ids` — cards a search or a "look at" may take — best first: the lands that
 * make the most wanted missing colours (`colorWants`), then the ones that make
 * the colours we have the fewest sources of, counting each land as it's taken,
 * so a search for two takes two different basics. Ties keep the order given.
 * Only reorders a choice among lands alone: a tutor that could take anything
 * is left to whatever ranks it.
 *
 * Reported from a live game (2026-10-04): Encroaching Dragonstorm found two
 * Forests for a Temur deck with an Island and a Mountain on offer — Command
 * Tower already made every colour, so nothing was "missing" and library order
 * stood.
 */
export function newColorsFirst(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  ids: readonly ObjectId[],
): ObjectId[] {
  const lands = ids.every((id) => {
    const name = state.objects[id]?.cardName;
    return name !== undefined && registry.has(name) && registry.get(name).types.includes("land");
  });
  if (!lands || ids.length < 2) return [...ids];
  const identity = state.players[me]?.commanderIdentity ?? [];
  const missing = missingColors(state, registry, me);
  const want = missing.size === 0 ? new Map<Color, number>() : colorWants(state, registry, me, missing, identity);
  // What each colour the deck uses is made by now: the permanents we control.
  const useful = new Set<Color>(identity.length > 0 ? identity : COLORS);
  const sources = new Map<Color, number>([...useful].map((c) => [c, 0]));
  for (const id of state.zones.shared.battlefield) {
    if (state.objects[id]?.controller !== me) continue;
    for (const c of colorsOf(state, registry, id, identity)) {
      if (sources.has(c)) sources.set(c, (sources.get(c) ?? 0) + 1);
    }
  }
  const colors = new Map(ids.map((id) => [id, colorsOf(state, registry, id, identity)]));
  const score = (id: ObjectId): number => {
    let missingGain = 0;
    let spread = 0;
    for (const c of colors.get(id) ?? []) {
      missingGain += want.get(c) ?? 0;
      if (sources.has(c)) spread += 1 / (1 + (sources.get(c) ?? 0));
    }
    // A missing colour outranks any spread.
    return missingGain * 100 + spread;
  };
  const left = [...ids];
  const out: ObjectId[] = [];
  while (left.length > 0) {
    let best = 0;
    for (let i = 1; i < left.length; i += 1) if (score(left[i]) > score(left[best])) best = i;
    const [id] = left.splice(best, 1);
    out.push(id);
    for (const c of colors.get(id) ?? []) {
      if (sources.has(c)) sources.set(c, (sources.get(c) ?? 0) + 1);
      want.delete(c);
    }
  }
  return out;
}

/** The permanents `me` could tap for mana, each as the colours it makes (an
 * empty set for one that makes only colourless), one mana a source as `lands`
 * counts them; `untappedOnly`, those that could this turn. */
export function manaSourceColors(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  untappedOnly = false,
): Set<Color>[] {
  const identity = state.players[me]?.commanderIdentity ?? [];
  const sources: Set<Color>[] = [];
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object?.controller !== me || (untappedOnly && object.tapped)) continue;
    const colors = colorsOf(state, registry, id, identity);
    if (colors.size > 0 || effectiveTypes(state, registry, object).includes("land")) sources.push(colors);
  }
  return sources;
}

const pipsOf = (cost: string | null | undefined): Color[] => {
  const parsed = parseManaCost(cost ?? null);
  return COLORS.flatMap((c) => Array<Color>(parsed.colored[c]).fill(c));
};

const dropColors = new WeakMap<CardDefinition, { readonly colors: ReadonlySet<Color> | null }>();

/** {@link manaSourceColors} with the lands in hand to come, each as the
 * colours it would make: what `me` will be paying with in a turn or two. */
export function manaSourcesToCome(state: GameState, registry: CardRegistry, me: PlayerId): ReadonlySet<Color>[] {
  const sources: ReadonlySet<Color>[] = manaSourceColors(state, registry, me);
  for (const id of state.zones.perPlayer[me]?.hand ?? []) {
    const name = state.objects[id]?.cardName;
    if (name === undefined || !registry.has(name)) continue;
    const def = registry.get(name);
    let known = dropColors.get(def);
    if (known === undefined) dropColors.set(def, (known = { colors: landDropColors(registry, def) }));
    if (known.colors !== null) sources.push(known.colors);
  }
  return sources;
}

/** How many of a cost's coloured symbols `sources` can't pay, each source
 * paying one. */
export function pipsShort(cost: string | null | undefined, sources: readonly ReadonlySet<Color>[]): number {
  const pips = pipsOf(cost);
  return pips.length === 0 ? 0 : pips.length - payablePips(pips, sources);
}

/** What a spell that can wait for another player's turn counts for beside one
 * we would cast now: the counterspell the mana would be held up for. */
const CAN_WAIT = 0.4;

/** The most mana value of spells in hand (and commanders waiting) that
 * `sources` pay for this turn: the best one, or the best two together; an
 * instant or a card with flash at {@link CAN_WAIT} of it. */
function castThisTurn(state: GameState, registry: CardRegistry, me: PlayerId, sources: readonly ReadonlySet<Color>[]): number {
  const spells: { readonly cost: number; readonly value: number; readonly pips: readonly Color[] }[] = [];
  const waiting = state.zones.shared.command.filter((id) => state.objects[id]?.owner === me && state.objects[id]?.isCommander === true);
  for (const id of [...(state.zones.perPlayer[me]?.hand ?? []), ...waiting]) {
    const name = state.objects[id]?.cardName;
    if (name === undefined || !registry.has(name)) continue;
    const def = registry.get(name);
    if (def.types.includes("land") || def.manaCost === null) continue;
    const tax = waiting.includes(id) ? 2 * (state.players[me]?.commanderCastCounts[name] ?? 0) : 0;
    const cost = manaValue(parseManaCost(def.manaCost)) + tax;
    const pips = pipsOf(def.manaCost);
    const waits = def.types.includes("instant") || def.keywords.includes("flash");
    if (cost > 0 && cost <= sources.length && payablePips(pips, sources) === pips.length) {
      spells.push({ cost, value: cost * (waits ? CAN_WAIT : 1), pips });
    }
  }
  let most = 0;
  spells.forEach((a, i) => {
    most = Math.max(most, a.value);
    for (const b of spells.slice(i + 1)) {
      if (a.value + b.value <= most || a.cost + b.cost > sources.length) continue;
      const pips = [...a.pips, ...b.pips];
      if (payablePips(pips, sources) === pips.length) most = a.value + b.value;
    }
  });
  return most;
}

/**
 * `ids`, lands a search may put onto our battlefield in our own turn, best
 * first: those that let us cast more this turn than the lands we have, and
 * otherwise {@link newColorsFirst}. A land that enters tapped casts nothing
 * this turn, and one that may enter untapped for life counts as untapped (the
 * life is asked about when it enters).
 *
 * A fetch took the land with the most new colours whatever was in hand: on
 * turn two, Farseek in hand and no green, it would have found a tapped
 * Triome, so a Misty Rainforest read as casting nothing and a Swamp was
 * played over it (an EDHREC average Jodah deck, 2026-12-16).
 */
export function landsToFind(state: GameState, registry: CardRegistry, me: PlayerId, ids: readonly ObjectId[]): ObjectId[] {
  const ranked = newColorsFirst(state, registry, me, ids);
  const casts = landsThatCast(state, registry, me, ids);
  return casts === null ? ranked : [...ranked.filter((id) => casts.has(id)), ...ranked.filter((id) => !casts.has(id))];
}

/** Of `ids`, the lands that let us cast the most this turn, where that is
 * more than without one; `null` where none does. */
export function landsThatCast(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  ids: readonly ObjectId[],
): ReadonlySet<ObjectId> | null {
  const identity = state.players[me]?.commanderIdentity ?? [];
  const sources = manaSourceColors(state, registry, me, true);
  let most = castThisTurn(state, registry, me, sources);
  let casts: Set<ObjectId> | null = null;
  for (const id of ids) {
    const object = state.objects[id];
    if (object === undefined || !registry.has(object.cardName) || staysTappedAsItEnters(state, registry, object)) continue;
    const value = castThisTurn(state, registry, me, [...sources, colorsOf(state, registry, id, identity)]);
    if (value > most) {
      most = value;
      casts = new Set([id]);
    } else if (value === most && casts !== null) casts.add(id);
  }
  return casts;
}

/** How much more mana value we cast this turn with `land` on our battlefield
 * untapped than without it. */
export function castGain(state: GameState, registry: CardRegistry, me: PlayerId, land: ObjectId): number {
  const sources = manaSourceColors(state, registry, me, true);
  const colors = colorsOf(state, registry, land, state.players[me]?.commanderIdentity ?? []);
  return castThisTurn(state, registry, me, [...sources, colors]) - castThisTurn(state, registry, me, sources);
}

/** Whether a land enters tapped, always or as the board stands (a Moor with
 * its condition unmet), with no way to pay or reveal past it: as `face`, for a
 * card that could be more than one. */
function staysTappedAsItEnters(
  state: GameState,
  registry: CardRegistry,
  object: GameObject,
  face = registry.get(object.cardName),
): boolean {
  return face.static.some((ability) => {
    const r = ability.replacement;
    if (r?.event !== "enters-battlefield" || r.tappedUnlessRevealFromHand !== undefined || r.mayPayLife !== undefined) return false;
    if (r.tapped === true) return true;
    return r.tappedUnless !== undefined && !staticConditionMet(state, registry, object, r.tappedUnless);
  });
}

/** The colours a card in hand could make next turn if it were the land
 * drop, played as `face` (`landFaces`): its own mana abilities and basic land
 * types, or — a land that fetches untapped (Windswept Heath, Prismatic Vista) —
 * those of the lands in our library its search can find. A land that enters
 * tapped, always or as the board stands (a Moor with its condition unmet), is
 * `null`: no mana next turn. An empty set is a colourless source. */
function nextDropColors(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  id: ObjectId,
  identity: readonly Color[],
  face: CardDefinition,
): Set<Color> | null {
  const object = state.objects[id];
  if (object === undefined || staysTappedAsItEnters(state, registry, object, face)) return null;
  // In hand the card reads as its front (rule 712.8a).
  const own =
    face.name === object.cardName ? colorsOf(state, registry, id, identity) : new Set(printedManaColors(face, identity, null));
  if (own.size > 0) return own;
  const found = new Set<Color>();
  let fetches = false;
  for (const ability of face.activated ?? []) {
    const effect = ability.effect;
    if (effect?.kind !== "search-library" || effect.destination !== "battlefield" || effect.enterTapped === true) continue;
    if (ability.cost.mana !== null && ability.cost.mana !== undefined) continue;
    fetches = true;
    for (const card of state.zones.perPlayer[me]?.library ?? []) {
      if (!matchesFilter(state, registry, card, effect.filter, { you: me })) continue;
      for (const c of colorsOf(state, registry, card, identity)) found.add(c);
    }
  }
  // A land with only colourless mana is still a source for generic.
  return fetches ? found : own;
}

/** Whether `pips` (one colour each) can be paid one a source, by sources
 * making `sources`' colours: the most of them that can, by augmenting paths. */
function payablePips(pips: readonly Color[], sources: readonly ReadonlySet<Color>[]): number {
  const owner: number[] = sources.map(() => -1);
  const tryPip = (pip: number, seen: boolean[]): boolean => {
    for (let s = 0; s < sources.length; s += 1) {
      if (seen[s] || !sources[s].has(pips[pip])) continue;
      seen[s] = true;
      if (owner[s] === -1 || tryPip(owner[s], seen)) {
        owner[s] = pip;
        return true;
      }
    }
    return false;
  };
  let paid = 0;
  for (let pip = 0; pip < pips.length; pip += 1) if (tryPip(pip, sources.map(() => false))) paid += 1;
  return paid;
}

/** What a commander's cost all but paid is worth against all of it: a
 * quarter of the share paid. Being castable next turn is what a land line
 * buys; four colours of five buy little. At a half, Moldering Gym's line
 * (four of five) still beat Krosan Verge's (all five) on the HK3Z2 board. */
const PARTLY_READY = 0.25;

/**
 * How near `me`'s commanders are to being cast on our next turn, each by its
 * mana value: for one waiting in the command zone, 1 when the permanents we
 * control and one land drop from hand pay its whole cost, tax included (each
 * coloured symbol by a source of its colour, one a source, the rest by any
 * source), and otherwise {@link PARTLY_READY} of the share of its symbols
 * they pay; one in our hand the same, with no tax (rule 903.8 taxes only a
 * cast from the command zone); for one cast or on the battlefield, 1, so
 * casting it gives nothing up (one that leaves at the end step reads as
 * waiting); and for one in a graveyard, exile or a
 * library, 0: it can't be cast from there. Summed over our commanders, each
 * times its mana value: a five-drop a round late is a bigger loss than a
 * two-drop.
 *
 * A commander in hand once counted as out (it was looked for only in the
 * command zone, on the battlefield and on the stack): kept game CV5ME
 * (2026-11-30), a bot's Marang River Regent bounced its own attacking Ureni
 * of the Unwritten, due back in the command zone at the end step from
 * Hellkite Courser, because Ureni in hand read 7 and in the command zone 1.5.
 *
 * Each source is one mana, as `lands` counts them: a Sol Ring is one, not
 * two. Tapped permanents count (they untap first). The land drop is the one
 * of the lands in hand that pays most, a fetch by what it can find.
 *
 * Reported from a live game (2026-11-27, kept game HK3Z2-1): a five-colour
 * First Sliver deck with Polluted Delta and Windswept Heath in hand fetched a
 * Forest and cast Moldering Gym on turn 12, where an Island and Krosan
 * Verge's two lands made all five colours by turn 16. Nothing in the
 * evaluation read the commander's colours, so the Gym's permanent won, and
 * The First Sliver came a round late.
 */
export function commanderReadiness(state: GameState, registry: CardRegistry, me: PlayerId): number {
  // Our commanders by name: as dealt, and any marked on the board (a board
  // built by hand has no list).
  const names = new Set<string>(state.players[me]?.commanders ?? []);
  const waiting = new Map<string, ObjectId>();
  // Waiting in hand: cast from there with no tax.
  const inHand = new Set<string>();
  // In a graveyard, exile or a library: nothing to cast.
  const gone = new Set<string>();
  const zones = [
    state.zones.shared.command,
    state.zones.shared.battlefield,
    state.zones.shared.stack,
    state.zones.shared.exile,
    ...(state.zones.perPlayer[me] === undefined
      ? []
      : [state.zones.perPlayer[me].hand, state.zones.perPlayer[me].graveyard, state.zones.perPlayer[me].library]),
  ];
  for (const zone of zones) {
    for (const id of zone) {
      const object = state.objects[id];
      if (object === undefined || object.owner !== me || object.isCommander !== true || object.kind !== "card") continue;
      names.add(object.cardName);
      // One lent for the turn (Hellkite Courser) is as good as back already.
      if (zone === state.zones.shared.command || (zone === state.zones.shared.battlefield && goneAtEndStep(state, registry, object))) {
        waiting.set(object.cardName, id);
      } else if (zone === state.zones.perPlayer[me]?.hand) {
        waiting.set(object.cardName, id);
        inHand.add(object.cardName);
      } else if (zone !== state.zones.shared.battlefield && zone !== state.zones.shared.stack) gone.add(object.cardName);
    }
  }
  if (names.size === 0) return 0;
  let total = 0;
  let sources: Set<Color>[] | null = null;
  let drops: (Set<Color> | null)[] = [];
  for (const name of names) {
    if (!registry.has(name)) continue;
    const def = registry.get(name);
    const cost = parseManaCost(def.manaCost);
    const value = manaValue(cost);
    if (!waiting.has(name)) {
      if (!gone.has(name)) total += value;
      continue;
    }
    if (sources === null) {
      const identity = state.players[me]?.commanderIdentity ?? [];
      sources = manaSourceColors(state, registry, me);
      drops = [null];
      for (const id of state.zones.perPlayer[me]?.hand ?? []) {
        const card = state.objects[id]?.cardName;
        if (card === undefined || !registry.has(card)) continue;
        for (const face of landFaces(registry, registry.get(card))) {
          const colors = nextDropColors(state, registry, me, id, identity, face);
          if (colors !== null) drops.push(colors);
        }
      }
    }
    const pips = COLORS.flatMap((c) => Array<Color>(cost.colored[c]).fill(c));
    const tax = inHand.has(name) ? 0 : 2 * (state.players[me]?.commanderCastCounts[name] ?? 0);
    const generic = cost.generic + cost.colorless + tax;
    const owed = pips.length + generic;
    let ready = owed === 0 ? 1 : 0;
    for (const drop of drops) {
      const all = drop === null ? sources : [...sources, drop];
      const colored = payablePips(pips, all);
      const paid = colored + Math.min(generic, all.length - colored);
      ready = Math.max(ready, paid >= owed ? 1 : (PARTLY_READY * paid) / owed);
    }
    total += ready * value;
  }
  return total;
}

/** Whether a land makes mana, by itself or by what its text could come to:
 * Maze of Ith and Dark Depths don't. True when in doubt. */
export function landMakesMana(registry: CardRegistry, cardName: string): boolean {
  if (!registry.has(cardName)) return true;
  const def = registry.get(cardName);
  if (!def.types.includes("land")) return true;
  const basic = ["Plains", "Island", "Swamp", "Mountain", "Forest"];
  if (def.subtypes.some((subtype) => basic.includes(subtype))) return true;
  if (def.activated.some((ability) => isManaAbility(ability))) return true;
  // Anything else of its definition that could come to mana: an ability a
  // chapter gives it (Urza's Saga), a land it fetches, a basic type named
  // or chosen (Thran Portal), a land it copies (Vesuva).
  const whole = JSON.stringify(def);
  return (
    whole.includes('"add-mana"') ||
    whole.includes('"search-library"') ||
    whole.includes("ChosenLandType") ||
    whole.includes('"copyOnEnter":{') ||
    basic.some((subtype) => whole.includes(`"${subtype}"`))
  );
}

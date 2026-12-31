/**
 * The cards that end the game with as much mana as we like.
 *
 * A loop that makes mana wins nothing by itself (`combo-lines.ts`): what it is
 * for is digging to one of these. While one is still in the library the last
 * card of it is worth drawing, and a tutor has one thing to find; without one
 * a seat that goes on digging only decks itself (Rings of Brighthearth and
 * Basalt Monolith under Urza, Lord High Artificer, twice in one evening of
 * test boards, 2026-12-31).
 */

import type { CardDefinition } from "../cards/define.js";
import type { CardRegistry } from "../cards.js";
import type { ObjectId } from "../primitives.js";
import type { GameState } from "../state.js";

/** Whether a target of `spec` may be a player: by what it is, and not whose
 * ("a creature an opponent controls", Flame Discharge's `whose: "any"`). */
function mayBePlayer(spec: unknown): boolean {
  if (typeof spec === "string") return /^(any-target|player|opponent)|or-player$/.test(spec);
  if (Array.isArray(spec)) return spec.some(mayBePlayer);
  const { kind, of } = (spec ?? {}) as { readonly kind?: string; readonly of?: unknown };
  return of === undefined ? kind !== undefined && mayBePlayer(kind) : mayBePlayer(of);
}

/**
 * Whether something in `effect` deals damage to the other players or makes
 * them lose life, and not to us as well (Earthquake, Pestilence), nor to
 * creatures alone: at a target that may be a player, or at each opponent.
 */
function hurtsPlayers(effect: unknown, targets: readonly unknown[] | undefined): boolean {
  if (effect === null || typeof effect !== "object") return false;
  if (Array.isArray(effect)) return effect.some((part) => hurtsPlayers(part, targets));
  const node = effect as Record<string, unknown>;
  if (typeof node.kind === "string" && /^(damage|lose-life)/.test(node.kind)) {
    if (node.who !== undefined) return node.who !== "you" && node.who !== "each-player";
    if (node.filter !== undefined || (node.target === undefined && node.from === undefined)) return false;
    return (targets ?? []).some(mayBePlayer);
  }
  return Object.values(node).some((value) => hurtsPlayers(value, targets));
}

const known = new WeakMap<CardDefinition, boolean>();

/**
 * Whether `def` takes a player's whole life for mana alone: an X spell that
 * deals X or makes a player lose it (Crackle with Power, Exsanguinate, Torment
 * of Hailfire), an ability paid for in mana that does either and can be used
 * again, or one paid for in the counters an X brought (Walking Ballista).
 */
export function killsWithMana(def: CardDefinition): boolean {
  let kills = known.get(def);
  if (kills === undefined) {
    const forX = (def.manaCost ?? "").includes("{X}");
    const spell = forX && hurtsPlayers(def.effect, def.targets) && JSON.stringify(def.effect).includes('"x"');
    kills =
      spell ||
      def.activated.some(({ cost, effect, targets, zone, boast, exhaust, oncePerTurn }) => {
        // Not one its card is given up for from the hand (Twinshot Sniper),
        // nor one for once a turn or once at all (Duskwielder's boast).
        if ((zone ?? "battlefield") !== "battlefield" || boast === true || exhaust === true || oncePerTurn === true || !hurtsPlayers(effect, targets)) return false;
        const { mana, tap, ...others } = cost as unknown as { readonly mana: string | null; readonly tap: boolean } & Record<string, unknown>;
        const besides = Object.entries(others).filter(([, value]) => value !== undefined && value !== false).map(([field]) => field);
        if (besides.length === 0) return mana !== null && (!tap || mana.includes("{X}"));
        return forX && !tap && besides.length === 1 && besides[0] === "removeCounter";
      });
    known.set(def, kills);
  }
  return kills;
}

const onlyMana = (cost: unknown): boolean => {
  const { mana, ...others } = cost as { readonly mana: string | null } & Record<string, unknown>;
  return mana !== null && Object.values(others).every((value) => value === undefined || value === false);
};

/** The counter `def`'s ability at `index` loads it with for mana alone, where
 * another fires one at a player and nothing else (Walking Ballista's +1/+1);
 * `null` for any other. */
export function loadedWith(def: CardDefinition, index: number): string | null {
  const ability = def.activated[index];
  const { kind, target, counter } = (ability?.effect ?? {}) as { readonly kind?: string; readonly target?: unknown; readonly counter?: string };
  if (ability === undefined || kind !== "add-counter" || target !== "source" || counter === undefined || !onlyMana(ability.cost)) return null;
  const fires = def.activated.some(({ cost, effect, targets }) => {
    const { mana, removeCounter, ...others } = cost as unknown as { readonly mana: string | null; readonly removeCounter?: { readonly kind?: string } } & Record<string, unknown>;
    return mana === null && removeCounter?.kind === counter && Object.values(others).every((value) => value === undefined || value === false) && hurtsPlayers(effect, targets);
  });
  return fires ? counter : null;
}

const digging = new WeakMap<CardDefinition, boolean>();

/** What an ability gives its controller of the library: cards drawn, looked
 * at to keep, or exiled to be played. */
const OF_THE_LIBRARY = /"kind":"(draw|look-and-choose|impulse-exile|reveal-until|reveal-top)"/;

/**
 * Whether `def` goes through our library for mana alone, as often as we like:
 * an ability paid for in mana and nothing else (Thrasios, Triton Hero; Urza,
 * Lord High Artificer; Kinnan, Bonder Prodigy).
 */
export function digsWithMana(def: CardDefinition): boolean {
  let digs = digging.get(def);
  if (digs === undefined) {
    digs = def.activated.some(({ cost, effect, zone }) => {
      const { mana, tap, ...others } = cost as unknown as { readonly mana: string | null; readonly tap: boolean } & Record<string, unknown>;
      if ((zone ?? "battlefield") !== "battlefield" || mana === null || mana === "{0}" || tap) return false;
      return Object.values(others).every((value) => value === undefined || value === false) && OF_THE_LIBRARY.test(JSON.stringify(effect ?? null));
    });
    digging.set(def, digs);
  }
  return digs;
}

/** The first of `ids` whose card `is` one. */
const among = (state: GameState, registry: CardRegistry, ids: readonly ObjectId[], is: (def: CardDefinition) => boolean): ObjectId | undefined =>
  ids.find((id) => {
    const name = state.objects[id]?.cardName;
    return name !== undefined && registry.has(name) && is(registry.get(name));
  });

/** The first of `ids` that kills with mana ({@link killsWithMana}). */
export const killerAmong = (state: GameState, registry: CardRegistry, ids: readonly ObjectId[]): ObjectId | undefined =>
  among(state, registry, ids, killsWithMana);

/** The first of `ids` that digs with it ({@link digsWithMana}). */
export const diggerAmong = (state: GameState, registry: CardRegistry, ids: readonly ObjectId[]): ObjectId | undefined =>
  among(state, registry, ids, digsWithMana);

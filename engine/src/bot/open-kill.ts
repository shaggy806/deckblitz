/**
 * Whom our attack could kill this turn, and which plays could open the kill:
 * the arithmetic a player does before spending a turn's mana, asked ahead of
 * the search (`EvalBotController.killOpened`).
 *
 * The one-move search finds a kill only among the moves it has time to play
 * out, and on the boards that have one it has time for the fewest: a seat with
 * a 50/48 Cloud, Midgar Mercenary and the last opponent on 36 scored seven
 * moves of a dozen, none of them Rogue's Passage, cast ten cards and had not
 * {2} left for Ghostly Prison (the kept game 745Q7-1 turn 28). Over the kept
 * games 78 attacks had the power for a player behind an attack tax and not the
 * mana, in 23 of them with nobody else left to attack: Craterhoof Behemoth cast
 * for the last of it, 158 power against 29 life (read 2026-12-22).
 *
 * Nothing here decides anything: a play it names is then played out.
 */

import type { Action } from "../actions.js";
import type { CardDefinition } from "../cards/define.js";
import type { CardRegistry } from "../cards.js";
import { actionTexts, definitionCast } from "../cast-text.js";
import { withComputedCache } from "../characteristics.js";
import { whyCannotAttack } from "../combat/eligibility.js";
import { attackCaps } from "../combat/limits.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { rulesTextName } from "../state.js";
import { attackKills, attackTaxAt, canBlock, combatCreatures, damageThrough } from "./combat-math.js";
import type { CombatCreature } from "./combat-math.js";
import { manaPayableNow } from "./enough-x.js";

/** How much of a player's life the attackers we can send at them must have
 * the power for, blockers aside, for a play that opens a kill to be looked
 * for: the rest may be the play's own (a pump, an anthem). */
const IN_REACH = 0.6;

const hits = (c: CombatCreature): number => c.damage * (c.keywords.has("double-strike") ? 2 : 1);

/**
 * Each living opponent of `me`'s with the attackers that could be sent at them
 * this turn, those the mana still open pays an attack tax for (rule 508.1h)
 * and a cap seats (Silent Arbiter), and the blockers they have for them.
 */
function attacksOn(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
): { readonly player: PlayerId; readonly sent: readonly (readonly CombatCreature[])[]; readonly blockers: readonly CombatCreature[] }[] {
  const ours = combatCreatures(state, registry, me, true, true, true).filter((c) => c.canAttack);
  if (ours.length === 0) return [];
  let mana: number | undefined;
  const caps = attackCaps(state, registry);
  return state.turnOrder.flatMap((player) => {
    if (player === me || state.players[player].hasLost) return [];
    const able = ours.filter((c) => whyCannotAttack(state, registry, me, c.id, player) === null).sort((a, b) => hits(b) - hits(a));
    if (able.length === 0) return [];
    const blockers = combatCreatures(state, registry, player, true, false, true).filter((c) => c.canBlock);
    const tax = attackTaxAt(state, registry, player);
    let most = Math.min(caps?.most ?? Infinity, caps?.perDefender?.[player] ?? Infinity);
    if (tax === 0 && most >= able.length) return [{ player, sent: [able], blockers }];
    if (tax > 0) most = Math.min(most, Math.floor((mana ??= manaPayableNow(state, registry, me)) / tax));
    if (most === 0) return [];
    // Those there is room for: the biggest, or first what nothing can block.
    const open = able.filter((c) => !blockers.some((b) => canBlock(b, c)));
    const evasive = [...open, ...able.filter((c) => !open.includes(c))];
    return [{ player, sent: [able.slice(0, most), evasive.slice(0, most)], blockers }];
  });
}

/** The opponents our attack kills as the board stands, however they block. */
export function killsByAttack(state: GameState, registry: CardRegistry, me: PlayerId): PlayerId[] {
  return withComputedCache(
    () =>
      attacksOn(state, registry, me)
        .filter(({ player, sent, blockers }) => sent.some((attackers) => attackKills(state, registry, player, attackers, blockers)))
        .map(({ player }) => player),
    state,
  );
}

/** How much more damage our attack needs to kill each opponent it can go at, as
 * the board stands and however they block; nothing where it kills. */
export function shortOfKill(state: GameState, registry: CardRegistry, me: PlayerId): ReadonlyMap<PlayerId, number> {
  return withComputedCache(
    () =>
      new Map(
        attacksOn(state, registry, me).map(({ player, sent, blockers }) => {
          const through = Math.max(...sent.map((attackers) => damageThrough(attackers, blockers).damage));
          return [player, Math.max(0, state.players[player].life - through)] as const;
        }),
      ),
    state,
  );
}

/** Whether our creatures ready to attack have the power for {@link IN_REACH}
 * of some opponent's life, whatever blocks, taxes or forbids it: then one play
 * may be all the kill wants. */
export function killInReach(state: GameState, registry: CardRegistry, me: PlayerId): boolean {
  return withComputedCache(() => {
    const power = combatCreatures(state, registry, me, true, true, true)
      .filter((c) => state.objects[c.id]?.summoningSick !== true || c.keywords.has("haste"))
      .reduce((sum, c) => sum + hits(c), 0);
    return state.turnOrder.some((p) => p !== me && !state.players[p].hasLost && power >= IN_REACH * state.players[p].life);
  }, state);
}

const stopsAttacks = new WeakMap<CardDefinition, boolean>();

/** The opponents' permanents that tax, cap or forbid attacks (Ghostly Prison,
 * Crawlspace, Moat): with one of them gone, the attack may be the kill. */
export function attackStoppers(state: GameState, registry: CardRegistry, me: PlayerId): ObjectId[] {
  return state.zones.shared.battlefield.filter((id) => {
    const object = state.objects[id];
    if (object === undefined || object.controller === me || state.players[object.controller]?.hasLost !== false) return false;
    const name = rulesTextName(object);
    if (!registry.has(name)) return false;
    const def = registry.get(name);
    let stops = stopsAttacks.get(def);
    if (stops === undefined) {
      stopsAttacks.set(def, (stops = /"attack(?:Tax|Limit)"|"cant-attack"/.test(JSON.stringify(def.static))));
    }
    return stops;
  });
}

/** What a play has to do to open a kill, best first: get attackers past the
 * blockers; take the blockers away, or the life itself; or make the attackers
 * bigger or more. Words of the definition vocabulary, looked for in what the
 * play does. */
const OPENS: readonly RegExp[] = [
  /"(?:unblockable|cant-be-blocked|cant-block|flying|menace|shadow|intimidate|fear|skulk|horsemanship|landwalk)"/,
  /"kind":"(?:destroy|exile|return-to-hand|tap|damage|each-deals-damage|lose-life|fight|gain-control)/,
  /"kind":"(?:modify-pt|switch-pt|become(?:-copy)?"|add-counter|counters-d|double-)|"grantPt|"(?:trample|double-strike|haste)"/,
];

const rankOf = (text: string): number => OPENS.findIndex((words) => words.test(text));

const spellRanks = new WeakMap<CardDefinition, number>();

/** How likely `action` is to open a kill (the index in {@link OPENS}, the
 * lower the better), or `null` for a play that does none of it. */
export function opensAttack(state: GameState, registry: CardRegistry, action: Action): number | null {
  if (action.type === "cast-spell") {
    const def = definitionCast(registry, state.objects[action.card]?.cardName ?? "", action.face);
    if (def === undefined) return null;
    const plain = def.castModal === null && action.overload !== true && action.kicked !== true && action.splice === undefined;
    let rank = plain ? spellRanks.get(def) : undefined;
    if (rank === undefined) {
      // What it says as it is cast, and what a permanent brings.
      const does = actionTexts(state, registry, action).map((text) => text.effect);
      rank = rankOf(JSON.stringify([does, def.static, def.triggered.map((t) => t.effect), def.keywords.filter((k) => k === "haste")]));
      if (plain) spellRanks.set(def, rank);
    }
    return rank < 0 ? null : rank;
  }
  if (action.type !== "activate-ability") return null;
  const source = state.objects[action.source];
  const name = source === undefined ? undefined : rulesTextName(source);
  if (name === undefined || !registry.has(name)) return null;
  const def = registry.get(name);
  const ability = def.activated[action.abilityIndex];
  if (ability === undefined) return null;
  // An equip gives what the Equipment does (Whispersilk Cloak).
  const rank = rankOf(JSON.stringify([ability.effect, ability.effect?.kind === "attach" ? def.static : null]));
  return rank < 0 ? null : rank;
}

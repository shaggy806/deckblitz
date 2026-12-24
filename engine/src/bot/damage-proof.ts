/**
 * Whether all damage that would be dealt to a creature is prevented, whatever
 * deals it: a shield on it ("prevent all damage that would be dealt this turn
 * to target creature", Kurbis, Harvest Celebrant's — an `ActiveReplacement`),
 * or a static on the battlefield whose prevention reaches it (Vigor's "if
 * damage would be dealt to another creature you control, prevent that
 * damage"). The bots' combat arithmetic reads such a creature as one no
 * damage kills: it blocks for nothing, and a gang of them kills an attacker
 * without losing anything.
 *
 * Kept game Y9RMC (2026-11-30): Prossh's bot attacked a board under Vigor,
 * Vigor itself shielded, with Multani and Korvold. Every blocker was safe, so
 * Alice blocked with five creatures: Multani died, and Vigor put the damage
 * it prevented on her creatures as 27 +1/+1 counters. v1's blocks, which
 * every attack search predicts its defenders with, had none of them block.
 *
 * Only prevention with no condition to read counts: none on what deals the
 * damage (`source`, `fromSelf`, a colour shared), no limit on how much (`ifAtMost`,
 * a count of it), not a "may", not noncombat damage only, not a static with a
 * condition of its own. Anything else answers no, as before this, so a wrong
 * answer can only miss prevention, never invent it. Damage that can't be
 * prevented (rule 615.12) isn't read: rare, and the engine's combat is exact
 * whatever this says. Nor does a shield count where its price, the creature's
 * own counters, kills it just as well ({@link shrinksAway}).
 *
 * {@link damageToKill} is the question the bots ask with it: how much damage
 * kills this creature, if any does.
 */
import {
  computeCharacteristics,
  computedCacheMemo,
  hasLostAbilities,
  lethalDamageLeft,
  staticConditionMet,
  staticsBearing,
} from "../characteristics.js";
import type { CardRegistry } from "../cards/card-registry.js";
import type { StaticAbility } from "../cards/define.js";
import { matchesFilter } from "../filter.js";
import type { CardFilter } from "../filter.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { ActiveReplacement, GameObject, GameState } from "../state.js";
import { rulesTextName } from "../state.js";

/** The fields of a `would-deal-damage` replacement this reads. */
interface DamageRule {
  readonly event?: string;
  readonly instead?: unknown;
  readonly combat?: boolean;
  readonly source?: unknown;
  readonly fromSelf?: boolean;
  readonly fromOther?: true;
  readonly fromAttached?: true;
  readonly to?: string;
  readonly toOther?: true;
  readonly ifAtMost?: number;
  readonly ifAtLeast?: number;
  readonly toFilter?: CardFilter;
  readonly sharesColorWithRecipient?: true;
  readonly byTargetingRecipient?: true;
  readonly may?: true;
}

/** Whether `rule` prevents all of any combat damage, from anything, or with
 * `combat` false all of any other. */
function preventsAll(rule: DamageRule | undefined, combat: boolean): rule is DamageRule {
  if (rule === undefined || rule.event !== "would-deal-damage") return false;
  const instead = rule.instead as { readonly prevent?: unknown; readonly perSourceTo?: unknown } | undefined;
  return (
    instead !== undefined &&
    instead.prevent === true &&
    instead.perSourceTo === undefined &&
    (rule.combat === undefined || rule.combat === combat) &&
    rule.source === undefined &&
    rule.fromSelf !== true &&
    rule.fromOther !== true &&
    rule.fromAttached !== true &&
    rule.ifAtMost === undefined &&
    rule.ifAtLeast === undefined &&
    rule.sharesColorWithRecipient !== true &&
    rule.byTargetingRecipient !== true &&
    rule.may !== true
  );
}

/**
 * Whether a shield saves a creature of `toughness` from nothing its toughness
 * wouldn't, by what it does with the damage (`then`): it takes that many +1/+1
 * counters off it or puts -1/-1 counters on it (Protean Hydra, Sekki,
 * Phyrexian Hydra), or takes one off for each hit and this is the last
 * (Unbreathing Horde, the Phantoms). Read as proof against all damage,
 * Phyrexian Hydra went at a Worldspine Wurm, and Blasphemous Act was cast over
 * our own Hydras as though it spared them (2026-12-23).
 */
function shrinksAway(then: unknown, toughness: number): boolean {
  const effect = then as
    | { readonly kind?: string; readonly counter?: string; readonly amount?: unknown; readonly effects?: readonly unknown[] }
    | undefined;
  if (effect?.kind === "sequence") return effect.effects?.some((part) => shrinksAway(part, toughness)) === true;
  const shrinks =
    (effect?.kind === "remove-counter" && effect.counter === "+1/+1") || (effect?.kind === "add-counter" && effect.counter === "-1/-1");
  return shrinks && (effect.amount !== 1 || toughness <= 1);
}

/** Whether `rule`, `source`'s, reaches the permanent `object`. */
function reaches(
  state: GameState,
  registry: CardRegistry,
  rule: DamageRule,
  source: GameObject,
  object: GameObject,
): boolean {
  if (rule.toOther === true && source.id === object.id) return false;
  const filtered = (): boolean =>
    rule.toFilter === undefined ||
    matchesFilter(state, registry, object.id, rule.toFilter, { you: source.controller, source: source.id });
  switch (rule.to) {
    case undefined:
      return filtered();
    case "self":
      return source.id === object.id;
    case "attached":
      return source.attachedTo === object.id;
    case "your-side":
      return object.controller === source.controller && filtered();
    default:
      // A player, a chosen player's side: not read.
      return false;
  }
}

/** Whether all combat damage that would be dealt to `id` is prevented, or with
 * `combat` false all other damage (a Fog Bank dies to a Blasphemous Act).
 * Kept with a cache region's other reads: a combat declared by v1 asks it of
 * each blocker for each attacker, and of each pair of them. */
export function damageProof(state: GameState, registry: CardRegistry, id: ObjectId, combat = true): boolean {
  return computedCacheMemo(`damage-proof:${id}:${combat}`, () => damageProofUnkept(state, registry, id, combat));
}

function damageProofUnkept(state: GameState, registry: CardRegistry, id: ObjectId, combat: boolean): boolean {
  const object = state.objects[id];
  if (object === undefined || object.zone !== "battlefield") return false;
  for (const active of state.activeReplacements ?? []) {
    const rule = active.replacement as DamageRule | undefined;
    if (!preventsAll(rule, combat) || limited(active)) continue;
    // On a player's side, not on it.
    if (active.onlyPlayers !== undefined || active.recipients !== undefined) continue;
    const target = active.target;
    if (target === undefined) {
      // A shield on no one in particular: everything it reaches (a Fog).
      if (rule.to === undefined && rule.toFilter === undefined) return true;
      continue;
    }
    if (target.kind !== "object" || target.object !== id) continue;
    const stint = active.zoneChangeCount;
    if (stint === undefined || stint === (object.zoneChangeCount ?? 0)) return true;
  }
  for (const { source, ability, rule } of shieldStatics(state, registry, (r) => preventsAll(r, combat))) {
    if (ability.condition !== undefined || !reaches(state, registry, rule, source, object)) continue;
    const { then } = rule.instead as { readonly then?: unknown };
    if (then === undefined || !shrinksAway(then, computeCharacteristics(state, registry, id).toughness)) return true;
  }
  return false;
}

/** Whether a shield has a limit of its own: the next N damage (`left`, `next`,
 * `eachRecipient`), one step's (`combatStep`), one source's (`from`,
 * `byFilter`), or it redirects. Read without the first, a Grizzly Bears with
 * "prevent the next 1 damage" on it was one no damage kills, and v1 sent it
 * into a Craw Wurm (2026-12-23). */
const limited = (shield: ActiveReplacement): boolean =>
  (["next", "left", "eachRecipient", "combatStep", "from", "byFilter", "redirect", "redirectToSource"] as const).some(
    (field) => shield[field] !== undefined,
  );

/** The permanents' statics whose damage replacement is one `sees` asks for. */
function* shieldStatics(
  state: GameState,
  registry: CardRegistry,
  sees: (rule: DamageRule | undefined) => rule is DamageRule,
): Generator<{ readonly source: GameObject; readonly ability: StaticAbility; readonly rule: DamageRule }> {
  for (const sourceId of staticsBearing(state, registry, "replacement")) {
    const source = state.objects[sourceId];
    if (source === undefined || state.players[source.controller]?.hasLost === true) continue;
    const name = rulesTextName(source);
    if (!registry.has(name)) continue;
    const statics = registry.get(name).static;
    if (!statics.some((s) => sees(s.replacement as DamageRule | undefined)) || hasLostAbilities(state, registry, source)) continue;
    for (const ability of statics) {
      const rule = ability.replacement as DamageRule | undefined;
      if (sees(rule)) yield { source, ability, rule };
    }
  }
}

/** Whether `rule` keeps all of an attacker's combat damage off the player it
 * covers: prevented, if only from sources its controller's opponents control
 * (Energy Field), or dealt to a permanent instead (rule 614.9: Empyrial
 * Archangel, Pariah). */
function sparesPlayer(rule: DamageRule | undefined): rule is DamageRule {
  if (rule === undefined) return false;
  const { redirect } = (rule.instead ?? {}) as { readonly redirect?: string };
  const fromOpponents = JSON.stringify(rule.source) === '{"controlledBy":"opponent"}';
  return preventsAll(
    {
      ...rule,
      ...(redirect === "self" || redirect === "attached" ? { instead: { prevent: true } } : {}),
      ...(fromOpponents ? { source: undefined } : {}),
    },
    true,
  );
}

/**
 * Whether no combat damage an opponent's attackers would deal `player` now
 * reaches them: a static of theirs takes all of it ({@link sparesPlayer}:
 * Solitary Confinement, Glacial Chasm), or a shield already up does (a fog,
 * "prevent all damage that would be dealt to you this turn"). Seven creatures
 * went for a player on 22 behind an Empyrial Archangel as if for the kill
 * (kept game VLPLA-1, turn 37).
 */
export function playerDamageProof(state: GameState, registry: CardRegistry, player: PlayerId): boolean {
  for (const active of state.activeReplacements ?? []) {
    if (!preventsAll(active.replacement as DamageRule, true) || limited(active)) continue;
    const { target, onlyPlayers, recipients } = active;
    if (onlyPlayers !== undefined) {
      if (onlyPlayers.includes(player)) return true;
    } else if (recipients !== undefined) {
      const { players, you } = recipients;
      if (players === "each" || (players === "you" && you === player) || (players === "opponents" && you !== player)) return true;
    } else if (target === undefined ? (active.replacement as DamageRule).toFilter === undefined : target.kind === "player" && target.player === player) {
      return true;
    }
  }
  for (const { source, ability, rule } of shieldStatics(state, registry, sparesPlayer)) {
    const covered =
      rule.to === undefined
        ? rule.toFilter === undefined
        : rule.to === "player" || ((rule.to === "you" || rule.to === "your-side") && source.controller === player);
    // An unattached Pariah's Shield sends the damage nowhere.
    if (!covered || ((rule.instead as { readonly redirect?: string }).redirect === "attached" && source.attachedTo === null)) continue;
    if (ability.condition === undefined || staticConditionMet(state, registry, source, ability.condition)) return true;
  }
  return false;
}

/**
 * The damage it takes to kill the creature `id` this turn: what is lethal to
 * it (its toughness, or its power under Zilortha), less what is marked on it.
 * `Infinity` where none does, deathtouch's included: all of it is prevented
 * ({@link damageProof}, of `combat` damage or of the rest), or the creature is
 * indestructible (rules 702.12b, 704.5g). Not of what comes as -1/-1 counters
 * (`asCounters`, from a source with wither or infect), which shrink an
 * indestructible creature to nothing like any other (rules 120.3d, 704.5f).
 *
 * Asked everywhere a bot asks whether damage kills. Block declarations learned
 * about indestructible on 2026-12-08, and the attacks and gang blocks beside
 * them didn't: an Ulamog stayed home from a Typhoid Rats, a 6/6 went into two
 * indestructible 3/3s that kill it for nothing, and a Blasphemous Act over our
 * own Avacyn counted as the death of our team (2026-12-23).
 */
export function damageToKill(
  state: GameState,
  registry: CardRegistry,
  id: ObjectId,
  { combat = true, asCounters = false }: { readonly combat?: boolean; readonly asCounters?: boolean } = {},
): number {
  if (damageProof(state, registry, id, combat)) return Infinity;
  const c = computeCharacteristics(state, registry, id);
  if (!c.keywords.has("indestructible")) return Math.max(1, lethalDamageLeft(c, state.objects[id]?.damageMarked ?? 0));
  return asCounters ? Math.max(1, c.toughness) : Infinity;
}

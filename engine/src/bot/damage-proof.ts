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
 * whatever this says.
 */
import { computedCacheMemo, hasLostAbilities, staticsBearing } from "../characteristics.js";
import type { CardRegistry } from "../cards/card-registry.js";
import { matchesFilter } from "../filter.js";
import type { CardFilter } from "../filter.js";
import type { ObjectId } from "../primitives.js";
import type { GameObject, GameState } from "../state.js";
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

/** Whether `rule` prevents all of any combat damage, from anything. */
function preventsAll(rule: DamageRule | undefined): rule is DamageRule {
  if (rule === undefined || rule.event !== "would-deal-damage") return false;
  const instead = rule.instead as { readonly prevent?: unknown; readonly perSourceTo?: unknown } | undefined;
  return (
    instead !== undefined &&
    instead.prevent === true &&
    instead.perSourceTo === undefined &&
    rule.combat !== false &&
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

/** Whether all damage that would be dealt to `id` is prevented. Kept with a
 * cache region's other reads: a combat declared by v1 asks it of each blocker
 * for each attacker, and of each pair of them. */
export function damageProof(state: GameState, registry: CardRegistry, id: ObjectId): boolean {
  return computedCacheMemo(`damage-proof:${id}`, () => damageProofUnkept(state, registry, id));
}

function damageProofUnkept(state: GameState, registry: CardRegistry, id: ObjectId): boolean {
  const object = state.objects[id];
  if (object === undefined || object.zone !== "battlefield") return false;
  for (const active of state.activeReplacements ?? []) {
    const rule = active.replacement as DamageRule | undefined;
    if (!preventsAll(rule)) continue;
    // Not a shield with a limit or a condition of its own: the next N damage
    // (`next`), one source's (`from`, `byFilter`), redirected rather than
    // prevented, players only, a set of recipients.
    const limits = active as unknown as Record<string, unknown>;
    if (
      ["next", "from", "byFilter", "redirect", "redirectToSource", "onlyPlayers", "recipients", "playersPermanents"].some(
        (field) => limits[field] !== undefined,
      )
    ) {
      continue;
    }
    const target = (active as { readonly target?: { readonly kind: string; readonly object?: ObjectId } }).target;
    if (target === undefined) {
      // A shield on no one in particular: everything it reaches (a Fog).
      if (rule.to === undefined && rule.toFilter === undefined) return true;
      continue;
    }
    if (target.kind !== "object" || target.object !== id) continue;
    const stint = (active as { readonly zoneChangeCount?: number }).zoneChangeCount;
    if (stint === undefined || stint === (object.zoneChangeCount ?? 0)) return true;
  }
  for (const sourceId of staticsBearing(state, registry, "replacement")) {
    const source = state.objects[sourceId];
    if (source === undefined || state.players[source.controller]?.hasLost === true) continue;
    const name = rulesTextName(source);
    if (!registry.has(name)) continue;
    const statics = registry.get(name).static;
    if (!statics.some((s) => preventsAll(s.replacement as DamageRule | undefined))) continue;
    if (hasLostAbilities(state, registry, source)) continue;
    for (const ability of statics) {
      const rule = ability.replacement as DamageRule | undefined;
      if (!preventsAll(rule) || ability.condition !== undefined) continue;
      if (reaches(state, registry, rule, source, object)) return true;
    }
  }
  return false;
}

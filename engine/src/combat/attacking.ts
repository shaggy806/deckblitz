/**
 * The attack-declaration rule that constrains a *set* of attackers rather
 * than any single one: a creature that must attack if able (rule 508.1d —
 * "attacks each combat if able", goad, encore) has to be in the declaration.
 *
 * Every other attack check asks "may this creature attack that defender?"
 * and is answered per pair by `eligibility.ts`, which also narrows *which*
 * defenders a goaded or encore creature may be sent at. Whether a required
 * attacker was left out can only be answered once the whole declaration is
 * known.
 *
 * **Checked against the offer, not the board**, as `blocking.ts` is: the
 * `declare-attackers` `LegalAction`'s `mustAttack` and `defendersFor` were
 * computed when attackers were asked for, so the engine's validator and the
 * client's Confirm button run the same check and can't disagree.
 */

import type { AttackPermanentCost, AttackerDeclaration, LegalAction } from "../actions.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { fitsCompany, joinedAsNeeded } from "./company.js";
import type { CompanyUnit } from "./company.js";
import type { AttackCaps } from "./limits.js";

/** The `declare-attackers` offer, which is all these checks need. */
export type AttackOffer = Extract<LegalAction, { kind: "declare-attackers" }>;

/** `attacker` must attack if able, could have, and wasn't declared. */
export type AttackingViolation = { readonly kind: "must-attack"; readonly attacker: ObjectId };

/** Every rule of this kind `declared` breaks — all of them, so a client can
 * name every creature still to be sent somewhere. */
export function attackingViolations(
  declared: readonly AttackerDeclaration[],
  offer: AttackOffer,
): AttackingViolation[] {
  const attacking = new Set(declared.map((d) => d.attacker));
  return [...offer.mustAttack, ...conditionalAttackers(declared, offer)]
    .filter((id, i, all) => !attacking.has(id) && all.indexOf(id) === i && fitsBeside(id, declared, offer))
    .map((attacker) => ({ kind: "must-attack", attacker }));
}

/** The creatures this declaration binds to attack (`offer.attackIf` — "if a
 * creature you control attacks, this creature also attacks if able"). */
function conditionalAttackers(declared: readonly AttackerDeclaration[], offer: AttackOffer): ObjectId[] {
  if (offer.attackIf === undefined) return [];
  const attacking = new Set(declared.map((d) => d.attacker));
  return offer.attackIf.filter((rule) => rule.when.some((id) => attacking.has(id))).map((rule) => rule.attacker);
}

/** Whether a creature bound by {@link conditionalAttackers} could join
 * `declared` without breaking a restriction keyed to the others: a requirement
 * never forces breaking one (rule 508.1d). `mustAttack` already asked. */
function fitsBeside(id: ObjectId, declared: readonly AttackerDeclaration[], offer: AttackOffer): boolean {
  if (offer.company === undefined || offer.mustAttack.includes(id)) return true;
  return (offer.defendersFor[id] ?? []).some(
    (defender) =>
      !attackCompanyViolations([...declared, { attacker: id, defender }], offer).some(
        (v) => v.kind === "too-many" || v.kind === "attacks-alone" || (v.kind === "needs-companion" && v.attacker === id),
      ),
  );
}

/**
 * `declared`, with every creature that must attack and was left out sent at
 * the first defender it may attack. For a driver that doesn't make the
 * choice itself — a bot, a test's scripted player, a seat skipping its own
 * decisions. The client asks the player instead.
 */
export function withRequiredAttackers(
  declared: readonly AttackerDeclaration[],
  offer: AttackOffer,
): AttackerDeclaration[] {
  const send = (from: readonly AttackerDeclaration[]): AttackerDeclaration[] => {
    const out = [...from];
    // One sent can bind another (`attackIf`), until nothing more is bound.
    for (let left = attackingViolations(out, offer); left.length > 0; left = attackingViolations(out, offer)) {
      const before = out.length;
      for (const { attacker } of left) {
        // A defender that costs nothing to attack first: the requirement never
        // obliges paying a cost (rule 508.1d).
        const options = offer.defendersFor[attacker] ?? [];
        const defender = options.find((d) => attackIsFree(offer, attacker, d)) ?? options[0];
        if (defender !== undefined) out.push({ attacker, defender });
      }
      if (out.length === before) break;
    }
    return withinAttackCompany(withinAttackTax(out, offer), offer);
  };
  let out = send(declared);
  // Cutting to what a tax or a limit allows can leave a binding behind.
  if (offer.attackIf !== undefined) {
    for (let pass = 0; pass < 3 && attackingViolations(out, offer).length > 0; pass += 1) out = send(out);
  }
  return out;
}

/** A rule keyed to the other attackers (`combat/company.ts`) a declaration
 * breaks. The client's Confirm doesn't ask yet: the engine's refusal says it. */
export type AttackCompanyViolation =
  /** `attacker` can only attack alone, and doesn't. */
  | { readonly kind: "attacks-alone"; readonly attacker: ObjectId }
  /** `attacker` needs at least `others` other attackers, and hasn't them. */
  | { readonly kind: "needs-company"; readonly attacker: ObjectId; readonly others: number }
  /** `attacker` needs one of its `joinedBy` beside it (Okk: a creature with
   * greater power; Scarred Puma: a black or green creature), and hasn't one.
   * `companion` is what it needs in words ("a creature with greater power"). */
  | { readonly kind: "needs-companion"; readonly attacker: ObjectId; readonly companion: string }
  /** Fewer requirements obeyed than could be without disobeying a restriction
   * (rule 508.1d): `obeyed` of `possible` creatures that must attack. */
  | { readonly kind: "fewer-requirements"; readonly obeyed: number; readonly possible: number }
  /** More attackers than "no more than `most` creatures can attack" allows
   * (`combat/limits.ts`), or, with `defender`, more on that defender. */
  | { readonly kind: "too-many"; readonly most: number; readonly defender?: string }
  /** No creature attacks for a "with at least one creature" requirement
   * (`company.groups` — Seeker of Slaanesh; at one of `defenders`, Trove of
   * Temptation's player or their planeswalkers) though one could. */
  | { readonly kind: "attack-with-one"; readonly defenders?: readonly (PlayerId | ObjectId)[] };

/** One eligible attacker, as far as company, caps and requirements care.
 * `free`: it has a defender it needn't pay to attack (508.1d doesn't oblige
 * paying), and `freeDefenders` are those; `defenders`, all it may attack. */
export interface AttackUnit extends CompanyUnit {
  readonly required: boolean;
  readonly free: boolean;
  readonly defenders: readonly string[];
  readonly freeDefenders: readonly string[];
}

/** The units of `offer` (which has `company`). */
function attackUnits(offer: AttackOffer): AttackUnit[] {
  const company = offer.company;
  return offer.eligible.map((id) => {
    const defenders = offer.defendersFor[id] ?? [];
    const freeDefenders = defenders.filter((d) => attackIsFree(offer, id, d));
    return {
      id,
      tokens: company?.tokens[id] ?? 1,
      ...(company?.limits[id] !== undefined ? { company: company.limits[id] } : {}),
      required: company?.required.includes(id) === true,
      free: freeDefenders.length > 0,
      defenders,
      freeDefenders,
    };
  });
}

/**
 * The most tokens of `units` that can attack at once with no defender past its
 * cap (a matching: a creature with a choice of defender makes room for one with
 * none), and who's where: each capped defender's seats, by index into `units`.
 * A defender with no cap has room for anyone, so isn't in `seats`.
 */
export function seatAttackers(
  units: readonly Pick<AttackUnit, "tokens" | "defenders">[],
  caps: Readonly<Record<string, number>>,
): { readonly seated: number; readonly seats: ReadonlyMap<string, number[]> } {
  const seats = new Map<string, number[]>();
  const seatOne = (unit: number, tried: Set<string>): boolean => {
    for (const defender of units[unit].defenders) {
      if (tried.has(defender)) continue;
      tried.add(defender);
      const cap = caps[defender];
      if (cap === undefined) return true;
      const here = seats.get(defender) ?? [];
      seats.set(defender, here);
      if (here.length < cap) {
        here.push(unit);
        return true;
      }
      for (let i = 0; i < here.length; i += 1) {
        if (seatOne(here[i], tried)) {
          here[i] = unit;
          return true;
        }
      }
    }
    return false;
  };
  let seated = 0;
  units.forEach((unit, index) => {
    // Anyone with an uncapped defender goes there, every token of it.
    if (unit.defenders.some((d) => caps[d] === undefined)) {
      seated += unit.tokens;
      return;
    }
    for (let token = 0; token < unit.tokens; token += 1) {
      if (!seatOne(index, new Set())) break;
      seated += 1;
    }
  });
  return { seated, seats };
}

/** The units of `units` that can be among `size` attackers: their company
 * allows that many, and an Okk's companion (`joinedBy`) can be too, to a
 * fixed point (each dropped may have been another's only one). */
function fittingAtSize(units: readonly AttackUnit[], size: number): AttackUnit[] {
  let fitting = units.filter((u) => fitsCompany(u.company, size));
  if (!fitting.some((u) => u.company?.joinedBy !== undefined)) return fitting;
  for (;;) {
    const ids = new Set(fitting.map((u) => u.id));
    const next = fitting.filter((u) => u.company?.joinedBy === undefined || u.company.joinedBy.some((id) => ids.has(id)));
    if (next.length === fitting.length) return fitting;
    fitting = next;
  }
}

/** The most requirements (creatures that must attack, each token one, and
 * each of `groups` obeyed) a declaration of `size` can obey under `caps`, or
 * `null` if none of that size is legal. */
function obeyedAtSize(
  units: readonly AttackUnit[],
  size: number,
  caps?: AttackCaps,
  groups: readonly AttackGroup[] = [],
): number | null {
  if (size > (caps?.most ?? Infinity)) return null;
  const fitting = fittingAtSize(units, size);
  if (fitting.reduce((n, u) => n + u.tokens, 0) < size) return null;
  const perDefender = caps?.perDefender;
  if (perDefender !== undefined && seatAttackers(fitting, perDefender).seated < size) return null;
  if (groups.length > 0) return groupPlanAtSize(fitting, size, perDefender, groups)?.value ?? null;
  const must = fitting.filter((u) => u.required);
  const required = perDefender !== undefined ? seatAttackers(must, perDefender).seated : must.reduce((n, u) => n + u.tokens, 0);
  // An Okk that must attack and has no companion among those that must too
  // takes a seat for one that needn't.
  const mustIds = new Set(must.map((u) => u.id));
  const companionSeat = must.some((u) => u.company?.joinedBy !== undefined && !u.company.joinedBy.some((id) => mustIds.has(id)))
    ? 1
    : 0;
  return Math.min(size - companionSeat, required);
}

/** The most requirements any legal declaration of `units` obeys under `caps`,
 * paying nothing (rule 508.1d) — `groups`' among them. */
export function mostRequirementsObeyed(
  units: readonly AttackUnit[],
  caps?: AttackCaps,
  groups: readonly AttackGroup[] = [],
): number {
  const free = freeUnits(units);
  const total = free.reduce((n, u) => n + u.tokens, 0);
  let best = 0;
  for (let size = 1; size <= Math.min(total, caps?.most ?? Infinity); size += 1) {
    best = Math.max(best, obeyedAtSize(free, size, caps, groups) ?? 0);
  }
  return best;
}

/** The units that can attack paying nothing, each at only the defenders it
 * can (rule 508.1d never obliges a cost). */
function freeUnits(units: readonly AttackUnit[]): AttackUnit[] {
  return units.filter((u) => u.free).map((u) => ({ ...u, defenders: u.freeDefenders }));
}

/** One "with at least one creature" requirement, as the offer's `company`
 * keeps it (Seeker of Slaanesh, Trove of Temptation). */
export type AttackGroup = NonNullable<NonNullable<AttackOffer["company"]>["groups"]>[number];

/** Whether `declared` obeys `group`: one of its members attacking one of its
 * defenders. */
function groupObeyed(declared: readonly AttackerDeclaration[], group: AttackGroup): boolean {
  return declared.some(
    (d) => group.members.includes(d.attacker) && (group.defenders === undefined || group.defenders.includes(d.defender)),
  );
}

/** One token of a unit sent at a defender to obey "with at least one
 * creature" requirements. */
interface GroupRep {
  readonly unit: number;
  readonly defender: string;
}

/** Past this many steps, {@link groupPlanAtSize} keeps the best it has found:
 * lenient, a requirement it didn't reach asking nothing. A real board takes a
 * handful — a group or two, a few kinds of creature. */
const GROUP_SEARCH_LIMIT = 20_000;

/**
 * The most requirements a declaration of `size` from `units` (all able to be
 * that many together, each at its free `defenders`) obeys with `groups`
 * counted — each obeyed by a creature sent at one of its defenders, the
 * "representative" (`reps`) — and one set of them that does. The rest of the
 * declaration is the creatures that must attack first (rule 508.1d), seated
 * under `perDefender`. A search over the groups in order: each obeyed by a
 * creature already sent, by a new one of each kind at each defender that
 * obeys it, or left unobeyed. `null` when no declaration of `size` is legal.
 */
function groupPlanAtSize(
  units: readonly AttackUnit[],
  size: number,
  perDefender: Readonly<Record<string, number>> | undefined,
  groups: readonly AttackGroup[],
): { readonly value: number; readonly reps: readonly GroupRep[] } | null {
  const memberOf = groups.map((g) => new Set<string>(g.members));
  const reps: GroupRep[] = [];
  const used = new Map<number, number>();
  const seats = perDefender === undefined ? undefined : new Map(Object.entries(perDefender));
  let best: { value: number; reps: readonly GroupRep[] } | null = null;
  let steps = 0;
  /** The creature requirements the rest of the declaration obeys beside the
   * reps, or `null` when the rest can't make up `size`. */
  const restObeyed = (): number | null => {
    const room = size - reps.length;
    if (room < 0) return null;
    const rest = units
      .map((u, i) => ({ ...u, tokens: u.tokens - (used.get(i) ?? 0) }))
      .filter((u) => u.tokens > 0);
    const left = seats === undefined ? undefined : Object.fromEntries(seats);
    const seated = left === undefined ? rest.reduce((n, u) => n + u.tokens, 0) : seatAttackers(rest, left).seated;
    if (seated < room) return null;
    const must = rest.filter((u) => u.required);
    const required = left === undefined ? must.reduce((n, u) => n + u.tokens, 0) : seatAttackers(must, left).seated;
    return Math.min(room, required) + reps.filter((rep) => units[rep.unit].required).length;
  };
  const covers = (rep: GroupRep, g: number): boolean =>
    memberOf[g].has(units[rep.unit].id) && (groups[g].defenders === undefined || groups[g].defenders.includes(rep.defender as PlayerId | ObjectId));
  const search = (g: number, obeyed: number): void => {
    steps += 1;
    if (steps > GROUP_SEARCH_LIMIT) return;
    if (g === groups.length) {
      const rest = restObeyed();
      if (rest !== null && (best === null || rest + obeyed > best.value)) best = { value: rest + obeyed, reps: [...reps] };
      return;
    }
    if (reps.some((rep) => covers(rep, g))) {
      search(g + 1, obeyed + 1);
      return;
    }
    // A creature of each kind once: alike, any of them would do as well.
    const tried = new Set<string>();
    units.forEach((u, i) => {
      if (!memberOf[g].has(u.id) || (used.get(i) ?? 0) >= u.tokens) return;
      for (const defender of u.defenders) {
        if (groups[g].defenders !== undefined && !groups[g].defenders.includes(defender as PlayerId | ObjectId)) continue;
        if (seats?.has(defender) === true && (seats.get(defender) ?? 0) <= 0) continue;
        const kind = `${u.required}|${u.defenders.join()}|${memberOf.map((m) => m.has(u.id)).join()}|${defender}`;
        if (tried.has(kind)) continue;
        tried.add(kind);
        used.set(i, (used.get(i) ?? 0) + 1);
        if (seats?.has(defender) === true) seats.set(defender, (seats.get(defender) ?? 0) - 1);
        reps.push({ unit: i, defender });
        search(g + 1, obeyed + 1);
        reps.pop();
        if (seats?.has(defender) === true) seats.set(defender, (seats.get(defender) ?? 0) + 1);
        used.set(i, (used.get(i) ?? 0) - 1);
      }
    });
    search(g + 1, obeyed);
  };
  search(0, 0);
  return best;
}

/** How many creatures `declared` sends: each token of a stack is one. */
function attackersDeclared(declared: readonly AttackerDeclaration[], tokens: Readonly<Record<ObjectId, number>>): number {
  return declared.reduce((n, d) => n + (d.count ?? tokens[d.attacker] ?? 1), 0);
}

/** Every rule keyed to the other attackers `declared` breaks. None without
 * the offer's `company`. */
export function attackCompanyViolations(
  declared: readonly AttackerDeclaration[],
  offer: AttackOffer,
): AttackCompanyViolation[] {
  const company = offer.company;
  if (company === undefined) return [];
  const out: AttackCompanyViolation[] = [];
  const size = attackersDeclared(declared, company.tokens);
  const ids = new Set(declared.map((d) => d.attacker));
  for (const attacker of ids) {
    const limit = company.limits[attacker];
    if (limit === undefined) continue;
    if (!joinedAsNeeded(limit, ids)) out.push({ kind: "needs-companion", attacker, companion: limit.joinedFor ?? "a creature with greater power" });
    else if (size - 1 < limit.least) out.push({ kind: "needs-company", attacker, others: limit.least });
    else if (!fitsCompany(limit, size)) out.push({ kind: "attacks-alone", attacker });
  }
  const caps = company.caps;
  if (caps?.most !== undefined && size > caps.most) out.push({ kind: "too-many", most: caps.most });
  for (const [defender, most] of Object.entries(caps?.perDefender ?? {})) {
    if (attackersDeclared(declared.filter((d) => d.defender === defender), company.tokens) > most) {
      out.push({ kind: "too-many", most, defender });
    }
  }
  const required = declared.filter((d) => company.required.includes(d.attacker));
  const groups = company.groups ?? [];
  const byCreatures = attackersDeclared(required, company.tokens);
  const obeyed = byCreatures + groups.filter((g) => groupObeyed(declared, g)).length;
  const units = attackUnits(offer);
  const possible = mostRequirementsObeyed(units, caps, groups);
  if (obeyed < possible) {
    // Name what's short: a group no member attacks for though one could, and
    // creatures that must attack.
    const free = freeUnits(units);
    const unmet = groups.filter(
      (g) =>
        !groupObeyed(declared, g) &&
        free.some((u) => g.members.includes(u.id) && u.defenders.some((d) => g.defenders === undefined || g.defenders.includes(d as PlayerId | ObjectId))),
    );
    for (const g of unmet) out.push({ kind: "attack-with-one", ...(g.defenders !== undefined ? { defenders: g.defenders } : {}) });
    if (unmet.length === 0 || (groups.length > 0 && byCreatures < mostRequirementsObeyed(units, caps))) {
      out.push({ kind: "fewer-requirements", obeyed, possible });
    }
  }
  // As many of them as there are seats on the defenders their requirement
  // aims them at (rule 508.1d, the goaded and a full Crawlspace).
  if (company.aimed !== undefined && company.aimedSeats !== undefined) {
    const aimed = company.aimed;
    const seated = attackersDeclared(declared.filter((d) => aimed[d.attacker]?.includes(d.defender) === true), company.tokens);
    if (seated < company.aimedSeats) out.push({ kind: "fewer-requirements", obeyed: seated, possible: company.aimedSeats });
  }
  return out;
}

/**
 * `declared` with as many of the offer's `aimed` creatures on the defenders
 * they're aimed at as there are seats (a matching, as `seatAttackers` is). One
 * with no seat stays where it was declared, one not aimed at all gives up a
 * seat first, for another defender with room or to stay home. A requirement
 * forbids nothing else, so one short of the seats is left to the validator.
 */
function withAimedSeated(declared: readonly AttackerDeclaration[], offer: AttackOffer): AttackerDeclaration[] {
  const company = offer.company;
  const aimed = company?.aimed;
  const perDefender = company?.caps?.perDefender;
  if (company === undefined || aimed === undefined || perDefender === undefined) return [...declared];
  const entries = declared.filter((d) => aimed[d.attacker] !== undefined);
  const units = entries.map((d) => ({ tokens: d.count ?? company.tokens[d.attacker] ?? 1, defenders: aimed[d.attacker] }));
  const { seats } = seatAttackers(units, perDefender);
  const tokensOf = (d: AttackerDeclaration): number => d.count ?? company.tokens[d.attacker] ?? 1;
  const seated = new Map<AttackerDeclaration, Map<string, number>>();
  const taken = new Map<string, number>();
  for (const [defender, here] of seats) {
    for (const unit of here) {
      const places = seated.get(entries[unit]) ?? new Map<string, number>();
      places.set(defender, (places.get(defender) ?? 0) + 1);
      seated.set(entries[unit], places);
      taken.set(defender, (taken.get(defender) ?? 0) + 1);
    }
  }
  const out: AttackerDeclaration[] = [];
  const send = (d: AttackerDeclaration, defender: string, n: number): void => {
    const { count: _count, ...rest } = d;
    out.push({ ...rest, defender: defender as PlayerId | ObjectId, ...(n === (company.tokens[d.attacker] ?? 1) ? {} : { count: n }) });
  };
  for (const d of declared) {
    let left = tokensOf(d);
    for (const [defender, n] of seated.get(d) ?? []) {
      send(d, defender, n);
      left -= n;
    }
    if (left === 0) continue;
    const roomOn = (at: string): boolean => perDefender[at] === undefined || (taken.get(at) ?? 0) + left <= perDefender[at];
    const goes = [d.defender, ...(offer.defendersFor[d.attacker] ?? [])].find(roomOn);
    if (goes === undefined) continue;
    taken.set(goes, (taken.get(goes) ?? 0) + left);
    send(d, goes, left);
  }
  return out;
}

/**
 * `declared` made legal under the offer's `company`, for a driver that doesn't
 * weigh it: a bot, the fuzzer's random player, a skipped window. Unchanged when
 * it already is. Otherwise, of the sizes obeying the most requirements, the one
 * adding the fewest creatures and then keeping the most of `declared`: a lone
 * Mogg Flunkies stays home rather than bringing a friend, unless it has to
 * attack. Deterministic, so it moves no fuzzer seed.
 */
export function withinAttackCompany(
  declared: readonly AttackerDeclaration[],
  offer: AttackOffer,
): AttackerDeclaration[] {
  const company = offer.company;
  if (company === undefined || attackCompanyViolations(declared, offer).length === 0) return [...declared];
  const named = new Set(declared.map((d) => d.attacker));
  // What's declared counts as it is, taxed or not; nothing taxed is added.
  const units = attackUnits(offer).filter((u) => u.free || named.has(u.id));
  const total = units.reduce((n, u) => n + u.tokens, 0);
  const caps = company.caps;
  const groups = company.groups ?? [];
  const possible = mostRequirementsObeyed(attackUnits(offer), caps, groups);
  // "With at least one creature": who obeys it is sent at no cost.
  const reckoned = groups.length > 0 ? freeUnits(units) : units;
  let best: { size: number; adding: number; kept: number } | null = possible === 0 ? { size: 0, adding: 0, kept: 0 } : null;
  for (let size = 1; size <= Math.min(total, caps?.most ?? Infinity); size += 1) {
    if ((obeyedAtSize(reckoned, size, caps, groups) ?? -1) < possible) continue;
    const fit = declared.filter((d) => fitsCompany(company.limits[d.attacker], size));
    const kept = Math.min(size, attackersDeclared(fit, company.tokens));
    const adding = size - kept;
    if (best === null || adding < best.adding || (adding === best.adding && kept >= best.kept)) {
      best = { size, adding, kept };
    }
  }
  if (best === null || best.size === 0) return [];
  const { size } = best;
  const out: AttackerDeclaration[] = [];
  let room = size;
  // Room left on each capped defender. What's kept from one that's full goes at
  // another it may attack free, if any has room, and otherwise stays home.
  const perDefender = caps?.perDefender;
  const left = new Map(Object.entries(perDefender ?? {}));
  const place = (attacker: ObjectId, defender: PlayerId | ObjectId, tokens: number, whole: number): void => {
    let wanted = Math.min(room, tokens);
    const elsewhere = (offer.defendersFor[attacker] ?? []).filter((d) => d !== defender && attackIsFree(offer, attacker, d));
    for (const at of [defender, ...elsewhere]) {
      const n = Math.min(wanted, left.get(at) ?? Infinity);
      if (n <= 0) continue;
      if (left.has(at)) left.set(at, (left.get(at) ?? 0) - n);
      wanted -= n;
      room -= n;
      out.push(n === whole ? { attacker, defender: at } : { attacker, defender: at, count: n });
      if (wanted === 0) return;
    }
  };
  const fitting = fittingAtSize(units, size);
  // A creature for each "with at least one creature" requirement the most
  // obedient plan obeys, sent first where it obeys it; the rest of each
  // stack goes as any other creature.
  const repTokens = new Map<ObjectId, number>();
  if (groups.length > 0) {
    const free = freeUnits(fitting);
    for (const rep of groupPlanAtSize(free, size, perDefender, groups)?.reps ?? []) {
      const u = free[rep.unit];
      place(u.id, rep.defender as PlayerId | ObjectId, 1, u.tokens);
      repTokens.set(u.id, (repTokens.get(u.id) ?? 0) + 1);
    }
  }
  const unsent = (u: AttackUnit): number => u.tokens - (repTokens.get(u.id) ?? 0);
  // With caps, those that must attack go where a matching has room for the most
  // of them: their seats first, spoken for before anyone's declaration is read.
  if (perDefender !== undefined) {
    const must = fitting
      .filter((u) => u.required && unsent(u) > 0)
      .map((u) => ({ ...u, tokens: unsent(u), defenders: u.freeDefenders }));
    const { seats } = seatAttackers(must, Object.fromEntries(left));
    const seatedTokens = new Map<ObjectId, number>();
    for (const [defender, here] of seats) {
      for (const index of new Set(here)) {
        const u = must[index];
        const n = here.filter((i) => i === index).length;
        seatedTokens.set(u.id, (seatedTokens.get(u.id) ?? 0) + n);
        place(u.id, defender as PlayerId | ObjectId, n, u.tokens + (repTokens.get(u.id) ?? 0));
      }
    }
    // Who has an uncapped defender wasn't seated: there, every token of it.
    for (const u of must) {
      if (seatedTokens.has(u.id)) continue;
      const defender = u.defenders.find((d) => perDefender[d] === undefined);
      if (defender !== undefined) place(u.id, defender as PlayerId | ObjectId, u.tokens, u.tokens + (repTokens.get(u.id) ?? 0));
    }
  }
  const placedAlready = new Set(perDefender !== undefined ? out.map((d) => d.attacker) : []);
  const sendAsDeclared = (u: AttackUnit): void => {
    for (const d of declared) {
      if (d.attacker === u.id) place(d.attacker, d.defender, d.count ?? u.tokens, u.tokens);
    }
  };
  const freeDefender = (u: AttackUnit): PlayerId | ObjectId | undefined =>
    (offer.defendersFor[u.id] ?? []).find((d) => attackIsFree(offer, u.id, d) && (left.get(d) ?? Infinity) > 0) ??
    (offer.defendersFor[u.id] ?? []).find((d) => attackIsFree(offer, u.id, d));
  // The rest of a creature sent for a group: anywhere it may go free.
  const sendRest = (u: AttackUnit): void => {
    const defender = freeDefender(u);
    if (defender !== undefined && unsent(u) > 0) place(u.id, defender, unsent(u), u.tokens);
  };
  // Those that must attack, first; then what was declared; then whoever can.
  for (const u of fitting.filter((v) => v.required && !placedAlready.has(v.id))) {
    if (repTokens.has(u.id)) {
      sendRest(u);
    } else if (named.has(u.id)) {
      sendAsDeclared(u);
    } else {
      const defender = freeDefender(u);
      if (defender !== undefined) place(u.id, defender, u.tokens, u.tokens);
    }
  }
  for (const u of fitting.filter((v) => !v.required && named.has(v.id))) {
    if (repTokens.has(u.id)) sendRest(u);
    else sendAsDeclared(u);
  }
  for (const u of fitting.filter((v) => !v.required && !named.has(v.id))) {
    if (repTokens.has(u.id)) {
      sendRest(u);
      continue;
    }
    const defender = freeDefender(u);
    if (defender !== undefined) place(u.id, defender, u.tokens, u.tokens);
  }
  return withAimedSeated(withCompanions(out, offer), offer);
}

/**
 * `declared` with every Okk beside one of its `joinedBy` (rules 508.1c,
 * 508.1d): one that must attack brings a companion that may attack free (one
 * that needn't, given a seat under a cap), and one that needn't attack, or
 * can't be joined, stays home. Each one dropped may have been another's only
 * companion, so it's settled a breach at a time. Unchanged with no Okk.
 */
function withCompanions(declared: readonly AttackerDeclaration[], offer: AttackOffer): AttackerDeclaration[] {
  const company = offer.company;
  if (company === undefined || !Object.values(company.limits).some((l) => l.joinedBy !== undefined)) return [...declared];
  let out = [...declared];
  const required = new Set(company.required);
  for (let pass = 0; pass <= offer.eligible.length * 2; pass += 1) {
    const ids = new Set(out.map((d) => d.attacker));
    const broken = out.find((d) => !joinedAsNeeded(company.limits[d.attacker], ids));
    if (broken === undefined) return out;
    const joinedBy = company.limits[broken.attacker]?.joinedBy ?? [];
    const companion = required.has(broken.attacker)
      ? joinedBy.find((id) => !ids.has(id) && (offer.defendersFor[id] ?? []).some((d) => attackIsFree(offer, id, d)))
      : undefined;
    if (companion === undefined) {
      out = out.filter((d) => d.attacker !== broken.attacker);
      continue;
    }
    const defender = (offer.defendersFor[companion] ?? []).find((d) => attackIsFree(offer, companion, d))!;
    out.push({ attacker: companion, defender });
    // Room for it under "no more than N": one that needn't attack, and that
    // no one placed needs, goes home.
    const most = company.caps?.most;
    if (most !== undefined && attackersDeclared(out, company.tokens) > most) {
      const placed = new Set(out.map((d) => d.attacker));
      const needed = new Set(
        out.flatMap((d) => {
          const by = company.limits[d.attacker]?.joinedBy ?? [];
          return by.filter((id) => placed.has(id));
        }),
      );
      const spare = [...out].reverse().find((d) => !required.has(d.attacker) && !needed.has(d.attacker) && d.attacker !== companion);
      if (spare !== undefined) out = out.filter((d) => d !== spare);
    }
  }
  return out;
}

/** The generic mana `attacker` attacking `defender` costs under `offer`'s attack tax. */
export function taxOn(offer: AttackOffer, attacker: ObjectId, defender: string): number {
  const tax = offer.attackTax;
  return (tax?.perCreature[defender] ?? 0) + (tax?.perAttacker?.[attacker]?.[defender]?.generic ?? 0);
}

/** The life `attacker` attacking `defender` costs under `offer`'s attack tax,
 * each Phyrexian pip (Norn's Annex) counted as the 2 life it may be paid
 * with (rule 107.4f): within the life budget, the payment always goes
 * through, mana paying what it can. */
function lifeTaxOn(offer: AttackOffer, attacker: ObjectId, defender: string): number {
  const tax = offer.attackTax;
  const pips = (tax?.phyrexianPerCreature?.[defender]?.split("{").length ?? 1) - 1;
  return (tax?.lifePerCreature?.[defender] ?? 0) + (tax?.perAttacker?.[attacker]?.[defender]?.life ?? 0) + 2 * pips;
}

/** What `attacker` attacking `defender` costs in permanents under `offer`. */
function permanentsTaxOn(offer: AttackOffer, attacker: ObjectId, defender: string): readonly AttackPermanentCost[] {
  return offer.attackTax?.perAttacker?.[attacker]?.[defender]?.permanents ?? [];
}

/** Whether `attacker` attacking `defender` costs nothing at all under `offer`:
 * no mana, life, Phyrexian pip or permanent (`combat/tax.ts` has the same
 * question asked of the state). What every "could it go there for free?" here
 * asks, since nobody is made to pay for an attack they must make (rule
 * 508.1d). */
export function attackIsFree(offer: AttackOffer, attacker: ObjectId, defender: string): boolean {
  return (
    taxOn(offer, attacker, defender) === 0 &&
    lifeTaxOn(offer, attacker, defender) === 0 &&
    permanentsTaxOn(offer, attacker, defender).length === 0
  );
}

/** How many of a kind a driver that doesn't weigh the cost keeps: it won't
 * sacrifice its lands down past these to send a creature. */
const SACRIFICE_KEEPS = 3;

/** Whether `costs` can surely all be paid, one permanent never paying two
 * (the fewest options first, which is exact when one's options contain
 * another's and errs towards "no" otherwise), a sacrifice leaving
 * {@link SACRIFICE_KEEPS} of what it may take. A return loses nothing for good. */
function permanentCostsFit(costs: readonly AttackPermanentCost[]): boolean {
  const used = new Set<ObjectId>();
  for (const cost of [...costs].sort((a, b) => a.among.length - b.among.length)) {
    const left = cost.among.filter((id) => !used.has(id));
    if (left.length - (cost.do === "sacrifice" ? SACRIFICE_KEEPS : 0) < cost.count) return false;
    for (const id of left.slice(0, cost.count)) used.add(id);
  }
  return true;
}

/**
 * `declared`, cut down to what its attack tax budget surely pays (Ghostly
 * Prison — see `AttackOffer.attackTax`): taxed entries are dropped from the
 * end until the rest fits, in mana and in life, the life stopping short of
 * the attacker's last point (paying it is legal, and never what such a driver
 * should do by accident). A creature that must attack is kept if it can be
 * sent somewhere untaxed instead, and otherwise dropped — the requirement
 * never obliges paying (rule 508.1d). For a driver that doesn't weigh the
 * cost itself: a bot, the fuzzer's random player, a skipped window.
 */
export function withinAttackTax(
  declared: readonly AttackerDeclaration[],
  offer: AttackOffer,
): AttackerDeclaration[] {
  const tax = offer.attackTax;
  if (tax === undefined) return [...declared];
  const tokensOf = (d: AttackerDeclaration): number => d.count ?? tax.tokens?.[d.attacker] ?? 1;
  const costOf = (d: AttackerDeclaration): number => taxOn(offer, d.attacker, d.defender) * tokensOf(d);
  const lifeOf = (d: AttackerDeclaration): number => lifeTaxOn(offer, d.attacker, d.defender) * tokensOf(d);
  const lifeLimit = Math.max(0, (tax.lifeBudget ?? 0) - 1);
  const out = [...declared];
  let total = out.reduce((n, d) => n + costOf(d), 0);
  let life = out.reduce((n, d) => n + lifeOf(d), 0);
  const bound = conditionalAttackers(declared, offer);
  // The optional attackers first, latest declared first.
  for (const required of [false, true]) {
    for (let i = out.length - 1; i >= 0 && (total > tax.budget || life > lifeLimit); i -= 1) {
      const d = out[i];
      // Only one paying for what's over: a creature costing life stays when
      // only the mana is short.
      const helps = (total > tax.budget && costOf(d) > 0) || (life > lifeLimit && lifeOf(d) > 0);
      if (!helps || (offer.mustAttack.includes(d.attacker) || bound.includes(d.attacker)) !== required) continue;
      total -= costOf(d);
      life -= lifeOf(d);
      const free = required
        ? (offer.defendersFor[d.attacker] ?? []).find((x) => attackIsFree(offer, d.attacker, x))
        : undefined;
      if (free !== undefined) out[i] = { ...d, defender: free };
      else out.splice(i, 1);
    }
  }
  // What's paid in permanents (Exalted Dragon), the same way round: only a
  // creature that costs some comes out.
  const permanentsOf = (list: readonly AttackerDeclaration[]): AttackPermanentCost[] =>
    list.flatMap((d) =>
      permanentsTaxOn(offer, d.attacker, d.defender).map((cost) => ({ ...cost, count: cost.count * tokensOf(d) })),
    );
  for (const required of [false, true]) {
    for (let i = out.length - 1; i >= 0 && !permanentCostsFit(permanentsOf(out)); i -= 1) {
      const d = out[i];
      if (permanentsTaxOn(offer, d.attacker, d.defender).length === 0) continue;
      if ((offer.mustAttack.includes(d.attacker) || bound.includes(d.attacker)) !== required) continue;
      const free = required
        ? (offer.defendersFor[d.attacker] ?? []).find((x) => attackIsFree(offer, d.attacker, x))
        : undefined;
      if (free !== undefined) out[i] = { ...d, defender: free };
      else out.splice(i, 1);
    }
  }
  return out;
}

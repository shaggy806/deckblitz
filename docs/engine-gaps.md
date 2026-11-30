# Engine rules gaps

The detail behind `BACKLOG.md`'s "Engine rules gaps": where the engine departs from the
Comprehensive Rules (`docs/rules/`), or can't yet express something real cards need, with the
rule number, the code that does it today and the cards it blocks. `BACKLOG.md` keeps one line
per gap under the same bold title; when a gap closes, delete it here and move its
`BACKLOG.md` line to `COMPLETED.md`.

The 2026-11-30 run (eight agents, one area each) closed or checked every gap this file held;
what each closed is in `COMPLETED.md`. What follows is what it left: each one needs the user's
call, is larger than its worth today, or is reached by no pool card.

## Waiting on the user's call

- **Mulligans are declared at once** (found 2026-11-01). Rule 103.5 has each player declare in
  turn order; `beginMulligans` (`game.ts`) asks in parallel, and changing it is a design call
  (each player would wait on the ones before). 103.5c and 103.6b were settled 2026-11-09.
- **An "unless … pays" is paid by the auto-planner** (2026-11-22). Every option whose cost is
  paid as a mode is chosen goes through `Game.applyModesChoice` → `payMana` → `executePayment`,
  so the payer never picks which sources pay: Mana Leak, the rhystic spells (`beginUnless`'s
  `"any-player"`, Nakaya Shade) and every punisher option (rules 117.1d, 605.3a, 608.2g let
  them activate mana abilities then). The narrow design (2026-11-30): `whyCannotAct` and
  `legalActionsUncached` allow the paying player's mana abilities whose colour is fixed in the
  action (`manaColors`; one that asks a question would overwrite `state.awaiting`) while a
  `choose-modes` with a decision cost or a mode cost waits on them; `payMana` already spends the
  pool first. About 100 lines of engine. The bulk is the client: the modes prompt has to take
  land and mana-rock clicks while it's open, with a manual check and 2- and 4-player
  play-throughs. Rhystic Cave (paying inside a mana ability, `cost:pay-unless-inside-mana-ability`,
  its build is commit 401281830) needs nested waiting decisions and stays separate.
- **Replacement order at the sites that can't wait** (616.1). The `replacement-order` decision
  (2026-11-09) asks for damage, combat, destroy, `add-counter`, `counters-divided`, `gain-life`,
  `lose-life` (2026-11-30) and a dying permanent's own "instead" beside an exile. Still chosen
  for the player, the best order as Arena does: pain from mana abilities, life lost or gained as
  a cost, lifelink, redirected sub-events, counters from wither, infect or entering, player
  counters, connive and proliferate, two opponents' Crafty Cutpurses on one token, the Words
  cycle's next draw beside Notion Thief, and a token minted straight onto the battlefield under
  two "enter as a copy of" effects (`Game.mintFreshTokenObject`). Each would carry the dry run
  and resume (`replacementOrdersAsked`) to its site, or defer like 903.9b — which changes how
  mana abilities and costs resolve.
- **The rest of leaving the game** (rule 800.4). A choice an effect asks of a player who has
  left goes to the next of the controller's opponents in turn order (`Game.choiceStandIn`),
  where 800.4g has the controller pick which: a player question in the middle of each of ~9
  choice sites that call it synchronously, about a day. Also left: options a leaving makes legal
  aren't added to an open `choose-targets` (each of ~6 offer builders would need its per-slot
  builder pulled out; a departed player's shroud Aura is the case); a cost's `remove-counters`
  the rest can't pay is left as it was (the activation should be reversed);
  `choose-permanent-or-player` left with nothing. Checked 2026-11-30 and found unreachable:
  800.4h (no rule-asked choice reaches a departed player: what it concerns left with them, or
  their turn is skipped, 800.4j), and a loss by an effect with `choose-targets` open.
  `Game.abandonResolutionOf` (a conceding player's own resolution ends) empties every
  suspended resolution and leaves `state.voting` and `pendingRollShifts` alone.

## Larger than their worth today

- **Limited-duration control of a player: Word of Command** (rule 723.2). Opposition Agent is
  built (`during: "search"`). Word of Command needs: a payment restriction (the controlled player
  may activate only their lands' mana abilities, and that mana pays only for the chosen card or
  other land mana abilities — nothing in `mana-payment.ts` or `mana.ts` restricts by source, and
  the client's manual payment would need it too); a `PlayerControl` duration "while that spell
  resolves", ended in `endResolutionIfDone`; picking a card from the opponent's hand, then
  `cast-now` with `by` that player and `mustCast`; a land in hand not playable off their turn
  (305.3). About a day; the payment restriction is the costly part.
- **A targeting restriction can't require a target** (601.2c): the Flagbearers (Standard Bearer,
  Coalition Honor Guard, Coalition Flag), none in the pool. A static field for "opponents must
  target a Flagbearer"; the whole-set check in `whyTargetsInvalid` (6 callers: spells,
  abilities, triggers, copies); a `mustTargetOneOf` field on every target offer (5
  `targetOptions:` sites and the `choose-targets` awaitings); the client's target picker and both
  bots' pickers (`pickTargets`, `aimedTargets`) obeying it, or a bot picks what the engine
  refuses and `tick` throws; three cards, a manual check and live runs. About a day.
- **Face-down leftovers: Illusionary Mask** (cast face down for X). A "payable by the mana spent
  on X" filter, a free face-down cast from hand, and a replacement turning it face up as it
  would assign or deal damage, be dealt damage or become tapped: there is no
  would-become-tapped or would-assign-damage replacement point. About 400-600 lines.
- **A delayed trigger's choice among simultaneous events** (603.7b). A `once` watch takes the
  first of several events that happen at once, where its controller chooses; Lagrella chooses as
  it resolves, which differs only if a candidate leaves first. Needs candidates gathered across
  separately emitted events and a question as the trigger goes on the stack, with the client.
  (A `once` `dealt-damage` watch now counts every source's damage in the event that uses it,
  2026-11-30; a second recipient in that event is still not taken.)
- **Zevlor's copies are aimed in turn order.** Rule 707.10d gives the controller the order only
  for "each it could target"; Zevlor is 707.10e, which says nothing of order. If wanted: one
  `choose-permanent-or-player` per copy over the opponents left, in `askNextChosenAim` (small).
- **Goad or encore against an "at least one creature attacks" requirement** (508.1d).
  `attackRequirementsForbid` (`combat/eligibility.ts`) narrows each creature's defenders
  creature by creature, assuming one creature's best is the declaration's best; a Trove of
  Temptation group ties creatures together, so in a tie the engine forbids sending a goaded
  creature at the Trove player. Fix: widen a grouped creature's `defendersFor` to the group's
  defenders, carry per-defender obeyed weights on the offer (`company.weights`), count them in
  `groupPlanAtSize`/`restObeyed` and `attackCompanyViolations`, and keep the bots' repair to the
  preferred defenders. 200-300 lines across eligibility, attacking, the attackers decision and
  actions, with a fuzzer risk. (`groupPlanAtSize`'s 20,000-step cap is a search bound, not a
  gap: it can only accept a declaration obeying too few, never refuse a legal one.)
- **Two Thieves of Blood entering at once**: the first applied takes every counter. The ruling
  lets the player apply any one's replacement: in `withEnterBatch`, when two or more entering
  objects have `removeAllCountersFrom`, defer the batch as 903.9b does and ask a
  `replacement-order` over them (two controllers have no clear chooser). About 150 lines.
- **Token events a `may` replacement doesn't reach (Moonlit Meditation)**. A `create-token` whose
  `who` names one player is offered to that player's replacements (2026-11-30). Not: a scope
  naming several players, a gift's tokens (`Game.createTokens` from a callback that can't
  wait), amass with `who`, and the riot of a token the direct callers make (an Army or
  Incubator a static gives riot takes haste unasked; reachable only with an every-creature-type
  static).
- **"Each player may" acts on each answer before asking the next** (101.4, `each-player-may` in
  `effects.ts`). A find bound for a hand waits in its library until the last player searched
  (2026-11-30). Left: `modal` effects (Indentured Djinn's "draw up to three") and `options`
  payments (pay mana or life, `doing`): the mode or option would be recorded with each answer
  and carried out at release. Medium.
- **An object's own "instead" against an exile replacement**: asked for a dying permanent and a
  resolving spell (2026-11-30). Not: a Blightsteel Colossus or Wheel of Sun and Moon card milled
  or discarded beside Rest in Peace (the "instead" applies unasked), and a spell countered by
  another spell's resolution (nothing can be asked mid-resolution; the move would wait as the
  commander's 903.9b move does).
- **Chorus of the Conclave's counters after Chorus left.** `grantsToSpells.anyAmountOfMana`
  counters go on the spell's `entersWithCounters` as it's cast, so they apply if Chorus left
  before the creature resolved (Mikey & Don's precedent). Rule 611.3b read strictly says the
  replacement exists only while Chorus is there; no ruling (Chorus, Mikey & Don, the Defilers)
  says either way. The strict reading: tag the counters with Chorus's object and stint and drop
  them at entry if it's gone, about 20 lines.
- **Cost exiles inside a resolution count as "exiled this way".** `exileCause` takes
  `byEffectOf` from `resolvingController`, and `this-way.ts` counts every `cards-put-into-exile`
  since `resolutionSince`, so a spell cast during a resolution (Invasion of Alara, Gix, Herald of
  Amity) would count its delve or exile cost. Fix: a depth flag around cost payment in
  `castSpell` and `activateAbility`, `asCost` on the exile and leave events, this-way skipping
  them. No real card is shown wrong (a free cast can't delve).
- **A face-down cast under a play permission** (702.37c): a face-down cast is `via:
  "face-down"`, legal only from hand or the command zone, so it can't combine with a
  permission's `via` (Vizier of the Menagerie and a morph on top). The cast action would carry
  face-down beside the permission, with a client offer.
- **Raiding Party's log** doesn't say what another seat chose to tap (its held taps emit only
  `permanent-tapped`, which `format.ts` hides): a log line from `releaseHeldChoices`' held taps.
- **Dinosaur Headdress's copy starts at the next state-based check** rather than as the Aura
  attaches (611.3a), the timing Metamorphic Alteration's had (`note`'s `copyOf` in `game.ts`).
- **A merged permanent's other cards** reach every exile path (730.3c) and the graveyard's
  arrivals (2026-11-30); `grant-play` and other "that card" references still see the
  permanent's own card alone, and exile and library arrivals (`noteExileArrival`,
  `noteLibraryArrival`) probably miss the other cards as the graveyard's did (unchecked).

## Latent

The engine departs from the rules here, but no pool card reaches it yet.

- **A created token records no entry source.** Only `moveObject` sets an entry's `by`, so
  "created with [this ability]" (rule 607.2c) can't be read for a token. A token's `entry` would
  take part in `exactTokenShape`, so tokens of different sources would no longer fold into one
  stack; build it with the card that needs it.
- **Henzie's blitz discount never moves an `{X}`.** `Game.blitzCostAnywhere` takes the discount
  off the cost string's generic part before X has a value. Move it into `castingCostOf`'s
  `reduction` (X already folded in, 601.2f) with a probe field like `harmonizePower`, which needs
  the cast to say it's a blitz cast. Open question: whether Henzie's "mana value 4 or greater"
  counts X (202.3e). No printed blitz cost has an X.
- **Splice's last limits** (702.47): a splice card with targets onto a modal spell (Hela's
  Arcanum, the one modal Arcane spell: offers' targets would follow the chosen modes plus the
  spliced cards'); more than four splice cards in hand offered only as the first four, as 2^N
  variants (a choose-subset prompt would fix it).
- **A target moved by a set-wide step earlier in the same resolution is still followed by its
  slot** (400.7): `exile-graveyard` then `put-onto-battlefield target 0` returns the card from
  exile. Set-wide moves don't go through `objectRefAct`, so nothing calls `noteNamedOffSlot`;
  the fix notes it in each set-acting effect (a hook in `moveObject` would break the ~104 reads
  of `ctx.targets` meant to follow).
- **Dichotomancy names a slot by the object now there** if a permanent leaves mid-resolution: a
  fix carries each member's stint through `oneEachSameNameAsMembers` and a `choose-permanents`
  `then`.
- **`dealtDamageToSourceThisTurn` skips a token stack** (Giant Albatross, Brine Hag): a
  split-off token's record is keyed on the stack, and nothing records when it split. Stamp a
  split time on the token, or copy the stack's damage entries onto the new id in
  `splitOneFromStack`; about 30 lines.
- **Two prevention shields made in one resolution share a share key** (`shieldShareKey`, source
  + `madeIn`); no pool card makes two covering one recipient.
- **`spell-would-destroy` on a spell with its own resolver**, spliced cards or fused halves
  reads as destroying nothing (Equinox); no pool land-destroyer is one.
- **A Room whose text box was exchanged** falls back to the Room's timestamp for its door
  statics.
- **A damage replacement's `may` on a modify or prevent** isn't asked (`gate()` doesn't carry
  `may` into modify steps), so a static "may" doubler would apply unasked; no card has one.

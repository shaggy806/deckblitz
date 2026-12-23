# game-1: `engine/src/game.ts`, lines 1 to 21700

Line numbers are `game.ts`'s unless a file is named. Nothing was run: every case is read off the code, and every card
named is in the pool.

## 3. "What does a static give this spell as it's cast?" is answered three ways, two of them for the wrong face. POSSIBLE BUG

`castGrantsFor` was written on 2026-12-22 (1475abb2a) to judge a spell with the face being cast up, "an Adventure is no
creature spell". Two older walks of the same statics (`grantsToSpells`, then emblems) still judge the card as it sits in hand,
front face up. `castSpell` turns the face first (28461), so the offer and the cast disagree.

- **Chief Engineer** (artifact spells have convoke) and Monster Manual // Zoological Study: the sorcery half is offered with
  convoke, `whyCannotCastSpell` agrees (26074), and creatures really do pay its {2}. The other way round, Halvar // Sword of
  the Realms can't be convoked as the Sword. Inspiring Statuary is wrong on the same cards.
- **Djinn Illuminatus** (instants and sorceries have replicate): Bonecrusher Giant's Stomp is never offered replicate.
- **Zinnia** (creature spells have offspring {2}): Stomp is offered "with offspring", which does nothing.

**Where:** 8681-8717 (`tapPayKinds`), 19207-19232 (`spellKeywordGrants`: offspring, replicate, emerge, evoke, blitz, prowl,
freerunning, web-slinging), against 24858-24893 (`castGrantsFor`).

**Fix:** have both ask `castGrantsFor`; about 40 lines go. `tapPayKinds` also reads `spellGrantsThisTurn` (8707-8716), which
needs `withFace` too.

**Risk:** a bestow card can be either kind of spell; the callers that filter bestow out (7161, 25834) keep doing so. Tests:
`any-amount-of-mana-cost` (has the Adventure case to copy), `keyword-values`, `grant-abilities-to-spells`,
`commanders-zinnia`, `convoke`. Size S to M. Sure.

## 5. A static ability gained after a permanent lost its abilities does nothing in 29 scans. POSSIBLE BUG

`staticsOfSource` returns a permanent's own statics and those granted it. `grantedStatics` already leaves out a grant older
than the loss (rule 613.7). But 29 scans say `if (hasLostAbilities(…)) continue;` first, which throws the newer grants away
too. `damageSteps`, `ownExileReplacements`, `hasOwnStatic`, `enlistInstances` and `counterCapOf` each get it right by hand.

- **Bewitching Leechcraft** on a creature Oko made an Elk: it should stay tapped, and untaps every turn (14129).
- **Nog, Ambitious Cadet**: Merfolk Trickster takes his abilities in response to his {3}. He still gains "you may play an
  additional land" and "you may play lands from your graveyard", and neither works that turn (19455, 57606).

**Where, in my area:** 14129, 16451, 16986, 17273, 17350, 19455. **Beyond:** 23439, 23657, 23693, 23709, 23756, 32162, 55847,
55872, 57606, 59417, 59537, 66809, 77761, 77861, 79429, 80259, 80664, 80789, 81288, 81354, 81452, 82400, 84194, and a
thirtieth inline in `counterReplacementStepList` (82570 on). Same in `max-hand-size.ts:79` and `combat/tax.ts:133`.
**Right today:** 14290, 14315, 16832, 74837, 82826.

**Fix:** let `staticsOfSource` (71741) leave out the own statics once lost, and drop the check from its callers. The five that
do it by hand can then call it too.

**Risk:** `rollShiftOptions` and `rollRerollOption` key a once-each-turn use on the ability's place in the list, so places must
stay put (`damageSteps` counts on from the own ones for that reason). Tests: `static-lose-all-abilities`,
`lose-all-except-mana`, `left-game-statics`, `untap-step-replacement`. Size M, mostly deleting. Sure.

## 6. Plain cycling has its own copy of activating an ability, and its mana isn't said to be for one. POSSIBLE BUG

Cycling is an activated ability (702.29a). `whyCannotCycle` and `cycleCard` repeat priority, split second, prohibitions and
payment from `whyCannotActivateAbility` / `activateAbility`, but call `payMana` with no purpose where those pass
`{ kind: "ability", source, ability }`. Restricted mana refuses a payment with no purpose (37775).

**Case:** The Enigma Jewel ("Add {C}{C}. Spend this mana only to activate abilities") can't pay for a printed Cycling {2}. It
can for a cycling a permanent granted, or one with {X}, which go through `activate-ability`.

**Where:** 21570 and 21617, against 32490.

**Fix:** pass the purpose in both calls (`cyclingAbilityOf` gives the ability). Folding the `cycle` action into
`activate-ability` would touch the client, kept games and captures; not worth it now. Tests: `cycling-variants`,
`cycling-triggers`, `players-cant-cycle`. Size S. Sure.

## 7. A cast offer's delve and convoke numbers are priced with the card's front face. POSSIBLE BUG

`castSpellVariants` works out the spell's price in 16 places. Eleven turn the card to the face being cast first (`withFace`);
the five that fill in the offer's `delve` and `convoke` don't, so a cost reducer that reads the spell reads the wrong half.

**Case:** Teval, Arbiter of Virtue (spells have delve), Goreclaw (creature spells with power 4 or more cost {2} less), one
Mountain, one card in the graveyard, Bonecrusher Giant in hand. Stomp ({1}{R}) is offered because delving one card pays for
it, but the offer carries no `delve`, since the Giant's price has no generic left. Cast as offered, it is refused. With Goblin
Electromancer instead, the offer says one card may be delved and the cast refuses that.

**Where:** 8236, 8263 (delve), 8282, 8285, 8309 (convoke), and 7548 (`castCostString`); right at 7367, 7374, 7393, 7435, 7477,
7532, 7665, 7738, 7802, 7879, 8344. The same function writes out the 20-argument `whyCannotCastSpell` call five times (7341, 7404,
7449, 7502, 7761).

**Fix:** one local `priceAt(x, cost, targetCount)` that turns the face, and one local for the call. `mana-restriction-face`
records the same fault found by a deck run: "the offer said it could and the cast then threw". Tests: `delve`, `convoke*`,
`mana-restriction-face`. Size S. Sure; needs a granted delve or convoke, so rare.

## 8. A token "created attached" doesn't ask whether its host can't be enchanted. POSSIBLE BUG

`canCreateAttached` asks `canEnchant`'s and `canEnchantPlayer`'s questions again for a token not yet made (its comment says
so), and leaves out `attachProhibited`.

**Case:** Spellbook Vendor's trigger targets your creature wearing Anti-Magic Aura ("can't be enchanted by other Auras"). The
Sorcerer Role is created, every "whenever an enchantment enters" sees it, and the next state-based check puts it into the
graveyard. It should never be created.

**Where:** 21363-21387, against 21259-21293 and 21396-21421. Called from 59081 and 64108.

**Fix:** let `canEnchant` and `canEnchantPlayer` take `null` for an Aura that isn't there yet, and make this a call to them;
about 25 lines go. Tests: `roles`. Size S. Sure.

## 9. A prevention shield's words in the damage-order question are wrong. POSSIBLE BUG

How much a shield takes is two questions: `shieldTakesAll` (no limit) and `shieldLeft` (a "next time" shield is
`Number.MAX_SAFE_INTEGER`, one with no limit is 0). `damageStepText` tests `shieldLeft(…) === Infinity`, which is never true.

**Case:** Reverse Damage against a source under Furnace of Rath asks which applies first, and the option reads "prevents
9007199254740991 of it". A "prevent all damage this turn" shield (Gideon Jura) reads "prevents 0 of it".

**Where:** 1783-1785, against 1646 and 1680.

**Fix:** `shieldTakesAll(step.shield) || step.shield.next === true ? "prevents all of it" : …`. Tests:
`replacement-order-damage`. Size S, minutes. Sure.

## 10. Two more board-wide jobs done once for each item

- **Untapping.** `untapInOwnUntapStep` reads every permanent's statics for each permanent that untaps, to find a
  `would-untap-in-untap-step` replacement: 100 untapping among 250 is 25,000 reads an untap step, for something very few cards
  do. `othersUntapStatics` (14330), called from the same method, finds its own once a step because it all untaps together
  (502.3). Do the same, and go straight to `untapUnlessStunned` when there are none. **Where:** 14127-14150, called at 14016.
- **Dividing combat damage.** With P attackers waiting for a division, each question compares the first with all the rest
  (18136), and each answer does so again even when it's for one attacker only (18316-18317: `situation` is `null`, which no
  string equals). The second is pure waste; `situation === null ? [] : …` halves the work.

Tests: `untap-step-replacement`, `untap-step-limit`, `untap-holds`; `damage-assignment-for-all`. Size S. Sure of the code; the
time saved isn't measured.

## Smaller, not written up

- Devour's list (20960) offers permanents that can't be sacrificed; `askEnterInstead` (20598) and `eligibleSacrifices` (68076)
  leave them out. Picking one does nothing.
- `choose-creature-type` (49237) parks its `then` with the targets and X only, where `choose-card-name` and `choose-value`
  beside it keep the trigger, zones and last-known refs.
- `manaReach` (24831), `manaCapacityOf` (26502) and `manaCapacity` (35955) are one function three times, and written out
  inline nine times more.

Dead code: none found. Every public method in the area is used somewhere (`git grep -a`), and the type checker catches unused
private ones. I didn't check for optional parameters nobody passes.

**Read closely:** 3830-21720 (long lines cut at about 180 characters), and the code outside the area that each finding names.
**Skimmed:** 830-3830 (types, small helpers, the constructor).

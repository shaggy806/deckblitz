# rules-core: `characteristics.ts`, `mana*.ts`, `view.ts`, `prohibitions.ts`, `combat/`, `decisions/` and their neighbours

Paths are under `engine/src` unless they say otherwise. Line numbers are the working copy's on 23 December;
`controller.ts` was being edited, so go by the function name there. Every case was worked out by reading the code and the
cards it names. Nothing was run.

## 3. A bot casting with sneak can't choose which creature goes back. POSSIBLE BUG (bots)

**Case.** A bot attacks with an older 5/5 and a newer 1/1, nobody blocks, and it holds a card with sneak. The engine offers
one cast for each creature that could go back (`game.ts:5670-5693`, the offer's `sneakReturn`). No driver in the engine
copies that field into its cast, so the engine takes the first (`game.ts:29123`), the oldest attacker. The 5/5 goes back
whichever offer the bot takes, and v2 weighs one cast twice. 27 cards in the pool have sneak.

**Where.** The fields that say which offer a cast is are listed by hand in five places: `castExtras` in `controller.ts:2074`
(v1 and the random player), `castExtras` in `bot/candidates.ts:48` (v2), `decisions/shared/random-cast.ts:123`, and twice in
`client/src/App.tsx` (367 and 3538).

**Same and different.** Some twenty fields each. Only the client's lists have `sneakReturn`. `random-cast.ts` lacks `splice`
too. v2's lacks `otherChooser` (`bots-rest.md` 8; Volcanic Offering is refused as well as the four there). I compared all 56
fields of the offer with the engine's lists: every other one missing is for show, handled elsewhere, or left out on purpose
with a comment saying so.

**Gain and risk.** Copying `sneakReturn` in three places is the fix. One function beside the type in `actions.ts` that turns
an offer into those fields would end the misses. Fuzzer seeds with a sneak card will play differently. Tests: `sneak`,
`other-player-cast-choices`.

**Size** S for the field, M for the one function. Sure.

## 4. A permanent that has lost its abilities still shows everyone the next card. POSSIBLE BUG

**Case.** Alice has Courser of Kruphix or Oracle of Mul Daya, and Bob puts Kenrith's Transformation on it. Every opponent
goes on seeing the top card of Alice's library, the bots too, and each card she draws is remembered as seen by all
(`game.ts:83673`). Darksteel Mutation is the same; Future Sight and Magus of the Future have the same flag.

**Where.** `topRevealed`, `view.ts:1250`. The same question with the check: `view.ts:1293` and `:1388`.

**Same and different.** Two card flags and one kind of static say who sees a library's top. The other two ask
`hasLostAbilities`; `revealsOwnLibraryTop` never got it.

**Gain and risk.** One condition. Better, read both flags in `sightOf`'s loop, which already walks the board and asks; the
other two functions then stop walking it again for every player at each bot decision. Tests: `library-top`,
`revealed-top-drawn`, `bot-unknown-cards`.

**Size** S. Sure.

## 5. A card's types off the battlefield are read two ways, and delirium reads the old one. POSSIBLE BUG (two cases)

- **Delirium.** Alice has Biotransference (creature cards she owns anywhere are artifacts too) and a creature, an instant and
  a sorcery in her graveyard. Tarmogoyf counts four card types. Delirium counts three, so Dragon's Rage Channeler stays a
  1/1. Encroaching Mycosynth does the same. 71 cards ask for delirium.
- **Swan Song.** Secret Arcade makes Alice's permanent spells enchantments. Bob can Annul her creature spell, but Swan Song
  ("target enchantment, instant, or sorcery spell") can't target it.

**Where.** Types as they are now: `cardTypesInGraveyards` (`characteristics.ts:5536`, whose comment names delirium) and
`matchesFilter`. Printed types: `characteristics.ts:1288` (delirium), 1675 (Keen-Eyed Curator), 2296 (Mirror Golem);
`filter.ts:5404` (Omnivorous Flytrap, Happily Ever After, Polluted Cistern); `targeting.ts:1243` (Swan Song).

**Same and different.** Two comments (`characteristics.ts:1290`, `filter.ts:5309`) say layer effects don't reach a graveyard.
That stopped being true on 2026-11-08, with `outsideBattlefield`.

**Gain and risk.** `effectiveTypes` in all five, and delirium calls the shared count. It can't loop: a card off the
battlefield reads its own types and those statics only (`outsideLayerFour`). Tests: `characteristics-patch`, `freed-b263A`
(Biotransference), `freed-b294B` (Secret Arcade).

**Size** S. Sure. Rare in play: it takes one of three enchantments.

## 6. An ability gained after the loss is dropped: what `game-1.md` 5 leaves out. POSSIBLE BUG (three cases)

`game-1.md` 5 has the rule (613.7), the 29 loops in `game.ts` and their fix, and names `combat/tax.ts:133` and
`max-hand-size.ts:79`. This adds:

- **`combat/tax.ts:133`:** Whipgrass Entangler's ability on a creature already under Kenrith's Transformation. It should
  cost {1} for each Cleric to attack or block, and is free.
- **`characteristics.ts:8537`** (`loyaltyStaticReaches`): Turn to Frog in answer to Bone Shaman's ability. The ability comes
  later, so creatures the Shaman damages can't be regenerated. In the engine they can.
- **`max-hand-size.ts:129`**, a wrong date rather than a skip: a granted "no maximum hand size" is dated by the creature,
  where 613.7a takes the later of creature and grant. A creature, then Null Profusion (maximum two), then Nerd Rage on the
  creature: there should be no maximum, and the engine says two.
- **`combat/limits.ts:46`** skips the same way. No card shows it today.

**Gain and risk.** `eachStatic` (`prohibitions.ts:369`) already does this right and walks the index. Export it from beside
`staticsBearing` and use it in the three skips. For the hand size, export `grantedStaticsTimed` (`characteristics.ts:4253`)
and drop the extra loop at 122-131. Tests: `granted-static-combat-tax`, `static-lose-all-abilities`, `max-hand-size-*`,
`left-game-statics`, `emblem-statics`.

**Size** S. Sure.

## 7. Each target slot walks the board up to three times for each player

**Where.** `legalTargets` asks about every player for every slot (`targeting.ts:1362`), even "target creature", because
`isLegalTarget` looks at the kind of slot last. First come shroud (`:807`), hexproof (`:815`) and protection (`:825`), each a
walk of the whole battlefield (`characteristics.ts:3326`, `targeting.ts:389`).

**Cost.** At four players, eleven walks for each slot of each spell and ability offered. Counted, not timed.

**Fix.** Walk `staticsBearing(state, registry, "playerKeywords")` and `staticsBearing(state, registry, "playerProtection",
true)`. With no such static out, each is a lookup. `spellHasSplitSecond` (`characteristics.ts:3227`), which `slow.md` left
out, can do the same with `"grantsToSpells"`.

**Risk.** Same answers. Tests: `player-hexproof-until-next-turn`, `player-protection*`, `quick-engine`, the
`MTG_CACHE_CHECK=1` fuzzer.

**Size** S. Sure of the code, not of the gain.

## 8. Hybrid mana has two resolvers, and one ignores "pay with life". POSSIBLE BUG, rare

**Case.** K'rrik, Jet Medallion and Beseech the Queen ({2/B}{2/B}{2/B}). The offer lets you say how many pips go in life. Say
three, and your lands are tapped anyway.

**Where.** `resolveHybridCost` (`mana-payment.ts:867`) hands over to `resolveReducedTwobrid` (`:799`) when a discount is
bigger than the generic part of the cost.

**Same and different.** Both settle each pip in turn. The main one has since learned the life the player chose, "no more
than one mana of each color", and `lifeRather`. The other has none of them. Its comment says why it is separate, not this.

**Gain and risk.** Small: a handful of cards have such pips. Tests: `pay-life-for-pips`, `cost-modification-extensions`.

**Size** S to M. Sure. Worth doing only if someone is in the file.

## 9. One function written twice, and dead code

- `reduceGenericInCost` (`mana.ts:647`; used at `effects.ts:28586`, 28595, `game.ts:71874`, `keyword-values.ts:86`) and
  `withGenericReducedBy` (`:680`; `game.ts:22242`, 22369, 69035, 69065) differ only for a cost with two generic symbols.
- **Dead:** `splitOver` (`decisions/split-mana.ts:22`); `libraryTopSeenBy` and `libraryTopsSeenBy` (`view.ts:1317`, 1328),
  which `hiddenCardsInSight` replaced; `autoAssignForAttacker` (`combat/damage.ts:191`), another name for `autoAssignFor`.
- **Sent and never read:** `VisibleObject.nameStickers` (`view.ts:438`, 1039). Only `stickers.test.ts:184` looks at it.
- **Dead outside my area, from the same scan:** `abilityLifeCostText` (`abilities.ts:307`), `hasCardName`
  (`card-names.ts:203`), `nameStickersOn` and `stickersOfKind` (`stickers.ts:437`, 503), `CostActKind` (`cost-acts.ts:128`).

**Proof.** `git grep -a -w` over engine, client, server, protocol and scripts finds only their own line and comments. The
card pool was left out, as the brief says, so let the type check confirm it. Test for the first: `outside-battlefield-grants`.

**Size** S. Sure.

## Smaller, not written up

- The blockers' side of `slow.md` 3: `game.ts:16419` and `decisions/blockers.ts:326` also judge each pair in a cache region of
  its own. Same fix.
- `decisions/choose-permanents.ts:273-283`: the last branch of `candidates` counts a token stack as one permanent. The other
  branches for several permanents expand it, so v2's own three answers there never take two tokens of a stack. I didn't
  check whether v1's answer is weighed beside them.
- `landTypesControlledBy` (`combat/eligibility.ts:238`) walks the board for each of six land types, for each blocker against
  each landwalker.
- `BACKLOG.md:190` and `docs/tooling-gaps.md:51`, "Prohibition scans are quadratic", look out of date: `prohibitionsOn` is
  gone, `abilitiesProhibited` reads a table kept for each cache region (`prohibitions.ts:388`), and `recomputeControl` gathers
  the control Auras once.

**Read closely:** `prohibitions.ts`, `change-kinds.ts`, `journal.ts`, `mana.ts`, all of `combat/`, the logic of `view.ts`,
nearly all of `characteristics.ts`, and most of `decisions/`. **Skimmed:** `state.ts` and `replacements.ts` (mostly types),
`mana-payment.ts`'s ordered planner (about 1250-2240, not read), the end of `play-permission.ts`, and in `decisions/` the
mulligan, sticker and venture modules. Outside the area, only what these findings name.

# rules-core: `characteristics.ts`, `mana*.ts`, `view.ts`, `prohibitions.ts`, `combat/`, `decisions/` and their neighbours

Paths are under `engine/src` unless they say otherwise. Line numbers are the working copy's on 23 December;
`controller.ts` was being edited, so go by the function name there. Every case was worked out by reading the code and the
cards it names. Nothing was run.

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

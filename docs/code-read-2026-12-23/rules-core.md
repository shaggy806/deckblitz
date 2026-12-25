# rules-core: `characteristics.ts`, `mana*.ts`, `view.ts`, `prohibitions.ts`, `combat/`, `decisions/` and their neighbours

Paths are under `engine/src` unless they say otherwise. Line numbers are the working copy's on 23 December;
`controller.ts` was being edited, so go by the function name there. Every case was worked out by reading the code and the
cards it names. Nothing was run.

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

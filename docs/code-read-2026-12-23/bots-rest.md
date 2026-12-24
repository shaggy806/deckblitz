# bots-rest: `engine/src/bot/` without `eval-bot.ts` and `scenarios.ts`, `deck-bias.ts`, `deck-reading.ts`

Nothing was run on the engine. "Counted" means read from data files (`engine/.cache/pool-index.jsonl`,
`pool-vocab.json`, the Oracle snapshot, `spellbook-combos.json`). Paths without a folder are in `engine/src/bot/`.
`controller.ts`, `eval-bot.ts` and `target-polarity.ts` were being edited while I read: every line number is that of
`dea78bb3f`. Findings 1 to 5 and 7 to 9 change play, so each needs the gate and `bot:diff` beside the tests named.

## 10. Dead code

- `keepEvents` on `simulateAction` and `simulateRepeated` (`simulate.ts:260`, `:358`, `:369`), passed only by
  `dig-win.ts:185` and `:211`. Since `468042b38` (2026-12-13) `withoutLog` keeps the part of the log a resolution reads.
- The weights `opposingCommander` and `opposingTokenEngines`: 0 everywhere, every champion included. The commander half is
  in `docs/bot-methods.md`'s table of what was dropped; the token half is kept, by its comment, for a run of 150 games that
  would settle it (since 2026-11-16: yours to call). With them go `aim.ts:38-60`, `:78-82` and `:112-133`,
  `eval-bot.ts:5031-5053` (`reaimed`) and its call at `:4313`, `scenario-fit.ts:401-402`, two lines in each champion,
  `eval-bot-scenarios.test.ts:112-113` and `bot-opposing-weights.test.ts`. The life-gain half of `aim.ts` stays.
- The weight `lifeBrink`: 0 everywhere, "off … both worse" (`evaluate.ts:570-574`); `features.ts:143`, `:164`, `:189`,
  `:3481`.
- Two wrong words: `"flip"` in `uncertain.ts:23` is a flip card turning over (rule 710), not a coin, so seven cards'
  abilities (Nezumi Graverobber) are played out over five to ten deals for nothing; `"investigate"` in
  `relevant-x.ts:269` is no effect kind.

**Size** S. Sure; checked with `git grep` over engine, server, client, scripts and tests.

---

Read closely: `features`, `combat-math`, `interaction`, `asks-answer`, `open-kill`, `aim`, `relevant-x`, `hand-worth`,
`mulligan`, `exiled-for-later`, `deck-plan`, `combo-lines`, `combo-worth`, `candidates`, `simulate`, `turn-plan`,
`divisions`, `damage-proof` and the small readers; outside, `scry-pick`, `land-colors`, `ward-price`, `card-flow`,
`draw-toll` and the wipe, block and attack parts of `controller.ts`. Skimmed: `evaluate`, `block-order`, `find-card`, `dig`,
`dig-win`, `finishing`, `untap-plans`, `determinize`, `seat-memory`, `capture`, `deck-bias`, the first half of
`deck-reading`. Not read: `enter-together`, `scenario-fit`, `benchmarks`, the champions.

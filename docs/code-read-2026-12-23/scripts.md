# scripts: `engine/scripts` and the root `scripts`

Nothing was run on the engine. Where a finding says "counted", the number comes from reading data files and sources
(`games/`, `captures/`, `spellbook-combos.json`, `pool-index.jsonl`, `git log`). Paths without a folder are in
`engine/scripts/`.

## 5. Twenty-five hand-written pools

**Partly done 2026-12-23**: a process that dies loses its own job and says so in `games:turns onward`, `bot:regret`, `bot:kills`,
`bot:combos` and `bot:price`; `bot:field` and `bot:census` did already. Left:
- a dead process still loses the whole run in `deck-pairs.mjs` (its result is needed further down);
- no time limit from outside, so a game stuck inside one tick holds its slot for ever: `bot-judge.mjs`, `bot-outs.mjs`,
  `bot-speed.mjs`, `bot-versus.mjs`, `decision-flags.mjs`, `deck-lens.mjs`, `bot-regret.mjs`, `bot-timings.mjs`; `bot-diff.mjs`
  gives `runPool` no `timeoutMs`;
- one process twin of `worker-pool.mjs` for some 15 tools, 400 lines or so fewer (size M).


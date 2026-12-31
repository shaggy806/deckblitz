# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

MTG-Engine is a Magic: The Gathering rules engine (`engine/`) with an authoritative multiplayer
room server (`server/`) and a React web client (`client/`) — a real networked 2-4 player game
(Commander-capable), not a local hot-seat demo. **Desktop and laptop first; phones and tablets
second** (the user, 2026-11-23: a friend plays on a phone): a touch device gets its own view,
and nothing done for it may change what a mouse-and-keyboard player sees or does. The weakest
desktop machine to plan for is a low-end laptop. The repo is an **npm workspaces monorepo**
(`workspaces: ["engine", "protocol", "server", "client"]` in the root `package.json`, in
that order so `engine` builds first, then `protocol`, then `server`).

- `engine/` — the rules engine: a pure TypeScript state machine driven through `Game.dispatch`,
  no I/O, no UI. **`engine/CLAUDE.md`** holds its invariants.
- `protocol/` — types only: the wire contract between `server` and `client`, imported by both.
  Emits no runtime code.
- `server/` — Node + `ws`: the room host, one real `Game` per room, each seat pushed its own
  redacted view. **`server/CLAUDE.md`**.
- `client/` — Vite + React 19: a networked client, one device per seat. The page never runs a
  `Game`; its room worker does, for a solo game and for the tab's copy of a multiplayer one
  (`docs/plans/replicated-rooms.md`). Needs `engine/dist` and `protocol/dist` built.
  **`client/CLAUDE.md`**.

Each workspace's `CLAUDE.md` loads when you work in it. The full per-file detail behind them is
in **`docs/architecture/engine.md`, `server.md` and `client.md`**: not loaded automatically, so
read the entry for a file before changing that file. When a file's shape changes, update its
entry there (and the workspace `CLAUDE.md` if an invariant changed) in the same commit.

## Where the docs live

These files are a map of *current architecture*, not a changelog. The others, and what each is
for:

- **`BACKLOG.md`** — **the plan of record for open work**: one short line per thing that is
  going to be built (commander gap, card backlog, engine rules gaps, bots, client/UI, tooling):
  a bold title and at most a clause, nothing finished, and no descriptions (compacted
  2026-12-13, 82 KB to 10). Each section names its detail file, which holds the description
  under the same bold title. When an item lands, move its line to `COMPLETED.md` and delete its
  detail; add a line and its detail when you find something to build. Nothing else lists open
  work, so check it before starting and update it in the same commit.
- **`docs/backlog-notes.md`** — what isn't planned work: leads nobody has judged, things
  measured or tried and left, faults seen once with no cause found. A finding like that goes
  here, not into `BACKLOG.md`; read its section before working on the same area.
- **`COMPLETED.md`** — the backlog's landed items, newest first, under the backlog's sections,
  each with its date and commit (since 2026-10-14; older work is in `git log` and `ROADMAP.md`).
  **Check it before building something**, with `top-commanders-gaps.json`'s `built` array and
  `git log --grep`: the feature may already exist.
- **`ROADMAP.md`** — the engine's build history, condensed. Its 11 phases and the follow-on
  "needed-cards" P0–P20 passes are **all done**; ~180 source comments cite "ROADMAP Phase N", so
  the phase index stays. **Read its *Architecture constraints* section before touching the
  engine.** Per-phase narrative detail is in `git log`, not here.
- **`engine/src/cards/neededCards-features.md`** — the detail behind `BACKLOG.md`'s engine items:
  engine features ranked by how many real cards each would unblock, over two measured
  populations, plus a compact index of finished passes (P0–P20, Tier 1, E1–E3) that source
  comments cite. **The commander gap comes first**: `top-commanders.txt` (`npm run cmdrs:top` /
  `cmdrs:mark -w engine`) is the top 1000 commanders by decks run *as commander* (500 until
  2026-11-14) — ranking them by
  card popularity misses 53 of the top 100, because a commander is a singleton played almost
  nowhere but its own deck — and `top-commanders-gaps.json` maps every unimplemented one of the
  first 500 to the engine features it needs (a per-card triage over one ~245-feature vocabulary),
  which `npm run cmdrs:gaps -w engine` ranks by commanders blocked and as a greedy engine-only build
  order; it names the ones past 500 too, whose triage is in the sweep records. Add a feature's key to the JSON's `built` array when it lands. The coverage figure is
  `top-commander-cards.txt` (the top 5000 Commander cards by EDHREC rank against the pool, fully
  triaged), re-marked in place by `npm run cards:mark -w engine`; new cards now come from the
  Oracle EDHREC ranks past it.
  **The work now is building the remaining need keys** (`build-family`, `--by-rank`): the freed
  cards' queue (`cards:needs -- --stale`, authored by the `author-freed` skill, the work from
  2026-11-04) was emptied 2026-11-05 by a parallel round, B262–B265; it refills as families land.
  **The set walks are done** (whole sets, newest first and oldest first, October-November 2026;
  their skills were retired 2026-11-10, and what the other authoring skills shared with them is in
  `.claude/authoring/`); `npm run cards:sets -w engine -- --sets` still lists each set's cards
  left. What a walk left blocked in a set is the **`author-by-set`** skill's work (back 2026-11-14,
  `/author-by-set TRK,TRC`): it completes one set by its code, building the features its last
  cards need, since a new set's cards sit past EDHREC rank 20,000 for months
  (`cards:sets -- --set <code> --left` lists them with what each waits on). Several sessions on one PC share its memory through `scripts/machine-slots.mjs`:
  typechecks and builds take a slot, a verify the whole machine.
  The other order is EDHREC rank across all sets (the `author-top-cards` skill;
  `npm run cards:needs -w engine -- --next 60` lists the next untriaged cards by rank, `-- --rank`
  what blocks the most triaged ones). **Cards the user flags "Build ASAP"** in the library's
  dev-only view (`engine/data/build-asap.json`, since 2026-11-06) jump every one of these
  orders: `cards:needs` lists them first, marked `[ASAP]`, `-- --asap` says where each stands,
  and the `author-flagged` skill works through them. The bots' decks' stand-ins (the
  substitution tables in `engine/src/sample-decks.ts`) go as their originals land. The pool is
  ~29,400 real cards (2026-11-06) (`npm run card:verify -w engine` prints the current count of definitions,
  which is a little higher: each face of a double-faced card is its own).
- **`docs/manual-checks.md`** — quick tests to play by hand in the scenario builder: a new player
  decision or a careful rules call, **one thing per test** — a `###` title, a one- or two-step
  **Do** and a short **Expect** (the doc's intro has the format). Each authoring pass adds tests
  for what it introduces, each with its own board in `client/src/builder/manualChecks.ts` (the
  builder's Manual checks list plays it in one click; a server test insists every test has exactly
  one); a test is deleted once it checks out.
- **`docs/card-blockers.md`** — reference, not a to-do list: what blocks the unimplemented cards,
  batch by batch (top-5000 batches, the TDC precons, card sweep 2) and by family, indexing the
  per-card JSON records in `engine/data/sweep-2/` and `sweep-3/` — their needs keyed on one
  vocabulary (`engine/data/needs-vocabulary.json` beside the gaps file's features; `npm run
  cards:needs -w engine` ranks them and lists what's been built since). Batch summaries go here, and
  so do card lists (which cards wait on a feature, which a built one may have unblocked): its
  "Open leads" section holds them, and `BACKLOG.md` points at it rather than listing cards.
- **`docs/bot-misplays.md`** — bot misplays the user saw on the live site without a capture, each rebuilt as a training scenario by the `bot-misplay` skill, with why the bot chose it and the likely fix.
- **`docs/bot-methods.md`** — how to find, judge and ship a bot change, the causes that recur, and what was tried and dropped. Read it before bot work.
- **`docs/testing-notes.md`** — checking the client live: `run-check`, what breaks a Playwright run, and driving the low-end laptop.
- **`docs/engine-gaps.md`**, **`docs/client-gaps.md`**, **`docs/bot-gaps.md`** and
  **`docs/tooling-gaps.md`** — the detail behind `BACKLOG.md`'s "Engine rules gaps", "Client /
  UI", "Bots" and "Tooling / docs" and "Code health" items (rule numbers, code sites, blocked
  cards, measurements), under the same bold titles; `BACKLOG.md` keeps one line each. Add an item in both; when one lands,
  delete its detail and move its `BACKLOG.md` line to `COMPLETED.md`.
- **`engine/src/cards/AUTHORING.md`** — the hand-authoring guide for adding a card. Read before
  authoring.
- **`DEPLOYMENT.md`** — the deckblitz.net (AWS Lightsail) production hosting/update runbook.
- **`docs/rules/MagicCompRules_20260925.txt`** — the Comprehensive Rules, effective 2026-09-25
  (Wizards' text, unedited). Grep it for a rule's number and wording before citing one in code, a
  comment or a commit; when a newer edition is added, replace the file and this line.
- **`docs/plans/*.md`** — design records, each saying *why* its piece is shaped the way it is,
  with a `Status:` line at the top. `docs/plans/README.md` indexes them. Five are **in
  progress**: `bot-effect-knowledge` (the plan of record for the bots — read it before changing
  how a bot picks actions), `bot-next-steps` (the order of the bot work from 2026-11-15, and why
  it isn't a longer clock), `combo-lines` (the bots playing a combo Commander Spellbook lists,
  from 2026-11-28), `deck-knowledge-survey` (what the bots get wrong on decks they have never
  seen, measured 2026-12-14, and the work it left in order) and `token-stack-choices`. One that shipped is still the thing to read
  first: `replicated-rooms` (a multiplayer game on every player's device, on by default since
  2026-11-18: read it before changing how a room is driven or what goes into a game's state,
  which has to come out the same on every machine).
- **`client/BOARD_REDESIGN_PLAN.md`** — the board-overhaul record: the mockup URL, the settled
  design rules, and the known gaps. All 18 phases shipped.

## Commands

Run from the repo root unless noted. Workspace scripts: `npm run <script> -w engine` / `-w server` / `-w client`.
Each workspace's `CLAUDE.md` lists its everyday commands; `docs/architecture/*.md` has all of
them in full.

**Whole repo** (root scripts fan out with `--workspaces --if-present`):
- `npm run build` — builds `engine` (tsc, incremental since 2026-10-31: state in `engine/dist/.tsbuildinfo`, ~4 s warm against ~140 s cold), then `server` (tsc), then `client` (`tsc -b && vite build`)
- `npm test` — runs `engine`, `server` and `client` vitest, each once (the client's Playwright suite is separate: `npm run test:e2e -w client`, the quick set; `test:e2e:full` adds the tutorials and larger screens, and GitHub runs it on every push to `main` and daily)
- `npm run quick -w engine -- <test>…` — engine tests (or, with `run <script>`, any script that imports `../dist/…`) from the sources as they are: no build, no vitest, ~5 s and 0.6 GB, eight at once on one machine (2026-12-23). `-- --all` is the engine suite in ~2 minutes, `--at <commit>` the same tests on an older engine. **Use it for every test run while working**, above all with several agents; `verify` still runs vitest
- `npm run lint` — oxlint on `client`
- `npm run typecheck` — `engine`'s through `tsconfig.tests.json` alone (its source and its tests in one pass, 2026-10-26: a separate source pass first was 30 s more that the build already covers; incremental since 2026-10-31, state in `engine/.cache/`, ~6 s warm against ~24 s), `tsc --noEmit` on `server` then its tests, `tsc -b` on `client`
- `npm run verify [-- --full | --quick | --fuzz-new] [-- --with "Card"] [-- --skip fuzz,gate | --only fuzzwith] [-- --landing]` — everything a change must pass, fastest-failing first. **Full only every third card batch**: it counts batch records (`engine/data/sweep-3/B<N>.json`) since the last full run that passed, kept in `scripts/verify-state.json` (commit it when verify rewrites it); in between it runs quick — no plain fuzzer, the new-card checks smaller (8 capped games), the bot gate and the server and client suites only when the change touches them, a `package.json` or the lockfile counting for both suites and a change to the bots for the server's, which seats them (`scripts/verify.mjs`): the build (gen:cards is its first step; the sample decks' stand-ins check runs beside it), the engine's and the server's tests type-checked (vitest never does; the build checks the rest) + lint, the three suites, card:verify offline — and, from the build on, in the background beside them: the backlog re-marks, for every card not yet on `origin/main` the **situation fuzzer** (`npm run play:situations -w engine`, `engine/scripts/situation-fuzz.mjs`, since 2026-10-31 the main per-card check: each card cast or activated in 60 small random boards built through the engine's own entry paths, two more turns played, the state checked — ~40 s for 10 cards; a failure prints its board and a one-line replay) and a few 4-player games with them forced in, stopped at turn 60 as a draw (`random-demo.mjs --max-turns`; a full run adds 4 to the fuzzer's own cap; each 4-player run split across two processes; more than 10 new cards are packed into groups of like colour identity, one group a game, each card in at least a quarter of them), and the bot gate; in a full run the plain fuzzer at 2 and 4 players starts when the engine suite ends, in seven processes beside the server and client suites (on a machine of 4 cores or fewer — a cloud session — all of those wait for the test suites, which they'd otherwise starve). ~4 minutes full and ~2.5 quick on a big machine (2026-11-10, after `docs/plans/verify-speed-audit.md`); on a cloud session's 4 cores everything runs one step after another, ~10 minutes quick and 12-17 full (batches 173-175). So, from 2026-10-26: a full run with nothing but cards since the last full one (`lastFullCommit`) skips the plain fuzzer and the bot gate too; **`--fuzz-new`** runs just the new-card checks (situations and fuzzwith) — the steps that find the bugs — as soon as a batch's cards are written, and a later verify skips them while the cards and the engine code are unchanged (a stamp in the OS temp dir); **`--only <step>`** re-checks a fix to what one step found (the build, typecheck and the engine suite always run, and a step named runs whatever the change touches); **`--landing`** is the landing lock's check after a merge (`--only marks,situations,fuzzwith`, with the engine suite cut to its pool-wide tests and the merge's test files when the merge brought no engine code); a long fuzzer game stops at a turn cap and passes (100 turns at 2 players, 120 past that; `--max-turns 0` plays it out); and a fuzzer game killed for its time, which now means a hang, is reported with how it last looked (turn, stack, the battlefield's most repeated cards), so it needs no replay at a longer `--timeout`. `--help` prints the flags; an unknown one stops. Logs per step in the OS temp dir.

Local servers: the `dev-up` / `dev-down` skills start and stop `dev-rooms` (the room server with its

**Played games**: every game on the live site is kept as its deal and its inputs (`server/src/game-record.ts`, `DEPLOYMENT.md` "Played games"). `npm run games:pull` copies them into `games/` over SSH and leaves them on the box (`-- --delete` removes the copied ones there: only when the user asks, 2026-11-27), and with them players' **problem reports** (the Game menu's "Report a problem…", 2026-12-09) into `reports/`, printing each new one beside the game it names — a report is the place to start with `game:replay` (`DEPLOYMENT.md` "Players' problem reports"); `npm run game:replay -- games/<day>/<file> [--log] [--turn N] [--bots]` plays one again, every hand and library in it. Reach for it when a play is reported without a log or a capture. `npm run game:to-replay -- games/<day>/<file> [--seat <name>] [--open]` makes it a file to watch in the site's replay viewer (Settings, "Watch a replay…"), `--open` with every hand face up; it takes a plain exported log too, and builds the game's own commit in `.scratch/builds/` when the engine has changed since (`-- --clean` removes them). `npm run games:turns -- extract|batch|report|again|compare|onward` (2026-12-17; the last three play the saved turns on a changed build, no agents: `onward REF` for a change to the bots' scoring, `wide REF` to look for harm over all of them after any bot change) sets today's bot beside every turn a person took in those games, for agents to judge blind (`docs/bot-methods.md`). `npm run prompts -- --days 3` (2026-11-30) draws every distinct question those games put to a player on the real game screen and writes it out beside the asking card's Oracle text, to review the prompts' wording in bulk (the `prompt-review` skill).
preloaded test boards; the plain server if asked) and Vite. Scripts and the fuzzer run `dist/`, so build before running them.

## Git workflow

- **Standing authorization to commit and push**: once a feature is working (build/lint/typecheck/tests clean, and — for anything UI-visible — checked live in the browser), commit it and push to `origin/main` without asking first each time. Split unrelated work into separate, logically-scoped commits the way the existing history does (see `git log`), rather than one giant commit. This still doesn't cover force-push, history rewrites, or pushing something you haven't actually verified — those still warrant asking.
- **Every push carries its update notes** (the user, 2026-11-28): when what a push brings to
  `main` changes something a player would notice, today's entry in
  `client/public/updates.json` covers it in the same push (a new entry if the newest is older).
  **A few short lines sum up the whole day**, client changes first, with one line "Bot
  improvements" and one "Bug fixes" for all of those (the user, 2026-12-24): rewrite the day's
  lines, never add one a change (the deploy skill's step 0; `npx vitest run updates` from
  `client/`). Then a
  deploy needs no push of its own and no second wait for CI. Tooling, tests and docs need none.
- **CI** (`.github/workflows/ci.yml`) runs on every pull request and every push to `main`: a `build` job (`npm ci`, lint, the full build, a check that the build left no generated file uncommitted — the engine's prebuild rewrites `cards/generated.ts`), then, side by side on its `dist/`, typecheck, the engine suite in four shards, the server and client suites, and a short 2- and 4-player fuzzer pass (the four-player seeds in two jobs), about 5 minutes (one job in a row took ~13; split 2026-11-14, the long checks split again 2026-11-18). The E2E workflow (`e2e.yml`) runs the whole Playwright suite beside it on a push to `main` (the quick set on a pull request), which is what a deploy checks: ten jobs side by side in Playwright's own image (no browser install: that step took anywhere from 20 seconds to 10 minutes), dev-rooms' rooms on the main thread and on a worker, each in five parts dealt by how long each spec file takes (`client/e2e/shard.mjs`, `spec-seconds.json`), about 7 minutes where one job a mode took 22-25 and eight parts by test count 14-16 (2026-11-18). A new spec file needs nothing: it lands in a part by itself; refresh its seconds in the table when a part drifts. A green push to `main` then publishes the **deploy bundle** the live box installs (`deploy-<sha>.tar.gz` on the `deploy` pre-release — nothing compiles on the box; `DEPLOYMENT.md`).
- **Cloud sessions** (Claude Code on the web) start from a bare clone with no `node_modules`, and push to their own session branch (`claude/…`). **That branch isn't the end: land finished, verified work on `main` before the session ends** — `git fetch origin main`, `git merge origin/main` (re-run the checks if it brought anything), then `git push origin HEAD:main` — under the same standing authorization as above. The next session starts from `main` and can't see a session branch: one left unmerged had five sets walked a second time (merged 2026-10-25). **At the start**, the SessionStart hook runs `scripts/unmerged-branches.mjs` and prints any remote branch holding commits `main` lacks; if it lists one, merge it (or ask whether it's abandoned) before starting new work. `.claude/hooks/session-start.mjs`, registered as a SessionStart hook in `.claude/settings.json`, installs dependencies and builds engine, protocol and server before the session starts. It's Node rather than bash because a CRLF checkout breaks a shell script, and it does nothing outside a cloud session.

## Toolchain notes

- **Module systems differ**: `engine`/`server` are ESM + NodeNext, so their own relative imports need explicit `.js` extensions (e.g. `import { x } from "./foo.js"` even though the file is `foo.ts`). `client` is ESM + bundler mode.
- **Engine/server TS config is `erasableSyntaxOnly`** (same as the client): **no `enum`, no `namespace`, no constructor parameter properties**. Use string-literal unions + `as const satisfies` tables instead. Also `verbatimModuleSyntax` → split `import type { … }` from value imports. `strict` + `noUnusedLocals`/`noUnusedParameters`.
- **Client TS config** (`client/tsconfig.app.json`) is strict bundler-mode: `verbatimModuleSyntax`, `erasableSyntaxOnly`, `noUnusedLocals`/`noUnusedParameters`, `allowImportingTsExtensions` (relative imports include the `.tsx`/`.ts` extension). `noEmit` — Vite does the transform.
- **Engine/server tsconfig excludes `src/**/*.test.ts`** from the build, and vitest doesn't type-check tests: each one's `typecheck` checks them through its own `tsconfig.tests.json` (the server's since 2026-10-13, which found seven errors).
- **`package-lock.json` is written by npm 11.** npm 10 drops the `libc` fields npm 11 records for platform-specific optional packages, so changing dependencies with npm 10 churns the lockfile. Where the installed npm is older (the cloud sessions' image has 10.9), use `npx npm@11 install …`.
- **Shared dev deps are hoisted to the root** `package.json` (`typescript`, `@types/node`). Don't re-add them to a workspace unless a version needs to diverge.
- **Lint** is oxlint, not ESLint. Config in `client/.oxlintrc.json` (`react`, `typescript`, `oxc` plugins; `react/rules-of-hooks` errors).
- Assets in `client/public/` are referenced by absolute path (e.g. `/favicon.svg`); assets imported from `src/` go through Vite.
- **`game.ts` reads as *binary* to git and grep.** It contains a literal NUL byte — the `"\0none"` sentinel at the `chosenCreatureType` fallback, written as a raw byte rather than the escape — so a plain `grep` over it reports "Binary file matches" and finds nothing. **Use `grep -a`** (the Grep tool hits this too). Don't remove the byte casually: with `core.autocrlf=true` and no `.gitattributes`, being binary is the only reason git stores that file verbatim, and making it text normalises CRLF→LF across all ~10,100 lines in one commit, taking `git blame` with it. See `docs/plans/decision-registry.md`. **Edit it with the Edit tool**, which keeps its CRLF and the NUL byte (checked 2026-10-09) — not a script's text-mode rewrite. To check endings, count bytes (`python -c` over `open(f,'rb')`) or read `git diff` through `cat -A`: Git Bash's `sed`, `grep` and `wc` hide the CRs.
- **Edit files with the Edit tool, not shell scripts.** The Edit tool keeps each file's line
  endings (many files here are CRLF: `game.ts`, `state.ts`, `App.tsx`, `contract.ts`). A Python or
  `sed` heredoc run through the Bash tool goes wrong in two ways seen on 2026-10-29: `\\` arrives as
  `\` (a regex's `\\.` became `\.`), and a replace whose text has LF newlines misses a CRLF file —
  an `assert` stops it, or without one nothing is written and nothing says so (a block then got
  inserted twice on retry). For many edits, send several Edit calls in one message. A script is
  only for a mechanical rewrite of many files; read the bytes back (`python -c` over
  `open(f,'rb')`) before trusting it.
- **Keep tool output small.** Every tool call re-reads the whole conversation, so a large output
  costs again on every later call. Cap shell output (`| head -40`, `| cut -c1-200`, `tail` a log
  written to a file). Read source by `grep -n` for the spot, then `sed -n a,bp` of the lines you
  need (≤80), not whole regions: engine doc comments run to hundreds of lines (`look-and-choose`'s
  is ~300). `docs/architecture/*.md` keep each file's entry on one very long line, so never grep a
  term across them without `-o` and a bounded pattern or `cut -c1-300`; read one file's entry by
  its line number. In the browser, read by `find` and refs, not screenshots, and never `read_page`
  the scenario builder whole (its manual-checks select holds hundreds of options) — pass `ref_id`
  and `depth`.
- **Windows CRLF/LF drift**: editing an existing pure-LF source file on Windows can leave it with *mixed* line endings (untouched lines stay LF, lines the tool rewrites come out CRLF) — distinct from a file that's already consistently CRLF (harmless). Before committing, if `git diff --stat` on an edited file looks disproportionate to the actual edits, check directly (`git cat-file -p HEAD:<path> | grep -c $'\r'` vs total line count) rather than trusting the diff size. Fix with `sed -i 's/\r$//' <path>`, rebuild/retest, then fold the fix into the same commit via `git commit --amend` if nothing's been pushed yet.

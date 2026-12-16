---
name: random-hunt
description: Hunt through bot games on randomly generated Commander decks for something worth looking into — play pod after pod of fresh random decks through the idle, loss and wasted-cast screens until one flags something or a time limit is hit, then read the finding's turns, say whether it is a real misplay, an engine or card fault, or noise, and record what's real. Takes an optional time limit in minutes (`/random-hunt 60`; 30 by default). Use when the user asks to hunt for misplays, search or dig through random games, run the random decks, look for new bot problems the regular decks don't show, or runs this skill with no other instructions.
---

# Hunt through random games

The kept decks (starters, upgrades, strong decks, tooling precons) are the
same ~150 lists the bots have been watched on for months. `random:N`
(`engine/scripts/themed-decks.mjs`) is a fresh 100 for every N: a random
commander, the themes its text names, a deck's skeleton, cards from the whole
pool. This skill plays them until something odd turns up, then finds out
whether the oddness is real.

**Find, read and record; don't fix unasked** unless the fix is small and
certain (a card authored wrong, a one-line fault with a test). End by saying
what was found and offering the rest.

## 1. Hunt

`npm run build -w engine` first if `engine/dist` is stale (it plays `dist/`).
Then, in the background (a pod is three screens of one game side by side, 3-10 minutes on a
cloud session's four cores):

```bash
cd "$(git rev-parse --show-toplevel)" && npm run -s bot:hunt -w engine -- --minutes 30 --findings 1
```

- The argument to the skill is `--minutes`. A long ask ("overnight", "an
  hour, and keep going past the first") raises `--findings` too: the hunt
  stops after the pod that brings the total to it.
- It carries on from where the last hunt stopped
  (`.scratch/random-hunt/state.json`), so no pod is played twice; `--from N`
  picks a pod.
- Count budgets by default, so **every finding replays move for move**. A game
  still reaching new turns at `--game-minutes` (12) is stopped and noted
  `slow` (not a finding: a big board on count budgets); to read that pod,
  rerun it with `--from N --game-minutes 40` (rare since the surveys play on the work clock).
  A `hang` is a game that sat on one turn for `--stall-minutes` (8).
- `RANDOM_DECK_SPICE=0.3` plays nearer precon card quality; the default 0.5
  reaches the long tail, which is where unseen cards are.

It prints each finding as it comes and writes them, with the command that
shows each one's turns, to `.scratch/random-hunt/<run>/findings.md`. Don't
poll it: wait for the background command to end.

## 2. What a finding is, and how much to trust it

| Finding | Screen | Usually |
|---|---|---|
| `error`, `hang` | any | **real**: an engine throw or a loop. Top priority; `bug-report`'s way of working applies. |
| `commander uncast` | idle | a seat cast nothing three turns running with its commander castable. Often real (a commander undervalued, a tax misread), sometimes a commander that is bad on that board. |
| `cards held` | idle | the same with other sorcery-speed cards. Real when the cards are plainly good there; noise when they are dead (an Aura with no creature, a wipe on its own board, a card whose text the board switches off). |
| `nobody out` | idle | the turn cap with four seats alive. A lead, not a fault: look for why nothing dies (no attacks into open boards, removal aimed at nothing, a lock). |
| `loss` | losses | a seat died with an out; about one in ten is a misplay. Read `bot-losses.mjs`'s header for each flag. |
| `wasted cast` | flags | a cast or activation that did nothing. A fizzle because an opponent responded is noise; one aimed at something already illegal, or that changed nothing, is real. |

A flag is a reason to read, never a verdict.

**When the screens flag nothing** (nine pods in a row by 2026-12-11), the
games still hold misplays the screens can't see: nobody died of them. Take
the last pod and ask for a second opinion, which lists the decisions a
deeper-thinking v2 would have made differently, a pass over a castable card
first:

```bash
npm run -s bot:second -w engine -- --decks "random:117,random:118,random:119,random:120" --max-turns 40
```

About one in four of its flags is worth reading (it shares the bots'
evaluation, and is sometimes the one that's wrong). And where a finding is
one card of a kind, the `bot-probe` skill asks the rest of the kind on built
boards, which has found more a minute than any hunt.

## 3. Read it

Run the finding's `read:` line (`bot:watch … --budget work --turns a-b`); widen the
turns by two either side if the cause isn't on screen. Then answer, in order:

1. **Is what the game did legal and right?** Read the cards involved
   (`npm run -s card:lookup -w engine -- "Name"`). A card doing something its
   Oracle text doesn't say is an engine or card fault, not a bot one, and
   matters more: a random deck is often the first time a card has been played
   beside the cards around it.
2. **What was the bot asked, and what did it compare?** `bot:watch`'s bracket
   after each move says how it was reached (a search and its simulations, v1's
   cast, a plan replayed). For a card never cast, find where it was dropped:
   `--snapshot-at <turn>` saves the board, and
   `npm run -s bot:replay -w engine -- --from <file> --until <turn+1>` plays
   it again with each decision's candidates. `docs/plans/bot-effect-knowledge.md`
   is the plan of record for how a bot picks.
3. **Would a decent player have done otherwise, on what that seat could
   see?** If not, it's noise: say so in one line and go back to step 1 with
   the time left.

Check before calling it new: `BACKLOG.md` "Bots" (detail in
`docs/bot-gaps.md`), `docs/backlog-notes.md`, `docs/bot-misplays.md`,
`COMPLETED.md`, `git log --grep`.

## 4. Record what's real

- **A bot misplay**: the `bot-misplay` skill's steps 3-6 (a training scenario
  in `engine/src/bot/scenarios.ts` that rebuilds the question, confirmed still
  wrong, an entry in `docs/bot-misplays.md`, a `BACKLOG.md` line under
  "Bots"). Name the pod and turn (`random:41-44 seed 1 t23`) and keep the
  deck: `npm run -s decks:random -w engine -- --write .scratch/random-decks
  --seeds 41-44`, since a seed deals a different deck once the pool changes.
- **An engine or card fault**: fix it with a test that fails without the fix
  (the `bug-report` skill), or a `BACKLOG.md` line under "Engine rules gaps"
  with its detail in `docs/engine-gaps.md` when the fix is a feature.
- **A fault in the hunt itself** (a screen flagging what isn't one, a deck
  that can't function): fix `engine/scripts/random-hunt.mjs` or
  `themed-decks.mjs`, so the next hunt doesn't stop on it.

## 5. Report

What was played (pods, minutes), each finding with its verdict in a line
(real / noise, and why), what was recorded or fixed and where, and what is
left to decide. If the time ran out with nothing, say so plainly, with how
many pods and games that was.

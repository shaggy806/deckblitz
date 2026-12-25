---
name: deploy
description: Deploy what's pushed to origin/main to the live site (deckblitz.net, the AWS Lightsail instance) — once CI has built it, pull, install CI's build and restart over SSH, then check the site from outside. Use when the user asks to deploy, ship to production, update the live site / server / deckblitz.net, or put a fix live.
---

# Deploy to the live site

The live site runs on an AWS Lightsail instance (user `ubuntu` at the `deckblitz` host in
this PC's `~/.ssh/config`, reached with this PC's key; the address itself stays out of this public repo). `DEPLOYMENT.md` is the runbook; this does
its "Updating the deployed code" from here. Deploying restarts the room server, which **ends
every game in progress**, so it only happens when the user asked for it this time.

## 0. Update notes

Every deploy says what it changes for players (the user, 2026-11-25): an entry in
`client/public/updates.json`, which the site shows at `/updates` and the "a new version is out"
notice links to. They go out with the build, so they are written **before** it is built.

- **What is going out**: `ssh -o BatchMode=yes deckblitz 'cd /opt/mtg-engine && git rev-parse HEAD'`
  is what's live; `git log --oneline <that>..origin/main` is the deploy.
- **Write the notes**: a new entry at the top of the list,
  `{ "date": "<today, YYYY-MM-DD>", "notes": ["…", "…"] }`. **A few short lines sum up the whole
  day** (the user, 2026-12-24, of a page grown to 486 sentences): three or four, never over six,
  each under 80 characters with no full stop. What changed on the site and in play comes first
  ("Bracket 1 decks can be blitzed now"), then new cards or decks in one line. Everything the bots
  do better is the one line "Bot improvements", every card or rules fix the one line "Bug fixes".
  A later deploy the same day **rewrites that day's lines** rather than adding to them. Leave
  out what no player sees (tooling, tests, docs, a refactor). If nothing in the deploy is visible
  to a player, add no entry.
- `npx vitest run updates` from `client/` (the file's own test: every entry kept, few and short
  lines, no hashes), commit it alone (`Site: update notes for <date>`) and push. Step 1 then waits for CI
  on that commit.
- **Usually they're already written** (the user, 2026-11-28): every push that changes something a
  player would notice carries its notes, at the top of the push day's entry (a new one if the
  newest is older), so a deploy needs no push of its own and no second wait for CI. So first read the newest entry against what is going out:
  if the day's lines cover every player-visible change, go straight to step 1. Write, commit and push
  only what's missing — a push made without notes, or another session's.

## 1. Something to deploy

```bash
cd "$(git rev-parse --show-toplevel)" && git fetch -q origin && git status -sb | head -1 && git log --oneline -1 origin/main
```

`deploy.sh` pulls `origin/main`, so the work must be **pushed** (and verified — the `ship`
skill). Unpushed commits on `main`: ship them first, or tell the user they won't go out.

**And CI must have built it.** Nothing compiles on the box: it installs the bundle CI publishes
for each green push to `main` (`deploy-<sha>.tar.gz` on the repo's `deploy` pre-release —
DEPLOYMENT.md, "Updating the deployed code"). Check it's there for `origin/main`'s commit:

```bash
sha=$(git rev-parse origin/main)
curl -s -o /dev/null -w "bundle: %{http_code}\n" -L "https://github.com/shaggy806/deckblitz/releases/download/deploy/deploy-$sha.tar.gz.sha256"
curl -s "https://api.github.com/repos/shaggy806/deckblitz/actions/runs?head_sha=$sha" | node -e 'const runs=JSON.parse(require("fs").readFileSync(0,"utf8")).workflow_runs ?? []; for (const w of ["CI","E2E"]) { const r=runs.find((x)=>x.name===w && x.event==="push"); console.log(r ? `${w}: ${r.status} ${r.conclusion ?? ""}` : `${w}: no run`) }'
```

`bundle: 200` is ready. Otherwise: CI `in_progress`/`queued` — wait for it (a background loop
re-checking every minute, up to 25 minutes) and say so; CI `completed failure` — there is no
bundle, so say what failed (the run's page, github.com/shaggy806/deckblitz/actions) and stop.

**And the whole Playwright suite should have passed.** Since 2026-11-14 a push to `main` runs
all of it on GitHub (`test:e2e:full`, the tutorials and the larger screens included), in the E2E
workflow beside CI, about 7 minutes (10 when a part lands on a slow runner): ten jobs side by
side, a fifth of the suite each by running time, for dev-rooms on the main thread and on a worker
(eight parts by test count took 14-16, till 2026-11-18). E2E
`completed success` is that. `in_progress`/`queued`: wait for it as for CI. `completed failure`:
open the run (github.com/shaggy806/deckblitz/actions) and see what failed; a failure stops the
deploy unless it's a load timeout that passes when re-run alone (`gh run rerun <id> --failed`).
Only with no E2E run for the commit at all, run `npm run test:e2e:full -w client` here first
(about 18 minutes; build `engine`, `protocol` and `server` first).

## 2. Reach the box, and see who's playing

```bash
ssh -o BatchMode=yes -o ConnectTimeout=8 deckblitz 'sudo -n true 2>/dev/null && echo "sudo: ok" || echo "sudo: NEEDS PASSWORD"; curl -s localhost:4010/status | sed -n 2,12p; cd /opt/mtg-engine && git status --short | head -5; git log --oneline -1'
```

- **Timed out**: `curl -s -o /dev/null -w "%{http_code}\n" https://deckblitz.net/` (530 =
  Cloudflare can't reach the tunnel). If the SSH firewall rule is limited to the home IP, the
  home IP may have changed. Otherwise the instance is stopped or hung: tell the user to check
  it in the Lightsail console (or reboot it there), and stop.
- **A human seat** in a `playing` room: say who and ask before restarting — bot-only rooms can
  go. Read the room table's SEATS column, not the `seats` line: that counts only humans online,
  and a name with a `*` is a player disconnected mid-game (a dropped connection, a reload) whose
  game a restart would end all the same. Any name but `bot` or `open` is a human.
- **`sudo: NEEDS PASSWORD`**: Lightsail's `ubuntu` user has passwordless sudo out of the box,
  so something on the box changed it. `deploy.sh` needs sudo for `systemctl`, and you may not
  type a password. Give the user the command to run themselves (`ssh -t deckblitz 'cd
  /opt/mtg-engine && ./deploy.sh'`), then go to step 4.
- **Uncommitted changes** in `/opt/mtg-engine`: `git pull --ff-only` would refuse or carry
  them along. Show them to the user; don't discard them.

## 3. Deploy

```bash
ssh -o BatchMode=yes deckblitz 'cd /opt/mtg-engine && ./deploy.sh' > "$TEMP/mtg-deploy.log" 2>&1; r=$?; tail -25 "$TEMP/mtg-deploy.log"; exit $r
```

Run it in the background (`run_in_background: true`, `timeout: 600000`): a download, `npm ci`
and a restart, a minute or two; the game socket is down only for the restart. It changes nothing
until the bundle has been downloaded and checked, so "No build of … on the deploy release" or a
checksum failure leaves the old build serving. A failure in `npm ci` leaves the old build's files
in place but its packages changed: read the log's tail and say which step failed. To undo a
deploy that went out: `ssh deckblitz 'cd /opt/mtg-engine && ./deploy.sh --rollback'`.

## 4. Check it from outside

```bash
ssh -o BatchMode=yes deckblitz 'systemctl is-active mtg-server; cd /opt/mtg-engine && git log --oneline -1; curl -s localhost:4010/status | sed -n 2,5p'
node "$(git rev-parse --show-toplevel)/.claude/skills/deploy/check-live.mjs"
```

- The box's `git log` matches `origin/main`, the service is `active`, `/status` shows a fresh
  uptime.
- `check-live.mjs` (exit 0): the page answers 200, and `wss://ws.deckblitz.net` opens through
  the tunnel with **compression on** (board frames are ~500 KB of JSON late in a game; without
  it a slow connection makes the bots crawl).
- Anything UI-visible in the deploy: open https://deckblitz.net/ in the browser pane and look.
  A tab left open across the deploy offers a reload — that's expected.

## 5. Report

Two or three lines: the commit now live, how long the build took, what the checks showed, and
whether any game was ended by the restart.

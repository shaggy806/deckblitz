# server/ — the authoritative room host

Node + `ws`, ESM + NodeNext (relative imports need `.js`). One process runs many rooms; each
owns exactly one real `Game` and pushes every connected seat its own `viewFor(seat)`.

**Full per-file detail: `docs/architecture/server.md`.** Read a file's entry before changing
that file.

## Rules that aren't obvious from any one file

- **Two lifecycle stages.** A `PendingRoom` (`pending-room.ts`: seat claims and decks, no
  `Game`) is promoted into a `Room` (`room.ts`) once every seat is claimed or bot-filled,
  because `Game.create` deals at once and a seat's deck arrives with its claim. The table is
  sized (2–4) in the pending stage only.
- **Bots live in `Room.settle()`**, not in `Game`'s controllers, so mixed bot/human tables
  compose. `settle()` stops at each bot action and publishes a numbered **frame**, then
  releases the move once every acking client reports finishing its animations (with timeouts
  as backstops). Tests and scripts use `RoomOptions.pacing: "immediate"` and fake timers.
- **A seat answers for whoever `answeringPlayer` says** (rule 723): `dispatch`, `actionsFor`, the bots
  and auto-pass all go through it, never `action.player === seat`.
- **A room writes to its game only through `Room.act`**, one `RoomInput` at a time (an engine
  action, a concession, the orders-own-triggers setting): never call
  `game.dispatch`, `game.concede` or a setter on the game anywhere else in `room.ts`. It is what
  lets a room be one **copy** of a game other devices hold too (`RoomOptions.copy`,
  `docs/plans/replicated-rooms.md`): a copy plays only the seats it answers for, sends what it
  does and takes everyone else's inputs through `receive`. Anything new a room does to the game
  for a seat (an automatic answer, a setting the engine reads) must be an input made by the copy
  that answers for that seat, and one input, not a run of them that hands the move away
  halfway. `npm run copies:fuzz -w server` plays games on several copies at once and fails where
  they stop holding the same game.
- **In a copy, only a move made in turn is applied when it is made** (an action of the one
  player the game waits on; the copy undoes it if another input took its place). Anything a
  player may do while it isn't their move — a concession, a setting the engine reads, an
  opening-hand decision — is sent and applied only when the order hands it back (`Room.act`),
  so a new input of that kind must go the same way, and what it does where it lands must come
  out the same on every copy: no clock, no randomness of its own (a concession's owed answers
  are v1's for that reason). `npm run tables:fuzz -w server` plays tables with every message
  racing.
- **A take-back is an input too** (the house rule, `RoomSettings.takeBacks`; the engine's
  `take-back.ts`): `{ kind: "take-back", player, turn }`, made out of turn, which puts the state
  the engine returns in the game's place (`Room.putGame`, what `replaceGame` does without
  settling). The turn starts it goes back to are in `GameState`, marked by `applyInput`
  before the first input of each turn, so every copy keeps the same ones: don't keep a snapshot
  for it anywhere else.
- **`broadcast` is never called from a message handler.** A room publishes its own frames
  (`room.publish()` → `onUpdate`).
- **The host** (`host.ts`) is whoever created the room. Only they may add or remove seats and
  bots, set bot decks and speed, start the game, and deal a rematch once it's over
  (`requireHost` in `room-service.ts`). A rematch is a new `Room` under the same code
  (`RoomManager.rematch`), its frames carrying the next `game` number.
- **A new `Room` under an old code inherits what was set in the old one** (`Room.inheritFrom`: a
  rematch, a lesson's retry, a table's copy dealt again). A page sends a setting once and takes the
  room to keep it, so one a `Room` holds outside the game goes in there, or it is lost with the page
  still showing it on; and in a solo game's save (`SavedLocalRoom`), or a reload loses it.
- **A seat is its token's, and a connection sits in one place** (2026-12-10). A connection is
  in one room (`RoomService.bind` walks it out of the last one, as its closing would) and in one
  seat (`claimSeat` and `takeSeat` take it out of any other): a seat left "online" by a
  connection that had moved on keeps its room from ever being reaped. A seat a person claimed
  stays their token's through a start as through a rematch: gone as the game is dealt, they get
  a stand-in bot until they are back (`Room.standInFor`), never an open seat for whoever opens
  the link next. A page in a room with no seat that isn't watching (a **bystander**: at a full
  table, or between its join and its seat) is still sent the waiting room's changes and told of
  the start, and in a game under way is sent the seats again whenever one changes
  (`tellBystanders`). A handler that seats a connection goes through `satDown`. **A seat changes
  tokens one way only** (the user, 2026-12-10): `Room.takeOverSeat`, and `table-join`'s `take` at
  a table, give a person's seat of a game under way to another device while no connection is in
  it, asked on that device's player's own confirm and never by a page itself. Never while its
  player is connected, and never in a waiting room. The token it was held by is remembered, so
  the device that comes back with it is told where its seat went.
- **Rooms can run on worker threads** (`--shards N`, default 0 = on the main thread;
  `docs/plans/room-shards.md`; production sets `SHARDS` explicitly in its unit, `DEPLOYMENT.md`,
  and both modes must behave the same — the loopback suite and the e2e matrix check it). Then main keeps sockets, routes and HTTP and **imports no engine**:
  `index.ts`, `transport.ts`, `worker-host.ts`, `room-host.ts`, `shard-protocol.ts`,
  `room-code.ts`, `status-server.ts`, `import-route.ts`, `post-route.ts`, `problem-reports.ts`, `load-monitor.ts` and `admission.ts` import values only
  from Node, `ws` and each other (`test/main-imports.test.ts`); everything a room does is
  shard-side, behind `RoomService`. Keep per-connection state in the service, never a module.
- **Only a create is ever refused** for load (`admission.ts`: `--max-rooms-per-shard`,
  `--max-rooms-per-ip`), and both hosts ask it the same way, so `--shards 0` keeps the same caps.
  A room is weighed by its bots (`roomWeight`: a game 0.2 and each bot 0.2, so a table of people
  is a fifth of an all-bot room), told to main in each `RoomEvent`'s `bots`. A lobby counts as the
  heaviest game it can still become, every seat no person holds as a bot: joins, added seats and
  bots, starts, rematches and tutorial steps never meet a limit.
- **A table is a game the server doesn't hold** (`tables.ts`, main-side;
  `docs/plans/replicated-rooms.md`): the players' devices each run a copy (`table-copy.ts`), and
  main keeps the recipe, the order of their inputs, who is connected and whose device runs the
  bots. A lobby starts as one only when every connection in it said `table-capable` on one build
  (a page does by default, once it has been in a waiting room and its worker has the card pool;
  `?tables=0` turns it off for a tab), otherwise as
  a `Room` as ever; a start is held a few seconds for a page that said it is nearly there
  (`table-capable`'s `soon`, `RoomService.startGame`). The page's worker runs the copy through `local-host.ts` (`LocalRoomHost.table`),
  so what a copy's room tells its connections (frames, `isHost`, who is online, a `notice`) is
  what a player sees. The host's copy runs the bots and also passes the empty windows of a
  person whose device is gone (`TableCopy.away`), never a choice of theirs; a person gone as a game is dealt (a rematch) gets a stand-in bot on every copy until their device is back (`Room.standInFor`), and the table says who (`table-start`'s `standIns`), so a copy dealt again mid-game has it too. The copies send a
  fingerprint of the game every 32 inputs (`table-digest`); one that isn't the host's is dealt
  the host's state, and so is any device that comes to a table under way (`table-start`'s
  `state`), so whatever a copy holds beyond `GameState` must not matter to the game. Nothing in `tables.ts` may import the engine
  or check an input against a game: it takes an in-turn input only where the device made it (the
  log ending at `after`, its last `mine` entries that device's) and an out-of-turn one
  (`after: null`) anywhere. `table-input` is not rate-limited, and both hosts must route a
  table's messages the same way.
- **The room code runs in a browser too** (solo games, `docs/plans/local-rooms.md`): the rooms, lobbies,
  bots, builder and lessons import values only from `engine/local` and each other — no Node built-in,
  no `ws`, no `engine` barrel, no Node-side module (`test/room-core-imports.test.ts`). The card registry
  (`cardRegistry()`), capture (`captureLogs`) and the decision histogram (`botDecisions()`) come in from
  the hosts.
- **The wire protocol lives in the `protocol/` workspace**, imported as types by both server
  and client. Change it there, never restate it here.
- **A room keeps a record of its game** where its host set a sink (`recordGamesTo`; `game-record.ts`,
  `game-store.ts`): the deal and every input the game took, noted in `Room.act` after `applyInput`. So
  the "only through `Room.act`" rule has a second reason: anything written to the game outside an
  input is missing from the record, which then no longer plays again to the same game. A room and a
  replay (`replayRecord`) do an input by the same function, `applyInput` in `game-record.ts`.
- **Security-relevant:** printings are accepted only as a bare Scryfall card id
  (`assertPrintingsAreSafe`, since they become `<img src>` in every seat's browser). The
  `/status` endpoint runs on a **separate loopback-only port** (4010) on purpose: the game port
  is public through the Cloudflare tunnel. Captures (`--capture`) hold whole hidden state, and the
  scenario builder (`--builder`, `builder.ts`) lets a client put any card anywhere, so both are
  dev-only: the production service starts with neither. A **tutorial room** (`tutorial-session.ts`)
  is on every server, so a client names a lesson by id only, never a board, and its `state`
  carries the lesson's progress (`TutorialInfo`), never the spec.

## Where things are

`room.ts`, `pending-room.ts`, `room-manager.ts`, `room-service.ts` (the message handlers and
`broadcast`, per connection by `ConnId`), `room-copies.ts` (several copies of one room in one
process, wired through an in-memory order: the check that copies agree, for the tests and
`scripts/copies-fuzz.mjs`, nothing a server runs), `tables.ts` (games on their players' devices:
the order, the log, the host, on main), `table-copy.ts` (the copy a device runs of one, and its
undo) and `table-fuzz.ts` (the two together with every message racing: the tests' and
`scripts/tables-fuzz.mjs`'s, nothing a server runs), `transport.ts` (sockets, rate limit, compression),
`room-host.ts` / `in-process-host.ts` / `ws-server.ts` (the seam between them), `worker-host.ts` /
`shard.ts` / `shard-worker.ts` / `shard-protocol.ts` (rooms on worker threads; tests drive them
in-thread through `loopback-channel.ts`), `room-code.ts`, `host.ts`, `decks.ts` (fallback
seat decks from the engine's `SAMPLE_DECKS`), `import-deck.ts` (`POST /import-deck`'s job,
`runImportJob`, whose HTTP side with a 1 MB body cap is `import-route.ts`; streamed NDJSON; an unimplemented card is read from the engine's Oracle snapshot via `card-data.ts`,
else looked up on Scryfall in batches), `oracle-tags.ts` (the card replacer's generated tag index),
`capture.ts`, `builder.ts` (the scenario builder: a board built from data, rebuilt into a new
frozen `Room` under the same code on every edit), `scripted-bot.ts` (an opponent that plays a
script by card name, v1 answering the rest; dev-rooms' bots too), `tutorial-session.ts` and
`tutorials/` (tutorial rooms: lessons as data, goals checked on every frame), `status.ts` (rooms' summaries) and `status-server.ts` (the
loopback status page, with `load-monitor.ts`'s event-loop numbers). Tests in
`src/test/`.

## Commands

(From the repo root with `-w server`.)

- `test`, `typecheck`, `build`, `start` (the real server on `ws://localhost:4000`; `-- --shards N`
  for rooms on N worker threads), `dev`. `test/worker-smoke.test.ts` runs real workers on
  `dist/` and skips itself when `dist/` is older than `src/`: build before trusting a pass.
- `dev-rooms`: a room server preloaded with the boards in `scripts/dev-scenarios.mjs`, plus a
  loopback command port on 4099 (`-- --shards N` or `DEV_ROOMS_SHARDS=N` runs its rooms on worker
  threads, the boards and ops from `scripts/dev-rooms-shard.mjs` in each). Use it to check a client change against a known position (the
  `dev-up` skill starts it). Room codes and command-port ops are in
  `docs/architecture/server.md`. `-- --kept games/<day>/<file>@<inputs>` (or `DEV_KEPT_GAME`, 2026-11-25) also serves a **kept game at one of its moments** as room `KEPTG`: the record's first `<inputs>` inputs replayed on this build (`replayRecord`), its first seat a person's and the others the room's own bots, for looking at a reported position in the real client (a friend's unlit exile button was settled this way: his game, his turn, on the current build).
- `gen:oracle-tags`: regenerates the tag index (takes most of an hour; run it in the background).

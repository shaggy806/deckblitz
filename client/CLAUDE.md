# client/ — the React web client

Vite + React 19 + TypeScript, ESM + bundler mode (relative imports include `.ts`/`.tsx`). A
**networked** client: each device is one seat on a `server` room over WebSocket. The page never
owns a `Game` or runs a controller loop; its room worker does, for a solo game and for this
tab's copy of a multiplayer game played on its players' own devices (a **table**: the default
wherever solo games run in the browser, `?tables=0` to turn it off; `src/local/`,
`docs/plans/replicated-rooms.md`), and the page talks to that room in the same messages it
sends the server.

**Full per-file detail: `docs/architecture/client.md`.** Read a file's entry before changing
that file. The board-overhaul record is `BOARD_REDESIGN_PLAN.md`.

## Rules that aren't obvious from any one file

- **Import the engine as `engine/client`, never `engine`** — except the local room worker
  (`src/local/room-worker.ts`, solo games in the browser), which runs a game with `engine/local` and
  the server's room code, bundled with `engineLocalPlugin` (`vite.config.ts`). The barrel pulls in every card
  module. Card definitions come only through `cards/cardData.ts`: a single card's shard by name,
  or the whole pool (`loadCardPool`/`cardPool()`) for the library and deck builder, which are
  lazy chunks. **The whole pool is the card catalog** (engine `cards/catalog.ts`): cards with
  their behaviour cut away — fields, texts and what the deck rules read. Code over `cardPool()`
  must not read an ability's effect or targets (there are none), and asks `tokensMadeBy` for a
  card's tokens. The game page holds no card definitions: everything it plays comes in the
  server's views.
- **Four pages branch on path in `main.tsx`**: `/library`, `/deck-builder`, `/about`, and
  everything else → `App` (the game). The network-free pages never open the WebSocket. A dev
  build also has `/prompt-gallery` (`dev/PromptGallery.tsx`, the prompt review's screen), kept
  out of production by `import.meta.env.DEV`.
- **Draw from `usePlayback`'s `shown` view, never `game.view`.** They differ while an animation
  runs. Frames play one at a time (`game/usePlayback.ts`), and `Table` remounts per frame shown,
  so state that must survive a frame lives in `GameScreen`. Name what's on that board with
  `Table`'s `nameOf` (`ui/shownName.ts`: what its tile says); `game.nameOf` is the card's true
  name off the newest view, for the History.
- **`seat` on the table can be someone else's.** A seat making another player's decisions (rule
  723) has `Table` drawn as `view.perspective`, so everything it does is theirs; only `GameScreen`
  and what it hands down as its own use `game.seat`.
- **A page's seat is what the server says, and its token is the tab's** (2026-12-10). The seat
  comes from `room-joined`'s `seat`, never from the page's own last claim: back from a dropped
  connection it asks for its seat again with the name and deck it had (`askForSeat` in
  `net/useNetworkGame.ts`). The token lives in the tab (`sessionStorage`); the browser also keeps
  each tab's seat (`net/seatStore.ts`, `localStorage`) so a room's link opened again after a closed
  tab gets the seat back, and only one nobody is connected to. A kept token is never sent as the
  tab's own before the server has given it that seat (a table gets them as `spares`, not as
  `clientToken`): sent as its own, it takes the seat from the tab that is playing it. A seat
  held by another token is asked for only by `takeOverSeat`, with a token minted for it, on the
  player's confirm of the seat board's "Take this seat" (a game under way, a seat nobody is
  connected to): the page never sends it by itself.
- **`setState` updaters must stay pure.** Measure layout that changes what's drawn in a
  `useLayoutEffect` or a callback ref, never a plain `useEffect`.
- **`data-tour="…"` attributes are the tutorials' contract** (`tutorial/anchors.ts` lists them):
  a tour points at a control through it, never through a class name, and
  `e2e/site-tour.spec.ts` (in `test:e2e:full`) fails when one goes missing. Keep the attribute when you restyle or
  move a control it's on.
- **A touch device has its own behaviour, and a mouse's page never changes for it** (the user,
  2026-11-23). Gate anything for a finger on `ui/touch.ts` (`useTouch()`, or
  `:root[data-touch]` in CSS), never on the window's width; size what a finger hits by
  `--touch-k`, since a phone may show the whole page shrunk. A tap is a hover and a click at
  once: nothing may act on the tap that opens or reads it.
- **Art URLs go through `ui/art.ts`'s `resolveArtUrl`** (host-checked against
  `ALLOWED_ART_HOSTS`), and into CSS through `cssUrl()`, always.

## Standing UI rules

- **No fixed px.** Sizing is `clamp()`/`vw`/`vh`, derived from `--card-w` for anything
  card-sized.
- **`--card-w` is width-derived; cap it against height where height is the real constraint**
  (`--card-w-max` is the ceiling; quadrants are `container-type: size`, which also makes them
  the containing block for `position: fixed`, so popovers portal to `<body>`).
- **Everything a board tile marks is said in words on its hover card** (the user, 2026-12-31): the
  top row and the tapped pose by `hoverBadge` (`ui/tileBadge.ts`), the rest by `ui/boardNotes.ts`.
  A label's size is one of `.mini-tile`'s own (`--label`, `--pill`, …), and none stands over the P/T.
- **What a decision picks from the board is picked on the board**, never from a row of name
  buttons. Every decision but the mulligan asks in the bottom-right `.decision-banner`.
- **Mana symbols always go through `<Symbols text={…} />`.**
- **Equal columns need `minmax(0, 1fr)`, not `1fr`.**
- **A child that names its own width inside a padded box will escape that padding.** Let the
  box own the width.
- **Verify every UI change live in the browser, in both a 2-player and a 3–4 player room, and at
  a short (~768px tall) viewport.** The Playwright smoke suite (`npm run test:e2e -w client`)
  only catches a page that no longer loads, not a layout that got worse. Touch work is checked
  in Playwright with a device's touch emulated (`e2e/touch-hand.spec.ts`: a tablet, and a phone
  showing the desktop page shrunk), and at the desktop sizes again to show they didn't move.

The full text of each rule, with the bug that prompted it, is in `docs/architecture/client.md`.

## Commands

(From the repo root with `-w client`.) `dev` (needs a room server on `ws://<host>:4000`: use the
`dev-up` skill), `build`, `lint` (oxlint), `test` (vitest unit tests, `src/**/*.test.ts`), `test:e2e` (the quick set, about 11 minutes: no tutorials or site tour, 1366x768 only; build `engine`, `protocol` and `server`
first), `test:e2e:full` (everything, about 18 minutes; GitHub runs it on every push to `main` and daily, the quick set on a pull request).

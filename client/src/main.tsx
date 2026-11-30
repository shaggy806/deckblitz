import { StrictMode, Suspense, lazy } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AboutPage } from './legal/AboutPage.tsx'
import { UpdatesPage } from './legal/UpdatesPage.tsx'
import { loadCardPool } from './cards/cardData.ts'
import { PoolLoadBoundary, PoolLoading } from './cards/PoolLoading.tsx'
import { clickButtons } from './game/sound.ts'
import { CoachLayer } from './tutorial/CoachLayer.tsx'
import { NewVersionNotice } from './ui/NewVersionNotice.tsx'
import type { PageId } from './tutorial/types.ts'
import { trackPage } from './usage.ts'

/**
 * A page that works over the whole card pool, loaded with it. The library
 * and the deck builder search, sort and validate over every card, so the
 * page's own code and every card shard are fetched together, and the page
 * renders once both are in. That's what lets them read `cardPool()`
 * directly. Neither page, nor the pool, is part of the game's own download.
 */
function withCardPool(load: () => Promise<ComponentType>) {
  return lazy(async () => {
    const [page] = await Promise.all([load(), loadCardPool()])
    return { default: page }
  })
}

const LibraryPage = withCardPool(() =>
  import('./library/LibraryPage.tsx').then((m) => m.LibraryPage),
)
const DeckBuilderPage = withCardPool(() =>
  import('./deck-builder/DeckBuilderPage.tsx').then((m) => m.DeckBuilderPage),
)
// The prompt gallery: saved decisions drawn on the game screen, for
// `e2e/prompt-render.mjs` to read. A dev build's alone: in a production build
// this is `null` and the import is dropped.
const PromptGallery = import.meta.env.DEV
  ? lazy(() => import('./dev/PromptGallery.tsx').then((m) => ({ default: m.PromptGallery })))
  : null

// The tutorials' coach marks go inside the Suspense with the page, so a tour
// carried over from another page picks up once the page is there, not over
// the pool's loading bar.
const poolPage = (page: ReactNode, coachPage: PageId) => (
  <PoolLoadBoundary>
    <Suspense fallback={<PoolLoading />}>
      {page}
      <CoachLayer page={coachPage} />
    </Suspense>
  </PoolLoadBoundary>
)

// The public card library, the deck builder and the About page are separate,
// network-free pages (no room/seat/WebSocket at all) -- branching here, before
// `<App/>` is chosen, means `useNetworkGame`'s eager WebSocket connection
// (see `client/src/net/useNetworkGame.ts`) never opens for these routes.
const path = window.location.pathname
const page = path.startsWith('/library')
  ? poolPage(<LibraryPage />, 'library')
  : path.startsWith('/deck-builder')
    ? poolPage(<DeckBuilderPage />, 'deck-builder')
    : path.startsWith('/about')
      ? <AboutPage />
      : path.startsWith('/updates')
        ? <UpdatesPage />
        : PromptGallery !== null && path.startsWith('/prompt-gallery')
          ? <Suspense fallback={null}><PromptGallery /></Suspense>
          : <App />

// Every button on every page clicks.
clickButtons()

// The operator's usage report hears of this page load, and of any error the
// page throws from here on (`usage.ts`).
trackPage()

// The game's own pages say a new version is out where there's no board to
// cover (`App`); the others say it here.
const inApp = !['/library', '/deck-builder', '/about', '/updates'].some((prefix) => path.startsWith(prefix))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {page}
    {inApp ? null : <NewVersionNotice />}
  </StrictMode>,
)

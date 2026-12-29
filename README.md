# Free Adult Videos — Eporner API v2 discovery interface

Named after the GitHub repository `steve7-7/free-adult-videos-` (display name drops the trailing hyphen).

> Domain note: the site is served at `https://freevideos.hyper.co.ke` (matches `CNAME`). Sitemap URLs, canonical/`og:url` values, and `BASE` in `scripts/generate-seo.mjs` all use that domain — keep them in sync if the domain ever changes. (The legacy `afterdark-saved` localStorage fallback in the saved-listings code is unrelated to URLs and only preserves existing saves.)

React + Vite SPA for watch, performer and saved routes, with standalone HTML catalogue pages using the supplied Eporner API v2 OpenAPI description. The React home view has been removed; `/homepage.html` is the canonical discovery page.

## Features
- 18+ confirmation interstitial (basic front-end notice only; not legally sufficient age assurance)
- Searchable catalogue, sorting, category browse and pagination
- Listing detail route (`/watch/{11-character-id}/`) using `GET /video/id/`, with legacy hash-link redirects
- Embedded player using the API's `embed` URL
- Performer directory using `GET /pornstars/`
- Save/unsave listings with browser-local storage
- Reusable video carousels on the home feed, catalogue sort pages, generated category/watch pages, related listings, and saved listings
- Responsive dark layout, loading and error states

## Run

Use Node.js `^22.22.2`, `^24.15.0`, or `>=26.0.0`; Node 20 is not compatible with the locked test dependencies.

```bash
npm install
npm run dev
```
Build and preview:
```bash
npm run build
npm run preview
```

## GitHub Pages deployment

GitHub Pages must use **GitHub Actions** as its build source; it cannot run this Vite project directly from the repository root. In **Settings → Pages**, set **Build and deployment → Source** to **GitHub Actions**. The included `.github/workflows/pages.yml` installs dependencies, runs the tests, builds `dist/`, and deploys it after changes reach `main`. It can also be started manually from **Actions → Deploy to GitHub Pages → Run workflow**.

The build copies `CNAME` into `dist/`, preserving the custom domain `freevideos.hyper.co.ke`.

## Static pages
Standalone pages live in `src/pages/`: `homepage.html` provides the canonical video-discovery page powered by `public/homepage.js` and `public/homepage.css`, `categories.html` provides a searchable category directory with build-time links and live provider refresh, while `profile.html` provides a performer directory and `?performer=<id-or-name>` detail view powered by `public/profile.js`, alongside the info/legal pages (`about.html`, `contact.html`, `privacy.html`, `report.html`, `terms.html`) and one page per catalogue sort (`recently-added.html`, `most-popular.html`, `top-rated.html`, `trending-this-week.html`, `trending-this-month.html`, `longest.html`, `shortest.html`). Each sort page loads that sort's videos live from the provider API (24 per page, with a “Load more” button appending further pages in the same sort until the catalogue is exhausted) into a grid of cards mirroring the homepage `VideoCard` (thumbnail with HD/duration badges and hover play overlay, title, views/rating meta, and a save button sharing the app's browser-local saved list) whose cards link to `/watch/<id>/`, and also links into the live catalogue at `/homepage.html?sort=<value>` (e.g. `trending-this-week.html` → `?sort=top-weekly`). They are wired up in `vite.config.js` (`staticPagesPlugin`):

- share `public/pages.css` for the site's typography, panels, cards and responsive font sizes; it imports the shared carousel styles from `public/video-marquee.css`,
- sort pages also load `public/marquee.js` for a featured-video carousel above their existing live grid, using the same sort order and catalogue data,
- served in dev/preview at `/<name>.html` (clean `/<name>` works too),
- copied to `dist/` on every `vite build`, before `scripts/generate-seo.mjs` enhances the homepage/category/profile regions and writes the sitemap at the `freevideos.hyper.co.ke` domain (every canonical standalone HTML page is listed; the generated `404.html` error page and compatibility aliases are excluded),
- linked from the app footer and from each other's nav. SPA-internal clicks deliberately skip them (full page load), so they also work without JavaScript.

Edit the `.html` files directly to change them; keep each page's `<link rel="canonical">` pointing at its own `/<name>.html` URL (`src/pages.test.js` checks this). Placeholder contact/legal details in these templates still need replacing before launch.

## Search indexing

`npm run build` generates `dist/homepage.html` as the canonical static home page. It contains prerendered home content, standalone CSS, and the vanilla-JS catalogue controller rather than the React app bundle; legacy `/`, `/index.html#/` and other home entry points redirect to it and are excluded from the sitemap. A `/homepage/` compatibility alias serves the same document, while `/homepage.html` remains the only canonical/sitemap URL. The sitemap also includes every other standalone HTML page (including `/categories.html`), `/performers.html`, and every generated category/watch page. The `/performers.html` output contains prerendered directory content as well as the live app bundle, so it is useful both to crawlers and to visitors. The old `/performers/` route remains an alias with the same canonical and is excluded from the sitemap. The personal `/saved/` route and `404.html` are deliberately `noindex,follow` and are excluded from the sitemap; `robots.txt` leaves them crawlable so search engines can read that directive.

The catalogue API is fetched during the SEO build. If it is unavailable, the generator uses its offline category fallbacks and writes empty home/performer lists rather than failing the deploy; rerun the build with API access to include the full live category, watch, home, and performer data in the sitemap.

## API methods used
- `GET /video/search/`
- `GET /categories/`
- `GET /video/id/`
- `GET /pornstars/`

The API documentation states that requests are keyless GET requests. Browser calls may still fail if the provider's CORS policy blocks your domain. If that happens, route requests through a server-side proxy such as a Vercel Function; do not expose private server credentials in browser code.

## Before public launch
- The age prompt is not robust age verification. Implement age assurance that complies with the laws in every target jurisdiction.
- Review the provider's API terms, content licensing, privacy obligations, takedown/reporting process, hosting policies and payment-provider rules.
- Only link to lawful content involving consenting adults. Never host, link to, or promote underage, non-consensual, exploitative or otherwise illegal material.
- The saved-listings feature stores metadata in the current browser's local storage; it is not a cross-device account feature.

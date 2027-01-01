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

## Security headers (HSTS)

HSTS is a response header, so it is set by the host rather than by anything in `dist/`. GitHub Pages serves custom domains over HTTPS and answers with a `Strict-Transport-Security` header, so no repository change is needed for this deployment — confirm the live value with:

```bash
curl -sI https://freevideos.hyper.co.ke/homepage.html | grep -i strict-transport-security
```

If the site is ever moved to a host that does not set it, add the header there instead of here: a `vercel.json` `headers` entry (Vercel) or a `_headers` file with `/*` + `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` (Netlify, Cloudflare Pages). Only send `includeSubDomains`/`preload` once every host on the domain is served over HTTPS.

## Static pages
Standalone pages live in `src/pages/`: `homepage.html` provides the canonical video-discovery page powered by `public/homepage.js` and `public/homepage.css`, `categories.html` provides a searchable category directory with build-time links and live provider refresh, while `profile.html` provides a performer directory and `?performer=<id-or-name>` detail view powered by `public/profile.js`, alongside the info/legal pages (`about.html`, `contact.html`, `privacy.html`, `report.html`, `terms.html`) and one page per catalogue sort (`recently-added.html`, `most-popular.html`, `top-rated.html`, `trending-this-week.html`, `trending-this-month.html`, `longest.html`, `shortest.html`). Each sort page loads that sort's videos live from the provider API (24 per page, with a “Load more” button appending further pages in the same sort until the catalogue is exhausted) into a grid of cards mirroring the homepage `VideoCard` (thumbnail with HD/duration badges and hover play overlay, title, views/rating meta, and a save button sharing the app's browser-local saved list) whose cards link to `/watch/<id>/`, and also links into the live catalogue at `/homepage.html?sort=<value>` (e.g. `trending-this-week.html` → `?sort=top-weekly`). They are wired up in `vite.config.js` (`staticPagesPlugin`):

- share `public/pages.css` for the site's typography, panels, cards and responsive font sizes; it imports the shared carousel styles from `public/video-marquee.css`,
- the production build minifies the copied public JS/CSS, inlines that local carousel import into `dist/pages.css`, and bundles the canonical homepage’s three stylesheets into `dist/homepage-bundle.css`, reducing its critical CSS chain to one request while leaving source files readable in development,
- the homepage reserves category, keyword, carousel, and results space to avoid load-time layout shifts; every category feed is available in a horizontal snap region with queued loading, and the 24 loading skeletons match the real card dimensions,
- sort pages also load `public/marquee.js` for a featured-video carousel above their existing live grid, using the same sort order and catalogue data,
- served in dev/preview at `/<name>.html` (clean `/<name>` works for the standalone pages, except `/homepage` and `/homepage/`, which redirect to the canonical `/homepage.html` instead of serving a duplicate),
- copied to `dist/` on every `vite build`, before `scripts/generate-seo.mjs` enhances the homepage/category/profile regions and writes the sitemap at the `freevideos.hyper.co.ke` domain (every canonical standalone HTML page is listed; the generated `404.html` error page and compatibility aliases are excluded),
- linked from the app footer and from each other's nav. SPA-internal clicks deliberately skip them (full page load), so they also work without JavaScript.

Edit the `.html` files directly to change them; keep each page's `<link rel="canonical">` pointing at its own `/<name>.html` URL (`src/pages.test.js` checks this). All standalone templates use the homepage topbar and `/react-home.css`; `public/site-header.js` handles the mobile menu and saved-count refresh on non-homepage pages, while generated pages reuse the same header markup. Secondary legal/contact links remain available in page footers. Placeholder contact/legal details in these templates still need replacing before launch.

## Search indexing

`npm run build` generates `dist/homepage.html` as the canonical static home page. It contains prerendered home content, standalone CSS, and the vanilla-JS catalogue controller rather than the React app bundle. The root SPA shell is an alternate entry point, not a second indexable home page: it has no canonical tag, is `noindex,follow`, and redirects `/`, `/index.html`, `/homepage`, and `/homepage/` to `/homepage.html` while preserving legacy watch/performer/saved hashes. The sitemap lists only the canonical home URL. GitHub Pages cannot emit an HTTP 301 from this static build, so the build writes `dist/homepage/index.html` as a small crawlable meta-refresh/JavaScript redirect for `/homepage` and `/homepage/`; it does not publish a duplicate home document. The preview middleware uses a real 302 for those two paths and preserves query strings. For a definitive permanent redirect in production, configure a 301 at the hosting/CDN layer when available. The `/performers.html` output contains prerendered directory content as well as the live app bundle, so it is useful both to crawlers and to visitors. The generated `/performers/` directory and its duplicate `index.html` are no longer written; `/performers.html` remains the canonical and sitemap directory URL. The personal `/saved/` route and `404.html` are deliberately `noindex,follow` and are excluded from the sitemap; `robots.txt` leaves them crawlable so search engines can read that directive. The root shell's no-JavaScript home fallback is removed from those generated route documents.

`public/llms.txt` is served at `/llms.txt` and copied verbatim to `dist/`. It is a plain-text orientation file for LLM crawlers and agents: site summary, the canonical URL of every page family, the catalogue sort pages with their `?sort=` values, the provider API endpoints used, and the sitemap/`robots.txt` locations. Keep its URLs in sync with `BASE` in `scripts/generate-seo.mjs` if the domain changes.

The catalogue API is fetched during the SEO build. If it is unavailable, the generator uses its offline category fallbacks and writes empty home/performer lists rather than failing the deploy; rerun the build with API access to include the full live category, watch, home, and performer data in the sitemap.

## Agentic Resource Discovery (ARD)

`public/.well-known/ard.json` is the Agentic Resource Discovery manifest: a top-level `entries` array where each entry carries an `identifier` (`urn:air:freevideos.hyper.co.ke:…`), a `displayName`, an IANA `type`, exactly one of `url`/`data`, and 2–5 `representativeQueries`. It lists the resources the static deployment actually serves — `llms.txt`, `sitemap.xml`, the homepage discovery interface, the category directory and the performer directory — each with an absolute HTTPS URL on the site's own domain.

An identical copy is published at `public/.well-known/ai-catalog.json` (the predecessor path), and every HTML document advertises both with `<link rel="ard" href="/.well-known/ard.json">` and `<link rel="ai-catalog" href="/.well-known/ai-catalog.json">`, so v0.91 consumers that read `ard.json` and v1.0 consumers that read `ai-catalog.json` both resolve it. `src/ard.test.js` pins the two files as byte-identical, validates the entry shapes, and checks the link relations are present in every page.

The serverless catalogue proxy (`api/catalogue.js`, served at `/api/catalogue`) is deliberately **not** listed: on this GitHub Pages deployment that path is not routed, and a discovery manifest must only name URLs that answer.

## Head tags, favicon and social preview

Every HTML document carries one `<h1>` naming its own topic, a favicon, an Apple touch icon and a social preview image. The assets live in `public/` and are copied verbatim to `dist/`:

- `favicon.svg` — vector mark, referenced as `rel="icon" type="image/svg+xml"`.
- `favicon-32.png` — the 32×32 raster, referenced as `rel="icon" sizes="32x32"`.
- `favicon-192.png` — 192×192 for Android/PWA contexts.
- `apple-touch-icon.png` — 180×180, referenced as `rel="apple-touch-icon"`.
- `og-image.png` — 1200×630 social card, referenced by `og:image` and `twitter:image` (with `og:image:width`, `og:image:height`, `og:image:alt`).

The tags are written directly in `src/pages/*.html` and in `index.html`. `scripts/generate-seo.mjs` emits the generated watch/performer/404/saved pages from `dist/index.html` and the generated category pages from its own `shell()` template; both paths now emit the same favicon links and the same `og:image` block (the `shell()` template uses a listing thumbnail as `og:image` when one is known, otherwise the shared 1200×630 card). When adding a new standalone page, copy the `favicon` + `og:image` block from an existing page and set its own `og:title`/`og:description`/`og:url`.

## Media playback and captions

The catalogue player is the provider's embed, rendered as `<iframe src={video.embed} title={video.title}>` in `src/App.jsx` and as a static `<iframe>` in the generated `/watch/<id>/` pages (`scripts/generate-seo.mjs`). There are **no HTML5 `<video>` elements** anywhere in the site, so there is no media element to attach a `<track kind="captions">` to, and `src/ard.test.js` asserts that stays true. Caption availability for a listing is therefore whatever the provider's embed supplies; if the player is ever replaced with a direct media file, that element must ship with a captions track.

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

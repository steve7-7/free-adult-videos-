// Build-time SEO generator.
// Fetches the live category list, prerenders real static HTML:
//   /category/<slug>/  — top listings per category (unique metadata, JSON-LD ItemList)
//   /category/         — index hub linking every category
//   /categories.html   — standalone category directory with build-time links
//   /watch/<id>/       — detail page per unique listing (OG tags, JSON-LD VideoObject)
//   /homepage.html     — canonical standalone home page with live vanilla-JS refresh
//   /performers.html   — canonical prerendered public directory + live SPA bundle
//   /profile.html      — standalone performer directory + ?performer= detail view
//   /saved/            — noindex SPA shell for the personal browser-local page
// Plus a fresh sitemap.xml (homepage.html + every other standalone HTML page,
// including /categories.html + /performers.html + categories + watch pages)
// and robots.txt. /saved/ is intentionally excluded:
// it is a personal, browser-local page and must stay out of the index.
// Also writes dist/404.html (the SPA shell with a noindex robots directive, so
// error responses are never indexed while deep links still boot the app).
// Usage: node scripts/generate-seo.mjs   (runs after `vite build`)

import { mkdir, readdir, readFile, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const PAGES_DIR = path.join(ROOT, "src", "pages");
const BASE = "https://freevideos.hyper.co.ke"; // Site domain (matches CNAME); used for sitemap, canonical and robots.txt URLs.
const HOME_PATH = "/homepage.html";
const HOME_URL = `${BASE}${HOME_PATH}`;
const PERFORMERS_PATH = "/performers.html";
const PERFORMERS_URL = `${BASE}${PERFORMERS_PATH}`;
const PROFILE_PATH = "/profile.html";
const API = "https://www.eporner.com/api/v2";

const performerProfileHref = (performer) =>
  `${PROFILE_PATH}?performer=${encodeURIComponent(String(performer.id ?? performer.name ?? ""))}`;

// Excluded from generated crawlable pages (age-ambiguous term, even though 18+ only).
const EXCLUDE_SLUGS = new Set(["teens", "teen"]);
// Offline-safe keyword hubs used only when the provider category endpoint is unavailable.
// These are search topics, not a claim that the API returned verified categories.
const FALLBACK_CATEGORIES = [
  { id: "fallback-popular", slug: "popular", name: "Popular" },
  { id: "fallback-trending", slug: "trending", name: "Trending" },
  { id: "fallback-recent", slug: "recently-added", name: "Recently Added" },
  { id: "fallback-rated", slug: "top-rated", name: "Top Rated" },
];

const esc = (s = "") =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// JSON safe to embed inside <script type="application/ld+json">
const ld = (obj) => JSON.stringify(obj).replace(/</g, "\\u003c");

const compact = (n = 0) =>
  Intl.NumberFormat("en", { notation: Number(n) >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(Number(n) || 0);

const isoDuration = (sec = 0) => {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return `PT${Math.floor(s / 3600) ? `${Math.floor(s / 3600)}H` : ""}${Math.floor((s % 3600) / 60)}M${s % 60}S`;
};

async function api(pathname, params = {}) {
  const qs = new URLSearchParams({ format: "json", ...params });
  const res = await fetch(`${API}${pathname}?${qs}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`API ${pathname} -> HTTP ${res.status}`);
  return res.json();
}

const marqueePlaceholder = ({ videos, query, order }) => {
  const data = Array.isArray(videos)
    ? `<script type="application/json" data-marquee-data>${ld(videos)}</script>`
    : "";
  return `<div class="video-marquee" data-video-marquee data-query="${esc(query)}" data-order="${esc(order)}" hidden>${data}</div>`;
};

const shell = ({ title, description, canonical, image, body, marqueeVideos = null, marqueeQuery = "all", marqueeOrder = "most-popular" }) => {
  const marquee = Array.isArray(marqueeVideos)
    ? marqueePlaceholder({ videos: marqueeVideos, query: marqueeQuery, order: marqueeOrder })
    : "";
  const content = body.includes("</main>")
    ? body.replace("</main>", `${marquee}\n</main>`)
    : `${body}${marquee}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="rating" content="adult">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta name="theme-color" content="#111016">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="video.other">
<meta property="og:site_name" content="Free Adult Videos">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
${image ? `<meta property="og:image" content="${esc(image)}">` : ""}
<meta name="twitter:card" content="summary_large_image">
<style>
:root{color-scheme:dark;--bg:#111016;--panel:#1a1820;--line:#34303a;--text:#f4eff5;--muted:#aaa3b0;--accent:#ef4b75}
*{box-sizing:border-box;margin:0}
body{background:var(--bg);color:var(--text);font:15px/1.7 Inter,system-ui,sans-serif;padding:0 18px}
a{color:#f28aa4;text-decoration:none}
header.site,footer.site,main.wrap{width:min(1200px,100%);margin:0 auto}
header.site{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:20px 0;border-bottom:1px solid var(--line);flex-wrap:wrap}
.brand{font-weight:800;letter-spacing:.06em;color:#fff}.brand span{color:var(--accent)}
nav.crumbs a{color:var(--muted);font-size:13px}
main.wrap{padding:28px 0 56px}
.eyebrow{font-size:11px;letter-spacing:.18em;font-weight:700;color:var(--accent);text-transform:uppercase}
h1{font-size:clamp(24px,4vw,38px);letter-spacing:-.02em;margin:8px 0 6px}
.sub{color:var(--muted);max-width:680px;margin-bottom:22px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:18px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:12px;overflow:hidden;color:var(--text)}
.card img{width:100%;aspect-ratio:16/9;object-fit:cover;background:#0c0b10;display:block}
.card .body{padding:10px 12px 12px}
.card h2{font-size:13px;font-weight:600;line-height:1.4;height:2.8em;overflow:hidden}
.card small{color:var(--muted);font-size:11px;display:block;margin-top:6px}
.card:hover{border-color:#4a4050}
.pill{display:inline-block;font-size:10px;border:1px solid var(--line);border-radius:999px;padding:2px 8px;color:var(--muted)}
.notice{border:1px solid #513044;background:#241b23;color:#f3c6d2;border-radius:10px;padding:12px 14px;font-size:12px;margin:18px 0}
.cat-index{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}
.cat-index a{border:1px solid var(--line);border-radius:999px;padding:8px 14px;color:#e8dce4;font-size:13px}
.cat-index a:hover{border-color:var(--accent);color:#fff}
.player-frame{width:100%;aspect-ratio:16/9;background:#050507;border:1px solid var(--line);border-radius:12px;overflow:hidden;margin:14px 0}
.player-frame iframe{width:100%;height:100%;border:0}
.meta-row{display:flex;gap:16px;flex-wrap:wrap;color:var(--muted);font-size:13px;margin:10px 0 4px}
.kw{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}
.kw a{display:inline-block;padding:6px 9px;background:#211e27;border:1px solid var(--line);border-radius:6px;color:#c9c3ce;font-size:11px}
.kw a:hover{border-color:var(--accent);color:#fff}
a.pill{cursor:pointer;transition:border-color .15s ease,color .15s ease}
a.pill:hover{border-color:var(--accent);color:#fff}
footer.site{border-top:1px solid var(--line);padding:18px 0 30px;color:var(--muted);font-size:12px;display:flex;gap:18px;flex-wrap:wrap}
</style>
<link rel="stylesheet" href="/pages.css">
<script src="/marquee.js" defer></script>
</head>
<body class="static-page">
<header class="site">
  <a class="brand" href="${HOME_PATH}">FREE<span> ADULT VIDEOS</span></a>
  <nav class="crumbs"><a href="${HOME_PATH}">Discover</a> · <a href="/category/">All categories</a></nav>
</header>
${content}
<footer class="site">
  <span>Free Adult Videos · 18+ adults only</span>
  <a href="/about.html">About</a><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a><a href="/contact.html">Contact</a><a href="/report.html">Report content</a>
</footer>
</body>
</html>`;
};

const videoCard = (v) => {
  const thumb = v.default_thumb?.src || "";
  return `<a class="card" href="/watch/${esc(v.id)}/">
  ${thumb ? `<img src="${esc(thumb)}" alt="${esc(v.title || "")}" loading="lazy">` : `<div class="body">No thumbnail</div>`}
  <div class="body"><h2>${esc(v.title || "Untitled")}</h2><small>${compact(v.views)} views · <span class="pill">${esc(v.length_min || "—")}</span></small></div>
</a>`;
};

const watchUrl = (id) => `${BASE}/watch/${id}/`;

const homeIcon = (name) => `<svg class="icon" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
const safeHttpUrl = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") return "";
  try {
    const url = new URL(String(value), BASE);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
};

const sanitizeHomeVideo = (video) => {
  if (!video || typeof video !== "object" || !video.default_thumb || typeof video.default_thumb !== "object") return video;
  return { ...video, default_thumb: { ...video.default_thumb, src: safeHttpUrl(video.default_thumb.src) } };
};

// The standalone homepage uses the same card structure as public/homepage.js.
// Keeping a server-rendered version here makes the initial HTML useful to
// crawlers and to visitors whose browser cannot refresh the provider API.
const homeVideoCard = (video) => {
  const id = String(video.id || "");
  const title = String(video.title || "Untitled listing");
  const thumb = safeHttpUrl(video.default_thumb?.src);
  const quality = video.quality?.hd
    ? `<span class="quality-badge">${Number(video.quality.fps) >= 60 ? "HD · 60 FPS" : "HD"}</span>`
    : "";
  return `<article class="video-card" data-video-id="${esc(id)}">
<a class="video-open" href="/watch/${encodeURIComponent(id)}/" aria-label="Open details for ${esc(title)}">
<div class="thumb-wrap">
${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy" decoding="async">` : `<div class="thumb-placeholder">${homeIcon("play")}</div>`}
${quality}<span class="duration">${esc(video.length_min || "—")}</span><span class="play-overlay" aria-hidden="true">${homeIcon("play")}</span>
</div>
<div class="video-info"><h3 title="${esc(title)}">${esc(title)}</h3><div class="video-meta"><span>${homeIcon("eye")} ${compact(video.views)} views</span><span>${homeIcon("star")} ${esc(video.rate || "—")}</span></div></div>
</a>
<button class="save-btn" type="button" aria-label="Save ${esc(title)}" aria-pressed="false">${homeIcon("heart")}</button>
</article>`;
};

const homeCategoryHref = (name, sort = "latest") => {
  const params = new URLSearchParams({ q: String(name) });
  if (sort && sort !== "latest") params.set("sort", sort);
  return `${HOME_PATH}?${params.toString()}`;
};

const homeCategoryLink = (category, picker = false) => {
  const name = String(category.name || "").trim().replace(/^#/, "");
  const slug = String(category.slug || "").trim();
  if (!name || !slug) return "";
  const rawCount = category.count
    ?? (Array.isArray(category.videos) ? category.videos.length : category.videos)
    ?? category.video_count
    ?? category.videos_count
    ?? category.total_videos
    ?? category.total_count
    ?? category.total
    ?? 0;
  const count = Number(rawCount) || 0;
  const label = `<span class="category-label"><span class="category-letter" aria-hidden="true">${esc(name.charAt(0).toUpperCase() || "?")}</span><span class="category-item-name">#${esc(name)}</span></span>`;
  const countLabel = count > 0
    ? `<span class="${picker ? "category-picker-count" : "category-count"}">${compact(count)}</span>`
    : "";
  const className = picker ? "category-picker-chip" : "category-item category-card";
  return `<a class="${className}" href="${esc(homeCategoryHref(name))}" data-category="${esc(name)}" data-category-slug="${esc(slug)}" aria-label="Browse ${esc(name)}">${label}${countLabel}</a>`;
};

const replaceMarkedContent = (html, startMarker, endMarker, content) => {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker, start + startMarker.length);
  if (start < 0 || end < 0) throw new Error(`Missing marked content: ${startMarker}`);
  return `${html.slice(0, start + startMarker.length)}\n${content}\n${html.slice(end)}`;
};

// Enhance the Vite-copied standalone template in place. All content markers
// remain in the output, so running this function repeatedly is idempotent.
const enhanceHomepageHtml = (source, { categories = [], videos = [], totalPages = 1, totalCount = 0 }) => {
  const homeCategories = categories.filter((category) => category && category.slug && category.name);
  const safeVideos = videos.map(sanitizeHomeVideo);
  const quickCategoryLinks = homeCategories.slice(0, 12).map((category) => homeCategoryLink(category)).join("\n")
    || FALLBACK_CATEGORIES.map((category) => homeCategoryLink(category)).join("\n");
  const pickerCategoryLinks = homeCategories.map((category) => homeCategoryLink(category, true)).join("\n")
    || FALLBACK_CATEGORIES.map((category) => homeCategoryLink(category, true)).join("\n");
  const homeCards = safeVideos.map(homeVideoCard).join("\n")
    || `<p class="video-status">No listings are available right now. <a href="/recently-added.html">Browse the recently added catalogue</a>.</p>`;
  const homeData = {
    videos: safeVideos,
    categories: homeCategories.length ? homeCategories : FALLBACK_CATEGORIES,
    query: "all",
    sort: "latest",
    duration: "all",
    page: 1,
    totalPages,
    totalCount,
  };

  let html = replaceMarkedContent(source, "<!-- home-quick-categories -->", "<!-- /home-quick-categories -->", quickCategoryLinks);
  html = replaceMarkedContent(html, "<!-- home-picker-categories -->", "<!-- /home-picker-categories -->", pickerCategoryLinks);
  html = replaceMarkedContent(html, "<!-- home-videos -->", "<!-- /home-videos -->", homeCards);
  html = replaceMarkedContent(
    html,
    "<!-- home-marquee -->",
    "<!-- /home-marquee -->",
    marqueePlaceholder({ videos: safeVideos, query: "all", order: "latest" }),
  );
  const dataPattern = /(<script type="application\/json" data-homepage-data>)[\s\S]*?(<\/script>)/;
  if (!dataPattern.test(html)) throw new Error("Missing homepage data marker");
  return html.replace(dataPattern, (_, start, end) => `${start}${ld(homeData)}${end}`);
};

// Build a route-specific version of the Vite SPA shell. The app bundle stays in
// the page so the live route still works, while the initial HTML contains the
// metadata and (for public routes) content crawlers need before JavaScript runs.
async function spaRouteHtml({ title, description, canonical = null, robots = "index,follow,max-image-preview:large", body = "", jsonLd = null }) {
  let html = await readFile(path.join(DIST, "index.html"), "utf8");
  const replace = (pattern, replacement) => {
    html = html.replace(pattern, () => replacement);
  };
  replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
  replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/, `<meta name="description" content="${esc(description)}" />`);
  replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/, `<meta name="robots" content="${esc(robots)}" />`);
  replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${esc(title)}" />`);
  replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${esc(description)}" />`);
  replace(/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/, `<meta name="twitter:title" content="${esc(title)}" />`);
  replace(/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/, `<meta name="twitter:description" content="${esc(description)}" />`);
  if (canonical) {
    const canonicalTag = `<link rel="canonical" href="${esc(canonical)}" />`;
    if (/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/.test(html)) {
      replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/, canonicalTag);
    } else {
      replace(/<\/head>/, `${canonicalTag}\n</head>`);
    }
    replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/, `<meta property="og:url" content="${esc(canonical)}" />`);
  } else {
    replace(/\s*<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/, "");
    replace(/\s*<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/, "");
  }
  const structuredData = jsonLd
    ? `<script type="application/ld+json">${ld(jsonLd)}</script>`
    : "";
  replace(/<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/, structuredData);
  if (body) replace(/<div id="root"><\/div>/, `<div id="root">${body}</div>`);
  return html;
}

async function mapConcurrent(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  }));
  return out;
}

async function main() {
  console.log("SEO: fetching categories…");

  // Write the non-indexable SPA fallbacks before any API work. GitHub Pages
  // uses 404.html for unknown paths; /saved gets its own shell so its noindex
  // directive is present even before the React app executes.
  const notFoundHtml = await spaRouteHtml({
    title: `Page not found — Free Adult Videos`,
    description: "The requested page could not be found on Free Adult Videos.",
    robots: "noindex,follow",
    body: `<main class="detail-empty"><h1>Page not found</h1><p>The requested page could not be found.</p><a class="back-link" href="${HOME_PATH}">Back to discover</a></main>`,
  });
  await writeFile(path.join(DIST, "404.html"), notFoundHtml);
  const savedHtml = await spaRouteHtml({
    title: "Saved | Free Adult Videos",
    description: "Your saved listings, stored locally in this browser.",
    canonical: `${BASE}/saved/`,
    robots: "noindex,follow",
    body: `<main class="directory-page"><div class="section-heading"><div><span class="eyebrow">YOUR LIBRARY</span><h1>Saved listings</h1><p class="subtle">Saved locally in this browser on this device.</p></div></div></main>`,
  });
  await mkdir(path.join(DIST, "saved"), { recursive: true });
  await writeFile(path.join(DIST, "saved", "index.html"), savedHtml);
  console.log("SEO: wrote noindex /saved and /404.html fallbacks");

  let categories;
  let providerAvailable = true;
  try {
    const catData = await api("/categories/");
    categories = (catData.categories || []).filter(
      (c) => c && c.slug && !EXCLUDE_SLUGS.has(String(c.slug).toLowerCase())
    );
  } catch (err) {
    providerAvailable = false;
    categories = FALLBACK_CATEGORIES;
    console.warn(`SEO: category API unavailable (${err.message}); using ${categories.length} offline keyword hubs and skipping live listing fetches.`);
  }
  console.log(`SEO: ${categories.length} categories (excluded: ${[...EXCLUDE_SLUGS].join(", ")})`);

  const catDir = path.join(DIST, "category");
  const watchDir = path.join(DIST, "watch");
  await rm(catDir, { recursive: true, force: true });
  await rm(watchDir, { recursive: true, force: true });
  await mkdir(catDir, { recursive: true });
  await mkdir(watchDir, { recursive: true });

  // 1) fetch top listings per category, dedup globally
  const videoIndex = new Map(); // id -> { video, cats: Set<slug> }
  const catNames = new Map(categories.map((c) => [c.slug, c.name])); // slug -> display name
  const byCategory = new Map(); // slug -> videos[]

  // Fetch the canonical home page's initial catalogue cards as well. They are
  // included in the prerendered homepage.html and their watch pages are added
  // to the same index used by the other generated pages.
  let homeVideos = [];
  let homeTotalPages = 1;
  let homeTotalCount = 0;
  if (providerAvailable) {
    try {
      const d = await api("/video/search/", {
        query: "all", page: "1", per_page: "24", order: "latest",
        thumbsize: "big", thumbs: "default", fields: "categories",
      });
      const seenHomeIds = new Set();
      homeVideos = (d.videos || []).filter((v) => {
        if (!v?.id || !/^[A-Za-z0-9]{11}$/.test(v.id) || seenHomeIds.has(v.id)) return false;
        seenHomeIds.add(v.id);
        return true;
      }).map(sanitizeHomeVideo);
      homeTotalPages = Math.max(1, Number(d.total_pages) || 1);
      homeTotalCount = Number(d.total_count) || homeVideos.length;
      for (const v of homeVideos) {
        if (!videoIndex.has(v.id)) videoIndex.set(v.id, { video: v, cats: new Set() });
      }
    } catch (err) {
      console.warn(`SEO: homepage listing fetch failed: ${err.message}`);
    }
  }

  await mapConcurrent(categories, 4, async (cat) => {
    let videos = [];
    if (!providerAvailable) {
      byCategory.set(cat.slug, videos);
      return;
    }
    try {
      const d = await api("/video/search/", {
        query: cat.name, page: "1", per_page: "12",
        order: "most-popular", thumbsize: "big", thumbs: "default", fields: "categories",
      });
      videos = (d.videos || []).filter((v) => v && v.id && /^[A-Za-z0-9]{11}$/.test(v.id));
    } catch (err) {
      console.warn(`SEO: listing fetch failed for ${cat.slug}: ${err.message}`);
    }
    byCategory.set(cat.slug, videos);
    for (const v of videos) {
      if (!videoIndex.has(v.id)) videoIndex.set(v.id, { video: v, cats: new Set() });
      videoIndex.get(v.id).cats.add(cat.slug);
    }
    console.log(`SEO: fetched ${videos.length} listings for ${cat.slug}`);
  });
  console.log(`SEO: ${videoIndex.size} unique videos to prerender`);

  // 2) prerender /watch/<id>/ detail pages
  let watchWritten = 0;
  await mapConcurrent([...videoIndex.values()], 8, async ({ video: v, cats }) => {
    const canonical = watchUrl(v.id);
    const title = `${v.title || "Untitled"} — Free Adult Videos`;
    const kw = String(v.keywords || "").split(",").map((s) => s.trim()).filter(Boolean);
    const description = `${v.title || "Listing"}. ${compact(v.views)} views${v.length_min ? ` · ${v.length_min}` : ""}. Adults only, 18+.`.slice(0, 190);
    const uploadDate = String(v.added || "").slice(0, 10) || undefined;
    const catLinks = [...cats].map((s) => `<a class="pill" href="/category/${esc(s)}/">${esc(s)}</a>`).join(" ");
    const videoLd = {
      "@context": "https://schema.org",
      "@type": "VideoObject",
      name: v.title || "Untitled",
      description,
      thumbnailUrl: v.default_thumb?.src ? [v.default_thumb.src] : undefined,
      uploadDate,
      duration: v.length_sec ? isoDuration(v.length_sec) : undefined,
      embedUrl: v.embed,
      url: canonical,
      ...(v.views ? { interactionStats: { "@type": "InteractionCounter", interactionType: { "@type": "WatchAction" }, userInteractionCount: Number(v.views) } } : {}),
    };
    const marqueeVideos = [v, ...[...videoIndex.values()].map((entry) => entry.video).filter((item) => item.id !== v.id)].slice(0, 12);
    const html = shell({
      title, description, canonical,
      image: v.default_thumb?.src,
      marqueeVideos,
      marqueeQuery: (Array.isArray(v.categories) ? v.categories[0]?.name : v.categories?.name) || "all",
      body: `<main class="wrap">
<p><a href="${HOME_PATH}">← Back to discover</a></p>
${v.embed ? `<div class="player-frame"><iframe src="${esc(v.embed)}" title="${esc(v.title || "Video player")}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" loading="lazy"></iframe></div>` : ""}
<h1>${esc(v.title || "Untitled")}</h1>
<div class="meta-row">
  <span>${compact(v.views)} views</span>
  <span>Rated ${esc(v.rate || "—")} / 5</span>
  <span>${esc(v.length_min || "—")}</span>
  ${uploadDate ? `<span>Added ${esc(uploadDate)}</span>` : ""}
</div>
<div class="notice">18+ adults only. Listing, thumbnail and player supplied by a third-party provider. Concerns? <a href="/report.html">Report content</a>.</div>
<div class="kw">${kw.slice(0, 12).map((k) => `<a rel="nofollow" href="${HOME_PATH}?q=${encodeURIComponent(k)}">${esc(k)}</a>`).join("")}</div>
<h2 style="margin:22px 0 8px;font-size:15px">Appears in</h2>
<div class="meta-row">${catLinks || '<span class="pill">catalogue</span>'}</div>
<p style="margin-top:18px"><a href="${esc(v.url || "#")}" rel="noreferrer nofollow">Open source listing ↗</a></p>
<script type="application/ld+json">${ld(videoLd)}</script>
</main>`,
    });
    const dir = path.join(watchDir, v.id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "index.html"), html);
    watchWritten += 1;
  });
  console.log(`SEO: wrote ${watchWritten} /watch/<id>/ pages`);

  // 3) prerender /category/<slug>/ pages (linking to /watch/<id>/)
  const generated = [];
  for (const cat of categories) {
    const videos = byCategory.get(cat.slug) || [];
    const canonical = `${BASE}/category/${cat.slug}/`;
    const title = `${cat.name} Videos — Free Adult Videos`;
    const description = `Keyword-matched “${cat.name}” listings on Free Adult Videos: the provider's most-watched results for that tag, not a verified category feed. 18+.`;
    const itemList = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: `${cat.name} videos`,
      url: canonical,
      numberOfItems: videos.length,
      itemListElement: videos.map((v, i) => ({
        "@type": "ListItem", position: i + 1, url: watchUrl(v.id), name: v.title || "Untitled",
      })),
    };
    const html = shell({
      title, description, canonical,
      marqueeVideos: videos,
      marqueeQuery: cat.name,
      marqueeOrder: "most-popular",
      body: `<main class="wrap">
<span class="eyebrow">Keyword-matched hub</span>
<h1>${esc(cat.name)} listings</h1>
<p class="sub">Free Adult Videos' data provider exposes no true category feed. This page shows the ${videos.length} most-watched listings whose titles or tags match the keyword “${esc(cat.name)}”, ranked by provider popularity at build time — not a curated or verified ${esc(cat.name)} selection.</p>
<div class="notice">18+ adults only. Third-party metadata and thumbnails; listings may be mismatched, mislabeled or low quality. For concerns use the <a href="/report.html">report page</a>. <a href="${HOME_PATH}">Search the full catalogue →</a></div>
<div class="grid">${videos.map(videoCard).join("\n") || "<p>No listings available right now.</p>"}</div>
<script type="application/ld+json">${ld(itemList)}</script>
</main>`,
    });
    const dir = path.join(catDir, cat.slug);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "index.html"), html);
    generated.push({ slug: cat.slug, name: cat.name });
  }

  // 4) /category/ index hub and the standalone /categories.html directory.
  // The standalone page is copied from src/pages by the Vite build. Replace
  // its marked grid with build-time links so crawlers see categories even
  // before the page's live-refresh script runs.
  generated.sort((a, b) => a.name.localeCompare(b.name));
  const categoryCards = generated.map((g) => `<a class="category-card" href="/category/${esc(g.slug)}/"><h2>${esc(g.name)}</h2><p>Browse ${esc(g.name)} listings</p></a>`).join("\n");
  try {
    const categoriesPagePath = path.join(DIST, "categories.html");
    const categoriesPage = await readFile(categoriesPagePath, "utf8");
    const updated = categoriesPage.replace(
      /(<!-- category-grid-content -->)[\s\S]*?(<!-- \/category-grid-content -->)/,
      (_, start, end) => `${start}\n${categoryCards}\n${end}`,
    );
    if (updated === categoriesPage && !categoriesPage.includes(categoryCards)) {
      console.warn("SEO: categories.html grid markers were not found; leaving the source fallback intact.");
    }
    await writeFile(categoriesPagePath, updated);
    console.log(`SEO: wrote standalone /categories.html (${generated.length} category links)`);
  } catch (err) {
    console.warn(`SEO: could not update categories.html: ${err.message}`);
  }

  const indexHtml = shell({
    title: "All Categories — Free Adult Videos",
    description: "Browse every keyword-matched hub on Free Adult Videos, A–Z. These are most-popular keyword matches from a third-party provider, not verified category feeds. 18+.",
    canonical: `${BASE}/category/`,
    marqueeVideos: [...videoIndex.values()].map((entry) => entry.video),
    marqueeQuery: "all",
    body: `<main class="wrap">
<span class="eyebrow">Index</span>
<h1>All hubs</h1>
<p class="sub">Every keyword-matched hub, A–Z. Keyword matches — not verified categories. Adults only.</p>
<div class="cat-index">${generated.map((g) => `<a href="/category/${esc(g.slug)}/">${esc(g.name)}</a>`).join("\n")}</div>
</main>`,
  });
  await writeFile(path.join(catDir, "index.html"), indexHtml);

  // 5) /homepage.html — enhance the standalone HTML template copied by Vite.
  // Do not replace it with the React shell: this page intentionally uses
  // public/homepage.css and public/homepage.js instead of the SPA bundle.
  const homeCategories = categories.filter((c) => c && c.slug && c.name);
  try {
    const homepagePath = path.join(DIST, "homepage.html");
    const homepageSource = await readFile(homepagePath, "utf8");
    const homepageHtml = enhanceHomepageHtml(homepageSource, {
      categories: homeCategories,
      videos: homeVideos,
      totalPages: homeTotalPages,
      totalCount: homeTotalCount,
    });
    await writeFile(homepagePath, homepageHtml);
    // GitHub Pages can serve the same standalone document at /homepage/ too;
    // the canonical metadata and sitemap still use only /homepage.html.
    const homeAliasDir = path.join(DIST, "homepage");
    await mkdir(homeAliasDir, { recursive: true });
    await writeFile(path.join(homeAliasDir, "index.html"), homepageHtml);
    console.log(`SEO: enhanced standalone /homepage.html (${homeVideos.length} home listings, ${homeCategories.length} categories)`);
  } catch (err) {
    console.warn(`SEO: could not enhance homepage.html: ${err.message}; leaving the copied standalone template intact.`);
  }

  // 6) /performers.html — prerender the first public directory page into the
  // SPA shell. The app bundle remains in the HTML, so browsers get the live,
  // paginated directory while crawlers get real content and metadata without
  // having to execute JavaScript.
  let performers = [];
  if (providerAvailable) {
    try {
      const d = await api("/pornstars/", { page: "1", per_page: "36" });
      performers = (d.pornstars || []).filter((p) => p && p.name);
    } catch (err) {
      console.warn(`SEO: performer fetch failed: ${err.message}`);
    }
  }
  const performersCanonical = PERFORMERS_URL;
  const performersDescription = "Browse the public performer index on Free Adult Videos, with listing and photo counts from the provider's catalogue. 18+ adults only.";
  const performersLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Performers",
    url: performersCanonical,
    numberOfItems: performers.length,
    itemListElement: performers.map((p, i) => ({
      "@type": "ListItem", position: i + 1, url: `${BASE}${performerProfileHref(p)}`, name: p.name,
    })),
  };
  const performersBody = `<main class="directory-page">
<div class="section-heading"><div><span class="eyebrow">DIRECTORY</span><h1>Performers</h1><p class="subtle">Browse the public performer index returned by the provider's API. Adults only, 18+.</p></div></div>
<div class="performer-grid">${performers.map((p) => `<a class="performer-card" href="${esc(performerProfileHref(p))}"><strong>${esc(p.name)}</strong><small>${compact(p.videos)} listings · ${compact(p.photos)} photos</small></a>`).join("\n") || "<p>No performers available right now.</p>"}</div>
<p><a href="${PROFILE_PATH}">Performer profiles</a> · <a href="${HOME_PATH}">Back to discover</a></p>
</main>`;
  const performersHtml = await spaRouteHtml({
    title: "Performers — Free Adult Videos",
    description: performersDescription,
    canonical: performersCanonical,
    body: performersBody,
    jsonLd: performersLd,
  });
  await writeFile(path.join(DIST, "performers.html"), performersHtml);
  // Keep the previous directory URL as a compatibility alias. Both files use
  // the same canonical, and only performers.html is included in the sitemap.
  await mkdir(path.join(DIST, "performers"), { recursive: true });
  await writeFile(path.join(DIST, "performers", "index.html"), performersHtml);
  console.log(`SEO: wrote canonical /performers.html (${performers.length} performers)`);

  // Add the same performer links to the standalone profile directory. The
  // profile.js page refreshes this build-time list and opens individual details
  // from ?performer=<id-or-name> without requiring a separate HTML file.
  const profileCards = performers.map((p) => `<a class="profile-card" href="${esc(performerProfileHref(p))}"><strong>${esc(p.name)}</strong><small>${compact(p.videos)} listings · ${compact(p.photos)} photos</small></a>`).join("\n") || "<p>No performers available right now.</p>";
  try {
    const profilePagePath = path.join(DIST, "profile.html");
    const profilePage = await readFile(profilePagePath, "utf8");
    const updatedProfilePage = profilePage.replace(
      /(<!-- profile-list-content -->)[\s\S]*?(<!-- \/profile-list-content -->)/,
      (_, start, end) => `${start}\n${profileCards}\n${end}`,
    );
    if (updatedProfilePage === profilePage && !profilePage.includes(profileCards)) {
      console.warn("SEO: profile.html list markers were not found; leaving the source fallback intact.");
    }
    await writeFile(profilePagePath, updatedProfilePage);
    console.log(`SEO: wrote standalone /profile.html (${performers.length} profile links)`);
  } catch (err) {
    console.warn(`SEO: could not update profile.html: ${err.message}`);
  }

  // 7) sitemap.xml — canonical homepage.html + every other standalone HTML
  // page (including /categories.html) + /performers.html + category hubs +
  // watch pages. The legacy / and /performers/ aliases, /saved/, and the error
  // page are absent from the sitemap.
  const today = new Date().toISOString().slice(0, 10);
  const standalonePages = (await readdir(PAGES_DIR))
    .filter((file) => file.endsWith(".html") && file !== "homepage.html")
    .sort()
    .map((file) => `/${file}`);
  const staticPages = [HOME_PATH, ...standalonePages, "/category/"];
  const urls = [
    ...staticPages.map((p) => ({ loc: `${BASE}${p}`, priority: p === HOME_PATH ? "1.0" : "0.5", freq: "monthly" })),
    { loc: performersCanonical, priority: "0.7", freq: "weekly" },
    ...generated.map((g) => ({ loc: `${BASE}/category/${g.slug}/`, priority: "0.7", freq: "weekly" })),
    ...[...videoIndex.keys()].map((id) => ({ loc: watchUrl(id), priority: "0.6", freq: "monthly" })),
  ];
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${esc(u.loc)}</loc><lastmod>${today}</lastmod><changefreq>${u.freq}</changefreq><priority>${u.priority}</priority></url>`)
    .join("\n")}\n</urlset>\n`;
  await writeFile(path.join(DIST, "sitemap.xml"), sitemap);

  // 8) robots.txt — allow crawlers to read the noindex /saved directive. Do
  // not disallow it here: a blocked crawler cannot see that directive.
  await writeFile(path.join(DIST, "robots.txt"),
    `User-agent: *\nAllow: /\nSitemap: ${BASE}/sitemap.xml\n`);

  console.log(`SEO: done — ${generated.length} category pages, ${watchWritten} watch pages, /performers.html, sitemap.xml (${urls.length} URLs) and robots.txt written to dist/`);
}

// Export the pure prerender helpers for regression tests without starting the
// network generator when this module is imported.
export { enhanceHomepageHtml, replaceMarkedContent };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`SEO: generator failed (build kept): ${err.message}`);
    process.exitCode = 0; // don't fail the whole deploy if the API is down
  });
}

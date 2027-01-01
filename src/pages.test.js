import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Guards the wiring in vite.config.js: every standalone page in src/pages/
// is served at /<name>.html (and copied to dist/ on build), is linked from
// the app footer / SEO sitemap, and must canonicalise to its own URL.
const PAGES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "pages");
const EXPECTED_PAGES = ["about", "contact", "privacy", "report", "terms"];

// Catalogue sort pages: filename slug, label and ?sort= value must match
// SORTS in src/App.jsx (the live catalogue these pages link into).
const SORT_PAGES = [
  ["recently-added", "Recently added", "latest"],
  ["most-popular", "Most popular", "most-popular"],
  ["top-rated", "Top rated", "top-rated"],
  ["trending-this-week", "Trending this week", "top-weekly"],
  ["trending-this-month", "Trending this month", "top-monthly"],
  ["longest", "Longest", "longest"],
  ["shortest", "Shortest", "shortest"],
];

function pageFiles() {
  return fs
    .readdirSync(PAGES_DIR)
    .filter((name) => name.endsWith(".html"))
    .sort();
}

describe("static pages in src/pages", () => {
  it("includes the pages linked from the footer and sitemap", () => {
    const slugs = pageFiles().map((file) => file.replace(/\.html$/, ""));
    for (const slug of EXPECTED_PAGES) expect(slugs).toContain(slug);
  });

  it("includes a working performer profiles page", () => {
    const html = fs.readFileSync(path.join(PAGES_DIR, "profile.html"), "utf8");
    expect(html).toContain('href="/homepage.html"');
    expect(html).toContain('href="/performers.html"');
    expect(html).toContain('<title>Performer profiles | Free Adult Videos</title>');
    expect(html).toContain('id="profile-content"');
    expect(html).toContain('src="/profile.js"');
    expect(html).toContain("profile-list-content");
    expect(html).toContain('id="profile-category-list"');
    expect(html).toContain('id="profile-category-search"');
    expect(html).toContain('id="retry-profile-categories"');
  });

  it("gives category controls an explicit group role", () => {
    const html = fs.readFileSync(path.join(PAGES_DIR, "categories.html"), "utf8");
    expect(html).toContain('id="category-grid" class="category-grid" role="group" aria-label="Categories"');
  });

  it("includes a searchable standalone categories directory", () => {
    const html = fs.readFileSync(path.join(PAGES_DIR, "categories.html"), "utf8");
    expect(html).toContain('<title>Categories | Free Adult Videos</title>');
    expect(html).toContain('href="/homepage.html"');
    expect(html).toContain('href="/category/"');
    expect(html).toContain('id="category-grid"');
    expect(html).toContain('type="module"');
    expect(html).toContain('import { getCategories } from "/src/api.js"');
    expect(html).toContain("/api/catalogue?action=categories");
    expect(html).toContain("category-grid-content");
  });

  it.each(EXPECTED_PAGES.map((slug) => [slug]))(
    "%s.html is a complete standalone page",
    (slug) => {
      const html = fs.readFileSync(path.join(PAGES_DIR, `${slug}.html`), "utf8");
      expect(html).toContain("<!doctype html>");
      expect(html).toMatch(/<title>[^<]+Free Adult Videos<\/title>/);
      // Back to the app, and cross-linked to the other static pages.
      expect(html).toContain('href="/homepage.html"');
      for (const other of EXPECTED_PAGES) {
        expect(html).toContain(`href="/${other}.html"`);
      }
    },
  );

  it("canonicalises every page to its own /<name>.html URL", () => {
    for (const file of pageFiles()) {
      const html = fs.readFileSync(path.join(PAGES_DIR, file), "utf8");
      const canonical = html.match(/<link rel="canonical" href="([^"]+)">/);
      expect(canonical, `${file} missing canonical`).toBeTruthy();
      expect(new URL(canonical[1]).pathname).toBe(`/${file}`);
    }
  });

  it("declares indexable robots, social, and structured-data metadata", () => {
    for (const file of pageFiles()) {
      const html = fs.readFileSync(path.join(PAGES_DIR, file), "utf8");
      expect(html, `${file} missing indexable robots directive`).toContain('<meta name="robots" content="index,follow,max-image-preview:large">');
      expect(html, `${file} missing Open Graph metadata`).toContain('property="og:title"');
      expect(html, `${file} missing Twitter metadata`).toContain('name="twitter:card"');
      expect(html, `${file} missing structured data`).toContain('type="application/ld+json"');
    }
  });

  it("uses the shared site design system", () => {
    for (const file of pageFiles()) {
      const html = fs.readFileSync(path.join(PAGES_DIR, file), "utf8");
      expect(html, `${file} missing shared stylesheet`).toContain('<link rel="stylesheet" href="/pages.css">');
      expect(html, `${file} missing static-page scope`).toContain('<body class="static-page">');
    }
  });

  it("uses the homepage header on every standalone page", () => {
    const headerPattern = /<header class="topbar">[\s\S]*?<\/header>/;
    const homepage = fs.readFileSync(path.join(PAGES_DIR, "homepage.html"), "utf8");
    const expectedHeader = homepage.match(headerPattern)?.[0];
    expect(expectedHeader).toBeTruthy();

    for (const file of pageFiles()) {
      const html = fs.readFileSync(path.join(PAGES_DIR, file), "utf8");
      expect(html.match(headerPattern)?.[0], `${file} has a different header`).toBe(expectedHeader);
      expect(html).toContain('<link rel="stylesheet" href="/react-home.css">');
      expect(html).toContain('<script src="/site-header.js" defer></script>');
      expect(html).toContain('class="svg-sprite"');
    }
  });

  it("exposes every requested catalogue sort in the shared header", () => {
    const requestedPages = SORT_PAGES.filter(([slug]) => slug !== "most-popular");
    const headerPattern = /<header class="topbar">[\s\S]*?<\/header>/;
    for (const file of pageFiles()) {
      const html = fs.readFileSync(path.join(PAGES_DIR, file), "utf8");
      const header = html.match(headerPattern)?.[0] || "";
      for (const [slug, label] of requestedPages) {
        expect(header, `${file} is missing ${label}`).toContain(`<a href="/${slug}.html">${label}</a>`);
      }
    }
  });
});

describe("catalogue sort pages in src/pages", () => {
  it.each(SORT_PAGES)("%s.html links to the live %s catalogue", (slug, label, sort) => {
    const html = fs.readFileSync(path.join(PAGES_DIR, `${slug}.html`), "utf8");
    expect(html).toContain("<!doctype html>");
    expect(html).toContain(`<title>${label} | Free Adult Videos</title>`);
    expect(html).toContain(`<h1>${label}</h1>`);
    // Into the SPA catalogue with this sort applied, and back via the brand.
    expect(html).toContain(`href="/homepage.html?sort=${sort}"`);
    expect(html).toContain('href="/homepage.html"');
    // Cross-linked to every other sort page.
    for (const [otherSlug] of SORT_PAGES) {
      if (otherSlug !== slug) expect(html).toContain(`href="/${otherSlug}.html"`);
    }
  });

  it.each(SORT_PAGES)("%s.html makes this sort's videos reachable", (slug, label, sort) => {
    const html = fs.readFileSync(path.join(PAGES_DIR, `${slug}.html`), "utf8");
    // Video grid driven by this page's sort value …
    expect(html).toContain(`<h2 id="videos-heading">${label} videos</h2>`);
    expect(html).toContain(`id="video-grid" class="video-grid" data-sort="${sort}"`);
    expect(html).toContain("https://www.eporner.com/api/v2/video/search/?");
    expect(html).toContain("order: sort");
    expect(html).toContain('per_page: "24"');
    // … with each video card linking to its watch page.
    expect(html).toContain('"/watch/" + video.id + "/"');
    // Many videos: "Load more" appends further pages of this sort
    // (deduped by id) until total_pages is exhausted.
    expect(html).toContain('id="load-more-videos" type="button" hidden>Load more videos</button>');
    expect(html).toContain("data.total_pages");
    expect(html).toContain("page: String(page)");
    expect(html).toContain("currentPage + 1");
    expect(html).toContain("seenIds");
  });

  it.each(SORT_PAGES)("%s.html includes a carousel using the same sort", (slug, label, sort) => {
    const html = fs.readFileSync(path.join(PAGES_DIR, `${slug}.html`), "utf8");
    expect(html).toContain('<script src="/marquee.js" defer></script>');
    expect(html).toContain('class="video-marquee" data-video-marquee');
    expect(html).toContain(`data-order="${sort}"`);
    expect(html.indexOf("data-video-marquee")).toBeLessThan(html.indexOf('id="video-grid"'));
  });

  it.each(SORT_PAGES.map(([slug]) => [slug]))(
    "%s.html cards mirror the homepage VideoCard",
    (slug) => {
      const html = fs.readFileSync(path.join(PAGES_DIR, `${slug}.html`), "utf8");
      // Same structure/classes as VideoCard in src/App.jsx + styles.css:
      // article > a.video-open > .thumb-wrap (img/placeholder, HD badge,
      // duration, play overlay) + .video-info (.video-meta eye/star),
      // plus the save button sharing the app's saved-listings storage.
      for (const marker of [
        'className = "video-card"',
        'className = "video-open"',
        'className = "thumb-wrap"',
        'className = "thumb-placeholder"',
        'className = "quality-badge"',
        'className = "duration"',
        'className = "play-overlay"',
        'className = "video-info"',
        'className = "video-meta"',
        'className = "save-btn"',
        "free-adult-videos-saved",
      ]) {
        expect(html).toContain(marker);
      }
      // Homepage card CSS (styles.css values) ported into the page.
      for (const rule of [".thumb-wrap{", ".play-overlay{", ".duration{", ".quality-badge{", ".save-btn{"]) {
        expect(html).toContain(rule);
      }
      expect(html).not.toContain("video-card-body");
    },
  );
});

describe("standalone homepage template", () => {
  const html = fs.readFileSync(path.join(PAGES_DIR, "homepage.html"), "utf8");

  it("keeps every prerender marker and uses the vanilla assets instead of the SPA shell", () => {
    for (const marker of [
      "<!-- home-rail-categories -->", "<!-- /home-rail-categories -->",
      "<!-- home-category-shortcuts -->", "<!-- /home-category-shortcuts -->",
      "<!-- home-category-carousels -->", "<!-- /home-category-carousels -->",
      "<!-- home-picker-categories -->", "<!-- /home-picker-categories -->",
      "<!-- home-videos -->", "<!-- /home-videos -->",
      "<!-- home-marquee -->", "<!-- /home-marquee -->",
    ]) expect(html).toContain(marker);
    expect(html).toContain('<link rel="stylesheet" href="/homepage.css">');
    expect(html).toContain('<script src="/homepage.js" defer></script>');
    expect(html.indexOf('<script src="/homepage.js"')).toBeLessThan(html.indexOf('<script src="/marquee.js"'));
    expect(html).toContain("data-homepage-data");
    expect(html).not.toContain("category-featured-panel");
    expect(html).not.toContain('id="quick-categories"');
    expect(html).not.toContain("home-quick-categories");
    expect(html).not.toContain('<div id="root"></div>');
    expect(html).not.toContain("/src/main.jsx");
    expect(html).not.toContain("/assets/index-");
  });

  it("defers GTM and keeps font loading local", () => {
    expect(html).toContain('<link rel="preconnect" href="https://www.eporner.com" crossorigin>');
    expect(html).toContain("requestIdleCallback(loadTagManager");
    expect(html).toContain('window.addEventListener("load", scheduleTagManager');
    expect(html).toContain('document.readyState === "complete"');
    expect(html).not.toContain('<script async src="https://www.googletagmanager.com');
    for (const file of ["src/styles.css", "public/react-home.css"]) {
      const css = fs.readFileSync(path.join(process.cwd(), file), "utf8");
      expect(css).not.toContain("fonts.googleapis.com");
      expect(css).toContain("ui-sans-serif");
    }
  });

  it("includes the catalogue controls and accessible dialog/state hooks", () => {
    for (const id of [
      "homepage-search-form", "homepage-query", "homepage-order", "open-category-picker",
      "category-picker", "category-search", "video-grid", "homepage-loading", "homepage-empty",
      "homepage-error", "retry-search", "pagination", "previous-page", "next-page",
    ]) expect(html).toContain(`id="${id}"`);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-live="polite"');
  });

  it("redirects clean and trailing-slash home aliases in preview", () => {
    const source = fs.readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "vite.config.js"),
      "utf8",
    );
    // The clean-URL and trailing-slash forms must not serve a second home page.
    // The middleware redirects them before Vite's HTML fallback can rewrite them.
    expect(source).toContain('return normalized === "/homepage";');
    expect(source).toContain('if (!pathname.startsWith("/") || isHomeAliasPath(pathname)) return null;');
    expect(source).toContain('res.statusCode = 302;');
    expect(source).toContain('res.setHeader("Location", `/homepage.html${search}`);');
    expect(source).toContain('pathname === "/homepage.html"');
  });
});

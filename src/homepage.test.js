import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

const template = fs.readFileSync(path.join(process.cwd(), "src", "pages", "homepage.html"), "utf8");
const controller = fs.readFileSync(path.join(process.cwd(), "public", "homepage.js"), "utf8");
const marquee = fs.readFileSync(path.join(process.cwd(), "public", "marquee.js"), "utf8");
const sampleVideo = {
  id: "abcdefghijk",
  title: "Sample listing",
  length_min: "08:00",
  views: 1200,
  rate: "95%",
  default_thumb: { src: "https://example.test/thumb.jpg" },
};
const sampleCategories = [
  { id: "popular", slug: "popular", name: "Popular", count: 20 },
  { id: "outdoor", slug: "outdoor", name: "Outdoor", count: 10 },
];
const openWindows = [];

function response(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function withEmbeddedData(data) {
  return template.replace(
    /(<script type="application\/json" data-homepage-data>)[\s\S]*?(<\/script>)/,
    (_, start, end) => `${start}${JSON.stringify(data)}${end}`,
  );
}

function boot({ url = "https://example.test/homepage.html", html = template, fetchImpl } = {}) {
  const dom = new JSDOM(html, { url, runScripts: "outside-only", pretendToBeVisual: true });
  const { window } = dom;
  openWindows.push(window);
  const fetchMock = vi.fn(fetchImpl || (async (request) => {
    const parsed = new URL(request);
    if (parsed.pathname.endsWith("/categories/")) return response({ categories: sampleCategories });
    if (parsed.pathname.endsWith("/video/search/")) {
      return response({ videos: [sampleVideo], total_pages: 1, total_count: 1 });
    }
    throw new Error(`Unexpected request: ${request}`);
  }));
  window.fetch = fetchMock;
  window.matchMedia = vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  window.eval(controller);
  window.eval(marquee);
  window.document.dispatchEvent(new window.Event("DOMContentLoaded"));
  return { window, document: window.document, fetchMock };
}

function videoRequest(fetchMock) {
  const call = fetchMock.mock.calls.find(([request]) => new URL(request).pathname.endsWith("/video/search/"));
  expect(call).toBeTruthy();
  return new URL(call[0]);
}

afterEach(() => {
  while (openWindows.length) openWindows.pop().close();
  vi.clearAllMocks();
});

describe("standalone homepage controller", () => {
  it("normalizes invalid URL state and renders only valid unique video cards", async () => {
    const { window, document, fetchMock } = boot({
      url: "https://example.test/homepage.html?page=-3&sort=invalid&duration=huge",
      fetchImpl: async (request) => {
        const parsed = new URL(request);
        if (parsed.pathname.endsWith("/categories/")) return response({ categories: sampleCategories });
        return response({
          videos: [
            sampleVideo,
            { ...sampleVideo, title: "Duplicate" },
            { ...sampleVideo, id: "invalid" },
            { ...sampleVideo, id: "lmnopqrstuv", default_thumb: { src: "" } },
          ],
          total_pages: 2,
          total_count: 3,
        });
      },
    });

    await vi.waitFor(() => expect(document.querySelectorAll("#video-grid .video-card")).toHaveLength(2));
    expect(document.querySelectorAll("#video-grid .thumb-placeholder")).toHaveLength(1);
    const firstImage = document.querySelector("#video-grid img");
    expect(firstImage.width).toBe(640);
    expect(firstImage.height).toBe(360);
    expect(firstImage.loading).toBe("eager");
    expect(firstImage.getAttribute("fetchpriority")).toBe("high");
    expect(window.location.pathname).toBe("/homepage.html");
    expect(window.location.search).toBe("");
    const request = videoRequest(fetchMock);
    expect(request.searchParams.get("page")).toBe("1");
    expect(request.searchParams.get("order")).toBe("latest");
    expect(request.searchParams.has("min_length")).toBe(false);
    expect(request.searchParams.has("max_length")).toBe(false);
    await vi.waitFor(() => expect(document.getElementById("category-count").textContent).toBe("2"));
  });

  it("searches, paginates with real URLs, and preserves modified pagination clicks", async () => {
    const { window, document, fetchMock } = boot({
      fetchImpl: async (request) => {
        const parsed = new URL(request);
        if (parsed.pathname.endsWith("/categories/")) return response({ categories: sampleCategories });
        const query = parsed.searchParams.get("query") || "all";
        const page = parsed.searchParams.get("page") || "1";
        return response({
          videos: [{ ...sampleVideo, title: `${query} page ${page}` }],
          total_pages: 3,
          total_count: 48,
        });
      },
    });

    await vi.waitFor(() => expect(document.querySelector("#video-grid h3")?.textContent).toBe("all page 1"));
    document.getElementById("homepage-query").value = "archive";
    document.getElementById("homepage-search-form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.querySelector("#video-grid h3")?.textContent).toBe("archive page 1"));
    expect(new URL(window.location.href).searchParams.get("q")).toBe("archive");

    document.getElementById("next-page").click();
    await vi.waitFor(() => expect(document.querySelector("#video-grid h3")?.textContent).toBe("archive page 2"));
    expect(new URL(window.location.href).searchParams.get("page")).toBe("2");
    expect(document.getElementById("page-status").textContent).toBe("Page 2 / 3");

    const next = document.getElementById("next-page");
    const requestCount = fetchMock.mock.calls.length;
    next.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true, button: 0 }));
    expect(fetchMock).toHaveBeenCalledTimes(requestCount);
    expect(new URL(window.location.href).searchParams.get("page")).toBe("2");
  });

  it("keeps matching prerendered cards visible on a refresh error and retries", async () => {
    let failVideos = true;
    const embedded = {
      videos: [sampleVideo], categories: sampleCategories, query: "all", sort: "latest", duration: "all",
      page: 1, totalPages: 2, totalCount: 1,
    };
    const { document } = boot({
      html: withEmbeddedData(embedded),
      fetchImpl: async (request) => {
        const parsed = new URL(request);
        if (parsed.pathname.endsWith("/categories/")) return response({ categories: sampleCategories });
        if (failVideos) return response({ error: "unavailable" }, 503);
        return response({ videos: [{ ...sampleVideo, title: "Refreshed listing" }], total_pages: 2, total_count: 1 });
      },
    });

    await vi.waitFor(() => expect(document.getElementById("homepage-error").hidden).toBe(false));
    expect(document.querySelectorAll("#video-grid .video-card")).toHaveLength(1);
    expect(document.getElementById("video-grid").hidden).toBe(false);
    expect(document.getElementById("homepage-error-note").hidden).toBe(false);
    expect(document.getElementById("pagination").hidden).toBe(true);

    failVideos = false;
    document.getElementById("retry-search").click();
    await vi.waitFor(() => expect(document.querySelector("#video-grid h3")?.textContent).toBe("Refreshed listing"));
    expect(document.getElementById("homepage-error").hidden).toBe(true);
    expect(document.getElementById("refresh-status").hidden).toBe(true);
  });

  it("shows the empty state and hides pagination when there are no matches", async () => {
    const { document } = boot({
      fetchImpl: async (request) => {
        const parsed = new URL(request);
        if (parsed.pathname.endsWith("/categories/")) return response({ categories: sampleCategories });
        return response({ videos: [], total_pages: 1, total_count: 0 });
      },
    });

    await vi.waitFor(() => expect(document.getElementById("homepage-empty").hidden).toBe(false));
    expect(document.getElementById("video-grid").hidden).toBe(true);
    expect(document.getElementById("pagination").hidden).toBe(true);
    expect(document.getElementById("results-count").textContent).toBe("0 listings on this page");
  });

  it("supports saved listings, category filtering, dialog focus return, and age notice dismissal", async () => {
    const { window, document } = boot();
    await vi.waitFor(() => expect(document.querySelector("#video-grid .save-btn")).toBeTruthy());
    await vi.waitFor(() => expect(document.getElementById("category-count").textContent).toBe("2"));

    const save = document.querySelector("#video-grid .save-btn");
    save.click();
    expect(save.getAttribute("aria-pressed")).toBe("true");
    expect(JSON.parse(window.localStorage.getItem("free-adult-videos-saved"))).toHaveLength(1);
    save.click();
    expect(save.getAttribute("aria-pressed")).toBe("false");
    expect(JSON.parse(window.localStorage.getItem("free-adult-videos-saved"))).toHaveLength(0);

    const open = document.getElementById("open-category-picker");
    const picker = document.getElementById("category-picker");
    open.click();
    expect(picker.hidden).toBe(false);
    await vi.waitFor(() => expect(window.document.activeElement).toBe(document.getElementById("category-search")));
    const filter = document.getElementById("category-search");
    filter.value = "no matching category";
    filter.dispatchEvent(new window.Event("input", { bubbles: true }));
    expect(document.getElementById("category-picker-empty").hidden).toBe(false);
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(picker.hidden).toBe(true);
    expect(window.document.body.style.overflow).toBe("");
    expect(window.document.activeElement).toBe(open);

    document.getElementById("age-confirm").click();
    expect(document.getElementById("age-notice").hidden).toBe(true);
    expect(window.sessionStorage.getItem("adult-confirmed")).toBe("yes");
  });

  it("includes the former React home regions and scoped design stylesheet", () => {
    for (const marker of [
      'class="topbar"', 'class="hero"', 'class="category-panel-layout"',
      'class="category-feed"', 'class="featured-feed"', 'class="catalogue"', 'class="safety"',
      'class="site-footer react-footer"', 'href="/react-home.css"',
    ]) expect(template).toContain(marker);
    expect(template).not.toContain("category-featured-panel");
    expect(template).not.toContain('id="quick-categories"');
    expect(template).not.toContain("home-quick-categories");
  });

  it("renders a separate featured-style video carousel for each category", async () => {
    const categories = [
      { id: "popular", slug: "popular", name: "Popular", count: 20 },
      { id: "homemade", slug: "homemade", name: "Homemade", count: 10 },
    ];
    const { window, document, fetchMock } = boot({
      fetchImpl: async (request) => {
        const parsed = new URL(request);
        if (parsed.pathname.endsWith("/categories/")) return response({ categories });
        if (parsed.pathname.endsWith("/video/search/")) {
          const query = parsed.searchParams.get("query") || "all";
          const id = query === "Homemade" ? "lmnopqrstuv" : "abcdefghijk";
          return response({ videos: [{ ...sampleVideo, id, title: `${query} listing` }], total_pages: 1, total_count: 1 });
        }
        throw new Error(`Unexpected request: ${request}`);
      },
    });

    await vi.waitFor(() => expect(document.querySelectorAll("#category-carousels .marquee-card")).toHaveLength(2));
    const popular = document.querySelector("#category-carousels [data-category-carousel='popular']");
    const homemade = document.querySelector("#category-carousels [data-category-carousel='homemade']");
    expect(popular.querySelector("h2").textContent).toBe("Popular");
    expect(homemade.querySelector("h2").textContent).toBe("Homemade");
    expect(homemade.querySelector(".eyebrow").textContent).toBe("IN THIS FEED");
    expect(homemade.querySelector(".marquee-card-link").getAttribute("href")).toBe("/watch/lmnopqrstuv/");
    expect(homemade.querySelector(".marquee-card-body h3").textContent).toBe("Homemade listing");
    expect(document.querySelector("#category-track")).toBeNull();

    const requests = fetchMock.mock.calls.map(([request]) => new URL(request))
      .filter((request) => request.pathname.endsWith("/video/search/"))
      .map((request) => request.searchParams.get("query"));
    expect(requests).toEqual(expect.arrayContaining(["Popular", "Homemade"]));

    const track = homemade.querySelector(".video-marquee-track");
    track.scrollBy = vi.fn();
    homemade.querySelector('button[aria-label="Next Homemade videos"]').click();
    expect(track.scrollBy).toHaveBeenCalled();
    const pause = homemade.querySelector('button[aria-label="Pause Homemade video carousel"]');
    pause.click();
    expect(pause.getAttribute("aria-pressed")).toBe("true");
    expect(pause.getAttribute("aria-label")).toBe("Resume Homemade video carousel");
  });

  it("loads every category carousel through the shared queue without fallback request bursts", async () => {
    const categories = Array.from({ length: 5 }, (_, index) => ({
      slug: `category-${index}`, name: `Category ${index}`, count: 1,
    }));
    const categoryRequests = [];
    let activeCategoryRequests = 0;
    let maxActiveCategoryRequests = 0;
    const { document } = boot({
      fetchImpl: async (request) => {
        const parsed = new URL(request);
        if (parsed.pathname.endsWith("/categories/")) return response({ categories });
        if (parsed.pathname.endsWith("/video/search/")) {
          const query = parsed.searchParams.get("query") || "all";
          if (query !== "all") {
            categoryRequests.push(query);
            activeCategoryRequests += 1;
            maxActiveCategoryRequests = Math.max(maxActiveCategoryRequests, activeCategoryRequests);
            await new Promise((resolve) => setTimeout(resolve, 5));
            activeCategoryRequests -= 1;
          }
          return response({ videos: [{ ...sampleVideo, title: `${query} listing` }], total_pages: 1, total_count: 1 });
        }
        throw new Error(`Unexpected request: ${request}`);
      },
    });

    await vi.waitFor(() => expect(document.querySelectorAll("#category-carousels .marquee-card")).toHaveLength(5));
    expect(document.querySelectorAll("#category-carousels [data-category-carousel]")).toHaveLength(5);
    expect(document.getElementById("category-feed-placeholder").hidden).toBe(true);
    expect(categoryRequests).toHaveLength(5);
    expect(categoryRequests).toContain("Category 4");
    expect(maxActiveCategoryRequests).toBeLessThanOrEqual(2);
    for (const fallback of ["Popular", "Trending", "Recently Added", "Top Rated"]) {
      expect(categoryRequests).not.toContain(fallback);
    }
  });

  it("uses the performer-style grouped rail, shortcuts, and keyword toggle", async () => {
    const { document } = boot();
    await vi.waitFor(() => expect(document.getElementById("category-count").textContent).toBe("2"));
    expect(document.querySelector(".category-panel-layout .category-rail-content")).toBeNull();
    expect(document.querySelector(".category-featured-panel")).toBeNull();
    expect(document.getElementById("quick-categories")).toBeNull();
    expect(document.querySelector("#category-rail-list .category-rail-group-label")?.textContent).toBe("Featured");
    expect(document.querySelector("#category-shortcuts a[data-category='Popular']")).toBeTruthy();
    const toggle = document.querySelector("[data-category-toggle-all]");
    toggle.click();
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(toggle.querySelector("span").textContent).toBe("Fewer keywords");
  });

  it("wires topbar search, duration controls, mobile navigation, rail filtering, and saved count", async () => {
    const { window, document, fetchMock } = boot({
      fetchImpl: async (request) => {
        const parsed = new URL(request);
        if (parsed.pathname.endsWith("/categories/")) return response({ categories: sampleCategories });
        const query = parsed.searchParams.get("query") || "all";
        const page = parsed.searchParams.get("page") || "1";
        return response({ videos: [{ ...sampleVideo, title: `${query} page ${page}` }], total_pages: 1, total_count: 1 });
      },
    });
    const lastVideoRequest = () => {
      const calls = fetchMock.mock.calls.filter(([request]) => new URL(request).pathname.endsWith("/video/search/"));
      return new URL(calls.at(-1)[0]);
    };

    await vi.waitFor(() => expect(document.querySelector("#video-grid h3")?.textContent).toBe("all page 1"));
    await vi.waitFor(() => expect(document.getElementById("category-count").textContent).toBe("2"));
    expect(document.querySelector("#category-rail-list .category-rail-row .category-label")).toBeTruthy();

    const save = document.querySelector("#video-grid .save-btn");
    save.click();
    expect(document.getElementById("saved-count").textContent).toBe("1");
    save.click();
    expect(document.getElementById("saved-count").textContent).toBe("0");

    const topbarQuery = document.getElementById("topbar-query");
    topbarQuery.value = "archive";
    document.getElementById("topbar-search-form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.querySelector("#video-grid h3")?.textContent).toBe("archive page 1"));
    expect(document.getElementById("homepage-query").value).toBe("archive");
    expect(new URL(window.location.href).searchParams.get("q")).toBe("archive");

    const duration = document.getElementById("homepage-duration");
    duration.value = "short";
    duration.dispatchEvent(new window.Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(lastVideoRequest().searchParams.get("max_length")).toBe("10"));
    expect(new URL(window.location.href).searchParams.get("duration")).toBe("short");
    expect(document.getElementById("clear-duration").hidden).toBe(false);
    document.getElementById("clear-duration").click();
    await vi.waitFor(() => expect(lastVideoRequest().searchParams.has("max_length")).toBe(false));
    expect(document.getElementById("clear-duration").hidden).toBe(true);

    const menu = document.getElementById("mobile-menu");
    menu.click();
    expect(document.getElementById("main-nav").classList.contains("open")).toBe(true);
    expect(menu.getAttribute("aria-expanded")).toBe("true");
    menu.click();
    expect(document.getElementById("main-nav").classList.contains("open")).toBe(false);

    const railSearch = document.getElementById("category-rail-search");
    railSearch.value = "out";
    railSearch.dispatchEvent(new window.Event("input", { bubbles: true }));
    expect(document.querySelector('#category-rail-list [data-category="Outdoor"]').hidden).toBe(false);
    expect(document.querySelector('#category-rail-list [data-category="Popular"]').hidden).toBe(true);
  });
});

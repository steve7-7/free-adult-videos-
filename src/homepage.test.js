import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

const template = fs.readFileSync(path.join(process.cwd(), "src", "pages", "homepage.html"), "utf8");
const controller = fs.readFileSync(path.join(process.cwd(), "public", "homepage.js"), "utf8");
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
      'class="featured-feed"', 'class="catalogue"', 'class="safety"',
      'class="site-footer react-footer"', 'href="/react-home.css"',
    ]) expect(template).toContain(marker);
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
    expect(document.querySelector("#quick-categories .category-card .category-label")).toBeTruthy();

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

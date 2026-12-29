import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

const template = fs.readFileSync(path.join(process.cwd(), "src", "pages", "profile.html"), "utf8");
const controller = fs.readFileSync(path.join(process.cwd(), "public", "profile.js"), "utf8");
const samplePerformer = { id: "performer-1", name: "Sample Performer", videos: 4, photos: 8 };
const sampleCategories = [
  { id: "outdoor", slug: "outdoor", name: "Outdoor", count: 10 },
  { id: "recent", slug: "recently-added", name: "Recently Added", count: 5 },
];
const openWindows = [];

function response(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function boot({ fetchImpl, url = "https://example.test/profile.html" } = {}) {
  const dom = new JSDOM(template, {
    url,
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  openWindows.push(window);
  const fetchMock = vi.fn(fetchImpl || (async (request) => {
    const parsed = new URL(request);
    if (parsed.pathname.endsWith("/categories/")) return response({ categories: sampleCategories });
    if (parsed.pathname.endsWith("/pornstars/")) return response({ pornstars: [samplePerformer], total_pages: 1 });
    throw new Error(`Unexpected request: ${request}`);
  }));
  window.fetch = fetchMock;
  window.eval(controller);
  return { window, document: window.document, fetchMock };
}

afterEach(() => {
  while (openWindows.length) openWindows.pop().close();
  vi.clearAllMocks();
});

describe("standalone performer profile categories", () => {
  it("loads category links without replacing the performer directory", async () => {
    const { document, fetchMock } = boot();
    await vi.waitFor(() => {
      expect(document.querySelector('#profile-category-list [data-category="Outdoor"]')).toBeTruthy();
      expect(document.querySelector("#profile-content .profile-card")).toBeTruthy();
    });

    const outdoor = document.querySelector('#profile-category-list [data-category="Outdoor"]');
    const recent = document.querySelector('#profile-category-list [data-category="Recently Added"]');
    expect(outdoor.getAttribute("href")).toBe("/homepage.html?q=Outdoor");
    expect(recent.getAttribute("href")).toBe("/homepage.html?q=Recently+Added");
    expect(document.getElementById("profile-category-status").textContent).toBe("2 categories available.");
    const categoryRequest = fetchMock.mock.calls.find(([request]) => new URL(request).pathname.endsWith("/categories/"));
    expect(new URL(categoryRequest[0]).searchParams.get("format")).toBe("json");
  });

  it("filters category links and shows an empty state for unmatched searches", async () => {
    const { window, document } = boot();
    await vi.waitFor(() => expect(document.querySelector('#profile-category-list [data-category="Outdoor"]')).toBeTruthy());
    const search = document.getElementById("profile-category-search");
    const outdoor = document.querySelector('#profile-category-list [data-category="Outdoor"]');
    const recent = document.querySelector('#profile-category-list [data-category="Recently Added"]');

    search.value = "recent";
    search.dispatchEvent(new window.Event("input", { bubbles: true }));
    expect(outdoor.hidden).toBe(true);
    expect(recent.hidden).toBe(false);
    expect(document.getElementById("profile-category-empty").hidden).toBe(true);

    search.value = "not-a-category";
    search.dispatchEvent(new window.Event("input", { bubbles: true }));
    expect(document.getElementById("profile-category-empty").hidden).toBe(false);
  });

  it.each(["performer", "id", "name"])("preserves the ?%s= performer profile view", async (key) => {
    const { document } = boot({ url: `https://example.test/profile.html?${key}=performer-1` });
    await vi.waitFor(() => {
      expect(document.querySelector(".profile-detail h2")?.textContent).toBe("Sample Performer");
    });
    expect(document.getElementById("profile-category-list")).toBeTruthy();
  });

  it("keeps fallback topics available and retries a failed category request", async () => {
    let categoryAttempts = 0;
    const { document } = boot({
      fetchImpl: async (request) => {
        const parsed = new URL(request);
        if (parsed.pathname.endsWith("/categories/")) {
          categoryAttempts += 1;
          if (categoryAttempts === 1) return response({ error: "unavailable" }, 503);
          return response({ categories: sampleCategories });
        }
        return response({ pornstars: [], total_pages: 1 });
      },
    });

    const retry = document.getElementById("retry-profile-categories");
    await vi.waitFor(() => expect(retry.hidden).toBe(false));
    expect(document.querySelector('#profile-category-list [data-category="Popular"]')).toBeTruthy();
    expect(document.getElementById("profile-category-status").textContent).toContain("unavailable");

    retry.click();
    await vi.waitFor(() => expect(document.querySelector('#profile-category-list [data-category="Outdoor"]')).toBeTruthy());
    expect(categoryAttempts).toBe(2);
    expect(retry.hidden).toBe(true);
  });
});

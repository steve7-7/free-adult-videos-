// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/dom";
import fs from "node:fs";
import path from "node:path";

const source = fs.readFileSync(path.join(process.cwd(), "public", "marquee.js"), "utf8");
const videos = [
  {
    id: "abcdefghijk", title: "First listing", length_min: "08:00", views: 1200,
    categories: [{ name: "Outdoor" }], default_thumb: { src: "https://example.test/first.jpg" },
  },
  {
    id: "lmnopqrstuv", title: "Second listing", length_min: "10:00", views: 800,
    default_thumb: { src: "https://example.test/second.jpg" },
  },
];

function boot() {
  window.eval(source);
  document.dispatchEvent(new Event("DOMContentLoaded"));
}

function mediaMock(matches = false) {
  return {
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = "";
  vi.stubGlobal("fetch", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn(() => mediaMock()));
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("standalone video marquee", () => {
  it("renders embedded videos, deduplicates cards, and keeps category labels", () => {
    document.body.innerHTML = `<div class="video-marquee" data-video-marquee data-query="Outdoor" data-order="top-rated"><script type="application/json" data-marquee-data>${JSON.stringify([videos[0], videos[0], videos[1]])}</script></div>`;
    const container = document.querySelector("[data-video-marquee]");

    boot();

    expect(container.hidden).toBe(false);
    expect(container.querySelectorAll(".marquee-card")).toHaveLength(2);
    expect(container.querySelector(".category-item-name").textContent).toBe("#Outdoor");
    expect(container.querySelector('button[aria-label="Pause video carousel"]')).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("fetches the catalogue with the page's query and sort order", async () => {
    fetch.mockResolvedValue({ ok: true, json: async () => ({ videos }) });
    document.body.innerHTML = '<div class="video-marquee" data-video-marquee data-query="all" data-order="latest"></div>';
    const container = document.querySelector("[data-video-marquee]");

    boot();

    await waitFor(() => expect(container.hidden).toBe(false));
    const request = new URL(fetch.mock.calls[0][0]);
    expect(request.searchParams.get("query")).toBe("all");
    expect(request.searchParams.get("order")).toBe("latest");
    expect(request.searchParams.get("per_page")).toBe("12");
  });

  it("defers category requests until the carousel section approaches the viewport", async () => {
    fetch.mockResolvedValue({ ok: true, json: async () => ({ videos }) });
    document.body.innerHTML = '<section><div class="video-marquee" data-video-marquee data-category-carousel="Outdoor" data-query="Outdoor"></div></section>';
    const container = document.querySelector("[data-video-marquee]");
    const observe = vi.fn();
    const disconnect = vi.fn();
    let observerCallback;
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback) { observerCallback = callback; }
      observe = observe;
      disconnect = disconnect;
    });

    boot();
    expect(fetch).not.toHaveBeenCalled();
    expect(container.dataset.marqueeQueued).not.toBe("true");
    expect(observe).toHaveBeenCalledWith(container.parentElement);

    observerCallback([{ isIntersecting: true }], { disconnect });

    await waitFor(() => expect(container.querySelectorAll(".marquee-card")).toHaveLength(2));
    expect(fetch).toHaveBeenCalledOnce();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it("loads category carousels without IntersectionObserver support", async () => {
    fetch.mockResolvedValue({ ok: true, json: async () => ({ videos }) });
    document.body.innerHTML = '<section><div class="video-marquee" data-video-marquee data-category-carousel="Outdoor" data-query="Outdoor"></div></section>';
    delete window.IntersectionObserver;

    boot();

    await waitFor(() => expect(document.querySelector("[data-video-marquee]").hidden).toBe(false));
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("uses instant navigation when reduced motion is requested", () => {
    const media = mediaMock(true);
    window.matchMedia.mockReturnValue(media);
    document.body.innerHTML = `<div class="video-marquee" data-video-marquee><script type="application/json" data-marquee-data>${JSON.stringify(videos)}</script></div>`;
    boot();
    const track = document.querySelector(".video-marquee-track");
    track.scrollBy = vi.fn();

    document.querySelector('button[aria-label="Next videos"]').click();

    expect(track.scrollBy).toHaveBeenCalledWith({ left: 280, behavior: "auto" });
  });
});

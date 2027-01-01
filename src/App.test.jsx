// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";
import { getCategories, getPerformers, getVideoById, searchVideos } from "./api";

vi.mock("./api", () => ({
  searchVideos: vi.fn(),
  getVideoById: vi.fn(),
  getPerformers: vi.fn(),
  getCategories: vi.fn(),
}));

const sampleVideo = {
  id: "abcdefghijk", title: "Sample listing", length_min: "08:00", views: 1200, rate: "95%",
  default_thumb: { src: "https://example.test/thumb.jpg" },
};

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState({}, "", "/saved/");
  searchVideos.mockResolvedValue({ videos: [sampleVideo], total_pages: 1, total_count: 1 });
  getVideoById.mockResolvedValue(sampleVideo);
  getPerformers.mockResolvedValue({ pornstars: [], total_pages: 1 });
  getCategories.mockResolvedValue({ categories: [{ id: "outdoor", name: "Outdoor", videos: 12 }] });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// jsdom's Location methods cannot be spied on directly. A small location stub
// lets the navigation tests assert the requested URL without navigating away.
function stubLocation(url) {
  const current = new URL(url, window.location.origin);
  window.history.replaceState({}, "", `${current.pathname}${current.search}${current.hash}`);
  const replace = vi.fn();
  const assign = vi.fn();
  vi.stubGlobal("location", {
    href: current.href,
    pathname: current.pathname,
    search: current.search,
    hash: current.hash,
    origin: current.origin,
    replace,
    assign,
  });
  return { replace, assign };
}

describe("remaining SPA routes", () => {
  it("shows paginated similar listings from the current video's category", async () => {
    sessionStorage.setItem("adult-confirmed", "yes");
    window.history.replaceState({}, "", "/watch/abcdefghijk/");
    getVideoById.mockResolvedValue({ ...sampleVideo, categories: [{ id: "cat-1", name: "BBW" }] });
    const relatedVideos = Array.from({ length: 12 }, (_, i) => ({ ...sampleVideo, id: `related00${i}`, title: `Related ${i}` }));
    searchVideos.mockImplementation(async ({ query, page }) => query === "BBW"
      ? { videos: relatedVideos, total_pages: 2, total_count: 24 }
      : { videos: [], total_pages: 1, total_count: 0 });
    render(<App />);
    await screen.findByRole("heading", { name: "Similar listings" });
    await screen.findByRole("heading", { name: "More like this" });
    expect(await screen.findAllByText("Related 0")).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(searchVideos).toHaveBeenCalledWith(expect.objectContaining({ query: "BBW", page: 2, perPage: 12 })));
  });

  it("adds a saved-listings carousel without removing save controls", async () => {
    sessionStorage.setItem("adult-confirmed", "yes");
    window.history.replaceState({}, "", "/saved");
    localStorage.setItem("free-adult-videos-saved", JSON.stringify([
      sampleVideo,
      { ...sampleVideo, id: "lmnopqrstuv", title: "Second saved listing" },
    ]));
    render(<App />);

    await screen.findByRole("heading", { name: "Your saved videos" });
    expect(screen.getAllByRole("link", { name: /open details for/i })).toHaveLength(4);
    expect(screen.getAllByRole("button", { name: /from saved listings/i })).toHaveLength(2);
  });

  it("requires age confirmation before loading performer data", async () => {
    window.history.replaceState({}, "", "/performers.html");
    render(<App />);
    expect(screen.getByRole("heading", { name: "Adults only" })).toBeTruthy();
    expect(getPerformers).not.toHaveBeenCalled();
    expect(getCategories).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "I am 18 or older" }));
    await screen.findByRole("heading", { name: "Performers" });
    expect(getPerformers).toHaveBeenCalled();
    expect(getCategories).toHaveBeenCalled();
  });

  it("keeps the public performers HTML page indexable with its own canonical", async () => {
    sessionStorage.setItem("adult-confirmed", "yes");
    window.history.replaceState({}, "", "/performers.html");
    render(<App />);
    await screen.findByRole("heading", { name: "Performers" });
    expect(document.querySelector('meta[name="robots"]')?.content).toBe("index,follow,max-image-preview:large");
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe("https://freevideos.hyper.co.ke/performers.html");
    expect(screen.getByRole("link", { name: "Performer profiles" })).toBeTruthy();
  });

  it("links each performer to the local profile page", async () => {
    sessionStorage.setItem("adult-confirmed", "yes");
    window.history.replaceState({}, "", "/performers.html");
    getPerformers.mockResolvedValue({
      pornstars: [{ id: "performer-1", name: "Sample Performer", url: "https://example.test/profile", videos: 4, photos: 8 }],
      total_pages: 1,
    });
    render(<App />);
    const card = await screen.findByRole("link", { name: /Sample Performer/ });
    expect(card.getAttribute("href")).toBe("/profile.html?performer=performer-1");
    expect(card.getAttribute("target")).toBeNull();
  });

  it("wires category browsing into the performers page", async () => {
    sessionStorage.setItem("adult-confirmed", "yes");
    const { assign } = stubLocation("/performers.html");
    const user = userEvent.setup();
    render(<App />);

    const category = await screen.findByRole("button", { name: "Browse Outdoor" });
    await user.click(category);
    expect(assign).toHaveBeenCalledWith("/homepage.html?q=Outdoor");

    await user.click(screen.getByRole("button", { name: "Browse all videos" }));
    expect(assign).toHaveBeenCalledWith("/homepage.html");
  });

  it("retries category loading without affecting performer pagination", async () => {
    sessionStorage.setItem("adult-confirmed", "yes");
    window.history.replaceState({}, "", "/performers.html");
    getCategories.mockRejectedValueOnce(new Error("Categories unavailable"));
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText(/Categories unavailable/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Browse Outdoor" })).toBeTruthy();
    expect(getCategories).toHaveBeenCalledTimes(2);
    expect(getPerformers).toHaveBeenCalledWith({ page: 1, perPage: 36 });
  });

  it("keeps the old performers route as an alias of performers.html", async () => {
    sessionStorage.setItem("adult-confirmed", "yes");
    window.history.replaceState({}, "", "/performers/");
    render(<App />);
    await screen.findByRole("heading", { name: "Performers" });
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe("https://freevideos.hyper.co.ke/performers.html");
  });

  it("marks the browser-local saved route noindex", async () => {
    sessionStorage.setItem("adult-confirmed", "yes");
    window.history.replaceState({}, "", "/saved/");
    render(<App />);
    await screen.findByRole("heading", { name: "Saved listings" });
    expect(document.querySelector('meta[name="robots"]')?.content).toBe("noindex,follow");
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe("https://freevideos.hyper.co.ke/saved/");
  });

  it("does not turn an unknown route into an indexable home page", async () => {
    sessionStorage.setItem("adult-confirmed", "yes");
    window.history.replaceState({}, "", "/not-a-page");
    render(<App />);
    await screen.findByRole("heading", { name: "Page not found" });
    expect(document.querySelector('meta[name="robots"]')?.content).toBe("noindex,follow");
    expect(document.querySelector('link[rel="canonical"]')).toBeNull();
  });

  // /homepage.html is the only indexable home URL. Every known home alias
  // resolves there, including an old home hash, without mounting a second home.
  it.each(["/homepage", "/homepage/", "/homepage/#/"])("redirects the home alias %s", async (path) => {
    sessionStorage.setItem("adult-confirmed", "yes");
    const { replace } = stubLocation(path);
    render(<App />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/homepage.html"));
    expect(screen.queryByRole("heading", { name: "Page not found" })).toBeNull();
    expect(searchVideos).not.toHaveBeenCalled();
  });

  it("updates the route and canonical after a legacy hash redirect", async () => {
    sessionStorage.setItem("adult-confirmed", "yes");
    window.history.replaceState({}, "", "/#/performers");
    render(<App />);
    await screen.findByRole("heading", { name: "Performers" });
    expect(window.location.pathname).toBe("/performers.html");
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe("https://freevideos.hyper.co.ke/performers.html");
  });

  it("resolves a legacy watch hash before treating index.html as home", async () => {
    sessionStorage.setItem("adult-confirmed", "yes");
    window.history.replaceState({}, "", "/index.html#/video/abcdefghijk");
    render(<App />);
    await screen.findByRole("heading", { name: "Sample listing" });
    expect(window.location.pathname).toBe("/watch/abcdefghijk/");
  });

  it("resolves a legacy watch hash before treating a home alias as home", async () => {
    sessionStorage.setItem("adult-confirmed", "yes");
    window.history.replaceState({}, "", "/homepage/#/video/abcdefghijk");
    render(<App />);
    await screen.findByRole("heading", { name: "Sample listing" });
    expect(window.location.pathname).toBe("/watch/abcdefghijk/");
  });

  it("does not intercept homepage keyword links from SPA routes", async () => {
    sessionStorage.setItem("adult-confirmed", "yes");
    window.history.replaceState({}, "", "/saved/");
    render(<App />);
    await screen.findByRole("heading", { name: "Saved listings" });
    const link = document.createElement("a");
    link.href = "/homepage.html?q=archive";
    document.body.appendChild(link);
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    const pushState = vi.spyOn(window.history, "pushState");
    const preventNavigation = (clickEvent) => clickEvent.preventDefault();
    document.addEventListener("click", preventNavigation);
    link.dispatchEvent(event);
    document.removeEventListener("click", preventNavigation);
    link.remove();
    expect(pushState).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe("/saved/");
  });

  it("exposes the requested catalogue pages in the shared navigation", async () => {
    sessionStorage.setItem("adult-confirmed", "yes");
    window.history.replaceState({}, "", "/saved/");
    render(<App />);
    await screen.findByRole("heading", { name: "Saved listings" });
    const menu = document.querySelector("#main-nav details.catalogue-menu");
    expect(menu).toBeTruthy();
    expect(Array.from(menu.querySelectorAll("a")).map((link) => [link.getAttribute("href"), link.textContent])).toEqual([
      ["/recently-added.html", "Recently added"],
      ["/top-rated.html", "Top rated"],
      ["/trending-this-week.html", "Trending this week"],
      ["/trending-this-month.html", "Trending this month"],
      ["/longest.html", "Longest"],
      ["/shortest.html", "Shortest"],
    ]);

    menu.open = true;
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(menu.open).toBe(false);
    menu.open = true;
    fireEvent.click(document.body);
    expect(menu.open).toBe(false);
  });
});

describe("standalone homepage navigation", () => {
  it.each([
    ["/", "/homepage.html"],
    ["/index.html#/", "/homepage.html"],
    ["/index.html?q=archive#/", "/homepage.html?q=archive"],
    ["/index.html#/?q=archive", "/homepage.html?q=archive"],
  ])("redirects %s to the standalone catalogue", async (url, target) => {
    const { replace } = stubLocation(url);
    render(<App />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith(target));
    expect(screen.queryByText(/Find what you're/i)).toBeNull();
    expect(searchVideos).not.toHaveBeenCalled();
  });

  it("sends searches from the remaining SPA routes to the standalone page", async () => {
    sessionStorage.setItem("adult-confirmed", "yes");
    const { assign } = stubLocation("/saved/");
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole("heading", { name: "Saved listings" });
    const searchInput = screen.getByRole("textbox", { name: "Search videos" });
    await user.type(searchInput, "moonlight");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/homepage.html?q=moonlight"));
    expect(searchVideos).not.toHaveBeenCalled();
  });
});

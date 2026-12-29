// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CategoryPanel from "./CategoryPanel";

const categories = [
  { id: "outdoor", name: "Outdoor", videos: 12 },
  { id: "dance", name: "Dance", videos: 8 },
  { id: "yoga", name: "Yoga", videos: 4 },
  { id: "music", name: "Music", videos: 3 },
  { id: "art", name: "Art", videos: 82 },
  { id: "travel", name: "Travel", videos: 66 },
  { id: "food", name: "Food", videos: 45 },
  { id: "nature", name: "Nature", videos: 10 },
];

afterEach(() => {
  cleanup();
  document.body.style.overflow = "";
});

function renderPanel() {
  const onBrowse = vi.fn();
  const onBrowseAll = vi.fn();
  render(
    <CategoryPanel
      categories={categories}
      onBrowse={onBrowse}
      onBrowseAll={onBrowseAll}
    />,
  );
  return { onBrowse, onBrowseAll };
}

describe("category browser", () => {
  it("opens a searchable dialog and closes after choosing a category", async () => {
    const user = userEvent.setup();
    const { onBrowse } = renderPanel();
    expect(screen.getByRole("button", { name: "Browse Outdoor" }).querySelector(".category-label")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /open category browser/i }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Featured")).toBeTruthy();
    expect(within(dialog).getByText("In this feed")).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: "Category directory" }).getAttribute("href")).toBe("/categories.html");

    await user.type(within(dialog).getByRole("searchbox", { name: "Find a category" }), "out");
    expect(within(dialog).getByRole("button", { name: "Browse Outdoor" })).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: "Browse Dance" })).toBeNull();

    await user.click(within(dialog).getByRole("button", { name: "Browse Outdoor" }));
    expect(onBrowse).toHaveBeenCalledWith("Outdoor");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("merges duplicate categories and preserves counts and selected state", () => {
    render(
      <CategoryPanel
        categories={[
          { name: "Outdoor", count: 4, featured: true },
          { name: "#Outdoor", count: 12 },
          { name: "Dance", count: 0 },
        ]}
        activeKey="outdoor"
        onBrowse={vi.fn()}
      />,
    );
    const rail = screen.getByRole("navigation", { name: "Categories" });
    const outdoor = within(rail).getByRole("button", { name: "Browse Outdoor" });
    expect(within(rail).getAllByRole("button", { name: "Browse Outdoor" })).toHaveLength(1);
    expect(outdoor.getAttribute("aria-pressed")).toBe("true");
    expect(within(outdoor).getByText("12")).toBeTruthy();
  });

  it("opens the rail drawer from the mobile shortcuts", async () => {
    const user = userEvent.setup();
    renderPanel();
    expect(screen.getByRole("navigation", { name: "Category shortcuts" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("shows more categories by default in the cards and rail", () => {
    const manyCategories = Array.from({ length: 20 }, (_, index) => ({
      name: `Category ${index + 1}`,
      count: 0,
    }));
    render(<CategoryPanel categories={manyCategories} onBrowse={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Featured Category 12" })).toBeTruthy();
    const rail = screen.getByRole("navigation", { name: "Categories" });
    expect(within(rail).getByRole("button", { name: "Browse Category 20" })).toBeTruthy();
  });

  it("shows the earlier card panel alongside the current category rail", () => {
    renderPanel();
    const rail = screen.getByRole("navigation", { name: "Categories" });
    const cardPanel = screen.getByRole("region", { name: "Featured categories" });
    expect(within(cardPanel).getByRole("button", { name: "Featured Outdoor" })).toBeTruthy();
    expect(within(rail).getByRole("button", { name: "Browse Outdoor" })).toBeTruthy();
  });

  it("closes with Escape and supports browse all", async () => {
    const user = userEvent.setup();
    const { onBrowseAll } = renderPanel();
    await user.click(screen.getByRole("button", { name: /open category browser/i }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(screen.getByRole("button", { name: /open category browser/i }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Browse all videos" }));
    expect(onBrowseAll).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows every matching category when searching after collapsing the rail", async () => {
    const user = userEvent.setup();
    const manyCategories = Array.from({ length: 20 }, (_, index) => ({
      name: `Category ${index + 1}`,
      count: 0,
    }));
    render(<CategoryPanel categories={manyCategories} onBrowse={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: /open category browser/i }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Fewer keywords" }));
    await user.type(within(dialog).getByRole("searchbox", { name: "Find a category" }), "#category-20");
    expect(within(dialog).getByRole("button", { name: "Browse Category 20" })).toBeTruthy();
  });

  it("normalizes counts and active keys, including numeric strings", () => {
    render(
      <CategoryPanel
        categories={[
          { name: "Top Rated", count: "12000" },
          { name: "#Top Rated", videos: 13000 },
          { name: "Valid", videos: "7" },
        ]}
        activeKey="#top-rated"
        totalClips="12000"
        onBrowse={vi.fn()}
      />,
    );
    const rail = screen.getByRole("navigation", { name: "Categories" });
    const topRated = within(rail).getByRole("button", { name: "Browse Top Rated" });
    expect(topRated.getAttribute("aria-pressed")).toBe("true");
    expect(within(topRated).getByText("13K")).toBeTruthy();
    expect(within(rail).getByRole("button", { name: "Browse Valid" }).textContent).toContain("7");
    expect(within(rail).getByRole("button", { name: /All videos/ }).textContent).toContain("12K");
  });

  it("supports a boolean loading state without throwing", () => {
    render(<CategoryPanel categories={categories} isLoading onBrowse={vi.fn()} />);
    const rail = screen.getByRole("navigation", { name: "Categories" });
    expect(within(rail).getAllByRole("img", { name: "Loading clips" }).length).toBeGreaterThan(0);
  });
});

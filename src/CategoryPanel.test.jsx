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

  it("supports the loading callback used by performer pages", () => {
    render(<CategoryPanel categories={categories} isLoading={() => true} onBrowse={vi.fn()} />);
    expect(screen.getAllByRole("img", { name: "Loading clips" }).length).toBeGreaterThan(0);
  });
});

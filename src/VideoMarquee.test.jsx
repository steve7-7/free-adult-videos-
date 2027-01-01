// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import VideoMarquee from "./VideoMarquee";

const categories = [{ id: "outdoor", name: "Outdoor" }];
const videos = [
  {
    id: "abcdefghijk",
    title: "First video",
    length_min: "08:00",
    views: 1200,
    categories: [{ name: "Outdoor" }],
    default_thumb: { src: "https://example.test/first.jpg" },
  },
  {
    id: "lmnopqrstuv",
    title: "Second video",
    length_min: "10:00",
    views: 800,
    default_thumb: { src: "https://example.test/second.jpg" },
  },
  {
    id: "wxyzabcdefg",
    title: "Third video",
    length_min: "12:00",
    views: 500,
    categories: [{ name: "Dance" }],
    default_thumb: { src: "https://example.test/third.jpg" },
  },
];

afterEach(cleanup);

describe("video marquee", () => {
  it("keeps the category initial and hashtag together on each video card", () => {
    render(<VideoMarquee videos={videos} categories={categories} />);

    expect(screen.getByRole("heading", { name: "Featured videos" })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /open details for/i })).toHaveLength(3);
    const label = screen.getByText("#Outdoor").closest(".category-label");
    expect(label).not.toBeNull();
    expect(label.querySelector(".category-letter").textContent).toBe("O");
    expect(label.querySelector(".category-item-name").textContent).toBe("#Outdoor");
  });

  it("provides carousel navigation and a pause control", async () => {
    const user = userEvent.setup();
    render(<VideoMarquee videos={videos} categories={categories} />);

    expect(screen.getByRole("button", { name: "Previous videos" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next videos" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Pause video carousel" }));
    expect(screen.getByRole("button", { name: "Resume video carousel" })).toBeTruthy();
  });

  it("deduplicates videos and gives multiple instances distinct labels", () => {
    render(<>
      <VideoMarquee videos={[videos[0], videos[0], videos[1]]} title="First feed" />
      <VideoMarquee videos={[videos[1], videos[2]]} title="Second feed" />
    </>);

    expect(screen.getAllByRole("link", { name: /open details for/i })).toHaveLength(4);
    const headingIds = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.id);
    expect(headingIds).toHaveLength(2);
    expect(new Set(headingIds).size).toBe(2);
  });

  it("does not render a carousel for fewer than two videos", () => {
    const { container } = render(<VideoMarquee videos={[videos[0]]} />);
    expect(container.firstChild).toBeNull();
  });

  it("sizes thumbnails and prioritizes only the featured first image", () => {
    const { container } = render(<VideoMarquee videos={videos} />);
    const images = [...container.querySelectorAll("img")];
    expect(images).toHaveLength(3);
    for (const image of images) {
      expect(image.getAttribute("width")).toBe("640");
      expect(image.getAttribute("height")).toBe("360");
      expect(image.getAttribute("decoding")).toBe("async");
    }
    expect(images[0].getAttribute("loading")).toBe("eager");
    expect(images[0].getAttribute("fetchpriority")).toBe("high");
    expect(images[1].getAttribute("loading")).toBe("lazy");
    expect(images[1].getAttribute("fetchpriority")).not.toBe("high");
  });
});

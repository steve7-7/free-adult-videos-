import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { enhanceHomepageHtml } from "../scripts/generate-seo.mjs";

const template = fs.readFileSync(path.join(process.cwd(), "src", "pages", "homepage.html"), "utf8");
const categories = [
  { id: "popular", slug: "popular", name: "Popular", count: 12000 },
  { id: "outdoor", slug: "outdoor", name: "Outdoor", count: 240 },
];
const videos = [
  {
    id: "abcdefghijk",
    title: "First listing",
    length_min: "08:00",
    views: 1200,
    rate: "95%",
    quality: { hd: true, fps: 60 },
    default_thumb: { src: "https://example.test/first.jpg" },
  },
  {
    id: "lmnopqrstuv",
    title: "Unsafe </script><script>alert(1)</script> title",
    default_thumb: { src: "javascript:alert(1)" },
  },
];
const input = {
  categories,
  videos,
  totalPages: 4,
  totalCount: 96,
  categoryVideos: new Map([
    ["popular", [videos[0]]],
    ["outdoor", [videos[1]]],
  ]),
};

function embeddedData(html) {
  const match = html.match(/<script type="application\/json" data-homepage-data>([\s\S]*?)<\/script>/);
  expect(match).toBeTruthy();
  return { raw: match[1], data: JSON.parse(match[1]) };
}

describe("standalone homepage prerendering", () => {
  it("adds escaped cards, categories, carousel data, and pagination totals without the SPA shell", () => {
    const html = enhanceHomepageHtml(template, input);

    expect(html).toContain('<article class="video-card" data-video-id="abcdefghijk">');
    expect(html).toContain('<article class="video-card" data-video-id="lmnopqrstuv">');
    expect(html).toContain('src="https://example.test/first.jpg"');
    expect(html).toContain("HD · 60 FPS");
    expect(html).toContain('data-category="Outdoor"');
    expect(html).toContain('<a class="category-rail-row"');
    expect(html).toContain('<span class="category-label">');
    expect(html).toContain('<span class="category-rail-count">12K</span>');
    expect(html).toContain('<span class="category-picker-count">12K</span>');
    expect(html).toContain('<p class="category-rail-group-label">Featured</p>');
    expect(html).toContain('id="category-shortcuts"');
    expect(html).toContain('id="category-carousels"');
    expect(html).toContain('data-category-carousel="popular"');
    expect(html).toContain('data-category-carousel="outdoor"');
    expect(html).toContain('data-query="Popular" data-order="most-popular" data-title="Popular"');
    expect(html).toContain('data-query="Outdoor" data-order="most-popular" data-title="Outdoor"');
    expect(html).toContain('data-marquee-data');
    expect(html).not.toContain('id="category-track"');
    expect(html).not.toContain('category-marquee-card');
    expect(html).not.toContain('class="category-rail-content"');
    expect(html).not.toContain('category-featured-panel');
    expect(html).not.toContain('id="quick-categories"');
    expect(html).not.toContain('home-quick-categories');
    expect(html).toContain('data-video-marquee data-query="all" data-order="latest"');
    expect(html).not.toContain('<div id="root"></div>');
    expect(html).not.toContain('/assets/index-');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('<script>alert(1)</script>');

    const embedded = embeddedData(html);
    expect(embedded.data.videos).toHaveLength(2);
    expect(embedded.data.categories).toHaveLength(2);
    expect(embedded.data.totalPages).toBe(4);
    expect(embedded.data.totalCount).toBe(96);
    expect(embedded.data.categoriesResolved).toBe(true);
    expect(embedded.data.videos[1].title).toBe(videos[1].title);
    expect(embedded.raw).not.toContain("</script>");
  });

  it("adds thumbnail dimensions and prioritizes only the first home image", () => {
    const html = enhanceHomepageHtml(template, {
      ...input,
      videos: [videos[0], { ...videos[1], default_thumb: { src: "https://example.test/second.jpg" } }],
    });
    const images = [...html.matchAll(/<img\b[^>]*>/g)].map((match) => match[0]);
    expect(images).toHaveLength(2);
    for (const image of images) {
      expect(image).toContain('width="640"');
      expect(image).toContain('height="360"');
    }
    expect(images[0]).toContain('loading="eager"');
    expect(images[0]).toContain('fetchpriority="high"');
    expect(images[1]).toContain('loading="lazy"');
    expect(images[1]).not.toContain('fetchpriority="high"');
  });

  it("uses a placeholder instead of turning a missing thumbnail into a site URL", () => {
    const html = enhanceHomepageHtml(template, {
      categories: [], videos: [{ id: "abcdefghijk", title: "No thumbnail" }], totalPages: 1, totalCount: 1,
    });
    expect(html).toContain('<div class="thumb-placeholder">');
    expect(html).not.toContain('src="https://freevideos.hyper.co.ke/"');
    expect(embeddedData(html).data.videos[0].default_thumb).toBeUndefined();
  });

  it("is idempotent because every enhanced region retains its markers", () => {
    const once = enhanceHomepageHtml(template, input);
    const twice = enhanceHomepageHtml(once, input);
    expect(twice).toBe(once);
  });

  it("uses offline keyword fallbacks and a useful empty state", () => {
    const html = enhanceHomepageHtml(template, { categories: [], videos: [], totalPages: 1, totalCount: 0 });
    expect(html).toContain('data-category="Popular"');
    expect(html).toContain('data-category="Top Rated"');
    expect(html).toContain("No listings are available right now.");
    expect(embeddedData(html).data.categories).toHaveLength(4);
    expect(embeddedData(html).data.categoriesResolved).toBe(false);
    const featured = html.match(/<section class="featured-feed"[\s\S]*?<\/section>/)?.[0] || "";
    expect(featured).not.toContain("data-marquee-data");
  });

  it("renders every category feed while retaining the full category data and stable placeholders", () => {
    const manyCategories = Array.from({ length: 83 }, (_, index) => ({
      id: `category-${index}`,
      slug: `category-${index}`,
      name: `Category ${index + 1}`,
      count: index + 1,
    }));
    const html = enhanceHomepageHtml(template, {
      categories: manyCategories,
      videos: [],
      totalPages: 1,
      totalCount: 0,
    });

    expect(html.match(/data-category-carousel=/g)).toHaveLength(83);
    expect(embeddedData(html).data.categories).toHaveLength(83);
    expect(html).toContain('id="category-feed-placeholder"');
    expect(html.match(/class="video-card skeleton-card"/g)).toHaveLength(24);
    expect(html).toContain('id="keyword-rows" class="keyword-rows"');
  });

  it("fails clearly instead of silently leaving stale prerendered content", () => {
    const missingMarker = template.replace("<!-- home-marquee -->", "");
    expect(() => enhanceHomepageHtml(missingMarker, input)).toThrow("Missing marked content: <!-- home-marquee -->");
    expect(() => enhanceHomepageHtml(template.replace('data-homepage-data>', 'data-other-data>'), input)).toThrow("Missing homepage data marker");
  });
});

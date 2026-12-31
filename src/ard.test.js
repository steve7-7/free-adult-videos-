import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Agentic Resource Discovery (ARD). The site publishes one manifest at
// /.well-known/ard.json and an identical copy at the predecessor path
// /.well-known/ai-catalog.json, and every HTML document advertises it with a
// rel="ard" link so both current and v0.91 consumers can find it.
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const WELL_KNOWN = path.join(ROOT, "public", ".well-known");
const ARD_PATH = path.join(WELL_KNOWN, "ard.json");
const AI_CATALOG_PATH = path.join(WELL_KNOWN, "ai-catalog.json");
const BASE = "https://freevideos.hyper.co.ke";
const URN = /^urn:air:[a-zA-Z0-9.-]+(:[a-zA-Z0-9._-]+)+$/;

function load(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

describe("Agentic Resource Discovery manifest", () => {
  it("serves the manifest at both the ard.json and ai-catalog.json paths", () => {
    expect(fs.existsSync(ARD_PATH)).toBe(true);
    expect(fs.existsSync(AI_CATALOG_PATH)).toBe(true);
    // Byte-identical so the two paths can never drift apart.
    expect(fs.readFileSync(AI_CATALOG_PATH)).toEqual(fs.readFileSync(ARD_PATH));
  });

  it("publishes a non-empty entries array with valid entry shapes", () => {
    const manifest = load(ARD_PATH);
    expect(Array.isArray(manifest.entries)).toBe(true);
    expect(manifest.entries.length).toBeGreaterThan(0);

    for (const entry of manifest.entries) {
      expect(entry.identifier, `bad identifier: ${entry.identifier}`).toMatch(URN);
      expect(typeof entry.displayName).toBe("string");
      expect(entry.displayName.length).toBeGreaterThan(0);
      expect(entry.type, `bad media type: ${entry.type}`).toContain("/");

      // Exactly one of url / data, per the ARD entry rule.
      expect(Boolean(entry.url) !== Boolean(entry.data)).toBe(true);

      // representativeQueries is a SHOULD with 2-5 examples.
      expect(Array.isArray(entry.representativeQueries)).toBe(true);
      expect(entry.representativeQueries.length).toBeGreaterThanOrEqual(2);
      expect(entry.representativeQueries.length).toBeLessThanOrEqual(5);
    }
  });

  it("points every entry at an absolute URL on the site's own domain", () => {
    for (const entry of load(ARD_PATH).entries) {
      if (!entry.url) continue;
      const url = new URL(entry.url);
      expect(url.protocol).toBe("https:");
      expect(url.hostname).toBe(new URL(BASE).hostname);
    }
  });

  it("names the resources the static deployment actually serves", () => {
    const urls = load(ARD_PATH).entries.map((entry) => entry.url).filter(Boolean);
    expect(urls).toContain(`${BASE}/llms.txt`);
    expect(urls).toContain(`${BASE}/sitemap.xml`);
    expect(urls).toContain(`${BASE}/homepage.html`);
    expect(urls).toContain(`${BASE}/categories.html`);
    expect(urls).toContain(`${BASE}/performers.html`);
  });

  it("advertises the manifest with rel=\"ard\" and rel=\"ai-catalog\" in every document", () => {
    const pages = fs
      .readdirSync(path.join(ROOT, "src", "pages"))
      .filter((name) => name.endsWith(".html"))
      .map((name) => path.join(ROOT, "src", "pages", name));
    pages.push(path.join(ROOT, "index.html"));
    expect(pages.length).toBeGreaterThan(10);

    for (const file of pages) {
      const html = fs.readFileSync(file, "utf8");
      expect(html, `${file} is missing rel="ard"`).toContain('rel="ard" href="/.well-known/ard.json"');
      expect(html, `${file} is missing rel="ai-catalog"`).toContain(
        'rel="ai-catalog" href="/.well-known/ai-catalog.json"',
      );
    }
  });
});

// The catalogue player is the provider's iframe embed, not an HTML5 <video>
// element, so there is no media element to attach a <track kind="captions">
// to. This pins that fact: if a real <video> is ever added, it must ship with
// a captions track.
describe("media playback", () => {
  it("embeds the provider player and declares no HTML5 video element", () => {
    const app = fs.readFileSync(path.join(ROOT, "src", "App.jsx"), "utf8");
    expect(app).toContain("<iframe src={video.embed}");
    expect(app).toContain("title={video.title}");

    const pages = fs.readdirSync(path.join(ROOT, "src", "pages")).filter((n) => n.endsWith(".html"));
    for (const name of pages) {
      const html = fs.readFileSync(path.join(ROOT, "src", "pages", name), "utf8");
      expect(html, `${name} unexpectedly contains a <video> element`).not.toMatch(/<video[\s>]/i);
      expect(html, `${name} unexpectedly contains a <track> element`).not.toMatch(/<track[\s>]/i);
    }
  });
});

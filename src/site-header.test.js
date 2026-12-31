import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { shell, sharedHeader } from "../scripts/generate-seo.mjs";

const controller = fs.readFileSync(path.join(process.cwd(), "public", "site-header.js"), "utf8");
const openWindows = [];

const header = `<!doctype html><html><body class="static-page">
<div class="app-shell react-home-shell">
  <header class="topbar">
    <nav class="nav" id="main-nav" aria-label="Main navigation"><a href="/about.html">About</a></nav>
    <form class="searchbar" id="topbar-search-form" action="/homepage.html" method="get" role="search"><input id="topbar-query" name="q" type="search"></form>
    <button class="mobile-menu" id="mobile-menu" type="button" aria-expanded="false" aria-controls="main-nav"><svg><use href="#icon-menu"></use></svg></button>
    <span id="saved-count">0</span>
  </header>
</div>
</body></html>`;

function boot() {
  const dom = new JSDOM(header, { url: "https://example.test/about.html", runScripts: "outside-only" });
  const { window } = dom;
  openWindows.push(window);
  window.eval(controller);
  window.document.dispatchEvent(new window.Event("DOMContentLoaded"));
  return { window, document: window.document };
}

afterEach(() => {
  while (openWindows.length) openWindows.pop().close();
});

describe("shared standalone header controller", () => {
  it("updates the saved count and toggles the accessible mobile menu", () => {
    const { window, document } = boot();
    window.localStorage.setItem("free-adult-videos-saved", JSON.stringify([{ id: "abcdefghijk" }, { id: "lmnopqrstuv" }]));
    document.dispatchEvent(new window.Event("fav:saved-changed"));
    expect(document.getElementById("saved-count").textContent).toBe("2");

    const button = document.getElementById("mobile-menu");
    const nav = document.getElementById("main-nav");
    button.click();
    expect(nav.classList.contains("open")).toBe(true);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(button.querySelector("use").getAttribute("href")).toBe("#icon-x");

    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(nav.classList.contains("open")).toBe(false);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.querySelector("use").getAttribute("href")).toBe("#icon-menu");
    expect(window.document.activeElement).toBe(button);
  });

  it("keeps search as a native GET form to the canonical homepage", () => {
    const { document } = boot();
    const form = document.getElementById("topbar-search-form");
    expect(form.getAttribute("action")).toBe("/homepage.html");
    expect(form.getAttribute("method")).toBe("get");
    expect(form.getAttribute("role")).toBe("search");
    expect(document.getElementById("topbar-query").name).toBe("q");
  });

  it("dismisses the catalogue submenu with Escape or an outside click", () => {
    const { window, document } = boot();
    const menu = document.createElement("details");
    menu.className = "catalogue-menu";
    menu.innerHTML = "<summary>Browse</summary><div class=\"catalogue-menu-links\"><a href=\"/recently-added.html\">Recently added</a></div>";
    document.getElementById("main-nav").appendChild(menu);

    menu.open = true;
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(menu.open).toBe(false);

    menu.open = true;
    document.body.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    expect(menu.open).toBe(false);
  });

  it("reuses the same header in generated static pages", () => {
    const html = shell({
      title: "Generated page",
      description: "Generated page description",
      canonical: "https://freevideos.hyper.co.ke/category/test/",
      body: '<main class="wrap"><h1>Generated page</h1></main>',
    });
    expect(html).toContain(sharedHeader);
    expect(html).toContain('<header class="topbar">');
    expect(html).toContain('class="catalogue-menu"');
    expect(html).toContain('href="/trending-this-month.html"');
    expect(html).toContain('<script src="/site-header.js" defer></script>');
    expect(html).not.toContain('<header class="site">');
  });
});

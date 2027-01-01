import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { homeAliasRedirectHtml } from "../scripts/generate-seo.mjs";

const rootShell = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");
const canonicalHome = fs.readFileSync(path.join(process.cwd(), "src", "pages", "homepage.html"), "utf8");

describe("homepage canonicalization", () => {
  it("keeps one self-canonical on the standalone home page", () => {
    const canonicals = canonicalHome.match(/<link rel="canonical"/g) || [];
    expect(canonicals).toHaveLength(1);
    expect(canonicalHome).toContain('<link rel="canonical" href="https://freevideos.hyper.co.ke/homepage.html">');
    expect(canonicalHome).toContain('<meta name="robots" content="index,follow,max-image-preview:large">');
  });

  it("includes a static h1 within the root page body", () => {
    const body = rootShell.match(/<body>([\s\S]*?)<\/body>/)?.[1] || "";
    expect(body).toContain("<h1>Free Adult Videos</h1>");
  });

  it("removes the alternate root shell's conflicting canonical signal", () => {
    expect(rootShell).not.toContain('rel="canonical"');
    expect(rootShell).toContain('<meta name="robots" content="noindex,follow" />');
    expect(rootShell).toContain('data-home-redirect');
    expect(rootShell).toContain('pathname === "/homepage"');
  });

  it("emits a crawlable alias redirect without publishing duplicate content", () => {
    const html = homeAliasRedirectHtml();
    expect(html).toContain('<meta http-equiv="refresh" content="0; url=/homepage.html" />');
    expect(html).toContain('href="/homepage.html"');
    expect(html).not.toContain('rel="canonical"');
    expect(html).not.toContain('id="root"');
    expect(html).toContain('window.location.replace("/index.html"');
    expect(html.indexOf("window.location.replace")).toBeLessThan(html.indexOf('http-equiv="refresh"'));
  });

  it("preserves alias queries and sends legacy hashes through the SPA", () => {
    const script = homeAliasRedirectHtml().match(/<script>([\s\S]*?)<\/script>/)?.[1];
    expect(script).toBeTruthy();
    const redirectFor = (url) => {
      const current = new URL(url, "https://freevideos.hyper.co.ke");
      const calls = [];
      vm.runInNewContext(script, {
        window: { location: { hash: current.hash, search: current.search, replace: (target) => calls.push(target) } },
      });
      return calls[0];
    };
    expect(redirectFor("/homepage/?q=Outdoor")).toBe("/homepage.html?q=Outdoor");
    expect(redirectFor("/homepage/#/?q=Outdoor")).toBe("/homepage.html?q=Outdoor");
    expect(redirectFor("/homepage/#/video/abcdefghijk")).toBe("/index.html#/video/abcdefghijk");
    expect(redirectFor("/homepage/#/performers")).toBe("/index.html#/performers");
    expect(redirectFor("/homepage/#/saved/")).toBe("/index.html#/saved/");
  });
});

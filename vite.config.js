import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import catalogueHandler from "./api/catalogue.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = path.join(ROOT, "src", "pages");

// Standalone static pages in src/pages/*.html (about, privacy, terms,
// contact, report). They are linked from the app footer (App.jsx) and the
// SEO sitemap (scripts/generate-seo.mjs) as /<name>.html, so they must be:
//   - served in dev/preview (otherwise Vite's SPA fallback returns index.html)
//   - copied verbatim to dist/ on build (otherwise they 404 in production)
// The clean URL /<name> is accepted too and serves the same file; the
// canonical URL in each page remains the .html form.
function staticPageFile(pathname) {
  if (!pathname.startsWith("/")) return null;
  let name = pathname.slice(1).replace(/\/+$/, "");
  if (name.endsWith(".html")) name = name.slice(0, -".html".length);
  // Single path segment, word characters only — no traversal, no SPA routes
  // (/watch/…, /performers, /saved, /category/… are handled by the app).
  if (!name || name.includes("/") || !/^[a-z0-9-]+$/i.test(name)) return null;
  return path.join(PAGES_DIR, `${name}.html`);
}

function staticPagesMiddleware(req, res, next) {
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  let pathname;
  try {
    pathname = new URL(req.url, "http://localhost").pathname;
  } catch {
    return next();
  }
  const file = staticPageFile(pathname);
  if (!file) return next();
  fs.readFile(file, (error, data) => {
    if (error) return next(); // no such page — fall through to the SPA
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    res.end(req.method === "HEAD" ? undefined : data);
  });
}

function staticPagesPlugin() {
  return {
    name: "static-pages",
    configureServer(server) {
      server.middlewares.use(staticPagesMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(staticPagesMiddleware);
    },
    closeBundle() {
      // `vite build` output: copy src/pages/*.html -> dist/<name>.html.
      // Runs on every build (incl. Vercel/GitHub Pages), before
      // scripts/generate-seo.mjs writes the sitemap that lists these URLs.
      const outDir = path.join(ROOT, "dist");
      try {
        fs.mkdirSync(outDir, { recursive: true });
        for (const entry of fs.readdirSync(PAGES_DIR)) {
          if (entry.endsWith(".html")) {
            fs.copyFileSync(path.join(PAGES_DIR, entry), path.join(outDir, entry));
          }
        }
      } catch (error) {
        console.warn(`static-pages: could not copy src/pages to dist/ (${error.message})`);
      }
    },
  };
}

// Adapts Node's req/res to the small interface the Vercel-style handler
// in api/catalogue.js expects (req.method, req.query, res.statusCode,
// res.setHeader, res.end), so the same function runs in dev, preview and Vercel.
function catalogueApiMiddleware(req, res) {
  try {
    const url = new URL(req.url, "http://localhost");
    req.query = Object.fromEntries(url.searchParams.entries());
    return catalogueHandler(req, res);
  } catch (error) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Local API bridge failed." }));
  }
}

function catalogueApiPlugin() {
  return {
    name: "catalogue-api",
    configureServer(server) {
      server.middlewares.use("/api/catalogue", catalogueApiMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use("/api/catalogue", catalogueApiMiddleware);
    },
  };
}

export default defineConfig({
  plugins: [react(), catalogueApiPlugin(), staticPagesPlugin()],
  server: { host: "0.0.0.0", port: 5173, allowedHosts: true },
  preview: { host: "0.0.0.0", port: 4173, allowedHosts: true },
});

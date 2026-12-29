// Browser API client shared by the React app and the standalone catalogue
// directory. The categories request prefers the same-origin serverless/dev
// bridge when available, then falls back to the provider for GitHub Pages.
const API_BASE = "https://www.eporner.com/api/v2";
const CATALOGUE_BRIDGE = "/api/catalogue";

async function get(path, params = {}) {
  const query = new URLSearchParams({ format: "json" });
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    query.set(key, String(value));
  }
  let response;
  try {
    response = await fetch(`${API_BASE}${path}?${query.toString()}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    if (error.name === "TimeoutError") throw new Error("The catalogue took too long to respond. Please try again.");
    if (error.name === "AbortError") throw new Error("The request was cancelled.");
    throw new Error("Could not connect to the catalogue. Check your connection and try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 429) throw new Error("Too many requests. Please wait a moment and try again.");
    throw new Error(data?.error || `The catalogue returned an error (${response.status}).`);
  }
  if (!data || typeof data !== "object") throw new Error("The catalogue returned an unreadable response. Please try again.");
  return data;
}

export function searchVideos({ query = "all", page = 1, perPage = 24, order = "latest", minLength, maxLength } = {}) {
  return get("/video/search/", {
    query: query.trim() || "all", page, per_page: perPage, order,
    thumbs: "default", thumbsize: "medium", min_length: minLength, max_length: maxLength,
    fields: "categories",
  });
}

export async function getCategories() {
  const query = new URLSearchParams({ action: "categories", format: "json" });
  try {
    const response = await fetch(`${CATALOGUE_BRIDGE}?${query.toString()}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error("The catalogue bridge is unavailable.");
    const data = await response.json().catch(() => null);
    if (!data || typeof data !== "object") throw new Error("The catalogue bridge returned an unreadable response.");
    return data;
  } catch {
    // GitHub Pages has no serverless function. Its SPA fallback can also return
    // HTML with a 200 status, so validate the JSON before using the bridge.
    return get("/categories/");
  }
}

export async function getVideoById(id) {
  if (!/^[A-Za-z0-9]{11}$/.test(id)) throw new Error("That video link is not valid.");
  const data = await get("/video/id/", {
    id, thumbs: "default", thumbsize: "big",
    fields: "categories,pornstars,quality",
  });
  if (Array.isArray(data)) return data[0] || null;
  if (Array.isArray(data.videos)) return data.videos[0] || null;
  return data.video || data || null;
}

export function getPerformers({ page = 1, perPage = 36 } = {}) {
  return get("/pornstars/", { page, per_page: perPage });
}

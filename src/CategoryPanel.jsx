import { useState } from "react";
import { ArrowUpRight, Search, X } from "lucide-react";

const FALLBACK_CATEGORIES = [
  { id: "suggest-trending", name: "Trending" },
  { id: "suggest-popular", name: "Popular" },
  { id: "suggest-new", name: "New releases" },
  { id: "suggest-rated", name: "Top rated" },
  { id: "suggest-recent", name: "Recently added" },
  { id: "suggest-most-popular", name: "Most popular" },
  { id: "suggest-longest", name: "Longest" },
  { id: "suggest-shortest", name: "Shortest" },
  { id: "suggest-weekly", name: "Trending this week" },
  { id: "suggest-monthly", name: "Trending this month" },
];

function formatCategoryCount(category) {
  const value = category.videos ?? category.count ?? category.total_videos ?? category.total_count;
  if ((typeof value !== "number" && typeof value !== "string") || String(value).trim() === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return new Intl.NumberFormat("en", {
    notation: number >= 10000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(number);
}

function CategoryItem({ category, showCount, onBrowse }) {
  const name = String(category.name).trim();
  const label = name.startsWith("#") ? name : `#${name}`;
  const count = showCount ? formatCategoryCount(category) : null;
  return (
    <button
      type="button"
      className="category-item"
      onClick={() => onBrowse(name.replace(/^#/, ""))}
      aria-label={`Browse ${name.replace(/^#/, "")}`}
    >
      <span className="category-letter" aria-hidden="true">{name.replace(/^#/, "").charAt(0).toUpperCase()}</span>
      <span className="category-item-name">{label}</span>
      {count !== null && <span className="category-count">{count}</span>}
    </button>
  );
}

export default function CategoryPanel({ categories = [], error, onRetry, onBrowse, onBrowseAll }) {
  const [categoryTerm, setCategoryTerm] = useState("");
  const [showAllCategories, setShowAllCategories] = useState(false);
  const sourceCategories = (categories.length ? categories : FALLBACK_CATEGORIES)
    .filter((category) => category && category.name);
  const normalizedTerm = categoryTerm.trim().toLowerCase();
  const filteredCategories = sourceCategories.filter((category) =>
    String(category.name).toLowerCase().includes(normalizedTerm),
  );
  const featuredCategories = filteredCategories.slice(0, 6);
  const feedCategories = filteredCategories.slice(6);
  const visibleFeedCategories = showAllCategories || normalizedTerm
    ? feedCategories
    : feedCategories.slice(0, 12);

  function toggleAllKeywords() {
    if (showAllCategories && !normalizedTerm) {
      setShowAllCategories(false);
      return;
    }
    setCategoryTerm("");
    setShowAllCategories(true);
  }

  return (
    <section className="category-section" aria-labelledby="category-panel-title">
      <div className="category-panel">
        <h2 id="category-panel-title" className="sr-only">Popular categories</h2>
        <div className="category-panel-search">
          <label className="category-search">
            <Search size={20} aria-hidden="true" />
            <input
              value={categoryTerm}
              onChange={(event) => setCategoryTerm(event.target.value)}
              placeholder="Find a category"
              aria-label="Find a category"
            />
          </label>
          <button
            type="button"
            className="category-clear"
            onClick={() => setCategoryTerm("")}
            aria-label="Clear category search"
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div className="category-load-error" role="status">
            {error} <button type="button" onClick={onRetry}>Retry</button> · Showing suggested searches instead.
          </div>
        )}

        {filteredCategories.length > 0 ? (
          <>
            <div className="category-group-label">Featured</div>
            <div className="category-list">
              {featuredCategories.map((category) => (
                <CategoryItem key={category.id ?? category.name} category={category} onBrowse={onBrowse} />
              ))}
            </div>

            {feedCategories.length > 0 && (
              <>
                <div className="category-group-label category-feed-label">In this feed</div>
                <div className="category-list">
                  {visibleFeedCategories.map((category) => (
                    <CategoryItem
                      key={category.id ?? category.name}
                      category={category}
                      showCount
                      onBrowse={onBrowse}
                    />
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <p className="category-empty">No matching categories. Try another search.</p>
        )}

        <div className="category-actions">
          <button
            type="button"
            className="category-action category-action-primary"
            onClick={toggleAllKeywords}
            aria-pressed={showAllCategories}
          >
            <span>{showAllCategories && !normalizedTerm ? "Fewer keywords" : "All keywords"}</span>
            <ArrowUpRight size={18} aria-hidden="true" />
          </button>
          <a className="category-action" href="/category/">
            <span>Category pages</span>
            <ArrowUpRight size={18} aria-hidden="true" />
          </a>
          <button
            type="button"
            className="category-action category-action-wide"
            onClick={() => {
              setCategoryTerm("");
              setShowAllCategories(false);
              onBrowseAll();
            }}
          >
            <span>Browse all videos</span>
            <ArrowUpRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, LayoutGrid, Search, X } from "lucide-react";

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
  const value = Array.isArray(category.videos)
    ? category.videos.length
    : category.videos ?? category.count ?? category.video_count ?? category.videos_count ?? category.total_videos ?? category.total_count ?? category.total;
  if ((typeof value !== "number" && typeof value !== "string") || String(value).trim() === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return new Intl.NumberFormat("en", {
    notation: number >= 10000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(number);
}

function CategoryItem({ category, showCount = false, onBrowse, card = false }) {
  const name = String(category.name).trim();
  const plainName = name.replace(/^#/, "");
  const label = name.startsWith("#") ? name : `#${name}`;
  const count = showCount ? formatCategoryCount(category) : null;
  return (
    <button
      type="button"
      className={`category-item${card ? " category-card" : ""}`}
      onClick={() => onBrowse?.(plainName)}
      aria-label={`Browse ${plainName}`}
    >
      <span className="category-letter" aria-hidden="true">{plainName.charAt(0).toUpperCase()}</span>
      <span className="category-item-name">{label}</span>
      {count !== null && <span className="category-count">{count}</span>}
    </button>
  );
}

function CategoryGroup({ label, categories, onBrowse, showCount = false, className = "" }) {
  return (
    <div className={`category-group ${className}`.trim()}>
      <div className="category-group-label">{label}</div>
      <div className="category-list">
        {categories.map((category) => (
          <CategoryItem
            key={category.id ?? category.name}
            category={category}
            showCount={showCount}
            onBrowse={onBrowse}
          />
        ))}
      </div>
    </div>
  );
}

export default function CategoryPanel({ categories = [], error, onRetry, onBrowse, onBrowseAll }) {
  const [categoryTerm, setCategoryTerm] = useState("");
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const drawerRef = useRef(null);
  const closeButtonRef = useRef(null);
  const previousFocusRef = useRef(null);

  const sourceCategories = (Array.isArray(categories) && categories.length ? categories : FALLBACK_CATEGORIES)
    .filter((category) => category && category.name && String(category.name).trim());
  const normalizedTerm = categoryTerm.trim().toLowerCase();
  const filteredCategories = sourceCategories.filter((category) =>
    String(category.name).toLowerCase().includes(normalizedTerm),
  );
  const featuredCategories = filteredCategories.slice(0, 6);
  const feedCategories = filteredCategories.slice(6);
  const visibleFeedCategories = showAllCategories || normalizedTerm
    ? feedCategories
    : feedCategories.slice(0, 12);
  const inlineCategories = sourceCategories.slice(0, 6);

  function openDrawer() {
    previousFocusRef.current = document.activeElement;
    setIsOpen(true);
  }

  function closeDrawer() {
    setIsOpen(false);
    previousFocusRef.current?.focus?.();
  }

  useEffect(() => {
    if (!isOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus(), 0);

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeDrawer();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = drawerRef.current?.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  function toggleAllKeywords() {
    if (showAllCategories && !normalizedTerm) {
      setShowAllCategories(false);
      return;
    }
    setCategoryTerm("");
    setShowAllCategories(true);
  }

  function browseFromDrawer(name) {
    closeDrawer();
    onBrowse?.(name);
  }

  function renderError() {
    if (!error) return null;
    return (
      <div className="category-load-error" role="status">
        {error} <button type="button" onClick={onRetry}>Retry</button> · Showing suggested searches instead.
      </div>
    );
  }

  return (
    <section className="category-section" aria-labelledby="category-section-title">
      <div className="category-section-heading">
        <div>
          <span className="eyebrow">BROWSE BY TOPIC</span>
          <h2 id="category-section-title">Explore categories</h2>
          <p>Find a topic, then jump straight into the catalogue.</p>
        </div>
        <button
          type="button"
          className="category-browser-trigger"
          onClick={openDrawer}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
        >
          <LayoutGrid size={17} aria-hidden="true" />
          <span>Open category browser</span>
          <ArrowUpRight size={17} aria-hidden="true" />
        </button>
      </div>

      {renderError()}

      <div className="category-card-grid">
        {inlineCategories.map((category) => (
          <CategoryItem
            key={category.id ?? category.name}
            category={category}
            showCount
            card
            onBrowse={onBrowse}
          />
        ))}
      </div>

      {isOpen && (
        <div
          className="category-drawer-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeDrawer();
          }}
        >
          <aside
            ref={drawerRef}
            className="category-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="category-drawer-title"
          >
            <div className="category-drawer-header">
              <div>
                <span className="eyebrow">BROWSE BY TOPIC</span>
                <h2 id="category-drawer-title">Categories</h2>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                className="category-drawer-close"
                onClick={closeDrawer}
                aria-label="Close category browser"
              >
                <X size={22} aria-hidden="true" />
              </button>
            </div>

            <div className="category-panel category-drawer-panel">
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

              {renderError()}

              {filteredCategories.length > 0 ? (
                <>
                  <CategoryGroup
                    label="Featured"
                    categories={featuredCategories}
                    onBrowse={browseFromDrawer}
                  />
                  {feedCategories.length > 0 && (
                    <CategoryGroup
                      label="In this feed"
                      categories={visibleFeedCategories}
                      onBrowse={browseFromDrawer}
                      showCount
                      className="category-feed-label"
                    />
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
                <a className="category-action" href="/category/" onClick={closeDrawer}>
                  <span>Category pages</span>
                  <ArrowUpRight size={18} aria-hidden="true" />
                </a>
                <button
                  type="button"
                  className="category-action category-action-wide"
                  onClick={() => {
                    setCategoryTerm("");
                    setShowAllCategories(false);
                    closeDrawer();
                    onBrowseAll?.();
                  }}
                >
                  <span>Browse all videos</span>
                  <ArrowUpRight size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}

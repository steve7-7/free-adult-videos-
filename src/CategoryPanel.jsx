import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  LayoutGrid,
  LayoutList,
  Loader2,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import CategoryLabel from "./CategoryLabel";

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

function categoryKey(value) {
  return String(value || "")
    .trim()
    .replace(/^#/, "")
    .toLowerCase()
    .replace(/[\s-]+/g, "");
}

function numericCategoryCount(value) {
  if ((typeof value !== "number" && typeof value !== "string") || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, number) : null;
}

function rawCategoryCount(category) {
  if (!category || typeof category !== "object") return null;
  const values = [
    category.count,
    Array.isArray(category.videos) ? category.videos.length : category.videos,
    category.video_count,
    category.videos_count,
    category.total_videos,
    category.total_count,
    category.total,
  ];
  const counts = values.map(numericCategoryCount).filter((value) => value !== null);
  return counts.length ? Math.max(...counts) : null;
}

function formatCategoryCount(count) {
  const number = numericCategoryCount(count);
  if (number === null) return null;
  return new Intl.NumberFormat("en", {
    notation: number >= 10000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(number);
}

// Adapted from the reusable rail component: normalize provider categories,
// merge duplicates case-insensitively, and retain the largest available count.
function normalizeCategories(categories) {
  const map = new Map();
  for (const category of categories) {
    if (!category || typeof category !== "object") continue;
    const name = String(category.name || "").trim().replace(/^#/, "");
    const key = categoryKey(name);
    if (!name || !key) continue;
    const previous = map.get(key);
    map.set(key, {
      ...previous,
      ...category,
      name,
      key,
      count: Math.max(numericCategoryCount(previous?.count) ?? 0, rawCategoryCount(category) ?? 0),
      featured: Boolean(previous?.featured || category.featured),
    });
  }
  const items = [...map.values()];
  // The existing panel treats the first six as featured when the provider does
  // not supply featured flags. Keep that useful fallback while honoring flags.
  const hasFeatured = items.some((item) => item.featured);
  return items.map((item, index) => ({
    ...item,
    featured: hasFeatured ? item.featured : index < 6,
  }));
}

function CategoryRailRow({ item, active, loading, onSelect }) {
  const selected = active === item.key;
  const count = formatCategoryCount(item.count ?? 0);
  return (
    <button
      type="button"
      className={`category-rail-row${selected ? " is-selected" : ""}`}
      aria-pressed={selected}
      aria-label={`Browse ${item.name}`}
      onClick={() => onSelect(item.name)}
    >
      <CategoryLabel category={item} className="category-rail-label" />
      {loading ? (
        <Loader2 role="img" aria-label="Loading clips" className="category-rail-loading" />
      ) : count && item.count > 0 ? (
        <span className="category-rail-count">{count}</span>
      ) : null}
    </button>
  );
}

function CategoryRail({
  groups,
  activeKey,
  totalClips,
  search,
  isLoading,
  onSearch,
  onSelect,
  onClose,
  onToggleAll,
  onBrowseAll,
  showAllCategories,
  className = "",
}) {
  const active = categoryKey(activeKey);
  const allActive = !active;
  const visibleItems = groups.visible;

  const row = (item) => (
    <CategoryRailRow
      key={item.key}
      item={item}
      active={active}
      loading={isLoading(item.key)}
      onSelect={onSelect}
    />
  );

  return (
    <nav aria-label="Categories" className={`category-rail ${className}`.trim()}>
      {!onClose && (
        <div className="category-rail-heading">
          <h2>Categories</h2>
          <p>{visibleItems.length} tags{totalClips > 0 ? ` · ${formatCategoryCount(totalClips)} clips` : ""}</p>
        </div>
      )}

      <div className="category-rail-search">
        <div className="category-rail-search-field">
          <Search aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Find a category"
            aria-label="Find a category"
          />
          {search && (
            <button type="button" onClick={() => onSearch("")} aria-label="Clear category search">
              <X aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="category-rail-list">
        <button
          type="button"
          aria-pressed={allActive}
          onClick={() => onSelect("")}
          className={`category-rail-row category-rail-all${allActive ? " is-selected" : ""}`}
        >
          <span className="category-rail-all-icon" aria-hidden="true"><Sparkles /></span>
          <span className="category-rail-name">All videos</span>
          {totalClips > 0 && <span className="category-rail-count">{formatCategoryCount(totalClips)}</span>}
        </button>

        {groups.searching ? (
          visibleItems.length > 0 ? visibleItems.map(row) : (
            <p className="category-rail-empty">No category matches “{search.trim()}”.</p>
          )
        ) : (
          <>
            {groups.featured.length > 0 && <p className="category-rail-group-label">Featured</p>}
            {groups.featured.map(row)}

            {groups.withClips.length > 0 && <p className="category-rail-group-label">In this feed</p>}
            {groups.withClips.map(row)}

            <p className="category-rail-group-label">All categories</p>
            {groups.rest.map(row)}
            {groups.rest.length === 0 && (
              <p className="category-rail-empty">Every category already has clips in this feed.</p>
            )}
          </>
        )}
      </div>

      <div className="category-rail-actions">
        <button
          type="button"
          className="category-action category-rail-action category-rail-action-primary"
          onClick={onToggleAll}
          aria-pressed={showAllCategories}
        >
          <span>{showAllCategories && !search.trim() ? "Fewer keywords" : "All keywords"}</span>
          <ArrowUpRight aria-hidden="true" />
        </button>
        <a className="category-action category-rail-action" href="/categories.html" onClick={onClose}>
          <span>Category directory</span>
          <ArrowUpRight aria-hidden="true" />
        </a>
        <button
          type="button"
          className="category-action category-rail-action category-rail-action-wide"
          onClick={onBrowseAll}
        >
          <span>Browse all videos</span>
          <ArrowUpRight aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

// The earlier card-based panel is kept as a separate, visible companion to
// the newer rail. It uses the same category data and browse callback, while
// the rail retains its own search, grouping, and drawer behavior.
function CategoryCardPanel({ categories, onBrowse, onOpenBrowser, isOpen = false }) {
  return (
    <section className="category-card-panel" aria-labelledby="category-card-panel-title">
      <div className="category-card-panel-heading">
        <div>
          <span className="eyebrow">FEATURED TOPICS</span>
          <h3 id="category-card-panel-title">Featured categories</h3>
        </div>
        <button
          type="button"
          className="category-card-panel-all"
          onClick={onOpenBrowser}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-controls="category-drawer"
        >
          <span>All categories</span>
          <ArrowUpRight size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="category-card-grid">
        {categories.map((category) => (
          <button
            key={category.key}
            type="button"
            className="category-item category-card"
            aria-label={`Featured ${category.name}`}
            onClick={() => onBrowse(category.name)}
          >
            <CategoryLabel category={category} />
            {category.count > 0 && <span className="category-count">{formatCategoryCount(category.count)}</span>}
          </button>
        ))}
      </div>
    </section>
  );
}

export default function CategoryPanel({
  categories = [],
  error,
  onRetry,
  onBrowse,
  onBrowseAll,
  activeKey = "",
  totalClips = 0,
  isLoading,
}) {
  const [search, setSearch] = useState("");
  const [showAllCategories, setShowAllCategories] = useState(true);
  const [isOpen, setIsOpen] = useState(false);
  const drawerRef = useRef(null);
  const closeButtonRef = useRef(null);
  const previousFocusRef = useRef(null);

  const items = useMemo(() => {
    const source = Array.isArray(categories) && categories.length ? categories : FALLBACK_CATEGORIES;
    const normalized = normalizeCategories(source);
    return normalized.length ? normalized : normalizeCategories(FALLBACK_CATEGORIES);
  }, [categories]);

  const groups = useMemo(() => {
    const term = categoryKey(search);
    const visible = items.filter((item) =>
      !term || categoryKey(item.name).includes(term),
    );
    const others = visible.filter((item) => !item.featured);
    const byCount = (a, b) =>
      (b.count ?? 0) - (a.count ?? 0) || a.name.localeCompare(b.name);
    const withClips = others.filter((item) => (item.count ?? 0) > 0).sort(byCount);
    const rest = others.filter((item) => (item.count ?? 0) === 0).sort(byCount);
    const showAll = showAllCategories || Boolean(term);
    return {
      featured: visible.filter((item) => item.featured),
      withClips: showAll ? withClips : withClips.slice(0, 12),
      rest: showAll ? rest : rest.slice(0, 12),
      searching: Boolean(term),
      visible,
    };
  }, [items, search, showAllCategories]);

  const shortcuts = items.slice(0, 12);
  const inlineCategories = items.slice(0, 12);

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

  function selectCategory(name) {
    if (!name) {
      browseAll();
      return;
    }
    onBrowse?.(name);
    if (isOpen) {
      setSearch("");
      setShowAllCategories(true);
      closeDrawer();
    }
  }

  function browseAll() {
    setSearch("");
    setShowAllCategories(true);
    if (isOpen) closeDrawer();
    onBrowseAll?.();
  }

  function toggleAllKeywords() {
    if (showAllCategories && !search.trim()) {
      setShowAllCategories(false);
      return;
    }
    setSearch("");
    setShowAllCategories(true);
  }

  function renderError() {
    if (!error) return null;
    return (
      <div className="category-load-error" role="status">
        {error} <button type="button" onClick={onRetry}>Retry</button> · Showing suggested searches instead.
      </div>
    );
  }

  const normalizedActiveKey = categoryKey(activeKey);
  const railProps = {
    groups,
    activeKey: normalizedActiveKey,
    totalClips,
    search,
    isLoading: typeof isLoading === "function" ? isLoading : () => Boolean(isLoading),
    onSearch: setSearch,
    onSelect: selectCategory,
    onToggleAll: toggleAllKeywords,
    onBrowseAll: browseAll,
    showAllCategories,
  };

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
          className="category-browser-trigger category-heading-trigger"
          onClick={openDrawer}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-controls="category-drawer"
        >
          <LayoutGrid size={17} aria-hidden="true" />
          <span>Open category browser</span>
          <ArrowUpRight size={17} aria-hidden="true" />
        </button>
      </div>

      {renderError()}

      <div className="category-panel-layout">
        <aside className="category-rail-desktop" aria-label="Category rail">
          <CategoryRail {...railProps} />
        </aside>

        <div className="category-rail-content">
          <CategoryCardPanel
            categories={inlineCategories}
            onBrowse={selectCategory}
            onOpenBrowser={openDrawer}
            isOpen={isOpen}
          />
        </div>

        <div className="category-mobile">
          <button
            type="button"
            className="category-mobile-trigger"
            onClick={openDrawer}
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            aria-controls="category-drawer"
          >
            <span><LayoutList aria-hidden="true" />Categories</span>
            <span>{items.length}</span>
          </button>
          <nav className="category-shortcuts" aria-label="Category shortcuts">
            <button
              type="button"
              className={!normalizedActiveKey ? "is-selected" : ""}
              onClick={() => selectCategory("")}
            >
              All
            </button>
            {shortcuts.map((item) => (
              <button
                key={item.key}
                type="button"
                className={normalizedActiveKey === item.key ? "is-selected" : ""}
                onClick={() => selectCategory(item.name)}
              >
                #{item.name}
              </button>
            ))}
            <button
              type="button"
              onClick={openDrawer}
              aria-haspopup="dialog"
              aria-expanded={isOpen}
              aria-controls="category-drawer"
            >More</button>
          </nav>
        </div>
      </div>

      {isOpen && (
        <div
          className="category-drawer-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeDrawer();
          }}
        >
          <aside
            id="category-drawer"
            ref={drawerRef}
            className="category-drawer category-rail-drawer"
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
            <div className="category-drawer-panel category-rail-panel">
              {renderError()}
              <CategoryRail {...railProps} onClose={closeDrawer} />
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}

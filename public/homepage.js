(function () {
  "use strict";

  var API = "https://www.eporner.com/api/v2";
  var HOME = "/homepage.html";
  var PAGE_SIZE = 24;
  var DEFAULT_SORT = "latest";
  var SORTS = ["latest", "most-popular", "top-rated", "top-weekly", "top-monthly", "longest", "shortest"];
  var DURATIONS = ["all", "short", "medium", "long"];
  var FALLBACK_CATEGORIES = [
    { name: "Popular", slug: "popular" },
    { name: "Trending", slug: "trending" },
    { name: "Recently Added", slug: "recently-added" },
    { name: "Top Rated", slug: "top-rated" }
  ];

  function byId(id) { return document.getElementById(id); }
  var grid = byId("video-grid");
  if (!grid) return;

  var els = {
    form: byId("homepage-search-form"),
    topbarForm: byId("topbar-search-form"),
    query: byId("homepage-query"),
    topbarQuery: byId("topbar-query"),
    sort: byId("homepage-order"),
    duration: byId("homepage-duration"),
    clearDuration: byId("clear-duration"),
    quick: byId("quick-categories"),
    picker: byId("category-picker"),
    pickerGrid: byId("category-picker-grid"),
    pickerSearch: byId("category-search"),
    pickerEmpty: byId("category-picker-empty"),
    openPicker: byId("open-category-picker"),
    closePicker: byId("close-category-picker"),
    categoryCount: byId("category-count"),
    pickerCategoryCount: byId("picker-category-count"),
    categoryStatus: byId("category-status"),
    keywordRows: byId("keyword-rows"),
    resultsTitle: byId("results-title"),
    resultsDescription: byId("results-description"),
    resultsCount: byId("results-count"),
    share: byId("share-category"),
    shareStatus: byId("share-status"),
    error: byId("homepage-error"),
    errorMessage: byId("homepage-error-message"),
    errorNote: byId("homepage-error-note"),
    retry: byId("retry-search"),
    loading: byId("homepage-loading"),
    empty: byId("homepage-empty"),
    reset: byId("reset-search"),
    refresh: byId("refresh-status"),
    pagination: byId("pagination"),
    previous: byId("previous-page"),
    next: byId("next-page"),
    pageStatus: byId("page-status"),
    ageNotice: byId("age-notice"),
    ageConfirm: byId("age-confirm"),
    rail: byId("category-rail-list"),
    railSearch: byId("category-rail-search"),
    mobileMenu: byId("mobile-menu"),
    mainNav: byId("main-nav"),
    savedCount: byId("saved-count"),
    mobileCategoryCount: byId("mobile-category-count")
  };

  var state = {
    query: "all",
    sort: DEFAULT_SORT,
    page: 1,
    duration: "all",
    videos: [],
    categories: FALLBACK_CATEGORIES.slice(),
    totalPages: 1,
    totalCount: 0,
    loading: false,
    error: false,
    loadedKey: ""
  };
  var requestNumber = 0;
  var previousFocus = null;
  var saved = loadSaved();

  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function icon(name) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    var use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", "#icon-" + name);
    svg.appendChild(use);
    return svg;
  }

  function compact(value) {
    var number = Number(value) || 0;
    return new Intl.NumberFormat("en", {
      notation: number >= 10000 ? "compact" : "standard",
      maximumFractionDigits: 1
    }).format(number);
  }

  function loadSaved() {
    try {
      var value = JSON.parse(localStorage.getItem("free-adult-videos-saved") || localStorage.getItem("afterdark-saved") || "[]");
      return Array.isArray(value) ? value.filter(function (video) { return video && video.id; }) : [];
    } catch (error) {
      return [];
    }
  }

  function persistSaved() {
    try { localStorage.setItem("free-adult-videos-saved", JSON.stringify(saved)); } catch (error) { /* Storage can be unavailable in private browsing. */ }
  }

  function updateSavedCount() {
    if (els.savedCount) els.savedCount.textContent = String(saved.length);
  }

  function isSaved(id) {
    return saved.some(function (video) { return video.id === id; });
  }

  function refreshSaveButton(button, video) {
    var selected = isSaved(video.id);
    var title = video.title || "Untitled listing";
    button.classList.toggle("is-saved", selected);
    button.setAttribute("aria-label", selected ? "Remove " + title + " from saved listings" : "Save " + title);
    button.setAttribute("aria-pressed", String(selected));
    var svg = button.querySelector("svg");
    if (svg) svg.style.fill = selected ? "currentColor" : "none";
  }

  function toggleSave(video, button) {
    var index = saved.findIndex(function (item) { return item.id === video.id; });
    if (index >= 0) saved.splice(index, 1);
    else saved = [video].concat(saved);
    persistSaved();
    document.querySelectorAll('[data-video-id="' + video.id + '"] .save-btn').forEach(function (candidate) {
      refreshSaveButton(candidate, video);
    });
    if (button) refreshSaveButton(button, video);
    updateSavedCount();
    document.dispatchEvent(new CustomEvent("fav:saved-changed", { detail: { video: video, saved: saved.slice() } }));
  }

  function validVideos(videos) {
    var seen = new Set();
    return (Array.isArray(videos) ? videos : []).filter(function (video) {
      if (!video || !/^[A-Za-z0-9]{11}$/.test(video.id || "") || seen.has(video.id)) return false;
      seen.add(video.id);
      return true;
    });
  }

  function normalizeCategories(categories) {
    var map = new Map();
    (Array.isArray(categories) ? categories : []).forEach(function (category) {
      if (!category) return;
      var name = String(category.name || "").trim().replace(/^#/, "");
      var slug = String(category.slug || "").trim();
      if (!name || !slug || ["teen", "teens"].includes(slug.toLowerCase())) return;
      var key = name.toLowerCase();
      var previous = map.get(key) || {};
      var rawCount = category.count
        ?? (Array.isArray(category.videos) ? category.videos.length : category.videos)
        ?? category.video_count
        ?? category.videos_count
        ?? category.total_videos
        ?? category.total_count
        ?? category.total
        ?? previous.count;
      map.set(key, {
        id: category.id || previous.id || key,
        name: name,
        slug: slug || previous.slug || key,
        count: Math.max(Number(rawCount) || 0, Number(previous.count) || 0)
      });
    });
    return Array.from(map.values());
  }

  function readEmbedded() {
    var script = document.querySelector("script[data-homepage-data]");
    if (!script) return null;
    try {
      var data = JSON.parse(script.textContent);
      return data && typeof data === "object" ? data : null;
    } catch (error) {
      return null;
    }
  }

  function stateFromUrl() {
    var params = new URLSearchParams(window.location.search);
    var query = (params.get("q") || "").trim() || "all";
    var requestedSort = params.get("sort") || params.get("order") || DEFAULT_SORT;
    var requestedDuration = params.get("duration") || "all";
    var requestedPage = Number(params.get("page"));
    var page = Number.isFinite(requestedPage) && requestedPage > 0 ? Math.floor(requestedPage) : 1;
    return {
      query: query,
      sort: SORTS.includes(requestedSort) ? requestedSort : DEFAULT_SORT,
      page: page,
      duration: DURATIONS.includes(requestedDuration) ? requestedDuration : "all"
    };
  }

  function keyFor(current) {
    return [current.query, current.sort, current.page, current.duration].join("|");
  }

  function urlFor(current, page) {
    var params = new URLSearchParams();
    if (current.query && current.query !== "all") params.set("q", current.query);
    if (page > 1) params.set("page", String(page));
    if (current.sort !== DEFAULT_SORT) params.set("sort", current.sort);
    if (current.duration !== "all") params.set("duration", current.duration);
    var search = params.toString();
    return HOME + (search ? "?" + search : "");
  }

  function syncUrl(mode) {
    if (!mode || !window.history) return;
    var url = urlFor(state, state.page);
    if (mode === "push") window.history.pushState({}, "", url);
    else window.history.replaceState({}, "", url);
  }

  function categoryHref(name, sort) {
    var params = new URLSearchParams({ q: name });
    if (sort && sort !== DEFAULT_SORT) params.set("sort", sort);
    return HOME + "?" + params.toString();
  }

  function categoryLabel(category) {
    var name = String(category.name || "Featured").trim().replace(/^#/, "");
    var label = element("span", "category-label");
    var letter = element("span", "category-letter", name.charAt(0).toUpperCase() || "?");
    letter.setAttribute("aria-hidden", "true");
    label.appendChild(letter);
    label.appendChild(element("span", "category-item-name", "#" + name));
    return label;
  }

  function makeCategoryLink(category, picker) {
    var link = element("a", picker ? "category-picker-chip" : "category-item category-card");
    link.href = categoryHref(category.name, state.sort);
    link.dataset.category = category.name;
    if (category.slug) link.dataset.categorySlug = category.slug;
    link.setAttribute("aria-label", "Browse " + category.name);
    link.appendChild(categoryLabel(category));
    if (category.count > 0) {
      link.appendChild(element("span", picker ? "category-picker-count" : "category-count", compact(category.count)));
    }
    return link;
  }

  function makeCategoryRailLink(category) {
    var link = element("a", "category-rail-row");
    link.href = categoryHref(category.name, state.sort);
    link.dataset.category = category.name;
    if (category.slug) link.dataset.categorySlug = category.slug;
    link.setAttribute("aria-label", "Browse " + category.name);
    link.appendChild(categoryLabel(category));
    if (category.count > 0) link.appendChild(element("span", "category-rail-count", compact(category.count)));
    return link;
  }

  function makeAllVideosLink() {
    var link = element("a", "category-rail-row category-rail-all");
    link.href = HOME;
    link.dataset.category = "all";
    link.setAttribute("aria-label", "Browse all videos");
    var iconWrap = element("span", "category-rail-all-icon");
    iconWrap.setAttribute("aria-hidden", "true");
    iconWrap.appendChild(icon("grid"));
    link.appendChild(iconWrap);
    link.appendChild(element("span", "category-rail-name", "All videos"));
    if (state.totalCount > 0) link.appendChild(element("span", "category-rail-count", compact(state.totalCount)));
    return link;
  }

  function renderCategories() {
    var categories = normalizeCategories(state.categories);
    state.categories = categories.length ? categories : normalizeCategories(FALLBACK_CATEGORIES);
    var items = state.categories;
    if (els.categoryCount) els.categoryCount.textContent = String(items.length);
    if (els.pickerCategoryCount) els.pickerCategoryCount.textContent = String(items.length);
    if (els.quick) {
      els.quick.replaceChildren();
      items.slice(0, 12).forEach(function (category) { els.quick.appendChild(makeCategoryLink(category, false)); });
    }
    if (els.pickerGrid) {
      els.pickerGrid.replaceChildren();
      items.forEach(function (category) { els.pickerGrid.appendChild(makeCategoryLink(category, true)); });
    }
    if (els.rail) {
      els.rail.replaceChildren();
      els.rail.appendChild(makeAllVideosLink());
      items.forEach(function (category) { els.rail.appendChild(makeCategoryRailLink(category)); });
    }
    if (els.mobileCategoryCount) els.mobileCategoryCount.textContent = String(items.length);
    if (els.railSearch) filterRailCategories(els.railSearch.value);
    renderKeywordRows();
    markActiveCategory();
  }

  function renderKeywordRows() {
    if (!els.keywordRows) return;
    var keywords = [];
    var seen = new Set();
    state.videos.forEach(function (video) {
      String(video.keywords || "").split(",").forEach(function (keyword) {
        var name = keyword.trim().replace(/^#/, "");
        var key = name.toLowerCase();
        if (name && !seen.has(key)) { seen.add(key); keywords.push(name); }
      });
    });
    if (!keywords.length) state.categories.slice(0, 12).forEach(function (category) {
      if (!seen.has(category.name.toLowerCase())) { seen.add(category.name.toLowerCase()); keywords.push(category.name); }
    });
    var rows = els.keywordRows.querySelectorAll("[data-keyword-row]");
    els.keywordRows.hidden = keywords.length === 0;
    rows.forEach(function (row, index) {
      var values = keywords.slice(index * 6, index * 6 + 6);
      var links = row.querySelector("[data-keyword-links]");
      row.hidden = values.length === 0;
      if (!links) return;
      links.replaceChildren();
      values.forEach(function (name) {
        var link = element("a", "", name);
        link.href = categoryHref(name, state.sort);
        link.dataset.category = name;
        links.appendChild(link);
      });
    });
  }

  function markActiveCategory() {
    var active = state.query.toLowerCase();
    document.querySelectorAll("[data-category]").forEach(function (link) {
      var selected = String(link.dataset.category || "").toLowerCase() === active;
      link.classList.toggle("is-active", selected);
      link.classList.toggle("is-selected", selected);
      if (selected) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  function placeholder() {
    var node = element("div", "thumb-placeholder");
    node.appendChild(icon("play"));
    return node;
  }

  function safeImageSource(value) {
    if (value === undefined || value === null || String(value).trim() === "") return "";
    try {
      var url = new URL(String(value), window.location.origin);
      return ["http:", "https:"].includes(url.protocol) ? url.href : "";
    } catch (error) { return ""; }
  }

  function createCard(video) {
    var title = video.title || "Untitled listing";
    var card = element("article", "video-card");
    card.dataset.videoId = video.id;
    var open = element("a", "video-open");
    open.href = "/watch/" + encodeURIComponent(video.id) + "/";
    open.setAttribute("aria-label", "Open details for " + title);
    var thumb = element("div", "thumb-wrap");
    var source = safeImageSource(video.default_thumb && video.default_thumb.src);
    if (source) {
      var image = element("img");
      image.src = source;
      image.alt = "";
      image.loading = "lazy";
      image.decoding = "async";
      image.addEventListener("error", function () { image.replaceWith(placeholder()); }, { once: true });
      thumb.appendChild(image);
    } else thumb.appendChild(placeholder());
    if (video.quality && video.quality.hd) {
      thumb.appendChild(element("span", "quality-badge", Number(video.quality.fps) >= 60 ? "HD · 60 FPS" : "HD"));
    }
    thumb.appendChild(element("span", "duration", video.length_min || "—"));
    var overlay = element("span", "play-overlay");
    overlay.setAttribute("aria-hidden", "true");
    overlay.appendChild(icon("play"));
    thumb.appendChild(overlay);
    open.appendChild(thumb);

    var info = element("div", "video-info");
    var heading = element("h3", "", title);
    heading.title = title;
    info.appendChild(heading);
    var meta = element("div", "video-meta");
    var views = element("span");
    views.appendChild(icon("eye"));
    views.appendChild(document.createTextNode(" " + compact(video.views) + " views"));
    var rate = element("span");
    rate.appendChild(icon("star"));
    rate.appendChild(document.createTextNode(" " + (video.rate || "—")));
    meta.append(views, rate);
    info.appendChild(meta);
    open.appendChild(info);
    card.appendChild(open);

    var save = element("button", "save-btn");
    save.type = "button";
    save.appendChild(icon("heart"));
    refreshSaveButton(save, video);
    save.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      toggleSave(video, save);
    });
    card.appendChild(save);
    return card;
  }

  function renderVideos(videos) {
    state.videos = validVideos(videos);
    grid.replaceChildren();
    state.videos.forEach(function (video) { grid.appendChild(createCard(video)); });
    grid.hidden = state.videos.length === 0;
    renderKeywordRows();
    markActiveCategory();
  }

  function updateResults() {
    var isAll = !state.query || state.query === "all";
    if (els.resultsTitle) els.resultsTitle.textContent = isAll ? "Explore listings" : "Results for “" + state.query + "”";
    if (els.resultsDescription) els.resultsDescription.textContent = isAll
      ? "Browse the external catalogue. Category results are keyword matches, not verified category feeds."
      : "Keyword-matched results from the external catalogue. Select a video to open its listing page.";
    if (els.resultsCount) els.resultsCount.textContent = state.totalCount > 0
      ? compact(state.totalCount) + " listings available"
      : state.videos.length + " listings on this page";
    if (els.share) els.share.hidden = isAll;
    if (els.pageStatus) els.pageStatus.textContent = "Page " + state.page + " / " + Math.max(1, state.totalPages);
    if (els.previous) {
      els.previous.href = urlFor(state, Math.max(1, state.page - 1));
      els.previous.setAttribute("aria-disabled", String(state.page <= 1 || state.loading));
    }
    if (els.next) {
      els.next.href = urlFor(state, state.page + 1);
      els.next.setAttribute("aria-disabled", String(state.page >= state.totalPages || state.loading));
      var label = els.next.querySelector("span");
      if (label) label.textContent = "Next";
    }
    if (els.pagination) els.pagination.hidden = state.loading || state.error || !state.videos.length || (state.totalPages <= 1 && state.page === 1);
    if (els.rail) {
      var allLink = els.rail.querySelector('[data-category="all"]');
      if (allLink) {
        var allCount = allLink.querySelector(".category-rail-count");
        if (state.totalCount > 0) {
          if (!allCount) {
            allCount = element("span", "category-rail-count");
            allLink.appendChild(allCount);
          }
          allCount.textContent = compact(state.totalCount);
        } else if (allCount) allCount.remove();
      }
    }
    markActiveCategory();
  }

  function showLoading(hasVisibleVideos) {
    if (els.error) els.error.hidden = true;
    if (els.empty) els.empty.hidden = true;
    if (hasVisibleVideos) {
      if (els.loading) els.loading.hidden = true;
      if (els.refresh) els.refresh.hidden = false;
      grid.hidden = false;
    } else {
      if (els.refresh) els.refresh.hidden = true;
      if (els.loading) els.loading.hidden = false;
      grid.hidden = true;
    }
  }

  function showError(message, retainVideos) {
    if (els.loading) els.loading.hidden = true;
    if (els.refresh) els.refresh.hidden = true;
    if (els.empty) els.empty.hidden = true;
    if (els.error) els.error.hidden = false;
    if (els.errorMessage) els.errorMessage.textContent = message;
    if (els.errorNote) els.errorNote.hidden = !retainVideos;
    grid.hidden = !retainVideos;
  }

  function showEmpty() {
    if (els.loading) els.loading.hidden = true;
    if (els.refresh) els.refresh.hidden = true;
    if (els.error) els.error.hidden = true;
    if (els.empty) els.empty.hidden = false;
    grid.hidden = true;
    if (els.pagination) els.pagination.hidden = true;
  }

  async function api(path, params) {
    var query = new URLSearchParams({ format: "json" });
    Object.entries(params || {}).forEach(function (entry) {
      if (entry[1] !== undefined && entry[1] !== null && entry[1] !== "") query.set(entry[0], String(entry[1]));
    });
    var options = { headers: { Accept: "application/json" } };
    if (window.AbortSignal && typeof window.AbortSignal.timeout === "function") options.signal = window.AbortSignal.timeout(15000);
    var response = await fetch(API + path + "?" + query.toString(), options);
    if (!response.ok) {
      if (response.status === 429) throw new Error("Too many requests. Please wait a moment and try again.");
      throw new Error("The catalogue returned an error (" + response.status + ").");
    }
    var data = await response.json().catch(function () { return null; });
    if (!data || typeof data !== "object") throw new Error("The catalogue returned an unreadable response.");
    return data;
  }

  function videoParams() {
    var params = {
      query: state.query || "all",
      page: state.page,
      per_page: PAGE_SIZE,
      order: state.sort,
      thumbs: "default",
      thumbsize: "medium",
      fields: "categories"
    };
    if (state.duration === "short") params.max_length = 10;
    if (state.duration === "medium") { params.min_length = 10; params.max_length = 30; }
    if (state.duration === "long") params.min_length = 30;
    return params;
  }

  async function loadVideos(options) {
    options = options || {};
    var number = ++requestNumber;
    var key = keyFor(state);
    var hadVisibleVideos = state.loadedKey === key && (state.videos.length > 0 || Boolean(grid.querySelector(".video-card")));
    state.loading = true;
    state.error = false;
    syncUrl(options.history || null);
    updateResults();
    showLoading(hadVisibleVideos);
    try {
      var data = await api("/video/search/", videoParams());
      if (number !== requestNumber) return;
      state.totalPages = Math.max(1, Number(data.total_pages) || 1);
      state.totalCount = Number(data.total_count) || 0;
      state.loadedKey = key;
      state.loading = false;
      state.error = false;
      renderVideos(data.videos);
      if (els.error) els.error.hidden = true;
      if (els.refresh) els.refresh.hidden = true;
      if (els.loading) els.loading.hidden = true;
      if (!state.videos.length) showEmpty();
      updateResults();
    } catch (error) {
      if (number !== requestNumber) return;
      state.loading = false;
      state.error = true;
      showError(error.message || "Could not load listings. Please try again.", hadVisibleVideos);
      updateResults();
    }
  }

  async function loadCategories() {
    try {
      var data = await api("/categories/", {});
      var categories = normalizeCategories(data.categories);
      if (!categories.length) throw new Error("No categories returned");
      state.categories = categories;
      renderCategories();
      if (els.categoryStatus) els.categoryStatus.textContent = categories.length + " categories available.";
    } catch (error) {
      renderCategories();
      if (els.categoryStatus) els.categoryStatus.textContent = "Live categories are unavailable. Showing the available keywords.";
    }
  }

  function syncControls() {
    var queryValue = state.query === "all" ? "" : state.query;
    if (els.query) els.query.value = queryValue;
    if (els.topbarQuery) els.topbarQuery.value = queryValue;
    if (els.sort) els.sort.value = state.sort;
    if (els.duration) els.duration.value = state.duration;
    if (els.clearDuration) els.clearDuration.hidden = state.duration === "all";
  }

  function runSearch(value) {
    state.query = String(value || "").trim() || "all";
    state.page = 1;
    syncControls();
    loadVideos({ history: "push", scroll: true });
  }

  function selectCategory(name) {
    closePicker();
    state.query = String(name || "").trim() || "all";
    state.page = 1;
    syncControls();
    loadVideos({ history: "push", scroll: true });
  }

  function setPickerTriggers(expanded) {
    document.querySelectorAll("#open-category-picker, [data-open-category-picker]").forEach(function (trigger) {
      trigger.setAttribute("aria-expanded", String(expanded));
    });
  }

  function openPicker() {
    if (!els.picker) return;
    var active = document.activeElement;
    previousFocus = active && active !== document.body ? active : els.openPicker;
    els.picker.hidden = false;
    setPickerTriggers(true);
    document.body.style.overflow = "hidden";
    if (els.pickerSearch) {
      els.pickerSearch.value = "";
      filterCategories("");
      window.setTimeout(function () { els.pickerSearch.focus(); }, 0);
    }
  }

  function closePicker() {
    if (!els.picker || els.picker.hidden) return;
    els.picker.hidden = true;
    setPickerTriggers(false);
    document.body.style.overflow = "";
    if (previousFocus && typeof previousFocus.focus === "function") previousFocus.focus();
  }

  function normalizedCategoryTerm(term) {
    return String(term || "").trim().toLowerCase().replace(/[\s-]+/g, "");
  }

  function filterCategories(term) {
    if (!els.pickerGrid) return;
    var normalized = normalizedCategoryTerm(term);
    var visible = 0;
    els.pickerGrid.querySelectorAll("[data-category]").forEach(function (link) {
      var match = !normalized || String(link.dataset.category || "").toLowerCase().replace(/[\s-]+/g, "").includes(normalized);
      link.hidden = !match;
      if (match) visible += 1;
    });
    if (els.pickerEmpty) els.pickerEmpty.hidden = visible > 0;
  }

  function filterRailCategories(term) {
    if (!els.rail) return;
    var normalized = normalizedCategoryTerm(term);
    var visible = 0;
    els.rail.querySelectorAll("[data-category]").forEach(function (link) {
      var isAll = link.dataset.category === "all";
      var match = isAll || !normalized || String(link.dataset.category || "").toLowerCase().replace(/[\s-]+/g, "").includes(normalized);
      link.hidden = !match;
      if (match && !isAll) visible += 1;
    });
    var empty = els.rail.querySelector(".category-rail-empty");
    if (!empty && normalized) {
      empty = element("p", "category-rail-empty");
      els.rail.appendChild(empty);
    }
    if (empty) {
      empty.hidden = !normalized || visible > 0;
      empty.textContent = "No category matches “" + String(term || "").trim() + "”.";
    }
  }

  function closeMobileMenu() {
    if (els.mainNav) els.mainNav.classList.remove("open");
    if (els.mobileMenu) {
      els.mobileMenu.setAttribute("aria-expanded", "false");
      var use = els.mobileMenu.querySelector("use");
      if (use) use.setAttribute("href", "#icon-menu");
    }
  }

  function toggleMobileMenu() {
    if (!els.mainNav || !els.mobileMenu) return;
    var open = !els.mainNav.classList.contains("open");
    els.mainNav.classList.toggle("open", open);
    els.mobileMenu.setAttribute("aria-expanded", String(open));
    var use = els.mobileMenu.querySelector("use");
    if (use) use.setAttribute("href", open ? "#icon-x" : "#icon-menu");
  }

  function pageFromLink(link) {
    try {
      var requested = Number(new URL(link.href, window.location.origin).searchParams.get("page"));
      return Number.isFinite(requested) && requested > 0 ? Math.floor(requested) : 1;
    } catch (error) { return state.page; }
  }

  async function shareCategory() {
    var url = window.location.origin + urlFor(state, state.page);
    var title = state.query === "all" ? "Free Adult Videos" : state.query + " videos | Free Adult Videos";
    if (els.shareStatus) els.shareStatus.textContent = "";
    if (window.navigator && typeof window.navigator.share === "function") {
      try {
        await window.navigator.share({ title: title, text: "Browse this catalogue", url: url });
        if (els.shareStatus) els.shareStatus.textContent = "Shared successfully.";
        return;
      } catch (error) {
        if (error && error.name === "AbortError") return;
      }
    }
    try {
      if (!window.navigator || !window.navigator.clipboard) throw new Error("Clipboard unavailable");
      await window.navigator.clipboard.writeText(url);
      if (els.shareStatus) els.shareStatus.textContent = "Category link copied to your clipboard.";
    } catch (error) {
      if (els.shareStatus) els.shareStatus.textContent = "Share this link: " + url;
    }
  }

  function bindEvents() {
    if (els.form) els.form.addEventListener("submit", function (event) {
      event.preventDefault();
      runSearch(els.query && els.query.value);
    });
    if (els.topbarForm) els.topbarForm.addEventListener("submit", function (event) {
      event.preventDefault();
      runSearch(els.topbarQuery && els.topbarQuery.value);
    });
    if (els.sort) els.sort.addEventListener("change", function () {
      state.sort = SORTS.includes(els.sort.value) ? els.sort.value : DEFAULT_SORT;
      state.page = 1;
      syncControls();
      loadVideos({ history: "push", scroll: true });
    });
    if (els.duration) els.duration.addEventListener("change", function () {
      state.duration = DURATIONS.includes(els.duration.value) ? els.duration.value : "all";
      state.page = 1;
      syncControls();
      loadVideos({ history: "push", scroll: true });
    });
    if (els.clearDuration) els.clearDuration.addEventListener("click", function () {
      state.duration = "all";
      state.page = 1;
      syncControls();
      loadVideos({ history: "push", scroll: true });
    });
    if (els.openPicker) els.openPicker.addEventListener("click", openPicker);
    document.querySelectorAll("[data-open-category-picker]").forEach(function (trigger) {
      trigger.addEventListener("click", openPicker);
    });
    if (els.closePicker) els.closePicker.addEventListener("click", closePicker);
    if (els.picker) els.picker.addEventListener("click", function (event) { if (event.target === els.picker) closePicker(); });
    if (els.pickerSearch) els.pickerSearch.addEventListener("input", function () { filterCategories(els.pickerSearch.value); });
    if (els.railSearch) els.railSearch.addEventListener("input", function () { filterRailCategories(els.railSearch.value); });
    if (els.mobileMenu) els.mobileMenu.addEventListener("click", toggleMobileMenu);
    if (els.mainNav) els.mainNav.addEventListener("click", function (event) {
      if (event.target.closest && event.target.closest("a")) closeMobileMenu();
    });
    document.addEventListener("keydown", function (event) {
      if (els.picker && !els.picker.hidden) {
        if (event.key === "Escape") { event.preventDefault(); closePicker(); return; }
        if (event.key !== "Tab") return;
        var focusable = els.picker.querySelectorAll('a[href]:not([hidden]), button:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]), [tabindex]:not([tabindex="-1"]):not([hidden])');
        if (!focusable.length) return;
        var first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        return;
      }
      if (event.key === "Escape" && els.mainNav && els.mainNav.classList.contains("open")) {
        event.preventDefault();
        closeMobileMenu();
        if (els.mobileMenu) els.mobileMenu.focus();
      }
    });
    document.addEventListener("click", function (event) {
      if (els.mainNav && els.mainNav.classList.contains("open") && els.mobileMenu &&
          !els.mainNav.contains(event.target) && !els.mobileMenu.contains(event.target)) closeMobileMenu();
      var link = event.target.closest ? event.target.closest("a[data-category]") : null;
      if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || (event.button ?? 0) !== 0) return;
      event.preventDefault();
      selectCategory(link.dataset.category);
    });
    [els.previous, els.next].forEach(function (link) {
      if (!link) return;
      link.addEventListener("click", function (event) {
        if (link.getAttribute("aria-disabled") === "true") { event.preventDefault(); return; }
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || (event.button ?? 0) !== 0) return;
        event.preventDefault();
        state.page = pageFromLink(link);
        loadVideos({ history: "push", scroll: true });
      });
    });
    if (els.retry) els.retry.addEventListener("click", function () { loadVideos({ history: null }); });
    if (els.reset) els.reset.addEventListener("click", function () {
      state.query = "all";
      state.sort = DEFAULT_SORT;
      state.page = 1;
      state.duration = "all";
      syncControls();
      loadVideos({ history: "push", scroll: true });
    });
    if (els.share) els.share.addEventListener("click", shareCategory);
    window.addEventListener("popstate", function () {
      var next = stateFromUrl();
      state.query = next.query;
      state.sort = next.sort;
      state.page = next.page;
      state.duration = next.duration;
      syncControls();
      loadVideos({ history: null });
    });
    document.addEventListener("fav:saved-changed", updateSavedCount);
    window.addEventListener("storage", function (event) {
      if (event.key === "free-adult-videos-saved" || event.key === "afterdark-saved") {
        saved = loadSaved();
        updateSavedCount();
      }
    });
    if (els.ageConfirm) els.ageConfirm.addEventListener("click", function () {
      try { sessionStorage.setItem("adult-confirmed", "yes"); } catch (error) { /* The notice is only a basic front-end gate. */ }
      if (els.ageNotice) els.ageNotice.hidden = true;
    });
  }

  function scrollToResults() {
    var results = byId("results-title");
    if (!results || typeof results.scrollIntoView !== "function") return;
    var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    results.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }

  function boot() {
    var embedded = readEmbedded();
    var initial = stateFromUrl();
    state.query = initial.query;
    state.sort = initial.sort;
    state.page = initial.page;
    state.duration = initial.duration;
    syncControls();
    updateSavedCount();
    if (embedded) {
      var embeddedCategories = normalizeCategories(embedded.categories);
      if (embeddedCategories.length) state.categories = embeddedCategories;
      var embeddedKey = [embedded.query || "all", embedded.sort || DEFAULT_SORT, Number(embedded.page) || 1, embedded.duration || "all"].join("|");
      if (embeddedKey === keyFor(state)) {
        state.videos = validVideos(embedded.videos);
        state.totalPages = Math.max(1, Number(embedded.totalPages) || 1);
        state.totalCount = Number(embedded.totalCount) || state.videos.length;
        state.loadedKey = embeddedKey;
        renderVideos(state.videos);
        updateResults();
        if (!state.videos.length) showEmpty();
      }
    }
    renderCategories();
    bindEvents();
    try { if (sessionStorage.getItem("adult-confirmed") === "yes" && els.ageNotice) els.ageNotice.hidden = true; } catch (error) { /* Ignore storage restrictions. */ }
    syncUrl("replace");
    loadVideos({ history: null });
    loadCategories();
  }

  var originalLoadVideos = loadVideos;
  loadVideos = async function (options) {
    options = options || {};
    var shouldScroll = Boolean(options.scroll);
    try { return await originalLoadVideos(options); }
    finally { if (shouldScroll) scrollToResults(); }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();

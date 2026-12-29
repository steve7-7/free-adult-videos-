(function () {
  "use strict";

  var API = "https://www.eporner.com/api/v2/pornstars/";
  var content = document.getElementById("profile-content");
  var status = document.getElementById("profile-status");
  var intro = document.getElementById("profile-intro");
  if (!content || !status) return;

  var HOME = "/homepage.html";
  var CATEGORY_API = "https://www.eporner.com/api/v2/categories/";
  var FALLBACK_CATEGORIES = [
    { name: "Popular", slug: "popular" },
    { name: "Trending", slug: "trending" },
    { name: "Recently Added", slug: "recently-added" },
    { name: "Top Rated", slug: "top-rated" }
  ];
  var categoryList = document.getElementById("profile-category-list");
  var categorySearch = document.getElementById("profile-category-search");
  var categoryStatus = document.getElementById("profile-category-status");
  var categoryEmpty = document.getElementById("profile-category-empty");
  var retryCategories = document.getElementById("retry-profile-categories");
  var categoryState = { items: FALLBACK_CATEGORIES.slice() };

  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function compact(value) {
    var number = Number(value) || 0;
    return new Intl.NumberFormat("en", {
      notation: number >= 10000 ? "compact" : "standard",
      maximumFractionDigits: 1
    }).format(number);
  }

  function normalizeCategories(values) {
    var map = new Map();
    (Array.isArray(values) ? values : []).forEach(function (category) {
      if (!category || typeof category !== "object") return;
      var name = String(category.name || "").trim().replace(/^#/, "");
      var slug = String(category.slug || "").trim();
      if (!name || ["teen", "teens"].includes(slug.toLowerCase()) || ["teen", "teens"].includes(name.toLowerCase())) return;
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

  function categoryHref(name) {
    return HOME + "?" + new URLSearchParams({ q: name }).toString();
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

  function makeCategoryLink(category) {
    var link = element("a", "profile-category-link");
    link.href = categoryHref(category.name);
    link.dataset.category = category.name;
    link.setAttribute("aria-label", "Browse " + category.name);
    link.appendChild(categoryLabel(category));
    if (category.count > 0) link.appendChild(element("span", "category-count", compact(category.count)));
    return link;
  }

  function filterCategories(term) {
    if (!categoryList) return;
    var normalized = String(term || "").trim().toLowerCase().replace(/[\s-]+/g, "");
    var visible = 0;
    categoryList.querySelectorAll("[data-category]").forEach(function (link) {
      var match = !normalized || String(link.dataset.category || "").toLowerCase().replace(/[\s-]+/g, "").includes(normalized);
      link.hidden = !match;
      if (match) visible += 1;
    });
    if (categoryEmpty) {
      categoryEmpty.hidden = !normalized || visible > 0;
      categoryEmpty.textContent = "No category matches “" + String(term || "").trim() + "”.";
    }
  }

  function renderCategories() {
    if (!categoryList) return;
    var normalized = normalizeCategories(categoryState.items);
    var items = normalized.length ? normalized : normalizeCategories(FALLBACK_CATEGORIES);
    categoryState.items = items;
    categoryList.replaceChildren();
    items.forEach(function (category) { categoryList.appendChild(makeCategoryLink(category)); });
    filterCategories(categorySearch ? categorySearch.value : "");
  }

  async function fetchCategories() {
    if (!categoryList) return;
    if (retryCategories) retryCategories.hidden = true;
    if (categoryStatus) categoryStatus.textContent = "Loading categories…";
    var query = new URLSearchParams({ format: "json" });
    var options = { headers: { Accept: "application/json" } };
    if (window.AbortSignal && typeof window.AbortSignal.timeout === "function") {
      options.signal = window.AbortSignal.timeout(15000);
    }
    try {
      var response = await fetch(CATEGORY_API + "?" + query.toString(), options);
      if (!response.ok) throw new Error("Category request failed");
      var data = await response.json();
      var normalized = normalizeCategories(data.categories);
      if (!normalized.length) throw new Error("No categories returned");
      categoryState.items = normalized;
      renderCategories();
      if (categoryStatus) categoryStatus.textContent = categoryState.items.length + " categories available.";
    } catch (error) {
      categoryState.items = FALLBACK_CATEGORIES.slice();
      renderCategories();
      if (categoryStatus) categoryStatus.textContent = "Live categories are unavailable. Showing available topics.";
      if (retryCategories) retryCategories.hidden = false;
    }
  }

  function initializeCategoryBrowser() {
    if (!categoryList || !categorySearch) return;
    renderCategories();
    categorySearch.addEventListener("input", function () { filterCategories(categorySearch.value); });
    if (retryCategories) retryCategories.addEventListener("click", fetchCategories);
    fetchCategories();
  }

  function performerKey(performer) {
    return String(performer.id ?? performer.name ?? "");
  }

  function profileHref(performer) {
    return "/profile.html?performer=" + encodeURIComponent(performerKey(performer));
  }

  function matches(performer, key) {
    var normalized = key.toLowerCase();
    return [performer.id, performer.name, performer.url].some(function (value) {
      return String(value ?? "").toLowerCase() === normalized;
    });
  }

  function setStatus(message) {
    status.textContent = message;
  }

  function clearContent() {
    content.replaceChildren();
  }

  function showError() {
    clearContent();
    var panel = element("div", "notice");
    panel.setAttribute("role", "alert");
    panel.appendChild(document.createTextNode("Performer profiles could not be loaded. "));
    var retry = element("button", "", "Try again");
    retry.type = "button";
    retry.addEventListener("click", loadPerformers);
    panel.appendChild(retry);
    panel.appendChild(document.createTextNode(" "));
    var directory = element("a", "", "Open the performer directory");
    directory.href = "/performers.html";
    panel.appendChild(directory);
    content.appendChild(panel);
    setStatus("Performer profiles are unavailable right now.");
  }

  function showNotFound() {
    clearContent();
    var panel = element("div", "notice");
    panel.appendChild(document.createTextNode("That performer profile could not be found. "));
    var all = element("a", "", "View all performer profiles");
    all.href = "/profile.html";
    panel.appendChild(all);
    content.appendChild(panel);
    setStatus("Performer profile not found.");
  }

  function profileCard(performer) {
    var card = element("a", "profile-card");
    card.href = profileHref(performer);
    card.appendChild(element("strong", "", performer.name || "Unnamed performer"));
    card.appendChild(element("small", "", compact(performer.videos) + " listings · " + compact(performer.photos) + " photos"));
    return card;
  }

  function showDirectory(performers) {
    clearContent();
    document.title = "Performer profiles | Free Adult Videos";
    if (intro) intro.textContent = "Browse performer profiles and select a performer to view the public details supplied by the catalogue.";
    if (!performers.length) {
      content.appendChild(element("p", "", "No performers available right now. Use the performer directory to try again."));
      setStatus("No performers returned.");
      return;
    }
    var grid = element("div", "profile-grid");
    performers.forEach(function (performer) {
      if (performer && performer.name) grid.appendChild(profileCard(performer));
    });
    content.appendChild(grid);
    setStatus(performers.length + " performer profiles available on this page.");
  }

  function showProfile(performer) {
    clearContent();
    document.title = (performer.name || "Performer") + " | Performer profile | Free Adult Videos";
    if (intro) intro.textContent = "Public performer details supplied by the catalogue provider.";
    var article = element("article", "panel profile-detail");
    article.appendChild(element("span", "eyebrow", "PERFORMER PROFILE"));
    article.appendChild(element("h2", "", performer.name || "Unnamed performer"));
    article.appendChild(element("p", "", compact(performer.videos) + " listings · " + compact(performer.photos) + " photos"));
    if (performer.url) {
      var source = element("a", "", "Open the provider profile ↗");
      source.href = performer.url;
      source.target = "_blank";
      source.rel = "noreferrer";
      article.appendChild(source);
    }
    content.appendChild(article);
    var links = element("p", "profile-links");
    var all = element("a", "", "← All performer profiles");
    all.href = "/profile.html";
    var directory = element("a", "", "Performer directory");
    directory.href = "/performers.html";
    links.appendChild(all);
    links.appendChild(document.createTextNode(" · "));
    links.appendChild(directory);
    content.appendChild(links);
    setStatus("Performer profile loaded.");
  }

  async function fetchPage(page, perPage) {
    var query = new URLSearchParams({ format: "json", page: String(page), per_page: String(perPage) });
    var options = { headers: { Accept: "application/json" } };
    if (window.AbortSignal && typeof window.AbortSignal.timeout === "function") {
      options.signal = window.AbortSignal.timeout(15000);
    }
    var response = await fetch(API + "?" + query.toString(), options);
    if (!response.ok) throw new Error("Performer request failed");
    var data = await response.json();
    return {
      performers: Array.isArray(data.pornstars) ? data.pornstars.filter(function (performer) {
        return performer && performer.name;
      }) : [],
      totalPages: Math.max(1, Number(data.total_pages) || 1)
    };
  }

  async function loadPerformers() {
    setStatus("Loading performer profiles…");
    var params = new URLSearchParams(window.location.search);
    var key = params.get("performer") || params.get("id") || params.get("name");
    try {
      if (!key) {
        var firstPage = await fetchPage(1, 36);
        showDirectory(firstPage.performers);
        return;
      }

      var page = 1;
      var totalPages = 1;
      do {
        var result = await fetchPage(page, 100);
        var match = result.performers.find(function (performer) {
          return matches(performer, key);
        });
        if (match) {
          showProfile(match);
          return;
        }
        totalPages = result.totalPages;
        page += 1;
      } while (page <= totalPages && page <= 50);
      showNotFound();
    } catch (error) {
      showError();
    }
  }

  initializeCategoryBrowser();
  loadPerformers();
})();

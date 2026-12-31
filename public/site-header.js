(function () {
  "use strict";

  // The standalone homepage already owns these header interactions in
  // homepage.js. Other pages use this small controller with the same markup.
  if (document.getElementById("homepage-search-form")) return;

  function byId(id) {
    return document.getElementById(id);
  }

  function loadSaved() {
    try {
      var value = JSON.parse(localStorage.getItem("free-adult-videos-saved") || localStorage.getItem("afterdark-saved") || "[]");
      return Array.isArray(value) ? value.filter(function (video) { return video && video.id; }) : [];
    } catch (error) {
      return [];
    }
  }

  function updateSavedCount() {
    var count = byId("saved-count");
    if (count) count.textContent = String(loadSaved().length);
  }

  function closeCatalogueMenus() {
    document.querySelectorAll("details.catalogue-menu[open]").forEach(function (menu) {
      menu.removeAttribute("open");
    });
  }

  function closeMenu(returnFocus) {
    var nav = byId("main-nav");
    var button = byId("mobile-menu");
    closeCatalogueMenus();
    if (nav) nav.classList.remove("open");
    if (button) {
      button.setAttribute("aria-expanded", "false");
      var use = button.querySelector("use");
      if (use) use.setAttribute("href", "#icon-menu");
      if (returnFocus) button.focus();
    }
  }

  function toggleMenu() {
    var nav = byId("main-nav");
    var button = byId("mobile-menu");
    if (!nav || !button) return;
    var open = !nav.classList.contains("open");
    nav.classList.toggle("open", open);
    if (!open) closeCatalogueMenus();
    button.setAttribute("aria-expanded", String(open));
    var use = button.querySelector("use");
    if (use) use.setAttribute("href", open ? "#icon-x" : "#icon-menu");
  }

  function bind() {
    var nav = byId("main-nav");
    var button = byId("mobile-menu");
    if (nav && button) {
      button.addEventListener("click", toggleMenu);
      nav.addEventListener("click", function (event) {
        if (event.target.closest && event.target.closest("a")) closeMenu(false);
      });
      document.addEventListener("keydown", function (event) {
        if (event.key !== "Escape") return;
        var openCatalogue = document.querySelector("details.catalogue-menu[open]");
        if (openCatalogue) {
          event.preventDefault();
          closeCatalogueMenus();
          var summary = openCatalogue.querySelector("summary");
          if (summary) summary.focus();
          return;
        }
        if (nav.classList.contains("open")) {
          event.preventDefault();
          closeMenu(true);
        }
      });
      document.addEventListener("click", function (event) {
        document.querySelectorAll("details.catalogue-menu[open]").forEach(function (menu) {
          if (!menu.contains(event.target)) menu.removeAttribute("open");
        });
        if (nav.classList.contains("open") && !nav.contains(event.target) && !button.contains(event.target)) {
          closeMenu(false);
        }
      });
    }

    updateSavedCount();
    document.addEventListener("fav:saved-changed", updateSavedCount);
    window.addEventListener("storage", function (event) {
      if (event.key === "free-adult-videos-saved" || event.key === "afterdark-saved") updateSavedCount();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind, { once: true });
  else bind();
})();

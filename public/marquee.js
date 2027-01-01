(() => {
  const API_BASE = "https://www.eporner.com/api/v2";
  const ICONS = {
    left: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
    right: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
    pause: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>',
    play: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m7 4 13 8-13 8V4Z"/></svg>',
    smallPlay: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m7 4 13 8-13 8V4Z"/></svg>',
  };
  let marqueeId = 0;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function formatNumber(value) {
    return new Intl.NumberFormat("en", {
      notation: Number(value) >= 10000 ? "compact" : "standard",
      maximumFractionDigits: 1,
    }).format(Number(value) || 0);
  }

  function categoryForVideo(video, query) {
    const raw = (Array.isArray(video.categories) ? video.categories[0] : video.categories)
      || video.category || video.category_name;
    if (raw) return typeof raw === "string" ? raw : raw.name;
    return query && query !== "all" ? query : "Featured";
  }

  function placeholder() {
    const node = element("div", "marquee-thumb-placeholder");
    node.innerHTML = ICONS.play;
    return node;
  }

  function makeCard(video, query, priority = false) {
    const title = video.title || "Untitled listing";
    const card = element("div", "marquee-card");
    const link = element("a", "marquee-card-link");
    link.href = `/watch/${video.id}/`;
    link.setAttribute("aria-label", `Open details for ${title}`);

    const thumb = element("div", "marquee-thumb");
    const source = video.default_thumb && video.default_thumb.src;
    if (source) {
      const image = element("img");
      image.src = source;
      image.alt = "";
      image.width = 640;
      image.height = 360;
      image.loading = priority ? "eager" : "lazy";
      image.setAttribute("fetchpriority", priority ? "high" : "auto");
      image.decoding = "async";
      image.addEventListener("error", () => image.replaceWith(placeholder()), { once: true });
      thumb.appendChild(image);
    } else {
      thumb.appendChild(placeholder());
    }
    if (video.quality && video.quality.hd) {
      thumb.appendChild(element("span", "quality-badge", Number(video.quality.fps) >= 60 ? "HD · 60 FPS" : "HD"));
    }
    thumb.appendChild(element("span", "duration", video.length_min || "—"));
    const overlay = element("span", "marquee-play");
    overlay.setAttribute("aria-hidden", "true");
    overlay.innerHTML = ICONS.play;
    thumb.appendChild(overlay);

    const body = element("div", "marquee-card-body");
    const heading = element("h3", "", title);
    heading.title = title;
    body.appendChild(heading);

    const rawCategory = categoryForVideo(video, query);
    const categoryName = String(rawCategory || "Featured").trim();
    const plainName = categoryName.replace(/^#/, "");
    const label = element("span", "category-label marquee-category-label");
    const letter = element("span", "category-letter", plainName.charAt(0).toUpperCase() || "?");
    letter.setAttribute("aria-hidden", "true");
    label.appendChild(letter);
    label.appendChild(element("span", "category-item-name", `#${plainName}`));
    body.appendChild(label);

    const meta = element("div", "marquee-card-meta");
    meta.appendChild(element("span", "", `${formatNumber(video.views)} views`));
    if (video.rate) meta.appendChild(element("span", "", `★ ${video.rate}`));
    body.appendChild(meta);
    link.appendChild(thumb);
    link.appendChild(body);
    card.appendChild(link);
    return card;
  }

  function readEmbeddedVideos(container) {
    const script = container.querySelector("script[data-marquee-data]");
    if (!script) return null;
    try {
      const data = JSON.parse(script.textContent);
      if (Array.isArray(data)) return data;
      if (data && Array.isArray(data.videos)) return data.videos;
    } catch (error) {
      // Fall back to the live catalogue if embedded data is malformed.
    }
    return null;
  }

  function setCategoryFeedPlaceholder(container, message) {
    if (!container.dataset.categoryCarousel) return;
    const placeholder = document.getElementById("category-feed-placeholder");
    if (!placeholder) return;
    const copy = placeholder.querySelector("p");
    if (message) {
      if (copy) copy.textContent = message;
      placeholder.hidden = false;
    } else {
      placeholder.hidden = true;
    }
  }

  async function fetchVideos(query, order) {
    const params = new URLSearchParams({
      format: "json",
      query: query || "all",
      page: "1",
      per_page: "12",
      order: order || "most-popular",
      thumbs: "default",
      thumbsize: "medium",
      fields: "categories",
    });
    const options = { headers: { Accept: "application/json" } };
    if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
      options.signal = AbortSignal.timeout(12000);
    }
    const response = await fetch(`${API_BASE}/video/search/?${params.toString()}`, options);
    if (!response.ok) throw new Error(`Catalogue returned HTTP ${response.status}`);
    const data = await response.json();
    return Array.isArray(data.videos) ? data.videos : [];
  }

  function render(container, videos, query) {
    const list = (Array.isArray(videos) ? videos : []).filter((video) =>
      video && /^[A-Za-z0-9]{11}$/.test(video.id || ""),
    ).filter((video, index, all) => all.findIndex((item) => item.id === video.id) === index).slice(0, 12);
    const title = container.dataset.title || "Featured videos";
    const eyebrow = container.dataset.eyebrow || "IN THIS FEED";
    const minimum = Math.max(1, Number(container.dataset.minVideos) || 2);
    if (list.length < minimum) {
      container.hidden = true;
      setCategoryFeedPlaceholder(container, "No category videos are available.");
      return;
    }

    setCategoryFeedPlaceholder(container, "");
    container.hidden = false;
    container.textContent = "";
    container.setAttribute("role", "region");
    const headingId = `static-marquee-title-${++marqueeId}`;
    container.setAttribute("aria-labelledby", headingId);

    const heading = element("div", "video-marquee-heading");
    const headingText = element("div");
    headingText.appendChild(element("span", "eyebrow", eyebrow));
    const headingTitle = element("h2", "", title);
    headingTitle.id = headingId;
    headingText.appendChild(headingTitle);
    heading.appendChild(headingText);

    const isFeatured = title === "Featured videos";
    const controls = element("div", "video-marquee-controls");
    const previous = element("button");
    previous.type = "button";
    previous.setAttribute("aria-label", isFeatured ? "Previous videos" : `Previous ${title} videos`);
    previous.innerHTML = ICONS.left;
    const toggle = element("button");
    toggle.type = "button";
    toggle.setAttribute("aria-label", isFeatured ? "Pause video carousel" : `Pause ${title} video carousel`);
    toggle.setAttribute("aria-pressed", "false");
    toggle.innerHTML = ICONS.pause;
    const next = element("button");
    next.type = "button";
    next.setAttribute("aria-label", isFeatured ? "Next videos" : `Next ${title} videos`);
    next.innerHTML = ICONS.right;
    controls.append(previous, toggle, next);
    heading.appendChild(controls);
    container.appendChild(heading);

    const track = element("div", "video-marquee-track");
    track.setAttribute("role", "region");
    track.setAttribute("aria-roledescription", "carousel");
    track.setAttribute("aria-label", isFeatured ? "Featured video carousel" : `${title} video carousel`);
    track.tabIndex = 0;
    list.forEach((video, index) => track.appendChild(makeCard(video, query, isFeatured && index === 0)));
    container.appendChild(track);

    const media = typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
    let userPaused = false;
    let interacting = false;
    let timer = null;
    let viewportWidth = 0;
    let scrollWidth = 0;
    const measureTrack = () => {
      viewportWidth = track.clientWidth;
      scrollWidth = track.scrollWidth;
    };
    measureTrack();
    window.addEventListener("resize", measureTrack, { passive: true });
    const isPaused = () => userPaused || interacting || Boolean(media && media.matches);

    function scrollTrack(direction) {
      const amount = Math.max(viewportWidth * 0.8, 280) * direction;
      if (typeof track.scrollBy === "function") {
        track.scrollBy({ left: amount, behavior: media && media.matches ? "auto" : "smooth" });
      } else {
        track.scrollLeft += amount;
      }
    }

    function startTimer() {
      if (timer) window.clearInterval(timer);
      timer = null;
      if (list.length < 2 || isPaused()) return;
      timer = window.setInterval(() => {
        const amount = Math.max(viewportWidth * 0.8, 280);
        const atEnd = track.scrollLeft + viewportWidth >= scrollWidth - 8;
        if (atEnd) {
          if (typeof track.scrollTo === "function") track.scrollTo({ left: 0, behavior: "smooth" });
          else track.scrollLeft = 0;
        } else if (typeof track.scrollBy === "function") {
          track.scrollBy({ left: amount, behavior: "smooth" });
        }
      }, 4500);
    }

    previous.addEventListener("click", () => scrollTrack(-1));
    next.addEventListener("click", () => scrollTrack(1));
    toggle.addEventListener("click", () => {
      userPaused = !userPaused;
      toggle.setAttribute("aria-pressed", String(userPaused));
      toggle.setAttribute("aria-label", userPaused
        ? (isFeatured ? "Resume video carousel" : `Resume ${title} video carousel`)
        : (isFeatured ? "Pause video carousel" : `Pause ${title} video carousel`));
      toggle.innerHTML = userPaused ? ICONS.smallPlay : ICONS.pause;
      startTimer();
    });
    container.addEventListener("mouseenter", () => { interacting = true; startTimer(); });
    container.addEventListener("mouseleave", () => { interacting = false; startTimer(); });
    container.addEventListener("focusin", () => { interacting = true; startTimer(); });
    container.addEventListener("focusout", (event) => {
      if (!container.contains(event.relatedTarget)) {
        interacting = false;
        startTimer();
      }
    });
    const onMediaChange = () => startTimer();
    if (media && typeof media.addEventListener === "function") {
      media.addEventListener("change", onMediaChange);
    }
    container._favMarqueeCleanup = () => {
      if (timer) window.clearInterval(timer);
      timer = null;
      window.removeEventListener("resize", measureTrack);
      if (media && typeof media.removeEventListener === "function") {
        media.removeEventListener("change", onMediaChange);
      }
    };
    startTimer();
  }

  async function loadMarquee(container) {
    if (container.dataset.marqueeReady) return;
    const generation = (container._favMarqueeGeneration || 0) + 1;
    container._favMarqueeGeneration = generation;
    container.dataset.marqueeReady = "true";
    container.hidden = true;
    const query = container.dataset.query || "all";
    const order = container.dataset.order || "most-popular";
    const embedded = readEmbeddedVideos(container);
    try {
      const videos = embedded === null ? await fetchVideos(query, order) : embedded;
      if (container._favMarqueeGeneration !== generation) return;
      render(container, videos, query);
    } catch (error) {
      if (container._favMarqueeGeneration !== generation) return;
      container.hidden = true;
      setCategoryFeedPlaceholder(container, "Category videos are unavailable. Try again later.");
      // Allow a later category refresh or retry to initialize this container.
      delete container.dataset.marqueeReady;
      console.warn("Video marquee could not load:", error.message);
    }
  }

  // A large category response must not turn into a burst of provider requests.
  // Featured videos still load immediately; category carousels use a small queue.
  const categoryQueue = [];
  let categoryLoading = 0;
  const CATEGORY_CONCURRENCY = 2;

  function pumpCategoryQueue() {
    while (categoryLoading < CATEGORY_CONCURRENCY && categoryQueue.length) {
      const task = categoryQueue.shift();
      const container = task.container;
      if (task.cancelled || container.dataset.marqueeReady) {
        if (container._favMarqueeTask === task) {
          container._favMarqueeTask = null;
          delete container.dataset.marqueeQueued;
        }
        continue;
      }
      categoryLoading += 1;
      loadMarquee(container).finally(() => {
        categoryLoading -= 1;
        if (container._favMarqueeTask === task) {
          container._favMarqueeTask = null;
          delete container.dataset.marqueeQueued;
        }
        pumpCategoryQueue();
      });
    }
  }

  function queueCategory(container) {
    if (container.dataset.marqueeReady || container.dataset.marqueeQueued || container._favMarqueeTask) return;
    const task = { container, cancelled: false };
    container._favMarqueeTask = task;
    container.dataset.marqueeQueued = "true";
    categoryQueue.push(task);
    pumpCategoryQueue();
  }

  function initialize(container) {
    if (container.dataset.marqueeReady || container.dataset.marqueeQueued || container._favMarqueeTask) return;
    if (!container.dataset.categoryCarousel) return loadMarquee(container);

    // Category carousels are below the primary feed. Wait until their visible
    // parent approaches the viewport instead of fetching every category on
    // initial load. The queue remains the immediate fallback for older browsers.
    const parent = container.parentElement;
    if (parent && typeof window.IntersectionObserver === "function" && parent.dataset.favMarqueeVisible !== "true") {
      if (!parent._favMarqueeObserver) {
        const observer = new window.IntersectionObserver((entries, currentObserver) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          parent.dataset.favMarqueeVisible = "true";
          currentObserver.disconnect();
          parent._favMarqueeObserver = null;
          parent.querySelectorAll("[data-category-carousel]").forEach(queueCategory);
        }, { rootMargin: "100px 0px" });
        parent._favMarqueeObserver = observer;
        observer.observe(parent);
      }
      return;
    }
    queueCategory(container);
  }

  function destroy(container) {
    container._favMarqueeGeneration = (container._favMarqueeGeneration || 0) + 1;
    if (container._favMarqueeTask) container._favMarqueeTask.cancelled = true;
    container._favMarqueeTask = null;
    if (typeof container._favMarqueeCleanup === "function") container._favMarqueeCleanup();
    container._favMarqueeCleanup = null;
    delete container.dataset.marqueeReady;
    delete container.dataset.marqueeQueued;
  }

  window.FAVMarquee = { initialize, destroy };

  function boot() {
    // Category and featured carousels deliberately share this initialization path.
    document.querySelectorAll("[data-video-marquee]").forEach(initialize);
  }

  document.addEventListener("fav:marquees-changed", boot);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import CategoryLabel from "./CategoryLabel";

function categoryForVideo(video, categories, activeQuery) {
  const rawCategory = (Array.isArray(video.categories) ? video.categories[0] : video.categories)
    || video.category
    || video.category_name;
  if (rawCategory) return typeof rawCategory === "string" ? { name: rawCategory } : rawCategory;

  const query = String(activeQuery || "").trim();
  const matchingCategory = categories.find((category) =>
    category && String(category.name).toLowerCase() === query.toLowerCase(),
  );
  if (matchingCategory) return matchingCategory;
  return { name: query && query !== "all" ? query : "Featured" };
}

function MarqueeCard({ video, categories, activeQuery, priority = false }) {
  const [thumbFailed, setThumbFailed] = useState(false);
  const thumb = video.default_thumb?.src;
  const title = video.title || "Untitled listing";

  return (
    <div className="marquee-card">
      <a
        className="marquee-card-link"
        href={`/watch/${video.id}/`}
        aria-label={`Open details for ${title}`}
      >
        <div className="marquee-thumb">
          {thumb && !thumbFailed ? (
            <img
              src={thumb}
              alt=""
              width={640}
              height={360}
              loading={priority ? "eager" : "lazy"}
              fetchpriority={priority ? "high" : "auto"}
              decoding="async"
              onError={() => setThumbFailed(true)}
            />
          ) : (
            <div className="marquee-thumb-placeholder"><Play aria-hidden="true" /></div>
          )}
          {video.quality?.hd && (
            <span className="quality-badge">
              {Number(video.quality.fps) >= 60 ? "HD · 60 FPS" : "HD"}
            </span>
          )}
          <span className="duration">{video.length_min || "—"}</span>
          <span className="marquee-play" aria-hidden="true"><Play fill="currentColor" size={22} /></span>
        </div>
        <div className="marquee-card-body">
          <h3 title={title}>{title}</h3>
          <CategoryLabel
            category={categoryForVideo(video, categories, activeQuery)}
            className="marquee-category-label"
          />
          <div className="marquee-card-meta">
            <span>{Number(video.views || 0).toLocaleString("en")} views</span>
            {video.rate && <span>★ {video.rate}</span>}
          </div>
        </div>
      </a>
    </div>
  );
}

export default function VideoMarquee({
  videos = [],
  categories = [],
  activeQuery = "all",
  title = "Featured videos",
  eyebrow = "IN THIS FEED",
}) {
  const trackRef = useRef(null);
  const titleId = useId();
  const [userPaused, setUserPaused] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const categoryList = Array.isArray(categories) ? categories : [];
  const videoList = useMemo(() => {
    const seen = new Set();
    return (Array.isArray(videos) ? videos : [])
      .filter((video) => {
        if (!video || video.id === undefined || video.id === null || seen.has(video.id)) return false;
        seen.add(video.id);
        return true;
      });
  }, [videos]);
  const isPaused = userPaused || interacting || reducedMotion;

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setReducedMotion(media.matches);
    updatePreference();
    media.addEventListener?.("change", updatePreference);
    return () => media.removeEventListener?.("change", updatePreference);
  }, []);

  useEffect(() => {
    if (isPaused || videoList.length < 2) return undefined;
    const timer = window.setInterval(() => {
      const track = trackRef.current;
      if (!track) return;
      const amount = Math.max(track.clientWidth * 0.8, 280);
      const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 8;
      if (atEnd) {
        if (typeof track.scrollTo === "function") track.scrollTo({ left: 0, behavior: "smooth" });
        else track.scrollLeft = 0;
      } else if (typeof track.scrollBy === "function") {
        track.scrollBy({ left: amount, behavior: "smooth" });
      }
    }, 4500);
    return () => window.clearInterval(timer);
  }, [isPaused, videoList.length]);

  function scrollTrack(direction) {
    const track = trackRef.current;
    if (!track) return;
    const amount = Math.max(track.clientWidth * 0.8, 280) * direction;
    if (typeof track.scrollBy === "function") {
      track.scrollBy({ left: amount, behavior: reducedMotion ? "auto" : "smooth" });
    } else {
      track.scrollLeft += amount;
    }
  }

  if (videoList.length < 2) return null;

  return (
    <section
      className="video-marquee"
      aria-labelledby={titleId}
      onMouseEnter={() => setInteracting(true)}
      onMouseLeave={() => setInteracting(false)}
      onFocus={() => setInteracting(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setInteracting(false);
      }}
    >
      <div className="video-marquee-heading">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2 id={titleId}>{title}</h2>
        </div>
        <div className="video-marquee-controls">
          <button type="button" onClick={() => scrollTrack(-1)} aria-label="Previous videos">
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setUserPaused((paused) => !paused)}
            aria-label={userPaused ? "Resume video carousel" : "Pause video carousel"}
            aria-pressed={userPaused}
          >
            {userPaused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
          </button>
          <button type="button" onClick={() => scrollTrack(1)} aria-label="Next videos">
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        className="video-marquee-track"
        role="region"
        aria-roledescription="carousel"
        aria-label={title === "Featured videos" ? "Featured video carousel" : `${title} carousel`}
        tabIndex={0}
      >
        {videoList.map((video, index) => (
          <MarqueeCard
            key={video.id}
            video={video}
            categories={categoryList}
            activeQuery={activeQuery}
            priority={title === "Featured videos" && index === 0}
          />
        ))}
      </div>
    </section>
  );
}

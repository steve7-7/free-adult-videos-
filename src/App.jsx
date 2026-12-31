import { useEffect, useMemo, useRef, useState } from "react";
import {
  Search, Play, Flame, Clock3, Star, ChevronLeft, ChevronRight,
  Menu, X, ShieldCheck, ArrowLeft, Heart, Users, ExternalLink,
  Eye, CalendarDays, Film, BookmarkCheck, LayoutGrid
} from "lucide-react";
import { searchVideos, getVideoById, getPerformers, getCategories } from "./api";
import CategoryPanel from "./CategoryPanel";
import VideoMarquee from "./VideoMarquee";

const compact = (n = 0) => Intl.NumberFormat("en", { notation: n >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(Number(n) || 0);

const SITE_BASE = "https://freevideos.hyper.co.ke";
const SITE_NAME = "Free Adult Videos";
const HOME_PATH = "/homepage.html";
const PERFORMERS_PATH = "/performers.html";
const PERFORMERS_URL = `${SITE_BASE}${PERFORMERS_PATH}`;
const CATALOGUE_LINKS = [
  ["/recently-added.html", "Recently added"],
  ["/top-rated.html", "Top rated"],
  ["/trending-this-week.html", "Trending this week"],
  ["/trending-this-month.html", "Trending this month"],
  ["/longest.html", "Longest"],
  ["/shortest.html", "Shortest"],
];

function isRetiredHomePath(pathname) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return normalized === "/homepage";
}

function isHomePath(pathname) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  // /homepage.html is the only published home URL. The bare /homepage path is
  // deliberately not treated as home, so it falls through to the not-found
  // route instead of redirecting to a document that has no alias.
  return normalized === "/" || normalized === "/index.html" || normalized === HOME_PATH;
}

function isPerformersPath(pathname) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return normalized === "/performers" || normalized === PERFORMERS_PATH;
}

// Route-level document metadata. Crawlers read the prerendered HTML (see
// scripts/generate-seo.mjs); this keeps the client-rendered routes consistent
// for anything that executes the SPA, and marks the personal /saved page noindex.
function applySeo({ title, canonical = null, robots = "index,follow,max-image-preview:large" }) {
  if (typeof document === "undefined") return;
  document.title = title;
  let canonicalEl = document.querySelector('link[rel="canonical"]');
  if (canonical) {
    if (!canonicalEl) {
      canonicalEl = document.createElement("link");
      canonicalEl.rel = "canonical";
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.href = canonical;
  } else {
    canonicalEl?.remove();
  }
  let robotsEl = document.querySelector('meta[name="robots"]');
  if (!robotsEl) {
    robotsEl = document.createElement("meta");
    robotsEl.name = "robots";
    document.head.appendChild(robotsEl);
  }
  robotsEl.content = robots;
}

const SPA_PATH = /^\/watch\/[A-Za-z0-9]{11}\/?$/;
function isSpaPath(pathname) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  // Deliberately exclude home links: /homepage.html is a standalone vanilla-JS
  // page, so even links from watch/saved/performers must load that document.
  return isPerformersPath(pathname) || normalized === "/saved" || SPA_PATH.test(pathname);
}
function routeFromPath() {
  // Resolve a legacy hash before considering the path that contains it. This
  // keeps /#/performers and /index.html#/video/<id> working after the home
  // implementation has been removed.
  const legacy = legacyHashTarget();
  if (legacy === HOME_PATH) return { page: "redirect-home" };
  const path = legacy ? legacy.split(/[?#]/)[0] : (window.location.pathname || "/");
  const detail = path.match(/^\/watch\/([A-Za-z0-9]{11})\/?$/);
  if (detail) return { page: "video", id: detail[1] };
  const normalized = path.length > 1 ? path.replace(/\/+$/, "") : path;
  if (isPerformersPath(path)) return { page: "performers" };
  if (normalized === "/saved") return { page: "saved" };
  if (isHomePath(path)) return { page: "redirect-home" };
  return { page: "not-found" };
}
// Legacy hash links (#/video/<id>) -> real paths
function legacyHashTarget() {
  // A retired home path must stay on the not-found route even when it carries
  // an old home hash; only the real legacy entry points may redirect home.
  if (isRetiredHomePath(window.location.pathname || "")) return null;
  const hash = window.location.hash || "";
  const detail = hash.match(/^#\/video\/([A-Za-z0-9]{11})/);
  if (detail) return `/watch/${detail[1]}/`;
  if (hash.startsWith("#/performers")) return PERFORMERS_PATH;
  if (hash.startsWith("#/saved")) return "/saved/";
  if (hash === "#/" || hash === "#" || hash.startsWith("#/?")) return HOME_PATH;
  return null;
}
function homeRedirectTarget() {
  const hash = window.location.hash || "";
  const search = hash.startsWith("#/?") ? hash.slice(2) : window.location.search;
  return `${HOME_PATH}${search}`;
}

function AgeGate({ onAccept }) {
  return <div className="gate"><div className="gate-card">
    <div className="brand-mark">FAV</div><p className="eyebrow">AGE-RESTRICTED WEBSITE</p>
    <h1>Adults only</h1>
    <p className="gate-copy">This website is intended only for adults who are at least 18 years old, or the age of majority where they live.</p>
    <div className="gate-actions"><button className="primary-btn" onClick={onAccept}>I am 18 or older</button><button className="quiet-btn" onClick={() => window.location.href = "https://www.google.com/"}>I am under 18</button></div>
    <p className="gate-note"><ShieldCheck size={14}/> Age confirmation is a basic front-end gate, not legally sufficient age verification.</p>
  </div></div>;
}

function VideoCard({ video, saved, onToggleSave }) {
  const thumb = video.default_thumb?.src;
  const [thumbFailed,setThumbFailed]=useState(false);
  return <article className="video-card">
    <a className="video-open" href={`/watch/${video.id}/`} aria-label={`Open details for ${video.title}`}>
      <div className="thumb-wrap">
        {thumb && !thumbFailed ? <img src={thumb} alt="" loading="lazy" decoding="async" onError={()=>setThumbFailed(true)}/> : <div className="thumb-placeholder"><Play/></div>}
        {video.quality?.hd&&<span className="quality-badge">{Number(video.quality.fps)>=60?"HD · 60 FPS":"HD"}</span>}
        <span className="duration">{video.length_min || "—"}</span><span className="play-overlay"><Play fill="currentColor" size={25}/></span>
      </div>
      <div className="video-info"><h3 title={video.title}>{video.title}</h3>
        <div className="video-meta"><span><Eye size={13}/> {compact(video.views)} views</span><span><Star size={13}/> {video.rate || "—"}</span></div>
      </div>
    </a>
    <button className={`save-btn ${saved ? "is-saved" : ""}`} onClick={() => onToggleSave(video)} aria-label={saved ? `Remove ${video.title} from saved listings` : `Save ${video.title}`}><Heart size={15} fill={saved ? "currentColor" : "none"}/></button>
  </article>;
}

function Header({ mobileMenu, setMobileMenu, query, setQuery, submitSearch, savedCount }) {
  const catalogueMenuRef = useRef(null);
  const closeMobileMenu = () => {
    setMobileMenu(false);
    catalogueMenuRef.current?.removeAttribute("open");
  };

  useEffect(() => {
    const menu = catalogueMenuRef.current;
    if (!menu) return;
    const closeOutside = (event) => {
      if (menu.open && !menu.contains(event.target)) menu.removeAttribute("open");
    };
    document.addEventListener("click", closeOutside);
    return () => document.removeEventListener("click", closeOutside);
  }, []);

  return <>
    <div className="notice"><ShieldCheck size={14} aria-hidden="true"/> Adults only · Browse responsibly · <a href="/about.html">Safety information</a></div>
    <header className="topbar">
      <a className="brand" href={HOME_PATH}><span className="brand-mark">FAV</span><span>FREE ADULT <span className="brand-accent">VIDEOS</span><small>VIDEO DISCOVERY</small></span></a>
      <nav className={mobileMenu ? "nav open" : "nav"} id="main-nav" aria-label="Main navigation">
        <a href={HOME_PATH} onClick={closeMobileMenu}><Flame size={16} aria-hidden="true"/> Discover</a>
        <a href={PERFORMERS_PATH} onClick={closeMobileMenu}><Users size={15} aria-hidden="true"/> Performers</a>
        <a href="/categories.html" onClick={closeMobileMenu}><LayoutGrid size={15} aria-hidden="true"/> Categories</a>
        <details ref={catalogueMenuRef} className="catalogue-menu" onKeyDown={(event) => {
          if (event.key === "Escape" && event.currentTarget.open) {
            event.preventDefault();
            event.currentTarget.removeAttribute("open");
            event.currentTarget.querySelector("summary")?.focus();
          }
        }}>
          <summary>Browse <ChevronRight className="catalogue-menu-chevron" size={14} aria-hidden="true"/></summary>
          <div className="catalogue-menu-links">
            {CATALOGUE_LINKS.map(([href, label]) => <a key={href} href={href} onClick={closeMobileMenu}>{label}</a>)}
          </div>
        </details>
        <a href="/saved/" onClick={closeMobileMenu}><Heart size={15} aria-hidden="true"/> Saved (<span id="saved-count">{savedCount}</span>)</a>
      </nav>
      <form className="searchbar" id="topbar-search-form" action={HOME_PATH} method="get" role="search" onSubmit={submitSearch}><Search size={18} aria-hidden="true"/><input id="topbar-query" name="q" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search videos..." aria-label="Search videos"/><button type="submit">Search</button></form>
      <button className="mobile-menu" id="mobile-menu" type="button" onClick={() => {
        if (mobileMenu) catalogueMenuRef.current?.removeAttribute("open");
        setMobileMenu(v => !v);
      }} aria-label="Toggle menu" aria-expanded={mobileMenu} aria-controls="main-nav">{mobileMenu ? <X aria-hidden="true"/> : <Menu aria-hidden="true"/>}</button>
    </header>
  </>;
}

function VideoDetail({ id, savedIds, toggleSave }) {
  const [video,setVideo]=useState(null), [loading,setLoading]=useState(true), [error,setError]=useState("");
  const [related,setRelated]=useState([]),[relatedPage,setRelatedPage]=useState(1),[relatedPages,setRelatedPages]=useState(1),[relatedLoading,setRelatedLoading]=useState(false),[relatedError,setRelatedError]=useState(""),[relatedCategory,setRelatedCategory]=useState(""),[relatedRetry,setRelatedRetry]=useState(0);
  useEffect(()=>{let active=true; setLoading(true);setVideo(null);getVideoById(id).then(v=>{if(active){setVideo(v);setError(v?"":"This listing is unavailable or has been removed.");setRelatedCategory(v?.categories?.[0]?.name||"");setRelatedPage(1);}}).catch(e=>active&&setError(e.message)).finally(()=>active&&setLoading(false)); return ()=>{active=false;};},[id]);
  useEffect(()=>{
    const canonical = `${SITE_BASE}/watch/${id}/`;
    if (video) applySeo({ title:`${video.title || "Untitled"} | ${SITE_NAME}`, canonical });
    else if (error) applySeo({ title:`Listing unavailable | ${SITE_NAME}`, canonical, robots:"noindex,follow" });
  },[video,error,id]);
  useEffect(()=>{if(!video||!relatedCategory)return;let active=true;setRelatedLoading(true);setRelatedError("");searchVideos({query:relatedCategory,page:relatedPage,order:"most-popular",perPage:12}).then(d=>{if(active){setRelated((d.videos||[]).filter(v=>v.id!==video.id));setRelatedPages(d.total_pages||1);}}).catch(e=>active&&setRelatedError(e.message||"Could not load similar listings.")).finally(()=>active&&setRelatedLoading(false));return()=>{active=false;};},[video,relatedCategory,relatedPage,relatedRetry]);
  if(loading) return <div className="detail-loading"><div className="skeleton-player"/><p>Loading listing details…</p></div>;
  if(error || !video) return <div className="detail-empty"><a className="back-link" href={HOME_PATH}><ArrowLeft size={16}/> Back to discover</a><h2>Listing unavailable</h2><p>{error || "This listing could not be found."}</p></div>;
  const saved=savedIds.includes(video.id);
  return <main className="detail-page">
    <a className="back-link" href={HOME_PATH}><ArrowLeft size={16}/> Back to discover</a>
    <div className="detail-layout">
      <div className="player-column">
        <div className="player-frame"><iframe src={video.embed} title={video.title} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/></div>
        <h1>{video.title}</h1>
        <div className="detail-actions"><span><Eye size={15}/> {compact(video.views)} views</span><span><Star size={15}/> {video.rate || "—"}</span><span><Clock3 size={15}/> {video.length_min || "—"}</span><button className={saved?"is-saved":""} onClick={()=>toggleSave(video)}><Heart size={15} fill={saved?"currentColor":"none"}/>{saved?"Saved":"Save listing"}</button></div>
        <section className="detail-panel"><h3>Listing information</h3><p><CalendarDays size={15}/> Added: {video.added || "Not provided"}</p><p><Film size={15}/> ID: {video.id}</p>{video.quality && <p><Star size={15}/> Quality: {video.quality.hd ? "HD" : "Standard"}{video.quality.fps ? ` · ${video.quality.fps} FPS` : ""}</p>}
          {video.keywords && <div className="keyword-list">{video.keywords.split(",").map(k=><a rel="nofollow" key={k} href={`${HOME_PATH}?q=${encodeURIComponent(k.trim())}`}>{k.trim()}</a>)}</div>}
        </section>
        {video.categories?.length>0 && <section className="detail-panel"><h3>Appears in</h3><div className="category-row">{video.categories.map(c=><a className="category-chip" key={c.id} href={c.slug?`/category/${encodeURIComponent(c.slug)}/`:`${HOME_PATH}?q=${encodeURIComponent(c.name)}`}>{c.name}</a>)}</div></section>}
        {video.pornstars?.length>0 && <section className="detail-panel"><h3>Performers</h3><div className="performer-tags">{video.pornstars.map(p=><span key={p.id}>{p.name}</span>)}</div></section>}
      </div>
      <aside className="detail-sidebar"><div className="side-note"><ShieldCheck/><h3>Browse responsibly</h3><p>Only access lawful material involving consenting adults. Use the provider's reporting and removal processes for policy violations.</p></div><a className="external-link" href={video.url} target="_blank" rel="noreferrer">Open source page <ExternalLink size={14}/></a></aside>
    </div>
    {video.categories?.length>0&&<section className="related-section" aria-labelledby="related-title">
      <div className="section-heading related-heading"><div><span className="eyebrow">MORE TO EXPLORE</span><h2 id="related-title">Similar listings</h2><p className="subtle">Browse more in {relatedCategory}.</p></div>
        {video.categories.length>1&&<div className="category-row related-category-picks" aria-label="Choose a related category">{video.categories.map(c=><button key={c.id} className={`category-chip ${relatedCategory===c.name?"active-chip":""}`} onClick={()=>{setRelatedCategory(c.name);setRelatedPage(1);}}>{c.name}</button>)}</div>}
      </div>
      <VideoMarquee
        videos={related}
        categories={video.categories}
        activeQuery={relatedCategory}
        title="More like this"
        eyebrow="RELATED FEED"
      />
      {relatedError&&<div className="error-panel"><p>{relatedError}</p><button onClick={()=>setRelatedRetry(v=>v+1)}>Try again</button></div>}
      {relatedLoading?<div className="loading-grid">{Array.from({length:8}).map((_,i)=><div className="skeleton" key={i}><div/><span/><span/></div>)}</div>:related.length>0?<div className="video-grid">{related.map(v=><VideoCard key={v.id} video={v} saved={savedIds.includes(v.id)} onToggleSave={toggleSave}/>)}</div>:!relatedError&&<div className="empty-state"><h3>No similar listings found</h3><p>Try another category above.</p></div>}
      {relatedPages>1&&<div className="pagination"><button disabled={relatedPage<=1||relatedLoading} onClick={()=>setRelatedPage(p=>p-1)}><ChevronLeft size={17}/> Previous</button><span>Page <b>{relatedPage}</b> of {relatedPages}</span><button disabled={relatedPage>=relatedPages||relatedLoading} onClick={()=>setRelatedPage(p=>p+1)}>Next <ChevronRight size={17}/></button></div>}
    </section>}
  </main>;
}

function performerProfileHref(performer) {
  const key = String(performer.id ?? performer.name ?? "");
  return `/profile.html?performer=${encodeURIComponent(key)}`;
}

function PerformersPage({ onBrowseCategory, onBrowseAllCategories }) {
  const [items,setItems]=useState([]),[page,setPage]=useState(1),[totalPages,setTotalPages]=useState(1),[loading,setLoading]=useState(true),[error,setError]=useState("");
  const [categories,setCategories]=useState([]);
  const [categoriesLoading,setCategoriesLoading]=useState(true);
  const [categoriesError,setCategoriesError]=useState("");
  const [categoryRetry,setCategoryRetry]=useState(0);
  useEffect(()=>{let active=true;setLoading(true);getPerformers({page,perPage:36}).then(d=>{if(active){setItems(d.pornstars||[]);setTotalPages(d.total_pages||1);}}).catch(e=>active&&setError(e.message)).finally(()=>active&&setLoading(false));return()=>{active=false;};},[page]);

  useEffect(()=>{
    let active=true;
    setCategoriesLoading(true);
    setCategoriesError("");
    getCategories().then(data=>{
      if(!active)return;
      const next=Array.isArray(data.categories)?data.categories:[];
      setCategories(next);
      if(!next.length)setCategoriesError("No categories were returned by the catalogue.");
    }).catch(error=>{
      if(active)setCategoriesError(error.message||"Categories could not be loaded.");
    }).finally(()=>{
      if(active)setCategoriesLoading(false);
    });
    return()=>{active=false;};
  },[categoryRetry]);

  return <main className="directory-page"><div className="section-heading"><div><span className="eyebrow">DIRECTORY</span><h1>Performers</h1><p className="subtle">Browse the public performer index returned by the API.</p></div></div>
    <CategoryPanel
      categories={categories}
      error={categoriesError}
      onRetry={()=>setCategoryRetry(value=>value+1)}
      onBrowse={onBrowseCategory}
      onBrowseAll={onBrowseAllCategories}
      isLoading={()=>categoriesLoading}
    />
    {error&&<div className="error-panel">{error}</div>}
    {loading?<div className="loading-grid">{Array.from({length:12}).map((_,i)=><div className="skeleton" key={i}><div/><span/></div>)}</div>:<div className="performer-grid">{items.map(p=><a className="performer-card" key={p.id ?? p.name} href={performerProfileHref(p)}><span className="performer-avatar"><Users/></span><strong>{p.name}</strong><small>{compact(p.videos)} listings · {compact(p.photos)} photos</small><ChevronRight size={13}/></a>)}</div>}
    <div className="pagination"><button disabled={page<=1||loading} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={17}/> Previous</button><span>Page <b>{page}</b> of {totalPages}</span><button disabled={page>=totalPages||loading} onClick={()=>setPage(p=>p+1)}>Next <ChevronRight size={17}/></button></div>
    <p><a href="/profile.html">Performer profiles</a></p>
  </main>;
}

function SavedPage({ saved, savedIds, toggleSave }) {
  return <main className="directory-page"><div className="section-heading"><div><span className="eyebrow">YOUR LIBRARY</span><h1>Saved listings</h1><p className="subtle">Saved locally in this browser on this device.</p></div></div>
    <VideoMarquee videos={saved} title="Your saved videos" eyebrow="YOUR LIBRARY" />
    {saved.length ? <div className="video-grid">{saved.map(v=><VideoCard key={v.id} video={v} saved={savedIds.includes(v.id)} onToggleSave={toggleSave}/>)}</div> : <div className="empty-state"><BookmarkCheck size={28}/><h3>No saved listings yet</h3><p>Use the heart icon on any listing to add it here.</p><a className="primary-btn" href={HOME_PATH}>Explore listings</a></div>}
  </main>;
}

function NotFoundPage() {
  return <main className="detail-empty"><h1>Page not found</h1><p>The requested page could not be found.</p><a className="back-link" href={HOME_PATH}>Back to discover</a></main>;
}

export default function App() {
  const [ageOk,setAgeOk]=useState(()=>sessionStorage.getItem("adult-confirmed")==="yes");
  const [route,setRoute]=useState(routeFromPath);
  const [query,setQuery]=useState("");
  const [mobileMenu,setMobileMenu]=useState(false);
  const homeRedirectStarted=useRef(false);
  // Key renamed with the site (formerly "afterdark-saved"); fall back to the old
  // key so existing visitors keep their saved listings, then re-save under the new one.
  const [saved,setSaved]=useState(()=>{try{return JSON.parse(localStorage.getItem("free-adult-videos-saved")||localStorage.getItem("afterdark-saved")||"[]");}catch{return[];}});
  const savedIds=useMemo(()=>saved.map(v=>v.id),[saved]);

  // Keep document title / canonical / robots in sync with the active SPA route.
  useEffect(()=>{
    if(route.page==="redirect-home") return;
    if(route.page==="performers") applySeo({ title:`Performers | ${SITE_NAME}`, canonical:PERFORMERS_URL });
    else if(route.page==="saved") applySeo({ title:`Saved | ${SITE_NAME}`, canonical:`${SITE_BASE}/saved/`, robots:"noindex,follow" });
    else if(route.page==="video") applySeo({ title:`Loading listing… | ${SITE_NAME}`, canonical:`${SITE_BASE}/watch/${route.id}/`, robots:"noindex,follow" });
    else if(route.page==="not-found") applySeo({ title:`Page not found | ${SITE_NAME}`, robots:"noindex,follow" });
  },[route]);

  // The React home is gone. Old home entry points load the standalone document
  // instead of mounting a second catalogue implementation.
  useEffect(()=>{
    if(route.page!=="redirect-home") {
      homeRedirectStarted.current=false;
      return;
    }
    if(homeRedirectStarted.current)return;
    homeRedirectStarted.current=true;
    // A static host should serve homepage.html directly. Avoid a loop if a
    // fallback server accidentally sends that exact URL through this shell.
    if(window.location.pathname.replace(/\/+$/, "")===HOME_PATH && !window.location.hash)return;
    window.location.replace(homeRedirectTarget());
  },[route]);

  useEffect(()=>{
    const legacy = legacyHashTarget();
    if (legacy === HOME_PATH) {
      setRoute({ page: "redirect-home" });
      return;
    }
    if (legacy) {
      window.history.replaceState({}, "", legacy);
      setRoute(routeFromPath());
    }
    if (isHomePath(window.location.pathname)) {
      setRoute({ page: "redirect-home" });
      return;
    }
    // Intercept same-origin clicks on the remaining SPA routes only.
    const onClick = (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (e.button ?? 0) !== 0) return;
      const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.getAttribute("href"), window.location.origin);
      if (url.origin !== window.location.origin) return;
      if (url.search || url.hash) return;
      if (!isSpaPath(url.pathname)) return;
      e.preventDefault();
      window.history.pushState({}, "", url.pathname);
      window.scrollTo(0, 0);
      setRoute(routeFromPath());
      setMobileMenu(false);
    };
    const onPop = () => {
      if (legacyHashTarget()===HOME_PATH || isHomePath(window.location.pathname)) {
        setRoute({ page: "redirect-home" });
        return;
      }
      setRoute(routeFromPath());
      setMobileMenu(false);
    };
    document.addEventListener("click", onClick);
    window.addEventListener("popstate", onPop);
    return () => { document.removeEventListener("click", onClick); window.removeEventListener("popstate", onPop); };
  },[]);
  useEffect(()=>{localStorage.setItem("free-adult-videos-saved",JSON.stringify(saved));},[saved]);

  function navigateToStandaloneHome(term = "") {
    const params = new URLSearchParams();
    if (term && term !== "all") params.set("q", term);
    const search = params.toString();
    window.location.assign(`${HOME_PATH}${search ? `?${search}` : ""}`);
  }
  function submitSearch(e){e.preventDefault();navigateToStandaloneHome(query.trim()||"all");}
  function toggleSave(video){setSaved(current=>current.some(v=>v.id===video.id)?current.filter(v=>v.id!==video.id):[video,...current]);}

  if(route.page==="redirect-home") return <main className="detail-empty"><p>Redirecting to the standalone catalogue…</p><a className="back-link" href={HOME_PATH}>Open catalogue</a></main>;
  if(!ageOk)return <AgeGate onAccept={()=>{sessionStorage.setItem("adult-confirmed","yes");setAgeOk(true);}}/>;
  return <div className="app-shell">
    <Header mobileMenu={mobileMenu} setMobileMenu={setMobileMenu} query={query} setQuery={setQuery} submitSearch={submitSearch} savedCount={saved.length}/>
    {route.page==="video"&&<VideoDetail id={route.id} savedIds={savedIds} toggleSave={toggleSave}/>}
    {route.page==="performers"&&<PerformersPage onBrowseCategory={navigateToStandaloneHome} onBrowseAllCategories={navigateToStandaloneHome}/>}
    {route.page==="saved"&&<SavedPage saved={saved} savedIds={savedIds} toggleSave={toggleSave}/>}
    {route.page==="not-found"&&<NotFoundPage/>}
    <footer><a className="footer-brand" href={HOME_PATH}>FREE<span> ADULT VIDEOS</span></a><span>Independent discovery interface · Metadata supplied by Eporner API</span><div><a href="/categories.html">All categories</a><a href="/about.html">Safety</a><a href="/about.html">About</a><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a><a href="/contact.html">Contact</a><a href="/report.html">Report content</a><a href="/recently-added.html">Recently added</a><a href="/most-popular.html">Most popular</a><a href="/top-rated.html">Top rated</a><a href="/trending-this-week.html">Trending this week</a><a href="/trending-this-month.html">Trending this month</a><a href="/longest.html">Longest</a><a href="/shortest.html">Shortest</a><a href="https://www.eporner.com/api/v2/#terms" target="_blank" rel="noreferrer">API terms</a></div></footer>
  </div>;
}

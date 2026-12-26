import { useEffect, useRef, useState, type ReactNode } from "react";
import { type AppConnection, type SocialLink, type SocialPlatform } from "./config";
import OwnerPortal from "./OwnerPortal";
import VisitorCounter from "./VisitorCounter";
import { useProfileStore } from "./profile-store";

interface DirectoryProfile {
  username: string;
  displayName: string;
  biography: string;
  profileImage: string;
  accentColor: string;
}

function ProfileDirectory() {
  const [query, setQuery] = useState("");
  const [profiles, setProfiles] = useState<DirectoryProfile[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(true);
  const [directoryError, setDirectoryError] = useState("");

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoadingDirectory(true);
      setDirectoryError("");
      try {
        const response = await fetch(`/api/account/directory?q=${encodeURIComponent(query.trim())}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const payload: unknown = await response.json();
        if (!response.ok || typeof payload !== "object" || payload === null || !("profiles" in payload) || !Array.isArray(payload.profiles)) {
          throw new Error("The profile directory couldn't be loaded.");
        }
        if (active) setProfiles(payload.profiles as DirectoryProfile[]);
      } catch (error) {
        if (active && !(error instanceof DOMException && error.name === "AbortError")) {
          setDirectoryError(error instanceof Error ? error.message : "The profile directory couldn't be loaded.");
        }
      } finally {
        if (active) setLoadingDirectory(false);
      }
    }, 180);

    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  return (
    <section className="welcome-directory" id="welcome-people">
      <div className="welcome-section-heading">
        <p className="welcome-eyebrow"><span /> FIND YOUR PEOPLE</p>
        <h2>Little worlds, all together.</h2>
        <p>Search public YourSpace profiles and discover what everyone is into.</p>
      </div>
      <label className="directory-search">
        <Icon name="search" size={19} />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by name or username..."
          aria-label="Search public profiles"
          maxLength={48}
        />
        {query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search">×</button>}
      </label>
      {directoryError ? (
        <p className="directory-message directory-error">{directoryError}</p>
      ) : loadingDirectory ? (
        <p className="directory-message">Finding spaces…</p>
      ) : profiles.length === 0 ? (
        <p className="directory-message">No public profiles found. Try another name or username.</p>
      ) : (
        <>
          <div className="directory-results-label">{profiles.length === 50 ? "SHOWING THE LATEST 50 MATCHES" : `${profiles.length} PUBLIC ${profiles.length === 1 ? "SPACE" : "SPACES"} FOUND`}</div>
          <div className="directory-grid">
            {profiles.map((person) => (
              <a className="directory-card" href={`/${encodeURIComponent(person.username)}`} key={person.username}>
                {person.profileImage ? (
                  <img src={person.profileImage} alt="" className="directory-avatar" loading="lazy" />
                ) : (
                  <span className="directory-avatar directory-avatar-fallback" style={{ background: person.accentColor }}>{person.displayName.slice(0, 1).toUpperCase()}</span>
                )}
                <span className="directory-card-copy">
                  <strong>{person.displayName}</strong>
                  <small>@{person.username}</small>
                  {person.biography && <span>{person.biography}</span>}
                </span>
                <Icon name="chevron" size={17} />
              </a>
            ))}
          </div>
        </>
      )}
      <p className="directory-privacy-note">Only profiles set to public appear here.</p>
    </section>
  );
}

const navigation = [
  { label: "About", href: "#about" },
  { label: "Games", href: "#gaming" },
  { label: "Connections", href: "#connections" },
  { label: "Music", href: "#music" },
  { label: "Setup", href: "#setup" },
  { label: "Projects", href: "#projects" },
];

type SpotifyTimeRange = "short_term" | "medium_term" | "long_term";

interface SpotifyTrack {
  title: string;
  artist: string;
  image: string | null;
  url: string | null;
}

interface SpotifyArtist {
  name: string;
  image: string | null;
  url: string | null;
}

interface SpotifyData {
  connected: true;
  isPlaying: boolean;
  currentTrack: SpotifyTrack | null;
  topTracks: SpotifyTrack[];
  topArtists: SpotifyArtist[];
  timeRange: SpotifyTimeRange;
  updatedAt: number;
}

type SpotifyResponse = SpotifyData | { connected: false; message: string };

function spotifyRangeLabel(range: SpotifyTimeRange) {
  if (range === "short_term") return "4 weeks";
  if (range === "long_term") return "about 1 year";
  return "6 months";
}

function isSpotifyTrack(value: unknown): value is SpotifyTrack {
  return typeof value === "object" && value !== null &&
    "title" in value && typeof value.title === "string" &&
    "artist" in value && typeof value.artist === "string" &&
    "image" in value && (typeof value.image === "string" || value.image === null) &&
    "url" in value && (typeof value.url === "string" || value.url === null);
}

function isSpotifyArtist(value: unknown): value is SpotifyArtist {
  return typeof value === "object" && value !== null &&
    "name" in value && typeof value.name === "string" &&
    "image" in value && (typeof value.image === "string" || value.image === null) &&
    "url" in value && (typeof value.url === "string" || value.url === null);
}

function isSpotifyResponse(value: unknown): value is SpotifyResponse {
  if (typeof value !== "object" || value === null || !("connected" in value)) return false;
  if (value.connected === false) return "message" in value && typeof value.message === "string";
  return value.connected === true &&
    "isPlaying" in value && typeof value.isPlaying === "boolean" &&
    "currentTrack" in value && (value.currentTrack === null || isSpotifyTrack(value.currentTrack)) &&
    "topTracks" in value && Array.isArray(value.topTracks) && value.topTracks.every(isSpotifyTrack) &&
    "topArtists" in value && Array.isArray(value.topArtists) && value.topArtists.every(isSpotifyArtist) &&
    "timeRange" in value &&
      (value.timeRange === "short_term" || value.timeRange === "medium_term" || value.timeRange === "long_term") &&
    "updatedAt" in value && typeof value.updatedAt === "number";
}

const icons: Record<string, ReactNode> = {
  arrow: <path d="M7 17 17 7M7 7h10v10" />,
  arrowUp: <path d="m6 14 6-6 6 6M12 8v12" />,
  check: <path d="m5 12 4 4L19 6" />,
  chevron: <path d="m9 18 6-6-6-6" />,
  code: <><path d="m8 17-5-5 5-5M16 7l5 5-5 5M14 4l-4 16" /></>,
  cpu: <><rect x="5" y="5" width="14" height="14" rx="2" /><path d="M9 9h6v6H9zM9 1v4m6-4v4M9 19v4m6-4v4M1 9h4m-4 6h4m14-6h4m-4 6h4" /></>,
  gamepad: <><path d="M6 12h4m-2-2v4m7-1h.01M18 11h.01" /><path d="M6.5 7h11a4.5 4.5 0 0 1 4.4 5.4l-.8 3.3a2.8 2.8 0 0 1-4.6 1.4l-2.2-1.8h-4.6l-2.2 1.8a2.8 2.8 0 0 1-4.6-1.4l-.8-3.3A4.5 4.5 0 0 1 6.5 7Z" /></>,
  headphones: <><path d="M3 14v-3a9 9 0 0 1 18 0v3" /><path d="M5 14h2v6H5a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2Zm12 0h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2z" /></>,
  keyboard: <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 12h.01M10 12h.01M14 12h.01M18 12h.01M8 15h8" /></>,
  link: <><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  memory: <><rect x="3" y="7" width="18" height="10" rx="2" /><path d="M7 7v4h4V7m4 0v4h4V7M7 17v3m5-3v3m5-3v3M1 10v4m22-4v4" /></>,
  moon: <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />,
  monitor: <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8m-4-4v4" /></>,
  mouse: <><rect x="6" y="2" width="12" height="20" rx="6" /><path d="M12 2v6" /></>,
  music: <><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>,
  sparkle: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-2-5.8L4 11l6-2.2L12 3Z" /><path d="m19 14 1.2 2.8L23 18l-2.8 1.2L19 22l-1.2-2.8L15 18l2.8-1.2L19 14Z" /></>,
  board: <><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M8 8h4v4H8zm7-1h2m-2 4h2m-9 5h10m-10 2h5" /></>,
  github: <><path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 6v-3.9a3.4 3.4 0 0 0-.9-2.7c3 0 6.1-1.8 6.1-6A4.7 4.7 0 0 0 19 6.1 4.3 4.3 0 0 0 18.9 3S17.8 2.7 15 4.5a13.4 13.4 0 0 0-7 0C5.2 2.7 4.1 3 4.1 3A4.3 4.3 0 0 0 4 6.1a4.7 4.7 0 0 0-1.2 3.3c0 4.2 3.1 6 6.1 6A3.4 3.4 0 0 0 8 18v4" /></>,
  spotify: <><circle cx="12" cy="12" r="9" /><path d="M7 9.5c3.4-1 7.3-.6 10 .8m-9 2c2.8-.8 5.8-.4 8 .7m-7 2c2-.5 4.2-.2 6 .6" /></>,
  discord: <><path d="M8 8c2.5-1 5.5-1 8 0l1 7a10 10 0 0 1-3 1l-.5-1.2m-5 0L8 16a10 10 0 0 1-3-1l1-7" /><path d="M9 11h.01M15 11h.01M7 6l1-2 2 1m7 1-1-2-2 1" /></>,
  youtube: <><rect x="3" y="5" width="18" height="14" rx="4" /><path d="m10 9 5 3-5 3z" /></>,
  twitch: <><path d="M4 3h17v12l-5 5h-4l-3 3v-3H4V3Z" /><path d="M9 8v4m6-4v4" /></>,
  steam: <><circle cx="12" cy="12" r="9" /><circle cx="15.5" cy="8.5" r="2.5" /><path d="m6 15 4 2m4-6-5 5" /></>,
};

function Icon({ name, size = 18, className = "" }: { name: string; size?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icons[name] ?? icons.sparkle}
    </svg>
  );
}

function SocialIcon({ platform }: { platform: SocialPlatform }) {
  return <Icon name={platform} size={19} />;
}

function SectionHeading({
  eyebrow,
  title,
  note,
  id,
}: {
  eyebrow: string;
  title: string;
  note?: string;
  id: string;
}) {
  return (
    <div className="section-heading">
      <div>
        <p className="eyebrow"><span className="eyebrow-dot" />{eyebrow}</p>
        <h2 id={id}>{title}</h2>
      </div>
      {note && <p className="section-note">{note}</p>}
    </div>
  );
}

function App() {
  const isOwnerPath =
    window.location.pathname === "/owner" ||
    window.location.pathname === "/owner.html";
  const profile = useProfileStore().profile;
  const normalizedPathname = window.location.pathname.replace(/\/+$/, "").toLowerCase();
  const isWelcomePath =
    normalizedPathname === "" ||
    normalizedPathname === "/" ||
    normalizedPathname === "/index.html";
  const isHomePath =
    normalizedPathname === "/404.html" ||
    normalizedPathname === `/${profile.username.trim().toLowerCase()}`;
  const isKnownPath = isWelcomePath || isHomePath || isOwnerPath;
  const isLocalHost = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  const [spotifyData, setSpotifyData] = useState<SpotifyData | null>(null);
  const [spotifyRange, setSpotifyRange] = useState<SpotifyTimeRange>("medium_term");
  const [spotifyNotice, setSpotifyNotice] = useState("");
  const [spotifyError, setSpotifyError] = useState("");
  const musicSongs: SpotifyTrack[] = spotifyData
    ? spotifyData.topTracks
    : profile.music.songs.map((song) => ({ title: song.title, artist: song.artist, image: null, url: null }));
  const musicArtists: SpotifyArtist[] = spotifyData
    ? spotifyData.topArtists
    : profile.music.artists.map((name) => ({ name, image: null, url: null }));
  const hasAbout = Boolean(profile.about.introduction.trim()) ||
    profile.about.interests.length > 0 ||
    profile.about.favourites.length > 0 ||
    profile.about.facts.length > 0 ||
    profile.about.goals.length > 0 ||
    profile.about.personality.length > 0;
  const steamProfiles = profile.socialLinks.filter(
    (social) => social.platform === "steam" && safeProfileUrl(social.url, true),
  );
  const hasGaming = profile.games.length > 0 ||
    profile.gamingMilestones.length > 0 ||
    steamProfiles.length > 0;
  const hasConnections = profile.connections.length > 0;
  const currentItems = profile.currently.filter((item) => item.label.trim() && item.value.trim());
  const hasCurrent = currentItems.length > 0;
  const hasListeningCard = Boolean(
    spotifyData ||
    profile.music.currentlyListening.title.trim() ||
    profile.music.currentlyListening.artist.trim() ||
    profile.music.listeningNote.trim() ||
    safeProfileUrl(profile.music.spotifyUrl),
  );
  const hasMusicPicks = musicSongs.length > 0 || musicArtists.length > 0 || Boolean(spotifyData);
  const hasMusic = hasListeningCard ||
    hasMusicPicks ||
    profile.music.playlists.length > 0 ||
    profile.music.albums.length > 0;
  const hasSetup = profile.setup.length > 0;
  const hasProjects = profile.projects.length > 0;
  const hasSocials = profile.socialLinks.length > 0;
  const visibleNavigation = navigation.filter((item) => {
    switch (item.href) {
      case "#about": return hasAbout;
      case "#gaming": return hasGaming;
      case "#connections": return hasConnections;
      case "#music": return hasMusic;
      case "#setup": return hasSetup;
      case "#projects": return hasProjects;
      default: return true;
    }
  });
  const currentSpotlight = currentItems.find(
    (item) => item.label.toLowerCase() === "working on" && item.value.trim(),
  ) ?? currentItems.find((item) => item.value.trim());
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState<"dark" | "light">(
    () => window.localStorage.getItem("portfolio-theme") === "light" ? "light" : "dark",
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const menuToggleRef = useRef<HTMLButtonElement>(null);
  const [activeSection, setActiveSection] = useState("");
  const [showTop, setShowTop] = useState(false);
  const [toast, setToast] = useState("");
  const [secretClicks, setSecretClicks] = useState(0);

  useEffect(() => {
    if (!isHomePath || isLocalHost || profile.username !== "alex") return;
    let active = true;
    let timeout = 0;

    const refreshSpotify = async () => {
      if (document.hidden) {
        timeout = window.setTimeout(() => void refreshSpotify(), 15_000);
        return;
      }
      try {
        const response = await fetch(profile.username === "alex" ? `/api/spotify?time_range=${spotifyRange}` : `/api/account/spotify?username=${encodeURIComponent(profile.username)}&time_range=${spotifyRange}`, { cache: "no-store" });
        const payload: unknown = await response.json();
        if (!response.ok) {
          const message = typeof payload === "object" && payload !== null &&
            "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "Spotify data could not be loaded.";
          throw new Error(message);
        }
        if (!isSpotifyResponse(payload)) {
          throw new Error("Spotify returned data in an unexpected format.");
        }
        if (!active) return;

        if (!payload.connected) {
          setSpotifyData(null);
          setSpotifyNotice(payload.message);
          setSpotifyError("");
          return;
        }

        setSpotifyData(payload);
        setSpotifyNotice("");
        setSpotifyError("");
        timeout = window.setTimeout(() => void refreshSpotify(), 30_000);
      } catch (error) {
        if (!active) return;
        setSpotifyError(error instanceof Error ? error.message : "Spotify data could not be loaded.");
        timeout = window.setTimeout(() => void refreshSpotify(), 60_000);
      }
    };

    const handleVisibility = () => {
      if (!document.hidden && active) {
        window.clearTimeout(timeout);
        void refreshSpotify();
      }
    };

    setSpotifyNotice("Checking Spotify connection…");
    setSpotifyError("");
    void refreshSpotify();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [isHomePath, isLocalHost, spotifyRange]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document.documentElement.style.setProperty("--profile-accent", profile.accentColor);
    window.localStorage.setItem("portfolio-theme", theme);
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "dark" ? "#111114" : "#f5f4f8");
  }, [theme, profile.accentColor]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setLoading(false),
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 520,
    );
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isHomePath) return;
    const sections = document.querySelectorAll<HTMLElement>("[data-section]");
    const reveals = document.querySelectorAll<HTMLElement>(".reveal");
    const revealObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1 },
    );
    reveals.forEach((element) => revealObserver.observe(element));

    const sectionObserver = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) setActiveSection(`#${visible.target.id}`);
      },
      { rootMargin: "-25% 0px -65% 0px" },
    );
    sections.forEach((section) => sectionObserver.observe(section));

    const handleScroll = () => setShowTop(window.scrollY > 560);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      revealObserver.disconnect();
      sectionObserver.disconnect();
      window.removeEventListener("scroll", handleScroll);
    };
  }, [isHomePath, profile, spotifyData]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      menuToggleRef.current?.focus();
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [menuOpen]);

  useEffect(() => {
    if (!isHomePath) return;
    const targetUsername = profile.username.trim().toLowerCase();
    if (!targetUsername) return;
    let sequence = "";
    const handleKey = (event: KeyboardEvent) => {
      if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
      sequence = `${sequence}${event.key.toLowerCase()}`.slice(-targetUsername.length);
      if (sequence === targetUsername) {
        showToast("You found the quiet corner ✳");
        sequence = "";
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isHomePath, profile.username]);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }

  async function handleCopyProfileLink() {
    const shareUrl = `${window.location.origin}/${profile.username.trim().toLowerCase()}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Profile link copied — ready to share on Discord");
    } catch {
      showToast(shareUrl);
    }
  }

  function handleSigilClick() {
    const next = secretClicks + 1;
    setSecretClicks(next);
    if (next === 5) {
      showToast("Five little clicks. One tiny secret. ✨");
      setSecretClicks(0);
    }
  }

  if (isOwnerPath) {
    return (
      <OwnerPortal
        theme={theme}
        onToggleTheme={() => setTheme(theme === "dark" ? "light" : "dark")}
      />
    );
  }

  if (isWelcomePath) {
    return (
      <main className="welcome-page">
        <header className="welcome-nav">
          <a className="welcome-brand" href="/" aria-label="YourSpace home">
            <span className="welcome-brand-mark">y<span>.</span></span><span>YourSpace</span>
          </a>
          <nav aria-label="Main navigation">
            <a href="#welcome-features">Discover</a>
            <a href="/alex">Explore Alex's space</a>
            <a className="welcome-nav-cta" href="/account">Get started <Icon name="arrow" size={14} /></a>
          </nav>
        </header>
        <section className="welcome-hero">
          <div className="welcome-glow welcome-glow-one" /><div className="welcome-glow welcome-glow-two" />
          <div className="welcome-hero-copy">
            <p className="welcome-eyebrow"><span /> A LITTLE CORNER OF THE INTERNET</p>
            <h1>Your space.<br /><span>Your little world.</span></h1>
            <p className="welcome-description">A place to bring your online world together. Share the things you love, show off what you're playing, and make a corner of the internet that feels like you.</p>
            <div className="welcome-actions">
              <a className="welcome-button welcome-button-primary" href="/account">Create your space <Icon name="arrow" size={16} /></a>
              <a className="welcome-button welcome-button-quiet" href="/alex">Explore a profile <Icon name="chevron" size={16} /></a>
            </div>
            <div className="welcome-note"><span className="welcome-note-dot" /> Made for the things that make you, you.</div>
          </div>
          <div className="welcome-preview" aria-label="Preview of a personal YourSpace profile">
            <div className="welcome-preview-top"><span><i /><i /><i /></span><small>YOURSPACE / PROFILE PREVIEW</small><span className="welcome-preview-menu">···</span></div>
            <div className="welcome-preview-cover"><span className="welcome-orbit welcome-orbit-a" /><span className="welcome-orbit welcome-orbit-b" /><span className="welcome-preview-star">✳</span></div>
            <div className="welcome-preview-person"><div className="welcome-avatar">y<span>.</span></div><div><b>Your name here</b><small>@yourusername</small></div><span className="welcome-online"><i /> YOUR SPACE</span></div>
            <p className="welcome-preview-bio">A small introduction. A few favourite things. Everything that makes this corner yours.</p>
            <div className="welcome-preview-tags"><span>GAMES</span><span>MUSIC</span><span>PROJECTS</span></div>
            <div className="welcome-preview-bottom"><span>YOUR CORNER OF THE INTERNET</span><span>✳</span></div>
          </div>
          <div className="welcome-scroll-cue"><span /> SCROLL TO EXPLORE</div>
        </section>
        <ProfileDirectory />
        <section className="welcome-features" id="welcome-features">
          <div className="welcome-section-heading"><p className="welcome-eyebrow"><span /> A SPACE THAT FEELS LIKE YOURS</p><h2>More than a profile.</h2><p>All the little pieces of your online life, in one place.</p></div>
          <div className="welcome-feature-grid">
            <article className="welcome-feature-card"><span className="welcome-feature-icon"><Icon name="sparkle" size={20} /></span><span className="welcome-feature-number">01 / PERSONAL</span><h3>Make it yours</h3><p>Choose your details, add your socials, and give your page its own personality.</p></article>
            <article className="welcome-feature-card"><span className="welcome-feature-icon"><Icon name="gamepad" size={20} /></span><span className="welcome-feature-number">02 / INTERESTS</span><h3>Show what you love</h3><p>Share your games, setup, projects, music, and the things you're into lately.</p></article>
            <article className="welcome-feature-card"><span className="welcome-feature-icon"><Icon name="link" size={20} /></span><span className="welcome-feature-number">03 / CONNECT</span><h3>Bring it together</h3><p>Keep your favourite places and online connections easy to find.</p></article>
          </div>
        </section>
        <section className="welcome-bottom-cta"><span className="welcome-cta-spark">✳</span><p className="welcome-eyebrow"><span /> YOUR CORNER IS WAITING</p><h2>Make a little room<br />for <em>you.</em></h2><a className="welcome-button welcome-button-primary" href="/account">Get started <Icon name="arrow" size={16} /></a></section>
        <footer className="welcome-footer"><a className="welcome-brand" href="/"><span className="welcome-brand-mark">y<span>.</span></span><span>YourSpace</span></a><span>A little corner of the internet.</span><a href="/alex">Explore Alex's profile</a><span>© {new Date().getFullYear()} YourSpace</span></footer>
      </main>
    );
  }

  if (!isKnownPath) {
    return (
      <main className="not-found-page">
        <a className="brand-mark not-found-brand" href="/" aria-label="Go to homepage">
          <span className="brand-sigil">a<span>.</span></span>
          <span>{profile.username}</span>
        </a>
        <div className="not-found-content">
          <span className="not-found-code">404 / lost in the tabs</span>
          <h1>This page wandered<br />off somewhere.</h1>
          <p>There is not a page here yet. The rest of the little corner is just one click away.</p>
          <a className="button button-primary" href="/">
            Back to the beginning <Icon name="arrow" size={16} />
          </a>
        </div>
        <span className="not-found-orbit orbit-one" />
        <span className="not-found-orbit orbit-two" />
      </main>
    );
  }

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <div className={`loader ${loading ? "loader-visible" : "loader-hidden"}`} aria-hidden={!loading}>
        <div className="loader-mark">a<span>.</span></div>
        <span className="loader-line" />
      </div>
      <header className="site-header">
        <div className="header-inner">
          <a className="brand-mark" href="#home" aria-label={`${profile.displayName} home`}>
            <span className="brand-sigil" onClick={handleSigilClick}>a<span>.</span></span>
            <span>{profile.username}<span className="brand-tld">.space</span></span>
          </a>
          <button
            ref={menuToggleRef}
            type="button"
            className={`menu-toggle ${menuOpen ? "menu-open" : ""}`}
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={menuOpen}
            aria-controls="site-navigation"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <span /><span />
          </button>
          <nav id="site-navigation" className={`site-nav ${menuOpen ? "nav-open" : ""}`} aria-label="Main navigation">
            {visibleNavigation.map((item) => (
              <a
                key={item.href}
                className={activeSection === item.href ? "nav-link nav-link-active" : "nav-link"}
                href={item.href}
                onClick={() => setMenuOpen(false)}
              >
                {item.label}
              </a>
            ))}
            <button
              type="button"
              className="theme-toggle"
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              aria-pressed={theme === "light"}
              onClick={() => {
                setTheme(theme === "dark" ? "light" : "dark");
                setMenuOpen(false);
              }}
            >
              <Icon name={theme === "dark" ? "sun" : "moon"} size={15} />
              <span className="theme-toggle-copy">{theme === "dark" ? "Light" : "Dark"}</span>
            </button>
            {hasSocials && (
              <a className="nav-contact" href="#socials" onClick={() => setMenuOpen(false)}>
                Find me <Icon name="arrow" size={14} />
              </a>
            )}
          </nav>
        </div>
      </header>

      <main id="main-content" className={loading ? "page-content page-loading" : "page-content"}>
        <section className={`hero page-width${hasCurrent ? "" : " hero-no-current"}`} id="home">
          <div className="hero-banner" aria-hidden="true" />
          <div className="hero-main">
            <div className="hero-avatar-wrap">
              <img className="hero-avatar" src={profile.profileImage} alt={`${profile.displayName}'s profile photo`} decoding="async" />
              <span className="avatar-sparkle">✳</span>
            </div>
            <div className="hero-copy">
              <div className="presence">
                <span className="presence-dot" />
                <span>{profile.availability}</span>
                <span className="presence-separator">/</span>
                <span className="presence-note">{profile.statusMessage}</span>
              </div>
              <p className="hero-kicker">A small corner of the internet</p>
              <h1>Hey, I’m <span>{profile.displayName}<span className="hero-period">.</span></span></h1>
              <p className="hero-description">{profile.biography}</p>
              <div className="hero-meta">
                <span className="meta-handle">@{profile.username}</span>
                {profile.location && <><span className="meta-divider" /><span>{profile.location}</span></>}
                <span className="meta-divider" />
                {hasAbout && <a className="meta-link" href="#about">A bit about me <Icon name="chevron" size={14} /></a>}
              </div>
              <div className="hero-actions">
                <VisitorCounter username={profile.username} disabled={isLocalHost} />
                <button
                  type="button"
                  className="hero-share-button"
                  onClick={() => void handleCopyProfileLink()}
                  aria-label="Copy shareable profile link"
                >
                  <Icon name="link" size={13} /> Copy link
                </button>
              </div>
            </div>
          </div>

          {hasCurrent && <aside className="hero-note">
            <div className="note-topline">
              <span className="note-icon"><Icon name="sparkle" size={17} /></span>
              <span>currently, in a nutshell</span>
              <span className="note-live"><i /> self-set</span>
            </div>
            <p>{currentSpotlight?.value}<br /><span>and keeping good music nearby.</span></p>
            <a href="#currently" className="note-link">A little more <Icon name="arrow" size={14} /></a>
            <div className="note-decoration" aria-hidden="true">✳</div>
          </aside>}
        </section>

        <div className="page-width">
          {hasAbout && <section className="section about-section" id="about" data-section>
            <SectionHeading eyebrow="The person behind the pixels" title="A little about me" note="A few things that make me, me." id="about-title" />
            <div className="about-grid">
              {(profile.about.introduction.trim() || profile.about.interests.length > 0) && (
              <article className="card intro-card reveal">
                <div className="card-label"><span className="tiny-orbit">✳</span> THE SHORT VERSION</div>
                {profile.about.introduction.trim() && <p>{profile.about.introduction}</p>}
                <div className="tag-row">
                  {profile.about.interests.map((interest, index) => <span className="interest-tag" key={`${interest}-${index}`}>{interest}</span>)}
                </div>
              </article>
              )}
              {profile.about.favourites.length > 0 && <article className="card favourites-card reveal">
                <div className="card-label"><Icon name="sparkle" size={15} /> LITTLE FAVOURITES</div>
                <div className="favourite-list">
                  {profile.about.favourites.map((item, index) => (
                    <div className="favourite-row" key={`${item.label}-${index}`}>
                      <span className="favourite-index">0{index + 1}</span>
                      <span className="favourite-label">{item.label}</span>
                      <span className="favourite-value">{item.value}</span>
                    </div>
                  ))}
                </div>
              </article>}
              {profile.about.facts.length > 0 && <article className="card facts-card reveal">
                <div className="card-label"><span className="fact-symbol">?</span> COMPLETELY UNSOLICITED FACTS</div>
                <ul className="fact-list">
                  {profile.about.facts.map((fact, index) => <li key={`${fact}-${index}`}><span className="fact-bullet">↳</span>{fact}</li>)}
                </ul>
              </article>}
              {(profile.about.goals.length > 0 || profile.about.personality.length > 0) && <article className="card goals-card reveal">
                <div>
                  <div className="card-label"><Icon name="arrow" size={15} />{profile.about.goals.length > 0 ? " THINGS I’M AIMING FOR" : " A FEW PERSONAL DETAILS"}</div>
                  {profile.about.goals.length > 0 && <p className="goals-intro">Small steps count. These are mine lately.</p>}
                </div>
                {profile.about.goals.length > 0 && <div className="goal-list">
                  {profile.about.goals.map((goal, index) => <span key={`${goal}-${index}`}><i /><span>{goal}</span></span>)}
                </div>}
                {profile.about.personality.length > 0 && <div className="personality-row">
                  {profile.about.personality.map((trait, index) => <span key={`${trait}-${index}`}>{trait}</span>)}
                </div>}
              </article>}
            </div>
          </section>}

          {hasGaming && <section className="section gaming-section" id="gaming" data-section>
            <SectionHeading
              eyebrow="Games & game-adjacent apps"
              title={profile.games.length > 0 ? "My game shelf" : "A little gaming"}
              note={profile.games.length > 0 ? `${profile.games.length} games and tools from my library.` : undefined}
              id="gaming-title"
            />
            {profile.games.length > 0 && <div className="game-library-grid">
              {profile.games.map((game, index) => (
                <article className="game-tile reveal" key={`${game.title}-${index}`} style={{ "--game-accent": game.accent } as React.CSSProperties}>
                  <span className={`game-tile-mark ${game.image ? "game-tile-mark-image" : game.icon ? "game-tile-mark-logo" : ""}`} aria-hidden="true">
                    {game.image || game.icon ? <img src={game.image || game.icon} alt="" loading="lazy" /> : game.mark}
                  </span>
                  <span className="game-tile-title">{game.title}</span>
                  <span className="game-tile-index">{String(index + 1).padStart(2, "0")}</span>
                </article>
              ))}
            </div>}
            {(profile.gamingMilestones.length > 0 || steamProfiles.length > 0 || profile.games.length > 0) && <div className="gaming-footer reveal">
              {profile.gamingMilestones.length > 0 && <div className="gaming-milestones">
                <span className="mini-label">LITTLE MILESTONES</span>
                <div className="milestone-list">
                  {profile.gamingMilestones.map((milestone, index) => <span key={`${milestone}-${index}`}><i>0{index + 1}</i>{milestone}</span>)}
                </div>
              </div>}
              {(steamProfiles.length > 0 || profile.games.length > 0) && <div className="gaming-links">
                {steamProfiles.map((social, index) => (
                  <a className="outline-link" href={safeProfileUrl(social.url, true)} target="_blank" rel="noreferrer" key={`${social.platform}-${index}`}>
                    <Icon name="steam" size={15} /> Steam profile <Icon name="arrow" size={13} />
                  </a>
                ))}
                {profile.games.length > 0 && <span className="manual-note">No live stats · all details are hand-edited</span>}
              </div>}
            </div>}
          </section>}

          {hasConnections && <section className="section connections-section" id="connections" data-section>
            <SectionHeading
              eyebrow="The apps I use"
              title="Profile connections"
              note="Like Discord connections, these link out to public profiles. No OAuth or live account data."
              id="connections-title"
            />
            <div className="connections-grid">
              {profile.connections.map((connection, index) => (
                <AppConnectionCard key={`${connection.name}-${index}`} connection={connection} />
              ))}
            </div>
            <div className="connection-footnote">
              <span className="footnote-spark">↳</span>
              Add a real profile URL and handle in the owner portal. Empty links stay non-clickable.
            </div>
          </section>}

          {hasMusic && <section className="section music-section" id="music" data-section>
            <SectionHeading
              eyebrow={spotifyData ? "Your Spotify listening" : "Good songs, on repeat"}
              title="A soundtrack for everything"
              note={spotifyData
                ? `Top tracks and artists · ${spotifyRangeLabel(spotifyRange)}`
                : "No scrobbler here — just the things I keep coming back to."}
              id="music-title"
            />
            {(hasListeningCard || hasMusicPicks) && <div className={`music-layout${hasListeningCard && hasMusicPicks ? "" : " music-layout-single"}`}>
              {hasListeningCard && <article className="listening-card reveal">
                <div className="vinyl-record" aria-hidden="true">
                  <div className="vinyl-center">
                    {spotifyData?.currentTrack?.image
                      ? <img src={spotifyData.currentTrack.image} alt="" />
                      : <span>a.</span>}
                  </div>
                </div>
                <div className="listening-content">
                  <div className="card-label"><span className="equalizer"><i /><i /><i /><i /></span> {spotifyData ? "SPOTIFY RIGHT NOW" : "ON MY MIND"}</div>
                  <h3>A good song<br />changes the room.</h3>
                  <div className="current-track">
                    <span className="current-track-icon"><Icon name="music" size={14} /></span>
                    <span>
                      {spotifyData?.currentTrack?.url && safeProfileUrl(spotifyData.currentTrack.url) ? (
                        <a className="current-track-link" href={safeProfileUrl(spotifyData.currentTrack.url)} target="_blank" rel="noreferrer">
                          <b>{spotifyData.currentTrack.title}</b>
                        </a>
                      ) : (
                        <b>{spotifyData ? spotifyData.currentTrack?.title ?? "Nothing playing right now" : profile.music.currentlyListening.title}</b>
                      )}
                      <small>{spotifyData
                        ? spotifyData.currentTrack?.artist || (spotifyData.isPlaying ? "Playing on Spotify" : "Open Spotify and start a song")
                        : profile.music.currentlyListening.artist}</small>
                    </span>
                  </div>
                  <p>{spotifyData
                    ? spotifyData.currentTrack
                      ? spotifyData.isPlaying ? "Live from Spotify · updates about every 30 seconds." : "Paused on Spotify."
                      : "Nothing is playing on your Spotify account right now."
                    : spotifyError || spotifyNotice || profile.music.listeningNote}</p>
                  {spotifyData && spotifyError && <p className="spotify-error" role="status">{spotifyError}</p>}
                  {safeProfileUrl(profile.music.spotifyUrl) ? (
                    <a className="spotify-link" href={safeProfileUrl(profile.music.spotifyUrl)} target="_blank" rel="noreferrer">
                      <Icon name="spotify" size={16} /> Find me on Spotify <Icon name="arrow" size={14} />
                    </a>
                  ) : !spotifyData && <span className="spotify-hint">Connect Spotify from the owner portal</span>}
                </div>
                <div className="listening-dots" aria-hidden="true">· · · · · · · · ·</div>
              </article>}
              {hasMusicPicks && <article className="card music-picks reveal">
                <div className="music-tabs">
                  <span className="music-tab-active">{spotifyData ? "TOP TRACKS" : "ON REPEAT"}</span>
                  {spotifyData && <div className="spotify-range-controls" role="group" aria-label="Top music time range">
                    {(["short_term", "medium_term", "long_term"] as const).map((range) => (
                      <button
                        type="button"
                        className={spotifyRange === range ? "spotify-range-active" : ""}
                        aria-pressed={spotifyRange === range}
                        key={range}
                        onClick={() => setSpotifyRange(range)}
                      >
                        {spotifyRangeLabel(range)}
                      </button>
                    ))}
                  </div>}
                </div>
                {musicSongs.length > 0 && <div className="song-list">
                  {musicSongs.map((song, index) => (
                    <div className="song-row" key={`${song.title}-${index}`}>
                      <span className="song-index">0{index + 1}</span>
                      <span className={`song-art song-art-${index + 1}`}>
                        {spotifyData && song.image
                          ? <img src={song.image} alt="" loading="lazy" />
                          : <Icon name="music" size={15} />}
                      </span>
                      <span className="song-details">
                        {song.url && safeProfileUrl(song.url)
                          ? <a href={safeProfileUrl(song.url)} target="_blank" rel="noreferrer"><b>{song.title}</b></a>
                          : <b>{song.title}</b>}
                        <small>{song.artist}</small>
                      </span>
                      <span className="song-wave" aria-hidden="true"><i /><i /><i /><i /></span>
                    </div>
                  ))}
                </div>}
                {musicArtists.length > 0 && <div className="artist-strip">
                  <span className="mini-label">{spotifyData ? "TOP ARTISTS" : "ARTISTS IN THE MIX"}</span>
                  <div>{musicArtists.map((artist, index) => (
                    <span key={`${artist.name}-${index}`}>
                      {artist.url && safeProfileUrl(artist.url)
                        ? <a href={safeProfileUrl(artist.url)} target="_blank" rel="noreferrer">{artist.name}</a>
                        : artist.name}
                    </span>
                  ))}</div>
                </div>}
                {spotifyData && musicSongs.length === 0 && musicArtists.length === 0 &&
                  <p className="spotify-empty">Spotify has not returned top-listening data yet.</p>}
              </article>}
            </div>}
            {profile.music.playlists.length > 0 && <div className="playlist-row">
              {profile.music.playlists.map((playlist, index) => (
                <a className={`playlist-card reveal ${!safeProfileUrl(playlist.url) ? "playlist-disabled" : ""}`} href={safeProfileUrl(playlist.url) || undefined} target={safeProfileUrl(playlist.url) ? "_blank" : undefined} rel={safeProfileUrl(playlist.url) ? "noreferrer" : undefined} aria-disabled={!safeProfileUrl(playlist.url)} key={`${playlist.title}-${index}`}>
                  <span className={`playlist-art playlist-art-${index + 1}`}><i /><i /><i /></span>
                  <span className="playlist-info"><b>{playlist.title}</b><small>{playlist.note}</small></span>
                  <Icon name={safeProfileUrl(playlist.url) ? "arrow" : "music"} size={15} />
                </a>
              ))}
            </div>}
            {profile.music.albums.length > 0 && <div className="album-strip">
              <span className="mini-label">ALBUMS I KEEP AROUND</span>
              <div>{profile.music.albums.map((album, index) => <span key={`${album}-${index}`}><i>0{index + 1}</i>{album}</span>)}</div>
            </div>}
            <a className="stats-for-spotify-link" href="https://www.statsforspotify.com/" target="_blank" rel="noreferrer">
              Open full stats on Stats for Spotify <Icon name="arrow" size={13} />
            </a>
          </section>}

          {hasSetup && <section className="section setup-section" id="setup" data-section>
            <SectionHeading eyebrow="The tools on my desk" title="A little about the setup" note="A work in progress, just like me. Parts and peripherals live in one place." id="setup-title" />
            <div className="setup-shell reveal">
              <div className="setup-topbar">
                <div className="setup-top-copy">                <span className="setup-status"><i /> PERSONAL BUILD</span><span>THE DESK / 001</span></div>
                <span className="setup-caption">CURRENTLY RUNNING ON CURIOSITY</span>
              </div>
              <div className="spec-grid">
                {profile.setup.map((part, index) => (
                  <article className={`spec-card ${index < 4 ? "spec-featured" : ""}`} key={`${part.category}-${index}`}>
                    <span className="spec-icon"><Icon name={part.icon} size={19} /></span>
                    <span className="spec-category">{part.category}</span>
                    <b>{part.name}</b>
                    <span className="spec-detail">{part.detail}</span>
                    <span className="spec-index">0{index + 1}</span>
                  </article>
                ))}
              </div>
              <div className="setup-bottom"><span>Built for a little of everything.</span><span>FULL SPECS ARE ALWAYS A WORK IN PROGRESS <i>↗</i></span></div>
            </div>
          </section>}

          {hasProjects && <section className="section projects-section" id="projects" data-section>
            <SectionHeading eyebrow="Making things, learning things" title="A few things I’m making" note="A small shelf for the experiments, side quests, and finished bits." id="projects-title" />
            <div className="project-grid">
              {profile.projects.map((project, index) => (
                <article className="project-card reveal" key={`${project.name}-${index}`}>
                  <div className="project-top">
                    <span className={`project-icon project-icon-${index + 1}`}>
                      {project.image ? <img src={project.image} alt="" loading="lazy" /> : project.icon}
                    </span>
                    <span className={`project-status status-${project.status.toLowerCase().replace(" ", "-")}`}><i />{project.status}</span>
                  </div>
                  <h3>{project.name}</h3>
                  <p>{project.description}</p>
                  <div className="technology-row">{project.technologies.map((technology, techIndex) => <span key={`${technology}-${techIndex}`}>{technology}</span>)}</div>
                  <div className="project-bottom">
                    {safeProfileUrl(project.repository) ? (
                      <a href={safeProfileUrl(project.repository)} target="_blank" rel="noreferrer">Repository <Icon name="arrow" size={14} /></a>
                    ) : <span className="project-link-muted">Repository link coming later</span>}
                    {safeProfileUrl(project.website ?? "") && <a href={safeProfileUrl(project.website ?? "")} target="_blank" rel="noreferrer" aria-label={`${project.name} live website`}><Icon name="link" size={14} /></a>}
                  </div>
                  <span className="project-index">0{index + 1} / 0{profile.projects.length}</span>
                </article>
              ))}
              <a className="project-add-card reveal" href="#socials">
                <span className="add-spark">＋</span>
                <b>The next one is yours</b>
                <span>Have something to build together? Find me around.</span>
                <span className="add-arrow"><Icon name="arrow" size={15} /></span>
              </a>
            </div>
          </section>}

          {hasCurrent && <section className="section currently-section" id="currently" data-section>
            <div className="currently-panel reveal">
              <div className="currently-heading">
                <p className="eyebrow"><span className="eyebrow-dot" /> RIGHT NOW, MORE OR LESS</p>
                <h2>Life lately<span>.</span></h2>
                <p>A little snapshot. Nothing live, just whatever feels true today.</p>
              </div>
              <div className="currently-list">
                {currentItems.map((item, index) => (
                  <div className="currently-row" key={`${item.label}-${index}`}>
                    <span className="currently-icon"><Icon name={item.icon} size={17} /></span>
                    <span className="currently-label">{item.label}</span>
                    <span className="currently-value">{item.value}</span>
                    <span className="currently-index">0{index + 1}</span>
                  </div>
                ))}
              </div>
              <span className="currently-orbit" aria-hidden="true">✳</span>
            </div>
          </section>}

          {hasSocials && <section className="section socials-section" id="socials" data-section>
            <SectionHeading eyebrow="Elsewhere on the internet" title="Say hi, if you like" note="The best conversations start with a small hello." id="socials-title" />
            <div className="social-grid">
              {profile.socialLinks.map((social, index) => (
                <SocialCard key={`${social.platform}-${index}`} social={social} />
              ))}
            </div>
            <div className="social-footnote">
              <span className="footnote-spark">✳</span>
              {profile.socialLinks.some((social) => safeProfileUrl(social.url, true))
                ? "These are the places you can find me."
                : "Links are yours to add — nothing here points to a pretend profile."}
            </div>
          </section>}

          <section className="closing-note reveal">
            <span className="closing-spark">✳</span>
            <p>You made it to the bottom.<br /><span>Thanks for spending a little time here.</span></p>
            <a href="#home" className="back-home">Back to the top <Icon name="arrowUp" size={15} /></a>
          </section>
        </div>
      </main>

      <footer className="site-footer page-width">
        <a className="brand-mark footer-brand" href="#home"><span className="brand-sigil">a<span>.</span></span><span>{profile.username}<span className="brand-tld">.space</span></span></a>
        <span>Made slowly, with a little bit of ✳</span>
        <a className="footer-owner-link" href="/account">Create your space</a>
        <a className="footer-owner-link" href="/owner">Owner portal</a>
        <span className="footer-year">© {new Date().getFullYear()} {profile.displayName}</span>
      </footer>

      <button type="button" className={`back-to-top ${showTop ? "back-to-top-visible" : ""}`} onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Back to top">
        <Icon name="arrowUp" size={17} />
      </button>
      <div className={`toast ${toast ? "toast-visible" : ""}`} role="status" aria-live="polite">{toast}</div>
    </>
  );
}

function SocialCard({ social }: { social: SocialLink }) {
  const url = safeProfileUrl(social.url, true);
  const content = (
    <>
      <span className={`social-icon social-${social.platform}`}><SocialIcon platform={social.platform} /></span>
      <span className="social-copy"><b>{social.label}</b><small>{url ? social.handle : "Add in the owner portal"}</small></span>
      {url ? <Icon name="arrow" size={15} className="social-arrow" /> : <span className="social-unset">NOT SET</span>}
    </>
  );
  return url ? (
    <a className="social-card reveal" href={url} target="_blank" rel="noreferrer" aria-label={`${social.label}: ${social.handle} (opens in a new tab)`}>{content}</a>
  ) : (
    <div className="social-card social-card-unset" aria-label={`${social.label} link not configured`}>{content}</div>
  );
}

function AppConnectionCard({ connection }: { connection: AppConnection }) {
  const url = safeProfileUrl(connection.url);
  const isLinked = Boolean(url);
  const content = (
    <>
      <span className="connection-mark" aria-hidden="true">{connection.mark}</span>
      <span className="connection-copy">
        <b>{connection.name}</b>
        <small>{isLinked ? connection.handle || connection.description : connection.description}</small>
      </span>
      <span className={`connection-state ${isLinked ? "connection-state-linked" : ""}`}>
        <i />{isLinked ? "LINKED" : "NOT LINKED"}
      </span>
      {isLinked && <Icon name="arrow" size={14} className="connection-arrow" />}
    </>
  );
  return isLinked ? (
    <a className="connection-card reveal" href={url} target="_blank" rel="noreferrer" aria-label={`${connection.name}: opens linked profile in a new tab`}>
      {content}
    </a>
  ) : (
    <div className="connection-card connection-card-empty reveal" aria-label={`${connection.name} profile link not configured`}>
      {content}
    </div>
  );
}

function safeProfileUrl(value: string, allowMailto = false) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") return value;
    if (allowMailto && url.protocol === "mailto:" && url.pathname.includes("@")) return value;
  } catch {
    return "";
  }
  return "";
}

export default App;

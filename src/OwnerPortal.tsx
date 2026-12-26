import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { profile as defaultProfile, type ProfileData } from "./config";
import OwnerAnalyticsPanel from "./OwnerAnalyticsPanel";
import {
  getProfileSnapshot,
  isProfileData,
  parseProfileData,
  resetProfileToPublished,
  saveProfile,
  saveProfileRemote,
  useProfileStore,
} from "./profile-store";

type PathPart = string | number;
type OwnerTab = "overview" | "identity" | "about" | "gaming" | "music" | "projects";

const OWNER_TABS: { id: OwnerTab; label: string; description: string }[] = [
  { id: "overview", label: "Overview", description: "Analytics, privacy, Discord preview & Spotify" },
  { id: "identity", label: "Profile", description: "Display name, handle, avatar, bio & accent" },
  { id: "about", label: "About & Now", description: "Bio card, interests, facts & current status" },
  { id: "gaming", label: "Gaming", description: "Game shelf, milestones & app connections" },
  { id: "music", label: "Music & Setup", description: "Playlists, picks, PC & peripherals" },
  { id: "projects", label: "Projects & Links", description: "Project cards & social links" },
];

const IDENTITY_KEYS = [
  "username",
  "displayName",
  "profileImage",
  "biography",
  "location",
  "availability",
  "statusMessage",
  "accentColor",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cloneValue(value: unknown, key = ""): unknown {
  if (Array.isArray(value)) return [];
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([childKey, child]) => [childKey, cloneValue(child, childKey)]),
    );
  }
  if (typeof value === "string") {
    if (key === "accent") return "#a99af7";
    if (key === "status") return "In progress";
    if (key === "platform") return "link";
    return "";
  }
  if (typeof value === "number") return 0;
  if (typeof value === "boolean") return false;
  return null;
}

function updateAtPath(root: unknown, path: PathPart[], nextValue: unknown): unknown {
  if (path.length === 0) return nextValue;
  const [part, ...rest] = path;
  if (Array.isArray(root) && typeof part === "number") {
    return root.map((item, index) => index === part ? updateAtPath(item, rest, nextValue) : item);
  }
  if (isRecord(root) && typeof part === "string") {
    return { ...root, [part]: updateAtPath(root[part], rest, nextValue) };
  }
  throw new Error("Could not update this profile field.");
}

function valueAtPath(root: unknown, path: PathPart[]): unknown {
  let value = root;
  for (const part of path) {
    if (Array.isArray(value) && typeof part === "number") value = value[part];
    else if (isRecord(value) && typeof part === "string") value = value[part];
    else return undefined;
  }
  return value;
}

function labelFor(value: string) {
  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function inputTypeFor(key: string) {
  return ["url", "repository", "website", "spotifyUrl", "image", "icon", "profileImage"].includes(key)
    ? "url"
    : "text";
}

function downloadProfile(profile: ProfileData) {
  const blob = new Blob([`${JSON.stringify(profile, null, 2)}\n`], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "profile.json";
  anchor.hidden = true;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function OwnerPortal({
  theme,
  onToggleTheme,
}: {
  theme: "dark" | "light";
  onToggleTheme: () => void;
}) {
  const store = useProfileStore();
  const isLocalHost = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  const [activeTab, setActiveTab] = useState<OwnerTab>("overview");
  const [draft, setDraft] = useState<ProfileData>(() => store.profile);
  const [dirty, setDirty] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [spotifyConfigured, setSpotifyConfigured] = useState(false);
  const [spotifyConnected, setSpotifyConnected] = useState(false);
  const [spotifyError, setSpotifyError] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const normalizedHandle = (draft.username.trim() || "alex").toLowerCase();
  const brandLetter = (draft.displayName.trim()[0] ?? "y").toLowerCase();
  const shareUrl = `${window.location.origin}/${normalizedHandle}`;
  const ogPreviewSrc = `/og-image/${encodeURIComponent(normalizedHandle)}`;

  useEffect(() => {
    if (!dirty) setDraft(store.profile);
  }, [store.profile, dirty]);

  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    if (isLocalHost) return;
    let active = true;

    const loadSpotifyStatus = async () => {
      try {
        const response = await fetch("/owner/spotify/status", { cache: "no-store" });
        const result: unknown = await response.json();
        if (!response.ok || typeof result !== "object" || result === null ||
            !("configured" in result) || typeof result.configured !== "boolean" ||
            !("connected" in result) || typeof result.connected !== "boolean") {
          throw new Error("Spotify connection status could not be loaded.");
        }
        if (!active) return;
        setSpotifyConfigured(result.configured);
        setSpotifyConnected(result.connected);
        setSpotifyError("error" in result && typeof result.error === "string" ? result.error : "");
      } catch (statusError) {
        if (active) {
          setSpotifyError(statusError instanceof Error ? statusError.message : "Spotify connection status could not be loaded.");
        }
      }
    };

    void loadSpotifyStatus();
    return () => { active = false; };
  }, [isLocalHost]);

  function changeValue(path: PathPart[], value: unknown) {
    setDraft((current) => {
      const updated = updateAtPath(current, path, value);
      if (!isProfileData(updated)) {
        throw new Error("This change does not match the profile data format.");
      }
      return updated;
    });
    setDirty(true);
    setMessage("");
    setError("");
  }

  async function handleSave() {
    if (savingProfile) return;
    setError("");
    setMessage("");
    if (isLocalHost) {
      try {
        saveProfile(draft);
        setDirty(false);
        setMessage("Saved in this browser (local dev). Deploy to save live across all devices.");
      } catch (saveError) {
        setError(saveError instanceof Error ? saveError.message : "The profile could not be saved.");
      }
      return;
    }

    setSavingProfile(true);
    try {
      await saveProfileRemote(draft);
      setDirty(false);
      setMessage("Saved live across all devices ✓ Your bio, profile, and Discord preview are updated.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "The profile could not be saved live.");
    } finally {
      setSavingProfile(false);
    }
  }

  function handleReset() {
    try {
      resetProfileToPublished();
      setDraft(getProfileSnapshot().publishedProfile);
      setDirty(false);
      setMessage("Browser changes cleared. The published profile is active again.");
      setError("");
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : "The browser changes could not be cleared.");
    }
  }

  async function handleCopyShareLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setMessage(`Share link: ${shareUrl}`);
    }
  }

  async function handleDisconnectSpotify() {
    try {
      const response = await fetch("/owner/spotify/disconnect", { method: "POST" });
      const result: unknown = await response.json();
      if (!response.ok) {
        const reason = typeof result === "object" && result !== null &&
          "error" in result && typeof result.error === "string"
          ? result.error
          : "Spotify could not be disconnected.";
        throw new Error(reason);
      }
      setSpotifyConnected(false);
      setSpotifyError("");
      setMessage("Spotify disconnected.");
    } catch (disconnectError) {
      setSpotifyError(disconnectError instanceof Error ? disconnectError.message : "Spotify could not be disconnected.");
    }
  }

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    try {
      const imported = parseProfileData(await file.text());
      setDraft(imported);
      setDirty(true);
      setMessage("Profile imported. Review your changes, then save or export for publishing.");
      setError("");
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : "The profile file could not be imported.");
    }
  }

  async function handleImageUpload(path: PathPart[], event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError("Choose an image smaller than 2 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        setError("The image could not be read.");
        return;
      }
      changeValue(path, reader.result);
      setMessage("Image added to the draft. Remember to save and export the profile.");
    };
    reader.onerror = () => setError("The image could not be read.");
    reader.readAsDataURL(file);
  }

  function renderField(value: unknown, path: PathPart[], label: string): ReactNode {
    const key = String(path[path.length - 1] ?? label);
    const pathId = path.join("-");

    if (Array.isArray(value)) {
      return (
        <fieldset className="owner-array" key={pathId}>
          <legend>{labelFor(label)} <span>{value.length}</span></legend>
          <div className="owner-array-items">
            {value.map((item, index) => (
              <div className="owner-array-item" key={`${pathId}-${index}`}>
                {renderField(item, [...path, index], `${labelFor(label)} ${index + 1}`)}
                <button
                  type="button"
                  className="owner-remove-button"
                  aria-label={`Remove ${labelFor(label)} item ${index + 1}`}
                  onClick={() => changeValue(path, value.filter((_, itemIndex) => itemIndex !== index))}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="owner-add-button"
            onClick={() => {
              const publishedItems = valueAtPath(
                defaultProfile,
                path.map((part) => typeof part === "number" ? 0 : part),
              );
              const seed = value[0] ?? (Array.isArray(publishedItems) ? publishedItems[0] : undefined);
              changeValue(path, [...value, cloneValue(seed, key)]);
            }}
          >
            + Add {labelFor(label).replace(/s$/, "")}
          </button>
        </fieldset>
      );
    }

    if (isRecord(value)) {
      const fields = Object.entries(value).map(([childKey, child]) =>
        renderField(child, [...path, childKey], childKey),
      );
      const optionalFields =
        path.length === 2 && path[0] === "games"
          ? ["image", "icon"]
          : path.length === 2 && path[0] === "projects"
            ? ["image", "website"]
            : [];
      const missingOptionalFields = optionalFields.filter((field) => !(field in value));

      return (
        <fieldset className="owner-object" key={pathId}>
          <legend>{labelFor(label)}</legend>
          <div className="owner-fields">{fields}</div>
          {missingOptionalFields.length > 0 && (
            <div className="owner-optional-actions">
              {missingOptionalFields.map((field) => (
                <button
                  type="button"
                  className="owner-add-button"
                  key={field}
                  onClick={() => changeValue([...path, field], "")}
                >
                  + Add {labelFor(field)}
                </button>
              ))}
            </div>
          )}
        </fieldset>
      );
    }

    if (typeof value === "string") {
      const isLong = ["biography", "description", "introduction", "note", "detail"].includes(key) ||
        (value.length > 90 && inputTypeFor(key) === "text");
      const inputId = `owner-${pathId}`;
      const fieldLabel = typeof path[path.length - 1] === "number" ? label : key;
      const imageField = ["profileImage", "image", "icon"].includes(key);
      return (
        <label className={`owner-field ${isLong ? "owner-field-wide" : ""}`} htmlFor={inputId} key={pathId}>
          <span>{labelFor(fieldLabel)}</span>
          {key === "status" || key === "platform" ? (
            <select
              id={inputId}
              value={value}
              onChange={(event) => changeValue(path, event.target.value)}
            >
              {(key === "status"
                ? ["In progress", "Live", "On hold"]
                : ["discord", "steam", "github", "spotify", "youtube", "twitch", "mail", "link"]
              ).map((option) => <option value={option} key={option}>{labelFor(option)}</option>)}
            </select>
          ) : isLong ? (
            <textarea
              id={inputId}
              value={value}
              rows={3}
              onChange={(event) => changeValue(path, event.target.value)}
            />
          ) : (
            <input
              id={inputId}
              type={inputTypeFor(key)}
              value={value}
              onChange={(event) => changeValue(path, event.target.value)}
            />
          )}
          {key.toLowerCase().includes("accent") && /^#[\da-f]{6}$/i.test(value) && (
            <input
              className="owner-color-picker"
              type="color"
              aria-label={`${labelFor(key)} color picker`}
              value={value}
              onChange={(event) => changeValue(path, event.target.value)}
            />
          )}
          {imageField && (
            <span className="owner-image-upload">
              <span>Or choose an image file (max 2 MB)</span>
              <input
                type="file"
                accept="image/*"
                aria-label={`Upload ${labelFor(key)} image`}
                onChange={(event) => void handleImageUpload(path, event)}
              />
            </span>
          )}
        </label>
      );
    }

    if (typeof value === "number") {
      const inputId = `owner-${pathId}`;
      return (
        <label className="owner-field" htmlFor={inputId} key={pathId}>
          <span>{labelFor(key)}</span>
          <input
            id={inputId}
            type="number"
            value={value}
            onChange={(event) => changeValue(path, Number(event.target.value))}
          />
        </label>
      );
    }

    return null;
  }

  function renderEditorTab() {
    switch (activeTab) {
      case "identity":
        return (
          <fieldset className="owner-object">
            <legend>Profile &amp; identity</legend>
            <div className="owner-fields">
              {IDENTITY_KEYS.map((key) => renderField(draft[key], [key], key))}
            </div>
          </fieldset>
        );
      case "about":
        return (
          <>
            {renderField(draft.about, ["about"], "About")}
            {renderField(draft.currently, ["currently"], "Currently")}
          </>
        );
      case "gaming":
        return (
          <>
            {renderField(draft.games, ["games"], "Games")}
            {renderField(draft.gamingMilestones, ["gamingMilestones"], "Gaming milestones")}
            {renderField(draft.connections, ["connections"], "Connections")}
          </>
        );
      case "music":
        return (
          <>
            {renderField(draft.music, ["music"], "Music")}
            {renderField(draft.setup, ["setup"], "Setup")}
          </>
        );
      case "projects":
        return (
          <>
            {renderField(draft.projects, ["projects"], "Projects")}
            {renderField(draft.socialLinks, ["socialLinks"], "Social links")}
          </>
        );
      default:
        return null;
    }
  }

  return (
    <main className="owner-page">
      <header className="owner-header">
        <a className="brand-mark" href="/" aria-label={`Return to ${draft.displayName}'s site`}>
          <span className="brand-sigil">{brandLetter}<span>.</span></span>
          <span>{normalizedHandle}<span className="brand-tld">.space</span></span>
        </a>
        <div className="owner-header-actions">
          <button type="button" className="theme-toggle" onClick={onToggleTheme}>
            {theme === "dark" ? "Light theme" : "Dark theme"}
          </button>
          {!isLocalHost && (
            <form action="/owner/logout" method="post">
              <button type="submit" className="owner-lock-button">Lock portal</button>
            </form>
          )}
          <a className="owner-back-link" href="/">View website ↗</a>
        </div>
      </header>

      <div className="owner-content">
        <div className="owner-intro">
          <p className="eyebrow"><span className="eyebrow-dot" /> YOURSPACE · OWNER DASHBOARD</p>
          <h1>Make it yours<span>.</span></h1>
          <p>Manage analytics, privacy, integrations, and every section of your profile from one place. Saving on the live site persists directly to Cloudflare D1 so edits appear on every device.</p>
        </div>

        <nav className="owner-tabs" aria-label="Dashboard sections">
          {OWNER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`owner-tab${activeTab === tab.id ? " is-active" : ""}`}
              aria-current={activeTab === tab.id ? "page" : undefined}
              title={tab.description}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {store.loading && <p className="owner-feedback" role="status">Loading the published profile…</p>}
        {store.error && <p className="owner-feedback owner-feedback-error" role="alert">Published profile note: {store.error}</p>}
        {message && <p className="owner-feedback" role="status">{message}</p>}
        {error && <p className="owner-feedback owner-feedback-error" role="alert">{error}</p>}

        {activeTab === "overview" ? (
          <div className="owner-overview-stack">
            <OwnerAnalyticsPanel isLocalHost={isLocalHost} />

            <section className="owner-preview-panel" aria-label="Discord preview card">
              <div className="owner-preview-copy">
                <b>Discord &amp; Open Graph preview</b>
                <p>Share your profile link on Discord, X, or Slack to display your custom metadata card. Updates automatically from your published <code>profile.json</code>.</p>
                <div className="owner-preview-actions">
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => void handleCopyShareLink()}
                  >
                    {copiedLink ? "Link copied ✓" : "Copy share link"}
                  </button>
                  {!isLocalHost && (
                    <a className="button button-secondary" href={ogPreviewSrc} target="_blank" rel="noreferrer">
                      Open preview image ↗
                    </a>
                  )}
                </div>
                <span className="owner-preview-url">{shareUrl}</span>
              </div>
              {!isLocalHost && (
                <div className="owner-preview-frame">
                  <img src={ogPreviewSrc} alt={`${draft.displayName}'s Discord preview card`} loading="lazy" />
                </div>
              )}
            </section>

            <aside className="owner-spotify-panel" aria-label="Spotify live tracking">
              <div className="owner-spotify-copy">
                <b>Live Spotify tracking</b>
                <p>Connect once to show your current track and your top tracks and artists publicly on the site. Top-listening ranges can be switched between the last 4 weeks, 6 months, and about 1 year.</p>
                <a className="owner-spotify-external" href="https://www.statsforspotify.com/" target="_blank" rel="noreferrer">
                  Open Stats for Spotify for its full stats view ↗
                </a>
              </div>
              <div className="owner-spotify-actions">
                {isLocalHost ? (
                  <span className="owner-spotify-state">Connect from the deployed owner portal after setup.</span>
                ) : spotifyConfigured ? (
                  <>
                    <a className="button button-primary" href="/owner/spotify/connect">
                      {spotifyConnected ? "Reconnect Spotify" : "Connect Spotify"}
                    </a>
                    {spotifyConnected && (
                      <button type="button" className="button button-secondary" onClick={() => void handleDisconnectSpotify()}>
                        Disconnect
                      </button>
                    )}
                  </>
                ) : (
                  <span className="owner-spotify-state">Spotify API and D1 settings are not configured yet.</span>
                )}
                <p className={`owner-spotify-state${spotifyError ? " owner-spotify-state-error" : ""}`} role={spotifyError ? "alert" : "status"}>
                  {spotifyError || (spotifyConnected ? "Spotify is connected." : "Spotify is not connected.")}
                </p>
              </div>
            </aside>

            <aside className="owner-notice" role="note">
              <b>Hosted owner access is protected by Cloudflare Pages.</b>
              <span>Access fails closed unless <code>OWNER_PASSWORD</code> and <code>OWNER_SESSION_SECRET</code> are configured. Local development stays loopback-only and does not use this gate.</span>
            </aside>
          </div>
        ) : (
          <>
            <div className="owner-toolbar" aria-label="Profile actions">
              <button type="button" className="button button-primary" disabled={savingProfile} onClick={() => void handleSave()}>
                {savingProfile ? "Saving…" : isLocalHost ? "Save in this browser" : "Save & publish live"}
              </button>
              <button type="button" className="button button-secondary" onClick={() => downloadProfile(draft)}>Export profile.json</button>
              <button type="button" className="button button-secondary" onClick={() => fileInput.current?.click()}>Import profile.json</button>
              <button type="button" className="button button-quiet" onClick={handleReset}>Reset to saved</button>
              <input
                ref={fileInput}
                className="owner-hidden-file"
                type="file"
                accept="application/json,.json"
                aria-label="Choose profile JSON to import"
                onChange={(event) => void handleImport(event)}
              />
            </div>

            <div className="owner-status" aria-live="polite">
              <span className={`owner-status-dot owner-status-${store.source}`} />
              {store.source === "database"
                ? "Synced live across all devices (D1)"
                : store.source === "browser"
                  ? "Browser draft active (local dev)"
                  : store.source === "published"
                    ? "Using published profile"
                    : store.source === "loading"
                      ? "Loading"
                      : "Using built-in defaults"}
              {dirty && <b>· Unsaved changes</b>}
            </div>

            <form className="owner-form" onSubmit={(event) => { event.preventDefault(); void handleSave(); }}>
              {renderEditorTab()}
              <div className="owner-form-bottom">
                <button type="submit" className="button button-primary" disabled={savingProfile}>
                  {savingProfile ? "Saving…" : isLocalHost ? "Save in this browser" : "Save & publish live"}
                </button>
                <button type="button" className="button button-secondary" onClick={() => downloadProfile(draft)}>Export backup JSON</button>
              </div>
            </form>

            <p className="owner-footer-note">Keep a copy of your exported JSON. Uploaded images are embedded in it, which can make the file larger.</p>
          </>
        )}
      </div>
    </main>
  );
}

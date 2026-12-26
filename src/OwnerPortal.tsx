import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { profile as defaultProfile, type ProfileData } from "./config";
import OwnerAnalyticsPanel from "./OwnerAnalyticsPanel";
import {
  getProfileSnapshot,
  isProfileData,
  parseProfileData,
  resetProfileToPublished,
  saveProfile,
  useProfileStore,
} from "./profile-store";

type PathPart = string | number;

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
  const [draft, setDraft] = useState<ProfileData>(() => store.profile);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [spotifyConfigured, setSpotifyConfigured] = useState(false);
  const [spotifyConnected, setSpotifyConnected] = useState(false);
  const [spotifyError, setSpotifyError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!dirty) setDraft(store.profile);
  }, [store.profile, dirty]);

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

  function handleSave() {
    try {
      saveProfile(draft);
      setDirty(false);
      setMessage("Saved in this browser. Export the JSON to publish these changes.");
      setError("");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "The profile could not be saved.");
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
      setMessage("Profile imported. Save it here or export it for publishing.");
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

  return (
    <main className="owner-page">
      <header className="owner-header">
        <a className="brand-mark" href="/" aria-label="Return to Alex's site">
          <span className="brand-sigil">a<span>.</span></span>
          <span>alex<span className="brand-tld">.space</span></span>
        </a>
        <div className="owner-header-actions">
          <button type="button" className="theme-toggle" onClick={onToggleTheme}>
            {theme === "dark" ? "Use light theme" : "Use dark theme"}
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
          <p className="eyebrow"><span className="eyebrow-dot" /> PRIVATE EDITOR · LOCAL BROWSER</p>
          <h1>Make it yours<span>.</span></h1>
          <p>Edit all of the profile content from one place. Changes saved here only affect this browser until you export and publish the profile JSON.</p>
        </div>

        <aside className="owner-notice" role="note">
          <b>Hosted owner access is gated by Cloudflare Pages.</b>
          <span>Set the required Cloudflare secrets before deployment; access fails closed if they are missing. Local development is loopback-only and does not use this gate. Profile edits still save only in this browser; public changes need an exported <code>profile.json</code> and a new deployment.</span>
        </aside>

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

        <OwnerAnalyticsPanel isLocalHost={isLocalHost} />

        {store.loading && <p className="owner-feedback" role="status">Loading the published profile…</p>}
        {store.error && <p className="owner-feedback owner-feedback-error" role="alert">Published profile note: {store.error}</p>}
        {message && <p className="owner-feedback" role="status">{message}</p>}
        {error && <p className="owner-feedback owner-feedback-error" role="alert">{error}</p>}

        <div className="owner-toolbar" aria-label="Profile actions">
          <button type="button" className="button button-primary" onClick={handleSave}>Save in this browser</button>
          <button type="button" className="button button-secondary" onClick={() => downloadProfile(draft)}>Export profile.json</button>
          <button type="button" className="button button-secondary" onClick={() => fileInput.current?.click()}>Import profile.json</button>
          <button type="button" className="button button-quiet" onClick={handleReset}>Reset to published profile</button>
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
          {store.source === "browser" ? "Browser draft active" : store.source === "published" ? "Using published profile" : store.source === "loading" ? "Loading" : "Using built-in defaults"}
          {dirty && <b>· Unsaved changes</b>}
        </div>

        <form className="owner-form" onSubmit={(event) => { event.preventDefault(); handleSave(); }}>
          {renderField(draft, [], "Profile")}
          <div className="owner-form-bottom">
            <button type="submit" className="button button-primary">Save in this browser</button>
            <button type="button" className="button button-secondary" onClick={() => downloadProfile(draft)}>Export for publishing</button>
          </div>
        </form>

        <p className="owner-footer-note">Keep a copy of your exported JSON. Uploaded images are embedded in it, which can make the file larger.</p>
      </div>
    </main>
  );
}

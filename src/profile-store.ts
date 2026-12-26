import { useSyncExternalStore } from "react";
import { profile as defaultProfile, type ProfileData } from "./config";

const storageKey = "alex-profile-data";
const requestedUsername = typeof window !== "undefined" ? window.location.pathname.replace(/^\/+|\/+$/g, "").toLowerCase() : "";
const subscribers = new Set<() => void>();

export interface ProfileSnapshot {
  profile: ProfileData;
  publishedProfile: ProfileData;
  loading: boolean;
  error: string | null;
  source: "loading" | "database" | "published" | "browser" | "fallback";
}

let snapshot: ProfileSnapshot = {
  profile: defaultProfile,
  publishedProfile: defaultProfile,
  loading: true,
  error: null,
  source: "loading",
};
let loadStarted = false;

function blankUnavailableProfile(username: string): ProfileData {
  const blank = structuredClone(defaultProfile);
  blank.username = username;
  blank.displayName = "Profile unavailable";
  blank.profileImage = "/images/avatar.svg";
  blank.biography = "";
  blank.location = "";
  blank.statusMessage = "";
  blank.socialLinks = blank.socialLinks.map((item) => ({ ...item, url: "", handle: "" }));
  blank.about = { introduction: "", interests: [], favourites: [], facts: [], goals: [], personality: [] };
  blank.games = [];
  blank.connections = blank.connections.map((item) => ({ ...item, handle: "", url: "" }));
  blank.gamingMilestones = [];
  blank.music = { spotifyUrl: "", currentlyListening: { title: "", artist: "" }, listeningNote: "", artists: [], songs: [], albums: [], playlists: [] };
  blank.setup = [];
  blank.projects = [];
  blank.currently = [];
  return blank;
}

function isLocalHost(): boolean {
  return typeof window !== "undefined" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function matchesShape(template: unknown, value: unknown): boolean {
  if (Array.isArray(template)) {
    return Array.isArray(value) &&
      value.every((item) => template.length === 0 || matchesShape(template[0], item));
  }
  if (isRecord(template)) {
    return isRecord(value) &&
      Object.entries(template).every(([key, child]) =>
        Object.hasOwn(value, key) && matchesShape(child, value[key]),
      );
  }
  if (template === null) return value === null;
  return typeof value === typeof template;
}

export function isProfileData(value: unknown): value is ProfileData {
  if (
    !matchesShape(defaultProfile, value) ||
    !isRecord(value) ||
    !Array.isArray(value.games) ||
    !Array.isArray(value.projects) ||
    !Array.isArray(value.socialLinks)
  ) return false;

  const optionalStringFields = ["image", "icon", "website"];
  const hasValidOptionalStrings = (item: unknown) =>
    isRecord(item) &&
    optionalStringFields.every((key) =>
      !Object.hasOwn(item, key) || typeof item[key] === "string",
    );
  const allowedPlatforms = new Set(["discord", "steam", "github", "spotify", "youtube", "twitch", "mail", "link"]);
  const allowedProjectStatuses = new Set(["In progress", "Live", "On hold"]);

  return value.games.every(hasValidOptionalStrings) &&
    value.projects.every((project) =>
      hasValidOptionalStrings(project) &&
      isRecord(project) &&
      allowedProjectStatuses.has(String(project.status)),
    ) &&
    value.socialLinks.every((social) =>
      isRecord(social) && allowedPlatforms.has(String(social.platform)),
    );
}

export function parseProfileData(text: string): ProfileData {
  const parsed: unknown = JSON.parse(text);
  if (!isProfileData(parsed)) {
    throw new Error("This file is not a compatible YourSpace profile JSON.");
  }
  return parsed;
}

function notify() {
  subscribers.forEach((subscriber) => subscriber());
}

export function subscribeProfile(subscriber: () => void) {
  subscribers.add(subscriber);
  return () => subscribers.delete(subscriber);
}

export function getProfileSnapshot() {
  return snapshot;
}

export function useProfileStore() {
  return useSyncExternalStore(subscribeProfile, getProfileSnapshot, getProfileSnapshot);
}

export async function loadProfileFile() {
  if (loadStarted) return;
  loadStarted = true;
  let publishedProfile = defaultProfile;
  let publishedLoaded = false;

  try {
    // On deployed hosts, always load the live profile from Cloudflare D1 API first
    // so edits saved in /owner appear on every device immediately.
    if (!isLocalHost()) {
      try {
        const apiResponse = requestedUsername && requestedUsername !== "alex"
          ? await fetch(`/api/account/public-profile?username=${encodeURIComponent(requestedUsername)}`, { cache: "no-store" })
          : await fetch("/api/profile", { cache: "no-store" });
        if (!apiResponse.ok && requestedUsername && requestedUsername !== "alex") {
          const unavailable = blankUnavailableProfile(requestedUsername);
          snapshot = { profile: unavailable, publishedProfile: unavailable, loading: false, error: apiResponse.status === 404 ? "This profile is private or does not exist." : "This profile could not be loaded.", source: "fallback" };
          notify();
          return;
        }
        if (apiResponse.ok) {
          const payload: unknown = await apiResponse.json();
          if (isRecord(payload) && "profile" in payload && isProfileData(payload.profile)) {
            publishedProfile = payload.profile;
            publishedLoaded = true;
            const source = payload.source === "database" ? "database" : "published";
            // Clear any old browser-only draft so it never overrides the live D1 profile.
            window.localStorage.removeItem(storageKey);
            snapshot = {
              profile: publishedProfile,
              publishedProfile,
              loading: false,
              error: null,
              source,
            };
            notify();
            return;
          }
        }
      } catch {
        // Fall through to static /profile.json
      }
    }

    const response = await fetch("/profile.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Could not load profile.json (${response.status}).`);
    }

    publishedProfile = parseProfileData(await response.text());
    publishedLoaded = true;
    const savedProfile = isLocalHost() ? window.localStorage.getItem(storageKey) : null;
    const profile = savedProfile === null ? publishedProfile : parseProfileData(savedProfile);
    snapshot = {
      profile,
      publishedProfile,
      loading: false,
      error: null,
      source: savedProfile === null ? "published" : "browser",
    };
  } catch (error) {
    snapshot = {
      profile: publishedProfile,
      publishedProfile,
      loading: false,
      error: error instanceof Error ? error.message : "Could not load the profile data.",
      source: publishedLoaded ? "published" : "fallback",
    };
  }
  notify();
}

export function saveProfile(profile: ProfileData) {
  if (!isProfileData(profile)) {
    throw new Error("The edited profile has an invalid structure.");
  }
  window.localStorage.setItem(storageKey, JSON.stringify(profile));
  snapshot = { ...snapshot, profile, error: null, source: "browser" };
  notify();
}

export async function saveProfileRemote(profile: ProfileData): Promise<void> {
  if (!isProfileData(profile)) {
    throw new Error("The edited profile has an invalid structure.");
  }

  const response = await fetch("/owner/profile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ profile }),
  });
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = isRecord(result) && typeof result.error === "string"
      ? result.error
      : "Could not save profile to the live site.";
    throw new Error(message);
  }

  window.localStorage.removeItem(storageKey);
  snapshot = {
    ...snapshot,
    profile,
    publishedProfile: profile,
    error: null,
    source: "database",
  };
  notify();
}

export function resetProfileToPublished() {
  window.localStorage.removeItem(storageKey);
  snapshot = {
    ...snapshot,
    profile: snapshot.publishedProfile,
    error: null,
    source: snapshot.source === "database" ? "database" : "published",
  };
  notify();
}

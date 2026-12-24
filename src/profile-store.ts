import { useSyncExternalStore } from "react";
import { profile as defaultProfile, type ProfileData } from "./config";

const storageKey = "alex-profile-data";
const subscribers = new Set<() => void>();

export interface ProfileSnapshot {
  profile: ProfileData;
  publishedProfile: ProfileData;
  loading: boolean;
  error: string | null;
  source: "loading" | "published" | "browser" | "fallback";
}

let snapshot: ProfileSnapshot = {
  profile: defaultProfile,
  publishedProfile: defaultProfile,
  loading: true,
  error: null,
  source: "loading",
};
let loadStarted = false;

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
    throw new Error("This file is not a compatible Alex profile JSON.");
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
    const response = await fetch("/profile.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Could not load profile.json (${response.status}).`);
    }

    publishedProfile = parseProfileData(await response.text());
    publishedLoaded = true;
    const savedProfile = window.localStorage.getItem(storageKey);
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

export function resetProfileToPublished() {
  window.localStorage.removeItem(storageKey);
  snapshot = {
    ...snapshot,
    profile: snapshot.publishedProfile,
    error: null,
    source: "published",
  };
  notify();
}

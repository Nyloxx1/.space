import {
  getEffectiveProfileSettings,
  hasValidOwnerSession,
  jsonResponse,
  loadPublishedProfile,
  type AppEnvironment,
} from "../lib/shared";

interface ProfileApiContext {
  request: Request;
  env: AppEnvironment;
}

export async function onRequestGet({ request, env }: ProfileApiContext): Promise<Response> {
  const isOwner = await hasValidOwnerSession(request, env.OWNER_SESSION_SECRET);

  // Try loading the latest saved profile from D1 first
  if (env.DB) {
    try {
      const row = await env.DB.prepare(
        "SELECT profile_json, updated_at FROM profiles ORDER BY updated_at DESC LIMIT 1",
      ).first<{ profile_json: string; updated_at: number }>();

      if (row?.profile_json) {
        const parsed: unknown = JSON.parse(row.profile_json);
        if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
          const summary = await loadPublishedProfile(env.ASSETS, request.url, env.DB);
          const settings = await getEffectiveProfileSettings(env.DB, summary);

          if (!settings.isPublic && !isOwner) {
            return jsonResponse({ private: true, error: "This profile is private." }, 403);
          }

          return jsonResponse({
            source: "database",
            updatedAt: row.updated_at,
            profile: parsed,
          }, 200, "no-store");
        }
      }
    } catch {
      // Fall through to static profile.json if table isn't ready yet
    }
  }

  // Fallback to static published profile.json
  try {
    const assetResponse = await env.ASSETS.fetch(new URL("/profile.json", request.url));
    if (!assetResponse.ok) {
      return jsonResponse({ error: "Published profile could not be loaded." }, 502);
    }
    const parsed: unknown = await assetResponse.json();
    const summary = await loadPublishedProfile(env.ASSETS, request.url, env.DB);
    const settings = await getEffectiveProfileSettings(env.DB, summary);

    if (!settings.isPublic && !isOwner) {
      return jsonResponse({ private: true, error: "This profile is private." }, 403);
    }

    return jsonResponse({
      source: "published",
      updatedAt: null,
      profile: parsed,
    }, 200, "no-store");
  } catch {
    return jsonResponse({ error: "Published profile could not be loaded." }, 502);
  }
}

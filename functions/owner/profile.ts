import {
  hasValidOwnerSession,
  isSameOrigin,
  jsonResponse,
  normalizeUsername,
  type AppEnvironment,
} from "../lib/shared";

interface OwnerProfileContext {
  request: Request;
  env: AppEnvironment;
}

const MAX_PROFILE_BYTES = 3 * 1024 * 1024; // 3 MB to allow up to 2 MB base64 avatars

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateProfilePayload(value: unknown): { valid: true; username: string; displayName: string; data: Record<string, unknown> } | { valid: false; error: string } {
  if (!isRecord(value)) {
    return { valid: false, error: "Profile payload must be a JSON object." };
  }

  const rawUsername = typeof value.username === "string" ? value.username : "";
  const username = normalizeUsername(rawUsername);
  if (!username) {
    return { valid: false, error: "Username must be 1–32 characters (letters, numbers, ., _, -)." };
  }

  if (typeof value.displayName !== "string" || !value.displayName.trim()) {
    return { valid: false, error: "Display name is required." };
  }

  if (typeof value.biography !== "string") {
    return { valid: false, error: "Biography must be text." };
  }

  const requiredArrays = ["socialLinks", "games", "connections", "gamingMilestones", "setup", "projects", "currently"];
  for (const key of requiredArrays) {
    if (!Array.isArray(value[key])) {
      return { valid: false, error: `Profile field "${key}" must be a list.` };
    }
  }

  return {
    valid: true,
    username,
    displayName: value.displayName.trim().slice(0, 64),
    data: value,
  };
}

export async function onRequestGet({ request, env }: OwnerProfileContext): Promise<Response> {
  if (!await hasValidOwnerSession(request, env.OWNER_SESSION_SECRET)) {
    return jsonResponse({ error: "Owner authentication required." }, 401);
  }

  if (env.DB) {
    try {
      const row = await env.DB.prepare(
        "SELECT profile_json, updated_at FROM profiles ORDER BY updated_at DESC LIMIT 1",
      ).first<{ profile_json: string; updated_at: number }>();

      if (row?.profile_json) {
        return jsonResponse({
          source: "database",
          updatedAt: row.updated_at,
          profile: JSON.parse(row.profile_json),
        });
      }
    } catch {
      // Fall through to published profile.json
    }
  }

  const assetResponse = await env.ASSETS.fetch(new URL("/profile.json", request.url));
  if (!assetResponse.ok) {
    return jsonResponse({ error: "Could not load published profile." }, 502);
  }
  return jsonResponse({
    source: "published",
    updatedAt: null,
    profile: await assetResponse.json(),
  });
}

export async function onRequestPost({ request, env }: OwnerProfileContext): Promise<Response> {
  if (!isSameOrigin(request)) {
    return jsonResponse({ error: "Forbidden." }, 403);
  }
  if (!await hasValidOwnerSession(request, env.OWNER_SESSION_SECRET)) {
    return jsonResponse({ error: "Owner authentication required." }, 401);
  }
  if (!env.DB) {
    return jsonResponse({ error: "D1 database binding DB is not configured." }, 503);
  }

  const contentLength = Number(request.headers.get("Content-Length") ?? 0);
  if (contentLength > MAX_PROFILE_BYTES) {
    return jsonResponse({ error: "Profile data is too large (max 3 MB). Try using a smaller image." }, 413);
  }

  let parsed: unknown;
  try {
    const raw = await request.text();
    if (raw.length > MAX_PROFILE_BYTES) {
      return jsonResponse({ error: "Profile data is too large (max 3 MB). Try using a smaller image." }, 413);
    }
    parsed = JSON.parse(raw);
  } catch {
    return jsonResponse({ error: "Invalid JSON body." }, 400);
  }

  const candidate = isRecord(parsed) && "profile" in parsed ? parsed.profile : parsed;
  const check = validateProfilePayload(candidate);
  if (!check.valid) {
    return jsonResponse({ error: check.error }, 400);
  }

  const now = Date.now();
  const serialized = JSON.stringify(check.data);

  try {
    // Store single-owner live profile in D1 so it persists across all devices.
    // Replacing older rows ensures renaming username never leaves a stale row behind.
    await env.DB.prepare("DELETE FROM profiles WHERE username != ?").bind(check.username).run();
    await env.DB.prepare(
      `INSERT INTO profiles (username, profile_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(username) DO UPDATE SET
         profile_json = excluded.profile_json,
         updated_at = excluded.updated_at`,
    ).bind(check.username, serialized, now).run();

    await env.DB.prepare(
      `INSERT INTO profile_settings (username, display_name, is_public, show_visitor_counter, updated_at)
       VALUES (?, ?, 1, 1, ?)
       ON CONFLICT(username) DO UPDATE SET
         display_name = excluded.display_name,
         updated_at = excluded.updated_at`,
    ).bind(check.username, check.displayName, now).run();

    return jsonResponse({
      saved: true,
      source: "database",
      username: check.username,
      updatedAt: now,
    });
  } catch {
    return jsonResponse({
      error: "Could not save profile to D1. Apply migrations/0004_profile_data.sql and verify the DB binding.",
    }, 503);
  }
}

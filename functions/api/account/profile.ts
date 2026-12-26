import { getAccountUser, type AccountContext } from "../../lib/accounts";
import { isSameOrigin, jsonResponse } from "../../lib/shared";

const MAX_BYTES = 3 * 1024 * 1024;
function matchesTemplate(template: unknown, value: unknown): boolean {
  if (Array.isArray(template)) return Array.isArray(value) && value.every((item) => template.length === 0 || matchesTemplate(template[0], item));
  if (template && typeof template === "object") {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    return Object.entries(template as Record<string, unknown>).every(([key, child]) => Object.prototype.hasOwnProperty.call(value, key) && matchesTemplate(child, (value as Record<string, unknown>)[key]));
  }
  return template === null ? value === null : typeof value === typeof template;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function onRequestGet({ request, env }: AccountContext): Promise<Response> {
  const user = await getAccountUser(request, env.DB);
  if (!user || !env.DB) return jsonResponse({ error: "Sign in required." }, 401);
  const row = await env.DB.prepare("SELECT profile_json, updated_at, is_public, show_visitor_counter FROM user_profiles WHERE user_id = ?")
    .bind(user.id).first<{ profile_json: string; updated_at: number; is_public: number; show_visitor_counter: number }>();
  if (!row) return jsonResponse({ error: "Profile not found." }, 404);
  return jsonResponse({ profile: JSON.parse(row.profile_json), updatedAt: row.updated_at, isPublic: row.is_public === 1, showVisitorCounter: row.show_visitor_counter === 1 });
}

export async function onRequestPost({ request, env }: AccountContext): Promise<Response> {
  if (!isSameOrigin(request)) return jsonResponse({ error: "Forbidden." }, 403);
  const user = await getAccountUser(request, env.DB);
  if (!user || !env.DB) return jsonResponse({ error: "Sign in required." }, 401);
  const raw = await request.text();
  if (raw.length > MAX_BYTES) return jsonResponse({ error: "Profile is too large." }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return jsonResponse({ error: "Invalid JSON." }, 400); }
  const profile = isRecord(body) && isRecord(body.profile) ? body.profile : null;
  const isPublic = isRecord(body) && typeof body.isPublic === "boolean" ? body.isPublic : true;
  const showVisitorCounter = isRecord(body) && typeof body.showVisitorCounter === "boolean" ? body.showVisitorCounter : true;
  if (!profile || typeof profile.username !== "string" || profile.username.toLowerCase() !== user.username) {
    return jsonResponse({ error: "Profile username cannot be changed here." }, 400);
  }
  if (typeof profile.displayName !== "string" || !profile.displayName.trim()) {
    return jsonResponse({ error: "Display name is required." }, 400);
  }
  const templateResponse = await env.ASSETS.fetch(new URL("/profile.json", request.url));
  if (!templateResponse.ok) return jsonResponse({ error: "Profile template is unavailable." }, 503);
  const template: unknown = await templateResponse.json();
  if (!matchesTemplate(template, profile)) return jsonResponse({ error: "Profile fields do not match the YourSpace profile format." }, 400);
  const displayName = profile.displayName.trim().slice(0, 64);
  profile.username = user.username;
  profile.displayName = displayName;
  const serialized = JSON.stringify(profile);
  const now = Date.now();
  try {
    await env.DB.prepare(
      "UPDATE user_profiles SET profile_json = ?, is_public = ?, show_visitor_counter = ?, updated_at = ? WHERE user_id = ?",
    ).bind(serialized, isPublic ? 1 : 0, showVisitorCounter ? 1 : 0, now, user.id).run();
    await env.DB.prepare("UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?")
      .bind(displayName, now, user.id).run();
    return jsonResponse({ saved: true, updatedAt: now });
  } catch {
    return jsonResponse({ error: "Could not save your profile." }, 503);
  }
}

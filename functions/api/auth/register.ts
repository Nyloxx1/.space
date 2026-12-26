import { allowAuthAttempt, blankProfile, createSession, hashPassword, newUserId, passwordCookie, validateRegistration, type AccountContext } from "../../lib/accounts";
import { isSameOrigin, jsonResponse } from "../../lib/shared";

export async function onRequestPost({ request, env }: AccountContext): Promise<Response> {
  if (!isSameOrigin(request)) return jsonResponse({ error: "Forbidden." }, 403);
  if (!env.DB) return jsonResponse({ error: "Account storage is not configured." }, 503);
  if (!await allowAuthAttempt(env.DB, request, "register")) return jsonResponse({ error: "Too many attempts. Please wait 15 minutes and try again." }, 429);
  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 4096) return jsonResponse({ error: "Request too large." }, 413);
    body = JSON.parse(raw);
  } catch {
    return jsonResponse({ error: "Invalid registration details." }, 400);
  }
  const check = validateRegistration(body);
  if (!check.valid) return jsonResponse({ error: check.error }, 400);

  const id = newUserId();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const passwordHash = await hashPassword(check.password, salt);
  const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
  const now = Date.now();
  try {
    const existing = await env.DB.prepare("SELECT id FROM users WHERE username = ? COLLATE NOCASE")
      .bind(check.username).first<{ id: string }>();
    if (existing || check.username === "alex") return jsonResponse({ error: "That username is already taken." }, 409);

    const asset = await env.ASSETS.fetch(new URL("/profile.json", request.url));
    if (!asset.ok) return jsonResponse({ error: "Profile template is unavailable." }, 503);
    const template: unknown = await asset.json();
    const profile = blankProfile(template, check.username, check.displayName);

    await env.DB.prepare(
      "INSERT INTO users (id, username, display_name, password_hash, password_salt, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).bind(id, check.username, check.displayName, passwordHash, toBase64(salt), now, now).run();
    await env.DB.prepare(
      "INSERT INTO user_profiles (user_id, username, profile_json, is_public, show_visitor_counter, updated_at) VALUES (?, ?, ?, 1, 1, ?)",
    ).bind(id, check.username, JSON.stringify(profile), now).run();
    const token = await createSession(env.DB, id);
    const response = jsonResponse({ created: true, user: { username: check.username, displayName: check.displayName } }, 201);
    response.headers.set("Set-Cookie", passwordCookie(token));
    return response;
  } catch {
    return jsonResponse({ error: "Could not create the account. The username may already be taken." }, 409);
  }
}

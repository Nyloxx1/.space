import { allowAuthAttempt, createSession, hashPassword, passwordCookie, type AccountContext, type AccountUser } from "../../lib/accounts";
import { constantTimeEqual, isSameOrigin, jsonResponse } from "../../lib/shared";

export async function onRequestPost({ request, env }: AccountContext): Promise<Response> {
  if (!isSameOrigin(request)) return jsonResponse({ error: "Forbidden." }, 403);
  if (!env.DB) return jsonResponse({ error: "Account storage is not configured." }, 503);
  if (!await allowAuthAttempt(env.DB, request, "login")) return jsonResponse({ error: "Too many attempts. Please wait 15 minutes and try again." }, 429);
  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 4096) return jsonResponse({ error: "Request too large." }, 413);
    body = JSON.parse(raw);
  } catch {
    return jsonResponse({ error: "Invalid login details." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return jsonResponse({ error: "Enter your username and password." }, 400);
  const value = body as Record<string, unknown>;
  const username = typeof value.username === "string" ? value.username.trim().toLowerCase() : "";
  const password = typeof value.password === "string" ? value.password : "";
  if (!/^[a-z0-9._-]{3,32}$/.test(username) || password.length > 128) {
    return jsonResponse({ error: "Incorrect username or password." }, 401);
  }
  try {
    const user = await env.DB.prepare(
      "SELECT id, username, display_name, password_hash, password_salt FROM users WHERE username = ? COLLATE NOCASE",
    ).bind(username).first<AccountUser & { password_hash: string; password_salt: string }>();
    if (!user) return jsonResponse({ error: "Incorrect username or password." }, 401);
    const salt = Uint8Array.from(atob(user.password_salt), (char) => char.charCodeAt(0));
    const candidate = await hashPassword(password, salt);
    if (!constantTimeEqual(new TextEncoder().encode(candidate), new TextEncoder().encode(user.password_hash))) return jsonResponse({ error: "Incorrect username or password." }, 401);
    const token = await createSession(env.DB, user.id);
    const response = jsonResponse({ authenticated: true, user: { username: user.username, displayName: user.display_name } });
    response.headers.set("Set-Cookie", passwordCookie(token));
    return response;
  } catch {
    return jsonResponse({ error: "Account storage is unavailable." }, 503);
  }
}

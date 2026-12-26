import {
  encodeBase64Url,
  normalizeUsername,
  readCookie,
  sha256Hex,
  type AppEnvironment,
  type D1Database,
} from "./shared";

export const ACCOUNT_COOKIE = "__Host-yourspace-session";
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const PASSWORD_HASH_ITERATIONS = 100_000;
const AUTH_WINDOW_MS = 5 * 60 * 1000;
const AUTH_MAX_ATTEMPTS = 10;
const encoder = new TextEncoder();

export interface AccountUser {
  id: string;
  username: string;
  display_name: string;
}

export interface AccountContext {
  request: Request;
  env: AppEnvironment;
}

export function passwordCookie(token: string, maxAge = SESSION_SECONDS) {
  return `${ACCOUNT_COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

export async function hashPassword(password: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: PASSWORD_HASH_ITERATIONS, hash: "SHA-256" },
    key,
    256,
  );
  return encodeBase64Url(new Uint8Array(bits));
}

export async function createSession(db: D1Database, userId: string) {
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = encodeBase64Url(tokenBytes);
  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  const expiresAt = now + SESSION_SECONDS * 1000;
  await db.prepare("DELETE FROM user_sessions WHERE expires_at <= ?").bind(now).run();
  await db.prepare(
    "INSERT INTO user_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
  ).bind(tokenHash, userId, expiresAt, now).run();
  return token;
}

export async function getAccountUser(request: Request, db?: D1Database): Promise<AccountUser | null> {
  if (!db) return null;
  const token = readCookie(request, ACCOUNT_COOKIE);
  if (!token || !/^[A-Za-z0-9_-]{40,50}$/.test(token)) return null;
  const tokenHash = await sha256Hex(token);
  const row = await db.prepare(
    `SELECT users.id, users.username, users.display_name
     FROM user_sessions
     JOIN users ON users.id = user_sessions.user_id
     WHERE user_sessions.token_hash = ? AND user_sessions.expires_at > ?`,
  ).bind(tokenHash, Date.now()).first<AccountUser>();
  return row ?? null;
}

export async function requireAccount(context: AccountContext) {
  return getAccountUser(context.request, context.env.DB);
}

export function newUserId() {
  return crypto.randomUUID();
}

export function validateRegistration(body: unknown):
  | { valid: true; username: string; displayName: string; password: string }
  | { valid: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { valid: false, error: "Enter a username, display name and password." };
  }
  const value = body as Record<string, unknown>;
  const username = normalizeUsername(typeof value.username === "string" ? value.username : "");
  const displayName = typeof value.displayName === "string" ? value.displayName.trim() : "";
  const password = typeof value.password === "string" ? value.password : "";
  if (!username || username.length < 3) return { valid: false, error: "Username must be 3–32 characters using letters, numbers, dots, underscores or hyphens." };
  if (["owner", "api", "register", "login", "logout", "dashboard", "settings", "admin", "alex", "account", "profile", "assets", "images", "og-image", "favicon.svg", "robots.txt", "sitemap.xml", "404.html"].includes(username)) {
    return { valid: false, error: "That username is reserved." };
  }
  if (!displayName || displayName.length > 64) return { valid: false, error: "Display name must be 1–64 characters." };
  if (password.length < 12 || password.length > 128) return { valid: false, error: "Password must be at least 12 characters." };
  return { valid: true, username, displayName, password };
}

export function blankProfile(template: unknown, username: string, displayName: string): Record<string, unknown> {
  const source = template && typeof template === "object" && !Array.isArray(template)
    ? structuredClone(template as Record<string, unknown>)
    : {};
  source.username = username;
  source.displayName = displayName;
  source.profileImage = "/images/avatar.svg";
  source.biography = "A little corner of the internet.";
  source.location = "";
  source.availability = "Around";
  source.statusMessage = "";
  source.accentColor = "#a99af7";
  source.socialLinks = Array.isArray(source.socialLinks)
    ? (source.socialLinks as Record<string, unknown>[]).map((item) => ({ ...item, url: "", handle: "" }))
    : [];
  source.about = {
    introduction: "",
    interests: [],
    favourites: [],
    facts: [],
    goals: [],
    personality: [],
  };
  source.games = [];
  source.connections = Array.isArray(source.connections)
    ? (source.connections as Record<string, unknown>[]).map((item) => ({ ...item, handle: "", url: "" }))
    : [];
  source.gamingMilestones = [];
  source.music = {
    spotifyUrl: "",
    currentlyListening: { title: "", artist: "" },
    listeningNote: "",
    artists: [],
    songs: [],
    albums: [],
    playlists: [],
  };
  source.setup = [];
  source.projects = [];
  source.currently = [];
  return source;
}

// Allow up to 10 login or registration attempts per IP in each five-minute window.
export async function allowAuthAttempt(db: D1Database, request: Request, action: string): Promise<boolean> {
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const bucket = await sha256Hex(`${action}:${ip}`);
  const now = Date.now();
  const resetBefore = now - AUTH_WINDOW_MS;
  const row = await db.prepare(
    `INSERT INTO account_rate_limits (bucket, attempts, window_started_at)
     VALUES (?, 1, ?)
     ON CONFLICT(bucket) DO UPDATE SET
       attempts = CASE
         WHEN account_rate_limits.window_started_at <= ? THEN 1
         ELSE account_rate_limits.attempts + 1
       END,
       window_started_at = CASE
         WHEN account_rate_limits.window_started_at <= ? THEN ?
         ELSE account_rate_limits.window_started_at
       END
     RETURNING attempts`,
  ).bind(bucket, now, resetBefore, resetBefore, now).first<{ attempts: number }>();
  return !!row && row.attempts <= AUTH_MAX_ATTEMPTS;
}

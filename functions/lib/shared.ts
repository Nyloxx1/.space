export interface D1Statement {
  bind(...values: (number | string | null)[]): D1Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results?: T[] }>;
  run(): Promise<unknown>;
}

export interface D1Database {
  prepare(query: string): D1Statement;
}

export interface AssetsFetcher {
  fetch(input: Request | string | URL, init?: RequestInit): Promise<Response>;
}

export interface AppEnvironment {
  DB?: D1Database;
  OWNER_PASSWORD?: string;
  OWNER_SESSION_SECRET?: string;
  ASSETS: AssetsFetcher;
}

export interface PublishedProfileSummary {
  username: string;
  displayName: string;
  biography: string;
  profileImage: string;
  accentColor: string;
  isPublic: boolean;
  showVisitorCounter: boolean;
}

export interface ProfileSettingsRow {
  username: string;
  display_name: string;
  is_public: number;
  show_visitor_counter: number;
  updated_at: number;
}

export const OWNER_COOKIE_NAME = "__Host-alex-owner";
export const VISITOR_COOKIE_NAME = "__Host-ys-vid";
export const VISITOR_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year
export const VISIT_DEDUP_WINDOW_MS = 30 * 60 * 1000; // 30 minutes

const encoder = new TextEncoder();

export function jsonResponse(body: unknown, status = 200, cacheControl = "no-store") {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Cache-Control": cacheControl,
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index++) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}

export function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function readCookie(request: Request, name: string): string | undefined {
  const prefix = `${name}=`;
  return request.headers.get("Cookie")
    ?.split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(prefix))
    ?.slice(prefix.length);
}

export async function signOwnerSession(expiresAt: number, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(String(expiresAt)));
  return encodeBase64Url(new Uint8Array(signature));
}

export async function hasValidOwnerSession(request: Request, secret?: string): Promise<boolean> {
  if (!secret || encoder.encode(secret).length < 32) return false;
  const token = readCookie(request, OWNER_COOKIE_NAME);
  if (!token) return false;
  const separator = token.indexOf(".");
  if (separator < 1) return false;

  const expiresAt = Number(token.slice(0, separator));
  const suppliedSignature = token.slice(separator + 1);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) return false;

  const expectedSignature = await signOwnerSession(expiresAt, secret);
  return constantTimeEqual(encoder.encode(suppliedSignature), encoder.encode(expectedSignature));
}

export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("Origin");
  if (origin === null || origin === new URL(request.url).origin) return true;
  return origin === "null" &&
    request.headers.get("Sec-Fetch-Site") === "same-origin" &&
    request.headers.get("Sec-Fetch-Mode") === "navigate";
}

export function normalizeUsername(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase();
  if (!/^[a-z0-9._-]{1,32}$/.test(trimmed)) return null;
  return trimmed;
}

export function isProfileSlugPath(pathname: string): string | null {
  if (pathname === "/" || pathname === "") return "";
  const cleaned = pathname.replace(/\/+$/, "");
  if (!cleaned.startsWith("/")) return null;
  const segment = cleaned.slice(1);
  if (!segment || segment.includes("/")) return null;
  const lower = segment.toLowerCase();
  if (
    lower === "owner" ||
    lower === "api" ||
    lower === "og-image" ||
    lower === "assets" ||
    lower === "images" ||
    lower === "favicon.svg" ||
    lower === "profile.json" ||
    lower === "robots.txt" ||
    lower === "sitemap.xml" ||
    lower === "404.html"
  ) {
    return null;
  }
  if (!/^[a-z0-9._-]{1,32}$/.test(lower)) return null;
  // Skip filenames with common static extensions
  if (/\.(js|css|json|svg|png|jpg|jpeg|webp|gif|ico|woff2?|map|txt|xml|html)$/i.test(lower)) {
    return null;
  }
  return lower;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeXml(value: string): string {
  return escapeHtml(value);
}

export function safeAccentColor(value: string | undefined): string {
  if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim())) {
    return value.trim();
  }
  return "#a99af7";
}

export function isLikelyBot(userAgent: string | null): boolean {
  if (!userAgent || userAgent.trim().length < 6) return true;
  const ua = userAgent.toLowerCase();
  return /(bot|crawl|spider|slurp|mediapartners|facebookexternalhit|discordbot|twitterbot|slackbot|whatsapp|telegrambot|embedly|linkedinbot|pinterest|preview|curl\/|wget\/|python-requests|go-http-client|headlesschrome|lighthouse|pagespeed|uptime|monitor|pingdom|httpclient|axios|node-fetch|undici)/.test(ua);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function getUtcDateParts(timestamp = Date.now()): { day: string; monthPrefix: string } {
  const iso = new Date(timestamp).toISOString();
  const day = iso.slice(0, 10);
  return { day, monthPrefix: `${day.slice(0, 7)}%` };
}

export function getRecentDays(count: number, now = Date.now()): string[] {
  const days: string[] = [];
  const base = new Date(now);
  base.setUTCHours(0, 0, 0, 0);
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(base.getTime() - i * 86_400_000);
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

const FALLBACK_PROFILE: PublishedProfileSummary = {
  username: "alex",
  displayName: "Alex",
  biography: "A little corner of the internet.",
  profileImage: "/images/alex-profile.jpg",
  accentColor: "#a99af7",
  isPublic: true,
  showVisitorCounter: true,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function loadPublishedProfile(
  assets: AssetsFetcher,
  requestUrl: string,
  db?: D1Database,
): Promise<PublishedProfileSummary> {
  if (db) {
    try {
      const row = await db.prepare(
        "SELECT profile_json FROM profiles ORDER BY updated_at DESC LIMIT 1",
      ).first<{ profile_json: string }>();
      if (row?.profile_json) {
        const raw: unknown = JSON.parse(row.profile_json);
        if (isRecord(raw)) {
          const username = normalizeUsername(typeof raw.username === "string" ? raw.username : "") ?? FALLBACK_PROFILE.username;
          const displayName = typeof raw.displayName === "string" && raw.displayName.trim()
            ? raw.displayName.trim().slice(0, 64)
            : username;
          const biography = typeof raw.biography === "string"
            ? raw.biography.trim().slice(0, 220)
            : FALLBACK_PROFILE.biography;
          const profileImage = typeof raw.profileImage === "string" && raw.profileImage.trim()
            ? raw.profileImage.trim()
            : FALLBACK_PROFILE.profileImage;
          const accentColor = safeAccentColor(typeof raw.accentColor === "string" ? raw.accentColor : undefined);
          const isPublic = typeof raw.isPublic === "boolean" ? raw.isPublic : true;
          const showVisitorCounter = typeof raw.showVisitorCounter === "boolean" ? raw.showVisitorCounter : true;

          return {
            username,
            displayName,
            biography,
            profileImage,
            accentColor,
            isPublic,
            showVisitorCounter,
          };
        }
      }
    } catch {
      // Fall through to static profile.json if table isn't migrated yet
    }
  }

  try {
    const response = await assets.fetch(new URL("/profile.json", requestUrl));
    if (!response.ok) return FALLBACK_PROFILE;
    const raw: unknown = await response.json();
    if (!isRecord(raw)) return FALLBACK_PROFILE;

    const username = normalizeUsername(typeof raw.username === "string" ? raw.username : "") ?? FALLBACK_PROFILE.username;
    const displayName = typeof raw.displayName === "string" && raw.displayName.trim()
      ? raw.displayName.trim().slice(0, 64)
      : username;
    const biography = typeof raw.biography === "string"
      ? raw.biography.trim().slice(0, 220)
      : FALLBACK_PROFILE.biography;
    const profileImage = typeof raw.profileImage === "string" && raw.profileImage.trim()
      ? raw.profileImage.trim()
      : FALLBACK_PROFILE.profileImage;
    const accentColor = safeAccentColor(typeof raw.accentColor === "string" ? raw.accentColor : undefined);
    const isPublic = typeof raw.isPublic === "boolean" ? raw.isPublic : true;
    const showVisitorCounter = typeof raw.showVisitorCounter === "boolean" ? raw.showVisitorCounter : true;

    return {
      username,
      displayName,
      biography,
      profileImage,
      accentColor,
      isPublic,
      showVisitorCounter,
    };
  } catch {
    return FALLBACK_PROFILE;
  }
}

export async function getEffectiveProfileSettings(
  db: D1Database | undefined,
  profile: PublishedProfileSummary,
): Promise<{ isPublic: boolean; showVisitorCounter: boolean }> {
  if (!db) {
    return { isPublic: profile.isPublic, showVisitorCounter: profile.showVisitorCounter };
  }
  try {
    const row = await db.prepare(
      "SELECT is_public, show_visitor_counter FROM profile_settings WHERE username = ?",
    ).bind(profile.username).first<{ is_public: number; show_visitor_counter: number }>();
    if (!row) {
      return { isPublic: profile.isPublic, showVisitorCounter: profile.showVisitorCounter };
    }
    return {
      isPublic: row.is_public === 1,
      showVisitorCounter: row.show_visitor_counter === 1,
    };
  } catch {
    return { isPublic: profile.isPublic, showVisitorCounter: profile.showVisitorCounter };
  }
}

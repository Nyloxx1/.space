import {
  VISITOR_COOKIE_MAX_AGE,
  VISITOR_COOKIE_NAME,
  VISIT_DEDUP_WINDOW_MS,
  getEffectiveProfileSettings,
  getUtcDateParts,
  hasValidOwnerSession,
  isLikelyBot,
  isSameOrigin,
  jsonResponse,
  loadPublishedProfile,
  normalizeUsername,
  readCookie,
  sha256Hex,
  type AppEnvironment,
  type D1Database,
} from "../lib/shared";

interface VisitorsContext {
  request: Request;
  env: AppEnvironment;
}

interface PublicStats {
  totalVisits: number;
  visitsToday: number;
  visitsThisMonth: number;
}

async function readPublicStats(db: D1Database, username: string, now: number): Promise<PublicStats> {
  const { day, monthPrefix } = getUtcDateParts(now);

  const [totalsRow, todayRow, monthRow] = await Promise.all([
    db.prepare(
      "SELECT total_visits FROM visitor_stats WHERE username = ?",
    ).bind(username).first<{ total_visits: number }>(),
    db.prepare(
      "SELECT visits FROM visitor_daily WHERE username = ? AND day = ?",
    ).bind(username, day).first<{ visits: number }>(),
    db.prepare(
      "SELECT COALESCE(SUM(visits), 0) AS total FROM visitor_daily WHERE username = ? AND day LIKE ?",
    ).bind(username, monthPrefix).first<{ total: number }>(),
  ]);

  return {
    totalVisits: Number(totalsRow?.total_visits ?? 0),
    visitsToday: Number(todayRow?.visits ?? 0),
    visitsThisMonth: Number(monthRow?.total ?? 0),
  };
}

function isValidVisitorToken(value: string | undefined): value is string {
  return typeof value === "string" && /^[a-f0-9-]{32,64}$/i.test(value);
}

function buildVisitorCookie(visitorId: string): string {
  return `${VISITOR_COOKIE_NAME}=${visitorId}; Path=/; Max-Age=${VISITOR_COOKIE_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`;
}

function responseWithCookie(body: unknown, status: number, setCookie?: string): Response {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  if (setCookie) headers.set("Set-Cookie", setCookie);
  return new Response(JSON.stringify(body), { status, headers });
}

export async function onRequestGet({ request, env }: VisitorsContext): Promise<Response> {
  if (!env.DB) {
    return jsonResponse({ enabled: false, configured: false });
  }

  const url = new URL(request.url);
  const profile = await loadPublishedProfile(env.ASSETS, request.url, env.DB);
  const requestedUsername = normalizeUsername(url.searchParams.get("username"));
  const username = requestedUsername ?? profile.username;

  if (username !== profile.username) {
    return jsonResponse({ enabled: false }, 404);
  }

  const settings = await getEffectiveProfileSettings(env.DB, profile);
  if (!settings.isPublic || !settings.showVisitorCounter) {
    return jsonResponse({ enabled: false, configured: true });
  }

  try {
    const stats = await readPublicStats(env.DB, username, Date.now());
    return jsonResponse({
      enabled: true,
      configured: true,
      ...stats,
    }, 200, "public, max-age=15, s-maxage=30");
  } catch {
    return jsonResponse({ error: "Visitor stats are temporarily unavailable." }, 503);
  }
}

export async function onRequestPost({ request, env }: VisitorsContext): Promise<Response> {
  if (!isSameOrigin(request)) {
    return jsonResponse({ error: "Forbidden." }, 403);
  }

  const contentLength = Number(request.headers.get("Content-Length") ?? 0);
  if (contentLength > 1024) {
    return jsonResponse({ error: "Request body too large." }, 413);
  }

  if (!env.DB) {
    return jsonResponse({ counted: false, enabled: false, configured: false });
  }

  const profile = await loadPublishedProfile(env.ASSETS, request.url, env.DB);
  let requestedUsername: string | null = null;
  try {
    const rawText = await request.text();
    if (rawText.length > 1024) {
      return jsonResponse({ error: "Request body too large." }, 413);
    }
    if (rawText.trim()) {
      const parsed: unknown = JSON.parse(rawText);
      if (typeof parsed === "object" && parsed !== null && "username" in parsed) {
        const value = (parsed as { username?: unknown }).username;
        if (typeof value === "string") {
          requestedUsername = normalizeUsername(value);
          if (!requestedUsername) {
            return jsonResponse({ error: "Invalid username." }, 400);
          }
        }
      }
    }
  } catch {
    return jsonResponse({ error: "Invalid JSON body." }, 400);
  }

  const username = requestedUsername ?? profile.username;
  if (username !== profile.username) {
    return jsonResponse({ counted: false, enabled: false }, 404);
  }

  const settings = await getEffectiveProfileSettings(env.DB, profile);
  if (!settings.isPublic) {
    return jsonResponse({ counted: false, enabled: false, reason: "private" });
  }

  const now = Date.now();
  const { day } = getUtcDateParts(now);

  // Exclude obvious bots and automated requests
  if (isLikelyBot(request.headers.get("User-Agent"))) {
    if (!settings.showVisitorCounter) {
      return jsonResponse({ counted: false, enabled: false, reason: "filtered" });
    }
    try {
      const stats = await readPublicStats(env.DB, username, now);
      return jsonResponse({ counted: false, enabled: true, reason: "filtered", ...stats });
    } catch {
      return jsonResponse({ counted: false, enabled: false, reason: "filtered" });
    }
  }

  // Exclude the authenticated profile owner from their own visitor counts
  if (await hasValidOwnerSession(request, env.OWNER_SESSION_SECRET)) {
    if (!settings.showVisitorCounter) {
      return jsonResponse({ counted: false, enabled: false, reason: "owner" });
    }
    try {
      const stats = await readPublicStats(env.DB, username, now);
      return jsonResponse({ counted: false, enabled: true, reason: "owner", ...stats });
    } catch {
      return jsonResponse({ counted: false, enabled: false, reason: "owner" });
    }
  }

  const existingCookie = readCookie(request, VISITOR_COOKIE_NAME);
  const hasExistingCookie = isValidVisitorToken(existingCookie);
  const visitorId = hasExistingCookie ? existingCookie : crypto.randomUUID();
  const setCookie = hasExistingCookie ? undefined : buildVisitorCookie(visitorId);

  try {
    const visitorHash = await sha256Hex(`${visitorId}:${username}`);
    const existingVisitor = await env.DB.prepare(
      "SELECT first_seen_day, last_seen_day, last_seen_at FROM visitor_uniques WHERE username = ? AND visitor_hash = ?",
    ).bind(username, visitorHash).first<{
      first_seen_day: string;
      last_seen_day: string;
      last_seen_at: number;
    }>();

    const isNewAllTimeUnique = !existingVisitor;
    const isNewDailyUnique = !existingVisitor || existingVisitor.last_seen_day !== day;
    const shouldCountVisit = !existingVisitor || (now - existingVisitor.last_seen_at) >= VISIT_DEDUP_WINDOW_MS;

    if (shouldCountVisit) {
      if (isNewAllTimeUnique) {
        await env.DB.prepare(
          `INSERT INTO visitor_uniques (username, visitor_hash, first_seen_day, last_seen_day, last_seen_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(username, visitor_hash) DO NOTHING`,
        ).bind(username, visitorHash, day, day, now).run();
      } else {
        await env.DB.prepare(
          `UPDATE visitor_uniques
           SET last_seen_day = ?, last_seen_at = ?
           WHERE username = ? AND visitor_hash = ?`,
        ).bind(day, now, username, visitorHash).run();
      }

      await env.DB.prepare(
        `INSERT INTO visitor_stats (username, total_visits, unique_visitors, updated_at)
         VALUES (?, 1, ?, ?)
         ON CONFLICT(username) DO UPDATE SET
           total_visits = total_visits + 1,
           unique_visitors = unique_visitors + ?,
           updated_at = excluded.updated_at`,
      ).bind(
        username,
        isNewAllTimeUnique ? 1 : 0,
        now,
        isNewAllTimeUnique ? 1 : 0,
      ).run();

      await env.DB.prepare(
        `INSERT INTO visitor_daily (username, day, visits, unique_visitors)
         VALUES (?, ?, 1, ?)
         ON CONFLICT(username, day) DO UPDATE SET
           visits = visits + 1,
           unique_visitors = unique_visitors + ?`,
      ).bind(
        username,
        day,
        isNewDailyUnique ? 1 : 0,
        isNewDailyUnique ? 1 : 0,
      ).run();
    }

    if (!settings.showVisitorCounter) {
      return responseWithCookie({
        counted: shouldCountVisit,
        enabled: false,
        configured: true,
      }, 200, setCookie);
    }

    const stats = await readPublicStats(env.DB, username, now);
    return responseWithCookie({
      counted: shouldCountVisit,
      enabled: true,
      configured: true,
      ...stats,
    }, 200, setCookie);
  } catch {
    return jsonResponse({ error: "Visitor tracking is temporarily unavailable." }, 503);
  }
}

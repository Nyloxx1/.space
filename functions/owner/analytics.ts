import {
  getEffectiveProfileSettings,
  getRecentDays,
  getUtcDateParts,
  hasValidOwnerSession,
  isSameOrigin,
  jsonResponse,
  loadPublishedProfile,
  type AppEnvironment,
} from "../lib/shared";

interface AnalyticsContext {
  request: Request;
  env: AppEnvironment;
}

interface DailyRow {
  day: string;
  visits: number;
  unique_visitors: number;
}

export async function onRequestGet({ request, env }: AnalyticsContext): Promise<Response> {
  if (!await hasValidOwnerSession(request, env.OWNER_SESSION_SECRET)) {
    return jsonResponse({ error: "Owner authentication required." }, 401);
  }

  if (!env.DB) {
    return jsonResponse({
      configured: false,
      error: "D1 database binding DB is not configured yet.",
    }, 503);
  }

  const url = new URL(request.url);
  const rawDays = Number(url.searchParams.get("days") ?? 30);
  const days = rawDays === 7 || rawDays === 14 || rawDays === 30 || rawDays === 90 ? rawDays : 30;

  const profile = await loadPublishedProfile(env.ASSETS, request.url, env.DB);
  const settings = await getEffectiveProfileSettings(env.DB, profile);
  const now = Date.now();
  const { day: today, monthPrefix } = getUtcDateParts(now);
  const daySeries = getRecentDays(days, now);
  const startDay = daySeries[0] ?? today;

  try {
    const [totalsRow, todayRow, monthRow, dailyResult] = await Promise.all([
      env.DB.prepare(
        "SELECT total_visits, unique_visitors FROM visitor_stats WHERE username = ?",
      ).bind(profile.username).first<{ total_visits: number; unique_visitors: number }>(),
      env.DB.prepare(
        "SELECT visits, unique_visitors FROM visitor_daily WHERE username = ? AND day = ?",
      ).bind(profile.username, today).first<{ visits: number; unique_visitors: number }>(),
      env.DB.prepare(
        "SELECT COALESCE(SUM(visits), 0) AS visits, COALESCE(SUM(unique_visitors), 0) AS unique_visitors FROM visitor_daily WHERE username = ? AND day LIKE ?",
      ).bind(profile.username, monthPrefix).first<{ visits: number; unique_visitors: number }>(),
      env.DB.prepare(
        `SELECT day, visits, unique_visitors
         FROM visitor_daily
         WHERE username = ? AND day >= ?
         ORDER BY day ASC`,
      ).bind(profile.username, startDay).all<DailyRow>(),
    ]);

    const dailyMap = new Map<string, { visits: number; uniqueVisitors: number }>();
    for (const row of dailyResult.results ?? []) {
      dailyMap.set(row.day, {
        visits: Number(row.visits ?? 0),
        uniqueVisitors: Number(row.unique_visitors ?? 0),
      });
    }

    const daily = daySeries.map((day) => {
      const entry = dailyMap.get(day);
      return {
        day,
        visits: entry?.visits ?? 0,
        uniqueVisitors: entry?.uniqueVisitors ?? 0,
      };
    });

    return jsonResponse({
      configured: true,
      username: profile.username,
      isPublic: settings.isPublic,
      showVisitorCounter: settings.showVisitorCounter,
      totalVisits: Number(totalsRow?.total_visits ?? 0),
      uniqueVisitors: Number(totalsRow?.unique_visitors ?? 0),
      visitsToday: Number(todayRow?.visits ?? 0),
      uniqueToday: Number(todayRow?.unique_visitors ?? 0),
      visitsThisMonth: Number(monthRow?.visits ?? 0),
      daily,
      privacyNote:
        "Unique visitors are estimated with a first-party anonymous cookie (__Host-ys-vid, 1-year expiry) hashed with SHA-256. No IP addresses or personal data are stored. Accuracy is limited if visitors clear cookies, use incognito windows, or visit from multiple devices.",
    });
  } catch {
    return jsonResponse({
      configured: true,
      error: "Analytics storage is unavailable. Apply migrations/0003_visitor_analytics.sql and verify the DB binding.",
    }, 503);
  }
}

export async function onRequestPost({ request, env }: AnalyticsContext): Promise<Response> {
  if (!isSameOrigin(request)) {
    return jsonResponse({ error: "Forbidden." }, 403);
  }
  if (!await hasValidOwnerSession(request, env.OWNER_SESSION_SECRET)) {
    return jsonResponse({ error: "Owner authentication required." }, 401);
  }
  if (!env.DB) {
    return jsonResponse({ error: "D1 database binding DB is not configured yet." }, 503);
  }

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 1024) {
      return jsonResponse({ error: "Request body too large." }, 413);
    }
    body = JSON.parse(raw);
  } catch {
    return jsonResponse({ error: "Invalid JSON body." }, 400);
  }

  if (typeof body !== "object" || body === null) {
    return jsonResponse({ error: "Invalid settings payload." }, 400);
  }

  const profile = await loadPublishedProfile(env.ASSETS, request.url, env.DB);
  const current = await getEffectiveProfileSettings(env.DB, profile);

  const payload = body as { isPublic?: unknown; showVisitorCounter?: unknown };
  const nextIsPublic = typeof payload.isPublic === "boolean" ? payload.isPublic : current.isPublic;
  const nextShowCounter = typeof payload.showVisitorCounter === "boolean"
    ? payload.showVisitorCounter
    : current.showVisitorCounter;

  try {
    await env.DB.prepare(
      `INSERT INTO profile_settings (username, display_name, is_public, show_visitor_counter, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(username) DO UPDATE SET
         display_name = excluded.display_name,
         is_public = excluded.is_public,
         show_visitor_counter = excluded.show_visitor_counter,
         updated_at = excluded.updated_at`,
    ).bind(
      profile.username,
      profile.displayName,
      nextIsPublic ? 1 : 0,
      nextShowCounter ? 1 : 0,
      Date.now(),
    ).run();

    return jsonResponse({
      saved: true,
      username: profile.username,
      isPublic: nextIsPublic,
      showVisitorCounter: nextShowCounter,
    });
  } catch {
    return jsonResponse({
      error: "Could not save visibility settings. Apply migrations/0003_visitor_analytics.sql and verify the DB binding.",
    }, 503);
  }
}

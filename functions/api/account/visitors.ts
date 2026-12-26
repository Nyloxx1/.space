import { getAccountUser, type AccountContext } from "../../lib/accounts";
import { getUtcDateParts, isLikelyBot, isSameOrigin, jsonResponse, readCookie, sha256Hex } from "../../lib/shared";

const COOKIE = "__Host-ys-vid";
const MAX_AGE = 60 * 60 * 24 * 365;

export async function onRequestPost({ request, env }: AccountContext): Promise<Response> {
  if (!isSameOrigin(request)) return jsonResponse({ error: "Forbidden." }, 403);
  if (!env.DB) return jsonResponse({ enabled: false });
  let body: unknown;
  try { body = await request.json(); } catch { return jsonResponse({ error: "Invalid request." }, 400); }
  const username = body && typeof body === "object" && "username" in body && typeof body.username === "string"
    ? body.username.toLowerCase() : "";
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) return jsonResponse({ error: "Invalid username." }, 400);
  const profile = await env.DB.prepare(
    "SELECT is_public, show_visitor_counter FROM user_profiles WHERE username = ? COLLATE NOCASE",
  ).bind(username).first<{is_public:number;show_visitor_counter:number}>();
  if (!profile || profile.is_public !== 1 || profile.show_visitor_counter !== 1) return jsonResponse({ enabled: false });
  if (isLikelyBot(request.headers.get("User-Agent"))) return jsonResponse({ enabled: false });
  const now = Date.now();
  const { day } = getUtcDateParts(now);
  let visitor = readCookie(request, COOKIE);
  if (!visitor || !/^[a-f0-9-]{32,64}$/i.test(visitor)) visitor = crypto.randomUUID();
  const visitorHash = await sha256Hex(visitor);
  const existing = await env.DB.prepare(
    "SELECT last_seen_at FROM user_visitor_events WHERE username = ? AND visitor_hash = ?",
  ).bind(username, visitorHash).first<{last_seen_at:number}>();
  const isNew = !existing;
  const shouldCount = !existing || now - existing.last_seen_at > 30 * 60 * 1000;
  if (shouldCount) {
    await env.DB.prepare(
      `INSERT INTO user_visitor_events (username, visitor_hash, day, last_seen_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(username, visitor_hash) DO UPDATE SET day = excluded.day, last_seen_at = excluded.last_seen_at`,
    ).bind(username, visitorHash, day, now).run();
    await env.DB.prepare(
      `INSERT INTO user_visitor_stats (username, total_visits, unique_visitors, updated_at) VALUES (?, 1, ?, ?)
       ON CONFLICT(username) DO UPDATE SET total_visits = total_visits + 1, unique_visitors = unique_visitors + excluded.unique_visitors, updated_at = excluded.updated_at`,
    ).bind(username, isNew ? 1 : 0, now).run();
    await env.DB.prepare(
      `INSERT INTO user_visitor_daily (username, day, visits, unique_visitors) VALUES (?, ?, 1, ?)
       ON CONFLICT(username, day) DO UPDATE SET visits = visits + 1, unique_visitors = unique_visitors + excluded.unique_visitors`,
    ).bind(username, day, isNew ? 1 : 0).run();
  }
  const stats = await env.DB.prepare(
    "SELECT total_visits FROM user_visitor_stats WHERE username = ?",
  ).bind(username).first<{total_visits:number}>();
  const today = await env.DB.prepare(
    "SELECT visits FROM user_visitor_daily WHERE username = ? AND day = ?",
  ).bind(username, day).first<{visits:number}>();
  const month = await env.DB.prepare(
    "SELECT COALESCE(SUM(visits),0) AS total FROM user_visitor_daily WHERE username = ? AND day LIKE ?",
  ).bind(username, day.slice(0,7)+"%").first<{total:number}>();
  const response = jsonResponse({ enabled:true, totalVisits:Number(stats?.total_visits ?? 0), visitsToday:Number(today?.visits ?? 0), visitsThisMonth:Number(month?.total ?? 0) });
  response.headers.set("Set-Cookie", `${COOKIE}=${visitor}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`);
  return response;
}

export async function onRequestGet({ request, env }: AccountContext): Promise<Response> {
  const user = await getAccountUser(request, env.DB);
  if (!user || !env.DB) return jsonResponse({ error: "Sign in required." }, 401);
  const stats = await env.DB.prepare(
    "SELECT total_visits, unique_visitors FROM user_visitor_stats WHERE username = ?",
  ).bind(user.username).first<{total_visits:number;unique_visitors:number}>();
  const daily = await env.DB.prepare(
    "SELECT day, visits, unique_visitors FROM user_visitor_daily WHERE username = ? ORDER BY day DESC LIMIT 30",
  ).bind(user.username).all<{day:string;visits:number;unique_visitors:number}>();
  return jsonResponse({ username:user.username, totalVisits:Number(stats?.total_visits ?? 0), uniqueVisitors:Number(stats?.unique_visitors ?? 0), daily:daily.results ?? [] });
}

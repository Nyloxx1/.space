export interface D1Statement {
  bind(...values: (number | string | null)[]): D1Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
}

export interface D1Database {
  prepare(query: string): D1Statement;
}

export interface SpotifyEnvironment {
  DB?: D1Database;
  SPOTIFY_CLIENT_ID?: string;
  SPOTIFY_CLIENT_SECRET?: string;
  SPOTIFY_REDIRECT_URI?: string;
}

export interface SpotifyContext {
  request: Request;
  env: SpotifyEnvironment;
}

export interface SpotifyTokenRow {
  refresh_token: string;
  access_token: string | null;
  access_token_expires_at: number | null;
}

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

export function configured(env: SpotifyEnvironment): boolean {
  return Boolean(env.DB && env.SPOTIFY_CLIENT_ID && env.SPOTIFY_CLIENT_SECRET);
}

export async function readSpotifyTokens(db: D1Database): Promise<SpotifyTokenRow | null> {
  try {
    return await db.prepare(
      "SELECT refresh_token, access_token, access_token_expires_at FROM spotify_tokens WHERE id = 1",
    ).first<SpotifyTokenRow>();
  } catch {
    throw new Error("Spotify D1 storage is unavailable. Apply the Spotify migration and check the DB binding.");
  }
}

export async function saveSpotifyTokens(
  db: D1Database,
  refreshToken: string,
  accessToken: string,
  expiresAt: number,
) {
  try {
    await db.prepare(
      `INSERT INTO spotify_tokens (id, refresh_token, access_token, access_token_expires_at, updated_at)
       VALUES (1, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         refresh_token = excluded.refresh_token,
         access_token = excluded.access_token,
         access_token_expires_at = excluded.access_token_expires_at,
         updated_at = excluded.updated_at`,
    ).bind(refreshToken, accessToken, expiresAt, Date.now()).run();
  } catch {
    throw new Error("Spotify credentials could not be saved. Apply the Spotify D1 migration and check the DB binding.");
  }
}

export async function getSpotifyAccessToken(
  env: SpotifyEnvironment,
  forceRefresh = false,
): Promise<string | null> {
  if (!configured(env) || !env.DB) {
    throw new Error("Spotify connection is not configured.");
  }

  const tokens = await readSpotifyTokens(env.DB);
  if (!tokens) return null;

  const now = Date.now();
  if (!forceRefresh && tokens.access_token && tokens.access_token_expires_at &&
      tokens.access_token_expires_at > now + 60_000) {
    return tokens.access_token;
  }

  const form = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
  });
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form,
  });
  if (!response.ok) {
    throw new Error("Spotify could not refresh its authorization. Reconnect Spotify from the owner portal.");
  }

  const result: unknown = await response.json();
  if (!isRecord(result) || typeof result.access_token !== "string" ||
      typeof result.expires_in !== "number") {
    throw new Error("Spotify returned an invalid token response.");
  }

  const refreshToken = typeof result.refresh_token === "string"
    ? result.refresh_token
    : tokens.refresh_token;
  const expiresAt = now + result.expires_in * 1000;
  await saveSpotifyTokens(env.DB, refreshToken, result.access_token, expiresAt);
  return result.access_token;
}

export async function exchangeAuthorizationCode(
  env: SpotifyEnvironment,
  code: string,
  redirectUri: string,
): Promise<{ refreshToken: string; accessToken: string; expiresAt: number }> {
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) {
    throw new Error("Spotify client credentials are not configured.");
  }

  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    }),
  });
  if (!response.ok) {
    throw new Error("Spotify authorization failed. Check the app redirect URI and try connecting again.");
  }

  const result: unknown = await response.json();
  if (!isRecord(result) || typeof result.refresh_token !== "string" ||
      typeof result.access_token !== "string" || typeof result.expires_in !== "number") {
    throw new Error("Spotify returned an invalid authorization response.");
  }

  return {
    refreshToken: result.refresh_token,
    accessToken: result.access_token,
    expiresAt: Date.now() + result.expires_in * 1000,
  };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function encodeBase64Url(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function readCookie(request: Request, name: string) {
  const prefix = `${name}=`;
  return request.headers.get("Cookie")
    ?.split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(prefix))
    ?.slice(prefix.length);
}

export function clearSpotifyStateCookie() {
  return "__Host-spotify-state=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax";
}

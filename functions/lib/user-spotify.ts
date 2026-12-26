import type { D1Database } from "./shared";

export interface UserSpotifyEnvironment {
  DB?: D1Database;
  SPOTIFY_CLIENT_ID?: string;
  SPOTIFY_CLIENT_SECRET?: string;
  SPOTIFY_ACCOUNT_REDIRECT_URI?: string;
}

export interface UserSpotifyTokens {
  refresh_token: string;
  access_token: string | null;
  access_token_expires_at: number | null;
}

export async function saveUserSpotifyTokens(db: D1Database, userId: string, tokens: {refreshToken:string;accessToken:string;expiresAt:number}) {
  await db.prepare(`INSERT INTO user_spotify_tokens (user_id, refresh_token, access_token, access_token_expires_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET refresh_token = excluded.refresh_token, access_token = excluded.access_token,
    access_token_expires_at = excluded.access_token_expires_at, updated_at = excluded.updated_at`)
    .bind(userId, tokens.refreshToken, tokens.accessToken, tokens.expiresAt, Date.now()).run();
}

export async function getUserSpotifyAccessToken(env: UserSpotifyEnvironment, userId: string): Promise<string | null> {
  if (!env.DB || !env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) return null;
  const tokens = await env.DB.prepare("SELECT refresh_token, access_token, access_token_expires_at FROM user_spotify_tokens WHERE user_id = ?")
    .bind(userId).first<UserSpotifyTokens>();
  if (!tokens) return null;
  const now = Date.now();
  if (tokens.access_token && tokens.access_token_expires_at && tokens.access_token_expires_at > now + 60000) return tokens.access_token;
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method:"POST",
    headers:{Authorization:"Basic "+btoa(env.SPOTIFY_CLIENT_ID+":"+env.SPOTIFY_CLIENT_SECRET),"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({grant_type:"refresh_token",refresh_token:tokens.refresh_token})
  });
  if (!response.ok) throw new Error("Spotify authorization expired. Reconnect Spotify from your account dashboard.");
  const value: unknown = await response.json();
  if (!value || typeof value !== "object" || !("access_token" in value) || typeof value.access_token !== "string" || !("expires_in" in value) || typeof value.expires_in !== "number") {
    throw new Error("Spotify returned an invalid token response.");
  }
  const refreshToken = "refresh_token" in value && typeof value.refresh_token === "string" ? value.refresh_token : tokens.refresh_token;
  const expiresAt = now + value.expires_in * 1000;
  await saveUserSpotifyTokens(env.DB,userId,{refreshToken,accessToken:value.access_token,expiresAt});
  return value.access_token;
}

export function userSpotifyRedirectUri(env: UserSpotifyEnvironment, request: Request) {
  return env.SPOTIFY_ACCOUNT_REDIRECT_URI || new URL("/api/account/spotify/callback",request.url).toString();
}

import {
  clearSpotifyStateCookie,
  configured,
  exchangeAuthorizationCode,
  jsonResponse,
  readCookie,
  saveSpotifyTokens,
  type SpotifyContext,
} from "../../spotify/shared";

function callbackPage(title: string, message: string, stateCookie: string) {
  const body = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Alex</title>
<style>body{display:grid;min-height:100vh;margin:0;padding:24px;place-items:center;background:#111114;color:#e9e7ef;font:15px/1.7 "Segoe UI",sans-serif}main{width:min(100%,520px);border:1px solid #ffffff20;border-radius:14px;padding:28px;background:#18181d}h1{font-size:25px}p{color:#aaa6b3}a{display:inline-block;margin-top:12px;color:#c9baff}</style>
<main><h1>${title}</h1><p>${message}</p><a href="/owner">Return to the owner portal</a></main></html>`;
  return new Response(body, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
      "Content-Type": "text/html; charset=utf-8",
      "Referrer-Policy": "no-referrer",
      "Set-Cookie": stateCookie,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function onRequestGet({ request, env }: SpotifyContext): Promise<Response> {
  const url = new URL(request.url);
  const state = url.searchParams.get("state");
  const savedState = readCookie(request, "__Host-spotify-state");
  const clearState = clearSpotifyStateCookie();

  if (!state || !savedState || state !== savedState) {
    return jsonResponse({ error: "Spotify authorization could not be verified. Start the connection again from the owner portal." }, 400);
  }
  if (!configured(env) || !env.DB) {
    return jsonResponse({ error: "Spotify is not fully configured yet." }, 503);
  }
  if (url.searchParams.has("error")) {
    return callbackPage("Spotify was not connected", "You can try again whenever you are ready.", clearState);
  }

  const code = url.searchParams.get("code");
  if (!code) {
    return jsonResponse({ error: "Spotify did not return an authorization code." }, 400);
  }

  try {
    const redirectUri = env.SPOTIFY_REDIRECT_URI || new URL("/api/spotify/callback", request.url).toString();
    const tokens = await exchangeAuthorizationCode(env, code, redirectUri);
    await saveSpotifyTokens(env.DB, tokens.refreshToken, tokens.accessToken, tokens.expiresAt);
    return callbackPage("Spotify connected", "Live listening and top-item data are ready for your website.", clearState);
  } catch (error) {
    return new Response(
      `Spotify could not be connected. ${error instanceof Error ? error.message : "Try again from the owner portal."}`,
      {
        status: 502,
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": "text/plain; charset=utf-8",
          "Set-Cookie": clearState,
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  }
}

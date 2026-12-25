import {
  configured,
  encodeBase64Url,
  jsonResponse,
  type SpotifyContext,
} from "../../spotify/shared";

export async function onRequestGet({ request, env }: SpotifyContext): Promise<Response> {
  if (!configured(env) || !env.SPOTIFY_CLIENT_ID) {
    return jsonResponse({ error: "Spotify is not fully configured yet." }, 503);
  }

  const stateBytes = crypto.getRandomValues(new Uint8Array(32));
  const state = encodeBase64Url(stateBytes);
  const redirectUri = env.SPOTIFY_REDIRECT_URI || new URL("/api/spotify/callback", request.url).toString();
  const authorizeUrl = new URL("https://accounts.spotify.com/authorize");
  authorizeUrl.search = new URLSearchParams({
    client_id: env.SPOTIFY_CLIENT_ID,
    response_type: "code",
    redirect_uri: redirectUri,
    scope: "user-read-currently-playing user-top-read",
    state,
  }).toString();

  return new Response(null, {
    status: 302,
    headers: {
      "Cache-Control": "no-store",
      Location: authorizeUrl.toString(),
      "Set-Cookie": `__Host-spotify-state=${state}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}

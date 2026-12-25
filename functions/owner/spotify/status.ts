import {
  configured,
  jsonResponse,
  readSpotifyTokens,
  type SpotifyContext,
} from "../../spotify/shared";

export async function onRequestGet({ env }: SpotifyContext): Promise<Response> {
  if (!configured(env) || !env.DB) {
    return jsonResponse({ configured: false, connected: false });
  }

  try {
    const tokens = await readSpotifyTokens(env.DB);
    return jsonResponse({ configured: true, connected: Boolean(tokens?.refresh_token) });
  } catch {
    return jsonResponse({
      configured: true,
      connected: false,
      error: "Spotify D1 storage is unavailable. Apply the Spotify migration and check the DB binding.",
    }, 503);
  }
}

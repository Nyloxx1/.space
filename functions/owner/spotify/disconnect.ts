import {
  jsonResponse,
  type SpotifyContext,
} from "../../spotify/shared";

export async function onRequestPost({ env }: SpotifyContext): Promise<Response> {
  if (!env.DB) {
    return jsonResponse({ error: "Spotify storage is not configured." }, 503);
  }
  try {
    await env.DB.prepare("DELETE FROM spotify_tokens WHERE id = 1").run();
    return jsonResponse({ disconnected: true });
  } catch {
    return jsonResponse({ error: "Spotify could not be disconnected from storage." }, 503);
  }
}

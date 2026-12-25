import {
  configured,
  getSpotifyAccessToken,
  isRecord,
  jsonResponse,
  type SpotifyContext,
} from "../spotify/shared";

type SpotifyRange = "short_term" | "medium_term" | "long_term";

function isSpotifyRange(value: string | null): value is SpotifyRange {
  return value === "short_term" || value === "medium_term" || value === "long_term";
}

function safeSpotifyUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

function itemUrl(item: Record<string, unknown>) {
  const links = item.external_urls;
  return isRecord(links) ? safeSpotifyUrl(links.spotify) : null;
}

function albumImage(item: Record<string, unknown>) {
  const album = item.album;
  if (!isRecord(album) || !Array.isArray(album.images)) return null;
  const image = album.images.find((candidate) =>
    isRecord(candidate) && safeSpotifyUrl(candidate.url),
  );
  return isRecord(image) ? safeSpotifyUrl(image.url) : null;
}

function artistNames(item: Record<string, unknown>) {
  if (!Array.isArray(item.artists)) return "";
  return item.artists
    .filter(isRecord)
    .map((artist) => typeof artist.name === "string" ? artist.name : "")
    .filter(Boolean)
    .join(", ");
}

async function spotifyGet(url: string, token: string): Promise<unknown | null> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.status === 204) return null;
  if (!response.ok) {
    throw new Error(
      response.status === 401
        ? "Spotify authorization expired. Reconnect Spotify from the owner portal."
        : response.status === 429
          ? "Spotify is temporarily rate-limiting updates. Try again shortly."
          : `Spotify returned an error (${response.status}).`,
    );
  }
  return response.json();
}

function mapTrack(value: unknown) {
  if (!isRecord(value) || typeof value.name !== "string" || value.type !== "track") return null;
  return {
    title: value.name,
    artist: artistNames(value),
    image: albumImage(value),
    url: itemUrl(value),
  };
}

function mapArtist(value: unknown) {
  if (!isRecord(value) || typeof value.name !== "string") return null;
  const images = Array.isArray(value.images) ? value.images : [];
  const image = images.find((candidate) =>
    isRecord(candidate) && safeSpotifyUrl(candidate.url),
  );
  return {
    name: value.name,
    image: isRecord(image) ? safeSpotifyUrl(image.url) : null,
    url: itemUrl(value),
  };
}

function itemsFrom(value: unknown) {
  return isRecord(value) && Array.isArray(value.items) ? value.items : [];
}

export async function onRequestGet({ request, env }: SpotifyContext): Promise<Response> {
  const url = new URL(request.url);
  const range = url.searchParams.get("time_range") ?? "medium_term";
  if (!isSpotifyRange(range)) {
    return jsonResponse({ error: "Choose short_term, medium_term, or long_term." }, 400);
  }
  if (!configured(env)) {
    return jsonResponse({ connected: false, message: "Spotify is not configured yet." });
  }

  const cacheStorage = globalThis.caches as CacheStorage & { default?: Cache };
  const cache = cacheStorage.default;
  const cacheUrl = new URL("/api/spotify", url.origin);
  cacheUrl.searchParams.set("time_range", range);
  const cacheKey = new Request(cacheUrl.toString());
  if (cache) {
    const cachedResponse = await cache.match(cacheKey);
    if (cachedResponse) return cachedResponse;
  }

  try {
    const accessToken = await getSpotifyAccessToken(env);
    if (!accessToken) {
      return jsonResponse({ connected: false, message: "Connect Spotify from the owner portal." });
    }

    const [currentlyPlaying, tracksResponse, artistsResponse] = await Promise.all([
      spotifyGet("https://api.spotify.com/v1/me/player/currently-playing?additional_types=track", accessToken),
      spotifyGet(`https://api.spotify.com/v1/me/top/tracks?limit=5&time_range=${range}`, accessToken),
      spotifyGet(`https://api.spotify.com/v1/me/top/artists?limit=5&time_range=${range}`, accessToken),
    ]);

    const playingItem = isRecord(currentlyPlaying) ? currentlyPlaying.item : null;
    const currentTrack = mapTrack(playingItem);
    const payload = {
      connected: true,
      isPlaying: isRecord(currentlyPlaying) && currentlyPlaying.is_playing === true,
      currentTrack,
      topTracks: itemsFrom(tracksResponse).map(mapTrack).filter((track) => track !== null),
      topArtists: itemsFrom(artistsResponse).map(mapArtist).filter((artist) => artist !== null),
      timeRange: range,
      updatedAt: Date.now(),
    };
    const response = jsonResponse(payload, 200, "public, max-age=20, s-maxage=25, stale-while-revalidate=30");
    if (cache) await cache.put(cacheKey, response.clone());
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Spotify data could not be loaded.";
    return jsonResponse({ error: message }, 502);
  }
}

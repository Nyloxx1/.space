import { normalizeUsername, jsonResponse, type AppEnvironment } from "../../lib/shared";

interface Context { request: Request; env: AppEnvironment; }

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  const username = normalizeUsername(new URL(request.url).searchParams.get("username"));
  if (!username || !env.DB) return jsonResponse({ error: "Profile not found." }, 404);
  try {
    const row = await env.DB.prepare(
      "SELECT profile_json, is_public FROM user_profiles WHERE username = ? COLLATE NOCASE",
    ).bind(username).first<{ profile_json: string; is_public: number }>();
    if (!row || row.is_public !== 1) return jsonResponse({ error: "Profile not found." }, 404);
    return jsonResponse({ source: "database", profile: JSON.parse(row.profile_json) }, 200, "public, max-age=30, s-maxage=60");
  } catch {
    return jsonResponse({ error: "Profile storage is unavailable." }, 503);
  }
}

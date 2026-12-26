import { jsonResponse } from "../../lib/shared";

interface Context { request: Request; env: { DB?: { prepare(query: string): { bind(...values: (string | number)[]): { all<T>(): Promise<{ results?: T[] }> } } } }; }

interface DirectoryRow {
  username: string;
  display_name: string;
  profile_json: string;
}

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: "Profile directory is unavailable." }, 503);

  const query = new URL(request.url).searchParams.get("q")?.trim().slice(0, 48) ?? "";
  const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;

  try {
    const result = await env.DB.prepare(
      `SELECT p.username, u.display_name, p.profile_json
       FROM user_profiles p
       INNER JOIN users u ON u.id = p.user_id
       WHERE p.is_public = 1
         AND (? = '' OR p.username LIKE ? ESCAPE '\\' COLLATE NOCASE OR u.display_name LIKE ? ESCAPE '\\' COLLATE NOCASE)
       ORDER BY u.created_at DESC
       LIMIT 50`,
    ).bind(query, pattern, pattern).all<DirectoryRow>();

    const profiles = (result.results ?? []).flatMap((row) => {
      try {
        const profile: unknown = JSON.parse(row.profile_json);
        if (typeof profile !== "object" || profile === null || Array.isArray(profile)) return [];
        const data = profile as Record<string, unknown>;
        const biography = typeof data.biography === "string" ? data.biography.trim().slice(0, 180) : "";
        const profileImage = typeof data.profileImage === "string" ? data.profileImage.trim().slice(0, 500) : "";
        const accentColor = typeof data.accentColor === "string" && /^#[0-9a-fA-F]{6}$/.test(data.accentColor)
          ? data.accentColor
          : "#a99af7";
        return [{
          username: row.username,
          displayName: row.display_name || row.username,
          biography,
          profileImage,
          accentColor,
        }];
      } catch {
        return [];
      }
    });

    return jsonResponse({ profiles }, 200, "public, max-age=15, s-maxage=30");
  } catch {
    return jsonResponse({ error: "Could not load the profile directory." }, 503);
  }
}

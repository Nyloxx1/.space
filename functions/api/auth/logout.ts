import { ACCOUNT_COOKIE, getAccountUser, type AccountContext } from "../../lib/accounts";
import { isSameOrigin, jsonResponse, readCookie, sha256Hex } from "../../lib/shared";

export async function onRequestPost({ request, env }: AccountContext): Promise<Response> {
  if (!isSameOrigin(request)) return jsonResponse({ error: "Forbidden." }, 403);
  if (env.DB) {
    const token = readCookie(request, ACCOUNT_COOKIE);
    if (token) {
      const user = await getAccountUser(request, env.DB);
      if (user) await env.DB.prepare("DELETE FROM user_sessions WHERE token_hash = ?").bind(await sha256Hex(token)).run();
    }
  }
  const response = jsonResponse({ loggedOut: true });
  response.headers.set("Set-Cookie", `${ACCOUNT_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
  return response;
}

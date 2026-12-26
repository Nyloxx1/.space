import { getAccountUser } from "../../../lib/accounts";
import { isSameOrigin, jsonResponse } from "../../../lib/shared";
import type { D1Database } from "../../../lib/shared";

interface Context { request: Request; env: {DB?:D1Database}; }

export async function onRequestPost({request,env}:Context): Promise<Response> {
  if(!isSameOrigin(request)) return jsonResponse({error:"Forbidden."},403);
  const user=await getAccountUser(request,env.DB);
  if(!user || !env.DB) return jsonResponse({error:"Sign in required."},401);
  await env.DB.prepare("DELETE FROM user_spotify_tokens WHERE user_id = ?").bind(user.id).run();
  return jsonResponse({disconnected:true});
}

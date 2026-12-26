import { getAccountUser } from "../../../lib/accounts";
import type { D1Database } from "../../../lib/shared";
import { jsonResponse } from "../../../lib/shared";

interface Context { request: Request; env: {DB?:D1Database;SPOTIFY_CLIENT_ID?:string;SPOTIFY_CLIENT_SECRET?:string}; }

export async function onRequestGet({request,env}:Context): Promise<Response> {
  const user=await getAccountUser(request,env.DB);
  if(!user || !env.DB) return jsonResponse({error:"Sign in required."},401);
  const row=await env.DB.prepare("SELECT refresh_token FROM user_spotify_tokens WHERE user_id = ?").bind(user.id).first<{refresh_token:string}>();
  return jsonResponse({configured:Boolean(env.SPOTIFY_CLIENT_ID&&env.SPOTIFY_CLIENT_SECRET),connected:Boolean(row?.refresh_token)});
}

import { getAccountUser } from "../../../lib/accounts";
import { readCookie } from "../../../lib/shared";
import { exchangeAuthorizationCode } from "../../../spotify/shared";
import { saveUserSpotifyTokens, userSpotifyRedirectUri, type UserSpotifyEnvironment } from "../../../lib/user-spotify";

interface Context { request: Request; env: UserSpotifyEnvironment; }

function resultPage(title:string,message:string,ok:boolean) {
  const safeTitle=title.replace(/[&<>"]/g,"");
  const safeMessage=message.replace(/[&<>"]/g,"");
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle} · YourSpace</title><style>body{display:grid;min-height:100vh;margin:0;padding:24px;place-items:center;background:#111114;color:#eeeaf5;font:15px/1.6 system-ui}main{max-width:460px;padding:32px;border:1px solid #ffffff22;border-radius:18px;background:#1b1a21}p{color:#aaa4b5}a{color:#c9baff}</style><main><h1>${safeTitle}</h1><p>${safeMessage}</p><a href="/account">Return to your dashboard</a></main></html>`,{status:ok?200:400,headers:{"Cache-Control":"no-store","Content-Type":"text/html; charset=utf-8","Referrer-Policy":"no-referrer","Set-Cookie":"__Host-ys-spotify-state=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax","X-Content-Type-Options":"nosniff"}});
}

export async function onRequestGet({request,env}:Context): Promise<Response> {
  const url=new URL(request.url);
  const state=url.searchParams.get("state")||"";
  const saved=readCookie(request,"__Host-ys-spotify-state")||"";
  const split=saved.lastIndexOf(".");
  const expectedState=split>0?saved.slice(0,split):"";
  const expectedUserId=split>0?saved.slice(split+1):"";
  const user=await getAccountUser(request,env.DB);
  if(!state || state!==expectedState || !user || user.id!==expectedUserId) return resultPage("Spotify connection not verified","Please return to your dashboard and start the connection again.",false);
  if(url.searchParams.has("error")) return resultPage("Spotify was not connected","You can try again from your dashboard.",false);
  const code=url.searchParams.get("code");
  if(!code || !env.DB || !env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) return resultPage("Spotify is unavailable","The Spotify connection could not be completed.",false);
  try {
    const tokens=await exchangeAuthorizationCode({DB:env.DB,SPOTIFY_CLIENT_ID:env.SPOTIFY_CLIENT_ID,SPOTIFY_CLIENT_SECRET:env.SPOTIFY_CLIENT_SECRET},code,userSpotifyRedirectUri(env,request));
    await saveUserSpotifyTokens(env.DB,user.id,tokens);
    return resultPage("Spotify connected","Your listening data is now linked to your YourSpace account.",true);
  } catch {
    return resultPage("Spotify connection failed","Check the Spotify redirect URI and try again.",false);
  }
}

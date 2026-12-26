import { getAccountUser } from "../../../lib/accounts";
import { encodeBase64Url } from "../../../lib/shared";
import { userSpotifyRedirectUri, type UserSpotifyEnvironment } from "../../../lib/user-spotify";

interface Context { request: Request; env: UserSpotifyEnvironment; }

export async function onRequestGet({request,env}:Context): Promise<Response> {
  const user=await getAccountUser(request,env.DB);
  if(!user) return new Response("Sign in required.",{status:401});
  if(!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET || !env.DB) return new Response("Spotify is not configured.",{status:503});
  const state=encodeBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const redirectUri=userSpotifyRedirectUri(env,request);
  const authorize=new URL("https://accounts.spotify.com/authorize");
  authorize.search=new URLSearchParams({client_id:env.SPOTIFY_CLIENT_ID,response_type:"code",redirect_uri:redirectUri,scope:"user-read-currently-playing user-top-read",state}).toString();
  return new Response(null,{status:302,headers:{"Cache-Control":"no-store","Location":authorize.toString(),"Set-Cookie":`__Host-ys-spotify-state=${state}.${user.id}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`}});
}

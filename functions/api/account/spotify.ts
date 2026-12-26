import { jsonResponse, type D1Database } from "../../lib/shared";
import { getUserSpotifyAccessToken, type UserSpotifyEnvironment } from "../../lib/user-spotify";

interface Context { request: Request; env: UserSpotifyEnvironment; }

function record(value:unknown): value is Record<string,unknown> { return typeof value==="object"&&value!==null&&!Array.isArray(value); }
function safeUrl(value:unknown):string|null { if(typeof value!=="string")return null;try{return new URL(value).protocol==="https:"?value:null;}catch{return null;} }
function spotifyUrl(item:Record<string,unknown>) { return record(item.external_urls)?safeUrl(item.external_urls.spotify):null; }
function track(item:unknown) {
  if(!record(item)||typeof item.name!=="string"||item.type!=="track")return null;
  const artists=Array.isArray(item.artists)?item.artists.filter(record).map(a=>typeof a.name==="string"?a.name:"").filter(Boolean).join(", "):"";
  const album=record(item.album)&&Array.isArray(item.album.images)?item.album.images.find((x)=>record(x)&&safeUrl(x.url)):null;
  return {title:item.name,artist:artists,image:record(album)?safeUrl(album.url):null,url:spotifyUrl(item)};
}
function artist(item:unknown) {
  if(!record(item)||typeof item.name!=="string")return null;
  const images=Array.isArray(item.images)?item.images.find(x=>record(x)&&safeUrl(x.url)):null;
  return {name:item.name,image:record(images)?safeUrl(images.url):null,url:spotifyUrl(item)};
}
async function get(url:string,token:string) {
  const response=await fetch(url,{headers:{Authorization:"Bearer "+token}});
  if(response.status===204)return null;
  if(!response.ok)throw new Error("Spotify data is temporarily unavailable.");
  return response.json() as Promise<unknown>;
}

export async function onRequestGet({request,env}:Context):Promise<Response> {
  const url=new URL(request.url);
  const username=(url.searchParams.get("username")||"").trim().toLowerCase();
  const range=url.searchParams.get("time_range")||"medium_term";
  if(!/^[a-z0-9._-]{3,32}$/.test(username))return jsonResponse({connected:false});
  if(!["short_term","medium_term","long_term"].includes(range))return jsonResponse({error:"Invalid Spotify time range."},400);
  if(!env.DB)return jsonResponse({connected:false});
  try {
    const owner=await env.DB.prepare("SELECT user_id FROM user_profiles WHERE username = ? COLLATE NOCASE AND is_public = 1").bind(username).first<{user_id:string}>();
    if(!owner)return jsonResponse({connected:false});
    const token=await getUserSpotifyAccessToken(env,owner.user_id);
    if(!token)return jsonResponse({connected:false});
    const [playing,topTracks,topArtists]=await Promise.all([
      get("https://api.spotify.com/v1/me/player/currently-playing?additional_types=track",token),
      get("https://api.spotify.com/v1/me/top/tracks?limit=5&time_range="+range,token),
      get("https://api.spotify.com/v1/me/top/artists?limit=5&time_range="+range,token)
    ]);
    const current=record(playing)?track(playing.item):null;
    return jsonResponse({
      connected:true,
      isPlaying:record(playing)&&playing.is_playing===true,
      currentTrack:current,
      topTracks:record(topTracks)&&Array.isArray(topTracks.items)?topTracks.items.map(track).filter(Boolean):[],
      topArtists:record(topArtists)&&Array.isArray(topArtists.items)?topArtists.items.map(artist).filter(Boolean):[],
      timeRange:range,
      updatedAt:Date.now()
    },200,"public, max-age=20, s-maxage=25, stale-while-revalidate=30");
  } catch {
    return jsonResponse({error:"Spotify data could not be loaded."},502);
  }
}

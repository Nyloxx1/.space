import { useEffect, useState } from "react";
import "./account.css";

type AccountUser = { username: string; displayName: string };
type Profile = Record<string, unknown>;

export default function AccountPortal() {
  const [mode, setMode] = useState<"login" | "register">("register");
  const [user, setUser] = useState<AccountUser | null>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [profileText, setProfileText] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [analytics, setAnalytics] = useState<{totalVisits:number;uniqueVisitors:number} | null>(null);
  const [isPublic, setIsPublic] = useState(true);
  const [showVisitorCounter, setShowVisitorCounter] = useState(true);
  const [spotify, setSpotify] = useState<{configured:boolean;connected:boolean}>({configured:false,connected:false});

  async function request(url: string, options?: RequestInit) {
    const response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", ...(options?.headers ?? {}) } });
    const result = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Something went wrong.");
    return result;
  }

  async function loadSession() {
    try {
      const session = await request("/api/auth/session");
      if (session.authenticated && typeof session.user === "object" && session.user) {
        const account = session.user as AccountUser;
        setUser(account);
        const result = await request("/api/account/profile");
        setProfileText(JSON.stringify(result.profile, null, 2));
        setIsPublic(result.isPublic !== false);
        setShowVisitorCounter(result.showVisitorCounter !== false);
        const stats = await request("/api/account/visitors");
        setAnalytics({ totalVisits: Number(stats.totalVisits ?? 0), uniqueVisitors: Number(stats.uniqueVisitors ?? 0) });
        const spotifyStatus = await request("/api/account/spotify/status");
        setSpotify({ configured: Boolean(spotifyStatus.configured), connected: Boolean(spotifyStatus.connected) });
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load account."); }
  }

  useEffect(() => { void loadSession(); }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const result = await request(endpoint, { method: "POST", body: JSON.stringify({ username, displayName, password }) });
      if (result.user && typeof result.user === "object") {
        const account = result.user as AccountUser;
        setUser(account);
        const profile = await request("/api/account/profile");
        setProfileText(JSON.stringify(profile.profile, null, 2));
        setIsPublic(profile.isPublic !== false);
        setShowVisitorCounter(profile.showVisitorCounter !== false);
        const stats = await request("/api/account/visitors");
        setAnalytics({ totalVisits: Number(stats.totalVisits ?? 0), uniqueVisitors: Number(stats.uniqueVisitors ?? 0) });
        const spotifyStatus = await request("/api/account/spotify/status");
        setSpotify({ configured: Boolean(spotifyStatus.configured), connected: Boolean(spotifyStatus.connected) });
      }
      setPassword("");
      setMessage(mode === "register" ? "Your account is ready. Welcome to YourSpace!" : "Signed in successfully.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not sign in."); }
    finally { setBusy(false); }
  }

  async function saveProfile() {
    setBusy(true); setMessage("");
    try {
      const profile = JSON.parse(profileText) as Profile;
      await request("/api/account/profile", { method: "POST", body: JSON.stringify({ profile, isPublic, showVisitorCounter }) });
      setMessage("Profile saved. Your public page has been updated.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save profile."); }
    finally { setBusy(false); }
  }

  async function disconnectSpotify() {
    await request("/api/account/spotify/disconnect", { method: "POST", body: "{}" });
    setSpotify(current => ({ ...current, connected: false }));
    setMessage("Spotify disconnected from this account.");
  }

  async function logout() {
    await request("/api/auth/logout", { method: "POST", body: "{}" });
    setUser(null); setProfileText(""); setAnalytics(null); setSpotify({configured:false,connected:false}); setMessage("Signed out.");
  }

  return <main className="account-page">
    <header><a href="/" className="account-brand">yourspace<span>.</span></a><a href="/">Back to site ↗</a></header>
    <section className="account-card">
      {!user ? <>
        <p className="account-eyebrow">YOUR OWN LITTLE CORNER</p>
        <h1>{mode === "register" ? "Create your space." : "Welcome back."}</h1>
        <p className="account-muted">One account. One personal page. Yours to make your own.</p>
        <form onSubmit={submit}>
          <label>Username<input value={username} onChange={e => setUsername(e.target.value)} minLength={3} maxLength={32} pattern="[A-Za-z0-9._-]+" autoComplete="username" required /></label>
          {mode === "register" && <label>Display name<input value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={64} required /></label>}
          <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={mode === "register" ? 12 : 1} maxLength={128} autoComplete={mode === "register" ? "new-password" : "current-password"} required /></label>
          <button disabled={busy}>{busy ? "Please wait…" : mode === "register" ? "Create account" : "Sign in"}</button>
        </form>
        <button className="account-switch" onClick={() => setMode(mode === "register" ? "login" : "register")}>{mode === "register" ? "Already have an account? Sign in" : "New here? Create an account"}</button>
      </> : <>
        <p className="account-eyebrow">YOUR DASHBOARD</p>
        <h1>Hey, {user.displayName}.</h1>
        <p className="account-muted">Your public page: <a href={`/${user.username}`}>{window.location.origin}/{user.username} ↗</a></p>
        <div className="account-stats"><span><b>{analytics?.totalVisits ?? "—"}</b><small>Profile visits</small></span><span><b>{analytics?.uniqueVisitors ?? "—"}</b><small>Unique visitors</small></span></div>
        <section className="account-spotify"><div><b>Spotify</b><small>{spotify.connected ? "Connected to this account" : spotify.configured ? "Not connected" : "Spotify integration needs configuration"}</small></div>{spotify.configured && (spotify.connected ? <button className="account-secondary" onClick={() => void disconnectSpotify()}>Disconnect</button> : <a className="account-spotify-link" href="/api/account/spotify/connect">Connect Spotify</a>)}</section>
        <div className="account-preferences">
          <label className="account-toggle"><input type="checkbox" checked={isPublic} onChange={e => setIsPublic(e.target.checked)} /> Public profile</label>
          <label className="account-toggle"><input type="checkbox" checked={showVisitorCounter} onChange={e => setShowVisitorCounter(e.target.checked)} /> Show visitor counter</label>
        </div>
        <label className="profile-json-label">Edit your profile data
          <textarea className="profile-json" spellCheck={false} value={profileText} onChange={e => setProfileText(e.target.value)} />
        </label>
        <p className="account-muted">This editor uses your profile's JSON structure. Keep the username field unchanged.</p>
        <div className="account-actions"><button disabled={busy} onClick={() => void saveProfile()}>{busy ? "Saving…" : "Save profile"}</button><button className="account-secondary" onClick={() => void logout()}>Sign out</button></div>
      </>}
      {message && <p className="account-message" role="status">{message}</p>}
    </section>
    <footer>YourSpace · a little corner of the internet</footer>
  </main>;
}

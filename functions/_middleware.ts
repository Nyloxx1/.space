import {
  OWNER_COOKIE_NAME,
  constantTimeEqual,
  escapeHtml,
  getEffectiveProfileSettings,
  hasValidOwnerSession,
  isProfileSlugPath,
  isSameOrigin,
  loadPublishedProfile,
  signOwnerSession,
  type AppEnvironment,
} from "./lib/shared";

interface PagesMiddlewareContext {
  request: Request;
  env: AppEnvironment;
  next: () => Promise<Response>;
}

const sessionLifetimeSeconds = 8 * 60 * 60;
const encoder = new TextEncoder();

function responseHeaders(contentType = "text/html; charset=utf-8") {
  return new Headers({
    "Cache-Control": "no-store, private",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    "Content-Type": contentType,
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "X-Robots-Tag": "noindex, nofollow",
  });
}

function loginPage(message: string, status: number) {
  const body = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="dark">
    <title>Owner sign in · YourSpace</title>
    <style>
      :root { color-scheme: dark; font-family: "Segoe UI", sans-serif; background: #111114; color: #e9e7ef; }
      * { box-sizing: border-box; }
      body { display: grid; min-height: 100vh; margin: 0; padding: 24px; place-items: center; background: radial-gradient(ellipse at 50% 0%, #272235, #111114 62%); }
      main { width: min(100%, 390px); border: 1px solid #ffffff1a; border-radius: 16px; padding: 28px; background: #18181deF; box-shadow: 0 24px 70px #0006; }
      .mark { color: #c9baff; font-size: 13px; letter-spacing: .12em; text-transform: uppercase; }
      h1 { margin: 21px 0 8px; font-size: 27px; font-weight: 550; letter-spacing: -.04em; }
      p { color: #a4a0ad; font-size: 13px; line-height: 1.65; }
      label { display: block; margin: 22px 0 7px; color: #c4c0cb; font-size: 12px; }
      input { width: 100%; min-height: 44px; border: 1px solid #ffffff27; border-radius: 8px; padding: 0 12px; background: #101014; color: #f0edf5; font: inherit; }
      input:focus-visible, button:focus-visible, a:focus-visible { outline: 2px solid #a99af7; outline-offset: 3px; }
      button { width: 100%; min-height: 43px; margin-top: 12px; border: 1px solid #c6b7ff3d; border-radius: 8px; background: #a99af726; color: #eee9ff; font: inherit; font-size: 12px; cursor: pointer; }
      button:hover { background: #a99af73d; }
      .error { min-height: 20px; color: #efa0a0; }
      .home { display: inline-block; margin-top: 17px; color: #aaa4b5; font-size: 11px; text-decoration: none; }
      .home:hover { color: #d6ccff; }
    </style>
  </head>
  <body>
    <main>
      <span class="mark">yourspace · owner</span>
      <h1>Private corner</h1>
      <p>Enter the owner password to open the profile editor.</p>
      <form method="post" action="/owner">
        <label for="password">Owner password</label>
        <input id="password" name="password" type="password" autocomplete="current-password" minlength="16" maxlength="1024" required autofocus>
        <button type="submit">Unlock owner portal</button>
      </form>
      <p class="error" role="alert">${escapeHtml(message)}</p>
      <a class="home" href="/">← Back to the public site</a>
    </main>
  </body>
</html>`;
  return new Response(body, { status, headers: responseHeaders() });
}

async function passwordMatches(candidate: string, expected: string) {
  const [candidateHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(candidate)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  return constantTimeEqual(new Uint8Array(candidateHash), new Uint8Array(expectedHash));
}

function redirectToOwner(cookie: string) {
  const headers = responseHeaders("text/plain; charset=utf-8");
  headers.set("Location", "/owner");
  headers.set("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

async function handleLogin(request: Request, environment: AppEnvironment) {
  if (!isSameOrigin(request)) {
    return new Response("Forbidden", { status: 403, headers: responseHeaders("text/plain; charset=utf-8") });
  }
  if (!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded")) {
    return new Response("Unsupported media type", { status: 415, headers: responseHeaders("text/plain; charset=utf-8") });
  }
  const contentLength = Number(request.headers.get("Content-Length") ?? 0);
  if (contentLength > 4096) {
    return new Response("Request too large", { status: 413, headers: responseHeaders("text/plain; charset=utf-8") });
  }

  const body = await request.text();
  if (body.length > 4096) {
    return new Response("Request too large", { status: 413, headers: responseHeaders("text/plain; charset=utf-8") });
  }
  const password = new URLSearchParams(body).get("password") ?? "";
  if (!await passwordMatches(password, environment.OWNER_PASSWORD!)) {
    return loginPage("That password did not match. Try again.", 401);
  }

  const expiresAt = Math.floor(Date.now() / 1000) + sessionLifetimeSeconds;
  const signature = await signOwnerSession(expiresAt, environment.OWNER_SESSION_SECRET!);
  const cookie = `${OWNER_COOKIE_NAME}=${expiresAt}.${signature}; Path=/; Max-Age=${sessionLifetimeSeconds}; HttpOnly; Secure; SameSite=Strict`;
  return redirectToOwner(cookie);
}

function buildMetaTags(meta: {
  title: string;
  description: string;
  url: string;
  image: string;
  imageAlt: string;
  themeColor: string;
  type: "profile" | "website";
  username?: string;
}): string {
  const lines = [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="theme-color" content="${escapeHtml(meta.themeColor)}" />`,
    `<meta property="og:site_name" content="YourSpace" />`,
    `<meta property="og:type" content="${meta.type}" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.url)}" />`,
    `<meta property="og:image" content="${escapeHtml(meta.image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:type" content="image/svg+xml" />`,
    `<meta property="og:image:alt" content="${escapeHtml(meta.imageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(meta.image)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(meta.imageAlt)}" />`,
  ];
  if (meta.type === "profile" && meta.username) {
    lines.push(`<meta property="profile:username" content="${escapeHtml(meta.username)}" />`);
  }
  return lines.join("\n    ");
}

function injectMetaIntoHtml(html: string, metaBlock: string): string {
  // Remove existing title, description, theme-color, og:*, twitter:*, profile:* tags to avoid duplicates
  const cleaned = html
    .replace(/<title>[\s\S]*?<\/title>\s*/gi, "")
    .replace(/<meta\s+(?:name|property)="(?:description|theme-color|og:[^"]+|twitter:[^"]+|profile:[^"]+)"[^>]*\/?>\s*/gi, "");
  return cleaned.replace(/<\/head>/i, `    ${metaBlock}\n  </head>`);
}

async function handleProfileHtml(context: PagesMiddlewareContext, slug: string): Promise<Response> {
  const url = new URL(context.request.url);
  let profile = await loadPublishedProfile(context.env.ASSETS, context.request.url, context.env.DB);
  let settings = await getEffectiveProfileSettings(context.env.DB, profile);

  const isRoot = slug === "";
  if (!isRoot && slug !== profile.username && context.env.DB) {
    try {
      const row = await context.env.DB.prepare(
        "SELECT profile_json, is_public, show_visitor_counter FROM user_profiles WHERE username = ? COLLATE NOCASE",
      ).bind(slug).first<{ profile_json: string; is_public: number; show_visitor_counter: number }>();
      if (row?.profile_json) {
        const candidate = JSON.parse(row.profile_json) as typeof profile;
        profile = {
          username: slug,
          displayName: typeof candidate.displayName === "string" ? candidate.displayName : slug,
          biography: typeof candidate.biography === "string" ? candidate.biography : "",
          profileImage: typeof candidate.profileImage === "string" ? candidate.profileImage : "/images/avatar.svg",
          accentColor: typeof candidate.accentColor === "string" ? candidate.accentColor : "#a99af7",
          isPublic: row.is_public === 1,
          showVisitorCounter: row.show_visitor_counter === 1,
        };
        settings = { isPublic: row.is_public === 1, showVisitorCounter: row.show_visitor_counter === 1 };
      }
    } catch {
      // Unknown or not-yet-migrated username remains a not-found profile route.
    }
  }
  const isOwnerMatch = isRoot || slug === profile.username;
  const isPrivate = !settings.isPublic;

  const assetResponse = await context.env.ASSETS.fetch(new URL("/", context.request.url));
  if (!assetResponse.ok) {
    return context.next();
  }

  const contentType = assetResponse.headers.get("Content-Type") ?? "";
  if (!contentType.includes("text/html")) {
    return assetResponse;
  }

  const canonicalPath = isOwnerMatch ? (isRoot ? "/" : `/${profile.username}`) : `/${slug}`;
  const canonicalUrl = `${url.origin}${canonicalPath}`;

  let metaBlock: string;
  if (!isOwnerMatch) {
    metaBlock = buildMetaTags({
      title: `YourSpace — personal corner`,
      description: `This YourSpace profile could not be found.`,
      url: canonicalUrl,
      image: `${url.origin}/og-image?fallback=1`,
      imageAlt: "YourSpace preview card",
      themeColor: "#111114",
      type: "website",
    });
  } else if (isPrivate) {
    metaBlock = buildMetaTags({
      title: `Private profile · YourSpace`,
      description: `This YourSpace profile is private.`,
      url: canonicalUrl,
      image: `${url.origin}/og-image?private=1`,
      imageAlt: "Private profile on YourSpace",
      themeColor: "#111114",
      type: "website",
    });
  } else {
    const title = `${profile.displayName} (@${profile.username}) · YourSpace`;
    const description = profile.biography || `Check out ${profile.displayName}'s corner on YourSpace.`;
    const imageUrl = `${url.origin}/og-image/${encodeURIComponent(profile.username)}`;
    metaBlock = buildMetaTags({
      title,
      description,
      url: canonicalUrl,
      image: imageUrl,
      imageAlt: `${profile.displayName} (@${profile.username}) on YourSpace`,
      themeColor: profile.accentColor,
      type: "profile",
      username: profile.username,
    });
  }

  const html = await assetResponse.text();
  const injected = injectMetaIntoHtml(html, metaBlock);
  const headers = new Headers(assetResponse.headers);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", isPrivate ? "private, no-store" : "public, max-age=60, s-maxage=300");
  headers.set("X-Content-Type-Options", "nosniff");
  if (isPrivate || !isOwnerMatch) {
    headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  headers.delete("Content-Length");

  return new Response(injected, {
    status: assetResponse.status,
    headers,
  });
}

export async function onRequest(context: PagesMiddlewareContext): Promise<Response> {
  const { pathname } = new URL(context.request.url);

  // Server-side Open Graph & Twitter/X meta injection for public profile pages
  if (context.request.method === "GET" || context.request.method === "HEAD") {
    const slug = isProfileSlugPath(pathname);
    if (slug !== null) {
      return handleProfileHtml(context, slug);
    }
  }

  // Owner route protection
  if (pathname !== "/owner" && pathname !== "/owner/" && !pathname.startsWith("/owner/")) {
    return context.next();
  }

  const password = context.env.OWNER_PASSWORD;
  const sessionSecret = context.env.OWNER_SESSION_SECRET;
  if (!password || password.length < 16 || !sessionSecret || encoder.encode(sessionSecret).length < 32) {
    return loginPage("Owner access is not configured. Contact the site owner.", 503);
  }

  if (pathname === "/owner/logout" && context.request.method === "POST") {
    if (!isSameOrigin(context.request)) {
      return new Response("Forbidden", { status: 403, headers: responseHeaders("text/plain; charset=utf-8") });
    }
    const cookie = `${OWNER_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
    return redirectToOwner(cookie);
  }

  if (context.request.method === "POST" && (pathname === "/owner" || pathname === "/owner/")) {
    return handleLogin(context.request, context.env);
  }

  if (
    pathname.startsWith("/owner/spotify/") ||
    pathname === "/owner/analytics" ||
    pathname.startsWith("/owner/analytics/") ||
    pathname === "/owner/profile" ||
    pathname.startsWith("/owner/profile/")
  ) {
    if (context.request.method !== "GET" && context.request.method !== "POST") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { ...Object.fromEntries(responseHeaders("text/plain; charset=utf-8")), Allow: "GET, POST" },
      });
    }
    if (context.request.method === "POST" && !isSameOrigin(context.request)) {
      return new Response("Forbidden", { status: 403, headers: responseHeaders("text/plain; charset=utf-8") });
    }
    if (await hasValidOwnerSession(context.request, sessionSecret)) {
      return context.next();
    }
    return (pathname.startsWith("/owner/analytics") || pathname.startsWith("/owner/profile"))
      ? new Response(JSON.stringify({ error: "Owner authentication required." }), {
          status: 401,
          headers: responseHeaders("application/json; charset=utf-8"),
        })
      : loginPage("", 401);
  }

  if (context.request.method !== "GET") {
    return new Response("Method not allowed", {
      status: 405,
      headers: { ...Object.fromEntries(responseHeaders("text/plain; charset=utf-8")), Allow: "GET, POST" },
    });
  }

  if (await hasValidOwnerSession(context.request, sessionSecret)) {
    if (pathname !== "/owner" && pathname !== "/owner/") {
      return new Response("Not found", { status: 404, headers: responseHeaders("text/plain; charset=utf-8") });
    }
    return context.env.ASSETS.fetch(new URL("/owner", context.request.url));
  }
  return loginPage("", 401);
}

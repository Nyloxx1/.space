interface OwnerAuthEnvironment {
  OWNER_PASSWORD?: string;
  OWNER_SESSION_SECRET?: string;
  ASSETS: {
    fetch(input: Request | string | URL, init?: RequestInit): Promise<Response>;
  };
}

interface PagesMiddlewareContext {
  request: Request;
  env: OwnerAuthEnvironment;
  next: () => Promise<Response>;
}

const cookieName = "__Host-alex-owner";
const sessionLifetimeSeconds = 8 * 60 * 60;
const encoder = new TextEncoder();

function responseHeaders(contentType = "text/html; charset=utf-8") {
  return new Headers({
    "Cache-Control": "no-store, private",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    "Content-Type": contentType,
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  });
}

function loginPage(message: string, status: number) {
  const body = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="dark">
    <title>Owner sign in · Alex</title>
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
      <span class="mark">alex.space · owner</span>
      <h1>Private corner</h1>
      <p>Enter the owner password to open the profile editor.</p>
      <form method="post" action="/owner">
        <label for="password">Owner password</label>
        <input id="password" name="password" type="password" autocomplete="current-password" minlength="16" maxlength="1024" required autofocus>
        <button type="submit">Unlock owner portal</button>
      </form>
      <p class="error" role="alert">${message}</p>
      <a class="home" href="/">← Back to the public site</a>
    </main>
  </body>
</html>`;
  return new Response(body, { status, headers: responseHeaders() });
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array) {
  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index++) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}

async function passwordMatches(candidate: string, expected: string) {
  const [candidateHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(candidate)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  return constantTimeEqual(new Uint8Array(candidateHash), new Uint8Array(expectedHash));
}

function encodeBase64Url(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signSession(expiresAt: number, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(String(expiresAt)));
  return encodeBase64Url(new Uint8Array(signature));
}

function readSessionCookie(request: Request) {
  const cookieHeader = request.headers.get("Cookie");
  const prefix = `${cookieName}=`;
  return cookieHeader
    ?.split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(prefix))
    ?.slice(prefix.length);
}

async function hasValidSession(request: Request, secret: string) {
  const token = readSessionCookie(request);
  if (!token) return false;
  const separator = token.indexOf(".");
  if (separator < 1) return false;

  const expiresAt = Number(token.slice(0, separator));
  const suppliedSignature = token.slice(separator + 1);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) return false;

  const expectedSignature = await signSession(expiresAt, secret);
  return constantTimeEqual(encoder.encode(suppliedSignature), encoder.encode(expectedSignature));
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  if (origin === null || origin === new URL(request.url).origin) return true;
  return origin === "null" &&
    request.headers.get("Sec-Fetch-Site") === "same-origin" &&
    request.headers.get("Sec-Fetch-Mode") === "navigate";
}

function redirectToOwner(cookie: string) {
  const headers = responseHeaders("text/plain; charset=utf-8");
  headers.set("Location", "/owner");
  headers.set("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

async function handleLogin(request: Request, environment: OwnerAuthEnvironment) {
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
  const signature = await signSession(expiresAt, environment.OWNER_SESSION_SECRET!);
  const cookie = `${cookieName}=${expiresAt}.${signature}; Path=/; Max-Age=${sessionLifetimeSeconds}; HttpOnly; Secure; SameSite=Strict`;
  return redirectToOwner(cookie);
}

export async function onRequest(context: PagesMiddlewareContext): Promise<Response> {
  const { pathname } = new URL(context.request.url);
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
    const cookie = `${cookieName}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
    return redirectToOwner(cookie);
  }

  if (context.request.method === "POST" && (pathname === "/owner" || pathname === "/owner/")) {
    return handleLogin(context.request, context.env);
  }

  if (pathname.startsWith("/owner/spotify/")) {
    if (context.request.method !== "GET" && context.request.method !== "POST") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { ...Object.fromEntries(responseHeaders("text/plain; charset=utf-8")), Allow: "GET, POST" },
      });
    }
    if (context.request.method === "POST" && !isSameOrigin(context.request)) {
      return new Response("Forbidden", { status: 403, headers: responseHeaders("text/plain; charset=utf-8") });
    }
    if (await hasValidSession(context.request, sessionSecret)) {
      return context.next();
    }
    return loginPage("", 401);
  }

  if (context.request.method !== "GET") {
    return new Response("Method not allowed", {
      status: 405,
      headers: { ...Object.fromEntries(responseHeaders("text/plain; charset=utf-8")), Allow: "GET, POST" },
    });
  }

  if (await hasValidSession(context.request, sessionSecret)) {
    if (pathname !== "/owner" && pathname !== "/owner/") {
      return new Response("Not found", { status: 404, headers: responseHeaders("text/plain; charset=utf-8") });
    }
    return context.env.ASSETS.fetch(new URL("/owner", context.request.url));
  }
  return loginPage("", 401);
}

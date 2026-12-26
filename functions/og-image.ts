import {
  encodeBase64,
  escapeXml,
  getEffectiveProfileSettings,
  loadPublishedProfile,
  normalizeUsername,
  safeAccentColor,
  type AppEnvironment,
} from "./lib/shared";

interface OgContext {
  request: Request;
  env: AppEnvironment;
  params?: { username?: string | string[] };
}

function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length === maxLines - 1) {
        const remaining = word.length > maxChars - 1 ? `${word.slice(0, maxChars - 1)}…` : `${word}…`;
        lines.push(remaining);
        return lines;
      }
      current = word.length > maxChars ? `${word.slice(0, maxChars - 1)}…` : word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

async function resolveAvatarDataUri(
  assets: AppEnvironment["ASSETS"],
  requestUrl: string,
  profileImage: string,
): Promise<string | null> {
  if (!profileImage) return null;
  if (profileImage.startsWith("data:image/")) {
    return profileImage.length <= 2_500_000 ? profileImage : null;
  }
  if (!profileImage.startsWith("/")) return null;
  try {
    const response = await assets.fetch(new URL(profileImage, requestUrl));
    if (!response.ok) return null;
    const contentType = response.headers.get("Content-Type")?.split(";")[0]?.trim() ?? "";
    if (!contentType.startsWith("image/")) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > 1_500_000) return null;
    return `data:${contentType};base64,${encodeBase64(bytes)}`;
  } catch {
    return null;
  }
}

function renderCardSvg(options: {
  displayName: string;
  username: string;
  biography: string;
  accentColor: string;
  avatarDataUri: string | null;
  badgeText: string;
  subtitleText: string;
  isPrivateOrFallback: boolean;
}): string {
  const accent = safeAccentColor(options.accentColor);
  const displayName = escapeXml(options.displayName.slice(0, 42));
  const handle = escapeXml(options.username ? `@${options.username}` : "yourspace");
  const initial = escapeXml((options.displayName.trim()[0] ?? "Y").toUpperCase());
  const bioLines = wrapText(options.biography, 54, 3);
  const badge = escapeXml(options.badgeText);
  const subtitle = escapeXml(options.subtitleText);

  const avatarMarkup = options.avatarDataUri && !options.isPrivateOrFallback
    ? `<image href="${escapeXml(options.avatarDataUri)}" x="88" y="198" width="184" height="184" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatarClip)" />`
    : `<rect x="88" y="198" width="184" height="184" rx="92" fill="url(#avatarFallback)" />
       <text x="180" y="310" text-anchor="middle" font-family="Segoe UI, Inter, system-ui, sans-serif" font-size="76" font-weight="700" fill="#f4f2fa">${initial}</text>`;

  const bioMarkup = bioLines
    .map(
      (line, index) =>
        `<text x="320" y="${342 + index * 38}" font-family="Segoe UI, Inter, system-ui, sans-serif" font-size="26" font-weight="400" fill="#b4b0c2">${escapeXml(line)}</text>`,
    )
    .join("\n  ");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${displayName} · YourSpace">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#09090d" />
      <stop offset="55%" stop-color="#111118" />
      <stop offset="100%" stop-color="#0c0c14" />
    </linearGradient>
    <radialGradient id="glowPurple" cx="18%" cy="18%" r="55%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.28" />
      <stop offset="100%" stop-color="${accent}" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="glowBlue" cx="88%" cy="84%" r="52%">
      <stop offset="0%" stop-color="#5b7cfa" stop-opacity="0.24" />
      <stop offset="100%" stop-color="#5b7cfa" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="ring" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${accent}" />
      <stop offset="100%" stop-color="#6084ff" />
    </linearGradient>
    <linearGradient id="avatarFallback" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#28233a" />
      <stop offset="100%" stop-color="#171929" />
    </linearGradient>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.1" fill="#ffffff" fill-opacity="0.06" />
    </pattern>
    <clipPath id="avatarClip">
      <circle cx="180" cy="290" r="92" />
    </clipPath>
  </defs>

  <!-- Background -->
  <rect width="1200" height="630" fill="url(#bg)" />
  <rect width="1200" height="630" fill="url(#glowPurple)" />
  <rect width="1200" height="630" fill="url(#glowBlue)" />
  <rect width="1200" height="630" fill="url(#grid)" />

  <!-- Card frame -->
  <rect x="44" y="44" width="1112" height="542" rx="28" fill="#14141c" fill-opacity="0.82" stroke="#ffffff" stroke-opacity="0.11" stroke-width="1.5" />
  <rect x="45" y="45" width="1110" height="540" rx="27" fill="none" stroke="url(#ring)" stroke-opacity="0.22" stroke-width="1" />

  <!-- Top branding bar -->
  <g transform="translate(88, 92)">
    <rect x="0" y="0" width="38" height="38" rx="11" fill="#1e1c2b" stroke="${accent}" stroke-opacity="0.5" stroke-width="1.2" />
    <text x="19" y="26" text-anchor="middle" font-family="Segoe UI, Inter, system-ui, sans-serif" font-size="21" font-weight="700" fill="${accent}">✳</text>
    <text x="52" y="26" font-family="Segoe UI, Inter, system-ui, sans-serif" font-size="21" font-weight="600" letter-spacing="-0.4" fill="#efedf7">Your<tspan fill="${accent}">Space</tspan></text>
  </g>

  <!-- Top-right badge -->
  <g transform="translate(918, 94)">
    <rect x="0" y="0" width="194" height="34" rx="17" fill="#ffffff" fill-opacity="0.06" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1" />
    <circle cx="18" cy="17" r="4.5" fill="${accent}" />
    <text x="32" y="22" font-family="Segoe UI, Inter, system-ui, sans-serif" font-size="13" font-weight="600" letter-spacing="0.8" fill="#d8d4e6">${badge}</text>
  </g>

  <!-- Avatar ring + avatar -->
  <circle cx="180" cy="290" r="99" fill="none" stroke="url(#ring)" stroke-width="3.5" stroke-opacity="0.9" />
  <circle cx="180" cy="290" r="94" fill="#0d0d13" />
  ${avatarMarkup}

  <!-- Profile copy -->
  <text x="320" y="246" font-family="Segoe UI, Inter, system-ui, sans-serif" font-size="60" font-weight="700" letter-spacing="-1.6" fill="#f5f3fa">${displayName}</text>
  <text x="320" y="290" font-family="Cascadia Code, Consolas, ui-monospace, monospace" font-size="24" font-weight="500" fill="${accent}">${handle}</text>
  ${bioMarkup}

  <!-- Divider & footer -->
  <line x1="88" y1="496" x2="1112" y2="496" stroke="#ffffff" stroke-opacity="0.09" stroke-width="1" />
  <text x="88" y="538" font-family="Segoe UI, Inter, system-ui, sans-serif" font-size="18" font-weight="500" fill="#8b879b">${subtitle}</text>
  <text x="1112" y="538" text-anchor="end" font-family="Cascadia Code, Consolas, ui-monospace, monospace" font-size="17" font-weight="500" fill="#c9c4db">yourspace</text>
</svg>`;
}

export async function handleOgImageRequest(context: OgContext): Promise<Response> {
  const url = new URL(context.request.url);
  const forcePrivate = url.searchParams.get("private") === "1";
  const forceFallback = url.searchParams.get("fallback") === "1";
  const rawParam = Array.isArray(context.params?.username)
    ? context.params?.username[0]
    : context.params?.username;
  const requestedUsername = normalizeUsername(rawParam ?? url.searchParams.get("username"));

  const profile = await loadPublishedProfile(context.env.ASSETS, context.request.url, context.env.DB);
  const settings = await getEffectiveProfileSettings(context.env.DB, profile);

  const isMismatch = requestedUsername !== null && requestedUsername !== profile.username;
  const isPrivate = forcePrivate || (!isMismatch && !settings.isPublic);

  let svg: string;
  let cacheControl = "public, max-age=300, s-maxage=600";

  if (isPrivate) {
    cacheControl = "private, no-store";
    svg = renderCardSvg({
      displayName: "Private Profile",
      username: "",
      biography: "This YourSpace profile is currently private. Ask the owner for access.",
      accentColor: "#a99af7",
      avatarDataUri: null,
      badgeText: "PRIVATE SPACE",
      subtitleText: "Protected profile · No public details exposed",
      isPrivateOrFallback: true,
    });
  } else if (forceFallback || isMismatch) {
    svg = renderCardSvg({
      displayName: "YourSpace",
      username: "",
      biography: "A quiet, customizable corner of the internet for profiles, games, music, and projects.",
      accentColor: "#a99af7",
      avatarDataUri: null,
      badgeText: "PERSONAL CORNER",
      subtitleText: "Discover personal spaces on YourSpace",
      isPrivateOrFallback: true,
    });
  } else {
    const avatarDataUri = await resolveAvatarDataUri(
      context.env.ASSETS,
      context.request.url,
      profile.profileImage,
    );
    svg = renderCardSvg({
      displayName: profile.displayName,
      username: profile.username,
      biography: profile.biography || `Welcome to ${profile.displayName}'s corner on YourSpace.`,
      accentColor: profile.accentColor,
      avatarDataUri,
      badgeText: "PUBLIC PROFILE",
      subtitleText: `Visit /${profile.username} on YourSpace`,
      isPrivateOrFallback: false,
    });
  }

  return new Response(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function onRequestGet(context: OgContext): Promise<Response> {
  return handleOgImageRequest(context);
}

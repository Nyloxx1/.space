# Alex — personal corner

A locally developed personal site built with React, TypeScript, and Vite. Local development needs no backend, database, paid API, or external image/font downloads. The deployed owner route is protected by a Cloudflare Pages Function; profile edits still remain local to the browser.

## Run locally

Install Node.js (LTS), then open this folder in a terminal:

```powershell
npm install
npm run dev
```

Vite prints a local address (by default `http://127.0.0.1:5173`). Stop the development server with `Ctrl+C`.

To check the static production output:

```powershell
npm run build
npm run preview
```

The generated site is in `dist/`; the `404.html` page and local SVG artwork are copied into that directory.

## Make it yours

Open the **Owner portal** link in the site footer or visit `/owner`. It provides labeled fields for the profile, about cards, games, gaming milestones, app connections, music, PC/peripheral specs, projects, socials, and current activities. Add/remove controls manage list entries; image fields accept local URLs or image uploads up to 2 MB.

* **Save in this browser** stores a private-to-this-browser draft in local storage. It does not update a hosted site or another device.
* **Export profile.json** downloads the profile, including uploaded image data. **Import profile.json** loads a previous export into the editor.
* To publish changes later, export the JSON and replace `public/profile.json` with it, then rebuild and redeploy the static site. Changes are public only after deployment.
* **Reset to published profile** removes this browser's saved draft and restores the current `public/profile.json` data.
* The public profile is static; the portal does not write shared hosted data. Do not put secrets or private information in the profile.
* [`src/config.ts`](./src/config.ts) provides the built-in fallback profile and data types. The public page loads [`public/profile.json`](./public/profile.json); the editor is designed so everyday profile edits do not require changing source code.

## Owner portal password

The deployed `/owner` route uses [`functions/_middleware.ts`](./functions/_middleware.ts) for server-side password verification. The password is never embedded in the frontend. The route fails closed with an error page until both Cloudflare runtime secrets are configured.

Before deploying:

1. In the Cloudflare Pages project, add these as **secrets** under **Settings → Variables and Secrets** for both Production and Preview:
   * `OWNER_PASSWORD`: choose a unique, high-entropy password with at least 16 characters.
   * `OWNER_SESSION_SECRET`: generate a separate random secret with at least 32 bytes. For example, run `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` locally and paste its output into Cloudflare. Never commit either value.
2. Keep the Cloudflare **Fail open / closed** setting set to **Fail closed**, so the route cannot silently bypass its function when a Functions request limit is reached.
3. If your Cloudflare plan supports it, add a rate-limiting rule for `POST /owner` to slow password guessing.
4. Build and deploy as described below. The middleware issues an HTTP-only, secure, same-site session cookie that expires after eight hours; the hosted portal includes a **Lock portal** action.

`npm run dev` and `npm run preview` bind to `127.0.0.1` and do not run Cloudflare Functions, so the local editor does not prompt for a password. The function only protects the hosted route. Use Wrangler Pages dev with local `.dev.vars` secrets if you want to exercise the edge login locally.

The 25-entry game shelf is editable in the portal. Set a game's local `icon` or `image` path to change its artwork; entries without artwork use their editable monogram. Social and gaming profile cards only become clickable for safe HTTP(S) links. The starter text is editable sample content, not a claim about live listening history, projects, stats, or linked accounts. Availability, activities, and gaming information remain manually updated.

The static build has no build-time environment variables. `src/App.tsx` contains layout and reusable presentation components; `src/styles.css` contains the responsive design and motion. Use the header theme button to switch between dark and light; the choice is saved in this browser. The app-connection cards are public profile links, not OAuth sign-ins or live integrations. The mobile menu, smooth anchor navigation, scroll-to-top button, reduced-motion handling, keyboard/brand-mark easter eggs, and 404 page work without third-party services.

The local game logo files in `public/images/games/` are CC0 Simple Icons where available; the other games use custom monogram tiles rather than unlicensed copied logos.

## Optional live Spotify

The public music section can show the connected account's current track and Spotify top tracks/artists to every site visitor. It asks for only `user-read-currently-playing` and `user-top-read`, refreshes playback about every 30 seconds, and offers Spotify's short-term (about 4 weeks), medium-term (about 6 months), and long-term (about 1 year) top-item ranges. This integration runs through Cloudflare Pages Functions; `npm run dev` and `npm run preview` keep using the editable manual music fields.

Stats for Spotify does not document a public API for third-party sites to read its account statistics. The site therefore uses Spotify's own Web API for comparable top-track and top-artist lists and includes a link to Stats for Spotify for its separate full-stats experience. Its data is not scraped or copied.

To enable the integration on the existing Cloudflare Pages project:

1. Create a Spotify developer app, add your Spotify account to its allowed users if the app is in Development Mode, and register this exact redirect URI in its settings:
   `https://yourspace-bfw.pages.dev/api/spotify/callback`
2. In Cloudflare Pages **Settings → Variables and Secrets**, add `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` as secrets. Add `SPOTIFY_REDIRECT_URI` as a variable with the URI above. Configure the existing `DB` D1 binding in the same environment; this feature does not create another database or binding.
3. Apply the migration to the existing D1 database (ID `502d048a-cc3a-44a0-b185-ddf2e3542a6d`) from the repository root:
   ```sh
   cf d1 migrations apply 502d048a-cc3a-44a0-b185-ddf2e3542a6d --dir migrations
   ```
4. Deploy the site, sign in at `/owner`, then choose **Connect Spotify** and approve the requested read-only access. The refresh token stays server-side in D1; it is never included in the public profile or browser bundle. Use **Disconnect** in the owner portal to remove it.

The Pages Functions cache the public listening response briefly to limit Spotify API calls. Do not put Spotify credentials or tokens in `public/profile.json`.

## Cloudflare Pages deployment

The project is a static Vite build with Cloudflare Pages Functions for the owner portal and optional Spotify endpoints. To configure or verify the Pages project:

1. Push the project to a Git provider, then create a Cloudflare Pages project from that repository.
2. Select **Vite** (or use the custom settings below).
3. Use `npm run build` as the build command and `dist` as the output directory.
4. Configure the two owner secrets above before publishing so `/owner` is available only after password verification. Cloudflare Pages detects the root `functions/` directory.

The app includes a root `404.html`, an `_redirects` rule for the `/owner` single-page route, and [`public/_routes.json`](./public/_routes.json) so the authentication Function runs only for owner requests. To publish profile edits, replace `public/profile.json` with the exported file before building. Keep secrets out of the browser config; public browser variables are not private.

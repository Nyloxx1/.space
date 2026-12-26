# Multi-user accounts — deployment notes

This feature is being developed on `feature/multi-user-accounts`. It does not alter the production branch.

## What this branch adds

- Registration and login at `/account`.
- Individual account sessions using random HttpOnly cookies; only a SHA-256 hash of each session token is stored.
- PBKDF2-SHA-256 password hashes with per-user random salts.
- Per-IP/action authentication throttling.
- A clean profile template for new accounts, with Alex's personal profile fields cleared.
- Profile editing and saving for the signed-in account.
- Public profile URLs at `/<username>`.
- Per-profile visitor tracking and a private dashboard summary.
- Separate D1 tables for user accounts, sessions, profiles and visitor analytics.

## Before deploying

1. Review and merge the feature branch only after testing.
2. Back up the Cloudflare D1 database.
3. Apply `migrations/0005_multi_user_accounts.sql` to the `yourspace` D1 database.
4. Deploy the new Pages build.
5. Test registration, login, logout, profile editing, privacy settings and visitor counts with a test account before sharing the registration URL.

Example migration command (run from the repository root, only after backing up and confirming the target database):

```sh
npx wrangler d1 execute yourspace --remote --file=migrations/0005_multi_user_accounts.sql
```

Do not apply this migration to production until the branch has passed a build and a test deployment.

## Known remaining work

- Per-user Spotify OAuth/token storage and playback/top-listening data are not implemented yet. The existing Alex Spotify integration remains owner-only; the public profile renderer deliberately does not expose Alex's Spotify data on other accounts.
- The account editor currently edits the profile JSON directly rather than reusing the full visual owner editor.
- The new D1 migration has not been applied to production.
- A full TypeScript build and Cloudflare Pages test deployment are still required before this is production-ready.

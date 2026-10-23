# Runbook

Routine operations for a running deployment (Vercel + MongoDB Atlas). Every command reads
`MONGODB_URI` from `.env.local`, so point that at the right database before running anything.

## Deploying

Pushes to `main` deploy automatically on Vercel once CI is green (lint, typecheck, tests, build).
A deploy needs no data migration unless the release notes say so.

Roll back from the Vercel dashboard (Deployments → an earlier deployment → Promote to Production).
If the release you're undoing ran a data migration, check its notes before rolling back.

## Rotating the JWT secret

1. Generate a new value: `node -e "console.log(require('crypto').randomBytes(64).toString('base64url'))"`.
2. Set `JWT_SECRET` in Vercel (Settings → Environment Variables) and redeploy.

Everyone is signed out and logs in again; nothing else changes.

## Signing someone out, or resetting a password

- One user: an admin resets the password from the student's page or the teacher's page. Their sessions
  end at once and they must choose a new password at next login.
- A user who thinks their account is compromised: Settings → "Sign out everywhere".
- Everyone: rotate the JWT secret (above).

## Forcing new passwords

`npm run scripts:force-password-change` (dry run) then `-- --apply`. Add `--include-demo` to include
the quick-login demo accounts.

## Backups

- Atlas takes snapshots on paid tiers; on the free tier, copy the data yourself:
  `npm run scripts:copy-atlas-to-local` copies every collection into a local MongoDB
  (`LOCAL_URI`, default `mongodb://127.0.0.1:27017/college_erp_demo`). It only reads from Atlas, and wipes
  the target first. A non-local target needs `ALLOW_REMOTE_TARGET=1`.
- To restore, run the same copy in the other direction with `mongodump` / `mongorestore`.

## Data checks and migrations

- `npm run scripts:check-student-sync` — read-only; lists students whose User and Student records
  disagree. Fix them by saving the student once from the admin portal (that writes both).
- The `scripts:migrate-*` and `scripts:renumber-section-serials` scripts are one-time fixes for
  databases created by older versions. Each does a dry run unless given `-- --apply`, and is safe to
  re-run.

## Errors

With `NEXT_PUBLIC_SENTRY_DSN` set, server and browser errors go to Sentry (errors only, no
performance tracing). Every API failure is also logged to the Vercel function logs with the method
and path, e.g. `POST /api/gate-passes: …`.

## Rate limits

Login and "change password" attempts are limited per IP and per account (15-minute window).
Writes are limited per user: a general cap on every write plus stricter caps on chat, uploads and
requests (`WRITE_LIMITS` in `src/server/http/rateLimit.ts`). Counters live in the `loginattempts`
collection and expire on their own.

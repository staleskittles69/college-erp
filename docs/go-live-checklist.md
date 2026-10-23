# Go-live checklist

Work through this before pointing real students and staff at a deployment.

## Accounts and secrets
- [ ] **Remove the demo quick-login buttons.** Delete `QUICK_LOGINS` and the two button rows that render it in
      `src/app/(auth)/login/page.tsx`. They ship the demo admin/teacher/student passwords in the page's JavaScript.
- [ ] **Rotate every seeded password** (`admin@college.edu`, the seeded teachers and students). Run
      `npm run scripts:force-password-change -- --apply --include-demo` so every account, the quick-login ones
      included, must pick a new password at its next login (drop `--apply` first for a dry run).
- [ ] Generate a fresh `JWT_SECRET` (see `.env.example`). Changing it signs everyone out, which is what you want here.
- [ ] Confirm `MONGODB_URI` points at the production cluster, with a database user that can't drop the database.

## Environment
- [ ] `DEMO_OFFLINE` is **unset** (it stores uploads on local disk and turns off Vercel Analytics).
- [ ] A Vercel Blob store is connected, so `BLOB_READ_WRITE_TOKEN` is injected.
- [ ] `NEXT_PUBLIC_SENTRY_DSN` is set, so server errors are reported.

## Data
- [ ] Departments exist (Admin → Teachers → "Seed departments", or `POST /api/admin/seed-departments`).
- [ ] `npm run scripts:check-student-sync` reports no drift between `User` and `Student` records.
- [ ] A backup exists (`npm run scripts:copy-atlas-to-local`, see `docs/runbook.md`).

## Final check
- [ ] CI is green on the commit being deployed (lint, typecheck, tests, build).
- [ ] Log in once as each role and open every menu item.

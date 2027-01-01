# University ERP

A full-stack university management system with three role-based portals (**Admin**, **Teacher** and **Student**) that share one login and one live database. Built with Next.js (App Router), TypeScript, MongoDB and server-side sessions.

A portfolio project, built solo. Every screen is wired end to end to the real database: there are no mock endpoints or placeholder pages. A mark, an attendance record or a notice a teacher enters is what the student sees right away.

**Live demo:** [college-erp-olive.vercel.app](https://college-erp-olive.vercel.app)

## Try it

The login page has one-click **Try the demo** buttons. You can also type these in:

| Portal | Login | Password |
|---|---|---|
| Admin | `admin@college.edu` | `admin123` |
| Teacher | `drrameshiyer.cse@college.edu` | `asdfghjkl4` |
| Student | `25CSE00001` (students log in with their roll number) | `student123` |

The demo database is seeded with about 12,000 students across five departments. Demo visitors share these accounts, so the server refuses anything that would break them for the next person: password changes, deleting the account, and "sign out other devices". Everything else works.

## Screenshots

<!--
Add images to docs/screenshots/ and uncomment:

| Admin dashboard | Teacher attendance | Student gate pass |
|---|---|---|
| ![](docs/screenshots/admin-dashboard.png) | ![](docs/screenshots/teacher-attendance.png) | ![](docs/screenshots/student-gate-pass.png) |
-->

_Coming soon. In the meantime, the [live demo](https://college-erp-olive.vercel.app) is the quickest look._

## Highlights

The parts I'd point an engineer at:

- **Sessions you can actually end.** The JWT cookie carries a session id. Every API call checks that the `Session` document still exists and reads the user's role from the database, not from the token. So logout, a password change, an admin reset or a deleted account cuts off a copied cookie immediately. Tokens are HS256-pinned with an issuer and audience, and cross-site writes are blocked in `proxy.ts`.
- **Brute-force limits that hold up behind proxies.** Failed logins are counted in MongoDB (serverless instances don't share memory) per IP, per account and per IP+account. The client IP is taken from the right-hand end of `X-Forwarded-For`, so a spoofed header can't dodge the limit. A missing IP doesn't put every user into one shared bucket either. Unknown accounts still run bcrypt, so response timing doesn't leak which accounts exist.
- **Password policy and forced changes.** Passwords need at least 10 characters with a letter and a number. Common words are blocked, and so are the user's own name and roll number. Admin-created accounts and admin resets must pick a new password at next login, enforced in both `proxy.ts` and the API.
- **A gate pass that can't be screenshotted.** Students request a pass to leave campus. Their section's mentor approves it after phoning a parent, then the admin approves it. The approved pass shows a QR code that changes every 30 seconds. Each code is an HMAC of the pass id and the time slice, signed with a per-pass secret the browser never sees.
- **No double bookings.** Hostel beds and bus seats are claimed with one atomic conditional `findOneAndUpdate`. Approval steps (gate passes, leave) update only if the record still has the status that was just read, so a double click or two approvers at once can't both count.
- **Push notifications and an installable app.** Every in-app notification can also go to the phone, using Web Push with a small service worker. Subscriptions are tied to the login session, so a shared phone stops getting someone's notifications as soon as they log out.
- **Layered server code.** Route handlers stay thin: `route()` checks the session and role and validates input with Zod, then calls a service (the rules), which calls a repository (the queries). See [docs/architecture.md](docs/architecture.md).
- **Tested against a real database.** 277 Vitest tests. Unit tests cover the rules. Integration tests call the actual API route handlers against a throwaway MongoDB. CI runs lint, typecheck, tests and a production build on every push.

---

## Table of contents

- [Try it](#try-it)
- [Highlights](#highlights)
- [Overview](#overview)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Features by portal](#features-by-portal)
- [Data model](#data-model)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Seeding sample data](#seeding-sample-data)
- [Project structure](#project-structure)
- [Scripts](#scripts)
- [Testing](#testing)
- [Deployment](#deployment)

---

## Overview

A university's administration, teaching staff, and students typically work off disconnected systems — a register for attendance, a spreadsheet for marks, a notice board for announcements. This project puts all three on one system with one login and one live source of truth:

- **Single login, three destinations.** Everyone signs in at `/login`. `proxy.ts` reads their role from a signed JWT and routes them to their portal — `/admin`, `/teachers`, or `/student` — and keeps them locked out of the other two.
- **One database, three readers.** A timetable built by an admin is the timetable a teacher and a student both see. There's no per-portal copy of the same data to keep in sync.
- **Nothing is a placeholder.** Every screen in every portal reads and writes real MongoDB documents through real API routes.

## Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | [Next.js 16](https://nextjs.org/) (App Router) | Pages and API routes in one codebase |
| Language | TypeScript | Strict types across API responses and components |
| Database | MongoDB + [Mongoose](https://mongoosejs.com/) | 32 models covering the full academic record |
| Styling | Tailwind CSS | One shared portal shell; per-portal menus in `components/shell/nav.ts` |
| Auth | JWT via [`jose`](https://github.com/panva/jose) + a Session per login | One library for `proxy.ts` and the API; sessions make logout and password changes take effect at once |
| Validation | [Zod](https://zod.dev/) | Every API request body, query and route param |
| Passwords | `bcryptjs` | Salted hashing, cost 12 |
| File storage | [Vercel Blob](https://vercel.com/docs/storage/vercel-blob) | Teacher-uploaded resources and assignment attachments, in a private store: files open only through the ERP, after checking who is asking |
| Testing | [Vitest](https://vitest.dev/) + real MongoDB | Unit tests for the rules, integration tests that call the API routes against a throwaway database |
| Notifications | Web Push (`web-push`) + a service worker | Phone notifications; the site installs as an app |
| Hosting | [Vercel](https://vercel.com/) + MongoDB Atlas | Live demo, auto-deploys from `main` |

## Architecture

```
Browser
  │
  ▼
proxy.ts  ── verifies the JWT cookie's signature (jose); blocks cross-site writes
  │
  ├── no/invalid token ──────────────────► /login
  │
  ├── role = admin   ────► /admin/*     ┐
  ├── role = teacher ────► /teachers/*  ├──► /api/* route ──► route() ──► service ──► repository ──► MongoDB
  └── role = student ────► /student/*   ┘     (src/app/api)  (session,    (src/server/<domain>)
                                                              role, zod)
```

**Auth flow, end to end:**

1. The login page `POST`s `{ email, password }` to `/api/auth/login` (students type their roll number).
2. `src/server/auth/service.ts` checks the password (bcrypt) with per-IP and per-account rate limits.
3. On success it creates a `Session` document, signs a JWT `{ userId, role, sid }` (`src/lib/jwt.ts`) and sets it as an `httpOnly` cookie.
4. The page goes to `/`, where `proxy.ts` sends each role to its portal (`/admin`, `/accounts`, `/teachers`, `/student`, `/parents`), or to `/change-password` if the account must pick a new password.
5. Every page request is checked by `proxy.ts`; a student cookie on `/admin/*` is redirected to `/student`.
6. Every API request also goes through `route()` (`src/server/http/route.ts`), which checks the `Session` in the database — so logging out, or changing a password, ends access immediately — then the role, then validates the input.

More detail, including where new code should go, is in [docs/architecture.md](docs/architecture.md).

## Features by portal

### Admin — runs the institution
- Define branches, departments, years, and sections
- Add and manage teachers, assign them to subjects/departments
- Import students (with their parents) and teachers from an Excel or CSV file: every row is checked first, and one-time passwords download at the end
- Browse students hierarchically (branch → year → section)
- Build and edit the master timetable
- Institution-wide attendance oversight
- Student fees: fee schedules with installments, numbered invoices, offline payments, discounts, late fees, refund records, printable receipts and CSV reports ([how it works](docs/student-fees.md)). Payments are recorded by hand; there is no payment gateway
- Schedule tests and oversee marks entry
- Post announcements that surface on the student feed
- Resolve escalated student/teacher queries
- Gate passes: give final approval to students' requests to leave campus (after their mentor has phoned the parent), issue emergency passes, and set each section's mentor; each student's record shows their pass history
- Audit log of admin actions
- Office logins: add or remove other admins and accountants, and give new passwords to people who forgot theirs

### Accountant — looks after fees
- Sees only the fees pages: schedules, invoices, payments, receipts, reports, and hostel and transport dues. Every change is in the audit log

### Teacher — runs the classroom
- Hierarchical student navigation (branch → year → section → student)
- Mark attendance per class period
- Post and track assignments for assigned subjects
- Personal timetable (one class per day/period cell)
- Post notices scoped to their own classes
- Respond to student queries
- Approve or reject gate pass requests from the sections they mentor, after phoning the parent (numbers shown with tap-to-call)
- Upload notes/materials as downloadable resources
- Manage their own account settings

### Student — tracks their own record
- Dashboard summarizing attendance, grades, and upcoming items
- Enrolled courses for the current term
- Grades per subject, rolled up into a computed CGPA
- Per-subject attendance percentage
- Personal class timetable
- View assignments posted by teachers
- Live announcements feed (admin + teacher notices)
- Download resources uploaded by teachers
- Raise queries and track responses
- Request a gate pass (date, time, reason), follow it through mentor and admin approval, and show the approved pass at the gate. Its QR code changes every 30 seconds, so a screenshot or an edited image doesn't work
- Profile and account settings
- View fee invoices, installments and balances, and print receipts

## Data model

| Model | Represents |
|---|---|
| `PasswordReset` / `PasswordRequest` | An emailed link for a forgotten password, and the list of people waiting for an admin to reset theirs |
| `User` | Base account — email, hashed password, role; for students also their class (branch, year, section) |
| `Student` / `Teacher` | Role-specific profile, linked to a `User` (see [who owns which field](docs/architecture.md#users-students-and-teachers)) |
| `Department` | Branch structure students and teachers belong to |
| `Subject` | A course in a department, with the teachers who teach it |
| `Timetable` | Period-by-day schedule, read by both teacher and student portals |
| `Attendance` | Per-student, per-subject, per-period attendance record |
| `Marks` / `Test` | Scored assessments and the tests they belong to |
| `Notice` | Announcements, scoped by author role |
| `Query` | Student-raised questions and their responses |
| `GatePass` | A student's request to leave campus on a day, with the mentor's and admin's decisions; once approved, it's their gate pass |
| `SectionMentor` | The teacher who mentors a class section and approves its gate pass requests first |
| `Resource` | Uploaded files (notes, materials) stored via Vercel Blob |
| `AuditLog` | Recorded trail of admin and teacher actions |
| `FeeSchedule` / `StudentInvoice` | A fee to bill, and one student's numbered bill with its full payment history |
| … | Leave requests and substitutions, fees, hostel and transport bookings, forums, messages, notifications, sessions — see `src/models` |

## Getting started

### Prerequisites

- Node.js 20+ (CI uses 24)
- A MongoDB connection — local, or [MongoDB Atlas](https://www.mongodb.com/atlas) (free tier is enough)

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env.local
```

Then fill in `.env.local` — see [Environment variables](#environment-variables) below.

### 3. Seed sample data (optional but recommended)

```bash
npm run seed                   # creates a default admin, teacher, and student login
npm run seed:subjects          # seeds departments, subjects, and per-department teachers
npm run seed:students          # bulk-seeds students in every department/year/section
npm run seed:timetable         # generates a timetable for every department
npm run seed:forums            # a few student forums
npm run seed:hostel-transport  # bus routes, hostel rooms and fee settings (wipes existing ones)
```

### 4. Run the dev server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — you'll be redirected to `/login`. Sign in with a seeded account (see below).

## Environment variables

Set these in `.env.local` for local development, and in your hosting provider's project settings for deployment.

| Variable | Required | Description |
|---|---|---|
| `MONGODB_URI` | Yes | MongoDB connection string, e.g. `mongodb://localhost:27017/college-erp` or an Atlas URI |
| `JWT_SECRET` | Yes | A long random string used to sign and verify JWTs (generate one with the command in `.env.example`). How long a login lasts is set per role in `src/lib/authConfig.ts` |
| `NODE_ENV` | No | `development` / `production` |
| `NEXT_PUBLIC_INSTITUTION_TYPE` | No | `college` (default) or `school` |
| `NEXT_PUBLIC_INSTITUTION_NAME` | No | The name shown on the login page, menus, browser tab and receipts (default: University ERP) |
| `NEXT_PUBLIC_INSTITUTION_SHORT_NAME` | No | A shorter name for under the app's icon on phones |
| `NEXT_PUBLIC_INSTITUTION_ADDRESS` | No | Printed on fee receipts |
| `NEXT_PUBLIC_INSTITUTION_LOGO_URL` | No | A file in `/public` (`/logo.png`) or a full `https://` address |
| `NEXT_PUBLIC_DEMO` | No | `1` shows the one-click demo logins and locks their passwords. Only for public demo sites, never a real school or college |
| `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` | No | Email links for forgotten passwords, sent through [Resend](https://resend.com). `APP_URL` is the site's own address. Without all three, requests go to the admin's Settings page instead |
| `NEXT_PUBLIC_PLAN` | No | Which modules are switched on: `basic`, `standard` or `premium` (default, everything). Plans are defined in `src/shared/modules.ts` |
| `NEXT_PUBLIC_EXTRA_MODULES` | No | Modules to add to a smaller plan, separated by commas, e.g. `transport,hostel` |
| `PLATFORM_INSTITUTION_ID`, `PLATFORM_PUBLIC_KEY` | No | Only for copies managed from the control panel. When both are set, the plan and modules come from the panel instead of the two settings above. Neither is secret |
| `NEXT_PUBLIC_SENTRY_DSN` | No | Sends server and browser errors to Sentry. Without it, Sentry is left out of the build entirely |
| `DEMO_OFFLINE` | No | `1` for an offline demo: uploads go to `public/uploads` instead of Vercel Blob, and Vercel Analytics is off. Never set in production |
| `TRUSTED_PROXY_HOPS` | No | Self-hosting only. Number of proxies in front of the app (default `1`; `2` for Cloudflare → Caddy). Login limits take the visitor's address from that many entries from the right of `X-Forwarded-For`, so the proxy must set that header and the app's port must not be reachable except through the proxy |
| `BLOB_READ_WRITE_TOKEN` | For uploads | Vercel Blob token, needed for teacher-uploaded resources and assignment attachments. Not needed on Vercel, where connecting a **private** Blob store (Storage tab) is enough; for local dev, copy it from that store's `.env.local` tab in the Vercel dashboard |

Optional overrides for the base seed script (`npm run seed`):

`SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_TEACHER_EMAIL`, `SEED_TEACHER_PASSWORD`, `SEED_STUDENT_EMAIL`, `SEED_STUDENT_PASSWORD`

Only for `npm run scripts:copy-atlas-to-local`: `LOCAL_URI` (the target database, default `mongodb://127.0.0.1:27017/college_erp_demo`) and `ALLOW_REMOTE_TARGET=1` (allow a non-local target — its collections are wiped).

Only for tests: `MONGODB_TEST_URI` — a MongoDB server for the integration tests. Without it, `npm test` starts a temporary in-memory MongoDB (downloaded once).

## Seeding sample data

Running `npm run seed` with no overrides creates:

- **Admin** — `admin@college.edu` / `admin123`
- **Teacher** — `teacher@college.edu` / `teacher123`
- **Student** — a CSE, year 2 student whose roll number (e.g. `25CSE00001`) is their login / `student123`

For a fuller dataset (multiple departments, sections, and a real timetable), also run `seed:subjects`, `seed:students`, and `seed:timetable` in that order — each depends on data the previous script creates.

`seed:subjects` creates teachers such as `drrameshiyer.cse@college.edu`, all with the password `teacher123`; `seed:students` uses `student123`.

These passwords are public, so never seed a real school or college this way. Create its first admin with `npm run create-admin -- office@school.in "Full Name"`, which prints a random password that must be changed at the first login.

With `NEXT_PUBLIC_DEMO=1`, the login page's **Try the demo** buttons use the accounts listed in `src/lib/demoAccounts.ts` (the admin above, `drrameshiyer.cse@college.edu` and student `25CSE00001`).

## Project structure

```
src/
├── app/
│   ├── (auth)/           # Login and forced password change
│   ├── admin/            # Admin portal pages
│   ├── teachers/         # Teacher portal pages
│   ├── student/          # Student portal pages
│   └── api/              # Thin route handlers: route() + a zod schema + one service call
├── server/               # Server-only code, one folder per domain
│   ├── http/             # route(), HttpError, shared zod schemas, rate limits
│   ├── auth/             # login, sessions, password changes
│   └── attendance/ students/ gatePasses/ leave/ …  # service.ts (rules) + repository.ts (queries)
├── components/
│   ├── shell/            # The portal frame: sidebar, top bar, per-portal menus (nav.ts)
│   ├── admin/ student/   # Portal-specific components
│   ├── shared/           # Cross-portal boards (forums, messages)
│   └── ui/               # Low-level UI primitives
├── hooks/                # useFetch, useCurrentUser, useDepartments, useSubjectOptions
├── lib/                  # Pure rules and helpers, safe in the browser (grades, gate pass rules, dates, jwt)
├── shared/               # Types and defaults used by both server and pages
├── models/               # Mongoose schemas
├── test/                 # Test helpers (database, API calls, fixtures)
└── proxy.ts              # Route protection by role

scripts/                  # Seed, migration and maintenance scripts (npm run seed:* / scripts:*)
docs/                     # Architecture notes
```

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm start` | Run the production build |
| `npm run lint` | ESLint (fails on warnings) |
| `npm run typecheck` | TypeScript, no output files |
| `npm test` / `npm run test:watch` | Vitest, once or on every change |
| `npm run check` | Lint + typecheck + tests — run before pushing |
| `npm run create-admin -- <email>` | Create a real admin login with a one-time password |
| `npm run seed` | Seed a default admin, teacher, and student |
| `npm run seed:subjects` | Seed departments, subjects, and teachers |
| `npm run seed:students` | Bulk-seed students across departments/sections |
| `npm run seed:timetable` | Generate a timetable for every department |
| `npm run seed:forums` | Seed a few student forums |
| `npm run seed:hostel-transport` | Seed bus routes, hostel rooms and fee settings (wipes existing ones) |
| `npm run scripts:check-student-sync` | Read-only: report students whose User and Student records disagree |
| `npm run scripts:force-password-change` | Make accounts pick a new password at next login (dry run unless `-- --apply`) |
| `npm run scripts:check-restore` | Compare a restored backup with the original database, without changing either ([how to restore](docs/backups.md)) |
| `npm run scripts:copy-atlas-to-local` | Copy the Atlas database into a local MongoDB (backup / offline demo) |
| `npm run scripts:upgrade-finance-records` | Bring Student Fees records from the first draft up to date (dry run unless `-- --apply`) |
| `npm run scripts:migrate-*`, `scripts:renumber-section-serials` | One-time data migrations, kept for older databases; each has a dry run |

## Testing

```bash
npm test
```

Two kinds of tests run together:

- **Unit tests** next to the rules they cover (`src/lib/*.test.ts`, `src/server/**/*.test.ts`): passwords and tokens, grades/CGPA, roll numbers and the academic year, gate pass rules and QR codes, leave rules, fee dues.
- **Integration tests** that call the real API route handlers against a throwaway MongoDB (`src/app/api/**/*.test.ts`, `src/test/flows/`): login and sessions, role checks, attendance permissions, student and teacher records, the gate pass and leave approval flows, tests and notices, queries, bookings and fees. Each test file gets its own empty database.

The integration tests need MongoDB: set `MONGODB_TEST_URI` (CI runs a `mongo:7` service), or let `npm test` start an in-memory one.

> Note: don't run `npm run build` while `npm run dev` is running against the same `.next` folder — the two build outputs aren't compatible and will corrupt the dev server's build. Use `npm run check` for day-to-day verification; reserve `npm run build` for a full production check.

## Deployment

The live demo runs on Vercel with MongoDB Atlas and redeploys on every push to `main`. To run your own copy:

1. Import the repo into Vercel.
2. Add the [environment variables](#environment-variables) in the project settings.
3. Connect a **private** Vercel Blob store (Storage tab) if you want file uploads.
4. In MongoDB Atlas, allow the deployment to reach the database (Network Access).
5. Deploy, then seed it with the scripts above if it's a demo.

For a real school or college, follow [docs/new-school-setup.md](docs/new-school-setup.md) instead, and set up [backups](docs/backups.md).

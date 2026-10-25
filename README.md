# College ERP

A full-stack College ERP (Enterprise Resource Planning) system with three role-based portals — **Admin**, **Teacher**, and **Student** — sharing a single login and a single live database. Built with Next.js (App Router), MongoDB (Mongoose), and JWT authentication.

**Live demo:** [college-erp-olive.vercel.app](https://college-erp-olive.vercel.app)

Every feature in this app is wired end-to-end to the real database — there are no mock endpoints or placeholder screens. Data a teacher enters (a mark, an attendance record, a notice) is what a student sees, immediately.

---

## Table of contents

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

A college's administration, teaching staff, and students typically work off disconnected systems — a register for attendance, a spreadsheet for marks, a notice board for announcements. This project puts all three on one system with one login and one live source of truth:

- **Single login, three destinations.** Everyone signs in at `/login`. Middleware reads their role from a signed JWT and routes them to their portal — `/admin`, `/teachers`, or `/student` — and keeps them locked out of the other two.
- **One database, three readers.** A timetable built by an admin is the timetable a teacher and a student both see. There's no per-portal copy of the same data to keep in sync.
- **Nothing is a placeholder.** Every screen in every portal reads and writes real MongoDB documents through real API routes.

## Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | [Next.js 14](https://nextjs.org/) (App Router) | Pages and API routes in one codebase |
| Language | TypeScript | Strict types across API responses and components |
| Database | MongoDB + [Mongoose](https://mongoosejs.com/) | 31 models covering the full academic record |
| Styling | Tailwind CSS | One shared portal shell; per-portal menus in `components/shell/nav.ts` |
| Auth | JWT via [`jose`](https://github.com/panva/jose) + a Session per login | One library for the Edge middleware and the API; sessions make logout and password changes take effect at once |
| Validation | [Zod](https://zod.dev/) | Every API request body, query and route param |
| Passwords | `bcryptjs` | Salted hashing |
| File storage | [Vercel Blob](https://vercel.com/docs/storage/vercel-blob) | Teacher-uploaded resources and assignment attachments |
| Testing | [Vitest](https://vitest.dev/) + real MongoDB | Unit tests for the rules, integration tests that call the API routes against a throwaway database |
| Hosting | [Vercel](https://vercel.com/) | Auto-deploys on every push to `main` |

## Architecture

```
Browser
  │
  ▼
middleware.ts  ── verifies the JWT cookie's signature (jose, at the Edge); blocks cross-site writes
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
4. The page goes to `/`, where the middleware sends each role to its portal (`/admin`, `/teachers`, `/student`), or to `/change-password` if the account must pick a new password.
5. Every page request is checked by the middleware; a student cookie on `/admin/*` is redirected to `/student`.
6. Every API request also goes through `route()` (`src/server/http/route.ts`), which checks the `Session` in the database — so logging out, or changing a password, ends access immediately — then the role, then validates the input.

More detail, including where new code should go, is in [docs/architecture.md](docs/architecture.md).

## Features by portal

### Admin — runs the institution
- Define branches, departments, years, and sections
- Add and manage teachers, assign them to subjects/departments
- Browse students hierarchically (branch → year → section)
- Build and edit the master timetable
- Institution-wide attendance oversight
- Schedule tests and oversee marks entry
- Post announcements that surface on the student feed
- Resolve escalated student/teacher queries
- Gate passes: give final approval to students' requests to leave campus (after their mentor has phoned the parent), issue emergency passes, and set each section's mentor; each student's record shows their pass history
- Audit log of admin actions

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

## Data model

| Model | Represents |
|---|---|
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
| `NEXT_PUBLIC_SENTRY_DSN` | No | Sends server and browser errors to Sentry. Without it, Sentry is left out of the build entirely |
| `DEMO_OFFLINE` | No | `1` for an offline demo: uploads go to `public/uploads` instead of Vercel Blob, and Vercel Analytics is off. Never set in production |
| `TRUSTED_PROXY_HOPS` | No | Self-hosting only. Number of proxies in front of the app (default `1`; `2` for Cloudflare → Caddy). Login limits take the visitor's address from that many entries from the right of `X-Forwarded-For`, so the proxy must set that header and the app's port must not be reachable except through the proxy |
| `BLOB_READ_WRITE_TOKEN` | For uploads | Vercel Blob token, needed for teacher-uploaded resources and assignment attachments. Auto-injected on Vercel once a Blob store is connected (Storage tab); for local dev, copy it from that store's `.env.local` tab in the Vercel dashboard |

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

> The login page also ships with a **quick-login panel** for convenience during this early, no-real-users phase of the project. It must be removed before onboarding real users — see [docs/go-live-checklist.md](docs/go-live-checklist.md).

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
└── middleware.ts         # Route protection by role

scripts/                  # Seed, migration and maintenance scripts (npm run seed:* / scripts:*)
docs/                     # Architecture notes, runbook, go-live checklist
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
| `npm run seed` | Seed a default admin, teacher, and student |
| `npm run seed:subjects` | Seed departments, subjects, and teachers |
| `npm run seed:students` | Bulk-seed students across departments/sections |
| `npm run seed:timetable` | Generate a timetable for every department |
| `npm run seed:forums` | Seed a few student forums |
| `npm run seed:hostel-transport` | Seed bus routes, hostel rooms and fee settings (wipes existing ones) |
| `npm run scripts:check-student-sync` | Read-only: report students whose User and Student records disagree |
| `npm run scripts:force-password-change` | Make accounts pick a new password at next login (dry run unless `-- --apply`) |
| `npm run scripts:copy-atlas-to-local` | Copy the Atlas database into a local MongoDB (backup / offline demo) |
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

The project auto-deploys to [Vercel](https://vercel.com/) on every push to `main`.

To deploy your own instance:

1. Push the project to GitHub and import it into Vercel.
2. Add the environment variables from [above](#environment-variables) in the Vercel project settings.
3. Connect a Vercel Blob store (Storage tab) if you need file uploads to work.
4. In MongoDB Atlas, add `0.0.0.0/0` under Network Access (or restrict to Vercel's IP ranges) so the deployed app can reach the database.
5. Deploy — API routes run on Node.js.

Before real users log in, work through [docs/go-live-checklist.md](docs/go-live-checklist.md). Day-to-day operations (rotating the JWT secret, backups, migrations) are in [docs/runbook.md](docs/runbook.md).

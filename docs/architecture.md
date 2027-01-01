# Architecture

How the code is organised, and where new code goes. The README has the overview and setup.

## Layers

```
src/app/<portal>/…/page.tsx      pages (client components) — call /api/* with fetch / useFetch
src/app/api/…/route.ts           HTTP: route() + zod schema + one service call. No models here.
src/server/<domain>/service.ts   rules and workflows: permissions, state changes, notifications, audit
src/server/<domain>/repository.ts  Mongo queries and serializers for that domain
src/models/*.ts                  Mongoose schemas
```

Supporting folders:

| Folder | What lives there | Rule |
|---|---|---|
| `src/server/http` | `route()` / `publicRoute()`, `HttpError` helpers, shared zod pieces, rate limits | Every API route uses `route()` (only logout doesn't, on purpose) |
| `src/server/auth` | Login, sessions, password changes and resets, `getAuth()` | |
| `src/lib` | Pure rules and helpers (grades, gate pass rules, leave rules, dates, roll numbers, JWT) | No database, no Node-only modules — pages import these too |
| `src/shared` | Types the API returns (`shared/types`) and default data (`shared/departments.ts`) | Used by server and pages alike |
| `src/hooks` | `useFetch`, `useCurrentUser`, `useDepartments`, `useSubjectOptions` | |
| `src/components/shell` | The portal frame (sidebar, top bar) and each portal's menu in `nav.ts` | Add a page to a portal's menu here |

## Adding an API endpoint

```ts
// src/app/api/widgets/[id]/route.ts
import { z } from "zod";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { renameWidget } from "@/server/widgets/service";

export const dynamic = "force-dynamic";

export const PATCH = route(
  { roles: ["admin"], params: idParams, body: z.object({ name: z.string().trim().min(1, "Name is required") }) },
  ({ auth, params, body }) => renameWidget(auth, params.id, body.name)
);
```

`route()` does, in order: session check (401) → role check (403) → database connection → site
not paused (403) → module switched on (403) → write rate
limit (429) → params / query / body validation (400, including malformed JSON) → your handler. The
handler returns data (sent as JSON) or a `Response`; throw `badRequest()`, `forbidden()`,
`notFound()`, `conflict()` or `new HttpError(status, message)` for anything else. Unexpected errors
are reported (console + Sentry) and become a 500 with `{ error: "Internal server error" }`.

Every API route file sets `export const dynamic = "force-dynamic"` (responses depend on who is
asking, so nothing may be cached or prerendered at build time).

Error messages in schemas and `HttpError`s are shown to users by the portal pages, so write them as
sentences a student or teacher understands.

## Auth

- **Proxy** (`src/proxy.ts`, runs before every page and API request): verifies the JWT signature only, keeps each role in
  its own portal (`/admin`, `/accounts`, `/teachers`, `/student`, `/parents`), sends users who must change their password to
  `/change-password`, answers 401 for API calls without a token, and blocks cross-site writes.
- **`getAuth()`** (`src/server/auth/request.ts`, Node, called by `route()`): also checks that the
  login's `Session` still exists and reads the user's current role from the database. Logging out,
  "sign out everywhere", password changes and admin password resets delete sessions, so a copied
  cookie stops working at once.
- Per-record permissions live in services: `server/teachers/access.ts` (which classes a teacher may
  post to or take attendance for), `lib/ownership.ts` (teachers edit only what they created),
  gate pass mentor checks, "students only see their own records".

## Users, students and teachers

Every person has a `User` (login). Students and teachers also have a profile document:

| Field | Owned by | Notes |
|---|---|---|
| name | `User` | Copied to `Student.name` / `Teacher.name` |
| branch, year, section | `User` | Copied to `Student.branch` / `Student.section`; `Student.semester` is the half-year, and `User.year = ceil(semester / 2)` |
| section serial (`User.rollNumber`) | `User` | 1, 2, 3 … within each section |
| academic roll number (`Student.rollNo`) | `Student` | The login: the email is `<rollNo>@college.edu` |
| admission details, parents, guardian | `Student` | Only admins and the student see these |
| department, classes taught | `Teacher` | |

Rules:

- Reads of a student's class use `User`.
- Writes that touch a copied field go through `server/students/repository.ts`
  (`createStudentAccount`, `updateStudentPlacement`) or `server/teachers/repository.ts`
  (`updateTeacher`), which update both documents.
- `Attendance.studentId` and `Marks.studentId` hold the student's **User** id (as do all the
  student-facing collections such as gate passes, bookings and fee dues).
- `npm run scripts:check-student-sync` reports any student whose two documents disagree.

`Timetable.semester`, `Test.semester` and `Substitution.semester` hold the class **year** (1-4)
despite their name.

## Departments, branches and subjects

The `Department` collection is the list of branches (`Department.name` is the branch code stored
on students and classes, e.g. `CSE`; `rollCode` is its 3 letters in roll numbers). Pages read it
with `useDepartments()`, the server with `server/departments/repository.ts`. Until it is seeded,
both fall back to `shared/departments.ts`.

Subjects belong to a department (`Subject.department` is the department slug). Attendance
permissions, teacher schedules and the admin timetable/test pickers all use these subject names.

## Two kinds of messages

- **Queries** (`/api/queries`, `server/queries`): one-off questions from a student or teacher to
  the office (admin) or, from a student, to one of their own teachers. They have a status and need
  a reply to be resolved. Students' "Queries" page is `/student/queries`.
- **Messages** (`/api/messages/conversations`, `server/messaging`): ongoing chat between staff —
  direct messages and the "All Staff" group. Students don't use these.

Forums (`server/forums`) are a third, public space: students create them; teachers moderate.

## Naming

- Portal paths: `/admin`, `/teachers`, `/student`.
- API: shared resources at `/api/<resource>` with role checks inside (`/api/attendance`,
  `/api/tests`, `/api/notices`); the logged-in student's own data under `/api/students/me/*`;
  admin-only management under `/api/admin/*`; a teacher's own data under `/api/teachers/me/*`.

## Modules and live settings

`src/shared/modules.ts` holds the rules: which modules exist, what each plan includes, and which pages
and APIs belong to them. `getSettings()` (`src/server/platform/settings.ts`) says what is on right now:

- **Not connected to a control panel:** the `NEXT_PUBLIC_PLAN` and `NEXT_PUBLIC_EXTRA_MODULES` build settings.
- **Connected** (`PLATFORM_INSTITUTION_ID` and `PLATFORM_PUBLIC_KEY` are set): the `PlatformConfig`
  document in this copy's own database, cached for 30 seconds per server. If it can't be read, the last
  known settings stay in force.

`route()` refuses the APIs of switched-off modules. Each portal's `layout.tsx` renders `PortalFrame`,
which passes the settings to the menu and pages; pages ask with `useModules()`. `proxy.ts` can't check
modules because it doesn't use the database.

### The control panel

A connected copy answers two APIs, both wrapped in `platformRoute()` instead of `route()`:

- `GET /api/platform/status`: totals (never names or records), the module list and the current settings.
- `PUT /api/platform/config`: saves a new plan, modules, status and message, and writes to the audit log.

Every request carries a token signed with the panel's private Ed25519 key (`src/server/platform/instruction.ts`).
It is tied to one institution, one action and the exact body, lasts a minute and works once. Settings have a
version number, and only a higher one is accepted.

The panel can also pause a site (`src/server/platform/pause.ts`). **View only** refuses writes, except logging in
and out, a required password change and turning notifications off. **Suspended** refuses everything and replaces
the portals with a message. The two APIs above keep working, so a pause can always be undone.

**Support visits** (`src/server/platform/support.ts`) let the owner of the ERP see a site as its admin does:

1. An admin allows it in Settings. That lasts 24 hours and can be withdrawn at any time, which ends the visit.
2. The panel opens `/support#<ticket>`. The page removes the ticket from the address and exchanges it at
   `POST /api/platform/support` for a session of 30 minutes at most, using a separate "ERP Support" account.
3. `getAuth()` checks the permission on every request, and `route()` refuses every write. GET handlers must
   therefore never change data; `src/test/flows/supportReads.test.ts` calls all of them to check.

The start (with the reason), an early end and a withdrawal are in the audit log. A visit that simply runs out
has no entry of its own.

## Tests

- Rules: unit tests next to the file (`src/lib/*.test.ts`, `src/server/**/*.test.ts`).
- Endpoints and workflows: call the exported route handler with `call()` from `src/test/api.ts`
  after `setupTestDatabase()` (`src/test/db.ts`); `createAdmin/createTeacher/createStudent` and
  `cookieFor` set up users and logins. See `src/test/flows/` for examples.

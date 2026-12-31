# DevDesk

A private, invite-only engineering workspace: daily planning, tasks and blockers, projects,
requirements with revision history, documents, releases and deployment records, and reports
built from recorded work.

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Supabase (Auth,
PostgreSQL with row level security) · Cloudflare R2 (private file storage).

## First-time setup

### 1. Install

Node 22 or newer.

```powershell
npm install
```

### 2. Environment

Copy `.env.example` to `.env.local` and fill it in.

| Variable | Needed for | Where to find it |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | everything | Supabase › Project Settings › Data API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | everything | Project Settings › API Keys |
| `SUPABASE_SECRET_KEY` | invitations, username sign-in, ending sessions on suspension, uploads | Project Settings › API Keys (secret) |
| `APP_URL` | links in invitations and emails | the address people use to open DevDesk |
| `R2_*` | file uploads | Cloudflare, see below |

The secret key and R2 keys are used on the server only. Never prefix them with `NEXT_PUBLIC_`
and never commit them.

### 3. Create the database

Open the Supabase **SQL Editor**, paste the whole of [`supabase/setup.sql`](supabase/setup.sql)
and run it once. It runs as a single transaction, so an error leaves nothing behind.

### 4. Lock down sign-up

In Supabase › Authentication:

- **Sign In / Providers:** turn **off** "Allow new users to sign up". DevDesk is invite-only.
- **URL Configuration:** set the Site URL to your `APP_URL`, and add
  `<APP_URL>/auth/confirm` to the redirect allow list.
- **Emails:** set up your own SMTP server before relying on password reset or email change.
  Supabase's built-in mailer is heavily limited and only reaches your project team.

### 5. Create the owner (once)

1. Supabase › Authentication › Users › **Add user**: your email and a password, with
   "Auto confirm user" ticked.
2. In the SQL Editor, with your own details:

```sql
select app.bootstrap_owner('you@company.com', 'Your Name', 'yourname', 'Company name');
```

This function cannot be called through the API and refuses to run a second time.

### 6. Run

```powershell
npm run dev
```

Open <http://localhost:3000> and sign in. To add people, go to **Employees › Invite employee**.
DevDesk shows a one-time link (valid for 7 days) for you to send privately; it does not email
invitations itself. There is no demo data and no demo account.

## File storage (Cloudflare R2)

Until this is configured, notes work and file upload says it is not set up.

1. Create a bucket. Keep it **private** (no public access, no `r2.dev` URL).
2. Create an API token with *Object Read & Write* limited to that bucket.
3. Set `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`.
4. Add this CORS policy to the bucket, with your own origins:

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000"],
    "AllowedMethods": ["PUT", "GET"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

5. Restart the app.

Uploads go straight from the browser to R2 with a short-lived signed URL. The server then checks
the stored size and file signature before the file becomes available. This is **not** malware
scanning.

## Checks

```powershell
npm run typecheck
```

```powershell
npm test
```

```powershell
npm run test:db
```

```powershell
npm run build
```

`test:db` starts a throwaway local PostgreSQL cluster (version 16 or 17; set `PG_BIN` if it is
installed somewhere unusual), applies every migration and checks access rules, scheduling and
history. It never touches your Supabase project. It uses a small stand-in for Supabase Auth, so
it does not replace a trial on the real project.

## Holidays and leave days

Calendars mark rest days (mercantile holidays, Poya days and the non-working days set in Settings) and, separately, the other public holidays, which count as working days. They are labels only; work can be added on any date. The dates for 2026 and 2027 are in `src/lib/holidays.ts` (`HOLIDAYS` and `MERCANTILE`). Add each new year's gazetted list there.

## Changing the database

Migrations in `supabase/migrations` are numbered. After your database has been set up, never
edit an applied file: add the next number (`0007_…sql`), run `npm run test:db`, then run only the
new file in the SQL Editor. `npm run db:setup-sql` regenerates `setup.sql` for fresh projects.

**Already set up before 30 December 2026?** Run
[`supabase/migrations/0006_work_dates_and_day_notes.sql`](supabase/migrations/0006_work_dates_and_day_notes.sql)
once in the SQL Editor. It adds past completion dates and daily notes and changes no existing data.
The app shows a reminder until it has been run.

## Deploying

Any host that runs Next.js (Vercel, or a Node server with `npm run build` then `npm start`).

1. Set the same environment variables on the host. `APP_URL` must be the public HTTPS address.
2. Add `<APP_URL>/auth/confirm` in Supabase, and the origin to the R2 CORS policy.
3. Sign in as the owner and try an invitation, a task, a report and an upload.

The sign-in rate limiter is per server instance; with several instances, rely on Supabase Auth's
limits or add a shared store.

## Backups and rollback

- Turn on database backups in Supabase (or schedule `pg_dump`), and test a restore. R2 objects
  need their own copy.
- To roll back the app, redeploy the previous build.
- Migrations only move forward. Back up before applying one; to undo, write a new migration or
  restore the backup.

## Who can see what

- Records are **private to their creator** until shared with a project.
- Project access is granted per person as viewer or editor.
- Owners and admins manage accounts and grants; that does not let them read private records.
- The rules are enforced by PostgreSQL row level security, not by hiding buttons.
- Whoever administers the hosting or database can technically reach stored data. Never store
  passwords, private keys or environment files in DevDesk.

## Layout

```
src/app            pages and server routes
src/components     UI kit, app shell, task components
src/lib            data access, dates, report builder, file rules, server helpers
supabase           migrations, generated setup.sql, database tests
tests              unit tests
```

## Not built yet

Invitation emails, temporary-password sign-up, browser end-to-end tests, roadmap view, XLSX
files, notifications, recurring tasks and Git integrations.

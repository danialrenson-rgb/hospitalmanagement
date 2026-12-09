# Careflow Hospital ERP

A responsive React + TypeScript hospital operations workspace backed by Supabase.

## Run locally

Requirements: Node.js 20 or newer, npm, the Vercel CLI, and a Supabase project.

```powershell
npm.cmd install
```

Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` as server-side environment variables in Vercel or in `.env.local` for local development. Never prefix the service key with `VITE_` or put it in browser code. Apply every SQL migration in `supabase/migrations/` in filename order before deploying.

Run the app and its protected database API locally on port 8080:

```powershell
npm.cmd run dev
```

The Vercel development server serves both the Vite UI and the `/api/data` function. If the project is not linked yet, run `npx vercel link` first. Ensure `.env.local` contains server-side `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` values.

Keep the local server bound to your machine and never expose a server-role key through a `VITE_` variable.

Create and preview a production build:

```powershell
npm.cmd run build
npm.cmd run preview
```

## Persistence

- The app has no Careflow sign-in screen. Vercel Authentication protects the frontend and API; set Deployment Protection to **All Deployments** and grant access only to approved hospital staff. Every Vercel user with project access can view and modify all records.
- The browser calls a same-origin Vercel Function. Supabase service credentials remain server-side; direct anonymous and authenticated table grants are revoked by the final migration.
- Apply migrations in filename order. `20261130000000_restrict_database_to_server_api.sql` removes public-access policies and grants; `20261130120000_add_supabase_catalogs.sql` then creates the protected doctor and lab-service catalogs; `20261201000000_persist_dashboard_data.sql` adds expense records, ward occupancy, and lab payment methods.
- If `20261123000000_allow_public_database_access.sql` was applied before this update, apply the final migration immediately. Do not leave the database between these migrations.
- Never put a `service_role` or secret key in frontend code or a `VITE_` variable.
- The **Database Status** page checks server-side table access without returning patient records.

### Vercel deployment requirements

1. In **Project Settings → Environment Variables**, set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for Production. Add the service key only as a server environment variable; do not prefix it with `VITE_`.
2. In **Project Settings → Deployment Protection**, choose **All Deployments** with **Vercel Authentication**. Only approved hospital staff should have project access; remove public share links and automation bypasses.
3. Apply the migrations in order, then redeploy. The final migration revokes direct `anon` and `authenticated` table access.

Vercel Authentication is the access gate in this design, so users still sign in to Vercel. There are no separate staff roles or per-user database audit identities; all approved Vercel users have full workspace access.

## Included workflows

- **Dashboard:** patient, appointment, department, lab, and recorded-charge summaries are derived from saved Supabase records. Expenses can be added and removed; ward capacity and occupancy can be added, updated, and removed from the dashboard. Both are saved in Supabase.
- **OPD appointments:** patient lookup uses saved patient records; doctors and fees come from Supabase. Appointments are saved and shown under **Doctor Scheduling**.
- **Lab orders:** the searchable test catalog and rates come from Supabase. Existing patients can be selected from saved patient records. Orders, selected tests, payment method, and status updates are saved to Supabase.
- **Lab records:** records load from Supabase. Search, filters, payment collection, status progression, pagination, and invoice download are available.
- **Patients & EMR:** register patient records in Supabase, then search, filter, review, and delete them.
- **Hospital settings:** Supabase-backed hospital name, username, and logo, plus editable doctor and lab-service catalogs.
- **Interface:** responsive navigation, light/dark mode, accessible form labels, toast feedback, and print-friendly layout.

Some navigation areas are placeholders for future operational modules and are intentionally not presented as implemented workflows.

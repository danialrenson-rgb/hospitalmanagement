# Careflow Hospital ERP

A responsive React + TypeScript hospital operations workspace backed by Supabase.

## Run locally

Requirements: Node.js 20 or newer, npm, and a Supabase project.

```powershell
npm.cmd install
```

Create `.env.local` from `.env.example` and set the Supabase project URL and public anon/publishable key. Apply every SQL migration in `supabase/migrations/` in filename order before starting the app.

Start the app:

```powershell
npm.cmd run dev
```

Create and preview a production build:

```powershell
npm.cmd run build
npm.cmd run preview
```

## Persistence

- The application opens directly to the hospital workspace; it does not require a Supabase Auth account.
- The current public-access migration allows anonymous users to read and modify patient, lab, appointment, and hospital-setting records. Use it only with test data; do not apply it to a project containing real patient data.
- Real patient data requires an authenticated access model with row-level security or a protected server-side API before connecting the app.
- Never use a `service_role` key in this frontend.
- The **Database Status** page checks Supabase connectivity. Record pages report table and row-level security errors when data access fails.

## Included workflows

- **Dashboard:** patient, revenue, expense, bed, and lab-report summaries with interactive charts and date-range selection.
- **OPD appointments:** patient lookup feedback, doctor selection, estimated token, and consultation-fee summary. Appointments are saved to Supabase and shown under **Doctor Scheduling**.
- **Lab orders:** patient source selection, searchable/category-filtered test catalog, quantities, discount, payment method, and invoice creation. Orders, selected tests, and updates are saved to Supabase.
- **Lab records:** records load from Supabase. Search, filters, payment collection, status progression, pagination, and invoice download are available.
- **Patients & EMR:** patient records load from Supabase with search, filtering, and deletion controls.
- **Hospital settings:** Supabase-backed hospital name, username, and logo.
- **Interface:** responsive navigation, light/dark mode, accessible form labels, toast feedback, and print-friendly layout.

Some navigation areas are placeholders for future operational modules and are intentionally not presented as implemented workflows.

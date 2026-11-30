create table if not exists public.doctors (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  specialty text not null,
  available text not null default '',
  consultation_fee numeric(10, 2) not null default 0 check (consultation_fee >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.lab_services (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  category text not null,
  rate numeric(10, 2) not null check (rate >= 0),
  created_at timestamptz not null default now()
);

insert into public.doctors (name, specialty, available, consultation_fee)
values
  ('Dr. Sarah Chen', 'Cardiologist', 'Available - 9:00 AM to 2:00 PM', 85),
  ('Dr. James Wilson', 'General Physician', 'Available - 10:00 AM to 4:00 PM', 85),
  ('Dr. Aisha Patel', 'Neurologist', 'Available - 8:00 AM to 1:00 PM', 85)
on conflict (name) do nothing;

insert into public.lab_services (name, category, rate)
values
  ('Complete Blood Count (CBC)', 'Pathology', 45),
  ('Lipid Profile', 'Pathology', 65),
  ('Thyroid Profile (T3, T4, TSH)', 'Pathology', 85),
  ('ECG - 12 Lead', 'Cardiology', 55),
  ('MRI Brain', 'Neurology', 420),
  ('Chest X-Ray', 'Imaging', 80)
on conflict (name) do nothing;

alter table public.doctors enable row level security;
alter table public.lab_services enable row level security;

revoke all on public.doctors, public.lab_services from anon, authenticated, public;
grant select, insert, update, delete on public.doctors, public.lab_services to service_role;

notify pgrst, 'reload schema';

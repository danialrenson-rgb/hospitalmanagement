alter table public.hospital_settings
  drop constraint if exists hospital_settings_user_id_fkey;
alter table public.patients
  drop constraint if exists patients_owner_id_fkey;
alter table public.lab_orders
  drop constraint if exists lab_orders_owner_id_fkey;
alter table public.appointments
  drop constraint if exists appointments_owner_id_fkey;

alter table public.hospital_settings enable row level security;
alter table public.patients enable row level security;
alter table public.lab_orders enable row level security;
alter table public.appointments enable row level security;

drop policy if exists "Users manage their own hospital settings" on public.hospital_settings;
drop policy if exists "Users manage their own patients" on public.patients;
drop policy if exists "Users manage their own lab orders" on public.lab_orders;
drop policy if exists "Users manage their own appointments" on public.appointments;
drop policy if exists "Public access to hospital settings" on public.hospital_settings;
drop policy if exists "Public access to patients" on public.patients;
drop policy if exists "Public access to lab orders" on public.lab_orders;
drop policy if exists "Public access to appointments" on public.appointments;

revoke all on public.hospital_settings, public.patients, public.lab_orders, public.appointments
  from anon, authenticated, public;
grant select, insert, update, delete
  on public.hospital_settings, public.patients, public.lab_orders, public.appointments
  to service_role;

step by step
alter table public.lab_orders
  add column if not exists payment_method text not null default 'Pay at reception';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'lab_orders_payment_method_check'
      and conrelid = 'public.lab_orders'::regclass
  ) then
    alter table public.lab_orders
      add constraint lab_orders_payment_method_check
      check (payment_method in ('Pay at reception', 'Cash', 'Credit card', 'Insurance / TPA'));
  end if;
end
$$;

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  description text not null,
  category text not null,
  amount numeric(12, 2) not null check (amount > 0),
  spent_on date not null,
  created_at timestamptz not null default now()
);

create index if not exists expenses_spent_on_idx on public.expenses (spent_on desc, created_at desc);

create table if not exists public.bed_wards (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  total_beds integer not null check (total_beds > 0),
  occupied_beds integer not null check (occupied_beds between 0 and total_beds),
  updated_at timestamptz not null default now()
);

alter table public.expenses enable row level security;
alter table public.bed_wards enable row level security;

revoke all on public.expenses, public.bed_wards from anon, authenticated, public;
grant select, insert, update, delete on public.expenses, public.bed_wards to service_role;

notify pgrst, 'reload schema';
